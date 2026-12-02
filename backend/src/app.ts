import express from 'express';
import cors from 'cors';
import fs from 'fs';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import rateLimit from 'express-rate-limit';
import { env, isAllowedCorsOrigin } from './config/env';
import routes from './routes';
import { errorHandler } from './middleware/errorHandler';

function resolveFrontendDistDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'frontend/dist'),
    path.resolve(__dirname, '../../frontend/dist'),
    path.resolve(__dirname, '../../../frontend/dist'),
  ];
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || null;
}

const app = express();

app.set('trust proxy', 1);

// Disable strict CSP / COOP / upgrade-insecure-requests so self-hosted HTTP LAN installs
// work cleanly with local assets, Google Fonts, data: QR codes, and blob: PDF exports.
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: false,
    contentSecurityPolicy: false,
  })
);

app.use(
  cors({
    origin: (origin, callback) => callback(null, isAllowedCorsOrigin(origin)),
    credentials: true,
  })
);

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Serve uploaded device images, repair docs, and company logo
app.use('/uploads', express.static(env.UPLOAD_DIR));

// Rate-limit API traffic cleanly without penalizing frontend static bundle requests
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'production' ? 2000 : 10000,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'development',
  })
);

// API routes and explicit JSON 404 for unknown /api endpoints
app.use('/api', routes);
app.use('/api', (_req, res) => {
  res.status(404).json({ success: false, message: 'API route not found' });
});

const frontendDistDir = resolveFrontendDistDir();
const shouldServeFrontend =
  Boolean(frontendDistDir) && (env.NODE_ENV === 'production' || process.env.SERVE_FRONTEND === 'true');

if (shouldServeFrontend && frontendDistDir) {
  app.use(
    express.static(frontendDistDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/uploads') ||
      req.path.startsWith('/socket.io')
    ) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(path.join(frontendDistDir, 'index.html'));
  });
} else {
  app.get('/favicon.ico', (_req, res) => res.status(204).end());
  app.get('/', (_req, res) => {
    res.json({ success: true, message: 'Replacement Management System API', version: '1.0.0' });
  });
}

// 404 fallback
app.use((_req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

app.use(errorHandler);

export default app;
