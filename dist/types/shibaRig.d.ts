import type { FetchPhase, ShibaBehavior, ShibaCastItem, ShibaCoat } from "./types";
/** Deterministic PRNG (Mulberry32). */
export declare function createRng(seed: number): () => number;
export interface Vec3 {
    x: number;
    y: number;
    z: number;
}
export interface FrontLegPose {
    root: Vec3;
    elbow: Vec3;
    paw: Vec3;
}
export interface HindLegPose {
    root: Vec3;
    stifle: Vec3;
    hock: Vec3;
    paw: Vec3;
}
/**
 * Full 3D articulated Shiba pose in Shiba-local coordinates:
 *  - ground plane: y = 0
 *  - +x: forward (heading direction)
 *  - +y: up
 *  - +z: dog's right side
 */
export interface ShibaPose3D {
    heading: number;
    spineBend: number;
    hip: Vec3;
    waist: Vec3;
    chest: Vec3;
    neckMid: Vec3;
    head: Vec3;
    headPitch: number;
    headYaw: number;
    earTilt: number;
    earTwitch: number;
    tailBase: Vec3;
    tailPitch: number;
    tailWag: number;
    tailCurl: number;
    frontRight: FrontLegPose;
    frontLeft: FrontLegPose;
    hindRight: HindLegPose;
    hindLeft: HindLegPose;
    eyeState: "open" | "blink" | "happy" | "sleep";
    tongueAmount: number;
    cheekSquish: number;
    breath: number;
    napBlend: number;
    sitBlend: number;
}
export interface FloatingParticle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
    glyph: string;
    subtle: boolean;
    kind?: "sleep" | "dust" | "spark" | "bark";
}
/** 3D ball on the 2D yard ground plane (x, z in [0..1], h = height above ground). */
export interface RollingBall {
    active: boolean;
    x: number;
    z: number;
    h: number;
    vx: number;
    vz: number;
    vh: number;
    age: number;
    caughtBy: number | null;
    /** True once dropped right in front of the user while Shiba waits expectantly */
    presented: boolean;
}
/** Normalized 2D yard vertical screen bounds (spacious yard below painted sky). */
export declare const YARD_TOP_Y = 0.45;
export declare const YARD_BOT_Y = 0.89;
export declare function yardZToScreenY(z: number, height: number): number;
export declare function screenYToYardZ(screenY: number, height: number): number;
export declare class ShibaActor {
    readonly id: number;
    coat: ShibaCoat;
    size: number;
    collar: boolean;
    /** Normalized 2D yard position [0..1] x [0..1] */
    x: number;
    z: number;
    /** Continuous metric world position in body-lengths (used for exact zero-slip foot anchors!) */
    worldX: number;
    worldZ: number;
    /** Continuous 360-degree heading (0 = +X right, PI/2 = +Z toward camera) */
    heading: number;
    /** Forward ground speed in body-lengths / second */
    speed: number;
    /** Actual angular velocity (rad/s), strictly limited by bicycle turning radius! */
    turnRate: number;
    /** Smoothed lateral spine bend into curves */
    spineBend: number;
    behavior: ShibaBehavior;
    /** Structured 5-phase fetch state machine */
    fetchPhase: FetchPhase;
    fetchTimer: number;
    /** Head dip animation during pickup / ball drop [0..1] */
    dipBlend: number;
    /** Current time-of-day mood ("morning" | "day" | "sunset" | "night") */
    dayPhase: "morning" | "day" | "sunset" | "night";
    /** Guest visitor playdate state */
    isVisitor: boolean;
    visitorEntered: boolean;
    playMode: "none" | "greet" | "chase" | "flee" | "stroll" | "orbit" | "chill" | "leave";
    playPartner: ShibaActor | null;
    playSign: 1 | -1;
    playAnchorX: number;
    playAnchorZ: number;
    exitX: number;
    targetX: number;
    targetZ: number;
    cruiseSpeed: number;
    jumpOffset: number;
    jumpVel: number;
    time: number;
    behaviorTimer: number;
    blinkTimer: number;
    blinkDuration: number;
    earTwitchTimer: number;
    petTimer: number;
    particleTimer: number;
    /** Distance-locked gait cycle [0..1) driving exact 4-beat walk <-> diagonal trot phases */
    private gaitPhase;
    private readonly feet;
    sitBlend: number;
    napBlend: number;
    sniffBlend: number;
    kyohiBlend: number;
    runBlend: number;
    lookPitch: number;
    lookYaw: number;
    smoothTongue: number;
    wagBoost: number;
    private readonly rng;
    constructor(id: number, item: ShibaCastItem, rng: () => number);
    snapBlendsToBehavior(): void;
    setBehavior(behavior: ShibaBehavior, duration?: number): void;
    /** Called when a new ball is thrown so the Shiba reacts immediately & cleanly. */
    notifyBallThrown(dayPhase?: "morning" | "day" | "sunset" | "night"): void;
    private pickWanderTarget;
    pet(particles: FloatingParticle[], screenX: number, screenY: number, scalePx: number): void;
    getScalePx(width: number, height: number): number;
    getScreenX(width: number): number;
    getGroundY(height: number): number;
    private updateWorldFootAnchors;
    update(dt: number, width: number, height: number, contain: boolean, peers: ReadonlyArray<ShibaActor>, pointer: {
        active: boolean;
        x: number;
        y: number;
    } | null, ball: RollingBall, particles: FloatingParticle[], dayPhase?: "morning" | "day" | "sunset" | "night"): void;
    private pickNextBehavior;
    computePose(): ShibaPose3D;
}
