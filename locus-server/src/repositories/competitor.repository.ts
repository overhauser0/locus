import { sql } from 'kysely';
import { db } from '../db/client';
import type { CompetitorRow, CompetitorUpdate, NewCompetitor } from '../db/types';
import type { CompetitorStatus } from '../../../packages/shared/src/domain';

export const listCompetitors = async (status?: CompetitorStatus): Promise<CompetitorRow[]> => {
  let qb = db.selectFrom('competitors').selectAll();
  if (status) {
    qb = qb.where('status', '=', status);
  } else {
    qb = qb.where('status', '!=', 'rejected');
  }
  return qb.orderBy('updated_at', 'desc').execute();
};

export const findCompetitorById = async (id: string): Promise<CompetitorRow | undefined> =>
  db.selectFrom('competitors').selectAll().where('id', '=', id).executeTakeFirst();

export const createCompetitor = async (data: NewCompetitor): Promise<CompetitorRow> =>
  db.insertInto('competitors').values(data).returningAll().executeTakeFirstOrThrow();

export const updateCompetitor = async (
  id: string,
  data: CompetitorUpdate,
): Promise<CompetitorRow | undefined> =>
  db
    .updateTable('competitors')
    .set({ ...data, updated_at: new Date() })
    .where('id', '=', id)
    .returningAll()
    .executeTakeFirst();

export const deleteCompetitor = async (id: string): Promise<boolean> => {
  const res = await db.deleteFrom('competitors').where('id', '=', id).executeTakeFirst();
  return Number(res.numDeletedRows) > 0;
};

export const findNearbyDuplicateCompetitor = async (
  name: string,
  lat: number,
  lng: number,
  radiusMeters = 250,
): Promise<CompetitorRow | undefined> => {
  const pointExpr = sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
  return db
    .selectFrom('competitors')
    .selectAll()
    .where('status', '!=', 'rejected')
    .where((eb) =>
      eb.or([
        eb('name', 'ilike', name.trim()),
        eb.and([
          sql<boolean>`ST_DWithin(geom, ${pointExpr}, ${radiusMeters})`,
          eb('name', 'ilike', `%${name.trim().slice(0, 6)}%`),
        ]),
      ]),
    )
    .executeTakeFirst();
};

export const findCompetitorsWithinRadius = async (
  lat: number,
  lng: number,
  radiusMeters: number,
) => {
  const pointExpr = sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
  return db
    .selectFrom('competitors')
    .selectAll()
    .select(sql<number>`ST_Distance(geom, ${pointExpr})`.as('distance_meters'))
    .where('status', 'in', ['active', 'ai_draft'])
    .where(sql<boolean>`ST_DWithin(geom, ${pointExpr}, ${radiusMeters})`)
    .orderBy('distance_meters', 'asc')
    .execute();
};
