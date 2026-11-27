import type { ResolvedTheme } from "./types";
export interface GeoLocation {
    lat: number;
    lon: number;
    /** Timezone offset from UTC in minutes (Tokyo JST = +540). */
    tzOffsetMin?: number;
    label?: string;
}
/** Default observation point: Tokyo, Japan (JST, UTC+9). */
export declare const TOKYO_LOCATION: Readonly<Required<GeoLocation>>;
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
/**
 * Computes solar & lunar positions, lunar phase, and automatic time-of-day state
 * for any Date and geographic location (defaults to Tokyo, Japan).
 *
 * Uses Meeus / NOAA low-precision astronomical formulas (zero external dependencies;
 * solar accuracy ~0.01°, lunar accuracy ~0.5°, phase accuracy <1 hour).
 */
export declare function computeSkyAstronomy(date?: Date, location?: GeoLocation): SkyAstronomy;
/** Traditional Japanese lunar phase name for a given lunar age in days [0..29.53). */
export declare function moonAgeToJapaneseName(ageDays: number): string;
/**
 * Convenience helper: calculates exact lunar age, phase, illumination, and Japanese phase name
 * directly from any Date or `"YYYY-MM-DD"` string (evaluated at local noon JST by default).
 */
export declare function getMoonAge(dateInput: Date | string, location?: GeoLocation): {
    dateLabel: string;
    moonAgeDays: number;
    moonPhase: number;
    moonIllumination: number;
    moonPhaseNameJa: string;
};
/**
 * Parses a user-supplied date/time value into a Date in the target location's timezone.
 * Accepts:
 *  - `Date`: used directly
 *  - `number`: minutes since local midnight [0..1440] on `baseDate`'s local calendar date
 *  - `string`: `"YYYY-MM-DD"` (preserves `baseDate`'s local clock), `"HH:MM"` (preserves `baseDate`'s local date), or ISO-8601
 */
export declare function resolveTimeInput(input: Date | string | number, location?: GeoLocation, baseDate?: Date): Date;
/** Returns a concise Japanese compass label for an azimuth in degrees. */
export declare function azimuthToJapanese(azDeg: number): string;
