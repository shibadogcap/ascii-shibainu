import type { FetchPhase, ShibaBehavior, ShibaCastItem, ShibaCoat } from "./types";

/** Deterministic PRNG (Mulberry32). */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

/**
 * World-space ground-pinned foot state in Shiba body-length metric coordinates.
 * While `stepProgress >= 1`, `(wx, wz)` is strictly nailed to the floor (zero slip,
 * zero moonwalk, zero sideways orbit during turns!).
 */
interface FootAnchor {
  /** Local rest socket under shoulder/hip */
  sockX: number;
  sockZ: number;
  /** Current world ground position in body-lengths */
  wx: number;
  wz: number;
  /** Current lift height in body-lengths */
  wy: number;
  /** Step arc start & target */
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  /** [0..1]: < 1 while swinging in air, 1 when firmly planted */
  stepProgress: number;
  stepDuration: number;
  stepLift: number;
}

/** Normalized 2D yard vertical screen bounds (spacious yard below painted sky). */
export const YARD_TOP_Y = 0.45;
export const YARD_BOT_Y = 0.89;
const YARD_PERSP_POW = 1.38;

export function yardZToScreenY(z: number, height: number): number {
  const cz = clamp(z, 0, 1);
  return height * (YARD_TOP_Y + Math.pow(cz, YARD_PERSP_POW) * (YARD_BOT_Y - YARD_TOP_Y));
}

