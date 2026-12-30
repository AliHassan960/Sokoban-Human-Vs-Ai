import express from 'express';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_DEV_FLAG = process.argv.includes('--dev');
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  (!IS_DEV_FLAG && fs.existsSync(path.join(__dirname, 'dist', 'index.html')));

function runPythonBridge<T = unknown>(command: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const pythonExecutable =
      process.env.PYTHON_EXECUTABLE ||
      (process.platform === 'win32' ? 'python' : 'python3');
    const child = spawn(pythonExecutable, [path.join(__dirname, 'python_bridge.py'), command], {
      cwd: __dirname,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to start Python bridge: ${err.message}`));
    });

    child.on('close', (code) => {
      try {
        const parsed = JSON.parse(stdout || '{}');
        if (code !== 0 || parsed.error) {
          reject(new Error(parsed.error || stderr || `Python exited with code ${code}`));
          return;
        }
        resolve(parsed as T);
      } catch {
        reject(new Error(stderr || `Invalid JSON from Python bridge (exit ${code}): ${stdout.slice(0, 200)}`));
      }
    });

    child.stdin.write(JSON.stringify(payload ?? {}));
    child.stdin.end();
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // --- Python AI & Evaluation API Endpoints ---

  app.get('/api/levels', async (_req, res) => {
    try {
      const data = await runPythonBridge('levels');
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load levels' });
    }
  });

  app.post('/api/solve', async (req, res) => {
    try {
      const data = await runPythonBridge('solve', req.body);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI solver failed' });
    }
  });

  app.post('/api/hint', async (req, res) => {
    try {
      const data = await runPythonBridge('hint', req.body);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI hint failed' });
    }
  });

  app.post('/api/progress', async (req, res) => {
    try {
      const data = await runPythonBridge('save_progress', req.body);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save progress' });
    }
  });

  app.post('/api/progress/reset', async (_req, res) => {
    try {
      const data = await runPythonBridge('reset_progress');
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reset progress' });
    }
  });

  app.post('/api/challenge', async (req, res) => {
    try {
      const data = await runPythonBridge('save_challenge', req.body);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save challenge' });
    }
  });

  app.post('/api/benchmark', async (req, res) => {
    try {
      const data = await runPythonBridge('benchmark', req.body);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Benchmark failed' });
    }
  });

  app.get('/api/benchmarks', async (_req, res) => {
    try {
      const data = await runPythonBridge('benchmarks_get');
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load benchmarks' });
    }
  });

  app.post('/api/benchmarks/clear', async (_req, res) => {
    try {
      const data = await runPythonBridge('benchmarks_clear');
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to clear benchmarks' });
    }
  });

  app.get('/api/benchmarks/csv', async (_req, res) => {
    try {
      const data = await runPythonBridge<{ csv: string }>('benchmarks_csv');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="sokoban_astar_vs_idastar.csv"');
      res.send(data.csv);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to export CSV' });
    }
  });

  // --- Vite Dev Middleware or Production Static Serving ---
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sokoban Human vs AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
