# Yesterday's Close // 《昨日收盘》

> **你知道明天的股价。他们也知道。所以，明天已经不是原来的明天了。**

**Yesterday's Close** 是一款融合**时间穿越**、**反身性博弈**与**金融市场模拟**的多人策略游戏（TypeScript + Node.js）。玩家与 AI 模型在同一时间线同场对弈：所有人都能看到同一份「原始历史股价曲线」，却必须从 **15:00** 倒退交易至 **09:30**；而所有人的交易将在开盘锚点重新正向演化，彼此改写对方的真实成交价格。

---

## 一、核心规则与因果机制

### 四大基本法则
1. **时间逆行（Reverse Time）**：每个交易日划分为 12 个离散逆向节点，从 **15:00（Node 12）** 倒退至 **09:50（Node 1）**。
2. **历史锚定（Fixed Anchor）**：**09:30 开盘价（Node 0）** 为不可改写的时间锚点，每日结算时全部剩余持仓均按该固定开盘价清算。
3. **因果传播（Forward Causality）**：任意节点 $t$ 提交的净订单只影响节点 $t$ 及之后的正向时间线（$t \to 15:00$）。
4. **追溯结算（Retroactive Settlement）**：已提交的股数一经锁定不可撤销，实际成交价在到达 `09:30` 并正向重放全市场订单后方能最终确定。

### 线性市场冲击模型
对于任意标的（原始股价序列 $P_t^0$，冲击系数 $\lambda$，第 $i$ 位玩家在节点 $t$ 的带符号交易量 $q_{i,t}$，买入/平空为正，卖出/做空为负）：

- 节点净交易量：
  $$Q_t = \sum_i q_{i,t}$$
- 实际成交价（交易前后中值）：
  $$P_t^{\mathrm{exec}} = \max\left(1.0,\; P_t^0 + \lambda \sum_{\tau < t} Q_\tau + \frac{\lambda Q_t}{2}\right)$$
- 改写后的市场股价：
  $$P_t = \max\left(1.0,\; P_t^0 + \lambda \sum_{\tau \le t} Q_\tau\right)$$
- 单笔订单盈亏（以固定开盘锚点 $P_0$ 清算）：
  $$\mathrm{PnL}_{i,t} = q_{i,t} \cdot (P_0 - P_t^{\mathrm{exec}})$$

> **一级思考预测股价，二级思考预测玩家，三级思考预测其他玩家如何预测玩家。**  
> 当所有人都看见某只股票原本暴跌并蜂拥抄底时，早盘节点的买盘会把后续节点的成交价推升至开盘价之上，导致原本“稳赚”的抄底者亏损，而提前逆向做空的玩家反而胜出。

---

## 二、五只风格迥异的时间线标的

| 代码 | 名称 | 特性 | $\lambda$ 冲击敏感度 | 单节点上限 | 持仓上限 |
| --- | --- | --- | --- | --- | --- |
| `TITN` | 泰坦重工 | 大盘蓝筹 · 高流动性 · 适合稳健套利 | `0.04` | `100` | `±250` |
| `ICAR` | 伊卡洛斯科技 | 成长科技 · 高波动性 · 适合日内投机 | `0.08` | `80` | `±180` |
| `PHNT` | 幻影能源 | 小盘妖股 · 低流动性 · 极易时间线操纵 | `0.15` | `60` | `±120` |
| `ATLS` | 阿特拉斯工业 | 周期重工 · 中等流动性 · 强反转诱因 | `0.09` | `80` | `±180` |
| `CHRN` | 克洛诺斯生物 | 医药研发 · 脉冲冲击 · 中低流动性 | `0.11` | `70` | `±150` |

风控规则：初始资金 `¥100,000`，单日总风险敞口上限 $\sum_s |\mathrm{pos}_s| \le 500$ 股，单日总成交额度上限 `800` 股；日终净资产 $\le 0$ 判定破产并锁定退出后续交易日。

---

## 三、主要特色

