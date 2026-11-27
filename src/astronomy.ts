import type { ResolvedTheme } from "./types";

export interface GeoLocation {
  lat: number;
  lon: number;
  /** Timezone offset from UTC in minutes (Tokyo JST = +540). */
  tzOffsetMin?: number;
  label?: string;
}

/** Default observation point: Tokyo, Japan (JST, UTC+9). */
export const TOKYO_LOCATION: Readonly<Required<GeoLocation>> = {
  lat: 35.6762,
  lon: 139.6503,
  tzOffsetMin: 540,
  label: "東京",
};

export interface CelestialPosition {
  /** Altitude above the horizon in degrees (-90..+90). */
  altitudeDeg: number;
  /** Compass azimuth in degrees clockwise from North (0=N, 90=E, 180=S, 270=W). */
  azimuthDeg: number;
  /** Projected horizontal screen coordinate [0..1] facing South (East=left, South=center, West=right). */
  screenX: number;
  /** Projected vertical sky coordinate relative to horizon (0=zenith top, 1=horizon, >1=below horizon). */
  skyY: number;
  /** Whether the body is above or near the visible horizon. */
  visible: boolean;
}

export interface SkyAstronomy {
  date: Date;
  location: Required<GeoLocation>;
  /** Local calendar date "YYYY-MM-DD" in the target timezone (e.g. Tokyo JST). */
  dateLabel: string;
  /** Local time in the target timezone (e.g. Tokyo JST). */
  localHours: number;
  localMinutes: number;
  /** Formatted "HH:MM" in the target timezone. */
  timeLabel: string;
  sun: CelestialPosition;
  moon: CelestialPosition;
  /** Lunar phase fraction [0..1): 0 = new moon, 0.25 = first quarter, 0.5 = full moon, 0.75 = last quarter. */
  moonPhase: number;
  /** Lunar age in synodic days [0..29.53). */
  moonAgeDays: number;
  /** Traditional Japanese lunar phase name (e.g. 新月, 三日月, 上弦, 満月, 下弦). */
  moonPhaseNameJa: string;
  /** Illuminated fraction of lunar disc [0..1]. */
  moonIllumination: number;
  /** Automatically resolved visual theme based on solar altitude & East/West half. */
  autoTheme: Exclude<ResolvedTheme, "light">;
  /** Continuous twilight warmth [0..1] peaking around sunrise/sunset (-5°..+10°). */
  twilightFactor: number;
  /** Continuous night factor [0..1] (0 in full daylight, 1 below -8° civil/nautical twilight). */
  nightFactor: number;
  /** 3D lighting direction in Shiba camera space [x, y, z] derived from live Sun/Moon position. */
  lightDir: readonly [number, number, number];
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const SYNODIC_MONTH = 29.530588853;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/** Converts a JS Date (UTC epoch ms) to Julian Date. */
function toJulianDate(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

/**
 * Converts equatorial coordinates (RA, Dec in rad) to local horizontal coordinates
 * (altitude, azimuth in degrees; azimuth 0=N, 90=E, 180=S, 270=W).
 */
function equatorialToHorizontal(
  raRad: number,
  decRad: number,
  jd: number,
  latRad: number,
  lonDeg: number,
): { altitudeDeg: number; azimuthDeg: number } {
  // Greenwich Mean Sidereal Time (deg)
  const d = jd - 2451545.0;
  const gmstDeg = normDeg(280.46061837 + 360.98564736629 * d);
  const lstRad = normDeg(gmstDeg + lonDeg) * DEG2RAD;
  const haRad = lstRad - raRad;

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinDec = Math.sin(decRad);
  const cosDec = Math.cos(decRad);
  const cosHa = Math.cos(haRad);
  const sinHa = Math.sin(haRad);

  const sinAlt = clamp(sinLat * sinDec + cosLat * cosDec * cosHa, -1, 1);
  const altRad = Math.asin(sinAlt);

  // Standard azimuth measured clockwise from North (0=N, 90=E, 180=S, 270=W)
  const azFromSouth = Math.atan2(sinHa, cosHa * sinLat - Math.tan(decRad) * cosLat);
  const azimuthDeg = normDeg(azFromSouth * RAD2DEG + 180);

  return { altitudeDeg: altRad * RAD2DEG, azimuthDeg };
}

/**
 * Projects a celestial body's (azimuth, altitude) onto the South-facing ASCII sky canvas:
 *  - East (90°) sits toward the left (~0.12)
 *  - South (180°) sits at the center (0.50)
 *  - West (270°) sits toward the right (~0.88)
 *  - Horizon (0°) sits at skyY = 1.0, high altitude (~75°) near skyY = 0.08
 */
function projectToSouthSky(altitudeDeg: number, azimuthDeg: number): CelestialPosition {
  // Signed angular offset from due South (-180..+180; negative = East/left, positive = West/right)
  let deltaS = azimuthDeg - 180;
  if (deltaS > 180) deltaS -= 360;
  if (deltaS < -180) deltaS += 360;

  // Map a 230° panoramic southern arc cleanly across [0.06..0.94]
  const screenX = clamp(0.5 + (deltaS / 115) * 0.44, -0.1, 1.1);
  // Gentle non-linear lift so low sun/moon rises gracefully above the mountain ridge
  const normAlt = altitudeDeg / 76;
  const skyY =
    altitudeDeg >= 0
      ? 0.96 - Math.pow(clamp(normAlt, 0, 1.15), 0.78) * 0.84
      : 0.96 - (altitudeDeg / 20) * 0.35;

  const visible = altitudeDeg > -5.5 && screenX >= -0.04 && screenX <= 1.04;
  return { altitudeDeg, azimuthDeg, screenX, skyY, visible };
}

/**
 * Computes solar & lunar positions, lunar phase, and automatic time-of-day state
 * for any Date and geographic location (defaults to Tokyo, Japan).
 *
 * Uses Meeus / NOAA low-precision astronomical formulas (zero external dependencies;
 * solar accuracy ~0.01°, lunar accuracy ~0.5°, phase accuracy <1 hour).
 */
export function computeSkyAstronomy(
  date: Date = new Date(),
  location: GeoLocation = TOKYO_LOCATION,
): SkyAstronomy {
  const loc: Required<GeoLocation> = {
    lat: location.lat,
    lon: location.lon,
    tzOffsetMin: location.tzOffsetMin ?? Math.round(location.lon / 15) * 60,
    label: location.label ?? TOKYO_LOCATION.label,
  };

  const jd = toJulianDate(date);
  const d = jd - 2451545.0; // days since J2000.0
  const T = d / 36525.0;
  const latRad = loc.lat * DEG2RAD;
  const epsRad = (23.439291 - 0.0130042 * T) * DEG2RAD; // obliquity of ecliptic

  // ── 1. Solar equatorial & horizontal coordinates ───────────────────────
  const sunL0 = normDeg(280.46646 + 36000.76983 * T);
  const sunM = normDeg(357.52911 + 35999.05029 * T) * DEG2RAD;
  const sunC =
    (1.914602 - 0.004817 * T) * Math.sin(sunM) +
    0.019993 * Math.sin(2 * sunM) +
    0.000289 * Math.sin(3 * sunM);
  const sunLonRad = normDeg(sunL0 + sunC) * DEG2RAD;

  const sunRa = Math.atan2(
    Math.cos(epsRad) * Math.sin(sunLonRad),
    Math.cos(sunLonRad),
  );
  const sunDec = Math.asin(Math.sin(epsRad) * Math.sin(sunLonRad));
  const sunHoriz = equatorialToHorizontal(sunRa, sunDec, jd, latRad, loc.lon);
  // Subtle atmospheric refraction near horizon (+0.5° when near 0°)
  const refract =
    sunHoriz.altitudeDeg > -2 && sunHoriz.altitudeDeg < 15
      ? 0.56 / Math.tan((sunHoriz.altitudeDeg + 7.31 / (sunHoriz.altitudeDeg + 4.4)) * DEG2RAD) / 60
      : 0;
  const sun = projectToSouthSky(sunHoriz.altitudeDeg + refract, sunHoriz.azimuthDeg);

  // ── 2. Lunar equatorial, horizontal coordinates & phase (Meeus Ch.47) ──
  const moonL = normDeg(218.3164477 + 13.17639648 * d);
  const moonD = normDeg(297.8501921 + 12.19074912 * d) * DEG2RAD;
  const moonM = normDeg(134.9633964 + 13.06499295 * d) * DEG2RAD;
  const moonF = normDeg(93.272095 + 13.22935024 * d) * DEG2RAD;

  const moonLonDeg =
    moonL +
    6.288774 * Math.sin(moonM) +
    1.274027 * Math.sin(2 * moonD - moonM) +
    0.658314 * Math.sin(2 * moonD) +
    0.213618 * Math.sin(2 * moonM) -
    0.185116 * Math.sin(sunM) -
    0.114332 * Math.sin(2 * moonF);
  const moonLatDeg =
    5.128122 * Math.sin(moonF) +
    0.280602 * Math.sin(moonM + moonF) +
    0.277693 * Math.sin(moonM - moonF) +
    0.173237 * Math.sin(2 * moonD - moonF);

  const mLon = normDeg(moonLonDeg) * DEG2RAD;
  const mLat = moonLatDeg * DEG2RAD;
  const moonRa = Math.atan2(
    Math.sin(mLon) * Math.cos(epsRad) - Math.tan(mLat) * Math.sin(epsRad),
    Math.cos(mLon),
  );
  const moonDec = Math.asin(
    Math.sin(mLat) * Math.cos(epsRad) + Math.cos(mLat) * Math.sin(epsRad) * Math.sin(mLon),
  );
  const moonHoriz = equatorialToHorizontal(moonRa, moonDec, jd, latRad, loc.lon);
  // Topocentric lunar parallax correction (~0.95° * cos(alt))
  const moonAlt = moonHoriz.altitudeDeg - 0.95 * Math.cos(moonHoriz.altitudeDeg * DEG2RAD);
  const moon = projectToSouthSky(moonAlt, moonHoriz.azimuthDeg);

  // Accurate lunar phase from ecliptic elongation (moonLon - sunLon)
  const elongationDeg = normDeg(moonLonDeg - (sunL0 + sunC));
  const moonPhase = elongationDeg / 360;
  const moonAgeDays = moonPhase * SYNODIC_MONTH;
  const moonIllumination = (1 - Math.cos(elongationDeg * DEG2RAD)) * 0.5;

  // ── 3. Local date & clock in target timezone (e.g. Tokyo JST) ──────────
  const localMs = date.getTime() + loc.tzOffsetMin * 60000;
  const localD = new Date(localMs);
  const localHours = localD.getUTCHours();
  const localMinutes = localD.getUTCMinutes();
  const dateLabel = `${localD.getUTCFullYear()}-${String(localD.getUTCMonth() + 1).padStart(2, "0")}-${String(localD.getUTCDate()).padStart(2, "0")}`;
  const timeLabel = `${String(localHours).padStart(2, "0")}:${String(localMinutes).padStart(2, "0")}`;
  const moonPhaseNameJa = moonAgeToJapaneseName(moonAgeDays);

  // ── 4. Automatic theme & continuous twilight/night factors ─────────────
  const sAlt = sun.altitudeDeg;
  let autoTheme: Exclude<ResolvedTheme, "light">;
  if (sAlt < -5.5) {
    autoTheme = "night";
  } else if (sAlt < 13) {
    autoTheme = sun.azimuthDeg < 180 ? "morning" : "sunset";
  } else {
    autoTheme = "day";
  }

  const twilightFactor = clamp(1 - Math.abs(sAlt - 2) / 11, 0, 1);
  const nightFactor = clamp((-sAlt - 1) / 9, 0, 1);

  // ── 5. Dynamic 3D key light vector matching live Sun (or Moon at night) ─
  const activeBody = sAlt > -4 ? sun : moon.altitudeDeg > 0 ? moon : null;
  let lx = -0.34;
  let ly = 0.72;
  let lz = 0.6;
  if (activeBody) {
    const horiz = clamp((activeBody.screenX - 0.5) * 1.9, -0.88, 0.88);
    const elev = clamp(activeBody.altitudeDeg / 65, 0.14, 0.92);
    const forward = 0.48;
    const len = Math.hypot(horiz, elev, forward) || 1;
    lx = horiz / len;
    ly = elev / len;
    lz = forward / len;
  }

  return {
    date,
    location: loc,
    dateLabel,
    localHours,
    localMinutes,
    timeLabel,
    sun,
    moon,
    moonPhase,
    moonAgeDays,
    moonPhaseNameJa,
    moonIllumination,
    autoTheme,
    twilightFactor,
    nightFactor,
    lightDir: [lx, ly, lz],
  };
}

/** Traditional Japanese lunar phase name for a given lunar age in days [0..29.53). */
export function moonAgeToJapaneseName(ageDays: number): string {
  const a = ((ageDays % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
  if (a < 1.2 || a >= 28.4) return "新月";
  if (a < 2.5) return "繊月";
  if (a < 5.2) return "三日月";
  if (a < 8.6) return "上弦";
  if (a < 12.2) return "十日夜";
  if (a < 13.8) return "十三夜";
  if (a < 15.8) return "満月";
  if (a < 17.2) return "十六夜";
  if (a < 19.5) return "居待月";
  if (a < 23.6) return "下弦";
  return "有明月";
}

/**
 * Convenience helper: calculates exact lunar age, phase, illumination, and Japanese phase name
 * directly from any Date or `"YYYY-MM-DD"` string (evaluated at local noon JST by default).
 */
export function getMoonAge(
  dateInput: Date | string,
  location: GeoLocation = TOKYO_LOCATION,
): {
  dateLabel: string;
  moonAgeDays: number;
  moonPhase: number;
  moonIllumination: number;
  moonPhaseNameJa: string;
} {
  let d: Date;
  if (dateInput instanceof Date) {
    d = dateInput;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    const tzOffsetMin = location.tzOffsetMin ?? Math.round(location.lon / 15) * 60;
    const [y, m, day] = dateInput.trim().split("-").map(Number);
    d = new Date(Date.UTC(y, m - 1, day, 12, 0, 0) - tzOffsetMin * 60000);
  } else {
    d = resolveTimeInput(dateInput, location);
  }
  const astro = computeSkyAstronomy(d, location);
  return {
    dateLabel: astro.dateLabel,
    moonAgeDays: astro.moonAgeDays,
    moonPhase: astro.moonPhase,
    moonIllumination: astro.moonIllumination,
    moonPhaseNameJa: astro.moonPhaseNameJa,
  };
}

/**
 * Parses a user-supplied date/time value into a Date in the target location's timezone.
 * Accepts:
 *  - `Date`: used directly
 *  - `number`: minutes since local midnight [0..1440] on `baseDate`'s local calendar date
 *  - `string`: `"YYYY-MM-DD"` (preserves `baseDate`'s local clock), `"HH:MM"` (preserves `baseDate`'s local date), or ISO-8601
 */
export function resolveTimeInput(
  input: Date | string | number,
  location: GeoLocation = TOKYO_LOCATION,
  baseDate: Date = new Date(),
): Date {
  if (input instanceof Date) return new Date(input.getTime());

  const tzOffsetMin = location.tzOffsetMin ?? Math.round(location.lon / 15) * 60;

  if (typeof input === "number" && Number.isFinite(input)) {
    const mins = ((input % 1440) + 1440) % 1440;
    const h = Math.floor(mins / 60);
    const m = Math.floor(mins % 60);
    const s = Math.round((mins - Math.floor(mins)) * 60);
    const localBase = new Date(baseDate.getTime() + tzOffsetMin * 60000);
    const utcMs =
      Date.UTC(
        localBase.getUTCFullYear(),
        localBase.getUTCMonth(),
        localBase.getUTCDate(),
        h,
        m,
        s,
      ) -
      tzOffsetMin * 60000;
    return new Date(utcMs);
  }

  if (typeof input === "string") {
    const trimmed = input.trim();
    const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymd) {
      const localBase = new Date(baseDate.getTime() + tzOffsetMin * 60000);
      const utcMs =
        Date.UTC(
          Number(ymd[1]),
          Number(ymd[2]) - 1,
          Number(ymd[3]),
          localBase.getUTCHours(),
          localBase.getUTCMinutes(),
          localBase.getUTCSeconds(),
        ) -
        tzOffsetMin * 60000;
      return new Date(utcMs);
    }
    const hm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
    if (hm) {
      const h = clamp(Number(hm[1]), 0, 23);
      const m = clamp(Number(hm[2]), 0, 59);
      const s = hm[3] ? clamp(Number(hm[3]), 0, 59) : 0;
      const localBase = new Date(baseDate.getTime() + tzOffsetMin * 60000);
      const utcMs =
        Date.UTC(
          localBase.getUTCFullYear(),
          localBase.getUTCMonth(),
          localBase.getUTCDate(),
          h,
          m,
          s,
        ) -
        tzOffsetMin * 60000;
      return new Date(utcMs);
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  return baseDate;
}

/** Returns a concise Japanese compass label for an azimuth in degrees. */
export function azimuthToJapanese(azDeg: number): string {
  const dirs = ["北", "北東", "東", "南東", "南", "南西", "西", "北西"];
  return dirs[Math.round(normDeg(azDeg) / 45) % 8];
}
