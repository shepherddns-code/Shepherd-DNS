import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { logger } from './lib/logger.js';
import { authRoutes } from './routes/auth.js';
import {
  tenantRoutes,
  peopleRoutes,
  roomRoutes,
  profileRoutes,
  deviceRoutes,
  serviceRoutes,
  ruleRoutes,
  scheduleRoutes,
  modeRoutes,
  activityRoutes,
  reviewRoutes,
  adguardRoutes,
} from './routes/index.js';
import { reportsRoutes } from './routes/reports.js';
import { timeLimitRoutes } from './routes/time-limits.js';
import { pauseRoutes } from './routes/pauses.js';
import { dnsConfigRoutes } from './routes/dns-config.js';
import { getScheduler } from './services/scheduler/index.js';

const app = Fastify({
  logger: false, // We use pino directly
  trustProxy: true,
});

async function bootstrap() {
  // ── Security plugins ────────────────────────────────────────
  await app.register(helmet, {
    contentSecurityPolicy: false, // API-only, no HTML
  });

  await app.register(cors, {
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(','),
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  await app.register(rateLimit, {
    max: parseInt(process.env.RATE_LIMIT_MAX ?? '100'),
    timeWindow: parseInt(process.env.RATE_LIMIT_WINDOW_MS ?? '60000'),
    errorResponseBuilder: () => ({
      data: null,
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' },
    }),
  });

  // ── Health check (no auth required) ────────────────────────
  app.get('/health', async () => ({
    status: 'ok',
    version: process.env.npm_package_version ?? '1.0.0',
    timestamp: new Date().toISOString(),
  }));

  // ── API Routes ───────────────────────────────────────────────
  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(tenantRoutes, { prefix: '/api/tenant' });
  await app.register(peopleRoutes, { prefix: '/api/people' });
  await app.register(roomRoutes, { prefix: '/api/rooms' });
  await app.register(profileRoutes, { prefix: '/api/profiles' });
  await app.register(deviceRoutes, { prefix: '/api/devices' });
  await app.register(serviceRoutes, { prefix: '/api/services' });
  await app.register(ruleRoutes, { prefix: '/api/rules' });
  await app.register(scheduleRoutes, { prefix: '/api/schedules' });
  await app.register(modeRoutes, { prefix: '/api/modes' });
  await app.register(activityRoutes, { prefix: '/api/activity' });
  await app.register(reviewRoutes, { prefix: '/api/review' });
  await app.register(adguardRoutes, { prefix: '/api/adguard' });
  await app.register(reportsRoutes, { prefix: '/api/reports' });
  await app.register(timeLimitRoutes, { prefix: '/api/time-limits' });
  await app.register(pauseRoutes, { prefix: '/api/pauses' });
  await app.register(dnsConfigRoutes, { prefix: '/api/dns-config' });

  // ── Global error handler ────────────────────────────────────
  app.setErrorHandler((error, req, reply) => {
    logger.error({ err: error, url: req.url }, 'Unhandled error');
    reply.status(error.statusCode ?? 500).send({
      data: null,
      error: {
        code: error.code ?? 'INTERNAL_ERROR',
        message: process.env.NODE_ENV === 'production'
          ? 'An unexpected error occurred'
          : error.message,
      },
    });
  });

  // ── Start server ────────────────────────────────────────────
  const port = parseInt(process.env.PORT ?? '4000');
  const host = process.env.HOST ?? '0.0.0.0';

  await app.listen({ port, host });
  logger.info({ port, host }, 'ShepherdDNS backend started');

  // ── Start background scheduler ──────────────────────────────
  if (process.env.NODE_ENV !== 'test') {
    getScheduler().start();
    logger.info('Background scheduler started');
  }
}

// ── Graceful shutdown ───────────────────────────────────────────
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down');
  getScheduler().stop();
  await app.close();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down');
  getScheduler().stop();
  await app.close();
  process.exit(0);
});

bootstrap().catch(err => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
