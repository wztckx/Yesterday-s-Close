import React, { useEffect, useRef, useState } from 'react';
import { TIME_NODES } from '../../shared/constants.js';
import type { CommittedOrder, StockDayReport, StockStateView } from '../../shared/types.js';

interface TradingChartProps {
  mode: 'trading';
  stock: StockStateView;
  currentNode: number;
  draftQuantity?: number;
  lockPulseKey?: number;
  height?: number;
}

interface ReplayChartProps {
  mode: 'replay';
  report: StockDayReport;
  replayNode: number;
  replayProgress?: number; // optional fractional 0..12 for smooth lerp replay
  yourPlayerId: string;
  height?: number;
}

type ChartCanvasProps = TradingChartProps | ReplayChartProps;

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

const PAD = { top: 30, right: 28, bottom: 38, left: 64 };

export const ChartCanvas: React.FC<ChartCanvasProps> = (props) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoverNode, setHoverNode] = useState<number | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(640);

  // Refs for 60fps animation state without triggering React re-renders
  const propsRef = useRef(props);
  propsRef.current = props;
  const hoverNodeRef = useRef<number | null>(null);
  hoverNodeRef.current = hoverNode;

  const particlesRef = useRef<SparkParticle[]>([]);
  const ringsRef = useRef<ShockwaveRing[]>([]);
  const prevLockKeyRef = useRef<number>(props.mode === 'trading' ? props.lockPulseKey ?? 0 : 0);
  const prevReplayNodeRef = useRef<number>(props.mode === 'replay' ? props.replayNode : 0);
  const geomRef = useRef<{
    xForNode: (n: number) => number;
    yForPrice: (p: number) => number;
  } | null>(null);

  // Responsive ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateWidth = () => {
      const w = Math.max(300, Math.floor(container.clientWidth));
      setContainerWidth((prev) => (prev === w ? prev : w));
    };
    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(container);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Spawn shockwave + sparks when locking a node in trading mode
  useEffect(() => {
    if (props.mode !== 'trading') return;
    const key = props.lockPulseKey ?? 0;
    if (key === prevLockKeyRef.current) return;
    prevLockKeyRef.current = key;

    const geom = geomRef.current;
    if (!geom) return;
    const pt = props.stock.originalCurve[props.currentNode];
    if (!pt) return;
    const cx = geom.xForNode(props.currentNode);
    const cy = geom.yForPrice(pt.price);
    const qty = props.draftQuantity ?? 0;
    const burstColor = qty > 0 ? '#34d399' : qty < 0 ? '#fb7185' : '#38bdf8';

    ringsRef.current.push({
      x: cx,
      y: cy,
      radius: 4,
      maxRadius: 54,
      alpha: 0.95,
      color: burstColor
    });

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 45 + Math.random() * 90;
      particlesRef.current.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        color: burstColor,
        size: 1.5 + Math.random() * 1.8
      });
    }
  }, [props]);

  // Spawn directional sparks when replay advances past a traded node
  useEffect(() => {
    if (props.mode !== 'replay') return;
    const rn = props.replayNode;
    if (rn <= prevReplayNodeRef.current) {
      prevReplayNodeRef.current = rn;
      return;
    }
    prevReplayNodeRef.current = rn;

    const geom = geomRef.current;
    const frame = props.report.frames.find((f) => f.node === rn) ?? props.report.frames[rn];
    if (!geom || !frame || frame.grossVolume <= 0) return;

    const cx = geom.xForNode(frame.node);
    const cy = geom.yForPrice(frame.rewrittenPrice);
    const isUp = frame.netVolume >= 0;
    const color = isUp ? '#34d399' : '#f43f5e';
    const intensity = Math.min(22, 6 + Math.floor(frame.grossVolume / 18));

    ringsRef.current.push({
      x: cx,
      y: cy,
      radius: 5,
      maxRadius: Math.min(58, 22 + frame.grossVolume / 6),
      alpha: 0.9,
      color
    });

    for (let i = 0; i < intensity; i++) {
      const angle = (isUp ? -Math.PI / 2 : Math.PI / 2) + (Math.random() - 0.5) * 1.9;
      const spd = 40 + Math.random() * 110;
      particlesRef.current.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.45,
        color: i % 4 === 0 ? '#e9bf78' : color,
        size: 1.4 + Math.random() * 2.0
      });
    }
  }, [props]);

  // Main 60fps requestAnimationFrame Canvas Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const height = props.height ?? 320;
    const width = containerWidth;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const p = propsRef.current;
      const currentHover = hoverNodeRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const plotW = width - PAD.left - PAD.right;
      const plotH = height - PAD.top - PAD.bottom;

      // Compute price bounds (including draft What-If preview if active)
      let prices: number[] = [];
      let previewCurve: number[] | null = null;
      if (p.mode === 'trading') {
        prices = p.stock.originalCurve.map((pt) => pt.price);
        const dq = p.draftQuantity ?? 0;
        if (dq !== 0) {
          const shift = p.stock.spec.lambda * dq;
          previewCurve = p.stock.originalCurve.map((pt) =>
            pt.node < p.currentNode ? pt.price : Math.max(1, pt.price + shift)
          );
          prices = prices.concat(previewCurve);
        }
      } else {
        for (const f of p.report.frames) {
          prices.push(f.originalPrice, f.rewrittenPrice);
        }
      }

      const rawMin = Math.min(...prices);
      const rawMax = Math.max(...prices);
      const span = Math.max(4, rawMax - rawMin);
      const minP = rawMin - span * 0.18;
      const maxP = rawMax + span * 0.18;

      const xForNode = (n: number) => PAD.left + (n / 12) * plotW;
      const yForPrice = (val: number) => PAD.top + ((maxP - val) / Math.max(0.01, maxP - minP)) * plotH;
      geomRef.current = { xForNode, yForPrice };

      // 1. Obsidian Terminal Plot Background
      ctx.fillStyle = '#06090e';
      ctx.fillRect(0, 0, width, height);

      // Subtle architectural gridlines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const y = PAD.top + (i / 4) * plotH;
        ctx.beginPath();
        ctx.moveTo(PAD.left, y);
        ctx.lineTo(width - PAD.right, y);
        ctx.stroke();

        const priceVal = maxP - (i / 4) * (maxP - minP);
        ctx.fillStyle = '#64748b';
        ctx.font = '10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`¥${priceVal.toFixed(1)}`, PAD.left - 9, y + 3.5);
      }

      // Vertical time rails + ticks
      for (let n = 0; n <= 12; n++) {
        const x = xForNode(n);
        ctx.strokeStyle = n === 0 ? 'rgba(212, 162, 89, 0.35)' : 'rgba(148, 163, 184, 0.065)';
        ctx.beginPath();
        ctx.moveTo(x, PAD.top);
        ctx.lineTo(x, PAD.top + plotH);
        ctx.stroke();

        if (n === 0 || n === 3 || n === 6 || n === 9 || n === 12) {
          ctx.fillStyle = n === 0 ? '#e9bf78' : '#64748b';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(TIME_NODES[n].time, x, height - 12);
        }
      }

      // 2. Fixed 09:30 Open Price Anchor (Turnstile Brass Line)
      const openPrice = p.mode === 'trading' ? p.stock.openPrice : p.report.openPrice;
      const yOpen = yForPrice(openPrice);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(212, 162, 89, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(PAD.left, yOpen);
      ctx.lineTo(width - PAD.right, yOpen);
      ctx.stroke();
      ctx.restore();

      // Anchor label pill
      const anchorLabel = `ANCHOR 09:30 · ¥${openPrice.toFixed(2)}`;
      ctx.save();
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      const aw = ctx.measureText(anchorLabel).width + 10;
      const ay = Math.max(PAD.top + 3, yOpen - 17);
      ctx.fillStyle = 'rgba(212, 162, 89, 0.14)';
      ctx.strokeStyle = 'rgba(212, 162, 89, 0.5)';
      ctx.fillRect(PAD.left + 6, ay, aw, 14);
      ctx.strokeRect(PAD.left + 6, ay, aw, 14);
      ctx.fillStyle = '#e9bf78';
      ctx.textAlign = 'left';
      ctx.fillText(anchorLabel, PAD.left + 11, ay + 10.5);
      ctx.restore();

      if (p.mode === 'trading') {
        const { stock, currentNode } = p;
        const curve = stock.originalCurve;
        const distScore = stock.anomaly?.disturbanceScore ?? 0;
        const tSec = now * 0.001;

        // 3. Locked Inverted Zone (currentNode -> 12): Uncertainty Fan (A) + Node Heat Pillars (C)
        if (currentNode < 12) {
          const lockX = xForNode(currentNode);
          const lockW = xForNode(12) - lockX;
          const lockedSpan = Math.max(1, 12 - currentNode);
          const breathe = 1 + 0.035 * Math.sin(tSec * 1.15);

          ctx.save();
          ctx.beginPath();
          ctx.rect(lockX, PAD.top, lockW, plotH);
          ctx.clip();

          // 3A. Restrained dark crimson atmospheric veil (no loud flat red block)
          const bgGrad = ctx.createLinearGradient(lockX, 0, xForNode(12), 0);
          bgGrad.addColorStop(0, `rgba(244, 63, 94, ${0.015 + distScore * 0.025})`);
          bgGrad.addColorStop(1, `rgba(244, 63, 94, ${0.05 + distScore * 0.065})`);
          ctx.fillStyle = bgGrad;
          ctx.fillRect(lockX, PAD.top, lockW, plotH);

          // 3B. Precision blueprint micro-dot matrix (replaces monotonous diagonal hatch)
          const dotStep = 16;
          ctx.fillStyle = `rgba(244, 63, 94, ${0.12 + distScore * 0.11})`;
          const firstDotX = Math.ceil(lockX / dotStep) * dotStep;
          for (let dx = firstDotX; dx < lockX + lockW; dx += dotStep) {
            for (let dy = PAD.top + 12; dy < PAD.top + plotH - 6; dy += dotStep) {
              ctx.fillRect(dx, dy, 1, 1);
            }
          }

          // 3C. Causal Heat Pillars anchored at each locked time node
          const pillarW = Math.max(10, Math.min(28, (plotW / 12) * 0.56));
          for (let n = currentNode + 1; n <= 12; n++) {
            const nx = xForNode(n);
            const ny = yForPrice(curve[n].price);
            const progress = (n - currentNode) / lockedSpan;
            const hasOwnOrder = stock.yourOrders.some((o) => o.node === n && o.quantity !== 0);
            const intensity = (0.28 + 0.72 * progress) * (0.22 + distScore * 0.78) * (hasOwnOrder ? 1.25 : 1);

            const pGrad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + plotH);
            const curveRatio = Math.max(0.12, Math.min(0.88, (ny - PAD.top) / Math.max(1, plotH)));
            pGrad.addColorStop(0, 'rgba(244, 63, 94, 0)');
            pGrad.addColorStop(curveRatio, `rgba(244, 63, 94, ${Math.min(0.22, 0.05 + intensity * 0.12)})`);
            pGrad.addColorStop(1, `rgba(244, 63, 94, ${Math.min(0.18, 0.03 + intensity * 0.09)})`);

            ctx.fillStyle = pGrad;
            ctx.fillRect(nx - pillarW / 2, PAD.top, pillarW, plotH);

            // Crisp bottom baseline glow tick at each node
            ctx.fillStyle = `rgba(244, 63, 94, ${Math.min(0.65, 0.18 + intensity * 0.35)})`;
            ctx.fillRect(nx - pillarW * 0.34, PAD.top + plotH - 2, pillarW * 0.68, 2);
          }

          // 3D. Dual-Layer Financial Uncertainty Fan (Probability Cone) radiating from currentNode -> 15:00
          const maxOuterHalfPx = Math.min(plotH * 0.28, (12 + distScore * 46) * breathe);
          const maxInnerHalfPx = maxOuterHalfPx * 0.48;

          const drawFanBand = (halfPxAtEnd: number, fill: string, edgeStroke?: string) => {
            ctx.beginPath();
            for (let n = currentNode; n <= 12; n++) {
              const progress = (n - currentNode) / lockedSpan;
              const spread = halfPxAtEnd * Math.pow(progress, 0.82);
              const px = xForNode(n);
              const py = Math.max(PAD.top + 2, yForPrice(curve[n].price) - spread);
              if (n === currentNode) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            for (let n = 12; n >= currentNode; n--) {
              const progress = (n - currentNode) / lockedSpan;
              const spread = halfPxAtEnd * Math.pow(progress, 0.82);
              const px = xForNode(n);
              const py = Math.min(PAD.top + plotH - 2, yForPrice(curve[n].price) + spread);
              ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();

            if (edgeStroke) {
              ctx.save();
              ctx.strokeStyle = edgeStroke;
              ctx.lineWidth = 1;
              ctx.setLineDash([3, 4]);
              // Upper envelope edge
              ctx.beginPath();
              for (let n = currentNode; n <= 12; n++) {
                const progress = (n - currentNode) / lockedSpan;
                const spread = halfPxAtEnd * Math.pow(progress, 0.82);
                const px = xForNode(n);
                const py = Math.max(PAD.top + 2, yForPrice(curve[n].price) - spread);
                if (n === currentNode) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.stroke();
              // Lower envelope edge
              ctx.beginPath();
              for (let n = currentNode; n <= 12; n++) {
                const progress = (n - currentNode) / lockedSpan;
                const spread = halfPxAtEnd * Math.pow(progress, 0.82);
                const px = xForNode(n);
                const py = Math.min(PAD.top + plotH - 2, yForPrice(curve[n].price) + spread);
                if (n === currentNode) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.stroke();
              ctx.restore();
            }
          };

          drawFanBand(
            maxOuterHalfPx,
            `rgba(244, 63, 94, ${0.065 + distScore * 0.085})`,
            `rgba(244, 63, 94, ${0.24 + distScore * 0.24})`
          );
          drawFanBand(
            maxInnerHalfPx,
            `rgba(244, 63, 94, ${0.085 + distScore * 0.11})`
          );

          // 3E. Crisp Top Ruler Bar & Subtle Watermark for Locked Future Zone
          ctx.fillStyle = `rgba(244, 63, 94, ${0.42 + distScore * 0.35})`;
          ctx.fillRect(lockX, PAD.top, lockW, 1.5);
          for (let n = currentNode + 1; n <= 12; n++) {
            const nx = xForNode(n);
            ctx.fillRect(nx - 0.5, PAD.top, 1, 5);
          }

          if (lockW > 130) {
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.fillStyle = `rgba(244, 63, 94, ${0.42 + distScore * 0.28})`;
            ctx.textAlign = 'right';
            ctx.fillText(
              distScore > 0.25 ? 'LOCKED FUTURE · HIGH CAUSAL DRIFT' : 'LOCKED FUTURE · DRIFT CONE',
              xForNode(12) - 8,
              PAD.top + 14
            );
          }

          ctx.restore();
        }

        // 4. Area fill under Original Curve
        ctx.save();
        const areaGrad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + plotH);
        areaGrad.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
        areaGrad.addColorStop(1, 'rgba(56, 189, 248, 0.005)');
        ctx.fillStyle = areaGrad;
        ctx.beginPath();
        curve.forEach((pt, idx) => {
          const x = xForNode(pt.node);
          const y = yForPrice(pt.price);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.lineTo(xForNode(12), PAD.top + plotH);
        ctx.lineTo(xForNode(0), PAD.top + plotH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // 5. Original Timeline Curve P^0 (Inverted Steel Blue)
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.2;
        ctx.shadowColor = 'rgba(56, 189, 248, 0.45)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        curve.forEach((pt, idx) => {
          const x = xForNode(pt.node);
          const y = yForPrice(pt.price);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();

        // 6. What-If Single-Player Causal Impact Preview Curve (when slider != 0)
        const dq = p.draftQuantity ?? 0;
        if (previewCurve && dq !== 0) {
          const isBuy = dq > 0;
          const previewColor = isBuy ? '#34d399' : '#fb7185';
          const fillTint = isBuy ? 'rgba(16, 185, 129, 0.12)' : 'rgba(244, 63, 94, 0.12)';

          // Shaded causal wedge from currentNode -> 12
          ctx.save();
          ctx.fillStyle = fillTint;
          ctx.beginPath();
          for (let n = currentNode; n <= 12; n++) {
            const x = xForNode(n);
            const y = yForPrice(previewCurve[n]);
            if (n === currentNode) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          for (let n = 12; n >= currentNode; n--) {
            ctx.lineTo(xForNode(n), yForPrice(curve[n].price));
          }
          ctx.closePath();
          ctx.fill();

          // Dashed preview trajectory
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = previewColor;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          for (let n = currentNode; n <= 12; n++) {
            const x = xForNode(n);
            const y = yForPrice(previewCurve[n]);
            if (n === currentNode) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();

          // Impact delta callout at 15:00
          const delta = previewCurve[12] - curve[12].price;
          const endY = yForPrice(previewCurve[12]);
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.fillStyle = previewColor;
          ctx.textAlign = 'right';
          ctx.fillText(
            `SELF IMPACT ${delta >= 0 ? '+' : ''}¥${delta.toFixed(2)}`,
            width - PAD.right - 4,
            Math.max(PAD.top + 12, Math.min(PAD.top + plotH - 6, endY - 6))
          );
          ctx.restore();
        }

        // 7. Committed Order Markers
        drawOrderMarkers(ctx, stock.yourOrders, (n) => yForPrice(curve[n].price), xForNode);

        // 8. Reverse Playhead at currentNode with breathing pulse
        const playX = xForNode(currentNode);
        const playY = yForPrice(curve[currentNode].price);
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 4.5);

        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(playX, PAD.top);
        ctx.lineTo(playX, PAD.top + plotH);
        ctx.stroke();

        // Outer breathing ring
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.25 + pulse * 0.45})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(playX, playY, 7 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();

        // Center node dot
        ctx.fillStyle = '#eef2f6';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(playX, playY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Playhead top tag
        const badgeText = `◄ INVERTED ${TIME_NODES[currentNode].time}`;
        ctx.font = '700 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(badgeText).width + 12;
        const bx = Math.min(width - PAD.right - tw, Math.max(PAD.left, playX - tw / 2));
        ctx.fillStyle = '#06090e';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        ctx.fillRect(bx, 5, tw, 18);
        ctx.strokeRect(bx, 5, tw, 18);
        ctx.fillStyle = '#7dd3fc';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, bx + tw / 2, 17);
        ctx.restore();

        // Hover crosshair
        if (currentHover !== null && curve[currentHover]) {
          const hx = xForNode(currentHover);
          const hy = yForPrice(curve[currentHover].price);
          ctx.save();
          ctx.strokeStyle = 'rgba(238, 242, 246, 0.25)';
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(hx, PAD.top);
          ctx.lineTo(hx, PAD.top + plotH);
          ctx.stroke();
          ctx.fillStyle = '#eef2f6';
          ctx.beginPath();
          ctx.arc(hx, hy, 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else {
        // ============================================================
        // REPLAY MODE: Red Room Forward Causality Reconstruction
        // ============================================================
        const { report, replayNode, replayProgress, yourPlayerId } = p;
        const frames = report.frames;
        const maxIdx = Math.max(1, frames.length - 1);
        const progress = Math.max(0, Math.min(12, replayProgress ?? replayNode));
        const frameProgress = (progress / 12) * maxIdx;
        const floorIdx = Math.floor(frameProgress);
        const ceilIdx = Math.min(maxIdx, Math.ceil(frameProgress));
        const frac = frameProgress - floorIdx;

        const interpPrice = (idxA: number, idxB: number, t: number, field: 'originalPrice' | 'rewrittenPrice') =>
          frames[idxA][field] + (frames[idxB][field] - frames[idxA][field]) * t;

        const headX = xForNode(progress);
        const headRewrittenY = yForPrice(interpPrice(floorIdx, ceilIdx, frac, 'rewrittenPrice'));
        const headOrigY = yForPrice(interpPrice(floorIdx, ceilIdx, frac, 'originalPrice'));

        // 1. Original Timeline (Inverted Blue dashed ghost)
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        frames.forEach((f, idx) => {
          const x = xForNode(f.node);
          const y = yForPrice(f.originalPrice);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();

        // 2. Divergence Shaded Area up to progress
        if (progress > 0) {
          ctx.save();
          ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
          ctx.beginPath();
          for (let i = 0; i <= floorIdx; i++) {
            const x = xForNode(frames[i].node);
            const y = yForPrice(frames[i].rewrittenPrice);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          if (frac > 0) ctx.lineTo(headX, headRewrittenY);
          if (frac > 0) ctx.lineTo(headX, headOrigY);
          for (let i = floorIdx; i >= 0; i--) {
            ctx.lineTo(xForNode(frames[i].node), yForPrice(frames[i].originalPrice));
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // 3. Rewritten Forward Curve (Red Room Surgical Crimson)
        ctx.save();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.6;
        ctx.shadowColor = 'rgba(244, 63, 94, 0.6)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        for (let i = 0; i <= floorIdx; i++) {
          const f = frames[i];
          const x = xForNode(f.node);
          const y = yForPrice(f.rewrittenPrice);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (frac > 0) ctx.lineTo(headX, headRewrittenY);
        ctx.stroke();
        ctx.restore();

        // 4. Static Volume Impact Rings on revealed substeps (distinguishing forward/herd half-steps)
        for (let i = 1; i <= floorIdx; i++) {
          const f = frames[i];
          if (f.grossVolume > 0) {
            const x = xForNode(f.node);
            const y = yForPrice(f.rewrittenPrice);
            const isForwardOnly = f.isHalfStep || (f.reverseNetVolume === 0 && (f.forwardNetVolume !== 0 || f.herdNetVolume !== 0));
            const radius = isForwardOnly
              ? Math.min(8, 2.5 + f.grossVolume / 28)
              : Math.min(13, 4 + f.grossVolume / 20);
            ctx.save();
            ctx.strokeStyle = isForwardOnly
              ? 'rgba(212, 162, 89, 0.72)'
              : f.netVolume >= 0
              ? 'rgba(16, 185, 129, 0.62)'
              : 'rgba(244, 63, 94, 0.72)';
            ctx.lineWidth = isForwardOnly ? 1.1 : 1.4;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }

        // 5. Your Revealed Orders
        const yourRevealed: CommittedOrder[] = [];
        for (let i = 1; i <= floorIdx; i++) {
          for (const o of frames[i].orders) {
            if (o.playerId === yourPlayerId) yourRevealed.push(o);
          }
        }
        drawOrderMarkers(
          ctx,
          yourRevealed,
          (n) => {
            const matched = frames.find((fr) => fr.node === n);
            return yForPrice(matched ? matched.execPrice : frames[0].execPrice);
          },
          xForNode
        );

        // 6. Forward Laser Playhead
        ctx.save();
        const beamGrad = ctx.createLinearGradient(headX - 24, 0, headX, 0);
        beamGrad.addColorStop(0, 'transparent');
        beamGrad.addColorStop(1, 'rgba(244, 63, 94, 0.16)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(Math.max(PAD.left, headX - 24), PAD.top, Math.min(24, headX - PAD.left), plotH);

        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(headX, PAD.top);
        ctx.lineTo(headX, PAD.top + plotH);
        ctx.stroke();

        ctx.fillStyle = '#eef2f6';
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(headX, headRewrittenY, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const curFrame = frames[floorIdx];
        const badgeText = `FORWARD ► ${curFrame.time}`;
        ctx.font = '700 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(badgeText).width + 12;
        const bx = Math.min(width - PAD.right - tw, Math.max(PAD.left, headX - tw / 2));
        ctx.fillStyle = '#06090e';
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 1;
        ctx.fillRect(bx, 5, tw, 18);
        ctx.strokeRect(bx, 5, tw, 18);
        ctx.fillStyle = '#fb7185';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, bx + tw / 2, 17);
        ctx.restore();

        // 7. In-Chart Legend Box (bottom-left inside plot, matching mockup)
        ctx.save();
        const legX = PAD.left + 10;
        const legY = PAD.top + plotH - 42;
        ctx.fillStyle = 'rgba(6, 9, 14, 0.84)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1;
        ctx.fillRect(legX, legY, 172, 34);
        ctx.strokeRect(legX, legY, 172, 34);

        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(legX + 8, legY + 11);
        ctx.lineTo(legX + 24, legY + 11);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText('ORIGINAL TIMELINE 原始曲线', legX + 30, legY + 14);

        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(legX + 8, legY + 24);
        ctx.lineTo(legX + 24, legY + 24);
        ctx.stroke();
        ctx.fillStyle = '#fda4af';
        ctx.fillText('REWRITTEN TIMELINE 改写曲线', legX + 30, legY + 27);
        ctx.restore();

        // 8. In-Chart Top-Right TIMELINE DIVERGENCE HUD Panel
        const curOrig = curFrame.originalPrice;
        const curRew = curFrame.rewrittenPrice;
        const divPct = ((curRew - curOrig) / Math.max(1, curOrig)) * 100;
        const divW = 128;
        const divH = 48;
        const divX = width - PAD.right - divW - 8;
        const divY = PAD.top + 8;

        ctx.save();
        ctx.fillStyle = 'rgba(8, 11, 17, 0.88)';
        ctx.strokeStyle = 'rgba(212, 162, 89, 0.58)';
        ctx.lineWidth = 1.2;
        ctx.fillRect(divX, divY, divW, divH);
        ctx.strokeRect(divX, divY, divW, divH);
        ctx.fillStyle = '#d4a259';
        ctx.fillRect(divX, divY, divW, 2);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('TIMELINE DIVERGENCE', divX + divW / 2, divY + 15);

        ctx.fillStyle = divPct >= 0 ? '#34d399' : '#fb7185';
        ctx.font = '700 16px "JetBrains Mono", monospace';
        ctx.fillText(
          `Δ ${divPct >= 0 ? '+' : ''}${divPct.toFixed(1)}%`,
          divX + divW / 2,
          divY + 37
        );
        ctx.restore();

        // 9. Leader-Line Tactical Callout Boxes for Top 3 Revealed Turning-Point Orders
        const revealedCandidates: {
          node: number;
          time: string;
          qty: number;
          rewrittenPrice: number;
          isYou: boolean;
        }[] = [];
        for (let i = 1; i <= floorIdx; i++) {
          const f = frames[i];
          const myNet = f.orders
            .filter((o) => o.playerId === yourPlayerId)
            .reduce((acc, o) => acc + o.quantity, 0);
          if (myNet !== 0) {
            revealedCandidates.push({
              node: f.node,
              time: f.time,
              qty: myNet,
              rewrittenPrice: f.rewrittenPrice,
              isYou: true
            });
          } else if (Math.abs(f.netVolume) >= 35) {
            revealedCandidates.push({
              node: f.node,
              time: f.time,
              qty: f.netVolume,
              rewrittenPrice: f.rewrittenPrice,
              isYou: false
            });
          }
        }
        // Prioritize your own orders, then highest volume, pick up to 3 well-spaced callouts
        revealedCandidates.sort((a, b) => {
          if (a.isYou !== b.isYou) return a.isYou ? -1 : 1;
          return Math.abs(b.qty) - Math.abs(a.qty);
        });
        const chosen: typeof revealedCandidates = [];
        for (const cand of revealedCandidates) {
          if (chosen.length >= 3) break;
          if (chosen.every((c) => Math.abs(c.node - cand.node) >= 2)) {
            chosen.push(cand);
          }
        }

        for (const c of chosen) {
          const nx = xForNode(c.node);
          const ny = yForPrice(c.rewrittenPrice);
          const isBuy = c.qty > 0;
          const accent = isBuy ? '#34d399' : '#fb7185';
          const tag = `${c.time} ${isBuy ? 'BUY' : 'SELL'} ${isBuy ? '+' : ''}${c.qty}`;
          const sub = c.isYou ? 'YOUR ORDER' : 'MARKET NET';

          ctx.save();
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          const boxW = Math.max(98, ctx.measureText(tag).width + 16);
          const boxH = 30;
          const placeAbove = ny > PAD.top + 68;
          let bxPos = nx - boxW / 2;
          bxPos = Math.max(PAD.left + 6, Math.min(divX - boxW - 8, bxPos));
          const byPos = placeAbove ? Math.max(PAD.top + 8, ny - 52) : Math.min(PAD.top + plotH - boxH - 8, ny + 24);

          // Leader line
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.lineTo(bxPos + boxW / 2, placeAbove ? byPos + boxH : byPos);
          ctx.stroke();
          ctx.setLineDash([]);

          // Callout box
          ctx.fillStyle = 'rgba(6, 9, 14, 0.9)';
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.1;
          ctx.fillRect(bxPos, byPos, boxW, boxH);
          ctx.strokeRect(bxPos, byPos, boxW, boxH);

          ctx.fillStyle = accent;
          ctx.textAlign = 'left';
          ctx.fillText(tag, bxPos + 7, byPos + 13);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 8px "JetBrains Mono", monospace';
          ctx.fillText(sub, bxPos + 7, byPos + 24);
          ctx.restore();
        }
      }

      // ============================================================
      // 9. Active Shockwave Rings & Spark Particles (VFX Layer)
      // ============================================================
      if (ringsRef.current.length > 0) {
        const nextRings: ShockwaveRing[] = [];
        for (const r of ringsRef.current) {
          r.radius += dt * 95;
          r.alpha = Math.max(0, 1 - r.radius / r.maxRadius);
          if (r.alpha > 0.02) {
            ctx.save();
            ctx.strokeStyle = r.color;
            ctx.globalAlpha = r.alpha;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            nextRings.push(r);
          }
        }
        ringsRef.current = nextRings;
      }

      if (particlesRef.current.length > 0) {
        const nextParticles: SparkParticle[] = [];
        for (const pt of particlesRef.current) {
          pt.life += dt;
          if (pt.life < pt.maxLife) {
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vx *= 0.94;
            pt.vy *= 0.94;
            const alpha = 1 - pt.life / pt.maxLife;
            ctx.save();
            ctx.fillStyle = pt.color;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            nextParticles.push(pt);
          }
        }
        particlesRef.current = nextParticles;
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [containerWidth, props.height]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const plotW = rect.width - PAD.left - PAD.right;
    const ratio = (x - PAD.left) / Math.max(1, plotW);
    const node = Math.round(ratio * 12);
    if (node >= 0 && node <= 12) setHoverNode(node);
    else setHoverNode(null);
  };

  // Floating Tooltip Positioning
  let hoverTooltip: { title: string; lines: string[]; leftPx: number } | null = null;
  if (hoverNode !== null) {
    const plotW = containerWidth - PAD.left - PAD.right;
    const nodeX = PAD.left + (hoverNode / 12) * plotW;
    const leftPx = Math.max(PAD.left + 6, Math.min(containerWidth - 220, nodeX + 12));

    if (props.mode === 'trading') {
      const pt = props.stock.originalCurve[hoverNode];
      const nodeOrders = props.stock.yourOrders.filter((o) => o.node === hoverNode);
      const netQ = nodeOrders.reduce((a, b) => a + b.quantity, 0);
      const lines = [`原价 ¥${pt.price.toFixed(2)}`];
      if (netQ !== 0) lines.push(`已锁订单 ${netQ > 0 ? '+' : ''}${netQ} 股`);
      if (props.draftQuantity && hoverNode >= props.currentNode) {
        const shifted = Math.max(1, pt.price + props.stock.spec.lambda * props.draftQuantity);
        lines.push(`单人冲击预览 ¥${shifted.toFixed(2)}`);
      }
      hoverTooltip = { title: `${pt.time} (N${hoverNode})`, lines, leftPx };
    } else {
      const f = props.report.frames.find((fr) => fr.node === hoverNode) ?? props.report.frames[hoverNode];
      if (f) {
        hoverTooltip = {
          title: `${f.time} (N${f.node})`,
          lines: [
            `原价 ¥${f.originalPrice.toFixed(2)} → 改写 ¥${f.rewrittenPrice.toFixed(2)}`,
            `成交 ¥${f.execPrice.toFixed(2)} · 净量 ${f.netVolume > 0 ? '+' : ''}${f.netVolume}`,
            `逆向 ${f.reverseNetVolume >= 0 ? '+' : ''}${f.reverseNetVolume} · 正向 ${f.forwardNetVolume >= 0 ? '+' : ''}${f.forwardNetVolume} · 散户 ${f.herdNetVolume >= 0 ? '+' : ''}${f.herdNetVolume}`
          ],
          leftPx
        };
      }
    }
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <canvas
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverNode(null)}
        style={{
          display: 'block',
          borderRadius: 2,
          border: '1px solid var(--border-dim)',
          cursor: 'crosshair'
        }}
      />
      {hoverTooltip && (
        <div
          style={{
            position: 'absolute',
            top: 34,
            left: hoverTooltip.leftPx,
            minWidth: 185,
            background: 'rgba(6, 9, 14, 0.92)',
            backdropFilter: 'blur(8px)',
            border: `1px solid ${props.mode === 'replay' ? 'rgba(244, 63, 94, 0.55)' : 'rgba(56, 189, 248, 0.55)'}`,
            borderRadius: 2,
            padding: '6px 9px',
            fontSize: 11,
            fontFamily: 'var(--font-mono)',
            color: 'var(--text-primary)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
            pointerEvents: 'none',
            zIndex: 10
          }}
        >
          <div
            style={{
              fontWeight: 700,
              color: props.mode === 'replay' ? 'var(--magenta-bright)' : 'var(--cyan-bright)',
              marginBottom: 2
            }}
          >
            {hoverTooltip.title}
          </div>
          {hoverTooltip.lines.map((line, idx) => (
            <div key={idx} style={{ color: idx === 0 ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

function drawOrderMarkers(
  ctx: CanvasRenderingContext2D,
  orders: CommittedOrder[],
  yAtNode: (node: number) => number,
  xForNode: (node: number) => number
) {
  const byNode = new Map<number, number>();
  for (const o of orders) {
    byNode.set(o.node, (byNode.get(o.node) ?? 0) + o.quantity);
  }
  for (const [node, qty] of byNode.entries()) {
    if (qty === 0) continue;
    const x = xForNode(node);
    const y = yAtNode(node);
    const isBuy = qty > 0;
    ctx.save();
    ctx.fillStyle = isBuy ? '#34d399' : '#fb7185';
    ctx.shadowColor = isBuy ? 'rgba(16, 185, 129, 0.55)' : 'rgba(244, 63, 94, 0.55)';
    ctx.shadowBlur = 6;
    ctx.beginPath();
    if (isBuy) {
      ctx.moveTo(x, y - 13);
      ctx.lineTo(x - 5.5, y - 4);
      ctx.lineTo(x + 5.5, y - 4);
    } else {
      ctx.moveTo(x, y + 13);
      ctx.lineTo(x - 5.5, y + 4);
      ctx.lineTo(x + 5.5, y + 4);
    }
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${isBuy ? '+' : ''}${qty}`, x, isBuy ? y - 16 : y + 23);
    ctx.restore();
  }
}
