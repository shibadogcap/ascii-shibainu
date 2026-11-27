import { useEffect, useRef } from "react";
import { mountShiba } from "./engine";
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
export function AsciiShiba({
  cast,
  theme = "auto",
  time,
  location,
  weather = "auto",
  shibaStyle,
  stage = "full",
  bgStyle,
  pointer = true,
  still = false,
  contain = true,
  environment = true,
  cellHeight = "auto",
  width,
  height,
  dpr,
  pauseWhenHidden = true,
  respectReducedMotion = true,
  contrast = 1.9,
  fontFamily,
  seed,
  className,
  style,
}: AsciiShibaProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctrl = mountShiba(canvas, {
      cast,
      theme,
      time,
      location,
      weather,
      shibaStyle,
      stage,
      bgStyle,
      pointer,
      still,
      contain,
      environment,
      cellHeight,
      width,
      height,
      dpr,
      pauseWhenHidden,
      respectReducedMotion,
      contrast,
      fontFamily,
      seed,
    });
    return () => ctrl.destroy();
  }, [
    cast,
    theme,
    time,
    location,
    weather,
    shibaStyle,
    stage,
    bgStyle,
    pointer,
    still,
    contain,
    environment,
    cellHeight,
    width,
    height,
    dpr,
    pauseWhenHidden,
    respectReducedMotion,
    contrast,
    fontFamily,
    seed,
  ]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ display: "block", width: "100%", height: "100%", ...style }}
      aria-label="Animated ASCII Shiba Inu"
    />
  );
}
