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

const rgb = (r: number, g: number, b: number): RGB => ({ r, g, b });

/** Restrained mineral & sumi-ink tones for bright paper / daytime scenes. */
const DAY_COATS: Record<ShibaCoat, CoatPalette> = {
  aka: {
    primary: rgb(186, 98, 42),
    highlight: rgb(216, 134, 70),
    shadow: rgb(118, 56, 22),
    urajiro: rgb(156, 134, 108),
    earInner: rgb(164, 108, 88),
    ink: rgb(30, 24, 20),
    brow: rgb(176, 148, 116),
    collar: rgb(172, 46, 42),
    bell: rgb(190, 144, 36),
    tongue: rgb(196, 96, 106),
  },
  kuro: {
    primary: rgb(42, 38, 36),
    highlight: rgb(78, 72, 66),
    shadow: rgb(20, 18, 18),
    urajiro: rgb(160, 124, 84),
    earInner: rgb(104, 82, 66),
    ink: rgb(14, 12, 12),
    brow: rgb(196, 150, 94),
    collar: rgb(176, 50, 44),
    bell: rgb(194, 148, 38),
    tongue: rgb(196, 96, 106),
  },
  shiro: {
    primary: rgb(132, 116, 98),
    highlight: rgb(158, 142, 124),
    shadow: rgb(92, 80, 66),
    urajiro: rgb(118, 106, 92),
    earInner: rgb(162, 124, 106),
    ink: rgb(32, 26, 22),
    brow: rgb(146, 132, 116),
    collar: rgb(52, 108, 84),
    bell: rgb(188, 144, 38),
    tongue: rgb(196, 98, 108),
  },
  goma: {
    primary: rgb(134, 74, 40),
    highlight: rgb(178, 104, 56),
    shadow: rgb(62, 40, 28),
    urajiro: rgb(152, 128, 102),
    earInner: rgb(136, 94, 74),
    ink: rgb(24, 18, 16),
    brow: rgb(174, 144, 108),
    collar: rgb(170, 52, 44),
    bell: rgb(188, 142, 36),
    tongue: rgb(196, 96, 106),
  },
};

/** Warm dawn-tinted mineral tones for morning light. */
const MORNING_COATS: Record<ShibaCoat, CoatPalette> = {
  ...DAY_COATS,
  aka: {
    ...DAY_COATS.aka,
    primary: rgb(194, 102, 48),
    highlight: rgb(228, 146, 82),
  },
};

/** Rich golden-hour backlit tones for sunset twilight. */
const SUNSET_COATS: Record<ShibaCoat, CoatPalette> = {
  aka: {
    primary: rgb(236, 138, 72),
    highlight: rgb(255, 204, 134),
    shadow: rgb(126, 56, 48),
    urajiro: rgb(248, 222, 194),
    earInner: rgb(228, 148, 128),
    ink: rgb(42, 22, 32),
    brow: rgb(252, 230, 202),
    collar: rgb(226, 66, 74),
    bell: rgb(252, 208, 96),
    tongue: rgb(240, 120, 134),
  },
  kuro: {
    primary: rgb(98, 82, 98),
    highlight: rgb(156, 126, 140),
    shadow: rgb(48, 36, 54),
    urajiro: rgb(236, 188, 140),
    earInner: rgb(170, 118, 114),
    ink: rgb(28, 18, 30),
    brow: rgb(248, 206, 152),
    collar: rgb(228, 72, 78),
    bell: rgb(252, 208, 96),
    tongue: rgb(240, 122, 136),
  },
  shiro: {
    primary: rgb(240, 214, 196),
    highlight: rgb(255, 240, 224),
    shadow: rgb(166, 130, 124),
    urajiro: rgb(252, 236, 222),
    earInner: rgb(234, 174, 158),
    ink: rgb(58, 36, 44),
    brow: rgb(255, 244, 230),
    collar: rgb(84, 166, 134),
    bell: rgb(252, 208, 96),
    tongue: rgb(240, 124, 138),
  },
  goma: {
    primary: rgb(206, 110, 64),
    highlight: rgb(244, 164, 104),
    shadow: rgb(96, 48, 46),
    urajiro: rgb(240, 208, 180),
    earInner: rgb(204, 136, 116),
    ink: rgb(38, 22, 28),
    brow: rgb(246, 216, 186),
    collar: rgb(226, 70, 76),
    bell: rgb(252, 208, 96),
    tongue: rgb(240, 120, 134),
  },
};

