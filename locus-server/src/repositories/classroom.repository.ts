import { db } from '../db/client';
import type { ClassroomRow, ClassroomUpdate, NewClassroom } from '../db/types';

export const listClassrooms = async (): Promise<ClassroomRow[]> =>
  db.selectFrom('classrooms').selectAll().orderBy('created_at', 'asc').execute();

export const findClassroomById = async (id: string): Promise<ClassroomRow | undefined> =>
  db.selectFrom('classrooms').selectAll().where('id', '=', id).executeTakeFirst();

export const findClassroomByName = async (name: string): Promise<ClassroomRow | undefined> =>
  db.selectFrom('classrooms').selectAll().where('name', 'ilike', name.trim()).executeTakeFirst();

export const createClassroom = async (data: NewClassroom): Promise<ClassroomRow> =>
  db.insertInto('classrooms').values(data).returningAll().executeTakeFirstOrThrow();

export const updateClassroom = async (
  id: string,
  data: ClassroomUpdate,
): Promise<ClassroomRow | undefined> =>
  db
    .updateTable('classrooms')
    .set({ ...data, updated_at: new Date() })
    .where('id', '=', id)
    .returningAll()
    .executeTakeFirst();

export const deleteClassroom = async (id: string): Promise<boolean> => {
  const res = await db.deleteFrom('classrooms').where('id', '=', id).executeTakeFirst();
  return Number(res.numDeletedRows) > 0;
};

export const replaceAllClassrooms = async (items: NewClassroom[]): Promise<ClassroomRow[]> =>
  db.transaction().execute(async (trx) => {
    await trx.deleteFrom('classrooms').execute();
    if (items.length === 0) return [];
    return trx.insertInto('classrooms').values(items).returningAll().execute();
  });

export const insertManyClassrooms = async (items: NewClassroom[]): Promise<ClassroomRow[]> => {
  if (items.length === 0) return [];
  return db.insertInto('classrooms').values(items).returningAll().execute();
};
