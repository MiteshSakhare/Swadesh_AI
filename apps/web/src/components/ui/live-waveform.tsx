"use client";

import { useEffect, useRef } from "react";

interface LiveWaveformProps {
  analyserNode: AnalyserNode | null;
  isActive: boolean;
  height?: number;
  barCount?: number;
  color?: string;
  className?: string;
}

export function LiveWaveform({
  analyserNode,
  isActive,
  height = 64,
  barCount = 48,
  color = "#6366f1",
  className = "",
}: LiveWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const { width, height: h } = canvas;
      ctx.clearRect(0, 0, width, h);

      if (!isActive || !analyserNode) {
        // Flat idle line
        ctx.fillStyle = color + "44";
        const barW = (width / barCount) * 0.6;
        const gap = (width / barCount) * 0.4;
        for (let i = 0; i < barCount; i++) {
          const x = i * (barW + gap);
          ctx.fillStyle = color + "33";
          ctx.beginPath();
          ctx.roundRect(x, h / 2 - 2, barW, 4, 2);
          ctx.fill();
        }
        return;
      }

      const bufLen = analyserNode.frequencyBinCount;
      const data = new Uint8Array(bufLen);
      analyserNode.getByteFrequencyData(data);

      const barW = Math.floor((width / barCount) * 0.6);
      const gap = Math.floor((width / barCount) * 0.4);

      for (let i = 0; i < barCount; i++) {
        const dataIdx = Math.floor((i / barCount) * bufLen);
        const value = data[dataIdx] / 255;
        const barH = Math.max(4, value * h * 0.9);
        const x = i * (barW + gap);
        const y = (h - barH) / 2;

        const alpha = 0.5 + value * 0.5;
        ctx.fillStyle = `${color}${Math.round(alpha * 255)
          .toString(16)
          .padStart(2, "0")}`;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    if (isActive) {
      rafRef.current = requestAnimationFrame(draw);
    } else {
      draw();
    }

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [analyserNode, isActive, barCount, color, height]);

  return (
    <canvas
      ref={canvasRef}
      width={barCount * 12}
      height={height}
      className={`w-full ${className}`}
      style={{ height }}
    />
  );
}
