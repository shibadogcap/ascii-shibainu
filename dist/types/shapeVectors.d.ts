/**
 * Curated 6D shape-vector contour matcher (inspired by Alex Harri's
 * "ASCII characters are not pixels") + sculptural mezzotint tonal ramp
 * (inspired by stackedlol/ascii-sharks).
 *
 * Separating calligraphic contour glyphs from organic interior tonal glyphs
 * eliminates noisy "alphabet soup" while keeping silhouettes razor-sharp.
 */
/** Sculptural organic tonal ramp for 3D-lit interiors (mezzotint ink wash). */
export declare const SCULPT_RAMP = " .'`^,:;~-+*o%S8#@";
/** 6 staggered circular sampling regions in normalized cell coordinates [0..1]. */
export declare const SAMPLE_CIRCLES: ReadonlyArray<[number, number]>;
export declare function sampleSculptGlyph(weight: number, col: number, row: number): string;
export declare class ShapeVectorMatcher {
    readonly chars: string;
    private readonly vectors;
    private readonly cache;
    constructor(fontFamily: string);
    private calibrate;
    private fallbackCalibration;
    match(v0: number, v1: number, v2: number, v3: number, v4: number, v5: number, contrast: number): string;
}
