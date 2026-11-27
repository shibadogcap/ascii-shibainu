import type { GeoLocation, SkyAstronomy } from "./astronomy";
import type { WeatherOption, WeatherSnapshot } from "./weather";
/** Coat variations of the Shiba Inu. */
export type ShibaCoat = "aka" | "kuro" | "shiro" | "goma";
/** Time-of-day / visual themes, including real-clock `auto`. */
export type ShibaTheme = "morning" | "day" | "sunset" | "night" | "light" | "dark" | "auto";
/** Resolved concrete theme applied to the canvas. */
export type ResolvedTheme = "morning" | "day" | "sunset" | "night" | "light";
/** Rendering pipeline stage / Shiba drawing style (inspired by ascii-sharks blueprints). */
export type ShibaStage = "skeleton" | "silhouette" | "shaded" | "full";
/** Independent drawing style for the Shiba Inu. */
export type ShibaStyle = ShibaStage;
/** Independent drawing style for the background sky & landscape. */
export type BackgroundStyle = "scenic" | "minimal" | "line" | "none";
/** Autonomous and interactive Shiba Inu behaviors. */
export type ShibaBehavior = "trot" | "zoomies" | "sit" | "nap" | "sniff" | "hop" | "stretch" | "kyohi";
/** Structured ball-fetch cycle phases. */
export type FetchPhase = "idle" | "alert" | "chasing" | "pickup" | "returning" | "presenting";
/** Individual Shiba configuration in a cast list. */
export interface ShibaCastItem {
    coat?: ShibaCoat;
    /** Relative scale multiplier (1 = default size). */
    size?: number;
    /** Initial behavior state. */
    behavior?: ShibaBehavior;
    /** Normalized horizontal starting position [0..1]. */
    x?: number;
    /** Normalized depth position on the 2D yard [0..1] (0 = back, 1 = front). */
    lane?: number;
    /** Initial facing direction (1 = right, -1 = left). */
    facing?: 1 | -1;
    /** Whether to draw the traditional collar & bell. */
    collar?: boolean;
}
/** Configuration options for ShibaEngine / mountShiba. */
export interface ShibaEngineOptions {
    /** Time-of-day theme ("morning", "day", "sunset", "night", "light", "dark", or "auto"). */
    theme?: ShibaTheme;
    /**
     * Optional clock time (Date, "HH:MM", ISO string, or local minutes 0..1440).
     * Automatically determines sky state, Tokyo sun/moon positions, lunar phase, and lighting.
     */
    time?: Date | string | number;
    /** Geographic location for sun/moon & weather calculation (defaults to Tokyo, Japan). */
    location?: GeoLocation;
    /** Weather mode ("auto" fetches live Tokyo weather via Open-Meteo, or manual "clear"|"cloudy"|"rain"|"snow"). */
    weather?: WeatherOption;
    /** Drawing style for the Shiba Inu ("skeleton", "silhouette", "shaded", or "full"). */
    shibaStyle?: ShibaStyle;
    /** Alias for `shibaStyle` (kept for backward compatibility). */
    stage?: ShibaStage;
    /** Independent background style ("scenic", "minimal", "line", or "none"). */
    bgStyle?: BackgroundStyle;
    /** Enable mouse/touch interaction (gaze, petting, click-to-throw ball). */
    pointer?: boolean;
    /** Render a single settled frame instead of animating continuously. */
    still?: boolean;
    /** Keep the Shiba wholly inside the yard bounds. */
    contain?: boolean;
    /** Draw background environment (alias: false behaves like bgStyle: "none"). */
    environment?: boolean;
    /** Height of each ASCII character cell in CSS pixels, or `"auto"` to scale smoothly with any canvas resolution (default: `"auto"`). */
    cellHeight?: number | "auto";
    /** Optional explicit logical width in CSS pixels (overrides element bounding width). */
    width?: number;
    /** Optional explicit logical height in CSS pixels (overrides element bounding height). */
    height?: number;
    /** Optional device pixel ratio override (default: `min(2, window.devicePixelRatio)`). */
    dpr?: number;
    /** Upper bound on the render frame rate (default: 60). */
    maxFps?: number;
    /** Automatically pause rendering when scrolled off-screen or tab is hidden (default: true). */
    pauseWhenHidden?: boolean;
    /** Automatically fall back to a settled still frame when `prefers-reduced-motion: reduce` is enabled (default: true). */
    respectReducedMotion?: boolean;
    /** Shape-vector contrast enhancement exponent (default: 1.9). */
    contrast?: number;
    /** Monospace font stack used for both glyph calibration and rendering. */
    fontFamily?: string;
    /** Deterministic PRNG seed for reproducible stills. */
    seed?: number;
}
/** Lightweight handle returned by mountShiba(). */
export interface ShibaController {
    setTheme(theme: ShibaTheme): void;
    /** Set a specific time (Date, "HH:MM", ISO string, minutes 0..1440) or null for live clock. */
    setTime(time: Date | string | number | null): void;
    /** Returns current computed solar/lunar positions & automatic time-of-day state. */
    getAstronomy(): SkyAstronomy;
    /** Set weather mode ("auto" | "clear" | "cloudy" | "rain" | "snow"). */
    setWeather(weather: WeatherOption): void;
    /** Returns currently active weather snapshot (live Tokyo forecast or manual). */
    getWeather(): WeatherSnapshot;
    /** Re-fetches live weather for the configured location (default: Tokyo). */
    refreshWeather(): Promise<WeatherSnapshot>;
    setShibaStyle(style: ShibaStyle): void;
    setBgStyle(style: BackgroundStyle): void;
    setStage(stage: ShibaStage): void;
    setCoat(coat: ShibaCoat): void;
    setCast(cast: ShibaCastItem[]): void;
    setCellHeight(cellHeight: number | "auto"): void;
    /** Override explicit logical resolution (or pass undefined to resume auto-tracking CSS size). */
    setSize(width?: number, height?: number): void;
    setEnvironment(enabled: boolean): void;
    setBehaviorAll(behavior: ShibaBehavior): void;
    tossBall(normX?: number, normY?: number): void;
    petNearest(normX?: number, normY?: number): void;
    /** Summon a friendly guest Shiba Inu for a playful chase & frolic (also happens automatically ~every 5 min on wide screens). */
    triggerVisitor(): void;
    toAsciiText(): string;
    pause(): void;
    resume(): void;
    destroy(): void;
}
