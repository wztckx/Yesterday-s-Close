import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './api-routes.js';
import { RoomManager } from './room-manager.js';
import { attachWebSocketHandler } from './ws-handler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

export interface AppServerHandle {
  server: http.Server;
  roomManager: RoomManager;
  port: number;
  baseUrl: string;
  close: () => Promise<void>;
}

export async function createAppServer(options: {
  port?: number;
  publicDir?: string;
} = {}): Promise<AppServerHandle> {
  const roomManager = new RoomManager();
  // Resolve dist/public relative to either src/server or dist/server
  const defaultPublicDir = path.resolve(__dirname, '..', 'public');
  const fallbackDistPublic = path.resolve(process.cwd(), 'dist', 'public');
  const publicDir = options.publicDir ?? defaultPublicDir;

  const server = http.createServer(async (req, res) => {
    const handled = await handleApiRequest(req, res, roomManager);
    if (handled) return;

    // Static frontend serving with SPA fallback
    const urlPath = (req.url || '/').split('?')[0];
    const safeRel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
    const candidates = [publicDir, fallbackDistPublic];

    for (const root of candidates) {
      const targetPath = path.join(root, safeRel === '/' || safeRel === '\\' ? 'index.html' : safeRel);
      try {
        const stat = await fs.stat(targetPath);
        if (stat.isFile()) {
          const ext = path.extname(targetPath).toLowerCase();
          const data = await fs.readFile(targetPath);
          res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
          res.end(data);
          return;
        }
      } catch {
        // Try SPA index.html fallback below
      }

      try {
        const indexPath = path.join(root, 'index.html');
        const indexData = await fs.readFile(indexPath);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(indexData);
        return;
      } catch {
        // Try next candidate
      }
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      `<!doctype html><html><body style="background:#05070b;color:#00f0ff;font-family:monospace;padding:24px;">
      <h1>Yesterday's Close API Server</h1>
      <p>Frontend build not found yet. Run <code>npm run build:client</code> or use Vite dev server on <code>http://localhost:5173</code>.</p>
      <p>API Docs: <a href="/api/openapi.json" style="color:#ff006e">/api/openapi.json</a> | <a href="/api/agent-guide" style="color:#00ff88">/api/agent-guide</a></p>
      </body></html>`
    );
  });

  const wss = attachWebSocketHandler(server, roomManager);
  const listenPort = options.port ?? Number(process.env.PORT || 3000);

  await new Promise<void>((resolve) => {
    server.listen(listenPort, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;
  const baseUrl = `http://127.0.0.1:${actualPort}`;

  return {
    server,
    roomManager,
    port: actualPort,
    baseUrl,
    close: async () => {
      roomManager.shutdown();
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}

// Run when invoked directly
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  createAppServer()
    .then(({ port }) => {
      console.log(`[Yesterday's Close] Server running at http://localhost:${port}`);
      console.log(`[Yesterday's Close] OpenAPI spec at http://localhost:${port}/api/openapi.json`);
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
