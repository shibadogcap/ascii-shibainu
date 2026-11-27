import type { SkyAstronomy } from "./astronomy";
import type { RGB, ThemePalette } from "./palette";
import { sampleSculptGlyph } from "./shapeVectors";
import { YARD_TOP_Y } from "./shibaRig";
import type { BackgroundStyle, ResolvedTheme } from "./types";
import type { WeatherKind, WeatherSnapshot } from "./weather";

export interface SkyStar {
  x: number;
  y: number;
  phase: number;
  bright: number;
}

export interface Firefly {
  x: number;
  y: number;
  phase: number;
  speed: number;
}

export interface GroundSpeck {
  x: number;
  z: number;
  ch: string;
}

/** Snowflakes that settle on the yard ground, linger, and then slowly melt away. */
export interface SnowPatch {
  x: number;
  z: number;
  age: number;
  holdDur: number;
  meltDur: number;
  ch: string;
}

/** Quiet puddle ripple triggered by gentle rain drops hitting the yard. */
export interface RainRipple {
  x: number;
  z: number;
  age: number;
  maxAge: number;
}

export interface SkyState {
  stars: SkyStar[];
  fireflies: Firefly[];
  specks: GroundSpeck[];
  snowPatches: SnowPatch[];
  snowSpawnTimer: number;
  rainRipples: RainRipple[];
  rippleSpawnTimer: number;
  shootTimer: number;
  shootX: number;
  shootY: number;
  shootLife: number;
}

/** Stable per-cell hash so ground detail never flickers between frames. */
function hashCell(x: number, y: number): number {
  let h = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createSkyState(rng: () => number): SkyState {
  const stars: SkyStar[] = [];
  for (let i = 0; i < 42; i++) {
    stars.push({
      x: rng(),
      y: rng() * 0.44,
      phase: rng() * Math.PI * 2,
      bright: 0.35 + rng() * 0.65,
    });
  }

  const fireflies: Firefly[] = [];
  for (let i = 0; i < 9; i++) {
    fireflies.push({
      x: 0.08 + rng() * 0.84,
      y: 0.46 + rng() * 0.38,
      phase: rng() * Math.PI * 2,
      speed: 0.4 + rng() * 0.6,
    });
  }

  const specks: GroundSpeck[] = [];
  for (let i = 0; i < 28; i++) {
    specks.push({
      x: 0.04 + rng() * 0.92,
      z: 0.04 + rng() * 0.92,
      ch: rng() > 0.35 ? "." : ",",
    });
  }

  return {
    stars,
    fireflies,
    specks,
    snowPatches: [],
    snowSpawnTimer: 0.15,
    rainRipples: [],
    rippleSpawnTimer: 0.2,
    shootTimer: 4.5,
    shootX: 0.72,
    shootY: 0.08,
    shootLife: -1,
  };
}

export function updateSkyState(
  sky: SkyState,
  dt: number,
  rng: () => number,
  weatherKind: WeatherKind = "clear",
): void {
  if (sky.shootLife >= 0) {
    sky.shootLife += dt;
    if (sky.shootLife > 0.85) {
      sky.shootLife = -1;
      sky.shootTimer = 9.0 + rng() * 10.0;
    }
  } else {
    sky.shootTimer -= dt;
    if (sky.shootTimer <= 0) {
      sky.shootX = 0.28 + rng() * 0.56;
      sky.shootY = 0.04 + rng() * 0.18;
      sky.shootLife = 0;
    }
  }

  // Snow landing, lingering on ground, and slowly melting away
  if (weatherKind === "snow") {
    sky.snowSpawnTimer -= dt;
    if (sky.snowSpawnTimer <= 0 && sky.snowPatches.length < 68) {
      sky.snowSpawnTimer = 0.16 + rng() * 0.22;
      sky.snowPatches.push({
        x: 0.03 + rng() * 0.94,
        z: 0.04 + rng() * 0.92,
        age: 0,
        holdDur: 4.0 + rng() * 4.2,
        meltDur: 2.5 + rng() * 2.2,
        ch: rng() > 0.55 ? "*" : rng() > 0.25 ? "+" : "o",
      });
    }
  }
  const meltRate = weatherKind === "rain" ? 2.2 : weatherKind === "clear" ? 1.35 : 1.0;
  for (let i = sky.snowPatches.length - 1; i >= 0; i--) {
    const p = sky.snowPatches[i];
    p.age += dt * (p.age >= p.holdDur ? meltRate : weatherKind === "snow" ? 1.0 : 1.4);
    if (p.age >= p.holdDur + p.meltDur) {
      sky.snowPatches.splice(i, 1);
    }
  }

  // Gentle raindrop ripples on the yard floor
  if (weatherKind === "rain") {
    sky.rippleSpawnTimer -= dt;
    if (sky.rippleSpawnTimer <= 0 && sky.rainRipples.length < 10) {
      sky.rippleSpawnTimer = 0.22 + rng() * 0.34;
      sky.rainRipples.push({
        x: 0.05 + rng() * 0.9,
        z: 0.08 + rng() * 0.86,
        age: 0,
        maxAge: 0.48 + rng() * 0.22,
      });
    }
  }
  for (let i = sky.rainRipples.length - 1; i >= 0; i--) {
    const r = sky.rainRipples[i];
    r.age += dt;
    if (r.age >= r.maxAge) {
      sky.rainRipples.splice(i, 1);
    }
  }
}

/** Smooth 3-octave layered trigonometric cloud field (fast, zero-alloc, calm unhurried drift). */
function cloudDensity(nx: number, ny: number, t: number, stretchX: number): number {
  const x1 = nx * stretchX - t * 0.014;
  const y1 = ny * 4.4;
  const n1 = Math.sin(x1 * 1.9 + Math.cos(y1 * 1.25)) * Math.cos(y1 * 1.45 - x1 * 0.6);
  const n2 = Math.sin(x1 * 4.3 + y1 * 2.1 + 1.4) * 0.45;
  const n3 = Math.cos(x1 * 8.1 - y1 * 3.8 + 0.7) * 0.2;
  return (n1 + n2 + n3) * 0.48 + 0.38;
}

function lerpRGB(a: RGB, b: RGB, t: number): RGB {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return {
    r: Math.round(a.r + (b.r - a.r) * c),
    g: Math.round(a.g + (b.g - a.g) * c),
    b: Math.round(a.b + (b.b - a.b) * c),
  };
}

export type CellWriter = (
  col: number,
  row: number,
  ch: string,
  r: number,
  g: number,
  b: number,
  depth: number,
) => void;

/** 4x4 Bayer ordered dither matrix normalized to [-0.5..0.5] for smooth ASCII sky washes. */
const SKY_BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => v / 16 - 0.5);

