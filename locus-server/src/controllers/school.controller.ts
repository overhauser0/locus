import type { Context } from 'hono';
import * as schoolRepo from '../repositories/school.repository';
import { schoolNotePatchSchema } from '../models/schemas';
import type { OwnerType, SchoolType } from '../../../packages/shared/src/domain';

export const getSchools = async (c: Context) => {
  const prefsRaw = c.req.query('prefs');
  const typesRaw = c.req.query('types');
  const ownersRaw = c.req.query('owners');
  const q = c.req.query('q');
  const limitRaw = c.req.query('limit');

  const schools = await schoolRepo.listSchools({
    prefs: prefsRaw ? prefsRaw.split(',').filter(Boolean) : undefined,
    types: typesRaw ? (typesRaw.split(',').filter(Boolean) as SchoolType[]) : undefined,
    owners: ownersRaw ? (ownersRaw.split(',').filter(Boolean) as OwnerType[]) : undefined,
    q: q || undefined,
    limit: limitRaw ? Number(limitRaw) : undefined,
  });

  return c.json({ schools });
};

export const patchSchoolNote = async (c: Context) => {
  const rawId = c.req.param('id');
  if (!rawId) return c.json({ error: 'Missing id' }, 400);
  const id = decodeURIComponent(rawId);
  const body = await c.req.json().catch(() => null);
  const parsed = schoolNotePatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }

  const updated = await schoolRepo.updateSchoolNote(id, parsed.data);
  if (!updated) {
    return c.json({ error: 'School not found' }, 404);
  }
  return c.json({ school: updated });
};
