import type { CoatPalette, RGB } from "./palette";
import type { ShibaPose3D, Vec3 } from "./shibaRig";

/** Semantic material IDs returned by the 3D Shiba SDF. */
export const MAT_PRIMARY = 0;
export const MAT_URAJIRO = 1;
export const MAT_EAR_INNER = 2;
export const MAT_INK = 3;
export const MAT_BROW = 4;
export const MAT_COLLAR = 5;
export const MAT_BELL = 6;
export const MAT_TONGUE = 7;

/** Smooth polynomial minimum (IQ's smin) for organic muscle/fur blending. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Distance to a 3D capsule segment with linearly tapered radius (ra -> rb). */
function sdRoundCone(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  ra: number,
  rb: number,
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  let h = l2 > 1e-6 ? (pax * bax + pay * bay + paz * baz) / l2 : 0;
  if (h < 0) h = 0;
  else if (h > 1) h = 1;
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
}

/** Approximate distance to an axis-aligned 3D ellipsoid centered at (cx, cy, cz). */
function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): number {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const qx = dx / rx;
  const qy = dy / ry;
  const qz = dz / rz;
  const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const wx = qx / rx;
  const wy = qy / ry;
  const wz = qz / rz;
  const k1 = Math.sqrt(wx * wx + wy * wy + wz * wz);
  return (k0 * (k0 - 1)) / k1;
}

/** Gentle elevated camera pitch (~18 deg) so 360-degree yard movement reads with natural depth. */
export const CAM_PITCH_RAD = 0.31;
export const CAM_COS_P = Math.cos(CAM_PITCH_RAD);
export const CAM_SIN_P = Math.sin(CAM_PITCH_RAD);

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

const TAIL_SEGMENTS = 7;

export function prepareShibaSDF(pose: ShibaPose3D): PreparedShibaSDF {
  // Heading: 0 = facing +X (right), PI/2 = facing +Z (toward viewer).
  // Rotating Shiba-local (+x forward, +z right) into world:
  //   worldX =  lx * cosH - lz * sinH
  //   worldZ =  lx * sinH + lz * cosH
  // Inverse (world -> Shiba-local):
  //   lx =  rx * cosH + rz * sinH
  //   lz = -rx * sinH + rz * cosH
  const cosYaw = Math.cos(pose.heading);
  const sinYaw = Math.sin(pose.heading);
  const cosHeadPitch = Math.cos(-pose.headPitch);
  const sinHeadPitch = Math.sin(-pose.headPitch);
  const cosHeadYaw = Math.cos(-pose.headYaw);
  const sinHeadYaw = Math.sin(-pose.headYaw);
  const earRot = pose.earTilt + pose.earTwitch;
  const cosEar = Math.cos(earRot);
  const sinEar = Math.sin(earRot);

  // Precompute 3D coiled Shiba tail (巻き尾)
  const tailPts = new Float32Array((TAIL_SEGMENTS + 1) * 4);
  const curl = pose.tailCurl;
  const rx = 0.16 * curl;
  const ry = 0.16 * curl;
  const cx = pose.tailBase.x - 0.05;
  const cy = pose.tailBase.y + 0.19 * curl;
  const cosTP = Math.cos(pose.tailPitch);
  const sinTP = Math.sin(pose.tailPitch);

  for (let i = 0; i <= TAIL_SEGMENTS; i++) {
    const t = i / TAIL_SEGMENTS;
    const ang = -Math.PI * 0.42 - t * Math.PI * 1.56;
    const shrink = 1 - t * 0.28;
    const lx = Math.cos(ang) * rx * shrink;
    const ly = Math.sin(ang) * ry * shrink;
    const rxp = lx * cosTP - ly * sinTP;
    const ryp = lx * sinTP + ly * cosTP;
    const lz = (0.04 + pose.tailWag * 0.2) * t;
    const rad = 0.062 - t * 0.024;

    const base = i * 4;
    tailPts[base] = cx + rxp;
    tailPts[base + 1] = cy + ryp;
    tailPts[base + 2] = pose.tailBase.z + lz;
    tailPts[base + 3] = rad;
  }

  const ndx = pose.head.x - pose.chest.x;
  const ndy = pose.head.y - pose.chest.y;
  const ndz = pose.head.z - pose.chest.z;
  const nLen = Math.hypot(ndx, ndy, ndz) || 1;
  const ux = ndx / nLen;
  const uy = ndy / nLen;
  const uz = ndz / nLen;
  const collarA: Vec3 = {
    x: pose.neckMid.x - ux * 0.032,
    y: pose.neckMid.y - uy * 0.032,
    z: pose.neckMid.z - uz * 0.032,
  };
  const collarB: Vec3 = {
    x: pose.neckMid.x + ux * 0.032,
    y: pose.neckMid.y + uy * 0.032,
    z: pose.neckMid.z + uz * 0.032,
  };
  const bellPos: Vec3 = {
    x: pose.neckMid.x + uy * 0.135,
    y: pose.neckMid.y - ux * 0.135,
    z: pose.neckMid.z,
  };

  // Project bounding center into elevated camera screen space
  const midX = (pose.hip.x + pose.head.x) * 0.5;
  const midY = 0.46 - pose.napBlend * 0.16;
  const midZ = pose.waist.z;
  const worldMidX = midX * cosYaw - midZ * sinYaw;
  const worldMidZ = midX * sinYaw + midZ * cosYaw;
  const boundScreenX = worldMidX;
  const boundScreenY = midY * CAM_COS_P - worldMidZ * CAM_SIN_P;

  return {
    pose,
    cosYaw,
    sinYaw,
    cosHeadPitch,
    sinHeadPitch,
    cosHeadYaw,
    sinHeadYaw,
    cosEar,
    sinEar,
    tailPts,
    tailCx: cx,
    tailCy: cy,
    boundScreenX,
    boundScreenY,
    boundR: 0.96,
    collarA,
    collarB,
    bellPos,
  };
}

