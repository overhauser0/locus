import type { Context } from 'hono';
import * as schoolRepo from '../repositories/school.repository';
import { schoolNotePatchSchema } from '../models/schemas';
import {
  formatStudentCountLabel,
  parseStudentCountFromText,
  type OwnerType,
  type SchoolType,
} from '../../../packages/shared/src/domain';
import { researchAndSaveSchoolStudents } from '../services/school-students.service';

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

  const data = { ...parsed.data };
  if (data.student_count !== undefined) {
    if (data.student_count !== null) {
      if (data.students_text === undefined) {
        data.students_text = formatStudentCountLabel(data.student_count, data.student_count_year);
      }
      if (data.student_count_source === undefined) {
        data.student_count_source = 'manual';
      }
    } else {
      if (data.student_count_year === undefined) data.student_count_year = null;
      if (data.student_count_source === undefined) data.student_count_source = null;
    }
  } else if (data.students_text !== undefined) {
    const inferred = parseStudentCountFromText(data.students_text);
    if (inferred !== null) {
      data.student_count = inferred;
      if (data.student_count_source === undefined) data.student_count_source = 'manual';
    } else if (data.students_text === null) {
      data.student_count = null;
      data.student_count_year = null;
      data.student_count_source = null;
    }
  }

  const updated = await schoolRepo.updateSchoolNote(id, data);
  if (!updated) {
    return c.json({ error: 'School not found' }, 404);
  }
  return c.json({ school: updated });
};

export const researchSchoolStudents = async (c: Context) => {
  const rawId = c.req.param('id');
  if (!rawId) return c.json({ error: 'Missing id' }, 400);
  const id = decodeURIComponent(rawId);

  try {
    const result = await researchAndSaveSchoolStudents(id);
    if (!result) {
      return c.json({ error: 'School not found' }, 404);
    }
    return c.json(result);
  } catch (err) {
    console.error('[SchoolController] researchSchoolStudents failed:', err);
    return c.json(
      { error: err instanceof Error ? err.message : '生徒数の取得に失敗しました' },
      500,
    );
  }
};