/** Airy symmetric atmospheric ramp (no directional commas/backticks) for velvety pure-ASCII skies. */
const SKY_WASH_RAMP = " .':;-~=";

function sampleSkyWashGlyph(density: number, col: number, row: number): string {
  const bayer = SKY_BAYER_4X4[((row & 3) << 2) | (col & 3)];
  // Deterministic low-amplitude spatial hash breaks up horizontal row banding naturally
  const h = (((col * 73856093) ^ (row * 19349663)) & 15) / 16 - 0.5;
  const maxIdx = SKY_WASH_RAMP.length - 1;
  const idx = Math.round(density * maxIdx + bayer * 0.68 + h * 0.42);
  if (idx <= 0) return " ";
  return idx >= maxIdx ? SKY_WASH_RAMP[maxIdx] : SKY_WASH_RAMP[idx];
}

function sampleSkyRowColor(palette: ThemePalette, ny: number): RGB {
  if (ny < 0.5) {
    return lerpRGB(palette.skyGlyphTop, palette.skyGlyphMid, ny * 2);
  }
  return lerpRGB(palette.skyGlyphMid, palette.skyGlyphHorizon, (ny - 0.5) * 2);
}

/**
 * Painted time-of-day ASCII sky & distant landscape renderer (inspired by unvalley/ascii-sky).
 * Zero CSS gradients — every sky gradient, cloud, sun/moon, and ridge is pure ASCII characters!
 *
 * Independent background styles (`bgStyle`):
 *  - `scenic`: full time-of-day pure-ASCII sky wash, sun/moon, clouds, stars, shooting stars, hills, fireflies
 *  - `minimal`: whisper-light ASCII sky horizon band, dashed horizon & sparse ground specks
 *  - `line`: monochrome ASCII line-art ridge, horizon, and subtle sun/moon contour
 *  - `none`: clean flat backdrop
 */