/** Moonlit silver-kissed tones for starry night canvas. */
const NIGHT_COATS: Record<ShibaCoat, CoatPalette> = {
  aka: {
    primary: rgb(214, 142, 86),
    highlight: rgb(246, 196, 146),
    shadow: rgb(118, 74, 52),
    urajiro: rgb(234, 228, 218),
    earInner: rgb(206, 152, 138),
    ink: rgb(32, 28, 36),
    brow: rgb(242, 236, 224),
    collar: rgb(214, 78, 74),
    bell: rgb(242, 206, 102),
    tongue: rgb(224, 126, 140),
  },
  kuro: {
    primary: rgb(116, 118, 128),
    highlight: rgb(172, 176, 188),
    shadow: rgb(56, 60, 72),
    urajiro: rgb(216, 190, 156),
    earInner: rgb(156, 132, 120),
    ink: rgb(24, 24, 32),
    brow: rgb(236, 208, 166),
    collar: rgb(216, 80, 76),
    bell: rgb(244, 208, 104),
    tongue: rgb(224, 126, 140),
  },
  shiro: {
    primary: rgb(218, 222, 226),
    highlight: rgb(244, 248, 252),
    shadow: rgb(138, 146, 158),
    urajiro: rgb(240, 244, 248),
    earInner: rgb(214, 186, 180),
    ink: rgb(48, 48, 58),
    brow: rgb(248, 250, 254),
    collar: rgb(88, 166, 136),
    bell: rgb(242, 206, 102),
    tongue: rgb(224, 128, 142),
  },
  goma: {
    primary: rgb(186, 118, 76),
    highlight: rgb(228, 168, 118),
    shadow: rgb(86, 62, 56),
    urajiro: rgb(226, 214, 198),
    earInner: rgb(188, 144, 128),
    ink: rgb(30, 26, 34),
    brow: rgb(236, 220, 198),
    collar: rgb(214, 82, 76),
    bell: rgb(242, 206, 102),
    tongue: rgb(224, 126, 140),
  },
};

