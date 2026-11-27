# ascii-shibainu

Procedural 3D Shiba Inu & pure-ASCII sky/weather engine on HTML `<canvas>`. **Zero runtime dependencies.**

- **100% ASCII Grid**: Pure flat background (zero CSS gradients) — sky washes, clouds, hills, rain, settling/melting snow, and floating sleep `Z`s are all drawn strictly inside the ASCII character grid.
- **Tokyo Astronomy & Lunar Age**: Zero-dependency solar & lunar ephemeris (`computeSkyAstronomy`, `getMoonAge`) computes real Tokyo sun/moon altitude, azimuth, lunar age, traditional Japanese phase names (新月 / 三日月 / 上弦 / 満月 / 下弦…), and 2.4-second smooth cross-fades across times of day.
- **Live Tokyo Weather**: Fetches current & 24h hourly Tokyo weather via Open-Meteo (API-key free, offline-safe fallback) with gentle ASCII drizzle, ripples, overcast clouds, and snow that lingers on the ground before slowly melting.
- **Independent Dog & Background Styles**: Mix any dog style (`full` / `shaded` / `silhouette` / `skeleton`) and coat (`aka` / `kuro` / `shiro` / `goma`) with any background style (`scenic` / `minimal` / `line` / `none`).
- **Natural 360° Locomotion & Fetch**: World-space ground-pinned paws with forward-reaching stride, bicycle-arc turning, 5-phase ball fetch, sitting, napping, sniffing, and play-bow stretch (`のび`).
- **Arbitrary Resolution & Astro Static-Site Ready**: `cellHeight: "auto"` scales cleanly from tiny 200px cards to 4K heroes; auto-pauses when off-screen (`IntersectionObserver`) or hidden; respects `prefers-reduced-motion`; ships SSR-safe `<ascii-shiba>` Web Component and drop-in `AsciiShiba.astro`.

## Live

<https://shibadogcap.com> is built on this engine. That page is a separate, private project; this repository is the engine only.

## Run & Build

```bash
pnpm install
pnpm build      # bundle dist/ (ESM + IIFE) and regenerate dist/types
pnpm build:lib  # bundle dist/ only
```

## Astro Static Site Integration (`output: "static"`)

### Option A: Drop-in `.astro` component (Zero framework integration)

Copy `astro/AsciiShiba.astro` (or import `"ascii-shibainu/astro"`), and size it to any resolution via CSS:

```astro
---
import AsciiShiba from "../components/AsciiShiba.astro";
---

<AsciiShiba
  theme="auto"
  weather="auto"
  bgStyle="scenic"
  shibaStyle="full"
  coat="aka"
  class="w-full h-[360px]"
/>
```

### Option B: Standalone `<ascii-shiba>` Web Component in `public/` (Zero bundler config)

Run `pnpm build:lib` and copy `dist/lib/ascii-shibainu.element.iife.js` into your Astro `public/` folder:

```astro
<script is:inline src="/ascii-shibainu.element.iife.js"></script>

<!-- Arbitrary responsive or fixed resolution -->
<ascii-shiba
  theme="auto"
  weather="auto"
  bg-style="scenic"
  shiba-style="full"
  coat="aka"
  cell-height="auto"
  style="width: 100%; height: 420px;"
></ascii-shiba>
```

Supports Astro View Transitions (`<ClientRouter />` automatically cleans up via `disconnectedCallback`), `IntersectionObserver` off-screen pause, and `prefers-reduced-motion`.

## Lunar Age & Tokyo Ephemeris API

```ts
import { computeSkyAstronomy, getMoonAge, mountShiba } from "ascii-shibainu";

// Get lunar age & Japanese phase name from any date
const moon = getMoonAge("2026-09-25");
// -> { dateLabel: "2026-09-25", moonAgeDays: 14.3, moonPhaseNameJa: "満月", ... }

// Mount with explicit resolution, date/time, and independent styles
const shiba = mountShiba(canvas, {
  time: "2026-09-25T21:00:00+09:00",
  weather: "auto",
  bgStyle: "scenic",
  shibaStyle: "full",
  cellHeight: "auto",
  width: 1280,
  height: 480,
});

shiba.setTime("16:15");   // smoothly fades over 2.4s to Tokyo sunset!
shiba.setWeather("snow"); // snow settles on the ground and melts slowly
```

## License

MIT