- **故障艺术 + 时间穿越科幻终端 GUI**
  - 深空 CRT 扫描线终端界面、RGB 色差故障字效、高扰动标的脉冲警告与可静音 Web Audio 合成音效。
  - **第三阶段正向因果重放动画**：日终到达 `09:30` 后，以动画形式从左向右逐节点重放全员订单，实时呈现改写曲线撕裂并覆盖原始曲线、每笔订单从“预期盈利”反转为“实际盈亏”的亮牌时刻。
- **分级异常遥测（部分公开模式）**
  - 对战过程中隐藏对手明细订单，仅针对已锁定的逆向区间（$t+1 \to 15:00$）输出分级遥测：`disturbance`（`NONE` → `CRITICAL`）、`activity`、`netFlow` 与 `lastNodeEcho`。同时支持 `open`（完全公开净量）与 `hidden`（完全盲押）模式。
- **五种内置启发式流派 Bot 与赛后画像**
  - 内置 `arbitrageur`（历史套利者）、`contrarian`（逆向投机者）、`manipulator`（时间线操纵者）、`late_mover`（最后行动者）、`hedger`（保守对冲者），并在局末根据真实操作行为自动生成涌现流派画像。

---

## 四、快速开始

### 环境要求
- Node.js >= 20（已验证于 Node.js v24）

### 安装、构建与启动

```bash
# 1. 安装依赖
npm install

# 2. 编译服务端 TypeScript 并打包前端资源
npm run build

# 3. 启动生产服务（Web GUI + REST API + WebSocket）
npm start
```

启动后在浏览器访问 `http://localhost:3000` 即可进入终端大厅；若需前后端热重载开发模式，可运行：

```bash
npm run dev
```

### 运行测试

```bash
npm test
```

---

## 五、AI 模型 / Agent 接入方式

游戏服务端原生面向人类与大模型混合对战设计（创建房间时将 `nodeDurationSec` 设为 `0` 即可开启不限时慢思考模式）：

1. **MCP Server（推荐用于 Claude Desktop / Cursor / Antigravity 等工具）**
   ```json
   {
     "mcpServers": {
       "yesterdays-close": {
         "command": "node",
         "args": ["dist/mcp/server.js"],
         "env": {
           "YESTERDAYS_CLOSE_URL": "http://localhost:3000"
         }
       }
     }
   }
   ```
   提供 10 个 MCP 工具：`yc_get_rules`、`yc_list_games`、`yc_create_game`、`yc_join_game`、`yc_start_game`、`yc_get_state`、`yc_wait_for_action`、`yc_submit_orders`、`yc_ready`、`yc_get_history`。

2. **REST API + 长轮询（`/wait`）+ WebSocket（`/ws`）**
   - OpenAPI 3.1 规范与 OpenAI Function Calling 工具定义：`GET /api/openapi.json`
   - Agent 快速接入指南：`GET /api/agent-guide`

3. **内置 OpenAI 兼容 LLM 对战脚本**
   ```bash
   set OPENAI_API_KEY=sk-...
   npm run bot:llm -- --url http://localhost:3000 --game YC-XXXX --name "LLM-Chronos"
   ```

完整接口调用示例请参见 [AGENT_API.md](./AGENT_API.md)。

---

## 六、项目目录结构

```text
src/
  shared/     # 确定性市场生成、线性冲击重构引擎、异常遥测与风控校验
  server/     # 多房间状态机、启发式 Bot、REST API、WebSocket 与 OpenAPI 规范
  mcp/        # stdio MCP Server
  agents/     # OpenAI 兼容 LLM 自动对战客户端
  client/     # React + Canvas 故障艺术科幻交易终端 GUI
tests/        # 引擎数学、确定性对局流程与 API/WS 集成测试
```

---

## 七、殿堂战报（Hall of Fame）

查看经典实盘对局与「时间钳形攻势」高光复盘：[HALL_OF_FAME.md](./HALL_OF_FAME.md)（首战记录：Antigravity 5 日不限时挑战赛 **¥100,000 → ¥301,237，+201.2%** 断层夺冠）。