export function renderTimeOfDaySky(
  writeCell: CellWriter,
  cols: number,
  rows: number,
  elapsed: number,
  theme: ResolvedTheme,
  palette: ThemePalette,
  bgStyle: BackgroundStyle,
  sky: SkyState,
  astro: SkyAstronomy,
  weather: WeatherSnapshot,
): void {
  if (bgStyle === "none") return;

  const horizonRow = Math.max(4, Math.min(rows - 4, Math.round(rows * YARD_TOP_Y)));

  if (bgStyle === "minimal") {
    // Whisper-light pure-ASCII atmospheric tint near the top/horizon (no CSS gradient!)
    if (theme !== "light") {
      for (let row = 0; row < horizonRow; row++) {
        const ny = row / Math.max(1, horizonRow - 1);
        const rowRgb = sampleSkyRowColor(palette, ny);
        const d =
          theme === "day"
            ? (1 - ny) * 0.24
            : theme === "sunset"
              ? ny * 0.3
              : theme === "morning"
                ? (ny > 0.55 ? (ny - 0.55) * 0.55 : (0.55 - ny) * 0.28)
                : ny * 0.14;
        if (d < 0.04) continue;
        for (let col = 0; col < cols; col++) {
          const ch = sampleSkyWashGlyph(d, col, row);
          if (ch !== " ") writeCell(col, row, ch, rowRgb.r, rowRgb.g, rowRgb.b, 99.5);
        }
      }
    }
    const hc = palette.groundTint;
    for (let col = 2; col < cols - 2; col += 3) {
      writeCell(col, horizonRow, "-", hc.r, hc.g, hc.b, 97);
    }
    for (const sp of sky.specks) {
      const col = Math.floor(sp.x * cols);
      const row = Math.floor((YARD_TOP_Y + sp.z * (0.88 - YARD_TOP_Y)) * rows);
      writeCell(col, row, sp.ch, hc.r, hc.g, hc.b, 96);
    }
    return;
  }

  const aspect = (cols * 0.58) / Math.max(1, rows);

  if (bgStyle === "line") {
    const ink = palette.monoMuted;
    const mid = palette.monoMid;

    // Subtle wireframe sun/moon contour at Tokyo's real astronomical position
    const drawWireBody = (cx: number, cy: number, rad: number, isMoon: boolean) => {
      const minC = Math.max(1, Math.floor((cx - (rad + 0.02) / aspect) * cols));
      const maxC = Math.min(cols - 2, Math.ceil((cx + (rad + 0.02) / aspect) * cols));
      const minR = Math.max(1, Math.floor((cy - rad - 0.02) * rows));
      const maxR = Math.min(horizonRow - 1, Math.ceil((cy + rad + 0.02) * rows));
      const ringHalf = 0.55 / Math.max(12, rows);
      const elong = astro.moonPhase * Math.PI * 2;
      for (let row = minR; row <= maxR; row++) {
        const dy = (row + 0.5) / rows - cy;
        for (let col = minC; col <= maxC; col++) {
          const dx = ((col + 0.5) / cols - cx) * aspect;
          const dist = Math.hypot(dx, dy);
          if (Math.abs(dist - rad) > ringHalf) continue;
          if (isMoon) {
            const nx = dx / rad;
            const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
            const lit = nx * Math.sin(elong) - nz * Math.cos(elong);
            if (lit < -0.15) continue;
          }
          const ang = Math.atan2(dy, dx);
          const ch = Math.abs(Math.sin(ang)) > 0.72 ? "-" : Math.cos(ang) > 0 ? ")" : "(";
          writeCell(col, row, ch, mid.r, mid.g, mid.b, 95);
        }
      }
    };

    if (theme !== "light") {
      if (astro.sun.visible && astro.sun.altitudeDeg > -3) {
        drawWireBody(astro.sun.screenX, astro.sun.skyY * YARD_TOP_Y, 0.064, false);
      }
      if (astro.moon.visible && astro.moon.altitudeDeg > 0) {
        drawWireBody(astro.moon.screenX, astro.moon.skyY * YARD_TOP_Y, 0.05, true);
      }
    }

    // Crisp single-stroke rolling mountain ridge & dashed horizon
    let prevRow = -1;
    for (let col = 0; col < cols; col++) {
      const nx = col / cols;
      const farH =
        Math.sin(nx * 5.2 + 0.6) * 0.036 +
        Math.sin(nx * 11.4 + 2.1) * 0.015 +
        0.072;
      const r = Math.max(2, Math.floor((YARD_TOP_Y - farH) * rows));
      const ch =
        prevRow !== -1 && r < prevRow
          ? "/"
          : prevRow !== -1 && r > prevRow
            ? "\\"
            : "~";
      prevRow = r;
      writeCell(col, r, ch, ink.r, ink.g, ink.b, 94);
      if (col % 2 === 0) {
        writeCell(col, horizonRow, "-", ink.r, ink.g, ink.b, 96);
      }
    }
    return;
  }

  // 1. Stars & occasional shooting star (scale organically with night/twilight)
  if (theme === "night" || theme === "sunset" || astro.nightFactor > 0.2) {
    const starVis = theme === "night" ? Math.max(0.75, astro.nightFactor) : Math.max(0.32, astro.nightFactor);
    const starLimit = Math.round(sky.stars.length * starVis);
    for (let i = 0; i < starLimit; i++) {
      const st = sky.stars[i];
      if (theme === "sunset" && st.y > 0.24) continue;
      const col = Math.floor(st.x * cols);
      const row = Math.floor(st.y * rows);
      if (row >= horizonRow - 1) continue;
      const tw = 0.5 + 0.5 * Math.sin(elapsed * (0.65 + st.bright * 0.45) + st.phase);
      const ch =
        tw * st.bright > 0.8
          ? "*"
          : tw * st.bright > 0.55
            ? "+"
            : tw * st.bright > 0.28
              ? "."
              : "'";
      const sc = palette.celestial;
      const dim = (0.45 + 0.55 * tw) * (theme === "night" ? 1 : 0.72);
      writeCell(
        col,
        row,
        ch,
        Math.round(sc.r * dim),
        Math.round(sc.g * dim),
        Math.round(sc.b * dim),
        96,
      );
    }

    // Quiet shooting star streaking across night sky
    if (theme === "night" && sky.shootLife >= 0) {
      const t = sky.shootLife / 0.85;
      const headX = sky.shootX - t * 0.22;
      const headY = sky.shootY + t * 0.14;
      const c = palette.celestial;
      const glyphs = ["*", "-", "~", "."];
      for (let k = 0; k < glyphs.length; k++) {
        const sx = headX + k * 0.016;
        const sy = headY - k * 0.01;
        const col = Math.round(sx * cols);
        const row = Math.round(sy * rows);
        if (row >= 0 && row < horizonRow - 2) {
          writeCell(col, row, glyphs[k], c.r, c.g, c.b, 94);
        }
      }
    }
  }

  // 2a. Real Tokyo Sun (moves smoothly East -> South -> West across the sky, setting behind the ridge!)
  if (theme !== "light" && astro.sun.visible && astro.sun.altitudeDeg > -4.5) {
    const cx = astro.sun.screenX;
    const cy = astro.sun.skyY * YARD_TOP_Y;
    const lowSun = Math.max(0, Math.min(1, 1 - astro.sun.altitudeDeg / 18));
    const rad = 0.048 + lowSun * 0.032; // appears larger & warmer near horizon!
    const glowR = rad * (1.85 + lowSun * 0.65);

    const minCol = Math.max(0, Math.floor((cx - glowR / aspect) * cols));
    const maxCol = Math.min(cols - 1, Math.ceil((cx + glowR / aspect) * cols));
    const minRow = Math.max(0, Math.floor((cy - glowR) * rows));
    const maxRow = Math.min(horizonRow - 1, Math.ceil((cy + glowR) * rows));

    for (let row = minRow; row <= maxRow; row++) {
      const ny = (row + 0.5) / rows;
      const dy = ny - cy;
      for (let col = minCol; col <= maxCol; col++) {
        const nx = (col + 0.5) / cols;
        const dx = (nx - cx) * aspect;
        const dist = Math.hypot(dx, dy);
        if (dist > glowR) continue;

        if (dist < rad) {
          const core = 1 - dist / rad;
          const ch = core > 0.55 ? "@" : core > 0.25 ? "8" : "o";
          const sc = palette.celestial;
          writeCell(col, row, ch, sc.r, sc.g, sc.b, 95);
        } else {
          const halo = 1 - (dist - rad) / (glowR - rad);
          if (halo > (theme === "day" ? 0.36 : 0.18)) {
            const ch = halo > 0.62 ? ":" : halo > 0.36 ? "." : "'";
            const gc = palette.celestialGlow;
            writeCell(col, row, ch, gc.r, gc.g, gc.b, 97.5);
          }
        }
      }
    }
  }

  // 2b. Real Tokyo Moon with true spherical lunar phase (new -> crescent -> quarter -> full -> waning)!
  if (theme !== "light" && astro.moon.visible && astro.moon.altitudeDeg > -2.5) {
    const cx = astro.moon.screenX;
    const cy = astro.moon.skyY * YARD_TOP_Y;
    const isDayMoon = theme === "day" || theme === "morning";
    const rad = isDayMoon ? 0.044 : 0.056;
    const glowR = isDayMoon ? rad * 1.15 : rad * 2.1;
    const elong = astro.moonPhase * Math.PI * 2;
    const sunX = Math.sin(elong);
    const sunZ = -Math.cos(elong);

    const minCol = Math.max(0, Math.floor((cx - glowR / aspect) * cols));
    const maxCol = Math.min(cols - 1, Math.ceil((cx + glowR / aspect) * cols));
    const minRow = Math.max(0, Math.floor((cy - glowR) * rows));
    const maxRow = Math.min(horizonRow - 1, Math.ceil((cy + glowR) * rows));

    // Crisp silver-ivory moon at night; pale ghost moon if up during daylight!
    const moonLitCol =
      theme === "night"
        ? palette.celestial
        : theme === "sunset"
          ? { r: 244, g: 232, b: 214 }
          : palette.cloudShade;
    const moonGlowCol =
      theme === "night"
        ? palette.celestialGlow
        : palette.skyGlyphMid;

    for (let row = minRow; row <= maxRow; row++) {
      const ny = (row + 0.5) / rows;
      const dy = ny - cy;
      for (let col = minCol; col <= maxCol; col++) {
        const nx = (col + 0.5) / cols;
        const dx = (nx - cx) * aspect;
        const dist = Math.hypot(dx, dy);
        if (dist > glowR) continue;

        if (dist <= rad) {
          const sx = dx / rad;
          const sy = dy / rad;
          const sz = Math.sqrt(Math.max(0, 1 - sx * sx - sy * sy));
          const lit = sx * sunX + sz * sunZ;

          if (lit > 0.04) {
            // Lit portion of lunar sphere (sculpted terminator shading!)
            const ch = isDayMoon
              ? lit > 0.55
                ? "o"
                : ":"
              : lit > 0.62
                ? "@"
                : lit > 0.34
                  ? "8"
                  : lit > 0.16
                    ? "S"
                    : "o";
            writeCell(col, row, ch, moonLitCol.r, moonLitCol.g, moonLitCol.b, 95);
          } else if (!isDayMoon && theme === "night" && dist > rad * 0.78 && (col + row) % 2 === 0) {
            // Subtle earthshine rim on dark side of crescent/new moon
            writeCell(col, row, ".", moonGlowCol.r, moonGlowCol.g, moonGlowCol.b, 97.5);
          }
        } else if (!isDayMoon && astro.moonIllumination > 0.12 && (col + row) % 2 === 0) {
          const g = Math.max(0, 1 - (dist - rad) / (glowR - rad)) * (0.4 + 0.6 * astro.moonIllumination);
          if (g > 0.28) {
            writeCell(col, row, g > 0.58 ? ":" : ".", moonGlowCol.r, moonGlowCol.g, moonGlowCol.b, 97.5);
          }
        }
      }
    }
  }

  // 3. Pure-ASCII character sky gradient + layered clouds (ZERO CSS gradients!)
  const cloudStretch = theme === "sunset" || theme === "morning" ? 1.55 : 2.2;
  const baseThreshold =
    theme === "day" ? 0.46 : theme === "sunset" ? 0.53 : theme === "morning" ? 0.54 : 0.68;
  const weatherCloudShift =
    weather.kind === "rain"
      ? -0.22
      : weather.kind === "cloudy"
        ? -0.17
        : weather.kind === "snow"
          ? -0.15
          : (0.25 - weather.cloudCover) * 0.12;
  const cloudThreshold = Math.max(0.24, Math.min(0.76, baseThreshold + weatherCloudShift));

  const cloudRamp: RGB[] = [
    lerpRGB(palette.cloudShade, palette.cloudLight, 0.0),
    lerpRGB(palette.cloudShade, palette.cloudLight, 0.25),
    lerpRGB(palette.cloudShade, palette.cloudLight, 0.5),
    lerpRGB(palette.cloudShade, palette.cloudLight, 0.75),
    lerpRGB(palette.cloudShade, palette.cloudLight, 1.0),
  ];

  // On bright paper clear skies, clouds carve bright white puffs; on overcast/rainy skies, draw moody cloud layers!
  const carveBrightClouds =
    (theme === "day" || theme === "morning") && weather.kind === "clear";

  for (let row = 0; row < horizonRow; row++) {
    const ny = row / Math.max(1, horizonRow - 1);
    const bandMask = Math.sin(Math.min(1, ny * 1.12) * Math.PI);
    const rowSkyRgb = sampleSkyRowColor(palette, ny);

    // Compute per-theme atmospheric character density (pure typography gradient!)
    let skyDensity = 0;
    if (theme === "day") {
      skyDensity = 0.66 * Math.pow(1 - ny, 0.72) + 0.08;
    } else if (theme === "morning") {
      skyDensity = ny < 0.45 ? 0.46 * (1 - ny * 1.35) + 0.08 : 0.12 + Math.pow((ny - 0.45) / 0.55, 1.15) * 0.48;
    } else if (theme === "sunset") {
      skyDensity = 0.08 + Math.pow(ny, 1.35) * 0.72;
    } else if (theme === "night") {
      skyDensity = ny > 0.45 ? Math.pow((ny - 0.45) / 0.55, 1.35) * 0.3 : 0;
    }
    if (weather.kind === "rain" || weather.kind === "cloudy") {
      skyDensity *= 0.65;
    }

    for (let col = 0; col < cols; col++) {
      const nx = col / cols;
      const inCloudBand = bandMask >= 0.14 || weather.kind !== "clear";
      const rawCloud = inCloudBand
        ? cloudDensity(nx, ny, elapsed, cloudStretch) * (0.62 + 0.38 * Math.max(0.2, bandMask))
        : 0;

      if (rawCloud > cloudThreshold) {
        const strength = Math.min(1, (rawCloud - cloudThreshold) / (1 - cloudThreshold));
        if (carveBrightClouds) {
          const isUnderside = ny > 0.44 || strength < 0.42;
          if (isUnderside) {
            const rimWeight = strength < 0.42 ? 0.24 + (0.42 - strength) * 0.5 : (ny - 0.38) * 0.65;
            const ch = sampleSculptGlyph(Math.min(0.46, rimWeight), col, row);
            if (ch !== " ") {
              const toneIdx = ny > 0.55 ? 0 : 1;
              const cc = cloudRamp[toneIdx];
              writeCell(col, row, ch, cc.r, cc.g, cc.b, 97);
            }
          }
          continue;
        } else {
          const litBias =
            weather.kind === "rain"
              ? strength * 0.22
              : theme === "sunset"
                ? ny * 0.68 + strength * 0.45
                : (1 - ny) * 0.55 + strength * 0.55;
          const toneIdx = Math.max(0, Math.min(4, Math.round(litBias * 4)));
          const colRgb = cloudRamp[toneIdx];
          const maxWeight =
            weather.kind === "rain"
              ? 0.54
              : weather.kind === "cloudy"
                ? 0.46
                : theme === "sunset"
                  ? 0.66
                  : theme === "light"
                    ? 0.34
                    : 0.36;
          const ch = sampleSculptGlyph(strength * maxWeight, col, row);
          if (ch !== " ") {
            writeCell(col, row, ch, colRgb.r, colRgb.g, colRgb.b, 97);
            continue;
          }
        }
      }

      if (skyDensity > 0.03) {
        const ch = sampleSkyWashGlyph(skyDensity, col, row);
        if (ch !== " ") {
          writeCell(col, row, ch, rowSkyRgb.r, rowSkyRgb.g, rowSkyRgb.b, 99.5);
        }
      }
    }
  }

  // 4. Distant rolling mountain / hill ridge silhouette along the horizon (continuous full width)
  for (let col = 0; col < cols; col++) {
    const nx = col / cols;
    const farH =
      Math.sin(nx * 5.2 + 0.6) * 0.036 +
      Math.sin(nx * 11.4 + 2.1) * 0.015 +
      0.072;
    const nearH =
      Math.sin(nx * 3.8 + 2.4) * 0.024 +
      Math.cos(nx * 8.6 + 0.5) * 0.011 +
      0.044;

    const farTop = Math.max(2, Math.floor((YARD_TOP_Y - farH) * rows));
    const nearTop = Math.max(2, Math.floor((YARD_TOP_Y - nearH) * rows));

    for (let row = farTop; row < horizonRow; row++) {
      const isNear = row >= nearTop;
      const hCol = isNear ? palette.hillNear : palette.hillFar;
      const depth = isNear ? 92 : 95;
      const ch =
        row === nearTop || row === farTop
          ? (col % 3 === 0 ? "^" : "~")
          : isNear
            ? (row + col) % 2 === 0
              ? ":"
              : ";"
            : ".";
      writeCell(col, row, ch, hCol.r, hCol.g, hCol.b, depth);
    }
  }

  // 5. Yard ground texture & nighttime warm fireflies (蛍)
  const gc = palette.groundTint;
  for (const sp of sky.specks) {
    const col = Math.floor(sp.x * cols);
    const row = Math.floor((YARD_TOP_Y + sp.z * (0.88 - YARD_TOP_Y)) * rows);
    const ch = weather.kind === "snow" ? (sp.ch === "." ? "*" : ".") : sp.ch;
    const colRgb = weather.kind === "snow" && palette.isDark ? palette.celestial : gc;
    writeCell(col, row, ch, colRgb.r, colRgb.g, colRgb.b, 96);
  }

  // 5b. Quiet grass and wildflowers across the yard: sparse at the horizon,
  // a little denser toward the viewer, deterministic so nothing shimmers.
  {
    const cover = weather.kind === "snow" ? 0.45 : 1;
    const flower = palette.monoMid;
    const lastRow = Math.floor(rows * 0.9);
    for (let row = horizonRow + 1; row < lastRow; row++) {
      const ny = (row / rows - YARD_TOP_Y) / (0.9 - YARD_TOP_Y);
      if (ny <= 0) continue;
      const density = (0.006 + Math.pow(ny, 1.25) * 0.055) * cover;
      for (let col = 0; col < cols; col++) {
        if (hashCell(col, row) > density) continue;
        const r = hashCell(col + 37, row + 19);
        const ch = r > 0.94 ? "*" : r > 0.58 ? "'" : r > 0.3 ? '"' : r > 0.14 ? "." : ",";
        const tint = ch === "*" ? flower : gc;
        writeCell(col, row, ch, tint.r, tint.g, tint.b, 96);
      }
    }
  }

  if (theme === "night" && weather.kind !== "rain") {
    const fc = palette.mote;
    for (const ff of sky.fireflies) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 1.15 * ff.speed + ff.phase);
      if (pulse < 0.35) continue;
      const fx = ff.x + Math.sin(elapsed * 0.26 * ff.speed + ff.phase) * 0.032;
      const fy = ff.y + Math.cos(elapsed * 0.34 * ff.speed + ff.phase * 1.3) * 0.018;
      const col = Math.round(fx * cols);
      const row = Math.round(fy * rows);
      const ch = pulse > 0.78 ? "*" : ".";
      writeCell(
        col,
        row,
        ch,
        Math.round(fc.r * pulse),
        Math.round(fc.g * pulse),
        Math.round(fc.b * pulse),
        90,
      );
    }
  }

  // 6. Ground-settled snow patches (stay visible and melt slowly even after snow stops!)
  if (sky.snowPatches.length > 0) {
    const snowFresh = palette.isDark ? palette.celestial : palette.monoMid;
    const snowMelting = palette.isDark ? palette.celestialGlow : palette.monoMuted;
    for (const p of sky.snowPatches) {
      const col = Math.floor(p.x * cols);
      const row = Math.floor((YARD_TOP_Y + p.z * (0.9 - YARD_TOP_Y)) * rows);
      if (p.age < p.holdDur) {
        writeCell(col, row, p.ch, snowFresh.r, snowFresh.g, snowFresh.b, 91);
      } else {
        const meltT = (p.age - p.holdDur) / Math.max(0.01, p.meltDur);
        const ch = meltT < 0.35 ? ":" : meltT < 0.72 ? "." : "'";
        writeCell(col, row, ch, snowMelting.r, snowMelting.g, snowMelting.b, 92);
      }
    }
  }

  // 7. Gentle rain ripples on the yard
  if (sky.rainRipples.length > 0) {
    const ripCol = palette.isDark ? palette.celestialGlow : palette.cloudShade;
    for (const r of sky.rainRipples) {
      const t = r.age / Math.max(0.01, r.maxAge);
      const col = Math.floor(r.x * cols);
      const row = Math.floor((YARD_TOP_Y + r.z * (0.88 - YARD_TOP_Y)) * rows);
      const ch = t < 0.3 ? "." : t < 0.68 ? "o" : "~";
      writeCell(col, row, ch, ripCol.r, ripCol.g, ripCol.b, 89);
    }
  }

  // 8. Pure-ASCII Weather Precipitation (Calm Drizzle / Soft Snow) strictly inside the character grid!
  if (weather.kind === "rain") {
    const rainCol = palette.isDark ? palette.celestialGlow : palette.cloudShade;
    const dropCount = Math.max(10, Math.round(cols * 0.14));
    for (let i = 0; i < dropCount; i++) {
      const seed = (i * 2654435761) >>> 0;
      const speed = 0.3 + ((seed & 63) / 63) * 0.18;
      const x0 = ((seed >>> 6) & 1023) / 1024;
      const y0 = ((seed >>> 16) & 1023) / 1024;
      const fall = (y0 + elapsed * speed) % 1;
      const fx = (x0 - fall * 0.06 + 1) % 1;
      const col = Math.floor(fx * cols);
      const row = Math.floor(fall * rows);
      const isFront = i % 5 === 0;
      const depth = isFront ? 4 : 88;
      writeCell(col, row, isFront ? "/" : "'", rainCol.r, rainCol.g, rainCol.b, depth);
    }
  } else if (weather.kind === "snow") {
    const snowCol = palette.isDark ? palette.celestial : palette.monoMid;
    const flakeCount = Math.max(16, Math.round(cols * 0.24));
    for (let i = 0; i < flakeCount; i++) {
      const seed = (i * 1597334677) >>> 0;
      const speed = 0.065 + ((seed & 63) / 63) * 0.05;
      const x0 = ((seed >>> 6) & 1023) / 1024;
      const y0 = ((seed >>> 16) & 1023) / 1024;
      const phase = ((seed >>> 24) & 255) / 40;
      const fall = (y0 + elapsed * speed) % 1;
      const sway = Math.sin(elapsed * 0.65 + phase) * 0.026;
      const col = Math.floor(((x0 + sway + 1) % 1) * cols);
      const row = Math.floor(fall * rows);
      const isFront = i % 4 === 0;
      const ch = isFront ? "*" : i % 3 === 0 ? "+" : ".";
      writeCell(col, row, ch, snowCol.r, snowCol.g, snowCol.b, isFront ? 4 : 88);
    }
  }
}
