import React, { useEffect, useRef } from 'react';

interface TemporalGrid3DBgProps {
  variant?: 'pincer' | 'brass';
}

interface DustMote {
  x: number;
  y: number;
  z: number;
  speed: number;
  isRed: boolean;
}

export const TemporalGrid3DBg: React.FC<TemporalGrid3DBgProps> = ({ variant = 'pincer' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mouseRef = useRef<{ tx: number; ty: number; cx: number; cy: number }>({
    tx: 0,
    ty: 0,
    cx: 0,
    cy: 0
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    window.addEventListener('resize', resize);

    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current.tx = (e.clientX / Math.max(1, width) - 0.5) * 2;
      mouseRef.current.ty = (e.clientY / Math.max(1, height) - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    const motes: DustMote[] = Array.from({ length: 42 }, (_, i) => ({
      x: ((i * 73.1) % 200) - 100,
      y: ((i * 39.7) % 120) - 60,
      z: 0.3 + ((i * 0.23) % 3.2),
      speed: 0.14 + (i % 5) * 0.04,
      isRed: i % 2 === 1
    }));

    let rafId = 0;
    let t = 0;
    let lastTs = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      t += dt;

      const m = mouseRef.current;
      m.cx += (m.tx - m.cx) * 0.05;
      m.cy += (m.ty - m.cy) * 0.05;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const horizonY = height * 0.56 + m.cy * 16;
      const vanishX = width * 0.5 + m.cx * 36;

      // 1. Subtle Horizon Glow
      const hGrad = ctx.createRadialGradient(vanishX, horizonY, 10, vanishX, horizonY, width * 0.55);
      if (variant === 'brass') {
        hGrad.addColorStop(0, 'rgba(212, 162, 89, 0.09)');
        hGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.035)');
      } else {
        hGrad.addColorStop(0, 'rgba(56, 189, 248, 0.075)');
        hGrad.addColorStop(0.45, 'rgba(244, 63, 94, 0.045)');
      }
      hGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. 3D Perspective Floor Grid (receding into vanishing point)
      ctx.save();
      ctx.strokeStyle =
        variant === 'brass' ? 'rgba(212, 162, 89, 0.075)' : 'rgba(148, 163, 184, 0.075)';
      ctx.lineWidth = 1;

      const floorBottom = height + 40;
      const numDepthLines = 12;
      const scrollPhase = (t * 0.22) % 1;
      for (let i = 0; i < numDepthLines; i++) {
        const z = (i + scrollPhase) / numDepthLines; // 0..1
        const persp = z * z;
        const y = horizonY + persp * (floorBottom - horizonY);
        ctx.globalAlpha = Math.min(1, z * 1.15);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Perspective radiating meridians
      const numCols = 14;
      ctx.globalAlpha = 0.7;
      for (let c = -numCols / 2; c <= numCols / 2; c++) {
        const bottomX = vanishX + c * (width / 7.5);
        ctx.beginPath();
        ctx.moveTo(vanishX, horizonY);
        ctx.lineTo(bottomX, floorBottom);
        ctx.stroke();
      }

      // Central Brass Turnstile Meridian
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#d4a259';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(vanishX, horizonY - height * 0.28);
      ctx.lineTo(vanishX, floorBottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 3. Twin 3D Holographic Financial Ribbons (Inverted Blue <- vs Forward Crimson ->)
      const drawRibbon = (
        color: string,
        glow: string,
        direction: number,
        yOffset: number,
        freq: number
      ) => {
        const segs = 64;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = glow;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const x = u * width;
          const distFromCenter = Math.abs(u - 0.5) * 2;
          const env = 0.25 + 0.75 * (1 - distFromCenter * 0.65);
          const wave =
            Math.sin(u * Math.PI * freq + t * 0.9 * direction) * 26 * env +
            Math.cos(u * Math.PI * (freq * 1.9) - t * 0.6 * direction) * 11 * env;
          const y = horizonY + yOffset + wave + m.cy * 10 * direction;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawRibbon('rgba(56, 189, 248, 0.32)', 'rgba(56, 189, 248, 0.45)', -1, -28, 3.2);
      drawRibbon(
        variant === 'brass' ? 'rgba(212, 162, 89, 0.34)' : 'rgba(244, 63, 94, 0.32)',
        variant === 'brass' ? 'rgba(212, 162, 89, 0.45)' : 'rgba(244, 63, 94, 0.45)',
        1,
        -12,
        2.7
      );

      // 4. Drifting 3D Depth Particles
      for (const pt of motes) {
        pt.z -= dt * pt.speed * (pt.isRed ? -1 : 1);
        if (pt.z < 0.25) pt.z = 3.4;
        if (pt.z > 3.5) pt.z = 0.3;

        const factor = 1.2 / pt.z;
        const sx = vanishX + pt.x * factor * 6.5;
        const sy = horizonY - 40 + pt.y * factor * 4.2;
        if (sx < -10 || sx > width + 10 || sy < -10 || sy > height + 10) continue;

        const alpha = Math.max(0.06, Math.min(0.45, (1 / pt.z) * 0.35));
        ctx.fillStyle =
          variant === 'brass'
            ? pt.isRed
              ? `rgba(233, 191, 120, ${alpha})`
              : `rgba(125, 211, 252, ${alpha})`
            : pt.isRed
            ? `rgba(251, 113, 133, ${alpha})`
            : `rgba(125, 211, 252, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.8, 1.5 * factor), 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 0
      }}
    />
  );
};
