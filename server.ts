import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  runCoachAnalyze,
  runCoachChat,
  runCoachQuickPrompt,
} from './api/_lib/coachHandler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'progress-tracker-api',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/coach/chat', async (req: Request, res: Response) => {
    const result = await runCoachChat(req.body);
    res.status(result.status).json(result.json);
  });

  app.post('/api/coach/analyze', async (req: Request, res: Response) => {
    const result = await runCoachAnalyze(req.body);
    res.status(result.status).json(result.json);
  });

  app.post('/api/coach/quick-prompt', async (req: Request, res: Response) => {
    const result = await runCoachQuickPrompt(req.body);
    res.status(result.status).json(result.json);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Progress Tracker server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Progress Tracker server:', err);
  process.exit(1);
});
