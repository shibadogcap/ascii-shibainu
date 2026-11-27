import type { SkyAstronomy } from "./astronomy";
import type { ThemePalette } from "./palette";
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
export declare function createSkyState(rng: () => number): SkyState;
export declare function updateSkyState(sky: SkyState, dt: number, rng: () => number, weatherKind?: WeatherKind): void;
export type CellWriter = (col: number, row: number, ch: string, r: number, g: number, b: number, depth: number) => void;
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
export declare function renderTimeOfDaySky(writeCell: CellWriter, cols: number, rows: number, elapsed: number, theme: ResolvedTheme, palette: ThemePalette, bgStyle: BackgroundStyle, sky: SkyState, astro: SkyAstronomy, weather: WeatherSnapshot): void;
