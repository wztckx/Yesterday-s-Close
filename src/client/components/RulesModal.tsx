import React from 'react';
import { STOCKS } from '../../shared/constants.js';

interface RulesModalProps {
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <span>CHRONO-MARKET PROTOCOL // 游戏规则说明书</span>
          <button className="btn btn-sm" onClick={onClose}>
            [ESC] CLOSE
          </button>
        </div>

        <div style={{ borderLeft: '3px solid var(--cyan)', paddingLeft: 12, marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--cyan)' }}>
            你知道明天的股价。他们也知道。所以，明天已经不是原来的明天了。
          </div>
          <div className="text-secondary" style={{ fontSize: 12, marginTop: 4 }}>
            一级思考预测股价，二级思考预测玩家，三级思考预测其他玩家如何预测玩家。
          </div>
        </div>

        <h4 className="text-amber" style={{ marginBottom: 6 }}>一、四大核心法则</h4>
        <ul style={{ marginTop: 0, paddingLeft: 18, color: 'var(--text-secondary)' }}>
          <li><strong className="text-primary">时间逆行：</strong>每个交易日从 <code>15:00</code>（节点 12）倒退至 <code>09:50</code>（节点 1）。</li>
          <li><strong className="text-primary">历史锚定：</strong><code>09:30</code> 开盘价（节点 0）是不可改写的时间锚点，所有持仓最终按开盘价清算。</li>
          <li><strong className="text-primary">因果传播：</strong>你在时刻 <code>t</code> 的交易只会改写 <code>t</code> 及之后正向时间线（<code>t → 15:00</code>）的股价。</li>
          <li><strong className="text-primary">追溯结算：</strong>提交的股数立即锁定，但真实成交价只有在到达 <code>09:30</code> 并正向重放时间线后才能确定。</li>
        </ul>

        <h4 className="text-amber" style={{ marginBottom: 6 }}>二、价格改写公式（确定性线性市场冲击）</h4>
        <div className="code-block" style={{ marginBottom: 10 }}>
{`净交易量 Q_t = Σ q_{i,t}  (买入/平空为正，卖出/做空为负)
实际成交价 P_t^exec = max(1.0, P_t^0 + λ * Σ_{τ < t} Q_τ + λ * Q_t / 2)
改写后股价 P_t      = max(1.0, P_t^0 + λ * Σ_{τ ≤ t} Q_τ)
订单盈亏   PnL      = q_{i,t} * (P_0 - P_t^exec)`}
        </div>
        <p className="text-secondary" style={{ marginTop: 0 }}>
          直觉要点：<strong>买入（+q）</strong>需要真实成交价低于开盘锚点 <code>P_0</code> 才能盈利；
          如果所有人都去抄底一只原本暴跌的股票，早盘时间节点的买盘会推高你后续节点的成交价，使原本的“抄底盈利”变成“追高亏损”！此时<strong>逆向做空（-q）</strong>反而成为赢家。
        </p>

        <h4 className="text-amber" style={{ marginBottom: 6 }}>三、五只标的与市场冲击敏感度 λ</h4>
        <table className="data-table" style={{ marginBottom: 12 }}>
          <thead>
            <tr>
              <th>代码</th>
              <th>名称</th>
              <th>特性</th>
              <th>λ 冲击</th>
              <th>单节点/持仓上限</th>
            </tr>
          </thead>
          <tbody>
            {STOCKS.map((s) => (
              <tr key={s.id}>
                <td className="text-cyan">{s.ticker}</td>
                <td>{s.name}</td>
                <td className="text-secondary">{s.archetype}</td>
                <td className="text-magenta">{s.lambda}</td>
                <td>{s.maxOrderPerNode} / ±{s.maxPosition}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h4 className="text-amber" style={{ marginBottom: 6 }}>四、扰动遥测（部分公开模式）</h4>
        <p className="text-secondary" style={{ margin: 0 }}>
          交易过程中，对手订单保密，你只能观察已锁定时间区间（<code>t+1 → 15:00</code>）的模糊异常遥测：
          <strong>扰动程度</strong>（NONE → CRITICAL）、<strong>异常活跃度</strong>、<strong>疑似资金流向</strong>与<strong>上节点回响</strong>。
          扰动越高，说明越多时间穿越者已在这条时间线上留下重仓足迹！
        </p>
      </div>
    </div>
  );
};
