import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { db, pool } from '../db/client';
import { normalizeClassroomStatus, type OwnerType, type SchoolType } from '../../../packages/shared/src/domain';

/**
 * 既存の静的HTML版（既定: C:\piova\schoolmap\data）から
 * 小中高 7,174校・登録済み教室・学校メモ/ガッコムURLを PostgreSQL へ冪等インポートします。
 *
 * 実行例:
 *   DATABASE_URL=postgresql://locus:...@localhost:5684/locus npm run seed
 *   SEED_SOURCE_DIR=C:\piova\schoolmap\data npm run seed
 */
const SOURCE_DIR = process.env.SEED_SOURCE_DIR || String.raw`C:\piova\schoolmap\data`;

interface StaticWindow {
  SCHOOL_DATA?: [string, SchoolType, OwnerType, string, string, number, number, string?][];
  CLASSROOM_DATA?: Array<{
    name: string;
    status?: string;
    address?: string;
    memo?: string;
    lat: number;
    lng: number;
  }>;
  GACCOM_URL_OVERRIDES?: Record<string, string>;
  SCHOOL_NOTES?: Record<string, { gaccomUrl?: string; students?: string; memo?: string }>;
}

const loadStaticJs = (filename: string, win: StaticWindow) => {
  const full = path.join(SOURCE_DIR, filename);
  if (!fs.existsSync(full)) {
    console.warn(`[Seed] Skip missing file: ${full}`);
    return;
  }
  const code = fs.readFileSync(full, 'utf8');
  new Function('window', code)(win);
};

async function main() {
  console.log(`[Seed] Loading static data from: ${SOURCE_DIR}`);
  const win: StaticWindow = {};
  loadStaticJs('schools.js', win);
  loadStaticJs('classrooms.js', win);
  loadStaticJs('gaccom_overrides.js', win);

  const rawSchools = win.SCHOOL_DATA || [];
  const urlOverrides = win.GACCOM_URL_OVERRIDES || {};
  const schoolNotes = win.SCHOOL_NOTES || {};

  // 1. Upsert Schools in chunks of 500
  const seenIds = new Map<string, number>();
  const schoolRows = rawSchools.map((r) => {
    const [pref, type, owner, name, address, lat, lng, inlineUrl] = r;
    const baseKey = `${pref}:${name}`;
    const count = seenIds.get(baseKey) || 0;
    seenIds.set(baseKey, count + 1);
    const id = count === 0 ? baseKey : `${baseKey}#${count + 1}`;

    const note = schoolNotes[baseKey] || schoolNotes[name];
    const gaccomUrl =
      note?.gaccomUrl || urlOverrides[baseKey] || urlOverrides[name] || inlineUrl || null;

    return {
      id,
      pref_code: pref,
      school_type: type,
      owner_type: owner,
      name,
      address: address || '',
      lat: Number(lat),
      lng: Number(lng),
      gaccom_url: gaccomUrl,
      students_text: note?.students || null,
      memo: note?.memo || '',
    };
  });

  console.log(`[Seed] Upserting ${schoolRows.length} schools...`);
  const CHUNK = 500;
  for (let i = 0; i < schoolRows.length; i += CHUNK) {
    const slice = schoolRows.slice(i, i + CHUNK);
    await db
      .insertInto('schools')
      .values(slice)
      .onConflict((oc) =>
        oc.column('id').doUpdateSet((eb) => ({
          address: eb.ref('excluded.address'),
          lat: eb.ref('excluded.lat'),
          lng: eb.ref('excluded.lng'),
          gaccom_url: eb.fn.coalesce(eb.ref('schools.gaccom_url'), eb.ref('excluded.gaccom_url')),
          updated_at: new Date(),
        })),
      )
      .execute();
  }
  console.log(`[Seed] Schools done.`);

  // 2. Seed Classrooms only when table is empty (or SEED_REPLACE_CLASSROOMS=true)
  const existingClassrooms = await db.selectFrom('classrooms').select('id').execute();
  const rawClassrooms = win.CLASSROOM_DATA || [];

  if (existingClassrooms.length === 0 || process.env.SEED_REPLACE_CLASSROOMS === 'true') {
    if (process.env.SEED_REPLACE_CLASSROOMS === 'true') {
      await db.deleteFrom('classrooms').execute();
    }
    const valid = rawClassrooms
      .filter((c) => c.name && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng)))
      .map((c) => ({
        name: c.name.trim(),
        status: normalizeClassroomStatus(c.status),
        address: (c.address || '').trim(),
        memo: (c.memo || '').trim(),
        lat: Number(c.lat),
        lng: Number(c.lng),
      }));
    if (valid.length > 0) {
      await db.insertInto('classrooms').values(valid).execute();
    }
    console.log(`[Seed] Inserted ${valid.length} classrooms.`);
  } else {
    console.log(
      `[Seed] Skipped classrooms (${existingClassrooms.length} already in DB; set SEED_REPLACE_CLASSROOMS=true to overwrite).`,
    );
  }
}

main()
  .then(async () => {
    await pool.end();
    console.log('[Seed] Completed successfully.');
  })
  .catch(async (err) => {
    console.error('[Seed] Failed:', err);
    await pool.end();
    process.exit(1);
  });