/**
 * Evaluates the 3D signed distance to the Shiba Inu body in Shiba-local space.
 * Supports smooth 3D lateral spine bending during curved turns!
 */
export function evalShibaSDF(
  s: PreparedShibaSDF,
  px: number,
  py: number,
  pz: number,
): number {
  const p = s.pose;

  // 1. Curved organic torso & neck
  const dBack = sdRoundCone(
    px, py, pz,
    p.hip.x, p.hip.y, p.hip.z,
    p.waist.x, p.waist.y, p.waist.z,
    0.15, 0.145,
  );
  const dChest = sdRoundCone(
    px, py, pz,
    p.waist.x, p.waist.y, p.waist.z,
    p.chest.x, p.chest.y, p.chest.z,
    0.148, 0.175,
  );
  let d = smin(dBack, dChest, 0.11);

  const dBrisket = sdEllipsoid(
    px, py, pz,
    p.chest.x + 0.07, p.chest.y - 0.04, p.chest.z,
    0.14, 0.145, 0.14,
  );
  d = smin(d, dBrisket, 0.09);

  const dNeck = sdRoundCone(
    px, py, pz,
    p.chest.x + 0.02, p.chest.y + 0.02, p.chest.z,
    p.head.x - 0.02, p.head.y - 0.04, p.head.z,
    0.145, 0.118,
  );
  d = smin(d, dNeck, 0.09);

  // 2. Sculpted 3D Head (compact Shiba skull, fluffy cheeks, snout, sturdy double ears)
  const hx0 = px - p.head.x;
  const hy0 = py - p.head.y;
  const hz0 = pz - p.head.z;
  const hDist2 = hx0 * hx0 + hy0 * hy0 + hz0 * hz0;

  if (hDist2 < 0.34) {
    const hx1 = hx0 * s.cosHeadYaw - hz0 * s.sinHeadYaw;
    const hz = hx0 * s.sinHeadYaw + hz0 * s.cosHeadYaw;
    const hx = hx1 * s.cosHeadPitch - hy0 * s.sinHeadPitch;
    const hy = hx1 * s.sinHeadPitch + hy0 * s.cosHeadPitch;
    const az = Math.abs(hz);

    const cheekW = 0.165 * (1 + p.cheekSquish * 0.16);
    const dSkull = sdEllipsoid(hx, hy, hz, -0.01, 0.01, 0, 0.162, 0.142, cheekW);
    const dCheek = sdEllipsoid(hx, hy, az, 0.01, -0.045, 0.092, 0.105, 0.088, 0.094);
    let dHead = smin(dSkull, dCheek, 0.075);

    const dSnout = sdRoundCone(
      hx, hy, hz,
      0.06, -0.028, 0,
      0.265, -0.036, 0,
      0.092, 0.045,
    );
    const dJaw = sdRoundCone(
      hx, hy, hz,
      0.07, -0.068, 0,
      0.225, -0.072, 0,
      0.062, 0.034,
    );
    dHead = smin(dHead, smin(dSnout, dJaw, 0.035), 0.052);

    // Compact, sturdy, wide-set triangular Shiba ears (clearly separated in 3/4 view!)
    const ex0 = hx + 0.015;
    const ey0 = hy - 0.1;
    const ez0 = az - 0.106;
    const ex = ex0 * s.cosEar - ey0 * s.sinEar;
    const ey = ex0 * s.sinEar + ey0 * s.cosEar;
    const dEar = sdRoundCone(
      ex * 1.4, ey, ez0,
      0, 0, 0,
      0.035, 0.145, 0.04,
      0.072, 0.018,
    ) / 1.4;
    const dEarScoop = sdEllipsoid(ex - 0.038, ey - 0.058, ez0 - 0.008, 0, 0, 0, 0.028, 0.062, 0.034);
    dHead = smin(dHead, Math.max(dEar, -dEarScoop), 0.028);

    // Crisp button nose
    dHead = Math.min(dHead, sdEllipsoid(hx, hy, hz, 0.285, -0.024, 0, 0.034, 0.026, 0.034));

    // Panting tongue
    if (p.tongueAmount > 0.1) {
      const tLen = 0.072 * p.tongueAmount;
      dHead = Math.min(
        dHead,
        sdRoundCone(hx, hy, hz, 0.18, -0.075, 0, 0.225, -0.09 - tLen, 0, 0.024, 0.02),
      );
    }

    d = smin(d, dHead, 0.055);
  }

  // 3. Collar & tiny golden bell (skip when far from neck)
  const nx0 = px - p.neckMid.x;
  const ny0 = py - p.neckMid.y;
  if (nx0 * nx0 + ny0 * ny0 < 0.09) {
    const dCollar = sdRoundCone(
      px, py, pz,
      s.collarA.x, s.collarA.y, s.collarA.z,
      s.collarB.x, s.collarB.y, s.collarB.z,
      0.132, 0.132,
    );
    const dBell =
      Math.hypot(px - s.bellPos.x, py - s.bellPos.y, pz - s.bellPos.z) - 0.032;
    d = Math.min(d, Math.min(dCollar, dBell));
  }

  // 4. Iconic 3D Curled Tail (skip when far from tail)
  const tx0 = px - s.tailCx;
  const ty0 = py - s.tailCy;
  if (tx0 * tx0 + ty0 * ty0 < 0.16) {
    const tp = s.tailPts;
    let dTail = 1e6;
    for (let i = 0; i < TAIL_SEGMENTS; i++) {
      const a = i * 4;
      const b = a + 4;
      const seg = sdRoundCone(
        px, py, pz,
        tp[a], tp[a + 1], tp[a + 2],
        tp[b], tp[b + 1], tp[b + 2],
        tp[a + 3], tp[b + 3],
      );
      if (seg < dTail) dTail = seg;
    }
    d = smin(d, dTail, 0.045);
  }

  // 5. Four 3D Articulated Legs (skip when well above shoulder/hip line)
  if (py < p.chest.y + 0.12) {
    const fr = p.frontRight;
    const fl = p.frontLeft;
    const hr = p.hindRight;
    const hl = p.hindLeft;

    let dLegs = 1e6;
    if (px > p.waist.x - 0.12) {
      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, fr.root.x, fr.root.y, fr.root.z, fr.elbow.x, fr.elbow.y, fr.elbow.z, 0.068, 0.048));
      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, fr.elbow.x, fr.elbow.y, fr.elbow.z, fr.paw.x, fr.paw.y, fr.paw.z, 0.046, 0.036));
      dLegs = Math.min(dLegs, sdEllipsoid(px, py, pz, fr.paw.x + 0.025, fr.paw.y, fr.paw.z, 0.052, 0.032, 0.038));

      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, fl.root.x, fl.root.y, fl.root.z, fl.elbow.x, fl.elbow.y, fl.elbow.z, 0.068, 0.048));
      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, fl.elbow.x, fl.elbow.y, fl.elbow.z, fl.paw.x, fl.paw.y, fl.paw.z, 0.046, 0.036));
      dLegs = Math.min(dLegs, sdEllipsoid(px, py, pz, fl.paw.x + 0.025, fl.paw.y, fl.paw.z, 0.052, 0.032, 0.038));
    }

    if (px < p.chest.x + 0.08) {
      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, hr.root.x, hr.root.y, hr.root.z, hr.stifle.x, hr.stifle.y, hr.stifle.z, 0.095, 0.064));
      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, hr.stifle.x, hr.stifle.y, hr.stifle.z, hr.hock.x, hr.hock.y, hr.hock.z, 0.058, 0.042));
      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, hr.hock.x, hr.hock.y, hr.hock.z, hr.paw.x, hr.paw.y, hr.paw.z, 0.04, 0.034));
      dLegs = Math.min(dLegs, sdEllipsoid(px, py, pz, hr.paw.x + 0.025, hr.paw.y, hr.paw.z, 0.052, 0.032, 0.038));

      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, hl.root.x, hl.root.y, hl.root.z, hl.stifle.x, hl.stifle.y, hl.stifle.z, 0.095, 0.064));
      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, hl.stifle.x, hl.stifle.y, hl.stifle.z, hl.hock.x, hl.hock.y, hl.hock.z, 0.058, 0.042));
      dLegs = Math.min(dLegs, sdRoundCone(px, py, pz, hl.hock.x, hl.hock.y, hl.hock.z, hl.paw.x, hl.paw.y, hl.paw.z, 0.04, 0.034));
      dLegs = Math.min(dLegs, sdEllipsoid(px, py, pz, hl.paw.x + 0.025, hl.paw.y, hl.paw.z, 0.052, 0.032, 0.038));
    }

    if (dLegs < 1e5) d = smin(d, dLegs, 0.05);
  }

  return d;
}

