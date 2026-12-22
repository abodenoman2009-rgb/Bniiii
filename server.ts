import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { isGeminiVisionConfigured, runGeminiBlueprintScan } from './server/blueprintScan.ts';

const PORT = 3000;
const HOST = '0.0.0.0';
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_BASE64_BYTES = 14 * 1024 * 1024; // ~10.5MB decoded image limit

function localize(language: 'ar' | 'en', ar: string, en: string): string {
  return language === 'ar' ? ar : en;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    const visionConfigured = isGeminiVisionConfigured();
    res.json({
      ok: true,
      visionConfigured,
      status: visionConfigured ? 'ready' : 'missing_key',
      model: 'gemini-helium',
    });
  });

  app.post('/api/blueprint/scan', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const language: 'ar' | 'en' = body && body.language === 'ar' ? 'ar' : 'en';

    try {
      if (!body || typeof body !== 'object') {
        res.status(400).json({
          code: 'BAD_REQUEST',
          error: localize(language, 'بيانات الطلب غير صالحة.', 'Invalid JSON request body.'),
        });
        return;
      }

      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      if (!ALLOWED_MIME_TYPES.has(rawMime)) {
        res.status(400).json({
          code: 'UNSUPPORTED_MIME',
          error: localize(
            language,
            'صيغة الصورة غير مدعومة. يرجى استخدام PNG أو JPEG أو WebP.',
            'Unsupported image MIME type. Use PNG, JPEG, or WebP.',
          ),
        });
        return;
      }

      let imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const dataUrlPrefix = /^data:image\/(?:png|jpeg|jpg|webp);base64,/i;
      if (dataUrlPrefix.test(imageBase64)) {
        imageBase64 = imageBase64.replace(dataUrlPrefix, '');
      }
      if (!imageBase64 || imageBase64.length > MAX_BASE64_BYTES) {
        res.status(400).json({
          code: 'INVALID_IMAGE_SIZE',
          error: localize(
            language,
            'ملف الصورة مفقود أو يتجاوز الحد المسموح (10 ميجابايت).',
            'Image payload is missing or exceeds the 10 MB limit.',
          ),
        });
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
        res.status(400).json({
          code: 'INVALID_DIMENSIONS',
          error: localize(language, 'أبعاد الصورة غير صالحة.', 'Invalid image dimensions.'),
        });
        return;
      }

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
          error: localize(
            language,
            'خدمة الفحص الذكي غير مهيأة بعد: مفتاح GEMINI_API_KEY غير موجود في Settings > Secrets. يمكنك إضافته ثم الضغط على «إعادة الفحص الذكي»، أو استخدام «التحليل المحلي للبكسل» دون إنترنت.',
            'Vision scan service is not configured yet: GEMINI_API_KEY is missing in Settings > Secrets. Add it and click Retry AI Scan, or use Local Offline Pixel Scan.',
          ),
        });
        return;
      }

      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || errorObj?.status === 403 || errorObj?.status === 401) {
        res.status(403).json({
          code: 'AUTH_ERROR',
          error: localize(
            language,
            'تعذّر التحقق من صلاحية GEMINI_API_KEY. يرجى مراجعة المفتاح في Settings > Secrets ثم إعادة الفحص.',
            'Vision scan authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets and retry.',
          ),
        });
        return;
      }

      if (msg.includes('RESOURCE_EXHAUSTED') || errorObj?.status === 429) {
        res.status(429).json({
          code: 'RATE_LIMITED',
          error: localize(
            language,
            'تم تجاوز حصة استخدام خدمة الفحص مؤقتاً. يرجى المحاولة بعد قليل أو استخدام التحليل المحلي للبكسل.',
            'Vision scan quota exceeded temporarily. Please try again in a moment or use Local Offline Pixel Scan.',
          ),
        });
        return;
      }

      if (msg.includes('NOT_FOUND') || errorObj?.status === 404) {
        res.status(502).json({
          code: 'MODEL_NOT_FOUND',
          error: localize(
            language,
            'نموذج الفحص غير متاح حالياً على الخادم. يرجى المحاولة لاحقاً أو استخدام التحليل المحلي للبكسل.',
            'Vision scan model is currently unavailable. Please try again later or use Local Offline Pixel Scan.',
          ),
        });
        return;
      }

      if (msg === 'EMPTY_BLUEPRINT_GEOMETRY') {
        res.status(422).json({
          code: 'EMPTY_BLUEPRINT_GEOMETRY',
          error: localize(
            language,
            'لم يتم العثور على جدران أو غرف واضحة في هذه الصورة. تأكد أنها صورة مخطط معماري واضحة وعالية التباين ثم أعد المحاولة.',
            'No clear walls or rooms were detected in this image. Please upload a sharper architectural floor plan and retry.',
          ),
        });
        return;
      }

      if (msg === 'SCAN_TIMEOUT') {
        res.status(504).json({
          code: 'SCAN_TIMEOUT',
          error: localize(
            language,
            'انتهت مهلة تحليل المخطط بسبب حجم التفاصيل أو بطء الاتصال. أعد المحاولة أو استخدم التحليل المحلي للبكسل.',
            'Blueprint analysis timed out. Please retry or use Local Offline Pixel Scan.',
          ),
        });
        return;
      }

      if (msg === 'EMPTY_MODEL_OUTPUT' || msg === 'INVALID_MODEL_JSON') {
        res.status(502).json({
          code: 'INVALID_MODEL_OUTPUT',
          error: localize(
            language,
            'أرجع محرك الفحص نتيجة غير مكتملة أو غير قابلة للقراءة. يرجى الضغط على «إعادة الفحص الذكي».',
            'The vision scanner returned an incomplete or unreadable result. Please click Retry AI Scan.',
          ),
        });
        return;
      }

      if (msg.toLowerCase().includes('fetch failed') || msg.toLowerCase().includes('econnreset') || msg.toLowerCase().includes('enotfound')) {
        res.status(502).json({
          code: 'NETWORK_ERROR',
          error: localize(
            language,
            'تعذّر الاتصال بخدمة Gemini Vision بسبب مشكلة في الشبكة. يمكنك المحاولة لاحقاً أو استخدام التحليل المحلي للبكسل.',
            'Could not reach Gemini Vision due to a network error. Please retry or use Local Offline Pixel Scan.',
          ),
        });
        return;
      }

      console.error('[BlueprintScan] Error:', msg);
      res.status(502).json({
        code: 'SCAN_FAILED',
        error: localize(
          language,
          'تعذّر إكمال تحليل المخطط حالياً. يمكنك الضغط على «إعادة الفحص الذكي» أو استخدام التحليل المحلي للبكسل.',
          'Unable to complete blueprint vision analysis right now. Please retry or use Local Offline Pixel Scan.',
        ),
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const disableHmr = process.env.DISABLE_HMR === 'true';
  const distDir = path.resolve(import.meta.dirname, 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`3D BUILDING STUDIO server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
