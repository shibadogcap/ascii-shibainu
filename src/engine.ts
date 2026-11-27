import {
  computeSkyAstronomy,
  type GeoLocation,
  resolveTimeInput,
  type SkyAstronomy,
  TOKYO_LOCATION,
} from "./astronomy";
import {
  ALL_COATS,
  blendThemePalette,
  resolveTheme,
  type RGB,
  THEME_PALETTES,
  type ThemePalette,
} from "./palette";
import {
  SAMPLE_CIRCLES,
  sampleSculptGlyph,
  ShapeVectorMatcher,
} from "./shapeVectors";
import {
  createRng,
  type FloatingParticle,
  type RollingBall,
  screenYToYardZ,
  ShibaActor,
  type Vec3,
  YARD_BOT_Y,
  YARD_TOP_Y,
  yardZToScreenY,
} from "./shibaRig";
import {
  CAM_COS_P,
  CAM_SIN_P,
  createRayHit,
  prepareShibaSDF,
  shadeShibaHit,
  traceShibaRay,
} from "./shibaSdf";
import {
  createSkyState,
  renderTimeOfDaySky,
  type SkyState,
  updateSkyState,
} from "./skyRenderer";
import type {
  BackgroundStyle,
  ResolvedTheme,
  ShibaBehavior,
  ShibaCastItem,
  ShibaCoat,
  ShibaController,
  ShibaEngineOptions,
  ShibaStage,
  ShibaStyle,
  ShibaTheme,
} from "./types";
import {
  fetchLocationWeather,
  type LocationWeatherForecast,
  makeManualWeather,
  type WeatherOption,
  type WeatherSnapshot,
} from "./weather";

const DEFAULT_FONT =
  '"JetBrains Mono", "SF Mono", "Cascadia Code", "Fira Code", ui-monospace, Menlo, Consolas, monospace';

const CELL_ASPECT = 0.58;
const THEME_FADE_SEC = 2.4;

/** Single hero Shiba Inu by default. */
const DEFAULT_CAST: ShibaCastItem[] = [
  { coat: "aka", size: 1.0, x: 0.46, lane: 0.58, facing: 1, behavior: "trot" },
];

/** Representative Tokyo local minutes when a manual theme preset is selected without a fixed time. */
const PRESET_LOCAL_MINUTES: Record<Exclude<ResolvedTheme, "light">, number> = {
  morning: 6 * 60 + 35,
  day: 12 * 60 + 15,
  sunset: 16 * 60 + 20,
  night: 21 * 60,
};

