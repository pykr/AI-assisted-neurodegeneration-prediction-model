import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_YEAR,
  clamp,
  isValidNodeId,
  isValidScenarioId,
  sanitizePerturbations,
} from './src/simulation/neuroModel';
import { AnalysisApiError, generateTrajectoryAnalysis } from './src/server/geminiService';
import { buildAnalysisContextKey, type AssistantMode } from './src/types/analysis';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const mode: AssistantMode | null =
        body.mode === 'clinician' || body.mode === 'wellbeing' ? body.mode : null;

      if (!mode) {
        res.status(400).json({ error: 'Invalid mode. Expected "clinician" or "wellbeing".' });
        return;
      }
      if (!isValidScenarioId(body.scenarioId)) {
        res.status(400).json({ error: 'Invalid scenario preset identifier.' });
        return;
      }
      if (!isValidNodeId(body.nodeId)) {
        res.status(400).json({ error: 'Invalid anatomical node identifier.' });
        return;
      }
      const rawYear = typeof body.year === 'number' && Number.isFinite(body.year) ? body.year : NaN;
      if (Number.isNaN(rawYear)) {
        res.status(400).json({ error: 'Invalid forecast year.' });
        return;
      }

      const year = clamp(rawYear, 0, MAX_YEAR);
      const perturbations = sanitizePerturbations(body.perturbations);

      const analysis = await generateTrajectoryAnalysis({
        mode,
        scenarioId: body.scenarioId,
        year,
        nodeId: body.nodeId,
        perturbations,
      });

      const contextKey = buildAnalysisContextKey({
        mode,
        scenarioId: body.scenarioId,
        year,
        nodeId: body.nodeId,
        perturbations,
      });

      res.json({
        analysis,
        contextKey,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof AnalysisApiError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('Unexpected /api/analyze error:', err);
      res.status(500).json({ error: 'Unable to complete trajectory analysis right now.' });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NeuroDrift server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NeuroDrift server:', err);
  process.exit(1);
});
