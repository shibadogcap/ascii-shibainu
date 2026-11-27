import type { CoatPalette, RGB } from "./palette";
import type { ShibaPose3D, Vec3 } from "./shibaRig";
/** Semantic material IDs returned by the 3D Shiba SDF. */
export declare const MAT_PRIMARY = 0;
export declare const MAT_URAJIRO = 1;
export declare const MAT_EAR_INNER = 2;
export declare const MAT_INK = 3;
export declare const MAT_BROW = 4;
export declare const MAT_COLLAR = 5;
export declare const MAT_BELL = 6;
export declare const MAT_TONGUE = 7;
/** Gentle elevated camera pitch (~18 deg) so 360-degree yard movement reads with natural depth. */
export declare const CAM_PITCH_RAD = 0.31;
export declare const CAM_COS_P: number;
export declare const CAM_SIN_P: number;
export interface PreparedShibaSDF {
    pose: ShibaPose3D;
    cosYaw: number;
    sinYaw: number;
    cosHeadPitch: number;
    sinHeadPitch: number;
    cosHeadYaw: number;
    sinHeadYaw: number;
    cosEar: number;
    sinEar: number;
    /** Flattened [x, y, z, r] tuples for the 3D curled tail */
    tailPts: Float32Array;
    tailCx: number;
    tailCy: number;
    /** Tight bounding sphere in camera-projected space */
    boundScreenX: number;
    boundScreenY: number;
    boundR: number;
    collarA: Vec3;
    collarB: Vec3;
    bellPos: Vec3;
}
export declare function prepareShibaSDF(pose: ShibaPose3D): PreparedShibaSDF;
/**
 * Evaluates the 3D signed distance to the Shiba Inu body in Shiba-local space.
 * Supports smooth 3D lateral spine bending during curved turns!
 */
export declare function evalShibaSDF(s: PreparedShibaSDF, px: number, py: number, pz: number): number;
export declare function classifyShibaMaterial(s: PreparedShibaSDF, px: number, py: number, pz: number, hasCollar: boolean, isKuro: boolean): number;
export interface RayHit {
    hit: boolean;
    lx: number;
    ly: number;
    lz: number;
    nx: number;
    ny: number;
    nz: number;
    mat: number;
    depth: number;
    minDist: number;
}
export declare function createRayHit(): RayHit;
/**
 * High-speed zero-allocation orthographic 3D sphere-tracer with gentle 18-deg
 * elevated camera pitch so Shibas walking in all 360 degrees read with depth.
 */
export declare function traceShibaRay(s: PreparedShibaSDF, wx: number, wy: number, hasCollar: boolean, isKuro: boolean, computeShading: boolean, out: RayHit): boolean;
/** Computes sculptural 3D lighting driven by the active time-of-day sun/moon direction & rim tint. */
export declare function shadeShibaHit(hit: RayHit, coat: CoatPalette, palette: {
    isDark: boolean;
    lightDir: readonly [number, number, number];
    rimColor: RGB;
    rimStrength: number;
    monoInk: RGB;
}, isShadedMono: boolean, lightDirOverride?: readonly [number, number, number]): {
    weight: number;
    r: number;
    g: number;
    b: number;
};