export const THEME_PALETTES: Record<ResolvedTheme, ThemePalette> = {
  morning: {
    isDark: false,
    background: "#f5f0e8",
    skyGlyphTop: rgb(98, 148, 198),
    skyGlyphMid: rgb(168, 162, 182),
    skyGlyphHorizon: rgb(232, 148, 96),
    lightDir: [0.68, 0.42, 0.6],
    rimColor: rgb(248, 184, 112),
    rimStrength: 0.3,
    monoInk: rgb(38, 36, 42),
    monoMid: rgb(104, 100, 102),
    monoMuted: rgb(156, 148, 142),
    monoAccent: rgb(196, 104, 52),
    cloudLight: rgb(234, 190, 152),
    cloudShade: rgb(144, 162, 186),
    celestial: rgb(232, 134, 56),
    celestialGlow: rgb(240, 178, 116),
    hillFar: rgb(146, 166, 188),
    hillNear: rgb(116, 142, 136),
    groundTint: rgb(168, 156, 138),
    mote: rgb(224, 168, 126),
    shadow: rgb(148, 138, 128),
    ball: rgb(186, 78, 52),
    coats: MORNING_COATS,
  },
  day: {
    isDark: false,
    background: "#f4f6f3",
    skyGlyphTop: rgb(62, 132, 204),
    skyGlyphMid: rgb(108, 164, 216),
    skyGlyphHorizon: rgb(160, 196, 222),
    lightDir: [-0.34, 0.78, 0.52],
    rimColor: rgb(255, 250, 238),
    rimStrength: 0.2,
    monoInk: rgb(28, 36, 46),
    monoMid: rgb(90, 106, 122),
    monoMuted: rgb(138, 158, 176),
    monoAccent: rgb(186, 98, 42),
    cloudLight: rgb(196, 214, 228),
    cloudShade: rgb(124, 160, 196),
    celestial: rgb(234, 188, 72),
    celestialGlow: rgb(228, 208, 132),
    hillFar: rgb(128, 166, 188),
    hillNear: rgb(104, 148, 114),
    groundTint: rgb(144, 164, 138),
    mote: rgb(228, 156, 170),
    shadow: rgb(134, 148, 138),
    ball: rgb(192, 76, 52),
    coats: DAY_COATS,
  },
  sunset: {
    isDark: true,
    background: "#18101e",
    skyGlyphTop: rgb(88, 56, 128),
    skyGlyphMid: rgb(186, 78, 102),
    skyGlyphHorizon: rgb(244, 138, 78),
    lightDir: [-0.56, 0.28, 0.32],
    rimColor: rgb(255, 174, 96),
    rimStrength: 0.52,
    monoInk: rgb(248, 224, 200),
    monoMid: rgb(192, 142, 138),
    monoMuted: rgb(136, 92, 100),
    monoAccent: rgb(244, 152, 84),
    cloudLight: rgb(254, 182, 114),
    cloudShade: rgb(124, 58, 96),
    celestial: rgb(255, 210, 116),
    celestialGlow: rgb(242, 126, 86),
    hillFar: rgb(106, 48, 78),
    hillNear: rgb(68, 32, 54),
    groundTint: rgb(112, 64, 78),
    mote: rgb(252, 192, 144),
    shadow: rgb(10, 5, 14),
    ball: rgb(250, 194, 92),
    coats: SUNSET_COATS,
  },
  night: {
    isDark: true,
    background: "#090c14",
    skyGlyphTop: rgb(32, 44, 76),
    skyGlyphMid: rgb(42, 60, 102),
    skyGlyphHorizon: rgb(64, 90, 138),
    lightDir: [-0.46, 0.68, 0.56],
    rimColor: rgb(174, 208, 248),
    rimStrength: 0.45,
    monoInk: rgb(228, 232, 240),
    monoMid: rgb(138, 150, 172),
    monoMuted: rgb(76, 88, 112),
    monoAccent: rgb(224, 156, 94),
    cloudLight: rgb(108, 132, 168),
    cloudShade: rgb(44, 58, 86),
    celestial: rgb(244, 242, 222),
    celestialGlow: rgb(130, 160, 208),
    hillFar: rgb(40, 56, 86),
    hillNear: rgb(28, 40, 62),
    groundTint: rgb(56, 70, 94),
    mote: rgb(238, 224, 148),
    shadow: rgb(4, 6, 12),
    ball: rgb(236, 166, 92),
    coats: NIGHT_COATS,
  },
  light: {
    isDark: false,
    background: "#f5f2ea",
    skyGlyphTop: rgb(198, 190, 178),
    skyGlyphMid: rgb(210, 202, 190),
    skyGlyphHorizon: rgb(220, 212, 200),
    lightDir: [-0.34, 0.72, 0.6],
    rimColor: rgb(245, 242, 234),
    rimStrength: 0.08,
    monoInk: rgb(34, 30, 26),
    monoMid: rgb(104, 96, 86),
    monoMuted: rgb(168, 158, 144),
    monoAccent: rgb(186, 98, 42),
    cloudLight: rgb(206, 198, 186),
    cloudShade: rgb(176, 168, 156),
    celestial: rgb(196, 186, 170),
    celestialGlow: rgb(216, 208, 194),
    hillFar: rgb(186, 178, 164),
    hillNear: rgb(166, 158, 144),
    groundTint: rgb(182, 174, 160),
    mote: rgb(198, 148, 152),
    shadow: rgb(156, 146, 132),
    ball: rgb(176, 82, 54),
    coats: DAY_COATS,
  },
};

export function resolveTheme(theme: ShibaTheme): ResolvedTheme {
  if (theme === "dark") return "night";
  if (theme !== "auto") return theme;
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 9) return "morning";
  if (hour >= 9 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "sunset";
  return "night";
}

export const ALL_COATS: readonly ShibaCoat[] = ["aka", "kuro", "shiro", "goma"];

export const COAT_LABELS: Record<ShibaCoat, { en: string; ja: string }> = {
  aka: { en: "Red", ja: "赤柴" },
  kuro: { en: "Black & Tan", ja: "黒柴" },
  shiro: { en: "Cream", ja: "白柴" },
  goma: { en: "Sesame", ja: "胡麻柴" },
};

