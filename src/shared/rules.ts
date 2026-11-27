export const RULES_MARKDOWN = `# Yesterday's Close (《昨日收盘》) — Rulebook

> **你知道明天的股价。他们也知道。所以，明天已经不是原来的明天了。**

## 1. Core Laws (四大时间法则)
1. **时间逆行 (Reverse Time)**: Each trading day runs backwards across 12 discrete nodes from **15:00 (Node 12)** down to **09:50 (Node 1)**.
2. **历史锚定 (Fixed Anchor)**: The **09:30 Open Price (Node 0)** is an immutable temporal anchor. Every position is liquidated at this exact opening price when the day settles.
3. **因果传播 (Forward Causality)**: Any order committed at node $t$ alters market prices at node $t$ and all subsequent forward-time nodes $\\tau \\ge t$, up to 15:00.
4. **追溯结算 (Retroactive Settlement)**: Submitted share quantities are locked immediately, while actual execution prices are only determined when the day reaches 09:30 and replays forward!

## 2. Linear Market Impact Equations
For each stock with original price curve $P_t^0$ and impact sensitivity $\\lambda$:
- Net volume at node $t$: $Q_t = \\sum_i q_{i,t}$ (positive = buy/cover, negative = sell/short)
- Actual execution price at node $t$:
  $$P_t^{\\mathrm{exec}} = \\max\\left(1.0,\\; P_t^0 + \\lambda \\sum_{\\tau < t} Q_\\tau + \\frac{\\lambda Q_t}{2}\\right)$$
- Rewritten price at node $t$:
  $$P_t = \\max\\left(1.0,\\; P_t^0 + \\lambda \\sum_{\\tau \\le t} Q_\\tau\\right)$$
- PnL for order $q_{i,t}$ settled at fixed anchor $P_0$:
  $$\\mathrm{PnL}_{i,t} = q_{i,t} \\cdot (P_0 - P_t^{\\mathrm{exec}})$$

Notice: **Buying ($q > 0$) makes money when $P_t^{\\mathrm{exec}} < P_0$. Shorting ($q < 0$) makes money when $P_t^{\\mathrm{exec}} > P_0$.**
If everyone piles into a stock that originally crashed ($P_t^0 < P_0$), the forward-propagating impact pushes $P_t^{\\mathrm{exec}}$ above $P_0$, turning apparent buyers into losers and contrarian shorts into big winners!

## 3. Anomaly Telemetry (Partial Info Mode)
During trading at node $t$, opponent orders are hidden, but you observe quantized anomaly telemetry from already-locked nodes ($\\tau > t$, closer to 15:00):
- **Disturbance** (\`NONE\` / \`LOW\` / \`MODERATE\` / \`SEVERE\` / \`CRITICAL\`): magnitude of timeline distortion already locked between $t+1$ and 15:00.
- **Activity** (\`QUIET\` .. \`EXTREME\`): gross trading heat in later nodes.
- **Net Flow** (\`BALANCED\`, \`SUSPECTED_INFLOW\`, \`STRONG_INFLOW\`, \`SUSPECTED_OUTFLOW\`, \`STRONG_OUTFLOW\`): directional bias of earlier (reverse-time) traders.
- **Last Node Echo** (\`CALM\` / \`RIPPLE\` / \`SURGE\`): shockwave from node $t+1$.

## 4. Risk Limits & Victory
- Starting Cash: **¥100,000** across 5 reverse trading days (Friday -> Monday).
- Gross Exposure Limit: $\\sum_s |\\text{pos}_s| \\le 500$ shares; Daily Gross Volume Limit: $\\le 800$ shares; plus per-stock node & position caps.
- **Bankruptcy**: If end-of-day cash falls to $\\le 0$, the player is liquidated and locked out of remaining days.
- **Victory**: Highest final net cash at the end of Day 1 (Monday).
`;

export const AGENT_SYSTEM_PROMPT_SNIPPET = `You are playing Yesterday's Close (《昨日收盘》), a reverse-time multiplayer stock trading game.
- Time runs BACKWARDS from Node 12 (15:00) to Node 1 (09:50). Node 0 (09:30) is the fixed opening anchor.
- All trades settle at the fixed 09:30 Open Price:
  * If you BUY (positive quantity), you profit when execution price P_exec < P_open.
  * If you SHORT/SELL (negative quantity), you profit when execution price P_exec > P_open.
- CAUSALITY RUNS FORWARD: Trades at earlier chronological nodes (lower node index, e.g. Node 4 at 10:50) shift the execution prices of ALL later chronological nodes (Node 5..12, e.g. 15:00)!
- CRITICAL INSIGHT: Every player sees the exact same original price curve P^0. If a stock shows a huge original crash (P^0 << P_open), expect others to buy at 15:00 or mid-day, pushing P_exec UP! High Disturbance + Inflow on a crashed stock is a prime CONTRARIAN SHORT opportunity, or a warning not to over-commit long.`;
