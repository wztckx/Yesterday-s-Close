import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { GamePhase } from '../../shared/types.js';
import { synth } from '../audio/synth.js';

interface TurnstileDoor3DProps {
  phase: GamePhase | undefined;
}

interface DoorSpec {
  id: number;
  tone: 'blue' | 'red' | 'brass';
  inverted: boolean;
  kicker: string;
  headline: string;
  subline: string;
}

/** Procedural brushed stainless-steel texture matching the TENET Freeport vault drum */
function createBrushedMetalTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base metallic gradient
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#6a727a');
  grad.addColorStop(0.25, '#9ea7b0');
  grad.addColorStop(0.5, '#78818a');
  grad.addColorStop(0.75, '#aeb6be');
  grad.addColorStop(1, '#6a727a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Fine horizontal brushed-steel streaks
  for (let i = 0; i < 1600; i++) {
    const y = Math.random() * h;
    const len = 30 + Math.random() * 190;
    const x = Math.random() * w;
    const bright = Math.random() > 0.5;
    ctx.fillStyle = bright
      ? `rgba(255, 255, 255, ${0.03 + Math.random() * 0.06})`
      : `rgba(15, 20, 26, ${0.04 + Math.random() * 0.07})`;
    ctx.fillRect(x, y, len, 1);
  }

  // Vertical industrial weld seam lines
  ctx.fillStyle = 'rgba(15, 20, 26, 0.45)';
  ctx.fillRect(w * 0.25, 0, 2, h);
  ctx.fillRect(w * 0.75, 0, 2, h);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(w * 0.25 + 2, 0, 1, h);
  ctx.fillRect(w * 0.75 + 2, 0, 1, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

export const TurnstileDoor3D: React.FC<TurnstileDoor3DProps> = ({ phase }) => {
  const prevPhaseRef = useRef<GamePhase | undefined>(phase);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const clearTimerRef = useRef<number | null>(null);
  const [active, setActive] = useState<DoorSpec | null>(null);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;
    if (!phase || prev === phase) return;

    let spec: DoorSpec | null = null;
    if ((phase === 'BRIEFING' || phase === 'TRADING') && (!prev || prev === 'LOBBY')) {
      spec = {
        id: Date.now(),
        tone: 'blue',
        inverted: true,
        kicker: 'OSLO FREEPORT // TURNSTILE ENGAGED',
        headline: '◄ ENTERING BLUE ROOM',
        subline: 'INVERTING TIMELINE · 15:00 → 09:30'
      };
    } else if (phase === 'TRADING' && (prev === 'BRIEFING' || prev === 'SETTLEMENT')) {
      spec = {
        id: Date.now(),
        tone: 'blue',
        inverted: true,
        kicker: 'TURNSTILE ENGAGED // BLUE ROOM',
        headline: '◄ INVERTING ENTROPY',
        subline: 'REVERSE TRADING PROTOCOL ACTIVE'
      };
    } else if (phase === 'SETTLEMENT' && prev === 'TRADING') {
      spec = {
        id: Date.now(),
        tone: 'red',
        inverted: false,
        kicker: 'TURNSTILE FLIP // RED ROOM',
        headline: 'FORWARD CAUSALITY ►',
        subline: '09:30 → 15:00 RECONSTRUCTING TIMELINE'
      };
    } else if (phase === 'GAME_OVER' && prev === 'SETTLEMENT') {
      spec = {
        id: Date.now(),
        tone: 'brass',
        inverted: false,
        kicker: 'TEMPORAL PINCER COMPLETE',
        headline: 'FREEPORT VAULT ARCHIVE',
        subline: 'FINAL TIMELINE DOSSIER UNLOCKED'
      };
    }

    if (!spec) return;
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
    }
    setActive(spec);
    synth.playTurnstileDoor(spec.inverted);

    const specId = spec.id;
    clearTimerRef.current = window.setTimeout(() => {
      setActive((cur) => (cur?.id === specId ? null : cur));
      clearTimerRef.current = null;
    }, 1700);
  }, [phase]);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!active || !mountRef.current) return;
    const container = mountRef.current;

    const width = window.innerWidth;
    const height = window.innerHeight;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 60);
    camera.position.set(0.3, 0, 6.4);

    const accentHex =
      active.tone === 'red' ? 0xf43f5e : active.tone === 'brass' ? 0xd4a259 : 0x38bdf8;
    const secondaryHex =
      active.tone === 'red' ? 0x38bdf8 : active.tone === 'brass' ? 0x38bdf8 : 0xf43f5e;

    // Dramatic Industrial Lighting
    const ambient = new THREE.AmbientLight(0x1e293b, 1.3);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xe2e8f0, 2.8);
    keyLight.position.set(3.5, 4, 6);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(accentHex, 18, 18);
    rimLight.position.set(1.6, 0.2, 1.8);
    scene.add(rimLight);

    const interiorLight = new THREE.PointLight(accentHex, 26, 16);
    interiorLight.position.set(-0.2, 0, -0.4);
    scene.add(interiorLight);

    const sideLight = new THREE.PointLight(secondaryHex, 9, 14);
    sideLight.position.set(-4.5, 1.5, 3.5);
    scene.add(sideLight);

    // Procedural brushed-steel texture
    const brushedTex = createBrushedMetalTexture();

    const brightSteelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: brushedTex,
      bumpMap: brushedTex,
      bumpScale: 0.015,
      metalness: 0.92,
      roughness: 0.26
    });

    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x3b4859,
      map: brushedTex,
      metalness: 0.88,
      roughness: 0.38
    });

    const innerWallMat = new THREE.MeshStandardMaterial({
      color: 0x161f2b,
      metalness: 0.84,
      roughness: 0.48,
      side: THREE.BackSide
    });

    const rollerRubberMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.35,
      roughness: 0.68
    });

    const bulkheadMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f16,
      metalness: 0.78,
      roughness: 0.45
    });

    // 1. Massive Rotating Cylindrical Turnstile Drum (with 105-deg doorway opening)
    const drumGroup = new THREE.Group();
    drumGroup.position.set(-0.35, 0, 0);
    scene.add(drumGroup);

    const arcLen = Math.PI * 1.44; // Leaves a dramatic doorway gap!
    const bandConfigs = [
      { y: 2.35, h: 1.05, r: 2.18, mat: brightSteelMat },
      { y: 1.25, h: 1.05, r: 2.08, mat: darkSteelMat },
      { y: 0.0, h: 1.35, r: 2.2, mat: brightSteelMat },
      { y: -1.25, h: 1.05, r: 2.08, mat: darkSteelMat },
      { y: -2.35, h: 1.05, r: 2.18, mat: brightSteelMat }
    ];

    const geometries: THREE.BufferGeometry[] = [];
    for (const cfg of bandConfigs) {
      const geo = new THREE.CylinderGeometry(cfg.r, cfg.r, cfg.h, 48, 1, true, 0, arcLen);
      geometries.push(geo);
      const mesh = new THREE.Mesh(geo, cfg.mat);
      mesh.position.y = cfg.y;
      drumGroup.add(mesh);

      // Thick inner backing wall so the cylinder looks solidly armored
      const innerGeo = new THREE.CylinderGeometry(cfg.r - 0.16, cfg.r - 0.16, cfg.h, 48, 1, true, 0, arcLen);
      geometries.push(innerGeo);
      const innerMesh = new THREE.Mesh(innerGeo, innerWallMat);
      innerMesh.position.y = cfg.y;
      drumGroup.add(innerMesh);
    }

    // Glowing vertical energy portal core inside the turnstile chamber
    const coreGeo = new THREE.PlaneGeometry(2.6, 6.2);
    geometries.push(coreGeo);
    const coreMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide
    });
    const corePlane = new THREE.Mesh(coreGeo, coreMat);
    corePlane.position.set(0.15, 0, -0.6);
    scene.add(corePlane);

    // 2. Left-Side Industrial Roller Bearing Stack (exact visual nod to TENET still)
    const rollers: THREE.Mesh[] = [];
    const rollerYPositions = [-2.2, -1.1, 0, 1.1, 2.2];
    const rollerGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.52, 28);
    const flangeGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.08, 28);
    geometries.push(rollerGeo, flangeGeo);

    for (const ry of rollerYPositions) {
      const rGroup = new THREE.Group();
      rGroup.position.set(-2.85, ry, 0.55);

      const roller = new THREE.Mesh(rollerGeo, rollerRubberMat);
      const topFlange = new THREE.Mesh(flangeGeo, brightSteelMat);
      topFlange.position.y = 0.28;
      const botFlange = new THREE.Mesh(flangeGeo, brightSteelMat);
      botFlange.position.y = -0.28;

      rGroup.add(roller, topFlange, botFlange);
      scene.add(rGroup);
      rollers.push(roller);
    }

    // 3. Framing Armored Side Bulkheads
    const wallGeo = new THREE.BoxGeometry(5.5, 9, 1.2);
    geometries.push(wallGeo);
    const leftWall = new THREE.Mesh(wallGeo, bulkheadMat);
    leftWall.position.set(-5.7, 0, 0.6);
    const rightWall = new THREE.Mesh(wallGeo, bulkheadMat);
    rightWall.position.set(4.95, 0, 0.6);
    scene.add(leftWall, rightWall);

    // Initial closed rotation (solid metallic wall facing camera)
    const startRot = active.inverted ? -0.45 : -0.95;
    const deltaRot = active.inverted ? -2.35 : 2.35;
    drumGroup.rotation.y = startRot;

    let rafId = 0;
    const startTime = performance.now();
    const totalDuration = 1600;

    const animate = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / totalDuration);

      // Smooth heavy mechanical ease-in-out cubic
      const openPhase = Math.max(0, Math.min(1, (t - 0.12) / 0.72));
      const eased =
        openPhase < 0.5
          ? 4 * openPhase * openPhase * openPhase
          : 1 - Math.pow(-2 * openPhase + 2, 3) / 2;

      drumGroup.rotation.y = startRot + deltaRot * eased;

      // Spin the 5 industrial guide rollers in mechanical sync
      for (const r of rollers) {
        r.rotation.y = -deltaRot * eased * 4.5;
      }

      // Subtle cinematic camera push-in as vault opens
      camera.position.z = 6.4 - eased * 1.45;
      coreMat.opacity = 0.1 + eased * 0.42;
      interiorLight.intensity = 18 + eased * 28;

      renderer.render(scene, camera);

      if (t < 1) {
        rafId = window.requestAnimationFrame(animate);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      geometries.forEach((g) => g.dispose());
      brightSteelMat.dispose();
      darkSteelMat.dispose();
      innerWallMat.dispose();
      rollerRubberMat.dispose();
      bulkheadMat.dispose();
      coreMat.dispose();
      brushedTex.dispose();
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [active]);

  if (!active) return null;

  return (
    <div className={`turnstile-door-overlay turnstile-${active.tone}`} aria-hidden="true">
      <div ref={mountRef} className="turnstile-door-canvas" />
      <div className="turnstile-banner" style={{ zIndex: 2 }}>
        <div className="turnstile-kicker">{active.kicker}</div>
        <div className="turnstile-headline">{active.headline}</div>
        <div className="turnstile-subline">{active.subline}</div>
      </div>
    </div>
  );
};
