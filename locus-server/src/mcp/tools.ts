import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import * as schoolRepo from '../repositories/school.repository';
import * as classroomRepo from '../repositories/classroom.repository';
import * as competitorRepo from '../repositories/competitor.repository';
import {
  formatStudentCountLabel,
  normalizeClassroomStatus,
  normalizeCompetitorStyle,
  parseStudentCountFromText,
} from '../../../packages/shared/src/domain';
import { geocodeAddressGsi } from '../utils/geocode';
import { researchAndSaveSchoolStudents } from '../services/school-students.service';

const toText = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
});

const optionalNullableUrl = z
  .string()
  .trim()
  .url()
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));

const classroomStatusEnum = z.enum(['教室', '候補', '閉校']);
const competitorStatusEnum = z.enum(['ai_draft', 'active', 'closed', 'rejected']);

export const registerReadTools = (server: McpServer) => {
  server.tool(
    'search_schools',
    '小中高マスタをキーワード・都道府県・種別で検索します。',
    {
      q: z.string().optional().describe('学校名または住所の一部'),
      pref_code: z.string().length(2).optional().describe('都道府県コード (例: 40=福岡, 34=広島)'),
      limit: z.number().int().min(1).max(100).default(25),
    },
    async ({ q, pref_code, limit }) => {
      const schools = await schoolRepo.listSchools({
        q,
        prefs: pref_code ? [pref_code] : undefined,
        limit,
      });
      return toText({ count: schools.length, schools });
    },
  );

  server.tool(
    'list_classrooms',
    '登録されている当社教室（教室・候補・閉校）の一覧を取得します。statusやキーワードqで絞り込み可能。',
    {
      status: classroomStatusEnum.optional().describe('区分フィルタ（教室 | 候補 | 閉校）'),
      q: z.string().optional().describe('教室名・住所・メモの部分一致キーワード'),
    },
    async ({ status, q }) => {
      let classrooms = await classroomRepo.listClassrooms();
      if (status) {
        classrooms = classrooms.filter((c) => c.status === status);
      }
      if (q && q.trim()) {
        const needle = q.trim().toLowerCase();
        classrooms = classrooms.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            c.address.toLowerCase().includes(needle) ||
            c.memo.toLowerCase().includes(needle),
        );
      }
      return toText({ count: classrooms.length, classrooms });
    },
  );

  server.tool(
    'get_classroom',
    '指定したUUIDの教室詳細を取得します。',
    {
      id: z.string().uuid().describe('教室ID (UUID)'),
    },
    async ({ id }) => {
      const classroom = await classroomRepo.findClassroomById(id);
      if (!classroom) return toText({ found: false, error: 'Classroom not found' });
      return toText({ found: true, classroom });
    },
  );

  server.tool(
    'list_competitors',
    '登録されている他塾（競合）の一覧を取得します。status（ai_draft/active/closed/rejected）やキーワードqで絞り込み可。',
    {
      status: competitorStatusEnum.optional(),
      q: z.string().optional().describe('校舎名・ブランド・住所・メモの部分一致キーワード'),
    },
    async ({ status, q }) => {
      let competitors = await competitorRepo.listCompetitors(status);
      if (q && q.trim()) {
        const needle = q.trim().toLowerCase();
        competitors = competitors.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            c.brand.toLowerCase().includes(needle) ||
            c.address.toLowerCase().includes(needle) ||
            c.memo.toLowerCase().includes(needle),
        );
      }
      return toText({ count: competitors.length, competitors });
    },
  );

  server.tool(
    'get_competitor',
    '指定したUUIDの他塾（競合）詳細を取得します。',
    {
      id: z.string().uuid().describe('他塾ID (UUID)'),
    },
    async ({ id }) => {
      const competitor = await competitorRepo.findCompetitorById(id);
      if (!competitor) return toText({ found: false, error: 'Competitor not found' });
      return toText({ found: true, competitor });
    },
  );

  server.tool(
    'analyze_catchment',
    '指定した緯度・経度から半径内の小中高および他塾をPostGIS空間検索で集計します。',
    {
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      radius_meters: z.number().int().min(300).max(10000).default(2000),
    },
    async ({ lat, lng, radius_meters }) => {
      const [schools, competitors] = await Promise.all([
        schoolRepo.findSchoolsWithinRadius(lat, lng, radius_meters),
        competitorRepo.findCompetitorsWithinRadius(lat, lng, radius_meters),
      ]);
      return toText({
        radius_meters,
        school_count: schools.length,
        competitor_count: competitors.length,
        schools: schools.slice(0, 50),
        competitors,
      });
    },
  );
};