export function classifyShibaMaterial(
  s: PreparedShibaSDF,
  px: number,
  py: number,
  pz: number,
  hasCollar: boolean,
  isKuro: boolean,
): number {
  const p = s.pose;

  if (hasCollar) {
    const dBell =
      Math.hypot(px - s.bellPos.x, py - s.bellPos.y, pz - s.bellPos.z) - 0.038;
    if (dBell < 0.012) return MAT_BELL;

    const dCollar = sdRoundCone(
      px, py, pz,
      s.collarA.x, s.collarA.y, s.collarA.z,
      s.collarB.x, s.collarB.y, s.collarB.z,
      0.136, 0.136,
    );
    if (dCollar < 0.01) return MAT_COLLAR;
  }

  const hx0 = px - p.head.x;
  const hy0 = py - p.head.y;
  const hz0 = pz - p.head.z;
  if (hx0 * hx0 + hy0 * hy0 + hz0 * hz0 < 0.3) {
    const hx1 = hx0 * s.cosHeadYaw - hz0 * s.sinHeadYaw;
    const hz = hx0 * s.sinHeadYaw + hz0 * s.cosHeadYaw;
    const hx = hx1 * s.cosHeadPitch - hy0 * s.sinHeadPitch;
    const hy = hx1 * s.sinHeadPitch + hy0 * s.cosHeadPitch;
    const az = Math.abs(hz);

    if (sdEllipsoid(hx, hy, hz, 0.285, -0.024, 0, 0.042, 0.034, 0.042) < 0.006) {
      return MAT_INK;
    }

    if (p.tongueAmount > 0.1) {
      const tLen = 0.072 * p.tongueAmount;
      if (
        sdRoundCone(hx, hy, hz, 0.18, -0.075, 0, 0.225, -0.09 - tLen, 0, 0.03, 0.026) <
        0.008
      ) {
        return MAT_TONGUE;
      }
    }

    if (p.eyeState === "open") {
      if (sdEllipsoid(hx, hy, az, 0.118, 0.024, 0.084, 0.034, 0.034, 0.036) < 0.006) {
        return MAT_INK;
      }
    } else if (p.eyeState === "happy") {
      const dxE = hx - 0.112;
      const archY = 0.028 - dxE * dxE * 9.5;
      if (Math.abs(dxE) < 0.045 && Math.abs(hy - archY) < 0.018 && az > 0.05) {
        return MAT_INK;
      }
    } else {
      if (Math.abs(hx - 0.115) < 0.042 && Math.abs(hy - 0.018) < 0.014 && az > 0.05) {
        return MAT_INK;
      }
    }

    if (hx > 0.14 && hx < 0.25 && Math.abs(hy + 0.068 - (hx - 0.19) * 0.12) < 0.012 && az > 0.03) {
      return MAT_INK;
    }

    const browR = isKuro ? 0.036 : 0.024;
    if (sdEllipsoid(hx, hy, az, 0.098, 0.074, 0.066, browR, browR * 0.72, browR) < 0.006) {
      return MAT_BROW;
    }

    const ex0 = hx + 0.015;
    const ey0 = hy - 0.1;
    const ez0 = az - 0.106;
    const ex = ex0 * s.cosEar - ey0 * s.sinEar;
    const ey = ex0 * s.sinEar + ey0 * s.cosEar;
    if (ey > 0.015 && ey < 0.13 && ex > 0.002 && Math.abs(ez0) < 0.045) {
      return MAT_EAR_INNER;
    }

    const cheekCut = -0.008 + (hx - 0.05) * 0.04;
    if (hy < cheekCut && hx > -0.08) {
      return MAT_URAJIRO;
    }
  }

  const spineT = Math.max(0, Math.min(1, (px - p.hip.x) / Math.max(0.05, p.chest.x - p.hip.x)));
  const spineY = p.hip.y + (p.chest.y - p.hip.y) * spineT;

  if (py < 0.18 && p.napBlend < 0.6) return MAT_URAJIRO;
  if (px > p.chest.x + 0.04 && py < p.head.y - 0.05 && py > 0.14) return MAT_URAJIRO;
  if (px > p.hip.x - 0.04 && px < p.chest.x + 0.14 && py < spineY - 0.065) return MAT_URAJIRO;

  if (px < p.hip.x + 0.04 && py > p.hip.y + 0.06) {
    if (Math.hypot(px - s.tailCx, py - s.tailCy) < 0.14 * p.tailCurl) {
      return MAT_URAJIRO;
    }
  }

  return MAT_PRIMARY;
}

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

