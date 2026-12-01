import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export type HourglassMode = 'inverted' | 'forward' | 'pincer' | 'brass';

interface ChronoHourglass3DProps {
  mode?: HourglassMode;
  size?: number;
  interactive?: boolean;
}

/**
 * Three.js PBR Brushed-Brass Astronomical Clock Ring + Translucent Glass Hourglass
 * with live glowing sand particles that flow UPWARD in inverted mode (Blue Room)
 * and DOWNWARD in forward mode (Red Room).
 */
export const ChronoHourglass3D: React.FC<ChronoHourglass3DProps> = ({
  mode = 'pincer',
  size = 84,
  interactive = true
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const tiltRef = useRef({ tx: 0, ty: 0, cx: 0, cy: 0 });
  const modeRef = useRef<HourglassMode>(mode);
  modeRef.current = mode;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
    camera.position.set(0, 0.15, 5.2);

    // Lighting
    const ambient = new THREE.AmbientLight(0x334155, 1.5);
    scene.add(ambient);

    const goldKey = new THREE.DirectionalLight(0xfde68a, 2.8);
    goldKey.position.set(3, 4, 5);
    scene.add(goldKey);

    const blueFill = new THREE.PointLight(0x38bdf8, 10, 12);
    blueFill.position.set(-3.2, 1.0, 2.5);
    scene.add(blueFill);

    const redFill = new THREE.PointLight(0xf43f5e, 10, 12);
    redFill.position.set(3.2, -1.0, 2.5);
    scene.add(redFill);

    const root = new THREE.Group();
    scene.add(root);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a259,
      metalness: 0.9,
      roughness: 0.24
    });
    const brightBrassMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      metalness: 0.92,
      roughness: 0.18
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      metalness: 0.08,
      roughness: 0.12,
      transmission: 0.55,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide
    });
    const blueRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.85,
      metalness: 0.5,
      roughness: 0.25
    });
    const redRingMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xbe123c,
      emissiveIntensity: 0.85,
      metalness: 0.5,
      roughness: 0.25
    });
    materials.push(brassMat, brightBrassMat, glassMat, blueRingMat, redRingMat);

    // 1. Outer Astronomical Brass Clock Ring + 12 Hour Ticks
    const clockGroup = new THREE.Group();
    root.add(clockGroup);

    const mainTorusGeo = new THREE.TorusGeometry(1.42, 0.055, 16, 64);
    geometries.push(mainTorusGeo);
    clockGroup.add(new THREE.Mesh(mainTorusGeo, brassMat));

    const tickGeo = new THREE.BoxGeometry(0.035, 0.14, 0.04);
    geometries.push(tickGeo);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, i % 3 === 0 ? brightBrassMat : brassMat);
      tick.position.set(Math.sin(a) * 1.29, Math.cos(a) * 1.29, 0);
      tick.rotation.z = -a;
      clockGroup.add(tick);
    }

    // 2. Counter-Rotating Blue & Crimson Orbital Gimbal Rings
    const orbitBlueGeo = new THREE.TorusGeometry(1.18, 0.022, 12, 48);
    const orbitRedGeo = new THREE.TorusGeometry(1.06, 0.02, 12, 48);
    geometries.push(orbitBlueGeo, orbitRedGeo);

    const orbitBlue = new THREE.Mesh(orbitBlueGeo, blueRingMat);
    orbitBlue.rotation.x = 0.72;
    orbitBlue.rotation.y = 0.35;
    root.add(orbitBlue);

    const orbitRed = new THREE.Mesh(orbitRedGeo, redRingMat);
    orbitRed.rotation.x = -0.68;
    orbitRed.rotation.y = -0.4;
    root.add(orbitRed);

    // 3. Center Glass Hourglass Assembly
    const hgGroup = new THREE.Group();
    root.add(hgGroup);

    const capGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.075, 28);
    const topConeGeo = new THREE.ConeGeometry(0.46, 0.78, 28, 1, true);
    const botConeGeo = new THREE.ConeGeometry(0.46, 0.78, 28, 1, true);
    const strutGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.62, 10);
    geometries.push(capGeo, topConeGeo, botConeGeo, strutGeo);

    const topCap = new THREE.Mesh(capGeo, brightBrassMat);
    topCap.position.y = 0.82;
    const botCap = new THREE.Mesh(capGeo, brightBrassMat);
    botCap.position.y = -0.82;

    const topBulb = new THREE.Mesh(topConeGeo, glassMat);
    topBulb.rotation.x = Math.PI;
    topBulb.position.y = 0.4;

    const botBulb = new THREE.Mesh(botConeGeo, glassMat);
    botBulb.position.y = -0.4;

    hgGroup.add(topCap, botCap, topBulb, botBulb);

    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2;
      const strut = new THREE.Mesh(strutGeo, brassMat);
      strut.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48);
      hgGroup.add(strut);
    }

    // 4. Glowing Flowing Sand Particles (invertible gravity!)
    const sandCount = 84;
    const positions = new Float32Array(sandCount * 3);
    const colors = new Float32Array(sandCount * 3);
    const phases = new Float32Array(sandCount);
    const speeds = new Float32Array(sandCount);
    const angles = new Float32Array(sandCount);

    const cBlue = new THREE.Color(0x7dd3fc);
    const cRed = new THREE.Color(0xfb7185);
    const cGold = new THREE.Color(0xfde68a);

    for (let i = 0; i < sandCount; i++) {
      phases[i] = Math.random();
      speeds[i] = 0.28 + Math.random() * 0.35;
      angles[i] = Math.random() * Math.PI * 2;
      const col = i % 3 === 0 ? cGold : i % 2 === 0 ? cBlue : cRed;
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const sandGeo = new THREE.BufferGeometry();
    sandGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    sandGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometries.push(sandGeo);

    const sandMat = new THREE.PointsMaterial({
      size: size >= 100 ? 0.085 : 0.11,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    materials.push(sandMat);

    const sandPoints = new THREE.Points(sandGeo, sandMat);
    hgGroup.add(sandPoints);

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      elapsed += dt;

      const curMode = modeRef.current;
      const tilt = tiltRef.current;
      tilt.cx += (tilt.tx - tilt.cx) * 0.08;
      tilt.cy += (tilt.ty - tilt.cy) * 0.08;

      root.rotation.y = tilt.cx * 0.55 + Math.sin(elapsed * 0.6) * 0.14;
      root.rotation.x = tilt.cy * 0.4;

      const dir = curMode === 'forward' ? 1 : -1;
      clockGroup.rotation.z += dt * 0.25 * dir;
      orbitBlue.rotation.y -= dt * 0.85;
      orbitBlue.rotation.z += dt * 0.35;
      orbitRed.rotation.y += dt * 0.95;
      orbitRed.rotation.x -= dt * 0.3;
      hgGroup.rotation.y += dt * 0.45 * dir;

      // Update flowing sand particles inside hourglass silhouette
      const posAttr = sandGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < sandCount; i++) {
        const flowDir =
          curMode === 'inverted'
            ? 1 // flows UPWARD against gravity!
            : curMode === 'forward'
            ? -1 // falls DOWNWARD
            : i % 2 === 0
            ? 1
            : -1; // pincer dual-stream!

        phases[i] = (phases[i] + dt * speeds[i] * flowDir + 1) % 1;
        const y = (phases[i] - 0.5) * 1.46; // -0.73 .. +0.73
        const neckFactor = Math.min(1, Math.abs(y) / 0.73);
        const maxR = 0.035 + neckFactor * 0.34;
        const r = maxR * (0.25 + ((i * 0.618) % 0.72));
        const a = angles[i] + elapsed * 0.9 * flowDir;

        posAttr.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [size]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    tiltRef.current.tx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    tiltRef.current.ty = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
  };

  const handleMouseLeave = () => {
    tiltRef.current.tx = 0;
    tiltRef.current.ty = 0;
  };

  return (
    <div
      ref={mountRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        cursor: interactive ? 'grab' : 'default'
      }}
    />
  );
};