export class ShibaEngine implements ShibaController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private matcher: ShapeVectorMatcher;
  private rng: () => number;

  private location: GeoLocation;
  private fixedTime: Date | null = null;
  private astronomy: SkyAstronomy;
  private lastAstroRefreshMs = 0;

  private weatherOption: WeatherOption;
  private liveForecast: LocationWeatherForecast | null = null;
  private weatherSnapshot: WeatherSnapshot;

  private themeOption: ShibaTheme;
  private resolvedTheme: ResolvedTheme;
  private fadeFromPalette: ThemePalette;
  private fadeToPalette: ThemePalette;
  private activePalette: ThemePalette;
  private fadeProgress = 1;

  private stage: ShibaStyle;
  private bgStyle: BackgroundStyle;
  private pointerEnabled: boolean;
  private still: boolean;
  private maxFps: number;
  private contain: boolean;
  private environmentEnabled: boolean;
  private cellHeightOption: number | "auto";
  private cellHeight = 9;
  private explicitWidth?: number;
  private explicitHeight?: number;
  private explicitDpr?: number;
  private pauseWhenHidden: boolean;
  private hiddenByObserver = false;
  private hiddenByTab = false;
  private contrast: number;
  private fontFamily: string;

  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private cols = 0;
  private rows = 0;
  private cellW = 0;

  private cellChar: string[] = [];
  private cellR = new Uint8Array(0);
  private cellG = new Uint8Array(0);
  private cellB = new Uint8Array(0);
  private cellDepth = new Float32Array(0);

  private actors: ShibaActor[] = [];
  private visitor: ShibaActor | null = null;
  private visitorScenario: "tag" | "stroll" | "dance" | "hangout" = "tag";
  private lastVisitorScenario: "tag" | "stroll" | "dance" | "hangout" | null = null;
  private visitorPhase: "idle" | "greet" | "act1" | "act2" | "farewell" | "leave" = "idle";
  private visitorTimer = 0;
  private visitorCooldown = 290;
  private visitorNextId = 100;

  private sky: SkyState;
  private particles: FloatingParticle[] = [];
  private ball: RollingBall = {
    active: false,
    x: 0.5,
    z: 0.5,
    h: 0,
    vx: 0,
    vz: 0,
    vh: 0,
    age: 0,
    caughtBy: null,
    presented: false,
  };

  private pointer = { active: false, x: 0, y: 0 };
  private readonly rgbCache = new Map<number, string>();
  private canBatchRuns = false;

  private rafId: number | null = null;
  private lastFrameTs = 0;
  private elapsed = 0;
  private paused = false;
  private destroyed = false;

  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private mediaQuery: MediaQueryList | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    cast?: ShibaCastItem[],
    options: ShibaEngineOptions = {},
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("ShibaEngine: 2D canvas context unavailable.");
    this.ctx = ctx;

    this.location = options.location ?? TOKYO_LOCATION;
    this.fixedTime =
      options.time !== undefined ? resolveTimeInput(options.time, this.location) : null;
    this.themeOption = options.theme ?? "auto";
    this.weatherOption = options.weather ?? "auto";
    this.weatherSnapshot =
      this.weatherOption === "auto"
        ? makeManualWeather("clear", "fallback")
        : makeManualWeather(this.weatherOption, "manual");

    const respectReduced = options.respectReducedMotion ?? true;
    const prefersReduced =
      respectReduced &&
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    this.astronomy = computeSkyAstronomy(new Date(), this.location);
    this.resolvedTheme = resolveTheme(this.themeOption);
    this.activePalette = THEME_PALETTES[this.resolvedTheme];
    this.fadeFromPalette = this.activePalette;
    this.fadeToPalette = this.activePalette;
    this.still = options.still ?? prefersReduced;
    this.maxFps = options.maxFps && options.maxFps > 0 ? options.maxFps : 60;
    this.syncAstronomyAndTheme(true, true);

    this.stage = options.shibaStyle ?? options.stage ?? "full";
    this.environmentEnabled = options.environment ?? true;
    this.bgStyle = options.bgStyle ?? (this.environmentEnabled ? "scenic" : "none");
    this.pointerEnabled = options.pointer ?? true;
    this.contain = options.contain ?? true;
    this.cellHeightOption = options.cellHeight ?? "auto";
    this.explicitWidth = options.width;
    this.explicitHeight = options.height;
    this.explicitDpr = options.dpr;
    this.pauseWhenHidden = options.pauseWhenHidden ?? true;
    this.contrast = options.contrast ?? 1.9;
    this.fontFamily = options.fontFamily ?? DEFAULT_FONT;
    this.rng = createRng(options.seed ?? 20260408);
    this.visitorCooldown = 270 + this.rng() * 60;

    this.matcher = new ShapeVectorMatcher(this.fontFamily);
    this.sky = createSkyState(this.rng);
    const isNight = this.getDayPhase() === "night";
    const sourceCast = cast && cast.length > 0 ? cast : DEFAULT_CAST;
    const initialCast = sourceCast.map((item) =>
      item.behavior === undefined && isNight
        ? { ...item, behavior: "nap" as ShibaBehavior }
        : !cast && isNight
          ? { ...item, behavior: "nap" as ShibaBehavior }
          : item,
    );
    this.setCast(initialCast);
    this.syncSize();
    this.bindEvents();

    if (this.weatherOption === "auto" && typeof fetch === "function") {
      void this.refreshWeather();
    }

    if (this.still) {
      this.renderFrame(0);
    } else {
      this.startLoop();
    }
  }

  private getDayPhase(): "morning" | "day" | "sunset" | "night" {
    return this.resolvedTheme === "light"
      ? this.astronomy.autoTheme
      : this.resolvedTheme;
  }

  private transitionToTheme(nextTheme: ResolvedTheme, immediate = false): void {
    const prevTheme = this.resolvedTheme;
    this.resolvedTheme = nextTheme;
    const targetPal = THEME_PALETTES[nextTheme];

    if (immediate || this.still) {
      this.fadeFromPalette = targetPal;
      this.fadeToPalette = targetPal;
      this.activePalette = targetPal;
      this.fadeProgress = 1;
      return;
    }

    if (prevTheme === nextTheme) {
      return;
    }

    // Start a smooth 2.4-second cross-fade from the exact currently displayed palette!
    this.fadeFromPalette = this.activePalette;
    this.fadeToPalette = targetPal;
    this.fadeProgress = 0;

    // Time-of-day mood nudge: curl up soon when night falls; wake up & stretch when morning/day arrives!
    if (nextTheme === "night" && prevTheme !== "night") {
      for (const a of this.actors) {
        if (!a.isVisitor && a.fetchPhase === "idle" && a.playMode === "none" && a.behavior !== "nap") {
          a.behaviorTimer = Math.min(a.behaviorTimer, 2.2);
        }
      }
    } else if ((nextTheme === "morning" || nextTheme === "day") && prevTheme === "night") {
      for (const a of this.actors) {
        if (!a.isVisitor && a.behavior === "nap") {
          a.behaviorTimer = Math.min(a.behaviorTimer, 1.4);
        }
      }
    }
  }

  private syncAstronomyAndTheme(force = false, immediate = false): void {
    const nowMs = Date.now();
    if (!force && (this.fixedTime !== null || nowMs - this.lastAstroRefreshMs < 2000)) {
      return;
    }
    this.lastAstroRefreshMs = nowMs;

    let targetDate: Date;
    if (this.fixedTime !== null) {
      targetDate = this.fixedTime;
    } else if (this.themeOption === "auto" || this.themeOption === "light") {
      targetDate = new Date(nowMs);
    } else {
      const presetKey = this.themeOption === "dark" ? "night" : this.themeOption;
      targetDate = resolveTimeInput(
        PRESET_LOCAL_MINUTES[presetKey],
        this.location,
        new Date(nowMs),
      );
    }

    this.astronomy = computeSkyAstronomy(targetDate, this.location);

    const nextTheme: ResolvedTheme =
      this.themeOption === "auto"
        ? this.astronomy.autoTheme
        : resolveTheme(this.themeOption);
    this.transitionToTheme(nextTheme, immediate);

    this.syncWeatherSnapshot();
  }

  private syncWeatherSnapshot(): void {
    if (this.weatherOption !== "auto") {
      this.weatherSnapshot = makeManualWeather(this.weatherOption, "manual");
      return;
    }
    if (!this.liveForecast) {
      this.weatherSnapshot = makeManualWeather("clear", "fallback");
      return;
    }
    if (this.fixedTime !== null) {
      const hr = this.astronomy.localHours;
      this.weatherSnapshot = this.liveForecast.hourly[hr] ?? this.liveForecast.current;
    } else {
      this.weatherSnapshot = this.liveForecast.current;
    }
  }

  setCast(cast: ShibaCastItem[]): void {
    const items = cast.length > 0 ? cast : DEFAULT_CAST;
    this.visitor = null;
    this.visitorPhase = "idle";
    this.visitorTimer = 0;
    this.actors = items.map((item, idx) => new ShibaActor(idx, item, this.rng));
    if (this.still) this.renderFrame(0);
  }

  /** Smoothly swaps the hero Shiba's coat without resetting position or posture. */
  setCoat(coat: ShibaCoat): void {
    for (const a of this.actors) {
      if (!a.isVisitor) a.coat = coat;
    }
    if (this.still || this.paused) this.renderFrame(0);
  }

  setTheme(theme: ShibaTheme): void {
    this.themeOption = theme;
    if (theme !== "auto" && theme !== "light") {
      // Clear fixedTime when choosing a manual time-of-day preset so sun/moon align with it
      this.fixedTime = null;
    }
    this.syncAstronomyAndTheme(true);
    if (this.still || this.paused) this.renderFrame(0);
  }

  /**
   * Sets a specific date/time (Date, "YYYY-MM-DD", "HH:MM", ISO string, or local minutes 0..1440)
   * or `null` for live clock. Automatically resolves Tokyo sun/moon positions, lunar age/phase,
   * sky theme (with 2.4s smooth fade), lighting, and hourly weather.
   */
  setTime(time: Date | string | number | null): void {
    this.fixedTime =
      time === null
        ? null
        : resolveTimeInput(time, this.location, this.fixedTime ?? new Date());
    if (this.themeOption !== "light") {
      this.themeOption = "auto";
    }
    this.syncAstronomyAndTheme(true);
    if (this.still || this.paused) this.renderFrame(0);
  }

  getAstronomy(): SkyAstronomy {
    return this.astronomy;
  }

  setWeather(weather: WeatherOption): void {
    this.weatherOption = weather;
    this.syncWeatherSnapshot();
    if (weather === "auto" && !this.liveForecast && typeof fetch === "function") {
      void this.refreshWeather();
    }
    if (this.still || this.paused) this.renderFrame(0);
  }

  getWeather(): WeatherSnapshot {
    return this.weatherSnapshot;
  }

  async refreshWeather(): Promise<WeatherSnapshot> {
    try {
      const forecast = await fetchLocationWeather(this.location);
      if (!this.destroyed) {
        this.liveForecast = forecast;
        this.syncWeatherSnapshot();
        if (this.still || this.paused) this.renderFrame(0);
      }
    } catch {
      // Offline / blocked network: keep graceful fallback without throwing
    }
    return this.weatherSnapshot;
  }

  /** Sets only the Shiba Inu's rendering style without altering the background style. */
  setShibaStyle(style: ShibaStyle): void {
    this.stage = style;
    if (this.still || this.paused) this.renderFrame(0);
  }

  /** Sets only the background style without altering the Shiba Inu's rendering style. */
  setBgStyle(style: BackgroundStyle): void {
    this.bgStyle = style;
    this.environmentEnabled = style !== "none";
    if (this.still || this.paused) this.renderFrame(0);
  }

  setStage(stage: ShibaStage): void {
    this.setShibaStyle(stage);
  }

  setCellHeight(cellHeight: number | "auto"): void {
    this.cellHeightOption = cellHeight;
    this.syncSize();
    if (this.still || this.paused) this.renderFrame(0);
  }

  /** Override explicit logical resolution (or pass undefined to resume auto-tracking CSS size). */
  setSize(width?: number, height?: number): void {
    this.explicitWidth = width;
    this.explicitHeight = height;
    this.syncSize();
    if (this.still || this.paused) this.renderFrame(0);
  }

  setEnvironment(enabled: boolean): void {
    this.environmentEnabled = enabled;
    if (!enabled) this.bgStyle = "none";
    else if (this.bgStyle === "none") this.bgStyle = "scenic";
    if (this.still || this.paused) this.renderFrame(0);
  }

  setBehaviorAll(behavior: ShibaBehavior): void {
    this.ball.active = false;
    this.ball.caughtBy = null;
    this.ball.presented = false;
    for (const actor of this.actors) {
      actor.setBehavior(behavior, 7);
    }
    if (this.still || this.paused) {
      for (const actor of this.actors) actor.snapBlendsToBehavior();
      this.renderFrame(0);
    }
  }

  /**
   * Launches the ball in a realistic 3D parabolic arc from the viewer's foreground
   * toward `(normX, normY)` on the 2D yard, triggering the structured 5-phase fetch!
   */
  tossBall(normX?: number, normY?: number): void {
    if (this.cssW <= 0 || this.cssH <= 0) return;

    // Pick a rewarding landing spot away from the Shiba if invoked by button without coords
    let targetX = normX ?? 0.22 + this.rng() * 0.56;
    let targetZ =
      normY !== undefined
        ? screenYToYardZ(normY * this.cssH, this.cssH)
        : 0.18 + this.rng() * 0.56;

    if (normX === undefined && this.actors.length > 0) {
      const hero = this.actors[0];
      targetX = hero.x > 0.5 ? 0.16 + this.rng() * 0.24 : 0.6 + this.rng() * 0.24;
      targetZ = 0.18 + this.rng() * 0.42;
    }

    targetX = Math.max(0.1, Math.min(0.9, targetX));
    targetZ = Math.max(0.12, Math.min(0.88, targetZ));

    // Launch from viewer's foreground edge -> lands near (targetX, targetZ) in ~0.55s
    const startX = Math.max(0.2, Math.min(0.8, 0.5 + (targetX - 0.5) * 0.35));
    const startZ = 0.98;
    const flightT = 0.52;
    const gravity = 1.65;
    const startH = 0.16;

    this.ball = {
      active: true,
      x: startX,
      z: startZ,
      h: startH,
      vx: (targetX - startX) / flightT,
      vz: (targetZ - startZ) / flightT,
      vh: (0.5 * gravity * flightT * flightT - startH) / flightT,
      age: 0,
      caughtBy: null,
      presented: false,
    };

    // Notify hero Shiba to begin structured fetch!
    if (this.actors.length > 0) {
      const hero = this.actors[0];
      if (hero.playMode !== "none") {
        hero.playMode = "none";
        hero.playPartner = null;
        if (this.visitor) {
          this.visitor.playMode = "leave";
          this.visitor.playPartner = null;
          this.visitorPhase = "leave";
          this.visitorTimer = 10;
        }
      }
      hero.notifyBallThrown(this.getDayPhase());
    }
  }

  petNearest(normX = 0.5, normY = 0.65): void {
    if (this.actors.length === 0) return;
    const px = normX * this.cssW;
    const py = normY * this.cssH;
    let nearest = this.actors[0];
    let bestDist = Infinity;
    for (const a of this.actors) {
      const ax = a.getScreenX(this.cssW);
      const ay = a.getGroundY(this.cssH) - a.getScalePx(this.cssW, this.cssH) * 0.42;
      const d = Math.hypot(ax - px, ay - py);
      if (d < bestDist) {
        bestDist = d;
        nearest = a;
      }
    }
    nearest.pet(
      this.particles,
      nearest.getScreenX(this.cssW),
      nearest.getGroundY(this.cssH),
      nearest.getScalePx(this.cssW, this.cssH),
    );
  }

  /**
   * Summons a friendly guest Shiba Inu from off-screen for one of 4 varied playdate scenarios
   * (`tag` chase, `stroll` side-by-side walk, `dance` circling play-bows, or `hangout` cozy rest),
   * then trots happily back off-screen. Automatically triggers ~every 5 minutes on wider canvases (`>= 520px`).
   */
  triggerVisitor(): void {
    if (this.visitor !== null || this.actors.length === 0) return;
    const hero = this.actors[0];
    const choices = ALL_COATS.filter((c) => c !== hero.coat);
    const guestCoat = choices[Math.floor(this.rng() * choices.length)] ?? "kuro";
    // Always enter from the opposite side of the hero so the guest never wedges between hero & wall!
    const fromLeft = hero.x >= 0.5;
    const startX = fromLeft ? -0.07 : 1.07;
    const exitX = fromLeft ? 1.16 : -0.16;
    const lane = 0.28 + this.rng() * 0.44;
    const sign: 1 | -1 = this.rng() < 0.5 ? 1 : -1;

    // Pick a varied scenario (never repeating the exact same one twice in a row!)
    const allScenarios: Array<"tag" | "stroll" | "dance" | "hangout"> = [
      "tag",
      "stroll",
      "dance",
      "hangout",
    ];
    const pool = allScenarios.filter((s) => s !== this.lastVisitorScenario);
    const scenario = pool[Math.floor(this.rng() * pool.length)] ?? "tag";
    this.visitorScenario = scenario;
    this.lastVisitorScenario = scenario;

    const guest = new ShibaActor(
      this.visitorNextId++,
      {
        coat: guestCoat,
        size: 0.93 + this.rng() * 0.1,
        x: startX,
        lane,
        facing: fromLeft ? 1 : -1,
        behavior: "trot",
        collar: true,
      },
      this.rng,
    );
    guest.isVisitor = true;
    guest.visitorEntered = false;
    guest.exitX = exitX;
    guest.playSign = sign;
    guest.playMode = "greet";
    guest.playPartner = hero;

    hero.fetchPhase = "idle";
    hero.playSign = sign;
    hero.playAnchorX = 0.24 + this.rng() * 0.52;
    hero.playAnchorZ = 0.26 + this.rng() * 0.48;
    hero.playMode = "greet";
    hero.playPartner = guest;

    this.actors.push(guest);
    this.visitor = guest;
    this.visitorPhase = "greet";
    this.visitorTimer = 3.1 + this.rng() * 1.0;
    this.visitorCooldown = 270 + this.rng() * 60;

    if (this.still || this.paused) this.renderFrame(0);
  }

  toAsciiText(): string {
    const lines: string[] = new Array(this.rows);
    for (let r = 0; r < this.rows; r++) {
      let line = "";
      const base = r * this.cols;
      for (let c = 0; c < this.cols; c++) {
        line += this.cellChar[base + c] ?? " ";
      }
      lines[r] = line;
    }
    return lines.join("\n");
  }

  pause(): void {
    this.paused = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resume(): void {
    if (this.destroyed || this.still) return;
    this.paused = false;
    this.lastFrameTs = performance.now();
    this.startLoop();
  }

  destroy(): void {
    this.destroyed = true;
    this.pause();
    this.unbindEvents();
  }

  private isEffectivelyPaused(): boolean {
    return (
      this.paused ||
      (this.pauseWhenHidden && (this.hiddenByObserver || this.hiddenByTab))
    );
  }

  private syncRunState(): void {
    if (this.destroyed || this.still) return;
    if (this.isEffectivelyPaused()) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (this.rafId === null) {
      this.startLoop();
    }
  }

  private syncSize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const rawW = this.explicitWidth ?? (rect.width || this.canvas.width || 640);
    const rawH = this.explicitHeight ?? (rect.height || this.canvas.height || 360);
    const w = Math.max(120, Math.round(rawW));
    const h = Math.max(80, Math.round(rawH));
    const dpr =
      this.explicitDpr ??
      Math.min(2, (typeof window !== "undefined" ? window.devicePixelRatio : 1) || 1);

    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;

    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);

    // Auto-scale ASCII cell density gracefully for any resolution (from 200px cards to 4K heroes)
    if (this.cellHeightOption === "auto") {
      const autoH = Math.round(Math.min(w / 82, h / 34) * 2) / 2;
      this.cellHeight = Math.max(7, Math.min(13, autoH));
    } else {
      this.cellHeight = Math.max(6, Math.min(24, this.cellHeightOption));
    }

    // Measure true monospace glyph width so same-color runs can be drawn in a single fillText call
    const fontStr = `500 ${Math.round(this.cellHeight * 0.94)}px ${this.fontFamily}`;
    this.ctx.save();
    this.ctx.font = fontStr;
    const wM = this.ctx.measureText("M").width;
    const wDot = this.ctx.measureText(".").width;
    const wSpace = this.ctx.measureText(" ").width;
    const wTen = this.ctx.measureText("MMMMMMMMMM").width / 10;
    this.ctx.restore();

    if (
      wM > 3 &&
      Math.abs(wM - wDot) < 0.25 &&
      Math.abs(wM - wSpace) < 0.25 &&
      Math.abs(wM - wTen) < 0.25
    ) {
      this.cellW = wTen;
      this.canBatchRuns = true;
    } else {
      this.cellW = this.cellHeight * CELL_ASPECT;
      this.canBatchRuns = false;
    }

    this.cols = Math.max(20, Math.floor(w / this.cellW));
    this.rows = Math.max(10, Math.floor(h / this.cellHeight));

    const total = this.cols * this.rows;
    if (this.cellChar.length !== total) {
      this.cellChar = new Array<string>(total).fill(" ");
      this.cellR = new Uint8Array(total);
      this.cellG = new Uint8Array(total);
      this.cellB = new Uint8Array(total);
      this.cellDepth = new Float32Array(total);
    }
  }

  private startLoop(): void {
    if (this.rafId !== null || this.destroyed || this.isEffectivelyPaused()) return;
    this.lastFrameTs = performance.now();
    const minFrameMs = 1000 / this.maxFps - 1;
    const tick = (now: number) => {
      if (this.destroyed || this.isEffectivelyPaused()) {
        this.rafId = null;
        return;
      }
      if (now - this.lastFrameTs < minFrameMs) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
      this.lastFrameTs = now;
      this.renderFrame(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private updateVisitorPlaydate(
    dt: number,
    dayPhase: "morning" | "day" | "sunset" | "night",
  ): void {
    if (this.visitor === null) {
      // On wide screens (>= 520px) with a solo Shiba during daytime/morning/sunset,
      // a neighborhood Shiba drops by ~once every 5 minutes for a varied playdate!
      if (
        this.cssW >= 520 &&
        this.actors.length === 1 &&
        dayPhase !== "night" &&
        !this.ball.active
      ) {
        this.visitorCooldown -= dt;
        if (this.visitorCooldown <= 0) {
          this.triggerVisitor();
        }
      }
      return;
    }

    const hero = this.actors[0];
    const guest = this.visitor;
    if (!hero || hero.id === guest.id) {
      this.visitor = null;
      this.visitorPhase = "idle";
      return;
    }

    this.visitorTimer -= dt;
    const sc = this.visitorScenario;

    if (this.visitorPhase === "greet" && this.visitorTimer <= 0) {
      this.visitorPhase = "act1";
      if (sc === "tag") {
        this.visitorTimer = 4.0 + this.rng() * 1.2;
        const guestChasesFirst = this.rng() < 0.5;
        guest.playMode = guestChasesFirst ? "chase" : "flee";
        hero.playMode = guestChasesFirst ? "flee" : "chase";
      } else if (sc === "stroll") {
        this.visitorTimer = 5.4 + this.rng() * 1.4;
        hero.playAnchorX = 0.2 + this.rng() * 0.6;
        hero.playAnchorZ = 0.25 + this.rng() * 0.5;
        hero.playMode = "stroll";
        guest.playMode = "stroll";
      } else if (sc === "dance") {
        this.visitorTimer = 4.8 + this.rng() * 1.4;
        hero.playMode = "orbit";
        guest.playMode = "orbit";
      } else {
        // hangout: stroll briefly together before sitting/resting side-by-side
        this.visitorTimer = 3.0 + this.rng() * 1.0;
        hero.playAnchorX = 0.3 + this.rng() * 0.4;
        hero.playAnchorZ = 0.38 + this.rng() * 0.32;
        hero.playMode = "stroll";
        guest.playMode = "stroll";
      }
    } else if (this.visitorPhase === "act1" && this.visitorTimer <= 0) {
      this.visitorPhase = "act2";
      if (sc === "tag") {
        this.visitorTimer = 4.0 + this.rng() * 1.2;
        // Swap chaser & runner + flip orbital swirl direction!
        const nextSign: 1 | -1 = hero.playSign === 1 ? -1 : 1;
        hero.playSign = nextSign;
        guest.playSign = nextSign;
        const heroWasChasing = hero.playMode === "chase";
        hero.playMode = heroWasChasing ? "flee" : "chase";
        guest.playMode = heroWasChasing ? "chase" : "flee";
      } else if (sc === "stroll") {
        this.visitorTimer = 3.4 + this.rng() * 1.0;
        // End the buddy walk with either a brief joyful chase or peaceful sit together!
        if (this.rng() < 0.55) {
          hero.playMode = "flee";
          guest.playMode = "chase";
        } else {
          hero.playMode = "chill";
          guest.playMode = "chill";
        }
      } else if (sc === "dance") {
        this.visitorTimer = 3.6 + this.rng() * 1.0;
        // Burst from circling play-bows into a quick dash!
        hero.playMode = "chase";
        guest.playMode = "flee";
      } else {
        // hangout: sit / rest calmly side-by-side!
        this.visitorTimer = 5.2 + this.rng() * 1.5;
        hero.playMode = "chill";
        guest.playMode = "chill";
      }
    } else if (this.visitorPhase === "act2" && this.visitorTimer <= 0) {
      this.visitorPhase = "farewell";
      this.visitorTimer = 1.6 + this.rng() * 0.6;
      hero.playMode = "greet";
      guest.playMode = "greet";
    } else if (this.visitorPhase === "farewell" && this.visitorTimer <= 0) {
      this.visitorPhase = "leave";
      this.visitorTimer = 12.0;
      hero.playMode = "none";
      hero.playPartner = null;
      hero.setBehavior(sc === "hangout" ? "stretch" : "sit", 3.4);
      guest.exitX = guest.x < 0.5 ? -0.16 : 1.16;
      guest.playMode = "leave";
      guest.playPartner = null;
    } else if (this.visitorPhase === "leave") {
      if (guest.x < -0.11 || guest.x > 1.11 || this.visitorTimer <= 0) {
        const idx = this.actors.indexOf(guest);
        if (idx !== -1) this.actors.splice(idx, 1);
        this.visitor = null;
        this.visitorPhase = "idle";
        this.visitorCooldown = 270 + this.rng() * 60;
      }
    }
  }

  /**
   * Softly prevents any two non-leaving Shibas from sinking into each other during greetings,
   * cozy hangouts, or tight chases, keeping clean nose-to-nose breathing room.
   */
  private resolveActorOverlap(dt: number): void {
    if (this.actors.length < 2 || this.cssW <= 0 || this.cssH <= 0) return;
    const yardW = Math.max(1, this.cssW);
    const yardH = Math.max(1, this.cssH * (YARD_BOT_Y - YARD_TOP_Y));
    const pushRate = Math.min(1, dt * 8.5);

    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (a.playMode === "leave" || (a.isVisitor && !a.visitorEntered)) continue;
      for (let j = i + 1; j < this.actors.length; j++) {
        const b = this.actors[j];
        if (b.playMode === "leave" || (b.isVisitor && !b.visitorEntered)) continue;

        const sa = a.getScalePx(this.cssW, this.cssH);
        const sb = b.getScalePx(this.cssW, this.cssH);
        const avgS = (sa + sb) * 0.5;
        const avgZ = (a.z + b.z) * 0.5;
        const zSlope = Math.max(0.32, 1.38 * Math.pow(Math.max(0.04, avgZ), 0.38));

        const dx = (b.x - a.x) * yardW;
        const dz = ((b.z - a.z) * yardH * zSlope) / 0.68;
        const dist = Math.hypot(dx, dz);
        const minCenterDist = avgS * 1.4;

        if (dist < minCenterDist) {
          const nx = dist > 1e-3 ? dx / dist : 1;
          const nz = dist > 1e-3 ? dz / dist : 0;
          const overlap = (minCenterDist - dist) * 0.5 * pushRate;

          const shiftX = (nx * overlap) / yardW;
          const shiftZ = (nz * overlap * 0.68) / (yardH * zSlope);

          const mXa = Math.max(0.05, Math.min(0.16, (sa * 0.34) / yardW));
          const mXb = Math.max(0.05, Math.min(0.16, (sb * 0.34) / yardW));

          const prevAx = a.x;
          const prevAz = a.z;
          const prevBx = b.x;
          const prevBz = b.z;

          a.x = Math.max(mXa, Math.min(1 - mXa, a.x - shiftX));
          a.z = Math.max(0.08, Math.min(0.92, a.z - shiftZ));
          b.x = Math.max(mXb, Math.min(1 - mXb, b.x + shiftX));
          b.z = Math.max(0.08, Math.min(0.92, b.z + shiftZ));

          // Keep world metric coords synchronized with resolved yard positions
          a.worldX += ((a.x - prevAx) * yardW) / Math.max(1, sa);
          a.worldZ += ((a.z - prevAz) * yardH * zSlope) / Math.max(1, sa * 0.68);
          b.worldX += ((b.x - prevBx) * yardW) / Math.max(1, sb);
          b.worldZ += ((b.z - prevBz) * yardH * zSlope) / Math.max(1, sb * 0.68);
        }
      }
    }
  }

  private updateWorld(dt: number): void {
    this.elapsed += dt;
    const dayPhase = this.getDayPhase();

    // Advance smooth 2.4-second theme / background cross-fade
    if (this.fadeProgress < 1) {
      this.fadeProgress = Math.min(1, this.fadeProgress + dt / THEME_FADE_SEC);
      const t = this.fadeProgress;
      const eased = t * t * (3 - 2 * t);
      this.activePalette = blendThemePalette(
        this.fadeFromPalette,
        this.fadeToPalette,
        eased,
      );
      if (this.fadeProgress >= 1) {
        this.activePalette = this.fadeToPalette;
        this.fadeFromPalette = this.fadeToPalette;
      }
    }

    updateSkyState(this.sky, dt, this.rng, this.weatherSnapshot.kind);
    this.updateVisitorPlaydate(dt, dayPhase);

    // 3D yard ball physics
    if (this.ball.active) {
      this.ball.age += dt;
      if (this.ball.caughtBy !== null) {
        // Visually held right in the Shiba's jaws as it trots back!
        const holder = this.actors.find((a) => a.id === this.ball.caughtBy);
        if (holder) {
          const s = holder.getScalePx(this.cssW, this.cssH);
          const pose = holder.computePose();
          const ch = Math.cos(pose.heading);
          const sh = Math.sin(pose.heading);
          const yardH = Math.max(1, this.cssH * (YARD_BOT_Y - YARD_TOP_Y));
          const mouthX = pose.head.x + 0.28;
          const mouthZ = pose.head.z;
          const wx = mouthX * ch - mouthZ * sh;
          const wz = mouthX * sh + mouthZ * ch;
          this.ball.x = holder.x + (wx * s) / Math.max(1, this.cssW);
          this.ball.z = holder.z + (wz * 0.72 * s) / yardH;
          this.ball.h = Math.max(0.02, (pose.head.y - 0.05) * (s / Math.max(1, this.cssH)));
        }
      } else {
        this.ball.vh -= 1.65 * dt;
        this.ball.x += this.ball.vx * dt;
        this.ball.z += this.ball.vz * dt;
        this.ball.h += this.ball.vh * dt;

        if (this.ball.x < 0.08) {
          this.ball.x = 0.08;
          this.ball.vx = Math.abs(this.ball.vx) * 0.55;
        } else if (this.ball.x > 0.92) {
          this.ball.x = 0.92;
          this.ball.vx = -Math.abs(this.ball.vx) * 0.55;
        }
        if (this.ball.z < 0.08) {
          this.ball.z = 0.08;
          this.ball.vz = Math.abs(this.ball.vz) * 0.55;
        } else if (this.ball.z > 0.94) {
          this.ball.z = 0.94;
          this.ball.vz = -Math.abs(this.ball.vz) * 0.55;
        }

        if (this.ball.h <= 0) {
          this.ball.h = 0;
          this.ball.vh = Math.abs(this.ball.vh) * 0.48;
          // Crisp ground rolling friction so the ball settles naturally!
          const drag = Math.exp(-3.4 * dt);
          this.ball.vx *= drag * 0.72;
          this.ball.vz *= drag * 0.72;
          if (this.ball.vh < 0.045) this.ball.vh = 0;
        }

        if (this.ball.age > 14) {
          this.ball.active = false;
        }
      }
    }

    const ptr = this.pointerEnabled ? this.pointer : null;
    for (const actor of this.actors) {
      actor.update(
        dt,
        this.cssW,
        this.cssH,
        this.contain,
        this.actors,
        ptr,
        this.ball,
        this.particles,
        dayPhase,
      );
    }

    this.resolveActorOverlap(dt);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }
  }

  private readonly setCell = (
    col: number,
    row: number,
    ch: string,
    r: number,
    g: number,
    b: number,
    depth: number,
  ): void => {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return;
    const idx = row * this.cols + col;
    if (depth <= this.cellDepth[idx]) {
      this.cellChar[idx] = ch;
      this.cellR[idx] = r;
      this.cellG[idx] = g;
      this.cellB[idx] = b;
      this.cellDepth[idx] = depth;
    }
  };

  private renderBall(offsetX: number, offsetY: number): void {
    if (!this.ball.active) return;
    const palette = this.activePalette;
    const sx = this.ball.x * this.cssW;
    const groundY = yardZToScreenY(this.ball.z, this.cssH);
    const ballY = groundY - this.ball.h * this.cssH;

    const col = Math.round((sx - offsetX) / this.cellW - 0.5);
    const row = Math.round((ballY - offsetY) / this.cellHeight - 0.5);
    const gRow = Math.round((groundY - offsetY) / this.cellHeight - 0.5);
    const sh = palette.shadow;
    const bc = palette.ball;

    if (this.ball.caughtBy !== null) {
      // Clearly carried in the Shiba's mouth!
      this.setCell(col, row, "@", bc.r, bc.g, bc.b, 0.5);
      if (this.ball.z >= 0.35) {
        this.setCell(col + 1, row, ")", bc.r, bc.g, bc.b, 0.5);
      }
      return;
    }

    const ballDepth = 1 + (1 - this.ball.z) * 40;
    if (this.ball.z < 0.32) {
      // Distant ball near the horizon shrinks cleanly to a single glyph
      this.setCell(col, gRow, ".", sh.r, sh.g, sh.b, 70);
      this.setCell(col, row, "o", bc.r, bc.g, bc.b, ballDepth);
      return;
    }

    // Crisp ground shadow showing 3D height during throw & bounce
    if (this.ball.h < 0.08) {
      this.setCell(col - 1, gRow, ".", sh.r, sh.g, sh.b, 70);
      this.setCell(col, gRow, ":", sh.r, sh.g, sh.b, 70);
      this.setCell(col + 1, gRow, ".", sh.r, sh.g, sh.b, 70);
    } else {
      this.setCell(col, gRow, ".", sh.r, sh.g, sh.b, 70);
    }

    this.setCell(col - 1, row, "(", bc.r, bc.g, bc.b, ballDepth);
    this.setCell(col, row, this.ball.z > 0.62 ? "@" : "o", bc.r, bc.g, bc.b, ballDepth);
    this.setCell(col + 1, row, ")", bc.r, bc.g, bc.b, ballDepth);
  }

  private renderSkeletonShiba(
    actor: ShibaActor,
    offsetX: number,
    offsetY: number,
  ): void {
    const palette = this.activePalette;
    const pose = actor.computePose();
    const scalePx = actor.getScalePx(this.cssW, this.cssH);
    const worldX = actor.getScreenX(this.cssW);
    const groundY = actor.getGroundY(this.cssH);
    const ch = Math.cos(pose.heading);
    const sh = Math.sin(pose.heading);

    const project = (v: Vec3): { col: number; row: number } => {
      const wx = v.x * ch - v.z * sh;
      const wz = v.x * sh + v.z * ch;
      const wy = v.y + actor.jumpOffset * 0.4;
      const scrX = worldX + wx * scalePx;
      const scrY = groundY - (wy * CAM_COS_P - wz * CAM_SIN_P) * scalePx;
      return {
        col: (scrX - offsetX) / this.cellW - 0.5,
        row: (scrY - offsetY) / this.cellHeight - 0.5,
      };
    };

    const drawLine = (a: Vec3, b: Vec3, colRgb: RGB, depth: number) => {
      const pa = project(a);
      const pb = project(b);
      const dx = pb.col - pa.col;
      const dy = pb.row - pa.row;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 1.5));
      const slope = Math.abs(dx) < 0.01 ? 99 : (dy * 1.65) / dx;
      const sym =
        Math.abs(slope) > 2.4
          ? "|"
          : Math.abs(slope) < 0.42
            ? "-"
            : slope > 0
              ? "\\"
              : "/";

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        this.setCell(
          Math.round(pa.col + dx * t),
          Math.round(pa.row + dy * t),
          sym,
          colRgb.r,
          colRgb.g,
          colRgb.b,
          depth,
        );
      }
    };

    const drawJoint = (v: Vec3, sym: string, colRgb: RGB, depth: number) => {
      const p = project(v);
      this.setCell(Math.round(p.col), Math.round(p.row), sym, colRgb.r, colRgb.g, colRgb.b, depth);
    };

    const ink = palette.monoInk;
    const muted = palette.monoMuted;
    const accent = palette.monoAccent;

    const spine: Vec3[] = [
      pose.tailBase,
      pose.hip,
      pose.waist,
      pose.chest,
      pose.neckMid,
      pose.head,
    ];
    for (let i = 0; i < spine.length - 1; i++) {
      drawLine(spine[i], spine[i + 1], ink, 10);
    }

    const cosP = Math.cos(pose.headPitch);
    const sinP = Math.sin(pose.headPitch);
    const cosHY = Math.cos(pose.headYaw);
    const sinHY = Math.sin(pose.headYaw);
    const headPoint = (lx: number, ly: number, lz: number): Vec3 => {
      const px = lx * cosP - ly * sinP;
      const py = lx * sinP + ly * cosP;
      return {
        x: pose.head.x + px * cosHY - lz * sinHY,
        y: pose.head.y + py,
        z: pose.head.z + px * sinHY + lz * cosHY,
      };
    };
    const nose = headPoint(0.29, -0.02, 0);
    drawLine(pose.head, nose, ink, 9);
    drawJoint(nose, "o", accent, 5);

    for (const zSign of [-1, 1] as const) {
      const earBase = headPoint(0.0, 0.1, zSign * 0.1);
      const earTip = headPoint(0.03, 0.25, zSign * 0.13);
      drawLine(earBase, earTip, zSign === 1 ? accent : muted, 8);
    }

    const prep = prepareShibaSDF(pose);
    for (let i = 0; i < 7; i++) {
      const a = i * 4;
      const b = a + 4;
      drawLine(
        { x: prep.tailPts[a], y: prep.tailPts[a + 1], z: prep.tailPts[a + 2] },
        { x: prep.tailPts[b], y: prep.tailPts[b + 1], z: prep.tailPts[b + 2] },
        accent,
        9,
      );
    }

    drawLine(pose.frontLeft.root, pose.frontLeft.elbow, muted, 12);
    drawLine(pose.frontLeft.elbow, pose.frontLeft.paw, muted, 12);
    drawLine(pose.hindLeft.root, pose.hindLeft.stifle, muted, 12);
    drawLine(pose.hindLeft.stifle, pose.hindLeft.hock, muted, 12);
    drawLine(pose.hindLeft.hock, pose.hindLeft.paw, muted, 12);

    drawLine(pose.frontRight.root, pose.frontRight.elbow, ink, 8);
    drawLine(pose.frontRight.elbow, pose.frontRight.paw, ink, 8);
    drawLine(pose.hindRight.root, pose.hindRight.stifle, ink, 8);
    drawLine(pose.hindRight.stifle, pose.hindRight.hock, ink, 8);
    drawLine(pose.hindRight.hock, pose.hindRight.paw, ink, 8);

    for (const pt of spine) drawJoint(pt, "+", accent, 6);
    for (const paw of [
      pose.frontLeft.paw,
      pose.frontRight.paw,
      pose.hindLeft.paw,
      pose.hindRight.paw,
    ]) {
      drawJoint(paw, "o", accent, 6);
    }
  }

  private renderShiba3D(
    actor: ShibaActor,
    laneDepthOffset: number,
    offsetX: number,
    offsetY: number,
  ): void {
    const palette = this.activePalette;
    const coat = palette.coats[actor.coat];
    const pose = actor.computePose();
    const prep = prepareShibaSDF(pose);

    const scalePx = actor.getScalePx(this.cssW, this.cssH);
    const invScale = 1 / Math.max(1, scalePx);
    const worldX = actor.getScreenX(this.cssW);
    const groundY = actor.getGroundY(this.cssH);
    const bodyBaseY = groundY - actor.jumpOffset * scalePx * 0.4;

    // 1. Heading-aware soft ground contact shadow
    if (this.stage !== "silhouette") {
      const sh = palette.shadow;
      const airShrink = Math.max(0.45, 1 - actor.jumpOffset * 0.55);
      const ch = Math.abs(Math.cos(pose.heading));
      const shadowRx = scalePx * (0.24 + 0.24 * ch) * airShrink;
      const shadowRy = scalePx * (0.09 + 0.08 * (1 - ch)) * airShrink;

      const minC = Math.max(0, Math.floor((worldX - shadowRx - offsetX) / this.cellW));
      const maxC = Math.min(this.cols - 1, Math.ceil((worldX + shadowRx - offsetX) / this.cellW));
      const minR = Math.max(0, Math.floor((groundY - shadowRy - offsetY) / this.cellHeight));
      const maxR = Math.min(this.rows - 1, Math.ceil((groundY + shadowRy - offsetY) / this.cellHeight));

      for (let row = minR; row <= maxR; row++) {
        const py = offsetY + (row + 0.5) * this.cellHeight;
        const ny = (py - groundY) / Math.max(1, shadowRy);
        for (let col = minC; col <= maxC; col++) {
          const px = offsetX + (col + 0.5) * this.cellW;
          const nx = (px - worldX) / Math.max(1, shadowRx);
          const d2 = nx * nx + ny * ny;
          if (d2 < 1) {
            const dens = (1 - d2) * (palette.isDark ? 0.24 : 0.26) * airShrink;
            const sym = dens > 0.15 ? ":" : dens > 0.07 ? "." : " ";
            if (sym !== " ") {
              this.setCell(col, row, sym, sh.r, sh.g, sh.b, 80);
            }
          }
        }
      }
    }

    // 2. Tight 2D ASCII cell bounding box
    const padX = scalePx * 0.96;
    const padTop = scalePx * 1.18;
    const padBot = scalePx * 0.28;
    const minCol = Math.max(0, Math.floor((worldX - padX - offsetX) / this.cellW));
    const maxCol = Math.min(this.cols - 1, Math.ceil((worldX + padX - offsetX) / this.cellW));
    const minRow = Math.max(0, Math.floor((bodyBaseY - padTop - offsetY) / this.cellHeight));
    const maxRow = Math.min(this.rows - 1, Math.ceil((bodyBaseY + padBot - offsetY) / this.cellHeight));

    const isKuro = actor.coat === "kuro";
    const isShadedMono = this.stage === "shaded";
    const isSilhouette = this.stage === "silhouette";
    const cellLocalW = this.cellW * invScale;
    const cellLocalH = this.cellHeight * invScale;
    const missCutoff = cellLocalH * 0.62;

    const centerHit = createRayHit();
    const subHit = createRayHit();
    const savedHit = createRayHit();

    for (let row = minRow; row <= maxRow; row++) {
      const cellTopPx = offsetY + row * this.cellHeight;
      const wyCenter = (bodyBaseY - (cellTopPx + this.cellHeight * 0.5)) * invScale;

      for (let col = minCol; col <= maxCol; col++) {
        const cellLeftPx = offsetX + col * this.cellW;
        const wxCenter = (cellLeftPx + this.cellW * 0.5 - worldX) * invScale;

        const hitCenter = traceShibaRay(
          prep,
          wxCenter,
          wyCenter,
          actor.collar,
          isKuro,
          !isSilhouette,
          centerHit,
        );

        if (!hitCenter && centerHit.minDist > missCutoff) {
          continue;
        }

        const liveLightDir =
          this.resolvedTheme !== "light" ? this.astronomy.lightDir : undefined;

        const checkEdge = isSilhouette || !hitCenter || centerHit.nz < 0.36;
        if (!checkEdge) {
          const shaded = shadeShibaHit(centerHit, coat, palette, isShadedMono, liveLightDir);
          const sym = sampleSculptGlyph(shaded.weight, col, row);
          if (sym !== " ") {
            this.setCell(
              col,
              row,
              sym,
              shaded.r,
              shaded.g,
              shaded.b,
              laneDepthOffset + centerHit.depth,
            );
          }
          continue;
        }

        let hitsCount = 0;
        let v0 = 0;
        let v1 = 0;
        let v2 = 0;
        let v3 = 0;
        let v4 = 0;
        let v5 = 0;
        let hasSample = hitCenter;
        if (hitCenter) {
          savedHit.hit = true;
          savedHit.lx = centerHit.lx;
          savedHit.ly = centerHit.ly;
          savedHit.lz = centerHit.lz;
          savedHit.nx = centerHit.nx;
          savedHit.ny = centerHit.ny;
          savedHit.nz = centerHit.nz;
          savedHit.mat = centerHit.mat;
          savedHit.depth = centerHit.depth;
        }

        for (let k = 0; k < 6; k++) {
          const sx = wxCenter + (SAMPLE_CIRCLES[k][0] - 0.5) * cellLocalW;
          const sy = wyCenter - (SAMPLE_CIRCLES[k][1] - 0.5) * cellLocalH;
          if (
            traceShibaRay(
              prep,
              sx,
              sy,
              actor.collar,
              isKuro,
              !hasSample && !isSilhouette,
              subHit,
            )
          ) {
            hitsCount++;
            if (!hasSample) {
              hasSample = true;
              savedHit.hit = true;
              savedHit.lx = subHit.lx;
              savedHit.ly = subHit.ly;
              savedHit.lz = subHit.lz;
              savedHit.nx = subHit.nx;
              savedHit.ny = subHit.ny;
              savedHit.nz = subHit.nz;
              savedHit.mat = subHit.mat;
              savedHit.depth = subHit.depth;
            }
            if (k === 0) v0 = 1;
            else if (k === 1) v1 = 1;
            else if (k === 2) v2 = 1;
            else if (k === 3) v3 = 1;
            else if (k === 4) v4 = 1;
            else v5 = 1;
          }
        }

        if (hitsCount === 0 || !hasSample) continue;

        if (isSilhouette) {
          const sym = this.matcher.match(v0, v1, v2, v3, v4, v5, this.contrast);
          if (sym !== " ") {
            const mi = palette.monoInk;
            this.setCell(col, row, sym, mi.r, mi.g, mi.b, laneDepthOffset + savedHit.depth);
          }
          continue;
        }

        const shaded = shadeShibaHit(savedHit, coat, palette, isShadedMono, liveLightDir);

        let sym: string;
        if (hitsCount === 6) {
          sym = sampleSculptGlyph(shaded.weight, col, row);
        } else {
          const w = Math.max(0.46, shaded.weight);
          sym = this.matcher.match(
            v0 * w,
            v1 * w,
            v2 * w,
            v3 * w,
            v4 * w,
            v5 * w,
            this.contrast,
          );
        }

        if (sym !== " ") {
          this.setCell(
            col,
            row,
            sym,
            shaded.r,
            shaded.g,
            shaded.b,
            laneDepthOffset + savedHit.depth,
          );
        }
      }
    }
  }

  /** Renders all contextual particles strictly inside the ASCII character grid. */
  private renderParticles(offsetX: number, offsetY: number): void {
    if (this.particles.length === 0) return;
    if (this.stage !== "full" && this.stage !== "shaded") return;

    const palette = this.activePalette;
    for (const p of this.particles) {
      const t = p.life / Math.max(0.01, p.maxLife);
      if (t < 0.04 || t > 0.96) continue;

      const baseCol = Math.round((p.x - offsetX) / this.cellW - 0.5);
      const row = Math.round((p.y - offsetY) / this.cellHeight - 0.5);

      let text = p.glyph;
      let colRgb = p.subtle ? palette.monoMuted : palette.monoAccent;

      if (p.kind === "sleep") {
        // Organic ASCII grid progression: z -> Z -> z -> .
        text = t < 0.2 ? "z" : t < 0.68 ? "Z" : t < 0.88 ? "z" : ".";
        colRgb = t < 0.68 ? palette.monoMid : palette.monoMuted;
      } else if (p.kind === "spark") {
        text = t < 0.65 ? "*" : t < 0.85 ? "+" : ".";
      } else if (p.kind === "dust") {
        text = t < 0.5 ? "," : ".";
      }

      const startCol = baseCol - Math.floor(text.length / 2);
      for (let i = 0; i < text.length; i++) {
        this.setCell(
          startCol + i,
          row,
          text[i],
          colRgb.r,
          colRgb.g,
          colRgb.b,
          2,
        );
      }
    }
  }

  private renderFrame(dt: number): void {
    this.syncAstronomyAndTheme(false);
    if (dt > 0) this.updateWorld(dt);

    const palette = this.activePalette;
    this.cellChar.fill(" ");
    this.cellDepth.fill(999);

    const gridW = this.cols * this.cellW;
    const gridH = this.rows * this.cellHeight;
    const offsetX = (this.cssW - gridW) * 0.5;
    const offsetY = (this.cssH - gridH) * 0.5;

    // 1. Independent pure-ASCII background sky, Tokyo Sun/Moon, & Weather
    if (this.bgStyle !== "none") {
      renderTimeOfDaySky(
        this.setCell,
        this.cols,
        this.rows,
        this.elapsed,
        this.resolvedTheme,
        palette,
        this.bgStyle,
        this.sky,
        this.astronomy,
        this.weatherSnapshot,
      );
    }

    // 2. Render Shiba(s) sorted back-to-front using independent Shiba style
    const sorted = [...this.actors].sort((a, b) => a.z - b.z);
    for (let i = 0; i < sorted.length; i++) {
      const actor = sorted[i];
      const laneDepthOffset = (sorted.length - i) * 5;
      if (this.stage === "skeleton") {
        this.renderSkeletonShiba(actor, offsetX, offsetY);
      } else {
        this.renderShiba3D(actor, laneDepthOffset, offsetX, offsetY);
      }
    }

    // 3. Ball & grid-snapped ASCII particles
    this.renderBall(offsetX, offsetY);
    this.renderParticles(offsetX, offsetY);

    // 4. Flush pure flat background + 100% ASCII cells onto DPR display canvas (zero CSS gradients!)
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    ctx.font = `500 ${Math.round(this.cellHeight * 0.94)}px ${this.fontFamily}`;
    ctx.textBaseline = "middle";

    let lastRgbKey = -1;
    const setColor = (r: number, g: number, b: number) => {
      const key = (r << 16) | (g << 8) | b;
      if (key === lastRgbKey) return;
      lastRgbKey = key;
      let style = this.rgbCache.get(key);
      if (style === undefined) {
        style = `rgb(${r},${g},${b})`;
        if (this.rgbCache.size < 2048) this.rgbCache.set(key, style);
      }
      ctx.fillStyle = style;
    };

    if (this.canBatchRuns) {
      ctx.textAlign = "left";
      for (let row = 0; row < this.rows; row++) {
        const rowBase = row * this.cols;
        const drawY = offsetY + (row + 0.52) * this.cellHeight;
        let col = 0;
        while (col < this.cols) {
          const idx = rowBase + col;
          const sym = this.cellChar[idx];
          if (sym === " ") {
            col++;
            continue;
          }
          const r = this.cellR[idx];
          const g = this.cellG[idx];
          const b = this.cellB[idx];
          const startCol = col;
          let run = sym;
          let pendingSpaces = "";
          col++;
          while (col < this.cols) {
            const ni = rowBase + col;
            const ns = this.cellChar[ni];
            if (ns === " ") {
              if (pendingSpaces.length >= 16) break;
              pendingSpaces += " ";
              col++;
              continue;
            }
            if (this.cellR[ni] !== r || this.cellG[ni] !== g || this.cellB[ni] !== b) break;
            if (pendingSpaces.length > 0) {
              run += pendingSpaces;
              pendingSpaces = "";
            }
            run += ns;
            col++;
          }
          setColor(r, g, b);
          ctx.fillText(run, offsetX + startCol * this.cellW, drawY);
        }
      }
    } else {
      ctx.textAlign = "center";
      for (let row = 0; row < this.rows; row++) {
        const rowBase = row * this.cols;
        const drawY = offsetY + (row + 0.52) * this.cellHeight;
        for (let col = 0; col < this.cols; col++) {
          const idx = rowBase + col;
          const sym = this.cellChar[idx];
          if (sym === " ") continue;
          setColor(this.cellR[idx], this.cellG[idx], this.cellB[idx]);
          ctx.fillText(sym, offsetX + (col + 0.5) * this.cellW, drawY);
        }
      }
    }

    ctx.restore();
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.pointerEnabled) return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.active = true;
    this.pointer.x = e.clientX - rect.left;
    this.pointer.y = e.clientY - rect.top;
  };

  private readonly onPointerLeave = (): void => {
    this.pointer.active = false;
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.pointerEnabled) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const frontFirst = [...this.actors].sort((a, b) => b.z - a.z);
    for (const a of frontFirst) {
      const ax = a.getScreenX(this.cssW);
      const s = a.getScalePx(this.cssW, this.cssH);
      const ay = a.getGroundY(this.cssH) - s * 0.44;
      if (Math.hypot(x - ax, y - ay) < s * 0.5) {
        a.pet(this.particles, ax, a.getGroundY(this.cssH), s);
        return;
      }
    }

    this.tossBall(x / Math.max(1, this.cssW), y / Math.max(1, this.cssH));
  };

  private readonly onThemeChange = (): void => {
    if (this.themeOption === "auto") {
      this.syncAstronomyAndTheme(true);
      if (this.still || this.paused) this.renderFrame(0);
    }
  };

  private readonly onVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    this.hiddenByTab = document.hidden;
    this.syncRunState();
  };

  private bindEvents(): void {
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    if (typeof window !== "undefined") {
      window.addEventListener("themechange", this.onThemeChange);
    }
    if (typeof document !== "undefined" && this.pauseWhenHidden) {
      document.addEventListener("visibilitychange", this.onVisibilityChange);
    }

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        this.syncSize();
        if (this.still || this.isEffectivelyPaused()) this.renderFrame(0);
      });
      this.resizeObserver.observe(this.canvas);
    }

    if (typeof IntersectionObserver !== "undefined" && this.pauseWhenHidden) {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          this.hiddenByObserver = !entry.isIntersecting;
          this.syncRunState();
        },
        { threshold: 0.01 },
      );
      this.intersectionObserver.observe(this.canvas);
    }

    if (typeof window !== "undefined" && window.matchMedia) {
      this.mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      this.mediaQuery.addEventListener("change", this.onThemeChange);
    }
  }

  private unbindEvents(): void {
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    if (typeof window !== "undefined") {
      window.removeEventListener("themechange", this.onThemeChange);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    this.mediaQuery?.removeEventListener("change", this.onThemeChange);
  }
}

