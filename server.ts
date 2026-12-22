import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { runGeminiBlueprintScan } from './server/blueprintScan.ts';

const PORT = 3000;
const HOST = '0.0.0.0';
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_BASE64_BYTES = 14 * 1024 * 1024; // ~10.5MB decoded image limit

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      visionConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/blueprint/scan', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }

      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      if (!ALLOWED_MIME_TYPES.has(rawMime)) {
        res.status(400).json({ error: 'Unsupported image MIME type. Use PNG, JPEG, or WebP.' });
        return;
      }

      let imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const dataUrlPrefix = /^data:image\/(?:png|jpeg|jpg|webp);base64,/i;
      if (dataUrlPrefix.test(imageBase64)) {
        imageBase64 = imageBase64.replace(dataUrlPrefix, '');
      }
      if (!imageBase64 || imageBase64.length > MAX_BASE64_BYTES) {
        res.status(400).json({ error: 'Image payload is missing or exceeds the 10 MB limit.' });
        return;
      }

      const imageWidth = Number(body.imageWidth);
      const imageHeight = Number(body.imageHeight);
      if (
        !Number.isFinite(imageWidth) ||
        !Number.isFinite(imageHeight) ||
        imageWidth < 16 ||
        imageHeight < 16 ||
        imageWidth > 12000 ||
        imageHeight > 12000
      ) {
        res.status(400).json({ error: 'Invalid image dimensions.' });
        return;
      }

      const language = body.language === 'ar' ? 'ar' : 'en';

      const scan = await runGeminiBlueprintScan({
        imageBase64,
        mimeType,
        language,
        imageWidth: Math.round(imageWidth),
        imageHeight: Math.round(imageHeight),
      });

      res.json({ scan, model: 'gemini-helium' });
    } catch (err) {
      const errorObj = err as Error & { statusCode?: number; status?: number };
      const msg = String(errorObj?.message || err);

      if (msg === 'GEMINI_API_KEY_MISSING' || errorObj?.statusCode === 503) {
        res.status(503).json({
          code: 'GEMINI_API_KEY_MISSING',
          error: 'Vision scan service is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || errorObj?.status === 403 || errorObj?.status === 401) {
        res.status(403).json({
          code: 'AUTH_ERROR',
          error: 'Vision scan authentication failed. Please verify the API key in Settings > Secrets.',
        });
        return;
      }

      if (msg.includes('RESOURCE_EXHAUSTED') || errorObj?.status === 429) {
        res.status(429).json({
          code: 'RATE_LIMITED',
          error: 'Vision scan quota exceeded temporarily. Please try again in a moment.',
        });
        return;
      }

      console.error('[BlueprintScan] Error:', msg);
      res.status(502).json({
        code: 'SCAN_FAILED',
        error: 'Unable to complete blueprint vision analysis right now. Please try again or use local pixel scan.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(import.meta.dirname, 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`3D BUILDING STUDIO server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
