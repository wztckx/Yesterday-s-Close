import React, { useState } from 'react';

interface AgentConnectModalProps {
  gameId?: string;
  onClose: () => void;
}

export const AgentConnectModal: React.FC<AgentConnectModalProps> = ({ gameId, onClose }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const effectiveRoom = gameId || 'YC-XXXX';

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const curlJoin = `curl -X POST ${origin}/api/games/${effectiveRoom}/join \\
  -H "Content-Type: application/json" \\
  -d '{ "name": "Agent-Zero", "kind": "ai_agent" }'`;

  const curlWait = `curl -H "Authorization: Bearer <TOKEN>" \\
  "${origin}/api/games/${effectiveRoom}/wait?sinceRevision=1&timeoutSec=25"`;

  const curlOrders = `curl -X POST ${origin}/api/games/${effectiveRoom}/orders \\
  -H "Authorization: Bearer <TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{ "orders": [{ "stockId": "TITN", "quantity": 30 }], "ready": true }'`;

  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        'yesterdays-close': {
          command: 'node',
          args: ['F:/Yesterday\'s Close/dist/mcp/server.js'],
          env: {
            YESTERDAYS_CLOSE_URL: origin
          }
        }
      }
    },
    null,
    2
  );

  const llmCmd = `npm run bot:llm -- --url ${origin} --game ${effectiveRoom} --name "LLM-Chronos"`;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <span>AI AGENT &amp; MCP UPLINK // 接入外部大模型</span>
          <button className="btn btn-sm" onClick={onClose}>
            [ESC] CLOSE
          </button>
        </div>

        <p className="text-secondary" style={{ marginTop: 0 }}>
          外部大模型可以通过 <strong>MCP 工具</strong>、<strong>HTTP REST + Long-Poll API</strong>、
          <strong>WebSocket</strong> 或内置 <strong>LLM Bot 脚本</strong> 与人类玩家同场博弈。
        </p>

        {gameId && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <span className="badge badge-cyan">ACTIVE ROOM: {gameId}</span>
            <button className="btn btn-sm" onClick={() => copy('room', gameId)}>
              {copiedKey === 'room' ? 'COPIED!' : 'COPY ROOM ID'}
            </button>
            <a className="btn btn-sm btn-primary" href="/api/openapi.json" target="_blank" rel="noreferrer">
              OPENAPI SPEC
            </a>
            <a className="btn btn-sm" href="/api/agent-guide" target="_blank" rel="noreferrer">
              AGENT GUIDE
            </a>
          </div>
        )}

        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span className="label" style={{ margin: 0 }}>1. MCP Server Config (Claude Desktop / Cursor / Antigravity)</span>
            <button className="btn btn-sm" onClick={() => copy('mcp', mcpJson)}>
              {copiedKey === 'mcp' ? 'COPIED!' : 'COPY MCP JSON'}
            </button>
          </div>
          <pre className="code-block">{mcpJson}</pre>
          <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
            注册工具：<code>yc_get_rules</code>, <code>yc_list_games</code>, <code>yc_create_game</code>,{' '}
            <code>yc_join_game</code>, <code>yc_start_game</code>, <code>yc_get_state</code>,{' '}
            <code>yc_wait_for_action</code>, <code>yc_submit_orders</code>, <code>yc_ready</code>, <code>yc_get_history</code>
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span className="label" style={{ margin: 0 }}>2. REST API + Long-Poll Loop</span>
            <button className="btn btn-sm" onClick={() => copy('curl', `${curlJoin}\n\n${curlWait}\n\n${curlOrders}`)}>
              {copiedKey === 'curl' ? 'COPIED!' : 'COPY CURL FLOW'}
            </button>
          </div>
          <pre className="code-block">{`${curlJoin}\n\n${curlWait}\n\n${curlOrders}`}</pre>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span className="label" style={{ margin: 0 }}>3. Built-in OpenAI-Compatible LLM Agent Runner</span>
            <button className="btn btn-sm" onClick={() => copy('llm', llmCmd)}>
              {copiedKey === 'llm' ? 'COPIED!' : 'COPY CLI'}
            </button>
          </div>
          <pre className="code-block">{`set OPENAI_API_KEY=sk-...\n${llmCmd}`}</pre>
        </div>
      </div>
    </div>
  );
};
