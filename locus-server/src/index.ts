import 'dotenv/config';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { cors } from 'hono/cors';
import * as schoolController from './controllers/school.controller';
import * as classroomController from './controllers/classroom.controller';
import * as competitorController from './controllers/competitor.controller';
import * as analyticsController from './controllers/analytics.controller';
import * as aiController from './controllers/ai.controller';
import { createMcpRouter } from './mcp/server';
import { timingSafeCompare } from './utils/security';
import { geocodeAddressGsi } from './utils/geocode';
import { ensureSchema } from './db/ensure-schema';

const app = new Hono();

const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (allowedOrigins.length > 0) {
  app.use(
    '/*',
    cors({
      origin: (origin) => (allowedOrigins.includes(origin) ? origin : ''),
      allowHeaders: [
        'Content-Type',
        'X-API-KEY',
        'Authorization',
        'Mcp-Session-Id',
        'MCP-Protocol-Version',
      ],
      exposeHeaders: ['Mcp-Session-Id'],
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    }),
  );
} else {
  app.use('/*', cors());
}

// API Key auth for /api/v1/*
app.use('/api/v1/*', async (c, next) => {
  const apiKey = c.req.header('X-API-KEY');
  const expectedKey = process.env.LOCUS_API_KEY;
  if (!timingSafeCompare(apiKey, expectedKey)) {
    console.warn('[Auth] Unauthorized API access attempt');
    return c.json({ success: false, error: 'Unauthorized' }, 401);
  }
  await next();
});

// Rate limit for /auth/verify (10 failures per 15 min per IP)
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_MAX_ATTEMPTS = 10;
const authBuckets = new Map<string, { count: number; resetAt: number }>();

const getClientIp = (c: { req: { header: (name: string) => string | undefined } }) => {
  const fwd = c.req.header('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return c.req.header('x-real-ip')?.trim() || 'unknown';
};

app.get('/health', (c) => c.json({ status: 'UP', service: 'locus-server', time: new Date() }));

app.post('/auth/verify', async (c) => {
  const now = Date.now();
  for (const [ip, bucket] of authBuckets.entries()) {
    if (now >= bucket.resetAt) authBuckets.delete(ip);
  }

  const clientIp = getClientIp(c);
  const existing = authBuckets.get(clientIp);
  if (existing && existing.count >= AUTH_MAX_ATTEMPTS && now < existing.resetAt) {
    c.header('Retry-After', String(Math.ceil((existing.resetAt - now) / 1000)));
    return c.json({ success: false, error: 'Too many failed attempts. Try again later.' }, 429);
  }

  let body: { password?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Invalid JSON payload' }, 400);
  }

  const inputPassword = typeof body?.password === 'string' ? body.password : undefined;
  const expectedPassword = process.env.LOCUS_PASSWORD;

  if (!timingSafeCompare(inputPassword, expectedPassword)) {
    authBuckets.set(clientIp, {
      count: (existing?.count || 0) + 1,
      resetAt: existing?.resetAt ?? now + AUTH_WINDOW_MS,
    });
    return c.json({ success: false, error: 'Invalid password' }, 401);
  }

  authBuckets.delete(clientIp);
  return c.json({ success: true });
});

// /api/v1 router
const api = new Hono();

// Schools
api.get('/schools', schoolController.getSchools);
api.patch('/schools/:id/note', schoolController.patchSchoolNote);
api.post('/schools/:id/research-students', schoolController.researchSchoolStudents);

// Classrooms
api.get('/classrooms', classroomController.getClassrooms);
api.post('/classrooms', classroomController.createClassroom);
api.patch('/classrooms/:id', classroomController.updateClassroom);
api.delete('/classrooms/:id', classroomController.deleteClassroom);
api.post('/classrooms/import', classroomController.importClassrooms);

// Competitors (他塾)
api.get('/competitors', competitorController.getCompetitors);
api.post('/competitors', competitorController.createCompetitor);
api.patch('/competitors/:id', competitorController.updateCompetitor);
api.post('/competitors/:id/approve', competitorController.approveCompetitor);
api.post('/competitors/:id/reject', competitorController.rejectCompetitor);
api.delete('/competitors/:id', competitorController.deleteCompetitor);

// Analytics (PostGIS)
api.get('/analytics/catchment', analyticsController.getCatchment);
api.get('/analytics/comparison', analyticsController.getComparison);

// AI Research
api.post('/ai/research-competitors', aiController.startResearchCompetitors);
api.get('/ai/jobs', aiController.getAiJobs);
api.get('/ai/jobs/:id', aiController.getAiJob);

// Geocode helper proxy
api.get('/geocode', async (c) => {
  const q = c.req.query('q') || '';
  const result = await geocodeAddressGsi(q);
  if (!result) return c.json({ found: false }, 404);
  return c.json({ found: true, ...result });
});

app.route('/api/v1', api);
app.route('/mcp', createMcpRouter());

const port = Number(process.env.PORT || 5685);

ensureSchema()
  .then(() => {
    console.log('[locus-server] database schema verified');
  })
  .catch((err) => {
    console.error('[locus-server] failed to verify database schema:', err);
  })
  .finally(() => {
    serve({ fetch: app.fetch, port }, (info) => {
      console.log(`[locus-server] listening on http://0.0.0.0:${info.port}`);
    });
  });
