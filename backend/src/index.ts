import 'dotenv/config';
import path from 'path';
import express from 'express';
import cors from 'cors';

import workersRouter from './routes/workers';
import workLogsRouter from './routes/workLogs';
import paymentsRouter from './routes/payments';
import dashboardRouter from './routes/dashboard';
import voiceRouter from './routes/voice';
import { createTranscriptionRouter } from './routes/transcription';
import { errorHandler } from './middleware/errorHandler';

const app = express();
// Behind nginx (Compose) or a hosting proxy; needed for per-client rate limiting.
app.set('trust proxy', 1);
const PORT = parseInt(process.env.PORT || '3001', 10);
const HOST = process.env.BACKEND_HOST || '127.0.0.1';

// ── Middleware ──────────────────────────────────────────────────────────────

app.use(cors());
app.use(express.json());

// ── Routes ─────────────────────────────────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/workers', workersRouter);
app.use('/api/workers/:workerId/work-logs', workLogsRouter);
app.use('/api/workers/:workerId/payments', paymentsRouter);
app.use('/api/workers/:workerId/dashboard', dashboardRouter);
app.use('/api/voice', voiceRouter);
app.use('/api/voice', createTranscriptionRouter());

// ── Frontend (single-container deployment) ─────────────────────────────────
// When STATIC_DIR points at the built frontend, serve it with an SPA fallback.

const staticDir = process.env.STATIC_DIR;
if (staticDir) {
  app.use(express.static(staticDir));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.resolve(staticDir, 'index.html')));
}

// ── Error handler (must be last) ───────────────────────────────────────────

app.use(errorHandler);

// ── Start ──────────────────────────────────────────────────────────────────

if (process.env.NODE_ENV !== 'test') {
  if (require.main === module) {
    app.listen(PORT, HOST, () => {
      console.log(`🚀 KooliKatha backend running on http://${HOST}:${PORT}`);
    });
  }
}

export default app;
