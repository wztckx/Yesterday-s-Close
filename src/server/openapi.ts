export function buildOpenApiSpec(baseUrl = 'http://localhost:3000') {
  const openaiTools = [
    {
      type: 'function',
      function: {
        name: 'yc_get_rules',
        description: 'Read the rules and market impact math of Yesterday\'s Close.',
        parameters: { type: 'object', properties: {}, required: [] }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_list_games',
        description: 'List active game rooms on the Yesterday\'s Close server.',
        parameters: { type: 'object', properties: {}, required: [] }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_create_game',
        description: 'Create a new Yesterday\'s Close game room, optionally joining as host and adding heuristic bots.',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            hostName: { type: 'string' },
            hostKind: { type: 'string', enum: ['human', 'ai_agent'] },
            autoBots: {
              type: 'array',
              items: {
                type: 'string',
                enum: ['arbitrageur', 'contrarian', 'manipulator', 'late_mover', 'hedger']
              }
            },
            config: {
              type: 'object',
              properties: {
                totalDays: { type: 'integer', minimum: 1, maximum: 10 },
                nodeDurationSec: { type: 'integer', minimum: 0 },
                briefingDurationSec: { type: 'integer', minimum: 0 },
                infoMode: { type: 'string', enum: ['partial', 'hidden', 'open'] },
                seed: { type: 'integer' }
              }
            }
          }
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_join_game',
        description: 'Join an existing room in LOBBY phase and obtain playerId and auth token.',
        parameters: {
          type: 'object',
          properties: {
            gameId: { type: 'string' },
            name: { type: 'string' },
            kind: { type: 'string', enum: ['ai_agent', 'human'] }
          },
          required: ['gameId', 'name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_start_game',
        description: 'Start a LOBBY game (host only, requires >= 2 players).',
        parameters: {
          type: 'object',
          properties: { gameId: { type: 'string' } },
          required: ['gameId']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_get_state',
        description: 'Fetch the player-scoped current state of the game.',
        parameters: {
          type: 'object',
          properties: { gameId: { type: 'string' } },
          required: ['gameId']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_wait_for_action',
        description: 'Long-poll until the game requires your action or transitions phase/node.',
        parameters: {
          type: 'object',
          properties: {
            gameId: { type: 'string' },
            sinceRevision: { type: 'integer' },
            timeoutSec: { type: 'integer', minimum: 1, maximum: 60 }
          },
          required: ['gameId']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_submit_orders',
        description: 'Submit buy/sell/short/cover orders for the current reverse-time trading node and lock in.',
        parameters: {
          type: 'object',
          properties: {
            gameId: { type: 'string' },
            ready: { type: 'boolean', default: true },
            orders: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  stockId: { type: 'string', enum: ['TITN', 'ICAR', 'PHNT', 'ATLS', 'CHRN'] },
                  quantity: {
                    type: 'integer',
                    description: 'Signed shares (positive = buy/cover, negative = sell/short) or unsigned with action.'
                  },
                  action: { type: 'string', enum: ['buy', 'sell', 'short', 'cover'] }
                },
                required: ['stockId', 'quantity']
              }
            }
          },
          required: ['gameId', 'orders']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_ready',
        description: 'Mark ready / lock current node with no additional orders (hold) or advance past BRIEFING / SETTLEMENT.',
        parameters: {
          type: 'object',
          properties: { gameId: { type: 'string' } },
          required: ['gameId']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'yc_get_history',
        description: 'Inspect past settled days, full opponent trades, and final rankings.',
        parameters: {
          type: 'object',
          properties: { gameId: { type: 'string' } },
          required: ['gameId']
        }
      }
    }
  ];

  return {
    openapi: '3.1.0',
    info: {
      title: "Yesterday's Close API",
      version: '0.1.0',
      description:
        "Reverse-time multiplayer financial game theory simulator. Allows human GUIs and external LLM / AI agents to play together over HTTP REST, long-polling, WebSocket, and MCP."
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        BearerAuth: { type: 'http', scheme: 'bearer' },
        PlayerTokenHeader: { type: 'apiKey', in: 'header', name: 'X-Player-Token' }
      }
    },
    paths: {
      '/api/health': {
        get: { summary: 'Health check', responses: { '200': { description: 'Server is healthy' } } }
      },
      '/api/rules': {
        get: { summary: 'Get bilingual rules and math specification', responses: { '200': { description: 'Rules JSON' } } }
      },
      '/api/agent-guide': {
        get: { summary: 'Get quickstart guide for AI agents', responses: { '200': { description: 'Markdown guide' } } }
      },
      '/api/games': {
        get: { summary: 'List active game rooms', responses: { '200': { description: 'Room list' } } },
        post: {
          summary: 'Create a new game room',
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    hostName: { type: 'string' },
                    hostKind: { type: 'string', enum: ['human', 'ai_agent'] },
                    autoBots: { type: 'array', items: { type: 'string' } },
                    config: { type: 'object' }
                  }
                }
              }
            }
          },
          responses: { '201': { description: 'Created game room' } }
        }
      },
      '/api/games/{gameId}/join': {
        post: {
          summary: 'Join a game room in LOBBY',
          parameters: [{ name: 'gameId', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name'],
                  properties: {
                    name: { type: 'string' },
                    kind: { type: 'string', enum: ['human', 'ai_agent'] }
                  }
                }
              }
            }
          },
          responses: { '200': { description: 'Joined with playerId, token, and initial state' } }
        }
      },
      '/api/games/{gameId}/bots': {
        post: {
          summary: 'Add a built-in heuristic bot to LOBBY',
          parameters: [{ name: 'gameId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Bot added' } }
        }
      },
      '/api/games/{gameId}/start': {
        post: {
          summary: 'Start the game (host only)',
          security: [{ BearerAuth: [] }, { PlayerTokenHeader: [] }],
          parameters: [{ name: 'gameId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Game started' } }
        }
      },
      '/api/games/{gameId}/state': {
        get: {
          summary: 'Get player-scoped game state',
          security: [{ BearerAuth: [] }, { PlayerTokenHeader: [] }],
          parameters: [{ name: 'gameId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'PlayerGameStateView' } }
        }
      },
      '/api/games/{gameId}/wait': {
        get: {
          summary: 'Long-poll until state advances or player action is needed',
          security: [{ BearerAuth: [] }, { PlayerTokenHeader: [] }],
          parameters: [
            { name: 'gameId', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'sinceRevision', in: 'query', required: false, schema: { type: 'integer' } },
            { name: 'timeoutSec', in: 'query', required: false, schema: { type: 'integer' } }
          ],
          responses: { '200': { description: 'Wait result with changed, timedOut, and state' } }
        }
      },
      '/api/games/{gameId}/orders': {
        post: {
          summary: 'Submit orders for the current reverse-time trading node',
          security: [{ BearerAuth: [] }, { PlayerTokenHeader: [] }],
          parameters: [{ name: 'gameId', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['orders'],
                  properties: {
                    ready: { type: 'boolean', default: true },
                    orders: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['stockId', 'quantity'],
                        properties: {
                          stockId: { type: 'string' },
                          quantity: { type: 'integer' },
                          action: { type: 'string', enum: ['buy', 'sell', 'short', 'cover'] }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          responses: { '200': { description: 'Orders committed and updated state' } }
        }
      },
      '/api/games/{gameId}/ready': {
        post: {
          summary: 'Mark ready for BRIEFING, current TRADING node (hold), or SETTLEMENT',
          security: [{ BearerAuth: [] }, { PlayerTokenHeader: [] }],
          parameters: [{ name: 'gameId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Ready acknowledged and updated state' } }
        }
      },
      '/api/games/{gameId}/history': {
        get: {
          summary: 'Get settled day reports and final rankings',
          parameters: [{ name: 'gameId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'History and rankings' } }
        }
      }
    },
    'x-openai-tools': openaiTools
  };
}
