import type { Context } from 'hono';
import * as classroomRepo from '../repositories/classroom.repository';
import {
  classroomCreateSchema,
  classroomImportSchema,
  classroomUpdateSchema,
} from '../models/schemas';
import { normalizeClassroomStatus } from '../../../packages/shared/src/domain';
import { geocodeAddressGsi } from '../utils/geocode';

export const getClassrooms = async (c: Context) => {
  const classrooms = await classroomRepo.listClassrooms();
  return c.json({ classrooms });
};

export const createClassroom = async (c: Context) => {
  const body = await c.req.json().catch(() => null);
  const parsed = classroomCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }
  const classroom = await classroomRepo.createClassroom(parsed.data);
  return c.json({ classroom }, 201);
};

export const updateClassroom = async (c: Context) => {
  const id = c.req.param('id');
  if (!id) return c.json({ error: 'Missing id' }, 400);
  const body = await c.req.json().catch(() => null);
  const parsed = classroomUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }
  const classroom = await classroomRepo.updateClassroom(id, parsed.data);
  if (!classroom) return c.json({ error: 'Classroom not found' }, 404);
  return c.json({ classroom });
};

export const deleteClassroom = async (c: Context) => {
  const id = c.req.param('id');
  if (!id) return c.json({ error: 'Missing id' }, 400);
  const ok = await classroomRepo.deleteClassroom(id);
  if (!ok) return c.json({ error: 'Classroom not found' }, 404);
  return c.json({ success: true });
};

export const importClassrooms = async (c: Context) => {
  const body = await c.req.json().catch(() => null);
  const parsed = classroomImportSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }

  const resolved = [];
  const failed: string[] = [];

  for (const item of parsed.data.items) {
    let lat = item.lat;
    let lng = item.lng;
    const address = (item.address || '').trim();

    if (typeof lat !== 'number' || typeof lng !== 'number') {
      if (!address) {
        failed.push(`${item.name}（住所・座標とも未入力）`);
        continue;
      }
      const geo = await geocodeAddressGsi(address);
      if (!geo) {
        failed.push(`${item.name}（住所変換失敗: ${address}）`);
        continue;
      }
      lat = geo.lat;
      lng = geo.lng;
      await new Promise((r) => setTimeout(r, 120));
    }

    resolved.push({
      name: item.name,
      status: normalizeClassroomStatus(item.status),
      address,
      memo: (item.memo || '').trim(),
      lat,
      lng,
    });
  }

  const inserted =
    parsed.data.mode === 'replace'
      ? await classroomRepo.replaceAllClassrooms(resolved)
      : await classroomRepo.insertManyClassrooms(resolved);

  return c.json({
    importedCount: inserted.length,
    failed,
    classrooms: await classroomRepo.listClassrooms(),
  });
};
