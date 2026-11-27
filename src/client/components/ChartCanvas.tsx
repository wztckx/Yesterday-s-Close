import React, { useEffect, useRef, useState } from 'react';
import { TIME_NODES } from '../../shared/constants.js';
import type { CommittedOrder, StockDayReport, StockStateView } from '../../shared/types.js';

interface TradingChartProps {
  mode: 'trading';
  stock: StockStateView;
  currentNode: number;
  height?: number;
}

interface ReplayChartProps {
  mode: 'replay';
  report: StockDayReport;
  replayNode: number;
  yourPlayerId: string;
  height?: number;
}

type ChartCanvasProps = TradingChartProps | ReplayChartProps;

export const ChartCanvas: React.FC<ChartCanvasProps> = (props) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoverNode, setHoverNode] = useState<number | null>(null);
  const [glitchTick, setGlitchTick] = useState(0);

  // Subtle animation tick for glitch aura when disturbance > 0 in trading mode
  useEffect(() => {
    if (props.mode !== 'trading') return;
    const score = props.stock.anomaly?.disturbanceScore ?? 0;
    if (score <= 0.05) return;
    const id = window.setInterval(() => {
      setGlitchTick((t) => (t + 1) % 1000);
    }, 180);
    return () => window.clearInterval(id);
  }, [props]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = Math.max(320, container.clientWidth);
    const height = props.height ?? 320;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const pad = { top: 28, right: 26, bottom: 38, left: 62 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    // Collect price bounds
    let prices: number[] = [];
    if (props.mode === 'trading') {
      prices = props.stock.originalCurve.map((p) => p.price);
    } else {
      for (const f of props.report.frames) {
        prices.push(f.originalPrice, f.rewrittenPrice);
      }
    }

    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const span = Math.max(4, rawMax - rawMin);
    const minP = rawMin - span * 0.18;
    const maxP = rawMax + span * 0.18;

    const xForNode = (n: number) => pad.left + (n / 12) * plotW;
    const yForPrice = (p: number) => pad.top + ((maxP - p) / Math.max(0.01, maxP - minP)) * plotH;

    // Clear background
    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, width, height);

    // Subtle gridlines
    ctx.strokeStyle = 'rgba(30, 48, 74, 0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();

      const priceVal = maxP - (i / 4) * (maxP - minP);
      ctx.fillStyle = '#6c85a6';
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`¥${priceVal.toFixed(1)}`, pad.left - 8, y + 4);
    }

    // Vertical time ticks
    for (let n = 0; n <= 12; n++) {
      const x = xForNode(n);
      ctx.strokeStyle = n === 0 ? 'rgba(255, 176, 0, 0.35)' : 'rgba(27, 40, 61, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.stroke();

      if (n === 0 || n === 3 || n === 6 || n === 9 || n === 12) {
        ctx.fillStyle = n === 0 ? '#ffb000' : '#6c85a6';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(TIME_NODES[n].time, x, height - 12);
      }
    }

    // Fixed 09:30 Open Price horizontal anchor line
    const openPrice =
      props.mode === 'trading' ? props.stock.openPrice : props.report.openPrice;
    const yOpen = yForPrice(openPrice);
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(255, 176, 0, 0.72)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(pad.left, yOpen);
    ctx.lineTo(width - pad.right, yOpen);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#ffb000';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`ANCHOR 09:30 ¥${openPrice.toFixed(2)}`, pad.left + 6, Math.max(pad.top + 11, yOpen - 6));

    if (props.mode === 'trading') {
      const { stock, currentNode } = props;
      const curve = stock.originalCurve;
      const distScore = stock.anomaly?.disturbanceScore ?? 0;

      // Highlight locked reverse-time region (tau > currentNode)
      if (currentNode < 12) {
        const lockX = xForNode(currentNode);
        const lockW = xForNode(12) - lockX;
        const grad = ctx.createLinearGradient(lockX, 0, xForNode(12), 0);
        grad.addColorStop(0, `rgba(255, 0, 110, ${0.06 + distScore * 0.14})`);
        grad.addColorStop(1, `rgba(255, 0, 110, ${0.12 + distScore * 0.2})`);
        ctx.fillStyle = grad;
        ctx.fillRect(lockX, pad.top, lockW, plotH);

        // Glitch horizontal interference slices proportional to disturbanceScore
        if (distScore > 0.08) {
          const sliceCount = Math.ceil(distScore * 6);
          for (let s = 0; s < sliceCount; s++) {
            const pseudo = Math.abs(Math.sin((glitchTick + 1) * (s + 3.17) * 19.3));
            const sy = pad.top + pseudo * (plotH - 6);
            const sx = lockX + ((pseudo * 37) % Math.max(20, lockW * 0.6));
            const sw = Math.min(lockW - (sx - lockX), 26 + distScore * 60);
            ctx.fillStyle = s % 2 === 0 ? 'rgba(0, 240, 255, 0.28)' : 'rgba(255, 0, 110, 0.32)';
            ctx.fillRect(sx, sy, Math.max(8, sw), 2);
          }

          // Ghosted jittered anomaly wave on locked nodes
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 0, 110, 0.48)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          for (let n = currentNode; n <= 12; n++) {
            const jitterAmp = (n > currentNode ? distScore * 16 : 0) * Math.sin(glitchTick * 0.9 + n * 1.7);
            const px = xForNode(n);
            const py = yForPrice(curve[n].price) + jitterAmp;
            if (n === currentNode) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // Draw Original Curve P^0
      ctx.save();
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = 'rgba(0, 240, 255, 0.5)';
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

      // Subtle fill under curve
      ctx.save();
      const areaGrad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
      areaGrad.addColorStop(0, 'rgba(0, 240, 255, 0.14)');
      areaGrad.addColorStop(1, 'rgba(0, 240, 255, 0.01)');
      ctx.fillStyle = areaGrad;
      ctx.beginPath();
      curve.forEach((pt, idx) => {
        const x = xForNode(pt.node);
        const y = yForPrice(pt.price);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.lineTo(xForNode(12), pad.top + plotH);
      ctx.lineTo(xForNode(0), pad.top + plotH);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Draw your committed orders
      drawOrderMarkers(ctx, stock.yourOrders, (n) => yForPrice(curve[n].price), xForNode);

      // Reverse playhead at currentNode
      const playX = xForNode(currentNode);
      ctx.save();
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playX, pad.top);
      ctx.lineTo(playX, pad.top + plotH);
      ctx.stroke();

      ctx.fillStyle = '#00f0ff';
      ctx.beginPath();
      ctx.arc(playX, yForPrice(curve[currentNode].price), 5, 0, Math.PI * 2);
      ctx.fill();

      const badgeText = `◄ ${TIME_NODES[currentNode].time}`;
      ctx.font = 'bold 11px monospace';
      const tw = ctx.measureText(badgeText).width + 12;
      const bx = Math.min(width - pad.right - tw, Math.max(pad.left, playX - tw / 2));
      ctx.fillStyle = '#05070b';
      ctx.strokeStyle = '#00f0ff';
      ctx.fillRect(bx, 4, tw, 18);
      ctx.strokeRect(bx, 4, tw, 18);
      ctx.fillStyle = '#00f0ff';
      ctx.textAlign = 'center';
      ctx.fillText(badgeText, bx + tw / 2, 16);
      ctx.restore();

      // Hover readout
      if (hoverNode !== null && curve[hoverNode]) {
        const hx = xForNode(hoverNode);
        const hy = yForPrice(curve[hoverNode].price);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(hx, pad.top);
        ctx.lineTo(hx, pad.top + plotH);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(hx, hy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else {
      // REPLAY MODE: Forward causality reconstruction!
      const { report, replayNode, yourPlayerId } = props;
      const frames = report.frames;
      const clampedNode = Math.max(0, Math.min(12, replayNode));

      // 1. Original Timeline (dashed ghost)
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.52)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      frames.forEach((f, idx) => {
        const x = xForNode(f.node);
        const y = yForPrice(f.originalPrice);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();

      // 2. Divergence shaded area up to clampedNode
      if (clampedNode >= 1) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 0, 110, 0.16)';
        ctx.beginPath();
        for (let i = 0; i <= clampedNode; i++) {
          const x = xForNode(frames[i].node);
          const y = yForPrice(frames[i].rewrittenPrice);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let i = clampedNode; i >= 0; i--) {
          ctx.lineTo(xForNode(frames[i].node), yForPrice(frames[i].originalPrice));
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 3. Rewritten Timeline Curve up to clampedNode
      ctx.save();
      ctx.strokeStyle = '#ff006e';
      ctx.lineWidth = 2.8;
      ctx.shadowColor = 'rgba(255, 0, 110, 0.65)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      for (let i = 0; i <= clampedNode; i++) {
        const f = frames[i];
        const x = xForNode(f.node);
        const y = yForPrice(f.rewrittenPrice);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // 4. Shockwave burst rings on nodes with significant volume up to clampedNode
      for (let i = 1; i <= clampedNode; i++) {
        const f = frames[i];
        if (f.grossVolume > 0) {
          const x = xForNode(f.node);
          const y = yForPrice(f.rewrittenPrice);
          const radius = Math.min(14, 4 + f.grossVolume / 18);
          ctx.save();
          ctx.strokeStyle = f.netVolume >= 0 ? 'rgba(0, 255, 136, 0.65)' : 'rgba(255, 0, 110, 0.75)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 5. Your orders revealed up to clampedNode
      const yourRevealed: CommittedOrder[] = [];
      for (let i = 1; i <= clampedNode; i++) {
        for (const o of frames[i].orders) {
          if (o.playerId === yourPlayerId) yourRevealed.push(o);
        }
      }
      drawOrderMarkers(ctx, yourRevealed, (n) => yForPrice(frames[n].execPrice), xForNode);

      // 6. Forward playhead
      const playX = xForNode(clampedNode);
      const curFrame = frames[clampedNode];
      ctx.save();
      ctx.strokeStyle = '#ff006e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playX, pad.top);
      ctx.lineTo(playX, pad.top + plotH);
      ctx.stroke();

      ctx.fillStyle = '#ff006e';
      ctx.beginPath();
      ctx.arc(playX, yForPrice(curFrame.rewrittenPrice), 5, 0, Math.PI * 2);
      ctx.fill();

      const badgeText = `REWRITING ► ${curFrame.time}`;
      ctx.font = 'bold 11px monospace';
      const tw = ctx.measureText(badgeText).width + 12;
      const bx = Math.min(width - pad.right - tw, Math.max(pad.left, playX - tw / 2));
      ctx.fillStyle = '#05070b';
      ctx.strokeStyle = '#ff006e';
      ctx.fillRect(bx, 4, tw, 18);
      ctx.strokeRect(bx, 4, tw, 18);
      ctx.fillStyle = '#ff5ca3';
      ctx.textAlign = 'center';
      ctx.fillText(badgeText, bx + tw / 2, 16);
      ctx.restore();
    }
  }, [props, hoverNode, glitchTick]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const plotW = rect.width - 62 - 26;
    const ratio = (x - 62) / Math.max(1, plotW);
    const node = Math.round(ratio * 12);
    if (node >= 0 && node <= 12) setHoverNode(node);
    else setHoverNode(null);
  };

  let hoverSummary: string | null = null;
  if (hoverNode !== null) {
    if (props.mode === 'trading') {
      const pt = props.stock.originalCurve[hoverNode];
      const nodeOrders = props.stock.yourOrders.filter((o) => o.node === hoverNode);
      const netQ = nodeOrders.reduce((a, b) => a + b.quantity, 0);
      hoverSummary = `${pt.time} | 原价 ¥${pt.price.toFixed(2)}${netQ !== 0 ? ` | 你: ${netQ > 0 ? '+' : ''}${netQ}股` : ''}`;
    } else {
      const f = props.report.frames[hoverNode];
      hoverSummary = `${f.time} | 原价 ¥${f.originalPrice.toFixed(2)} -> 改写 ¥${f.rewrittenPrice.toFixed(2)} (成交 ¥${f.execPrice.toFixed(2)}, 净量 ${f.netVolume > 0 ? '+' : ''}${f.netVolume})`;
    }
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <canvas
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverNode(null)}
        style={{ display: 'block', borderRadius: 4, border: '1px solid var(--border-dim)' }}
      />
      {hoverSummary && (
        <div
          style={{
            position: 'absolute',
            bottom: 44,
            left: 70,
            background: 'rgba(5, 7, 11, 0.92)',
            border: '1px solid var(--cyan)',
            padding: '3px 8px',
            borderRadius: 3,
            fontSize: 11,
            color: 'var(--cyan)',
            pointerEvents: 'none'
          }}
        >
          {hoverSummary}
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
    ctx.fillStyle = isBuy ? '#00ff88' : '#ff006e';
    ctx.beginPath();
    if (isBuy) {
      ctx.moveTo(x, y - 13);
      ctx.lineTo(x - 6, y - 3);
      ctx.lineTo(x + 6, y - 3);
    } else {
      ctx.moveTo(x, y + 13);
      ctx.lineTo(x - 6, y + 3);
      ctx.lineTo(x + 6, y + 3);
    }
    ctx.closePath();
    ctx.fill();

    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${isBuy ? '+' : ''}${qty}`, x, isBuy ? y - 16 : y + 23);
    ctx.restore();
  }
}
