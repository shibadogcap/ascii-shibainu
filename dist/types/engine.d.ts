import { type SkyAstronomy } from "./astronomy";
import type { BackgroundStyle, ShibaBehavior, ShibaCastItem, ShibaCoat, ShibaController, ShibaEngineOptions, ShibaStage, ShibaStyle, ShibaTheme } from "./types";
import { type WeatherOption, type WeatherSnapshot } from "./weather";
export declare class ShibaEngine implements ShibaController {
    private readonly canvas;
    private readonly ctx;
    private matcher;
    private rng;
    private location;
    private fixedTime;
    private astronomy;
    private lastAstroRefreshMs;
    private weatherOption;
    private liveForecast;
    private weatherSnapshot;
    private themeOption;
    private resolvedTheme;
    private fadeFromPalette;
    private fadeToPalette;
    private activePalette;
    private fadeProgress;
    private stage;
    private bgStyle;
    private pointerEnabled;
    private still;
    private maxFps;
    private contain;
    private environmentEnabled;
    private cellHeightOption;
    private cellHeight;
    private explicitWidth?;
    private explicitHeight?;
    private explicitDpr?;
    private pauseWhenHidden;
    private hiddenByObserver;
    private hiddenByTab;
    private contrast;
    private fontFamily;
    private cssW;
    private cssH;
    private dpr;
    private cols;
    private rows;
    private cellW;
    private cellChar;
    private cellR;
    private cellG;
    private cellB;
    private cellDepth;
    private actors;
    private visitor;
    private visitorScenario;
    private lastVisitorScenario;
    private visitorPhase;
    private visitorTimer;
    private visitorCooldown;
    private visitorNextId;
    private sky;
    private particles;
    private ball;
    private pointer;
    private readonly rgbCache;
    private canBatchRuns;
    private rafId;
    private lastFrameTs;
    private elapsed;
    private paused;
    private destroyed;
    private resizeObserver;
    private intersectionObserver;
    private mediaQuery;
    constructor(canvas: HTMLCanvasElement, cast?: ShibaCastItem[], options?: ShibaEngineOptions);
    private getDayPhase;
    private transitionToTheme;
    private syncAstronomyAndTheme;
    private syncWeatherSnapshot;
    setCast(cast: ShibaCastItem[]): void;
    /** Smoothly swaps the hero Shiba's coat without resetting position or posture. */
    setCoat(coat: ShibaCoat): void;
    setTheme(theme: ShibaTheme): void;
    /**
     * Sets a specific date/time (Date, "YYYY-MM-DD", "HH:MM", ISO string, or local minutes 0..1440)
     * or `null` for live clock. Automatically resolves Tokyo sun/moon positions, lunar age/phase,
     * sky theme (with 2.4s smooth fade), lighting, and hourly weather.
     */
    setTime(time: Date | string | number | null): void;
    getAstronomy(): SkyAstronomy;
    setWeather(weather: WeatherOption): void;
    getWeather(): WeatherSnapshot;
    refreshWeather(): Promise<WeatherSnapshot>;
    /** Sets only the Shiba Inu's rendering style without altering the background style. */
    setShibaStyle(style: ShibaStyle): void;
    /** Sets only the background style without altering the Shiba Inu's rendering style. */
    setBgStyle(style: BackgroundStyle): void;
    setStage(stage: ShibaStage): void;
    setCellHeight(cellHeight: number | "auto"): void;
    /** Override explicit logical resolution (or pass undefined to resume auto-tracking CSS size). */
    setSize(width?: number, height?: number): void;
    setEnvironment(enabled: boolean): void;
    setBehaviorAll(behavior: ShibaBehavior): void;
    /**
     * Launches the ball in a realistic 3D parabolic arc from the viewer's foreground
     * toward `(normX, normY)` on the 2D yard, triggering the structured 5-phase fetch!
     */
    tossBall(normX?: number, normY?: number): void;
    petNearest(normX?: number, normY?: number): void;
    /**
     * Summons a friendly guest Shiba Inu from off-screen for one of 4 varied playdate scenarios
     * (`tag` chase, `stroll` side-by-side walk, `dance` circling play-bows, or `hangout` cozy rest),
     * then trots happily back off-screen. Automatically triggers ~every 5 minutes on wider canvases (`>= 520px`).
     */
    triggerVisitor(): void;
    toAsciiText(): string;
    pause(): void;
    resume(): void;
    destroy(): void;
    private isEffectivelyPaused;
    private syncRunState;
    private syncSize;
    private startLoop;
    private updateVisitorPlaydate;
    /**
     * Softly prevents any two non-leaving Shibas from sinking into each other during greetings,
     * cozy hangouts, or tight chases, keeping clean nose-to-nose breathing room.
     */
    private resolveActorOverlap;
    private updateWorld;
    private readonly setCell;
    private renderBall;
    private renderSkeletonShiba;
    private renderShiba3D;
    /** Renders all contextual particles strictly inside the ASCII character grid. */
    private renderParticles;
    private renderFrame;
    private readonly onPointerMove;
    private readonly onPointerLeave;
    private readonly onPointerDown;
    private readonly onThemeChange;
    private readonly onVisibilityChange;
    private bindEvents;
    private unbindEvents;
}
export declare function mountShiba(canvas: HTMLCanvasElement, options?: ShibaEngineOptions & {
    cast?: ShibaCastItem[];
}): ShibaController;
export declare function parseQueryConfig(search: string): {
    cast?: ShibaCastItem[];
    options: ShibaEngineOptions;
};
