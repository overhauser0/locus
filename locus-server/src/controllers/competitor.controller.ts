import type { Context } from 'hono';
import * as competitorRepo from '../repositories/competitor.repository';
import { competitorCreateSchema, competitorUpdateSchema } from '../models/schemas';
import type { CompetitorStatus } from '../../../packages/shared/src/domain';

export const getCompetitors = async (c: Context) => {
  const status = c.req.query('status') as CompetitorStatus | undefined;
  const competitors = await competitorRepo.listCompetitors(status);
  return c.json({ competitors });
};

export const createCompetitor = async (c: Context) => {
  const body = await c.req.json().catch(() => null);
  const parsed = competitorCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }
  const competitor = await competitorRepo.createCompetitor({
    ...parsed.data,
    website_url: parsed.data.website_url ?? null,
    source_url: parsed.data.source_url ?? null,
    confidence: parsed.data.confidence ?? null,
  });
  return c.json({ competitor }, 201);
};

export const updateCompetitor = async (c: Context) => {
  const id = c.req.param('id');
  if (!id) return c.json({ error: 'Missing id' }, 400);
  const body = await c.req.json().catch(() => null);
  const parsed = competitorUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }
  const competitor = await competitorRepo.updateCompetitor(id, parsed.data);
  if (!competitor) return c.json({ error: 'Competitor not found' }, 404);
  return c.json({ competitor });
};

export const approveCompetitor = async (c: Context) => {
  const id = c.req.param('id');
  if (!id) return c.json({ error: 'Missing id' }, 400);
  const competitor = await competitorRepo.updateCompetitor(id, { status: 'active' });
  if (!competitor) return c.json({ error: 'Competitor not found' }, 404);
  return c.json({ competitor });
};

export const rejectCompetitor = async (c: Context) => {
  const id = c.req.param('id');
  if (!id) return c.json({ error: 'Missing id' }, 400);
  const competitor = await competitorRepo.updateCompetitor(id, { status: 'rejected' });
  if (!competitor) return c.json({ error: 'Competitor not found' }, 404);
  return c.json({ competitor });
};

export const deleteCompetitor = async (c: Context) => {
  const id = c.req.param('id');
  if (!id) return c.json({ error: 'Missing id' }, 400);
  const ok = await competitorRepo.deleteCompetitor(id);
  if (!ok) return c.json({ error: 'Competitor not found' }, 404);
  return c.json({ success: true });
};