export function mountShiba(
  canvas: HTMLCanvasElement,
  options: ShibaEngineOptions & { cast?: ShibaCastItem[] } = {},
): ShibaController {
  const { cast, ...engineOptions } = options;
  return new ShibaEngine(canvas, cast, engineOptions);
}

export function parseQueryConfig(search: string): {
  cast?: ShibaCastItem[];
  options: ShibaEngineOptions;
} {
  const params = new URLSearchParams(search);
  const options: ShibaEngineOptions = {};

  const theme = params.get("theme");
  if (
    theme === "morning" ||
    theme === "day" ||
    theme === "sunset" ||
    theme === "night" ||
    theme === "light" ||
    theme === "dark" ||
    theme === "auto"
  ) {
    options.theme = theme;
  }

  const stage = params.get("shiba") ?? params.get("stage");
  if (
    stage === "skeleton" ||
    stage === "silhouette" ||
    stage === "shaded" ||
    stage === "full"
  ) {
    options.shibaStyle = stage;
    options.stage = stage;
  }

  const bg = params.get("bg");
  if (bg === "scenic" || bg === "minimal" || bg === "line" || bg === "none") {
    options.bgStyle = bg;
  }

  const timeParam = params.get("time");
  if (timeParam) {
    options.time = timeParam;
  }

  const weatherParam = params.get("weather");
  if (
    weatherParam === "auto" ||
    weatherParam === "clear" ||
    weatherParam === "cloudy" ||
    weatherParam === "rain" ||
    weatherParam === "snow"
  ) {
    options.weather = weatherParam;
  }

  if (params.get("still") === "1" || params.get("still") === "true") {
    options.still = true;
  }

  if (params.get("contain") === "1") {
    options.contain = true;
  }

  let cast: ShibaCastItem[] | undefined;
  const all = params.get("all");
  const shibasParam = params.get("shibas");

  const coats: ShibaCoat[] = [];
  if (all === "1" || all === "true") {
    coats.push(...ALL_COATS);
  } else if (shibasParam) {
    for (const raw of shibasParam.split(",")) {
      const c = raw.trim().toLowerCase() as ShibaCoat;
      if (ALL_COATS.includes(c)) coats.push(c);
    }
  }

  if (coats.length > 0) {
    const behaviors: ShibaBehavior[] = ["trot", "sit", "trot", "nap"];
    cast = coats.map((coat, i) => ({
      coat,
      size: coats.length === 1 ? 1.04 : 0.94 + (i % 2) * 0.08,
      x: (i + 0.5) / coats.length,
      lane: coats.length === 1 ? 0.56 : 0.26 + (i / (coats.length - 1)) * 0.5,
      facing: i % 2 === 0 ? 1 : -1,
      behavior: behaviors[i % behaviors.length],
    }));
  }

  return { cast, options };
}
