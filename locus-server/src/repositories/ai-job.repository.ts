import { db } from '../db/client';
import type { AiResearchJobRow } from '../db/types';
import type { AiJobStatus } from '../../../packages/shared/src/domain';

export const createAiJob = async (input: {
  area_label: string;
  center_lat: number;
  center_lng: number;
  radius_meters: number;
  prompt_extra: string;
}): Promise<AiResearchJobRow> =>
  db
    .insertInto('ai_research_jobs')
    .values({
      ...input,
      status: 'queued',
      found_count: 0,
      inserted_count: 0,
      summary: '',
      error_message: null,
    })
    .returningAll()
    .executeTakeFirstOrThrow();

export const updateAiJob = async (
  id: string,
  patch: {
    status?: AiJobStatus;
    found_count?: number;
    inserted_count?: number;
    summary?: string;
    error_message?: string | null;
    finished_at?: Date | null;
  },
): Promise<AiResearchJobRow | undefined> =>
  db
    .updateTable('ai_research_jobs')
    .set(patch)
    .where('id', '=', id)
    .returningAll()
    .executeTakeFirst();

export const listAiJobs = async (limit = 20): Promise<AiResearchJobRow[]> =>
  db
    .selectFrom('ai_research_jobs')
    .selectAll()
    .orderBy('created_at', 'desc')
    .limit(limit)
    .execute();

export const findAiJobById = async (id: string): Promise<AiResearchJobRow | undefined> =>
  db.selectFrom('ai_research_jobs').selectAll().where('id', '=', id).executeTakeFirst();