function parseColorCss(color: string): RGB {
  if (color.startsWith("#") && color.length === 7) {
    return {
      r: parseInt(color.slice(1, 3), 16),
      g: parseInt(color.slice(3, 5), 16),
      b: parseInt(color.slice(5, 7), 16),
    };
  }
  const m = /rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/.exec(color);
  if (m) {
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  }
  return { r: 245, g: 242, b: 234 };
}

function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
}

function blendCoat(a: CoatPalette, b: CoatPalette, t: number): CoatPalette {
  return {
    primary: lerpRgb(a.primary, b.primary, t),
    highlight: lerpRgb(a.highlight, b.highlight, t),
    shadow: lerpRgb(a.shadow, b.shadow, t),
    urajiro: lerpRgb(a.urajiro, b.urajiro, t),
    earInner: lerpRgb(a.earInner, b.earInner, t),
    ink: lerpRgb(a.ink, b.ink, t),
    brow: lerpRgb(a.brow, b.brow, t),
    collar: lerpRgb(a.collar, b.collar, t),
    bell: lerpRgb(a.bell, b.bell, t),
    tongue: lerpRgb(a.tongue, b.tongue, t),
  };
}

/** Smoothly interpolates two complete ThemePalettes (flat background, ASCII sky tones, hills, & coats). */
export function blendThemePalette(
  a: ThemePalette,
  b: ThemePalette,
  rawT: number,
): ThemePalette {
  const t = rawT <= 0 ? 0 : rawT >= 1 ? 1 : rawT;
  if (t <= 0) return a;
  if (t >= 1) return b;

  const bgA = parseColorCss(a.background);
  const bgB = parseColorCss(b.background);
  const bg = lerpRgb(bgA, bgB, t);

  return {
    isDark: t < 0.5 ? a.isDark : b.isDark,
    background: `rgb(${bg.r},${bg.g},${bg.b})`,
    skyGlyphTop: lerpRgb(a.skyGlyphTop, b.skyGlyphTop, t),
    skyGlyphMid: lerpRgb(a.skyGlyphMid, b.skyGlyphMid, t),
    skyGlyphHorizon: lerpRgb(a.skyGlyphHorizon, b.skyGlyphHorizon, t),
    lightDir: [
      a.lightDir[0] + (b.lightDir[0] - a.lightDir[0]) * t,
      a.lightDir[1] + (b.lightDir[1] - a.lightDir[1]) * t,
      a.lightDir[2] + (b.lightDir[2] - a.lightDir[2]) * t,
    ],
    rimColor: lerpRgb(a.rimColor, b.rimColor, t),
    rimStrength: a.rimStrength + (b.rimStrength - a.rimStrength) * t,
    monoInk: lerpRgb(a.monoInk, b.monoInk, t),
    monoMid: lerpRgb(a.monoMid, b.monoMid, t),
    monoMuted: lerpRgb(a.monoMuted, b.monoMuted, t),
    monoAccent: lerpRgb(a.monoAccent, b.monoAccent, t),
    cloudLight: lerpRgb(a.cloudLight, b.cloudLight, t),
    cloudShade: lerpRgb(a.cloudShade, b.cloudShade, t),
    celestial: lerpRgb(a.celestial, b.celestial, t),
    celestialGlow: lerpRgb(a.celestialGlow, b.celestialGlow, t),
    hillFar: lerpRgb(a.hillFar, b.hillFar, t),
    hillNear: lerpRgb(a.hillNear, b.hillNear, t),
    groundTint: lerpRgb(a.groundTint, b.groundTint, t),
    mote: lerpRgb(a.mote, b.mote, t),
    shadow: lerpRgb(a.shadow, b.shadow, t),
    ball: lerpRgb(a.ball, b.ball, t),
    coats: {
      aka: blendCoat(a.coats.aka, b.coats.aka, t),
      kuro: blendCoat(a.coats.kuro, b.coats.kuro, t),
      shiro: blendCoat(a.coats.shiro, b.coats.shiro, t),
      goma: blendCoat(a.coats.goma, b.coats.goma, t),
    },
  };
}