export const registerWriteTools = (server: McpServer) => {
  server.tool(
    'create_classroom',
    '当社教室（教室・候補・閉校）を新規登録します。lat/lng省略時はaddressから国土地理院APIで自動ジオコーディングします。',
    {
      name: z.string().trim().min(1).max(200).describe('教室名（例: 志木駅前校）'),
      status: z.string().optional().default('教室').describe('区分（教室 | 候補 | 閉校）'),
      address: z.string().trim().max(400).optional().default('').describe('住所'),
      memo: z.string().trim().max(2000).optional().default('').describe('メモ（ブロック/ユニット等）'),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      skip_if_exists: z
        .boolean()
        .optional()
        .default(false)
        .describe('同名の教室が既に存在する場合は重複作成せずスキップする'),
    },
    async (args) => {
      const name = args.name.trim();
      if (args.skip_if_exists) {
        const existing = await classroomRepo.findClassroomByName(name);
        if (existing) {
          return toText({
            success: true,
            skipped: true,
            reason: '同名の教室がすでに登録されています',
            existing,
          });
        }
      }

      let lat = args.lat;
      let lng = args.lng;
      const address = args.address.trim();
      if ((lat === undefined || lng === undefined) && address) {
        const geo = await geocodeAddressGsi(address);
        if (geo) {
          lat = geo.lat;
          lng = geo.lng;
        }
      }
      if (lat === undefined || lng === undefined) {
        return toText({ success: false, error: 'lat/lngまたは変換可能なaddressが必要です' });
      }

      const created = await classroomRepo.createClassroom({
        name,
        status: normalizeClassroomStatus(args.status),
        address,
        memo: args.memo.trim(),
        lat,
        lng,
      });
      return toText({ success: true, classroom: created });
    },
  );

  server.tool(
    'update_classroom',
    '指定したUUIDの当社教室情報（教室名・区分・住所・メモ・座標）を更新します。',
    {
      id: z.string().uuid().describe('教室ID (UUID)'),
      name: z.string().trim().min(1).max(200).optional(),
      status: classroomStatusEnum.optional().describe('区分（教室 | 候補 | 閉校）'),
      address: z.string().trim().max(400).optional(),
      memo: z.string().trim().max(2000).optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      regeocode: z
        .boolean()
        .optional()
        .default(false)
        .describe('address変更時にlat/lngを国土地理院APIで自動再計算する場合はtrue'),
    },
    async ({ id, regeocode, ...fields }) => {
      const patch: Record<string, unknown> = {};
      if (fields.name !== undefined) patch.name = fields.name.trim();
      if (fields.status !== undefined) patch.status = fields.status;
      if (fields.address !== undefined) patch.address = fields.address.trim();
      if (fields.memo !== undefined) patch.memo = fields.memo.trim();
      if (fields.lat !== undefined) patch.lat = fields.lat;
      if (fields.lng !== undefined) patch.lng = fields.lng;

      if (
        regeocode &&
        typeof patch.address === 'string' &&
        patch.address &&
        fields.lat === undefined &&
        fields.lng === undefined
      ) {
        const geo = await geocodeAddressGsi(patch.address);
        if (!geo) {
          return toText({ success: false, error: '住所から座標を再計算できませんでした' });
        }
        patch.lat = geo.lat;
        patch.lng = geo.lng;
      }

      if (Object.keys(patch).length === 0) {
        return toText({ success: false, error: '更新項目を1つ以上指定してください' });
      }

      const updated = await classroomRepo.updateClassroom(id, patch);
      if (!updated) return toText({ success: false, error: 'Classroom not found' });
      return toText({ success: true, classroom: updated });
    },
  );

  server.tool(
    'delete_classroom',
    '指定したUUIDの当社教室を削除します。',
    {
      id: z.string().uuid().describe('教室ID (UUID)'),
    },
    async ({ id }) => {
      const ok = await classroomRepo.deleteClassroom(id);
      if (!ok) return toText({ success: false, error: 'Classroom not found' });
      return toText({ success: true, deleted_id: id });
    },
  );

  server.tool(
    'create_competitor',
    '他塾（競合）を新規登録します（status指定可、デフォルトactive）。lat/lng省略時はaddressから自動ジオコーディングします。',
    {
      name: z.string().trim().min(1).max(200).describe('他塾の校舎名'),
      brand: z.string().trim().max(120).optional().default(''),
      style: z.string().optional().default('不明').describe('個別 | 集団 | 映像 | 併用 | 不明'),
      target_grades: z.array(z.string().trim().min(1)).optional().default([]),
      status: competitorStatusEnum.optional().default('active'),
      address: z.string().trim().max(400).optional().default(''),
      website_url: optionalNullableUrl,
      source_url: optionalNullableUrl,
      memo: z.string().trim().max(2000).optional().default(''),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      confidence: z.number().int().min(0).max(100).nullable().optional(),
      skip_if_duplicate: z
        .boolean()
        .optional()
        .default(true)
        .describe('近隣に同名・類似の他塾がある場合はスキップする'),
    },
    async (args) => {
      let lat = args.lat;
      let lng = args.lng;
      const address = args.address.trim();
      if ((lat === undefined || lng === undefined) && address) {
        const geo = await geocodeAddressGsi(address);
        if (geo) {
          lat = geo.lat;
          lng = geo.lng;
        }
      }
      if (lat === undefined || lng === undefined) {
        return toText({ success: false, error: 'lat/lngまたは変換可能なaddressが必要です' });
      }

      if (args.skip_if_duplicate) {
        const existing = await competitorRepo.findNearbyDuplicateCompetitor(args.name, lat, lng);
        if (existing) {
          return toText({
            success: true,
            skipped: true,
            reason: '近隣に同名・類似の他塾がすでに登録されています',
            existing,
          });
        }
      }

      const created = await competitorRepo.createCompetitor({
        name: args.name.trim(),
        brand: args.brand.trim(),
        style: normalizeCompetitorStyle(args.style),
        target_grades: args.target_grades,
        status: args.status,
        address,
        website_url: args.website_url ?? null,
        source_url: args.source_url ?? null,
        memo: args.memo.trim(),
        lat,
        lng,
        detected_by: 'mcp',
        confidence: args.confidence ?? null,
      });

      return toText({ success: true, competitor: created });
    },
  );

  server.tool(
    'upsert_competitor_draft',
    'AIエージェントが調査した他塾（競合）を「承認待ち(ai_draft)」としてLocusへ安全登録します。',
    {
      name: z.string().min(1).describe('他塾の校舎名'),
      brand: z.string().optional().default(''),
      style: z.string().optional().default('不明').describe('個別 | 集団 | 映像 | 併用 | 不明'),
      target_grades: z.array(z.string()).optional().default([]),
      address: z.string().optional().default(''),
      website_url: z.string().url().optional(),
      source_url: z.string().url().optional(),
      memo: z.string().optional().default(''),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      confidence: z.number().int().min(0).max(100).optional().default(80),
    },
    async (args) => {
      let lat = args.lat;
      let lng = args.lng;
      if ((lat === undefined || lng === undefined) && args.address) {
        const geo = await geocodeAddressGsi(args.address);
        if (geo) {
          lat = geo.lat;
          lng = geo.lng;
        }
      }
      if (lat === undefined || lng === undefined) {
        return toText({ success: false, error: 'lat/lngまたは変換可能なaddressが必要です' });
      }

      const existing = await competitorRepo.findNearbyDuplicateCompetitor(args.name, lat, lng);
      if (existing) {
        return toText({
          success: true,
          skipped: true,
          reason: '近隣に同名・類似の他塾がすでに登録されています',
          existing,
        });
      }

      const created = await competitorRepo.createCompetitor({
        name: args.name.trim(),
        brand: args.brand.trim(),
        style: normalizeCompetitorStyle(args.style),
        target_grades: args.target_grades,
        status: 'ai_draft',
        address: args.address.trim(),
        website_url: args.website_url ?? null,
        source_url: args.source_url ?? null,
        memo: args.memo.trim(),
        lat,
        lng,
        detected_by: 'mcp',
        confidence: args.confidence,
      });

      return toText({ success: true, competitor: created });
    },
  );

  server.tool(
    'update_competitor',
    '指定したUUIDの他塾（競合）情報を更新します。status変更（承認active/却下rejected/閉校closed）にも対応。',
    {
      id: z.string().uuid().describe('他塾ID (UUID)'),
      name: z.string().trim().min(1).max(200).optional(),
      brand: z.string().trim().max(120).optional(),
      style: z.string().optional().describe('個別 | 集団 | 映像 | 併用 | 不明'),
      target_grades: z.array(z.string().trim().min(1)).optional(),
      status: competitorStatusEnum.optional(),
      address: z.string().trim().max(400).optional(),
      website_url: optionalNullableUrl,
      source_url: optionalNullableUrl,
      memo: z.string().trim().max(2000).optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      confidence: z.number().int().min(0).max(100).nullable().optional(),
      regeocode: z
        .boolean()
        .optional()
        .default(false)
        .describe('address変更時にlat/lngを国土地理院APIで自動再計算する場合はtrue'),
    },
    async ({ id, regeocode, ...fields }) => {
      const patch: Record<string, unknown> = {};
      if (fields.name !== undefined) patch.name = fields.name.trim();
      if (fields.brand !== undefined) patch.brand = fields.brand.trim();
      if (fields.style !== undefined) patch.style = normalizeCompetitorStyle(fields.style);
      if (fields.target_grades !== undefined) patch.target_grades = fields.target_grades;
      if (fields.status !== undefined) patch.status = fields.status;
      if (fields.address !== undefined) patch.address = fields.address.trim();
      if (fields.website_url !== undefined) patch.website_url = fields.website_url;
      if (fields.source_url !== undefined) patch.source_url = fields.source_url;
      if (fields.memo !== undefined) patch.memo = fields.memo.trim();
      if (fields.lat !== undefined) patch.lat = fields.lat;
      if (fields.lng !== undefined) patch.lng = fields.lng;
      if (fields.confidence !== undefined) patch.confidence = fields.confidence;

      if (
        regeocode &&
        typeof patch.address === 'string' &&
        patch.address &&
        fields.lat === undefined &&
        fields.lng === undefined
      ) {
        const geo = await geocodeAddressGsi(patch.address);
        if (!geo) {
          return toText({ success: false, error: '住所から座標を再計算できませんでした' });
        }
        patch.lat = geo.lat;
        patch.lng = geo.lng;
      }

      if (Object.keys(patch).length === 0) {
        return toText({ success: false, error: '更新項目を1つ以上指定してください' });
      }

      const updated = await competitorRepo.updateCompetitor(id, patch);
      if (!updated) return toText({ success: false, error: 'Competitor not found' });
      return toText({ success: true, competitor: updated });
    },
  );

  server.tool(
    'delete_competitor',
    '指定したUUIDの他塾（競合）を削除します。',
    {
      id: z.string().uuid().describe('他塾ID (UUID)'),
    },
    async ({ id }) => {
      const ok = await competitorRepo.deleteCompetitor(id);
      if (!ok) return toText({ success: false, error: 'Competitor not found' });
      return toText({ success: true, deleted_id: id });
    },
  );

  server.tool(
    'update_school_note',
    '指定した学校IDにガッコム直接URL・直近生徒数（合計・年度）・メモを登録または更新します。',
    {
      school_id: z.string().min(1).describe('学校ID（例: 40:福岡市立大名小学校）'),
      gaccom_url: z.string().url().nullable().optional(),
      student_count: z
        .number()
        .int()
        .min(0)
        .max(100000)
        .nullable()
        .optional()
        .describe('直近の合計児童・生徒数（数値）'),
      student_count_year: z
        .number()
        .int()
        .min(1990)
        .max(2100)
        .nullable()
        .optional()
        .describe('調査年度（西暦4桁 例: 2025）'),
      student_count_source: z
        .string()
        .max(200)
        .nullable()
        .optional()
        .describe('出典（例: gaccom / mcp / manual）'),
      students_text: z.string().nullable().optional(),
      memo: z.string().optional(),
    },
    async ({
      school_id,
      gaccom_url,
      student_count,
      student_count_year,
      student_count_source,
      students_text,
      memo,
    }) => {
      const patch: schoolRepo.SchoolNotePatch = {
        gaccom_url,
        student_count,
        student_count_year,
        student_count_source,
        students_text,
        memo,
      };

      if (student_count !== undefined) {
        if (student_count !== null) {
          if (students_text === undefined) {
            patch.students_text = formatStudentCountLabel(student_count, student_count_year);
          }
          if (student_count_source === undefined) {
            patch.student_count_source = gaccom_url ? 'gaccom' : 'mcp';
          }
        } else {
          if (student_count_year === undefined) patch.student_count_year = null;
          if (student_count_source === undefined) patch.student_count_source = null;
        }
      } else if (students_text !== undefined) {
        const inferred = parseStudentCountFromText(students_text);
        if (inferred !== null) {
          patch.student_count = inferred;
          if (student_count_source === undefined) {
            patch.student_count_source = gaccom_url ? 'gaccom' : 'mcp';
          }
        }
      }

      const updated = await schoolRepo.updateSchoolNote(school_id, patch);
      if (!updated) return toText({ success: false, error: 'School not found' });
      return toText({ success: true, school: updated });
    },
  );

  server.tool(
    'research_school_students',
    '指定した学校IDについてガッコム（直接URLまたはAI検索）から直近の合計児童・生徒数を自動取得してDBへ保存します。',
    {
      school_id: z.string().min(1).describe('学校ID（例: 40:福岡市立大名小学校）'),
    },
    async ({ school_id }) => {
      const result = await researchAndSaveSchoolStudents(school_id);
      if (!result) return toText({ success: false, error: 'School not found' });
      return toText({ success: true, ...result });
    },
  );
};