export function screenYToYardZ(screenY: number, height: number): number {
  const norm = clamp(
    (screenY / Math.max(1, height) - YARD_TOP_Y) / (YARD_BOT_Y - YARD_TOP_Y),
    0,
    1,
  );
  return clamp(Math.pow(norm, 1 / YARD_PERSP_POW), 0.06, 0.96);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function angleDiff(target: number, current: number): number {
  let d = (target - current) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function solve2BoneXY(
  root: Vec3,
  target: Vec3,
  l1: number,
  l2: number,
): { mid: Vec3; paw: Vec3 } {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = Math.max(0.001, (l1 + l2) * 0.99);
  const minReach = Math.abs(l1 - l2) + 0.015;
  const dist = clamp(rawDist, minReach, maxReach);

  const baseAngle = Math.atan2(dy, dx);
  const cosA = clamp(
    (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist),
    -1,
    1,
  );
  const jointAngle = baseAngle - Math.acos(cosA);

  const mid: Vec3 = {
    x: root.x + Math.cos(jointAngle) * l1,
    y: Math.max(0.055, root.y + Math.sin(jointAngle) * l1),
    z: lerp(root.z, target.z, 0.5),
  };

  const scale = rawDist > maxReach && rawDist > 1e-4 ? maxReach / rawDist : 1;
  const paw: Vec3 = {
    x: root.x + dx * scale,
    y: Math.max(0.032, root.y + dy * scale),
    z: target.z,
  };
  return { mid, paw };
}

function solveCanineHindLeg(
  hip: Vec3,
  pawTarget: Vec3,
  sitBlend: number,
  napBlend: number,
): HindLegPose {
  const fold = Math.max(sitBlend, napBlend);
  const pawRelX = pawTarget.x - hip.x;
  const lift = Math.max(0, pawTarget.y - PAW_Y);

  // Canine femur pivots forward on swing/protraction and extends backward on push-off!
  const femurLen = lerp(0.195, 0.165, fold);
  const femurAngle =
    lerp(-1.24, -0.58, fold) +
    clamp(pawRelX * 1.45 + lift * 1.5, -0.44, 0.56) * (1 - fold * 0.75);

  const stifle: Vec3 = {
    x: hip.x + Math.cos(femurAngle) * femurLen,
    y: Math.max(0.1, hip.y + Math.sin(femurAngle) * femurLen),
    z: hip.z * 1.03,
  };
  const lower = solve2BoneXY(stifle, pawTarget, 0.185, 0.195);
  return {
    root: hip,
    stifle,
    hock: lower.mid,
    paw: lower.paw,
  };
}

const PAW_Y = 0.035;

export class ShibaActor {
  readonly id: number;
  coat: ShibaCoat;
  size: number;
  collar: boolean;

  /** Normalized 2D yard position [0..1] x [0..1] */
  x: number;
  z: number;
  /** Continuous metric world position in body-lengths (used for exact zero-slip foot anchors!) */
  worldX = 0;
  worldZ = 0;

  /** Continuous 360-degree heading (0 = +X right, PI/2 = +Z toward camera) */
  heading: number;
  /** Forward ground speed in body-lengths / second */
  speed = 0;
  /** Actual angular velocity (rad/s), strictly limited by bicycle turning radius! */
  turnRate = 0;
  /** Smoothed lateral spine bend into curves */
  spineBend = 0;

  behavior: ShibaBehavior;
  /** Structured 5-phase fetch state machine */
  fetchPhase: FetchPhase = "idle";
  fetchTimer = 0;
  /** Head dip animation during pickup / ball drop [0..1] */
  dipBlend = 0;

  /** Current time-of-day mood ("morning" | "day" | "sunset" | "night") */
  dayPhase: "morning" | "day" | "sunset" | "night" = "day";
  /** Guest visitor playdate state */
  isVisitor = false;
  visitorEntered = false;
  playMode: "none" | "greet" | "chase" | "flee" | "stroll" | "orbit" | "chill" | "leave" = "none";
  playPartner: ShibaActor | null = null;
  playSign: 1 | -1 = 1;
  playAnchorX = 0.5;
  playAnchorZ = 0.56;
  exitX = 1.18;

  targetX: number;
  targetZ: number;
  cruiseSpeed = 0.56;

  jumpOffset = 0;
  jumpVel = 0;

  time: number;
  behaviorTimer: number;
  blinkTimer: number;
  blinkDuration = 0;
  earTwitchTimer: number;
  petTimer = 0;
  particleTimer = 0;

  /** Distance-locked gait cycle [0..1) driving exact 4-beat walk <-> diagonal trot phases */
  private gaitPhase = 0;
  // World-space planted foot anchors: [0: FR, 1: FL, 2: HR, 3: HL]
  private readonly feet: [FootAnchor, FootAnchor, FootAnchor, FootAnchor];

  // Smooth posture blends
  sitBlend = 0;
  napBlend = 0;
  sniffBlend = 0;
  kyohiBlend = 0;
  runBlend = 0;
  lookPitch = 0;
  lookYaw = 0;
  smoothTongue = 0;
  wagBoost = 0;

  private readonly rng: () => number;

  constructor(id: number, item: ShibaCastItem, rng: () => number) {
    this.id = id;
    this.rng = rng;
    this.coat = item.coat ?? "aka";
    this.size = item.size ?? 1;
    this.collar = item.collar ?? true;
    this.x = item.x ?? 0.46;
    this.z = item.lane ?? 0.62;
    this.behavior = item.behavior ?? "trot";

    const facing = item.facing ?? 1;
    this.heading = facing === 1 ? 0.22 : Math.PI - 0.22;

    this.targetX = clamp(this.x + Math.cos(this.heading) * 0.28, 0.18, 0.82);
    this.targetZ = clamp(this.z + Math.sin(this.heading) * 0.24, 0.2, 0.82);
    this.cruiseSpeed = 0.55 + rng() * 0.28;

    this.time = rng() * 10;
    this.behaviorTimer = 5.5 + rng() * 5.5;
    this.blinkTimer = 2.4 + rng() * 4.0;
    this.earTwitchTimer = 3.5 + rng() * 5.5;

    // Initialize 4 ground-pinned foot anchors cleanly under shoulders & hips
    const makeFoot = (sockX: number, sockZ: number): FootAnchor => {
      const ch = Math.cos(this.heading);
      const sh = Math.sin(this.heading);
      const wx = this.worldX + sockX * ch - sockZ * sh;
      const wz = this.worldZ + sockX * sh + sockZ * ch;
      return {
        sockX,
        sockZ,
        wx,
        wz,
        wy: PAW_Y,
        startX: wx,
        startZ: wz,
        targetX: wx,
        targetZ: wz,
        stepProgress: 1,
        stepDuration: 0.26,
        stepLift: 0.06,
      };
    };

    this.feet = [
      makeFoot(0.305, 0.088), // 0: FR (cleanly under chest front)
      makeFoot(0.305, -0.088), // 1: FL
      makeFoot(-0.31, 0.092), // 2: HR
      makeFoot(-0.31, -0.092), // 3: HL
    ];

    this.snapBlendsToBehavior();
  }

  snapBlendsToBehavior(): void {
    this.sitBlend = this.behavior === "sit" ? 1 : 0;
    this.napBlend = this.behavior === "nap" ? 1 : 0;
    this.sniffBlend = this.behavior === "sniff" ? 1 : 0;
    this.kyohiBlend = this.behavior === "stretch" || this.behavior === "kyohi" ? 1 : 0;
    this.runBlend = this.behavior === "zoomies" ? 1 : 0;
    this.smoothTongue = this.behavior === "zoomies" ? 1 : 0;
    this.speed =
      this.behavior === "zoomies"
        ? 1.7
        : this.behavior === "trot"
          ? this.cruiseSpeed
          : 0;

    // Give a natural forward-reaching stride snapshot for `still: true`
    const ch = Math.cos(this.heading);
    const sh = Math.sin(this.heading);
    const offsets =
      this.behavior === "trot" || this.behavior === "zoomies"
        ? [0.09, -0.05, -0.06, 0.09]
        : [0.02, -0.02, -0.02, 0.02];
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i];
      const lx = f.sockX + offsets[i];
      f.wx = this.worldX + lx * ch - f.sockZ * sh;
      f.wz = this.worldZ + lx * sh + f.sockZ * ch;
      f.wy = i === 1 && this.behavior === "trot" ? PAW_Y + 0.045 : PAW_Y;
      f.stepProgress = 1;
    }
  }

  setBehavior(behavior: ShibaBehavior, duration?: number): void {
    this.fetchPhase = "idle";
    this.behavior = behavior;
    this.behaviorTimer = duration ?? 5.5 + this.rng() * 6;
    if (behavior === "trot") {
      this.pickWanderTarget();
      this.cruiseSpeed = 0.5 + this.rng() * 0.42;
    } else if (behavior === "zoomies") {
      this.pickWanderTarget();
    } else if (behavior === "hop") {
      this.jumpVel = 1.15;
      this.wagBoost = 0.85;
    }
  }

  /** Called when a new ball is thrown so the Shiba reacts immediately & cleanly. */
  notifyBallThrown(dayPhase: "morning" | "day" | "sunset" | "night" = this.dayPhase): void {
    this.dayPhase = dayPhase;
    this.fetchPhase = "alert";
    // Daytime: instant eager bolt! Nighttime: brief sleepy wake-up beat before trotting after it!
    this.fetchTimer =
      dayPhase === "day"
        ? 0.06
        : dayPhase === "morning"
          ? 0.14
          : dayPhase === "sunset"
            ? 0.18
            : 0.42;
    this.behavior = dayPhase === "day" ? "zoomies" : "trot";
    this.wagBoost = dayPhase === "day" ? 0.95 : 0.65;
  }

  private pickWanderTarget(): void {
    // Prefer gentle forward/diagonal waypoints across the wide yard (natural wide arcs!)
    const baseH = this.heading;
    for (let attempt = 0; attempt < 8; attempt++) {
      const spread = (this.rng() - 0.5) * Math.PI * 1.15;
      const dist = 0.28 + this.rng() * 0.36;
      const tx = this.x + Math.cos(baseH + spread) * dist;
      const tz = this.z + Math.sin(baseH + spread) * dist;
      if (tx >= 0.12 && tx <= 0.88 && tz >= 0.12 && tz <= 0.88) {
        this.targetX = tx;
        this.targetZ = tz;
        return;
      }
    }
    this.targetX = 0.18 + this.rng() * 0.64;
    this.targetZ = 0.16 + this.rng() * 0.68;
  }

  pet(
    particles: FloatingParticle[],
    screenX: number,
    screenY: number,
    scalePx: number,
  ): void {
    this.petTimer = 2.6;
    this.wagBoost = 1.0;
    if (this.behavior === "nap") {
      this.setBehavior("sit", 5.5);
    }
    particles.push({
      x: screenX + Math.cos(this.heading) * scalePx * 0.24,
      y: screenY - scalePx * 0.92,
      vx: (this.rng() - 0.5) * 10,
      vy: -16 - this.rng() * 6,
      life: 0,
      maxLife: 1.15,
      glyph: "*",
      subtle: false,
      kind: "spark",
    });
  }

  getScalePx(width: number, height: number): number {
    // Strong 3D perspective depth: genuinely small near the distant horizon (0.42x),
    // full and vivid in the foreground (1.20x), adapting cleanly to any resolution!
    const base = Math.min(width * 0.19, height * 0.34);
    const minS = Math.min(44, height * 0.28, width * 0.22);
    const maxS = Math.min(230, height * 0.44, width * 0.35);
    const clamped = clamp(base, minS, Math.max(minS, maxS));
    const depthScale = 0.42 + clamp(this.z, 0, 1) * 0.78;
    return clamped * this.size * depthScale;
  }

  getScreenX(width: number): number {
    return this.x * width;
  }

  getGroundY(height: number): number {
    return yardZToScreenY(this.z, height);
  }

  private updateWorldFootAnchors(
    dt: number,
    movedBL: number,
    isResting: boolean,
  ): void {
    const ch = Math.cos(this.heading);
    const sh = Math.sin(this.heading);

    // 1. Advance any paws currently mid-step with a fluid canine swing arc
    //    (brisk lift-off -> smooth forward reach -> soft touchdown)
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i];
      if (f.stepProgress < 1) {
        f.stepProgress = Math.min(1, f.stepProgress + dt / f.stepDuration);
        const t = smoothstep(f.stepProgress);
        f.wx = lerp(f.startX, f.targetX, t);
        f.wz = lerp(f.startZ, f.targetZ, t);
        const arc = Math.sin(Math.pow(f.stepProgress, 0.78) * Math.PI);
        f.wy = PAW_Y + arc * f.stepLift;
        if (f.stepProgress >= 1) {
          f.wx = f.targetX;
          f.wz = f.targetZ;
          f.wy = PAW_Y;
        }
      }
    }

    if (isResting) {
      for (let i = 0; i < 4; i++) {
        const f = this.feet[i];
        const ix = this.worldX + f.sockX * ch - f.sockZ * sh;
        const iz = this.worldZ + f.sockX * sh + f.sockZ * ch;
        f.wx = lerp(f.wx, ix, 1 - Math.exp(-5 * dt));
        f.wz = lerp(f.wz, iz, 1 - Math.exp(-5 * dt));
        f.wy = PAW_Y;
        f.stepProgress = 1;
      }
      return;
    }

    // 2. Fluid canine gait clock (relaxed 1.25 Hz walk -> graceful 1.7 Hz trot -> 2.4 Hz sprint):
    //    - Generous ground stance stroke `footTravel` (0.30..0.44 BL) paired with articulated
    //      shoulder/hip protraction so every step looks long, unhurried, and never choppy!
    //    - Calm walk uses authentic 4-beat sequence (HL 0.00 -> FL 0.25 -> HR 0.50 -> FR 0.75)
    //    - Trot / sprint transitions smoothly to exact diagonal pairs (FR+HL at 0.00, FL+HR at 0.50)
    const isMoving = this.speed > 0.08 || Math.abs(this.turnRate) > 0.14;
    const trotMix = clamp((this.speed - 0.62) / 0.42, 0, 1);
    const swingDuty = lerp(0.32, 0.44, trotMix);
    const footTravel = clamp(0.28 + this.speed * 0.09, 0.3, 0.44);
    const cycleDist = footTravel / (1 - swingDuty);

    const prevPhase = this.gaitPhase;
    const stepAdvance = (movedBL + Math.abs(this.turnRate) * 0.1 * dt) / cycleDist;
    this.gaitPhase = (this.gaitPhase + stepAdvance) % 1;

    const crossed = (target: number): boolean => {
      if (stepAdvance <= 1e-5) return false;
      const t = ((target % 1) + 1) % 1;
      if (prevPhase <= this.gaitPhase) {
        return t > prevPhase && t <= this.gaitPhase;
      }
      return t > prevPhase || t <= this.gaitPhase;
    };

    // Phase triggers for [0: FR, 1: FL, 2: HR, 3: HL]
    const triggers = [
      (0.75 + 0.25 * trotMix) % 1, // FR: 0.75 (walk) -> 0.00 (diagonal with HL!)
      0.25 + 0.25 * trotMix,       // FL: 0.25 (walk) -> 0.50 (diagonal with HR!)
      0.5,                         // HR: always 0.50
      0.0,                         // HL: always 0.00
    ];

    const oppositeIdx = [1, 0, 3, 2];

    const launchStep = (idx: number, settleOnly: boolean) => {
      const f = this.feet[idx];
      const dur = settleOnly
        ? 0.2
        : clamp((cycleDist * swingDuty) / Math.max(0.34, this.speed), 0.16, 0.32);
      const lift = settleOnly
        ? 0.036
        : lerp(0.062, 0.135, clamp(this.speed / 1.95, 0, 1));

      // Symmetric stance sweep (+0.52*footTravel at touchdown -> -0.48*footTravel at lift-off)
      const reachAhead = settleOnly
        ? 0
        : Math.min(0.23, footTravel * 0.52 + (idx < 2 ? 0.018 : 0));
      const predH = this.heading + this.turnRate * dur;
      const predCos = Math.cos(predH);
      const predSin = Math.sin(predH);
      const midH = this.heading + this.turnRate * dur * 0.5;
      const travelAtLanding = settleOnly ? 0 : this.speed * dur;
      const predBodyX = this.worldX + Math.cos(midH) * travelAtLanding;
      const predBodyZ = this.worldZ + Math.sin(midH) * travelAtLanding;

      const reachSockX = f.sockX + reachAhead;
      f.startX = f.wx;
      f.startZ = f.wz;
      f.targetX = predBodyX + reachSockX * predCos - f.sockZ * predSin;
      f.targetZ = predBodyZ + reachSockX * predSin + f.sockZ * predCos;
      f.stepProgress = 0;
      f.stepDuration = dur;
      f.stepLift = lift;
    };

    if (isMoving) {
      for (let i = 0; i < 4; i++) {
        const f = this.feet[i];
        if (f.stepProgress < 1) continue;
        const opp = this.feet[oppositeIdx[i]];
        if (opp.stepProgress < 0.62 && this.speed < 1.55) continue;

        const idealX = this.worldX + f.sockX * ch - f.sockZ * sh;
        const idealZ = this.worldZ + f.sockX * sh + f.sockZ * ch;
        const err = Math.hypot(f.wx - idealX, f.wz - idealZ);

        // Trigger on exact gait clock phase (with catch-up if curving tightly)
        if (crossed(triggers[i]) || err > footTravel * 0.85) {
          launchStep(i, false);
        }
      }
    } else {
      // Gently settle any offset paws neatly back under shoulders/hips when stopping
      const airborne = this.feet.some((f) => f.stepProgress < 1);
      if (!airborne) {
        let worstIdx = -1;
        let worstErr = 0.065;
        for (let i = 0; i < 4; i++) {
          const f = this.feet[i];
          const idealX = this.worldX + f.sockX * ch - f.sockZ * sh;
          const idealZ = this.worldZ + f.sockX * sh + f.sockZ * ch;
          const err = Math.hypot(f.wx - idealX, f.wz - idealZ);
          if (err > worstErr) {
            worstErr = err;
            worstIdx = i;
          }
        }
        if (worstIdx !== -1) launchStep(worstIdx, true);
      }
    }

    // Safety tether: keep planted paws cleanly inside articulated leg reach
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i];
      const idealX = this.worldX + f.sockX * ch - f.sockZ * sh;
      const idealZ = this.worldZ + f.sockX * sh + f.sockZ * ch;
      const dx = f.wx - idealX;
      const dz = f.wz - idealZ;
      const d = Math.hypot(dx, dz);
      if (d > 0.32) {
        f.wx = idealX + (dx / d) * 0.32;
        f.wz = idealZ + (dz / d) * 0.32;
      }
    }
  }

  update(
    dt: number,
    width: number,
    height: number,
    contain: boolean,
    peers: ReadonlyArray<ShibaActor>,
    pointer: { active: boolean; x: number; y: number } | null,
    ball: RollingBall,
    particles: FloatingParticle[],
    dayPhase: "morning" | "day" | "sunset" | "night" = "day",
  ): void {
    this.time += dt;
    this.dayPhase = dayPhase;
    this.petTimer = Math.max(0, this.petTimer - dt);
    this.wagBoost = Math.max(0, this.wagBoost - dt * 0.4);

    const scalePx = this.getScalePx(width, height);
    const screenX = this.getScreenX(width);
    const groundY = this.getGroundY(height);
    const yardW = Math.max(1, width);
    const yardH = Math.max(1, height * (YARD_BOT_Y - YARD_TOP_Y));
    const zSlope = Math.max(
      0.32,
      YARD_PERSP_POW * Math.pow(Math.max(0.04, this.z), YARD_PERSP_POW - 1),
    );

    // Micro-animations
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkDuration = 0.14;
      this.blinkTimer = 2.8 + this.rng() * 4.4;
    }
    if (this.blinkDuration > 0) {
      this.blinkDuration = Math.max(0, this.blinkDuration - dt);
    }
    this.earTwitchTimer -= dt;
    if (this.earTwitchTimer <= 0) {
      this.earTwitchTimer = 3.8 + this.rng() * 6.2;
    }

    if (this.jumpOffset > 0 || this.jumpVel > 0) {
      this.jumpVel -= 5.2 * dt;
      this.jumpOffset += this.jumpVel * dt;
      if (this.jumpOffset <= 0) {
        this.jumpOffset = 0;
        this.jumpVel = 0;
      }
    }

    let desiredSpeed = 0;
    let desiredHeading = this.heading;
    let hasSteerGoal = false;
    let targetLookPitch = 0;
    let targetLookYaw = 0;
    let wantDip = 0;
    let minTurnRadius = 0.88; // wide, natural non-robotic arc radius (in body-lengths!)

    // Reset fetch state if ball vanished
    if (!ball.active && this.fetchPhase !== "idle") {
      this.fetchPhase = "idle";
    }

    // ─── STRUCTURED 5-PHASE FETCH STATE MACHINE ───────────────────────────
    if (ball.active && this.fetchPhase !== "idle") {
      const dxBall = (ball.x - this.x) * yardW;
      const dzBall = ((ball.z - this.z) * yardH * zSlope) / 0.68;
      const distBall = Math.hypot(dxBall, dzBall);
      const angleToBall = Math.atan2(dzBall, dxBall);

      if (this.fetchPhase === "alert") {
        // Phase 1: Perk ears, track the airborne ball, stand up before launching!
        this.fetchTimer -= dt;
        this.behavior = dayPhase === "day" ? "zoomies" : "trot";
        desiredSpeed = dayPhase === "day" ? 0.55 : 0.18;
        desiredHeading = angleToBall;
        hasSteerGoal = true;
        targetLookYaw = clamp(angleDiff(angleToBall, this.heading) * 0.8, -0.68, 0.68);
        targetLookPitch = clamp(ball.h * 2.1, -0.25, 0.45);
        this.wagBoost = Math.max(this.wagBoost, 0.72);
        if (this.fetchTimer <= 0) {
          this.fetchPhase = "chasing";
        }
      } else if (this.fetchPhase === "chasing") {
        // Phase 2: Sprint & curve gracefully to intercept the bouncing/rolling ball!
        minTurnRadius = dayPhase === "day" ? 0.56 : 0.62;
        const predX = clamp(ball.x + ball.vx * 0.25, 0.08, 0.92);
        const predZ = clamp(ball.z + ball.vz * 0.25, 0.1, 0.92);
        const pdx = (predX - this.x) * yardW;
        const pdz = ((predZ - this.z) * yardH * zSlope) / 0.68;
        const pDist = Math.hypot(pdx, pdz);

        desiredHeading = Math.atan2(pdz, pdx);
        hasSteerGoal = true;
        targetLookYaw = clamp(angleDiff(angleToBall, this.heading) * 0.7, -0.58, 0.58);
        targetLookPitch = clamp(ball.h * 1.8 - 0.14, -0.38, 0.38);

        if (distBall < scalePx * 0.44 && ball.h < 0.1) {
          this.fetchPhase = "pickup";
          this.fetchTimer = 0.26;
          desiredSpeed = 0;
        } else {
          const brake = clamp(pDist / (scalePx * 1.0), 0.38, 1.0);
          const sprintSpd = dayPhase === "day" ? 2.15 : dayPhase === "night" ? 1.55 : 1.95;
          const closeSpd = dayPhase === "day" ? 1.32 : dayPhase === "night" ? 0.98 : 1.15;
          desiredSpeed = (pDist > scalePx * 0.9 ? sprintSpd : closeSpd) * brake;
          this.behavior = desiredSpeed > 1.28 ? "zoomies" : "trot";
        }
      } else if (this.fetchPhase === "pickup") {
        // Phase 3: Pause cleanly, dip snout down, catch ball in mouth!
        this.fetchTimer -= dt;
        desiredSpeed = 0;
        wantDip = 1;
        this.behavior = "trot";
        targetLookPitch = -0.52;
        if (this.fetchTimer <= 0.1 && ball.caughtBy === null) {
          ball.caughtBy = this.id;
          ball.presented = false;
          ball.age = 0;
          this.wagBoost = 0.9;
        }
        if (this.fetchTimer <= 0) {
          this.fetchPhase = "returning";
          this.targetX = 0.5;
          this.targetZ = 0.72;
        }
      } else if (this.fetchPhase === "returning") {
        // Phase 4: Proudly carry ball back to foreground center toward the viewer!
        minTurnRadius = 0.72;
        const rdx = (this.targetX - this.x) * yardW;
        const rdz = ((this.targetZ - this.z) * yardH * zSlope) / 0.68;
        const rDist = Math.hypot(rdx, rdz);
        this.wagBoost = Math.max(this.wagBoost, 0.75);

        if (rDist < scalePx * 0.4) {
          this.fetchPhase = "presenting";
          this.fetchTimer = 4.6;
          this.behavior = "sit";
          this.behaviorTimer = 5.0;
          if (ball.caughtBy === this.id) {
            ball.caughtBy = null;
            ball.presented = true;
            ball.age = 0;
            const dropDist = (scalePx * 0.34) / yardW;
            const dropDistZ = (scalePx * 0.34 * 0.68) / (yardH * zSlope);
            ball.x = clamp(this.x + Math.cos(this.heading) * dropDist, 0.1, 0.9);
            ball.z = clamp(this.z + Math.sin(this.heading) * dropDistZ, 0.14, 0.92);
            ball.h = 0.08;
            ball.vx = Math.cos(this.heading) * 0.025;
            ball.vz = Math.sin(this.heading) * 0.025;
            ball.vh = 0.08;
          }
          particles.push({
            x: screenX + Math.cos(this.heading) * scalePx * 0.36,
            y: groundY - scalePx * 0.92,
            vx: 0,
            vy: -14,
            life: 0,
            maxLife: 0.95,
            glyph: "wan",
            subtle: false,
            kind: "bark",
          });
        } else {
          desiredHeading = Math.atan2(rdz, rdx);
          hasSteerGoal = true;
          const arrive = clamp(rDist / (scalePx * 1.15), 0.36, 1.0);
          desiredSpeed = (dayPhase === "day" ? 1.2 : 1.05) * arrive;
          this.behavior = "trot";
        }
      } else if (this.fetchPhase === "presenting") {
        // Phase 5: Sit neatly behind the dropped ball, wag tail gently, look up waiting for next throw!
        this.fetchTimer -= dt;
        desiredSpeed = 0;
        this.behavior = "sit";
        wantDip = this.fetchTimer > 4.25 ? 0.65 : 0;
        this.wagBoost = Math.max(this.wagBoost, 0.45);
        targetLookPitch = 0.16;
        if (pointer && pointer.active) {
          const ptrZ = screenYToYardZ(pointer.y, height);
          const ptrAngle = Math.atan2(
            ((ptrZ - this.z) * yardH * zSlope) / 0.68,
            pointer.x - screenX,
          );
          targetLookYaw = clamp(angleDiff(ptrAngle, this.heading) * 0.6, -0.58, 0.58);
        }
        if (this.fetchTimer <= 0) {
          ball.active = false;
          ball.presented = false;
          this.fetchPhase = "idle";
          this.pickNextBehavior();
        }
      }
    } else if (this.playMode !== "none") {
      // ─── VARIED GUEST VISITOR PLAYDATE (NO OVERLAP!) ────────────────────
      this.wagBoost = Math.max(this.wagBoost, this.playMode === "chill" ? 0.55 : 0.88);
      const partner = this.playPartner;

      if (this.playMode === "leave") {
        const dxExit = (this.exitX - this.x) * yardW;
        const dzExit = ((0.46 - this.z) * yardH * zSlope) / 0.68;
        desiredHeading = Math.atan2(dzExit, dxExit);
        hasSteerGoal = true;
        desiredSpeed = 1.28;
        minTurnRadius = 0.42;
        this.behavior = "trot";
      } else if (this.isVisitor && !this.visitorEntered) {
        // Smoothly trot into the safe interior of the yard first so visitor never snags on the edge!
        const entryX = this.x < 0.5 ? 0.24 : 0.76;
        const entryZ = clamp(partner ? partner.z : 0.52, 0.24, 0.76);
        const edx = (entryX - this.x) * yardW;
        const edz = ((entryZ - this.z) * yardH * zSlope) / 0.68;
        desiredHeading = Math.atan2(edz, edx);
        hasSteerGoal = true;
        desiredSpeed = 1.26;
        minTurnRadius = 0.5;
        this.behavior = "trot";
        if (this.x >= 0.18 && this.x <= 0.82) {
          this.visitorEntered = true;
        }
      } else if (partner) {
        const partnerScale = partner.getScalePx(width, height);
        const avgScale = (scalePx + partnerScale) * 0.5;
        const dxP = (partner.x - this.x) * yardW;
        const dzP = ((partner.z - this.z) * yardH * zSlope) / 0.68;
        const distP = Math.hypot(dxP, dzP);
        const angleToP = Math.atan2(dzP, dxP);
        targetLookYaw = clamp(angleDiff(angleToP, this.heading) * 0.72, -0.62, 0.62);

        if (this.playMode === "greet") {
          // Comfortable nose-to-nose greeting band [1.50..1.88] * avgScale: never clips even in play-bow!
          minTurnRadius = 0.64;
          const greetMin = avgScale * 1.5;
          const greetMax = avgScale * 1.88;
          if (distP > greetMax) {
            // Approach smoothly (biasing slightly away from walls if partner is near an edge)
            const meetX = clamp(partner.x, 0.2, 0.8);
            const meetZ = clamp(partner.z, 0.2, 0.82);
            const mdx = (meetX - this.x) * yardW;
            const mdz = ((meetZ - this.z) * yardH * zSlope) / 0.68;
            desiredHeading = Math.atan2(mdz, mdx);
            hasSteerGoal = true;
            const gap = distP - avgScale * 1.68;
            desiredSpeed = clamp(gap / (avgScale * 1.35), 0.36, 1.32);
            this.behavior = "trot";
          } else if (distP < greetMin) {
            // Too close -> step back toward open yard center so we never back into a wall!
            const awayX = -Math.cos(angleToP) + (0.5 - this.x) * 1.2;
            const awayZ = -Math.sin(angleToP) + (0.52 - this.z) * 0.8;
            desiredHeading = Math.atan2(awayZ, awayX);
            hasSteerGoal = true;
            desiredSpeed = 0.55;
            this.behavior = "trot";
          } else {
            // Perfect greeting distance: play-bow stretch + occasional happy hops & sparks!
            desiredSpeed = 0;
            this.behavior = "stretch";
            if (this.jumpOffset === 0 && this.rng() < dt * 1.05) {
              this.jumpVel = 0.96;
              particles.push({
                x: screenX + Math.cos(this.heading) * scalePx * 0.28,
                y: groundY - scalePx * 0.9,
                vx: (this.rng() - 0.5) * 10,
                vy: -15,
                life: 0,
                maxLife: 0.9,
                glyph: this.rng() < 0.45 ? "wan" : "*",
                subtle: false,
                kind: "spark",
              });
            }
          }
        } else if (this.playMode === "chase") {
          // Energetic chase sprint curving toward a lead point while respecting non-collision buffer!
          minTurnRadius = 0.58;
          const leadX = partner.x + Math.cos(partner.heading) * 0.05;
          const leadZ = clamp(partner.z + Math.sin(partner.heading) * 0.05, 0.14, 0.88);
          const ldx = (leadX - this.x) * yardW;
          const ldz = ((leadZ - this.z) * yardH * zSlope) / 0.68;
          desiredHeading = Math.atan2(ldz, ldx);
          hasSteerGoal = true;
          desiredSpeed = distP > avgScale * 1.75 ? 1.94 : distP > avgScale * 1.48 ? 1.45 : 0.92;
          this.behavior = desiredSpeed > 1.35 ? "zoomies" : "trot";
          if (distP < avgScale * 1.75 && this.jumpOffset === 0 && this.rng() < dt * 1.2) {
            this.jumpVel = 0.88;
            particles.push({
              x: screenX,
              y: groundY - scalePx * 0.88,
              vx: (this.rng() - 0.5) * 12,
              vy: -14,
              life: 0,
              maxLife: 0.75,
              glyph: "*",
              subtle: false,
              kind: "spark",
            });
          }
        } else if (this.playMode === "flee") {
          // Playful sweeping escape arc around the yard in direction `playSign`!
          minTurnRadius = 0.6;
          const awayAngle = angleToP + Math.PI;
          const centerDx = (0.5 - this.x) * yardW;
          const centerDz = ((0.52 - this.z) * yardH * zSlope) / 0.68;
          const swirlX =
            Math.cos(awayAngle) * 1.15 +
            (centerDx / yardW) * 1.55 -
            this.playSign * (centerDz / yardW) * 0.95;
          const swirlZ =
            Math.sin(awayAngle) * 1.15 +
            (centerDz / yardW) * 1.55 +
            this.playSign * (centerDx / yardW) * 0.95;
          desiredHeading = Math.atan2(swirlZ, swirlX);
          hasSteerGoal = true;
          desiredSpeed = 1.88;
          this.behavior = "zoomies";
        } else if (this.playMode === "stroll") {
          // Side-by-side buddy walk across the yard with occasional synchronized sniffing!
          minTurnRadius = 0.82;
          if (!this.isVisitor) {
            const gdx = (this.playAnchorX - this.x) * yardW;
            const gdz = ((this.playAnchorZ - this.z) * yardH * zSlope) / 0.68;
            const gDist = Math.hypot(gdx, gdz);
            if (gDist < scalePx * 0.55) {
              this.behavior = "sniff";
              desiredSpeed = 0;
              if (this.rng() < dt * 0.55) {
                this.playAnchorX = 0.22 + this.rng() * 0.56;
                this.playAnchorZ = 0.24 + this.rng() * 0.54;
              }
            } else {
              desiredHeading = Math.atan2(gdz, gdx);
              hasSteerGoal = true;
              desiredSpeed = clamp(gDist / (scalePx * 1.4), 0.42, 0.86);
              this.behavior = "trot";
            }
          } else {
            const perpAngle = partner.heading + this.playSign * (Math.PI * 0.52);
            const wingX = clamp(
              partner.x + (Math.cos(perpAngle) * avgScale * 1.68) / yardW,
              0.16,
              0.84,
            );
            const wingZ = clamp(
              partner.z + (Math.sin(perpAngle) * avgScale * 1.68 * 0.68) / (yardH * zSlope),
              0.16,
              0.86,
            );
            const wdx = (wingX - this.x) * yardW;
            const wdz = ((wingZ - this.z) * yardH * zSlope) / 0.68;
            const wDist = Math.hypot(wdx, wdz);
            if (partner.speed < 0.15 && wDist < avgScale * 0.65) {
              desiredSpeed = 0;
              this.behavior = partner.behavior === "sniff" ? "sniff" : "sit";
            } else {
              desiredHeading = Math.atan2(wdz, wdx);
              hasSteerGoal = true;
              desiredSpeed = clamp(wDist / (avgScale * 1.05), 0.38, 1.08);
              this.behavior = "trot";
            }
          }
        } else if (this.playMode === "orbit") {
          // Playful circling dance & alternating play-bows around a shared midpoint!
          minTurnRadius = 0.58;
          const phasePulse = Math.sin(this.time * 1.45 + (this.isVisitor ? Math.PI : 0));
          if (phasePulse > 0.72 && distP >= avgScale * 1.45 && distP <= avgScale * 2.3) {
            desiredSpeed = 0;
            this.behavior = "stretch";
            if (this.jumpOffset === 0 && this.rng() < dt * 1.6) {
              this.jumpVel = 0.94;
              particles.push({
                x: screenX,
                y: groundY - scalePx * 0.9,
                vx: (this.rng() - 0.5) * 10,
                vy: -14,
                life: 0,
                maxLife: 0.85,
                glyph: this.rng() < 0.4 ? "wan" : "*",
                subtle: false,
                kind: "spark",
              });
            }
          } else {
            const targetR = avgScale * 1.78;
            const radialErr = clamp((distP - targetR) / (avgScale * 0.9), -0.9, 0.9);
            const tangentAngle = angleToP + this.playSign * (Math.PI * 0.5);
            const ox = Math.cos(tangentAngle) + Math.cos(angleToP) * radialErr;
            const oz = Math.sin(tangentAngle) + Math.sin(angleToP) * radialErr;
            desiredHeading = Math.atan2(oz, ox);
            hasSteerGoal = true;
            desiredSpeed = 1.22;
            this.behavior = "trot";
          }
        } else if (this.playMode === "chill") {
          minTurnRadius = 0.78;
          if (distP > avgScale * 2.15) {
            desiredHeading = angleToP;
            hasSteerGoal = true;
            desiredSpeed = clamp((distP - avgScale * 1.72) / (avgScale * 1.4), 0.35, 0.85);
            this.behavior = "trot";
          } else if (distP < avgScale * 1.48) {
            const awayX = -Math.cos(angleToP) + (0.5 - this.x) * 1.2;
            const awayZ = -Math.sin(angleToP) + (0.52 - this.z) * 0.8;
            desiredHeading = Math.atan2(awayZ, awayX);
            hasSteerGoal = true;
            desiredSpeed = 0.48;
            this.behavior = "trot";
          } else {
            desiredSpeed = 0;
            this.behavior = this.dayPhase === "sunset" ? "nap" : "sit";
            targetLookPitch = 0.08;
          }
        }
      }
    } else {
      // ─── CALM AUTONOMOUS YARD ROAMING ───────────────────────────────────
      this.behaviorTimer -= dt;
      if (this.behaviorTimer <= 0) {
        this.pickNextBehavior();
      }

      if (this.behavior === "trot" || this.behavior === "zoomies") {
        const dxPx = (this.targetX - this.x) * yardW;
        const dzPx = ((this.targetZ - this.z) * yardH * zSlope) / 0.68;
        const distPx = Math.hypot(dxPx, dzPx);

        if (distPx < scalePx * 0.42) {
          const r = this.rng();
          if (this.dayPhase === "night") {
            this.setBehavior("nap", 10 + this.rng() * 7);
          } else if (r < 0.34) {
            this.setBehavior("sniff", 2.8 + this.rng() * 3.0);
          } else if (r < 0.64) {
            this.setBehavior("sit", 4.0 + this.rng() * 4.5);
          } else {
            this.pickWanderTarget();
            this.cruiseSpeed =
              this.dayPhase === "day"
                ? 0.58 + this.rng() * 0.42
                : 0.46 + this.rng() * 0.36;
          }
        } else {
          desiredHeading = Math.atan2(dzPx, dxPx);
          hasSteerGoal = true;
          const arrive = clamp(distPx / (scalePx * 1.4), 0.35, 1.0);
          const baseSpd = this.behavior === "zoomies" ? 1.72 : this.cruiseSpeed;
          desiredSpeed = baseSpd * arrive;
        }
      } else if (this.behavior === "hop") {
        desiredSpeed = 0.2;
      }

      // Gentle head gaze toward pointer (never snaps the body!)
      if (pointer && pointer.active && this.behavior !== "nap") {
        const dxPtr = pointer.x - screenX;
        const dyPtr = groundY - scalePx * 0.62 - pointer.y;
        const distPtr = Math.hypot(dxPtr, dyPtr);
        if (distPtr < scalePx * 3.4) {
          const ptrZ = screenYToYardZ(pointer.y, height);
          const ptrAngle = Math.atan2(
            ((ptrZ - this.z) * yardH * zSlope) / 0.68,
            dxPtr,
          );
          const relYaw = angleDiff(ptrAngle, this.heading);
          targetLookYaw = clamp(relYaw * 0.65, -0.58, 0.58);
          targetLookPitch = clamp(dyPtr / (scalePx * 1.8), -0.32, 0.32);
          if (this.behavior === "sit" || this.behavior === "sniff") {
            this.wagBoost = Math.max(this.wagBoost, 0.3);
          }
        }
      }
    }

    // Peer separation (keeps a crisp non-overlapping body buffer at all times!)
    if (desiredSpeed > 0.05 && peers.length > 1 && this.playMode !== "leave") {
      let repX = 0;
      let repZ = 0;
      for (const peer of peers) {
        if (peer.id === this.id || peer.playMode === "leave") continue;
        const avgS = (scalePx + peer.getScalePx(width, height)) * 0.5;
        const dx = (this.x - peer.x) * yardW;
        const dz = ((this.z - peer.z) * yardH * zSlope) / 0.68;
        const d = Math.hypot(dx, dz);
        const minSep = avgS * 1.46;
        if (d > 1 && d < minSep) {
          const push = (1 - d / minSep) * 2.1;
          repX += (dx / d) * push;
          repZ += (dz / d) * push;
        }
      }
      if (repX !== 0 || repZ !== 0) {
        desiredHeading = Math.atan2(
          Math.sin(desiredHeading) + repZ,
          Math.cos(desiredHeading) + repX,
        );
        hasSteerGoal = true;
      }
    }

    // Wide smooth boundary steering (disabled horizontally until visitor fully enters interior, or while leaving!)
    const skipHorizontalContain =
      this.isVisitor && (this.playMode === "leave" || !this.visitorEntered);
    if (contain && desiredSpeed > 0.05) {
      const marginX = clamp((scalePx * 0.58) / yardW, 0.09, 0.22);
      const marginZ = 0.13;
      let sx = Math.cos(desiredHeading);
      let sz = Math.sin(desiredHeading);
      let nudged = false;
      if (!skipHorizontalContain) {
        if (this.x < marginX) {
          sx += (marginX - this.x) * 7;
          nudged = true;
        } else if (this.x > 1 - marginX) {
          sx -= (this.x - (1 - marginX)) * 7;
          nudged = true;
        }
      }
      if (this.z < marginZ) {
        sz += (marginZ - this.z) * 5.5;
        nudged = true;
      } else if (this.z > 1 - marginZ) {
        sz -= (this.z - (1 - marginZ)) * 5.5;
        nudged = true;
      }
      if (nudged) {
        desiredHeading = Math.atan2(sz, sx);
        hasSteerGoal = true;
      }
    }

    // ─── TRUE BICYCLE-ARC STEERING (ZERO IN-PLACE SPINNING!) ──────────────
    const headingErr = hasSteerGoal ? angleDiff(desiredHeading, this.heading) : 0;

    const minArcSpeed =
      hasSteerGoal && Math.abs(headingErr) > 0.35 && desiredSpeed > 0.05
        ? Math.max(desiredSpeed * 0.72, 0.42)
        : desiredSpeed;
    const speedAccel = minArcSpeed > this.speed ? 3.0 : 4.4;
    this.speed = lerp(this.speed, minArcSpeed, 1 - Math.exp(-speedAccel * dt));

    const maxCurvatureTurn = this.speed / minTurnRadius;
    const targetTurnRate = clamp(headingErr * 2.1, -maxCurvatureTurn, maxCurvatureTurn);
    this.turnRate = lerp(this.turnRate, targetTurnRate, 1 - Math.exp(-4.8 * dt));
    this.heading += this.turnRate * dt;

    // A resting dog turns toward the viewer instead of lying with its back to the camera.
    // The "back" sector is centred on -90° (facing away); anything within ~63° of it
    // reads as the dog's rear, so ease the body out to the nearer edge of that sector.
    const restingPose =
      this.behavior === "nap" ||
      this.behavior === "sit" ||
      this.behavior === "sniff" ||
      this.fetchPhase === "presenting";
    if (restingPose && this.speed < 0.4 && !hasSteerGoal) {
      const backHeading = -Math.PI / 2;
      const off = angleDiff(this.heading, backHeading);
      const limit = 1.1;
      if (Math.abs(off) < limit) {
        const toward = off >= 0 ? backHeading + limit : backHeading - limit;
        this.heading += clamp(angleDiff(toward, this.heading), -2.6 * dt, 2.6 * dt);
      }
    }

    // Integrate perspective-accurate yard coords, then derive exact metric world delta
    // so stride length & paw placement match screen velocity 1:1 from horizon to foreground!
    const prevX = this.x;
    const prevZ = this.z;
    const travelBL = this.speed * dt;
    const distPx = travelBL * scalePx;
    this.x += (Math.cos(this.heading) * distPx) / yardW;
    this.z += (Math.sin(this.heading) * distPx * 0.68) / (yardH * zSlope);

    // Fetching a ball that sits near the camera: stop at the ball's depth instead of
    // running past it, so the dog keeps its face to the viewer while it picks up.
    if (
      this.fetchPhase !== "idle" &&
      ball.active &&
      ball.caughtBy === null &&
      prevZ <= ball.z + 0.03 &&
      this.z > ball.z
    ) {
      this.z = ball.z;
    }

    if (contain && !skipHorizontalContain) {
      const mX = clamp((scalePx * 0.34) / yardW, 0.05, 0.16);
      this.x = clamp(this.x, mX, 1 - mX);
      this.z = clamp(this.z, 0.06, 0.94);
    } else if (!this.isVisitor) {
      if (this.x > 1.14) this.x = -0.14;
      if (this.x < -0.14) this.x = 1.14;
      this.z = clamp(this.z, 0.06, 0.94);
    } else {
      this.z = clamp(this.z, 0.08, 0.92);
    }

    const actualDx = this.x - prevX;
    const actualDz = this.z - prevZ;
    const actualDxBL =
      Math.abs(actualDx) < 0.5
        ? (actualDx * yardW) / scalePx
        : Math.cos(this.heading) * travelBL;
    const actualDzBL = (actualDz * yardH * zSlope) / (scalePx * 0.68);
    this.worldX += actualDxBL;
    this.worldZ += actualDzBL;
    const movedBL = Math.hypot(actualDxBL, actualDzBL);

    // Spine bends smoothly in proportion to curvature (turnRate / speed)
    const curvature = this.speed > 0.1 ? this.turnRate / Math.max(0.45, this.speed) : 0;
    const targetBend = clamp(curvature * 0.22, -0.32, 0.32);
    this.spineBend = lerp(this.spineBend, targetBend, 1 - Math.exp(-5.2 * dt));

    // Update world-space ground-pinned foot anchors with exact distance-locked diagonal gait!
    const isResting = this.sitBlend > 0.5 || this.napBlend > 0.5 || this.kyohiBlend > 0.5;
    this.updateWorldFootAnchors(dt, movedBL, isResting);

    // Subtle contextual particles (rendered strictly inside the ASCII character grid)
    this.particleTimer -= dt;
    if (this.particleTimer <= 0) {
      if (this.speed > 1.35 && this.jumpOffset === 0) {
        this.particleTimer = 0.24 + this.rng() * 0.2;
        particles.push({
          x: screenX - Math.cos(this.heading) * scalePx * 0.32,
          y: groundY - 2,
          vx: -Math.cos(this.heading) * (14 + this.rng() * 10),
          vy: -5 - this.rng() * 6,
          life: 0,
          maxLife: 0.45,
          glyph: ".",
          subtle: true,
          kind: "dust",
        });
      } else if (this.behavior === "nap" && this.napBlend > 0.75) {
        this.particleTimer = 1.45 + this.rng() * 0.85;
        particles.push({
          x: screenX + Math.cos(this.heading) * scalePx * 0.48,
          y: groundY - scalePx * 0.58,
          vx: 5.5,
          vy: -13 - this.rng() * 3,
          life: 0,
          maxLife: 1.9,
          glyph: "z",
          subtle: true,
          kind: "sleep",
        });
      } else {
        this.particleTimer = 0.5;
      }
    }

    // Smooth posture blends
    const blendRate = 1 - Math.exp(-4.6 * dt);
    const isStretch = this.behavior === "stretch" || this.behavior === "kyohi";
    this.sitBlend = lerp(this.sitBlend, this.behavior === "sit" ? 1 : 0, blendRate);
    this.napBlend = lerp(this.napBlend, this.behavior === "nap" ? 1 : 0, blendRate);
    this.sniffBlend = lerp(this.sniffBlend, this.behavior === "sniff" ? 1 : 0, blendRate);
    this.kyohiBlend = lerp(this.kyohiBlend, isStretch ? 1 : 0, blendRate);
    this.dipBlend = lerp(this.dipBlend, wantDip, 1 - Math.exp(-9.0 * dt));
    this.runBlend = lerp(this.runBlend, clamp((this.speed - 1.25) / 0.6, 0, 1), 1 - Math.exp(-5.0 * dt));
    this.lookPitch = lerp(this.lookPitch, targetLookPitch, 1 - Math.exp(-6.0 * dt));
    this.lookYaw = lerp(this.lookYaw, targetLookYaw, 1 - Math.exp(-6.0 * dt));

    const wantTongue =
      this.fetchPhase === "returning" || this.fetchPhase === "pickup"
        ? 0 // mouth closed while holding the ball!
        : this.runBlend > 0.45 || this.petTimer > 0 || this.playMode === "chase" || this.playMode === "flee"
          ? 1
          : 0;
    this.smoothTongue = lerp(this.smoothTongue, wantTongue, 1 - Math.exp(-5.5 * dt));
  }

  private pickNextBehavior(): void {
    const r = this.rng();

    // Time-of-day personality:
    // - Night: mostly curled up asleep! Occasional sleepy stretch or brief sit before curling back up.
    if (this.dayPhase === "night") {
      if (this.behavior === "nap") {
        if (r < 0.72) {
          this.setBehavior("nap", 11 + this.rng() * 8);
        } else if (r < 0.88) {
          this.setBehavior("stretch", 3.2 + this.rng() * 1.2);
        } else {
          this.setBehavior("sit", 4.5 + this.rng() * 3.5);
        }
        return;
      }
      if (r < 0.76) {
        this.setBehavior("nap", 11 + this.rng() * 7);
      } else if (r < 0.86) {
        this.setBehavior("stretch", 3.2 + this.rng() * 1.2);
      } else if (r < 0.94) {
        this.setBehavior("sit", 4.5 + this.rng() * 3.5);
      } else {
        this.setBehavior("trot", 3.5 + this.rng() * 2.5);
        this.cruiseSpeed = 0.42 + this.rng() * 0.16;
      }
      return;
    }

    if (this.behavior === "hop" || this.behavior === "stretch") {
      this.setBehavior("trot", 6 + this.rng() * 6);
      return;
    }
    if (this.behavior === "nap" && r < 0.55) {
      // Natural dog behavior: big play-bow stretch right after waking up!
      this.setBehavior("stretch", 3.4 + this.rng() * 1.4);
      return;
    }

    if (this.dayPhase === "day") {
      if (r < 0.54) {
        this.setBehavior("trot", 6.5 + this.rng() * 7);
        this.cruiseSpeed = 0.62 + this.rng() * 0.4;
      } else if (r < 0.72) {
        this.setBehavior("sniff", 3.0 + this.rng() * 3.0);
      } else if (r < 0.86) {
        this.setBehavior("sit", 4.0 + this.rng() * 4.5);
      } else if (r < 0.96) {
        this.setBehavior("stretch", 3.2 + this.rng() * 1.4);
      } else {
        this.setBehavior("nap", 5.5 + this.rng() * 4.5);
      }
    } else if (this.dayPhase === "morning") {
      if (r < 0.48) {
        this.setBehavior("trot", 6.0 + this.rng() * 6.5);
      } else if (r < 0.68) {
        this.setBehavior("stretch", 3.4 + this.rng() * 1.5);
      } else if (r < 0.84) {
        this.setBehavior("sniff", 3.0 + this.rng() * 3.0);
      } else if (r < 0.96) {
        this.setBehavior("sit", 4.5 + this.rng() * 4.5);
      } else {
        this.setBehavior("nap", 5.0 + this.rng() * 4.0);
      }
    } else {
      // Sunset: calm golden-hour strolls and sitting watching the dusk
      if (r < 0.4) {
        this.setBehavior("trot", 5.5 + this.rng() * 6.0);
      } else if (r < 0.68) {
        this.setBehavior("sit", 5.0 + this.rng() * 5.5);
      } else if (r < 0.82) {
        this.setBehavior("sniff", 3.0 + this.rng() * 3.0);
      } else if (r < 0.92) {
        this.setBehavior("stretch", 3.2 + this.rng() * 1.4);
      } else {
        this.setBehavior("nap", 6.5 + this.rng() * 5.0);
      }
    }
  }

  computePose(): ShibaPose3D {
    const breath = Math.sin(this.time * (this.napBlend > 0.5 ? 1.8 : 2.8));

    // Derive subtle organic body bob directly from real airborne paw lift (zero artificial sine bob!)
    const frontLift = Math.max(this.feet[0].wy - PAW_Y, this.feet[1].wy - PAW_Y);
    const hindLift = Math.max(this.feet[2].wy - PAW_Y, this.feet[3].wy - PAW_Y);
    const bounceFront = frontLift * 0.14;
    const bounceHind = hindLift * 0.12;

    const bend = this.spineBend;

    let hipX = -0.3;
    let hipY = 0.46 + bounceHind - this.runBlend * 0.028;
    let chestX = 0.22;
    let chestY = 0.5 + bounceFront - this.runBlend * 0.028;
    let headX = 0.38 + this.runBlend * 0.03;
    let headY = 0.76 + bounceFront * 0.85 - this.runBlend * 0.03 + breath * 0.005;
    let headPitch = this.lookPitch + 0.03 - this.runBlend * 0.05;

    if (this.sitBlend > 0.001) {
      const s = this.sitBlend;
      hipX = lerp(hipX, -0.25, s);
      hipY = lerp(hipY, 0.19, s);
      chestX = lerp(chestX, 0.09, s);
      chestY = lerp(chestY, 0.46, s);
      headX = lerp(headX, 0.22, s);
      headY = lerp(headY, 0.74 + breath * 0.007, s);
      headPitch = lerp(headPitch, this.lookPitch + 0.05, s);
    }

    if (this.napBlend > 0.001) {
      const n = this.napBlend;
      hipX = lerp(hipX, -0.26, n);
      hipY = lerp(hipY, 0.16 + breath * 0.008, n);
      chestX = lerp(chestX, 0.18, n);
      chestY = lerp(chestY, 0.18 + breath * 0.01, n);
      headX = lerp(headX, 0.37, n);
      headY = lerp(headY, 0.24 + breath * 0.006, n);
      headPitch = lerp(headPitch, -0.14, n);
    }

    if (this.sniffBlend > 0.001) {
      const sn = this.sniffBlend;
      const sniffBob = Math.sin(this.time * 9.5) * 0.01;
      chestX = lerp(chestX, 0.25, sn);
      chestY = lerp(chestY, 0.42, sn);
      headX = lerp(headX, 0.48, sn);
      headY = lerp(headY, 0.24 + sniffBob, sn);
      headPitch = lerp(headPitch, -0.56 + sniffBob * 1.5, sn);
    }

    if (this.dipBlend > 0.001) {
      const dp = this.dipBlend;
      chestY = lerp(chestY, 0.43, dp);
      headX = lerp(headX, 0.47, dp);
      headY = lerp(headY, 0.25, dp);
      headPitch = lerp(headPitch, -0.56, dp);
    }

    // Play-bow stretch ('のび'): chest bows low, front paws extend forward, hips & curly tail lift high!
    if (this.kyohiBlend > 0.001) {
      const st = this.kyohiBlend;
      hipX = lerp(hipX, -0.32, st);
      hipY = lerp(hipY, 0.53 + breath * 0.006, st);
      chestX = lerp(chestX, 0.18, st);
      chestY = lerp(chestY, 0.24, st);
      headX = lerp(headX, 0.38, st);
      headY = lerp(headY, 0.36 + breath * 0.008, st);
      headPitch = lerp(headPitch, 0.22, st);
    }

    // Natural spine curve into the turn
    const hipZ = -bend * 0.12;
    const waistZ = -bend * 0.04;
    const chestZ = bend * 0.09;
    const headZ = bend * 0.26;

    const waist: Vec3 = {
      x: (hipX + chestX) * 0.5,
      y: (hipY + chestY) * 0.5 + 0.014 - this.napBlend * 0.01 - this.kyohiBlend * 0.02,
      z: waistZ,
    };

    const neckMid: Vec3 = {
      x: lerp(chestX, headX, 0.52),
      y: lerp(chestY, headY, 0.52),
      z: lerp(chestZ, headZ, 0.52),
    };

    const earTilt =
      0.06 +
      (this.fetchPhase === "alert" ? 0.14 : 0) -
      this.runBlend * 0.26 -
      this.kyohiBlend * 0.22 -
      this.napBlend * 0.22 +
      (this.petTimer > 0 ? -0.15 : 0);
    const earTwitch =
      this.earTwitchTimer < 0.14 ? Math.sin(this.earTwitchTimer * 40) * 0.18 : 0;

    const wagFreq =
      this.petTimer > 0 || this.wagBoost > 0.45
        ? 9.5
        : this.kyohiBlend > 0.5
          ? 5.2
          : this.sitBlend > 0.5
            ? 4.2
            : 3.2;
    const wagAmp =
      (1 - this.napBlend * 0.9) *
      (0.05 + this.wagBoost * 0.24 + this.kyohiBlend * 0.14 + (this.petTimer > 0 ? 0.2 : 0));
    const tailWag = Math.sin(this.time * wagFreq) * wagAmp - bend * 0.35;

    const tailBase: Vec3 = {
      x: hipX - 0.13,
      y: hipY + 0.07 - this.sitBlend * 0.02 + this.kyohiBlend * 0.03,
      z: hipZ - bend * 0.06,
    };
    const tailPitch =
      0.06 +
      this.sniffBlend * 0.12 +
      this.kyohiBlend * 0.14 -
      this.napBlend * 0.28;
    const tailCurl = 1.0 - this.napBlend * 0.12 + this.wagBoost * 0.04;

    // Convert world-space planted foot anchors -> Shiba-local coordinates!
    const ch = Math.cos(this.heading);
    const sh = Math.sin(this.heading);

    const footLocal = (idx: number, isFront: boolean, zSign: 1 | -1): Vec3 => {
      const f = this.feet[idx];
      const dwx = f.wx - this.worldX;
      const dwz = f.wz - this.worldZ;
      // Rotate world delta into Shiba-local space via -heading
      let lx = dwx * ch + dwz * sh;
      let lz = -dwx * sh + dwz * ch;
      let ly = f.wy;

      if (this.sitBlend > 0.001) {
        const sx = isFront ? 0.21 + zSign * 0.012 : -0.03 + zSign * 0.012;
        const sy = isFront ? PAW_Y : PAW_Y + 0.015;
        lx = lerp(lx, sx, this.sitBlend);
        ly = lerp(ly, sy, this.sitBlend);
        lz = lerp(lz, f.sockZ, this.sitBlend);
      }
      if (this.napBlend > 0.001) {
        const nx = isFront ? 0.35 + zSign * 0.02 : -0.14;
        lx = lerp(lx, nx, this.napBlend);
        ly = lerp(ly, PAW_Y + 0.01, this.napBlend);
        lz = lerp(lz, f.sockZ, this.napBlend);
      }
      if (this.kyohiBlend > 0.001) {
        const stx = isFront ? 0.51 + zSign * 0.015 : -0.34 + zSign * 0.015;
        lx = lerp(lx, stx, this.kyohiBlend);
        ly = lerp(ly, PAW_Y, this.kyohiBlend);
        lz = lerp(lz, f.sockZ, this.kyohiBlend);
      }
      if (this.jumpOffset > 0.02) {
        ly += Math.min(0.11, this.jumpOffset * 0.2);
        lx += (isFront ? 0.05 : -0.05) * Math.min(1, this.jumpOffset * 2);
      }
      return { x: lx, y: ly, z: lz };
    };

    const frTarget = footLocal(0, true, 1);
    const flTarget = footLocal(1, true, -1);
    const hrTarget = footLocal(2, false, 1);
    const hlTarget = footLocal(3, false, -1);

    // Scapula & pelvis protraction: shoulder/hip pivot subtly with each leg's forward/back swing
    // so front limbs sweep gracefully forward from the shoulder rather than kinking the elbow backward!
    const restGate = 1 - Math.max(this.sitBlend, this.napBlend, this.kyohiBlend);
    const frProtract = clamp((frTarget.x - (chestX + 0.08)) * 0.2, -0.032, 0.048) * restGate;
    const flProtract = clamp((flTarget.x - (chestX + 0.08)) * 0.2, -0.032, 0.048) * restGate;
    const hrProtract = clamp((hrTarget.x - hipX) * 0.14, -0.025, 0.03) * restGate;
    const hlProtract = clamp((hlTarget.x - hipX) * 0.14, -0.025, 0.03) * restGate;

    const zFront = 0.088;
    const zHind = 0.092;
    const frRoot: Vec3 = { x: chestX + 0.075 + frProtract, y: chestY - 0.035, z: chestZ + zFront };
    const flRoot: Vec3 = { x: chestX + 0.075 + flProtract, y: chestY - 0.035, z: chestZ - zFront };
    const hrRoot: Vec3 = { x: hipX - 0.01 + hrProtract, y: hipY - 0.02, z: hipZ + zHind };
    const hlRoot: Vec3 = { x: hipX - 0.01 + hlProtract, y: hipY - 0.02, z: hipZ - zHind };

    const frSolved = solve2BoneXY(frRoot, frTarget, 0.23, 0.245);
    const flSolved = solve2BoneXY(flRoot, flTarget, 0.23, 0.245);

    const frontRight: FrontLegPose = {
      root: frRoot,
      elbow: frSolved.mid,
      paw: frSolved.paw,
    };
    const frontLeft: FrontLegPose = {
      root: flRoot,
      elbow: flSolved.mid,
      paw: flSolved.paw,
    };
    const hindRight = solveCanineHindLeg(
      hrRoot,
      hrTarget,
      this.sitBlend,
      this.napBlend,
    );
    const hindLeft = solveCanineHindLeg(
      hlRoot,
      hlTarget,
      this.sitBlend,
      this.napBlend,
    );

    let eyeState: ShibaPose3D["eyeState"] = "open";
    if (this.napBlend > 0.55) eyeState = "sleep";
    else if (this.petTimer > 0.1 || this.fetchPhase === "presenting" || this.kyohiBlend > 0.55) {
      eyeState = "happy";
    } else if (this.blinkDuration > 0) eyeState = "blink";

    const headYaw = clamp(this.lookYaw + bend * 1.15, -0.72, 0.72);

    return {
      heading: this.heading,
      spineBend: bend,
      hip: { x: hipX, y: hipY, z: hipZ },
      waist,
      chest: { x: chestX, y: chestY, z: chestZ },
      neckMid,
      head: { x: headX, y: headY, z: headZ },
      headPitch,
      headYaw,
      earTilt,
      earTwitch,
      tailBase,
      tailPitch,
      tailWag,
      tailCurl,
      frontRight,
      frontLeft,
      hindRight,
      hindLeft,
      eyeState,
      tongueAmount: this.smoothTongue,
      cheekSquish: 0,
      breath,
      napBlend: this.napBlend,
      sitBlend: this.sitBlend,
    };
  }
}
