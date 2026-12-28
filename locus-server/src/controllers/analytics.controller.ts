import type { Context } from 'hono';
import * as schoolRepo from '../repositories/school.repository';
import * as classroomRepo from '../repositories/classroom.repository';
import * as competitorRepo from '../repositories/competitor.repository';
import {
  getEffectiveStudentCount,
  haversineMeters,
  type ComparisonRow,
  type OwnerType,
} from '../../../packages/shared/src/domain';

export const getCatchment = async (c: Context) => {
  const lat = Number(c.req.query('lat'));
  const lng = Number(c.req.query('lng'));
  const radius = Number(c.req.query('radius') || '2000');
  const ownersRaw = c.req.query('owners');
  const owners = ownersRaw ? (ownersRaw.split(',').filter(Boolean) as OwnerType[]) : undefined;

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(radius)) {
    return c.json({ error: 'lat, lng, radius must be valid numbers' }, 400);
  }

  const [schools, competitors, classrooms] = await Promise.all([
    schoolRepo.findSchoolsWithinRadius(lat, lng, radius, owners),
    competitorRepo.findCompetitorsWithinRadius(lat, lng, radius),
    classroomRepo.listClassrooms(),
  ]);

  let nearestActive: { name: string; meters: number } | null = null;
  let nearestClosed: { name: string; meters: number } | null = null;
  for (const cls of classrooms) {
    const dist = haversineMeters(lat, lng, cls.lat, cls.lng);
    if (dist < 1) continue;
    if (cls.status === '教室' && (!nearestActive || dist < nearestActive.meters)) {
      nearestActive = { name: cls.name, meters: dist };
    }
    if (cls.status === '閉校' && (!nearestClosed || dist < nearestClosed.meters)) {
      nearestClosed = { name: cls.name, meters: dist };
    }
  }

  return c.json({
    radius_meters: radius,
    schools,
    competitors,
    nearest_classroom: nearestActive,
    nearest_closed: nearestClosed,
  });
};

export const getComparison = async (c: Context) => {
  const radius = Number(c.req.query('radius') || '2000');
  const ownersRaw = c.req.query('owners');
  const owners = ownersRaw ? (ownersRaw.split(',').filter(Boolean) as OwnerType[]) : undefined;

  if (!Number.isFinite(radius) || radius <= 0) {
    return c.json({ error: 'radius must be a positive number' }, 400);
  }

  const [classrooms, schools, competitors] = await Promise.all([
    classroomRepo.listClassrooms(),
    schoolRepo.listSchools({ owners }),
    competitorRepo.listCompetitors(),
  ]);

  const rows: ComparisonRow[] = classrooms.map((cls) => {
    const degLat = radius / 111000 + 0.01;
    const degLng = radius / (111000 * Math.cos((cls.lat * Math.PI) / 180)) + 0.01;

    let es = 0;
    let js = 0;
    let hs = 0;
    let other = 0;
    let pub = 0;
    let prv = 0;
    let nat = 0;
    let totalStudents = 0;
    let knownStudentSchools = 0;

    for (let i = 0; i < schools.length; i++) {
      const s = schools[i];
      if (Math.abs(s.lat - cls.lat) > degLat || Math.abs(s.lng - cls.lng) > degLng) continue;
      if (haversineMeters(cls.lat, cls.lng, s.lat, s.lng) <= radius) {
        if (s.school_type === 'es') es++;
        else if (s.school_type === 'js') js++;
        else if (s.school_type === 'hs') hs++;
        else other++;

        if (s.owner_type === 'pub') pub++;
        else if (s.owner_type === 'prv') prv++;
        else nat++;

        const cnt = getEffectiveStudentCount(s);
        if (cnt !== null) {
          totalStudents += cnt;
          knownStudentSchools++;
        }
      }
    }

    let compActive = 0;
    let compDraft = 0;
    for (let i = 0; i < competitors.length; i++) {
      const comp = competitors[i];
      if (Math.abs(comp.lat - cls.lat) > degLat || Math.abs(comp.lng - cls.lng) > degLng) continue;
      if (haversineMeters(cls.lat, cls.lng, comp.lat, comp.lng) <= radius) {
        if (comp.status === 'active') compActive++;
        else if (comp.status === 'ai_draft') compDraft++;
      }
    }

    let nearActName: string | null = null;
    let nearActMeters: number | null = null;
    let nearClsName: string | null = null;
    let nearClsMeters: number | null = null;

    for (const otherCls of classrooms) {
      if (otherCls.id === cls.id) continue;
      const dist = haversineMeters(cls.lat, cls.lng, otherCls.lat, otherCls.lng);
      if (otherCls.status === '教室' && (nearActMeters === null || dist < nearActMeters)) {
        nearActMeters = dist;
        nearActName = otherCls.name;
      }
      if (otherCls.status === '閉校' && (nearClsMeters === null || dist < nearClsMeters)) {
        nearClsMeters = dist;
        nearClsName = otherCls.name;
      }
    }

    return {
      id: cls.id,
      name: cls.name,
      status: cls.status,
      address: cls.address,
      memo: cls.memo,
      lat: cls.lat,
      lng: cls.lng,
      es,
      js,
      hs,
      other,
      total_schools: es + js + hs + other,
      total_students: totalStudents,
      known_student_schools: knownStudentSchools,
      pub,
      prv,
      nat,
      competitor_active: compActive,
      competitor_draft: compDraft,
      nearest_classroom_name: nearActName,
      nearest_classroom_meters: nearActMeters,
      nearest_closed_name: nearClsName,
      nearest_closed_meters: nearClsMeters,
    };
  });

  return c.json({ radius_meters: radius, rows });
};
