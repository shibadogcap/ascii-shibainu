import type { ShibaCastItem, ShibaEngineOptions } from "./types";
export interface AsciiShibaProps extends ShibaEngineOptions {
    cast?: ShibaCastItem[];
    className?: string;
    style?: React.CSSProperties;
}
/**
 * Drop-in React component for rendering animated ASCII Shiba Inu on a canvas,
 * mirroring unvalley/ascii-sky's `<AsciiSky />`.
 */
export declare function AsciiShiba({ cast, theme, time, location, weather, shibaStyle, stage, bgStyle, pointer, still, contain, environment, cellHeight, width, height, dpr, pauseWhenHidden, respectReducedMotion, contrast, fontFamily, seed, className, style, }: AsciiShibaProps): import("react").JSX.Element;
