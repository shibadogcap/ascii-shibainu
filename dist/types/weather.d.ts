import { type GeoLocation } from "./astronomy";
export type WeatherKind = "clear" | "cloudy" | "rain" | "snow";
export type WeatherOption = WeatherKind | "auto";
export interface WeatherSnapshot {
    kind: WeatherKind;
    labelJa: string;
    /** Cloudiness [0..1] controlling ASCII cloud cover & celestial visibility. */
    cloudCover: number;
    /** Air temperature in Celsius when fetched live from Open-Meteo. */
    temperatureC?: number;
    /** Raw WMO weather interpretation code when fetched live. */
    wmoCode?: number;
    source: "live" | "manual" | "fallback";
}
export interface LocationWeatherForecast {
    fetchedAt: number;
    current: WeatherSnapshot;
    /** 24-hour local forecast indexed by local hour [0..23]. */
    hourly: Array<WeatherSnapshot | null>;
}
export declare const WEATHER_LABELS_JA: Record<WeatherKind, string>;
/** Maps a standard WMO weather code + cloud cover (%) into our 4 ASCII weather states. */
export declare function wmoCodeToWeatherKind(code: number, cloudCoverPct?: number): WeatherKind;
export declare function makeManualWeather(kind: WeatherKind, source?: "manual" | "fallback"): WeatherSnapshot;
/**
 * Fetches live & today's 24-hour weather for Tokyo (or custom coordinates) from Open-Meteo.
 * Zero API keys required, CORS-enabled, lightweight JSON (~1.5 kB).
 */
export declare function fetchLocationWeather(location?: GeoLocation, timeoutMs?: number): Promise<LocationWeatherForecast>;
