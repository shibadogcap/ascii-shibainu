import type { ResolvedTheme, ShibaCoat, ShibaTheme } from "./types";
export interface RGB {
    r: number;
    g: number;
    b: number;
}
export interface CoatPalette {
    primary: RGB;
    highlight: RGB;
    shadow: RGB;
    urajiro: RGB;
    earInner: RGB;
    ink: RGB;
    brow: RGB;
    collar: RGB;
    bell: RGB;
    tongue: RGB;
}
export interface ThemePalette {
    isDark: boolean;
    /** Pure flat single-color canvas background (zero CSS gradients — all atmosphere is ASCII characters). */
    background: string;
    /** ASCII character sky gradient tones [zenith, midSky, horizon] rendered via Bayer dithering. */
    skyGlyphTop: RGB;
    skyGlyphMid: RGB;
    skyGlyphHorizon: RGB;
    /** 3D key light direction in camera space [x, y, z] matching the sun/moon */
    lightDir: readonly [number, number, number];
    /** Subtle colored rim-light tint blended on grazing edges of the Shiba */
    rimColor: RGB;
    rimStrength: number;
    monoInk: RGB;
    monoMid: RGB;
    monoMuted: RGB;
    monoAccent: RGB;
    cloudLight: RGB;
    cloudShade: RGB;
    celestial: RGB;
    celestialGlow: RGB;
    hillFar: RGB;
    hillNear: RGB;
    groundTint: RGB;
    mote: RGB;
    shadow: RGB;
    ball: RGB;
    coats: Record<ShibaCoat, CoatPalette>;
}
export declare const THEME_PALETTES: Record<ResolvedTheme, ThemePalette>;
export declare function resolveTheme(theme: ShibaTheme): ResolvedTheme;
export declare const ALL_COATS: readonly ShibaCoat[];
export declare const COAT_LABELS: Record<ShibaCoat, {
    en: string;
    ja: string;
}>;
/** Smoothly interpolates two complete ThemePalettes (flat background, ASCII sky tones, hills, & coats). */
export declare function blendThemePalette(a: ThemePalette, b: ThemePalette, rawT: number): ThemePalette;