export function createRayHit(): RayHit {
  return {
    hit: false,
    lx: 0,
    ly: 0,
    lz: 0,
    nx: 0,
    ny: 0,
    nz: 1,
    mat: MAT_PRIMARY,
    depth: 999,
    minDist: 999,
  };
}

/**
 * High-speed zero-allocation orthographic 3D sphere-tracer with gentle 18-deg
 * elevated camera pitch so Shibas walking in all 360 degrees read with depth.
 */
export function traceShibaRay(
  s: PreparedShibaSDF,
  wx: number,
  wy: number,
  hasCollar: boolean,
  isKuro: boolean,
  computeShading: boolean,
  out: RayHit,
): boolean {
  const bdx = wx - s.boundScreenX;
  const bdy = wy - s.boundScreenY;
  const r2 = s.boundR * s.boundR;
  const d2 = bdx * bdx + bdy * bdy;
  if (d2 > r2) {
    out.hit = false;
    out.depth = 999;
    out.minDist = Math.sqrt(d2) - s.boundR + 0.2;
    return false;
  }

  const zHalf = Math.sqrt(r2 - d2);
  const cy = s.cosYaw;
  const sy = s.sinYaw;
  let wz = zHalf + 0.04;
  const wzMin = -zHalf - 0.04;
  let minDist = 1e6;

  for (let step = 0; step < 16; step++) {
    // Rotate camera ray (wx, wy, wz) by elevated camera pitch around X -> world (rx, ry, rz)
    const ry = wy * CAM_COS_P + wz * CAM_SIN_P;
    const rz = -wy * CAM_SIN_P + wz * CAM_COS_P;
    // Rotate world -> Shiba-local space via inverse heading around Y
    const lx = wx * cy + rz * sy;
    const lz = -wx * sy + rz * cy;

    const dist = evalShibaSDF(s, lx, ry, lz);
    if (dist < minDist) minDist = dist;

    if (dist < 0.007) {
      out.hit = true;
      out.lx = lx;
      out.ly = ry;
      out.lz = lz;
      out.depth = 1.2 - wz;
      out.minDist = 0;

      if (!computeShading) {
        out.nx = 0;
        out.ny = 0;
        out.nz = 1;
        out.mat = MAT_PRIMARY;
        return true;
      }

      const e = 0.0065;
      const d1 = evalShibaSDF(s, lx + e, ry - e, lz - e);
      const d2s = evalShibaSDF(s, lx - e, ry - e, lz + e);
      const d3 = evalShibaSDF(s, lx - e, ry + e, lz - e);
      const d4 = evalShibaSDF(s, lx + e, ry + e, lz + e);

      const nlx = d1 - d2s - d3 + d4;
      const nly = -d1 - d2s + d3 + d4;
      const nlz = -d1 + d2s - d3 + d4;
      const invLen = 1 / (Math.hypot(nlx, nly, nlz) || 1);
      const ulx = nlx * invLen;
      const uly = nly * invLen;
      const ulz = nlz * invLen;

      // Local normal -> world -> camera space
      const wnx = ulx * cy - ulz * sy;
      const wny = uly;
      const wnz = ulx * sy + ulz * cy;
      out.nx = wnx;
      out.ny = wny * CAM_COS_P - wnz * CAM_SIN_P;
      out.nz = wny * CAM_SIN_P + wnz * CAM_COS_P;
      out.mat = classifyShibaMaterial(s, lx, ry, lz, hasCollar, isKuro);
      return true;
    }

    wz -= Math.max(dist, 0.014);
    if (wz < wzMin) break;
  }

  out.hit = false;
  out.depth = 999;
  out.minDist = minDist;
  return false;
}

