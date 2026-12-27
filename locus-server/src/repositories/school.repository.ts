import { sql } from 'kysely';
import { db } from '../db/client';
import type { SchoolRow } from '../db/types';
import type { OwnerType, SchoolType } from '../../../packages/shared/src/domain';

export interface SchoolFilterQuery {
  prefs?: string[];
  types?: SchoolType[];
  owners?: OwnerType[];
  q?: string;
  limit?: number;
}

export const listSchools = async (filter: SchoolFilterQuery = {}): Promise<SchoolRow[]> => {
  let qb = db.selectFrom('schools').selectAll();

  if (filter.prefs && filter.prefs.length > 0) {
    qb = qb.where('pref_code', 'in', filter.prefs);
  }
  if (filter.types && filter.types.length > 0) {
    qb = qb.where('school_type', 'in', filter.types);
  }
  if (filter.owners && filter.owners.length > 0) {
    qb = qb.where('owner_type', 'in', filter.owners);
  }
  if (filter.q && filter.q.trim()) {
    const pattern = `%${filter.q.trim()}%`;
    qb = qb.where((eb) =>
      eb.or([eb('name', 'ilike', pattern), eb('address', 'ilike', pattern)]),
    );
  }
  if (filter.limit && filter.limit > 0) {
    qb = qb.limit(filter.limit);
  }

  return qb.execute();
};

export const findSchoolById = async (id: string): Promise<SchoolRow | undefined> =>
  db.selectFrom('schools').selectAll().where('id', '=', id).executeTakeFirst();

export interface SchoolNotePatch {
  gaccom_url?: string | null;
  students_text?: string | null;
  student_count?: number | null;
  student_count_year?: number | null;
  student_count_source?: string | null;
  student_count_updated_at?: Date | null;
  memo?: string;
}

export const updateSchoolNote = async (
  id: string,
  patch: SchoolNotePatch,
): Promise<SchoolRow | undefined> => {
  const updateObj: Record<string, unknown> = { updated_at: new Date() };
  if (patch.gaccom_url !== undefined) updateObj.gaccom_url = patch.gaccom_url;
  if (patch.students_text !== undefined) updateObj.students_text = patch.students_text;
  if (patch.student_count !== undefined) updateObj.student_count = patch.student_count;
  if (patch.student_count_year !== undefined) {
    updateObj.student_count_year = patch.student_count_year;
  }
  if (patch.student_count_source !== undefined) {
    updateObj.student_count_source = patch.student_count_source;
  }
  if (patch.student_count_updated_at !== undefined) {
    updateObj.student_count_updated_at = patch.student_count_updated_at;
  } else if (patch.student_count !== undefined) {
    updateObj.student_count_updated_at = patch.student_count === null ? null : new Date();
  }
  if (patch.memo !== undefined) updateObj.memo = patch.memo;

  return db
    .updateTable('schools')
    .set(updateObj)
    .where('id', '=', id)
    .returningAll()
    .executeTakeFirst();
};

export const findSchoolsWithinRadius = async (
  lat: number,
  lng: number,
  radiusMeters: number,
  owners?: OwnerType[],
) => {
  const pointExpr = sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
  let qb = db
    .selectFrom('schools')
    .selectAll()
    .select(sql<number>`ST_Distance(geom, ${pointExpr})`.as('distance_meters'))
    .where(sql<boolean>`ST_DWithin(geom, ${pointExpr}, ${radiusMeters})`);

  if (owners && owners.length > 0) {
    qb = qb.where('owner_type', 'in', owners);
  }

  return qb.orderBy('distance_meters', 'asc').execute();
};
