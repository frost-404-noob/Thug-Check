import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './src/server/app.ts';
import { hasAnyConfiguredAiProvider, resolveProviderOrder } from './src/server/aiProvider.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = isProd ? Number(process.env.PORT || 8080) : 3000;

  if (!hasAnyConfiguredAiProvider()) {
    process.stderr.write(
      'Warning: No AI API key is configured. Copy .env.example to .env and set GEMINI_API_KEY, NVIDIA_API_KEY, or OPENAI_API_KEY.\n'
    );
  }

  const app = createApp({ devPreview: !isProd });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexHtml)) {
      throw new Error('Missing dist/index.html. Run "npm run build" before starting in production mode.');
    }
    app.get('/.well-known/security.txt', (_req, res) => {
      res.type('text/plain; charset=utf-8');
      res.sendFile(path.join(distDir, '.well-known', 'security.txt'));
    });
    app.use(
      express.static(distDir, {
        index: false,
        dotfiles: 'deny',
        maxAge: '1h',
        etag: true,
      })
    );
    app.get('*', (req, res) => {
      if (req.path.split('/').some((seg) => seg.startsWith('.'))) {
        res.status(404).end();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  // Slowloris and hung-connection defenses
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;

  server.listen(port, '0.0.0.0', () => {
    process.stdout.write(
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        event: 'listening',
        port,
        mode: isProd ? 'production' : 'development',
        providers: resolveProviderOrder(),
      })}\n`
    );
  });
}

startServer().catch((err) => {
  process.stderr.write(`Startup failed: ${err instanceof Error ? err.message : 'unknown error'}\n`);
  process.exit(1);
});
