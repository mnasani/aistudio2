import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { UPLOADS_DIR, db, initializeDatabase } from './server/db.ts';
import { storeRouter } from './server/routes/store.ts';
import { authRouter } from './server/routes/auth.ts';
import { customerRouter } from './server/routes/customer.ts';
import { adminRouter } from './server/routes/admin.ts';
import { adminSupportRouter, publicSupportRouter } from './server/routes/support.ts';
import { attachSupportWebSocketServer } from './server/supportWs.ts';
import { attachAdminNotificationsWebSocketServer } from './server/adminNotifications.ts';
import { generateRobotsTxt, generateSitemapXml, injectSeoIntoHtml } from './server/seo.ts';

async function startServer() {
  initializeDatabase();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '25mb' }));

  // Dynamic SEO endpoints for search engine crawlers
  app.get('/robots.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(generateRobotsTxt(req));
  });

  app.get('/sitemap.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(generateSitemapXml(req));
  });

  // Serve user-uploaded product images with strict allowlist & path confinement
  app.get('/uploads/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-f0-9]{24}\.(jpg|png|webp)$/.test(filename)) {
      res.status(400).send('Invalid file name');
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  // Mount API routes
  app.use('/api/store', storeRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api/support', publicSupportRouter);
  app.use('/api/admin/support', adminSupportRouter);
  app.use('/api/admin', adminRouter);

  // Real SQLite readiness check for network & database health monitoring
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const row = db.prepare('SELECT 1 AS alive').get() as { alive?: number } | undefined;
      if (row && row.alive === 1) {
        res.json({
          ok: true,
          database: 'connected',
          checkedAt: new Date().toISOString(),
        });
        return;
      }
      res.status(503).json({
        ok: false,
        database: 'unreachable',
        code: 'DB_UNREACHABLE',
        error: 'تعذر التحقق من استجابة قاعدة البيانات المحلية',
      });
    } catch {
      res.status(503).json({
        ok: false,
        database: 'unreachable',
        code: 'DB_UNREACHABLE',
        error: 'تعذر الوصول إلى قاعدة البيانات المحلية حالياً',
      });
    }
  });

  // Catch unmatched API paths with clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'نقطة النهاية غير موجودة' });
  });

  // Structured JSON error handler so unexpected SQLite/server errors surface cleanly
  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      const isSqliteErr = code.startsWith('SQLITE_');
      res.status(isSqliteErr ? 503 : 500).json({
        error: isSqliteErr
          ? 'تعذر الوصول إلى قاعدة البيانات المحلية حالياً'
          : 'حدث خطأ غير متوقع في الخادم',
        code: isSqliteErr ? 'DB_UNREACHABLE' : 'SERVER_ERROR',
      });
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const withSeo = injectSeoIntoHtml(transformed, req);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(withSeo);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const template = fs.readFileSync(indexFile, 'utf-8');
        const withSeo = injectSeoIntoHtml(template, req);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(withSeo);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const httpServer = http.createServer(app);
  attachSupportWebSocketServer(httpServer);
  attachAdminNotificationsWebSocketServer(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Modana server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
