import React, { useEffect, useRef } from 'react';

export type GyroMode = 'inverted' | 'forward' | 'pincer' | 'brass';

interface ChronoGyro3DProps {
  mode: GyroMode;
  disturbance?: number; // 0..1
  size?: number;
  interactive?: boolean;
  className?: string;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Particle3D {
  theta: number;
  phi: number;
  radius: number;
  speed: number;
  size: number;
  isRed: boolean;
}

const OCTA_VERTS: Vec3[] = [
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 }
];

const OCTA_EDGES: [number, number][] = [
  [0, 2], [0, 3], [0, 4], [0, 5],
  [1, 2], [1, 3], [1, 4], [1, 5],
  [2, 4], [4, 3], [3, 5], [5, 2]
];

function rotX(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
}

function rotY(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
}

function rotZ(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z };
}

export const ChronoGyro3D: React.FC<ChronoGyro3DProps> = ({
  mode,
  disturbance = 0,
  size = 56,
  interactive = false,
  className
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tiltRef = useRef<{ tx: number; ty: number; cx: number; cy: number }>({
    tx: 0,
    ty: 0,
    cx: 0,
    cy: 0
  });
  const modeRef = useRef(mode);
  const distRef = useRef(disturbance);
  modeRef.current = mode;
  distRef.current = disturbance;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;

    // Deterministic orbital particles
    const particleCount = size >= 110 ? 28 : 14;
    const particles: Particle3D[] = Array.from({ length: particleCount }, (_, i) => ({
      theta: (i / particleCount) * Math.PI * 2,
      phi: ((i * 1.6180339) % 1) * Math.PI - Math.PI / 2,
      radius: 0.72 + ((i * 0.37) % 0.42),
      speed: (0.45 + ((i * 0.29) % 0.65)) * (i % 2 === 0 ? 1 : -1),
      size: size >= 110 ? 1.5 + (i % 3) * 0.55 : 1.15,
      isRed: i % 2 === 1
    }));

    let rafId = 0;
    let angle = 0;
    let lastTs = performance.now();

    const project = (v: Vec3, scale: number, cx: number, cy: number) => {
      const fov = 3.2;
      const z = v.z + fov;
      const factor = fov / Math.max(0.6, z);
      return {
        x: cx + v.x * scale * factor,
        y: cy + v.y * scale * factor,
        depth: factor,
        z: v.z
      };
    };

    const drawRing = (
      radius: number,
      rx: number,
      ry: number,
      rz: number,
      color: string,
      lineWidth: number,
      ticks: number,
      scale: number,
      cx: number,
      cy: number
    ) => {
      const segs = size >= 110 ? 64 : 40;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const t = (i / segs) * Math.PI * 2;
        let p: Vec3 = { x: Math.cos(t) * radius, y: Math.sin(t) * radius, z: 0 };
        p = rotX(p, rx);
        p = rotY(p, ry);
        p = rotZ(p, rz);
        const s = project(p, scale, cx, cy);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      }
      ctx.stroke();

      if (ticks > 0 && size >= 64) {
        ctx.lineWidth = Math.max(0.8, lineWidth * 0.75);
        for (let i = 0; i < ticks; i++) {
          const t = (i / ticks) * Math.PI * 2;
          const inner = radius * (i % 3 === 0 ? 0.87 : 0.93);
          let p1: Vec3 = { x: Math.cos(t) * inner, y: Math.sin(t) * inner, z: 0 };
          let p2: Vec3 = { x: Math.cos(t) * radius, y: Math.sin(t) * radius, z: 0 };
          p1 = rotZ(rotY(rotX(p1, rx), ry), rz);
          p2 = rotZ(rotY(rotX(p2, rx), ry), rz);
          const s1 = project(p1, scale, cx, cy);
          const s2 = project(p2, scale, cx, cy);
          ctx.beginPath();
          ctx.moveTo(s1.x, s1.y);
          ctx.lineTo(s2.x, s2.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const curMode = modeRef.current;
      const dist = Math.max(0, Math.min(1, distRef.current));
      const dir = curMode === 'forward' ? 1 : -1;
      const speedMul = (curMode === 'forward' ? 1.5 : 0.9) + dist * 2.4;
      angle += dt * dir * speedMul;

      // Smooth mouse tilt
      const tilt = tiltRef.current;
      tilt.cx += (tilt.tx - tilt.cx) * 0.1;
      tilt.cy += (tilt.ty - tilt.cy) * 0.1;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const scale = size * 0.36;

      // Color scheme per TENET room
      const outerColor =
        curMode === 'forward'
          ? 'rgba(244, 63, 94, 0.88)'
          : curMode === 'brass'
          ? 'rgba(212, 162, 89, 0.88)'
          : 'rgba(56, 189, 248, 0.88)';
      const innerColor =
        curMode === 'forward'
          ? 'rgba(56, 189, 248, 0.65)'
          : curMode === 'brass'
          ? 'rgba(56, 189, 248, 0.72)'
          : 'rgba(244, 63, 94, 0.82)';
      const crystalColor =
        curMode === 'forward'
          ? 'rgba(251, 113, 133, 0.92)'
          : curMode === 'brass'
          ? 'rgba(233, 191, 120, 0.92)'
          : 'rgba(125, 211, 252, 0.92)';

      // Ambient core halo
      const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.46);
      if (curMode === 'forward') {
        halo.addColorStop(0, 'rgba(244, 63, 94, 0.28)');
        halo.addColorStop(0.55, 'rgba(244, 63, 94, 0.06)');
      } else if (curMode === 'brass') {
        halo.addColorStop(0, 'rgba(212, 162, 89, 0.26)');
        halo.addColorStop(0.55, 'rgba(212, 162, 89, 0.05)');
      } else {
        halo.addColorStop(0, `rgba(56, 189, 248, ${0.22 + dist * 0.12})`);
        halo.addColorStop(0.55, `rgba(244, 63, 94, ${0.04 + dist * 0.1})`);
      }
      halo.addColorStop(1, 'transparent');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, size, size);

      const jitterX = dist > 0.35 ? Math.sin(now * 0.032) * dist * 0.18 : 0;
      const jitterY = dist > 0.35 ? Math.cos(now * 0.041) * dist * 0.18 : 0;

      // 1. Outer orbital ring (Inverted / Primary axis)
      drawRing(
        1.02,
        0.95 + tilt.cy * 0.45 + jitterX,
        angle * 0.75 + tilt.cx * 0.5,
        angle * 0.25,
        outerColor,
        size >= 110 ? 1.5 : 1.15,
        24,
        scale,
        cx,
        cy
      );

      // 2. Counter-rotating inner gimbal ring (Red/Blue duality)
      drawRing(
        0.78,
        -0.75 + angle * 0.55 + tilt.cy * 0.35 + jitterY,
        -angle * 1.15 + tilt.cx * 0.4,
        0.4,
        innerColor,
        size >= 110 ? 1.35 : 1.0,
        12,
        scale,
        cx,
        cy
      );

      // 3. Third thin brass equator ring on larger sizes
      if (size >= 70) {
        drawRing(
          1.14,
          1.28 + Math.sin(angle * 0.5) * 0.2 + tilt.cy * 0.3,
          -angle * 0.35 + tilt.cx * 0.3,
          0,
          'rgba(212, 162, 89, 0.42)',
          0.9,
          0,
          scale,
          cx,
          cy
        );
      }

      // 4. Center 3D Octahedron Temporal Crystal
      const crystalScale = 0.46;
      const projectedVerts = OCTA_VERTS.map((v) => {
        let p: Vec3 = {
          x: v.x * crystalScale,
          y: v.y * crystalScale,
          z: v.z * crystalScale
        };
        p = rotY(p, angle * 1.45 + tilt.cx * 0.6);
        p = rotX(p, 0.45 + Math.sin(angle * 0.8) * 0.35 + tilt.cy * 0.6);
        return project(p, scale, cx, cy);
      });

      ctx.save();
      ctx.strokeStyle = crystalColor;
      ctx.lineWidth = size >= 110 ? 1.3 : 1.0;
      ctx.shadowColor = curMode === 'forward' ? 'rgba(244, 63, 94, 0.6)' : 'rgba(56, 189, 248, 0.55)';
      ctx.shadowBlur = size >= 110 ? 8 : 4;
      ctx.beginPath();
      for (const [a, b] of OCTA_EDGES) {
        ctx.moveTo(projectedVerts[a].x, projectedVerts[a].y);
        ctx.lineTo(projectedVerts[b].x, projectedVerts[b].y);
      }
      ctx.stroke();
      ctx.restore();

      // 5. Anchor Brass Singularity Core
      ctx.save();
      ctx.fillStyle = '#e9bf78';
      ctx.shadowColor = 'rgba(212, 162, 89, 0.9)';
      ctx.shadowBlur = size >= 110 ? 12 : 6;
      ctx.beginPath();
      ctx.arc(cx, cy, size >= 110 ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 6. Orbiting 3D Particles
      for (const pt of particles) {
        const th = pt.theta + angle * pt.speed;
        const ph = pt.phi + Math.sin(angle * 0.6 + pt.theta) * 0.25;
        let p: Vec3 = {
          x: Math.cos(th) * Math.cos(ph) * pt.radius,
          y: Math.sin(ph) * pt.radius,
          z: Math.sin(th) * Math.cos(ph) * pt.radius
        };
        p = rotY(p, tilt.cx * 0.5);
        p = rotX(p, tilt.cy * 0.5);
        const s = project(p, scale, cx, cy);
        const alpha = Math.max(0.18, Math.min(0.95, (s.depth - 0.55) * 1.4));
        const useRed = curMode === 'forward' ? true : curMode === 'pincer' ? pt.isRed : dist > 0.3 && pt.isRed;
        ctx.fillStyle = useRed
          ? `rgba(251, 113, 133, ${alpha})`
          : curMode === 'brass'
          ? `rgba(233, 191, 120, ${alpha})`
          : `rgba(125, 211, 252, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(0.7, pt.size * s.depth), 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [size]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    tiltRef.current.tx = nx;
    tiltRef.current.ty = ny;
  };

  const handleMouseLeave = () => {
    tiltRef.current.tx = 0;
    tiltRef.current.ty = 0;
  };

  return (
    <canvas
      ref={canvasRef}
      className={className}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        display: 'block',
        flexShrink: 0,
        cursor: interactive ? 'crosshair' : 'default'
      }}
    />
  );
};
