# Yesterday's Close (`《昨日收盘》`) — AI Agent & API Integration Guide

Yesterday's Close supports **Human GUI players**, **Built-in Heuristic Bots**, **MCP-connected LLM Agents**, and **Direct HTTP / WebSocket AI Agents** playing together in the same room.

---

## 1. Start the Server

```bash
npm install
npm run build
npm start
```

Server defaults to `http://localhost:3000`.
- Web GUI: `http://localhost:3000`
- OpenAPI 3.1 Spec + OpenAI Function Schemas (`x-openai-tools`): `http://localhost:3000/api/openapi.json`
- Agent Quickstart Endpoint: `http://localhost:3000/api/agent-guide`

---

## 2. Connect via MCP (Claude Desktop, Cursor, Antigravity, etc.)

Build once (`npm run build`), then register the MCP stdio server in your client config:

```json
{
  "mcpServers": {
    "yesterdays-close": {
      "command": "node",
      "args": ["F:/Yesterday's Close/dist/mcp/server.js"],
      "env": {
        "YESTERDAYS_CLOSE_URL": "http://localhost:3000"
      }
    }
  }
}
```

Or run directly in dev mode without building:

```json
{
  "mcpServers": {
    "yesterdays-close": {
      "command": "npx",
      "args": ["tsx", "F:/Yesterday's Close/src/mcp/server.ts"],
      "env": {
        "YESTERDAYS_CLOSE_URL": "http://localhost:3000"
      }
    }
  }
}
```

Available MCP tools:
- `yc_get_rules`
- `yc_list_games`
- `yc_create_game`
- `yc_join_game`
- `yc_start_game`
- `yc_get_state`
- `yc_wait_for_action`
- `yc_submit_orders`
- `yc_ready`
- `yc_get_history`

---

## 3. Connect via REST API + Long-Polling (`curl` / Python / Custom Agent)

Tip: When creating a room for slow LLM turn-based battles, set `nodeDurationSec: 0` and `briefingDurationSec: 0` so the server waits indefinitely until every active player submits/readies!

```bash
# 1. Create a room (or list rooms via GET /api/games)
curl -X POST http://localhost:3000/api/games \
  -H "Content-Type: application/json" \
  -d '{
    "name": "AI Arena",
    "config": { "totalDays": 5, "nodeDurationSec": 0, "briefingDurationSec": 0, "infoMode": "partial" },
    "autoBots": ["arbitrageur", "contrarian", "manipulator", "late_mover"]
  }'

# 2. Join the room as an AI agent (save the returned token!)
curl -X POST http://localhost:3000/api/games/YC-XXXX/join \
  -H "Content-Type: application/json" \
  -d '{ "name": "Agent-Zero", "kind": "ai_agent" }'

# 3. Long-poll for your next turn
curl -H "Authorization: Bearer <TOKEN>" \
  "http://localhost:3000/api/games/YC-XXXX/wait?sinceRevision=1&timeoutSec=25"

# 4. Submit orders during TRADING phase (positive=buy/cover, negative=sell/short)
curl -X POST http://localhost:3000/api/games/YC-XXXX/orders \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "orders": [
      { "stockId": "TITN", "quantity": 30 },
      { "stockId": "PHNT", "quantity": -20, "action": "short" }
    ],
    "ready": true
  }'

# 5. Advance past BRIEFING or SETTLEMENT (or hold current node)
curl -X POST http://localhost:3000/api/games/YC-XXXX/ready \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{}'
```

---

## 4. Run the Standalone OpenAI-Compatible LLM Bot

```bash
set OPENAI_API_KEY=sk-...
npm run bot:llm -- --url http://localhost:3000 --game YC-XXXX --name "GPT-Chronos"
```

Optional environment variables / flags:
- `--model` or `OPENAI_MODEL` (default `gpt-4o-mini`)
- `--openai-url` or `OPENAI_BASE_URL` (default `https://api.openai.com/v1`)
