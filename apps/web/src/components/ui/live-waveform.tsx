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
  height = 80,
  barCount = 60,
  className = "",
}: LiveWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dataArray = new Uint8Array(analyserNode?.frequencyBinCount || 0);

    const draw = () => {
      if (!canvas || !ctx) return;
      
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (isActive && analyserNode) {
        analyserNode.getByteFrequencyData(dataArray);
      }

      const barWidth = (canvas.width / barCount) * 0.7; // 70% width
      const barGap = (canvas.width / barCount) * 0.3; // 30% gap
      
      const centerY = canvas.height / 2;

      for (let i = 0; i < barCount; i++) {
        // Sample dataArray or use random low-noise if inactive but showing
        let value = 0;
        if (isActive && analyserNode) {
          const step = Math.floor(dataArray.length / barCount);
          value = dataArray[i * step] / 255;
        } else {
          // Minimal steady bars if not active
          value = 0.05 + Math.sin(Date.now() * 0.002 + i * 0.1) * 0.02;
        }

        const barHeight = Math.max(4, value * height * 0.8);
        const x = i * (barWidth + barGap);

        // Create Gradient
        const gradient = ctx.createLinearGradient(0, centerY - barHeight / 2, 0, centerY + barHeight / 2);
        gradient.addColorStop(0, "rgba(99, 102, 241, 0.4)"); // indigo-500/40
        gradient.addColorStop(0.5, "rgba(129, 140, 248, 1)"); // indigo-400
        gradient.addColorStop(1, "rgba(99, 102, 241, 0.4)"); 

        ctx.fillStyle = gradient;
        
        // Rounded bar logic
        const radius = barWidth / 2;
        const y = centerY - barHeight / 2;
        
        ctx.beginPath();
        ctx.moveTo(x, y + radius);
        ctx.lineTo(x, y + barHeight - radius);
        ctx.quadraticCurveTo(x, y + barHeight, x + radius, y + barHeight);
        ctx.quadraticCurveTo(x + barWidth, y + barHeight, x + barWidth, y + barHeight - radius);
        ctx.lineTo(x + barWidth, y + radius);
        ctx.quadraticCurveTo(x + barWidth, y, x + radius, y);
        ctx.quadraticCurveTo(x, y, x, y + radius);
        ctx.fill();
      }

      requestRef.current = requestAnimationFrame(draw);
    };

    requestRef.current = requestAnimationFrame(draw);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [analyserNode, isActive, barCount, height]);

  return (
    <canvas
      ref={canvasRef}
      width={barCount * 12}
      height={height}
      className={`w-full h-auto ${className}`}
      style={{ filter: "drop-shadow(0 0 8px rgba(99, 102, 241, 0.3))" }}
    />
  );
}
