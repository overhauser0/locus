import type { Context } from 'hono';
import { aiResearchRequestSchema } from '../models/schemas';
import * as aiJobRepo from '../repositories/ai-job.repository';
import { runCompetitorResearchJob } from '../services/ai-research.service';

export const startResearchCompetitors = async (c: Context) => {
  const body = await c.req.json().catch(() => null);
  const parsed = aiResearchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }

  const job = await aiJobRepo.createAiJob(parsed.data);

  // Fire-and-forget inside Docker server (no serverless timeout)
  void runCompetitorResearchJob(job.id);

  return c.json({ job }, 202);
};

export const getAiJobs = async (c: Context) => {
  const jobs = await aiJobRepo.listAiJobs(25);
  return c.json({ jobs });
};

export const getAiJob = async (c: Context) => {
  const id = c.req.param('id');
  if (!id) return c.json({ error: 'Missing id' }, 400);
  const job = await aiJobRepo.findAiJobById(id);
  if (!job) return c.json({ error: 'Job not found' }, 404);
  return c.json({ job });
};