/** Computes sculptural 3D lighting driven by the active time-of-day sun/moon direction & rim tint. */
export function shadeShibaHit(
  hit: RayHit,
  coat: CoatPalette,
  palette: {
    isDark: boolean;
    lightDir: readonly [number, number, number];
    rimColor: RGB;
    rimStrength: number;
    monoInk: RGB;
  },
  isShadedMono: boolean,
  lightDirOverride?: readonly [number, number, number],
): { weight: number; r: number; g: number; b: number } {
  const isDark = palette.isDark;
  const monoInk = palette.monoInk;
  const ld = lightDirOverride ?? palette.lightDir;
  const ndl = hit.nx * ld[0] + hit.ny * ld[1] + hit.nz * ld[2];
  const diff = Math.max(0, Math.min(1, ndl * 0.56 + 0.44));
  const fresnel = Math.pow(1 - Math.max(0, hit.nz), 2.1);
  const rim = fresnel * (hit.ny * 0.45 + 0.55);
  const ao = 0.74 + 0.26 * Math.min(1, hit.ly / 0.55);

  const lit = Math.min(1, diff * ao * 0.92 + rim * (0.28 + palette.rimStrength * 0.35));

  let baseColor: RGB = coat.primary;
  let tonalBias = 0;

  switch (hit.mat) {
    case MAT_INK:
      baseColor = coat.ink;
      return {
        weight: isDark ? 0.14 : 0.96,
        r: isShadedMono ? monoInk.r : baseColor.r,
        g: isShadedMono ? monoInk.g : baseColor.g,
        b: isShadedMono ? monoInk.b : baseColor.b,
      };
    case MAT_COLLAR:
      baseColor = coat.collar;
      tonalBias = isDark ? 0.14 : 0.22;
      break;
    case MAT_BELL:
      baseColor = coat.bell;
      tonalBias = 0.26;
      break;
    case MAT_TONGUE:
      baseColor = coat.tongue;
      tonalBias = 0.1;
      break;
    case MAT_BROW:
      baseColor = coat.brow;
      tonalBias = isDark ? 0.24 : -0.22;
      break;
    case MAT_EAR_INNER:
      baseColor = coat.earInner;
      tonalBias = isDark ? -0.14 : -0.1;
      break;
    case MAT_URAJIRO:
      baseColor = coat.urajiro;
      tonalBias = isDark ? 0.18 : -0.17;
      break;
    default: {
      const t = Math.max(0, Math.min(1, lit));
      const cA = t < 0.5 ? coat.shadow : coat.primary;
      const cB = t < 0.5 ? coat.primary : coat.highlight;
      const f = t < 0.5 ? t * 2 : (t - 0.5) * 2;
      baseColor = {
        r: Math.round(cA.r + (cB.r - cA.r) * f),
        g: Math.round(cA.g + (cB.g - cA.g) * f),
        b: Math.round(cA.b + (cB.b - cA.b) * f),
      };
      break;
    }
  }

  const rawWeight = isDark
    ? 0.26 + lit * 0.68 + tonalBias
    : 0.94 - lit * 0.42 + fresnel * 0.14 + tonalBias;
  const weight = Math.max(0.2, Math.min(0.96, rawWeight));

  if (isShadedMono) {
    return { weight, r: monoInk.r, g: monoInk.g, b: monoInk.b };
  }

  // Blend subtle atmospheric rim-light tint (golden at sunset, silver-blue at night, peach at dawn)
  const shadeGain = hit.mat === MAT_PRIMARY ? 1 : 0.84 + lit * 0.24;
  const rimMix = Math.min(0.55, rim * palette.rimStrength);
  const rBase = Math.min(255, baseColor.r * shadeGain);
  const gBase = Math.min(255, baseColor.g * shadeGain);
  const bBase = Math.min(255, baseColor.b * shadeGain);
  return {
    weight,
    r: Math.min(255, Math.round(rBase + (palette.rimColor.r - rBase) * rimMix)),
    g: Math.min(255, Math.round(gBase + (palette.rimColor.g - gBase) * rimMix)),
    b: Math.min(255, Math.round(bBase + (palette.rimColor.b - bBase) * rimMix)),
  };
}
