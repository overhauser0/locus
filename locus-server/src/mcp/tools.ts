import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import * as schoolRepo from '../repositories/school.repository';
import * as classroomRepo from '../repositories/classroom.repository';
import * as competitorRepo from '../repositories/competitor.repository';
import { normalizeCompetitorStyle } from '../../../packages/shared/src/domain';
import { geocodeAddressGsi } from '../utils/geocode';

const toText = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
});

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
    '登録されている当社教室（教室・候補・閉店）の一覧を取得します。',
    {},
    async () => {
      const classrooms = await classroomRepo.listClassrooms();
      return toText({ count: classrooms.length, classrooms });
    },
  );

  server.tool(
    'list_competitors',
    '登録されている他塾（競合）の一覧を取得します。statusでai_draft(承認待ち)/active/closed絞り込み可。',
    {
      status: z.enum(['ai_draft', 'active', 'closed']).optional(),
    },
    async ({ status }) => {
      const competitors = await competitorRepo.listCompetitors(status);
      return toText({ count: competitors.length, competitors });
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
    'update_school_note',
    '指定した学校IDにガッコム直接URL・児童生徒数・メモを登録または更新します。',
    {
      school_id: z.string().min(1).describe('学校ID（例: 40:福岡市立大名小学校）'),
      gaccom_url: z.string().url().nullable().optional(),
      students_text: z.string().nullable().optional(),
      memo: z.string().optional(),
    },
    async ({ school_id, gaccom_url, students_text, memo }) => {
      const updated = await schoolRepo.updateSchoolNote(school_id, {
        gaccom_url,
        students_text,
        memo,
      });
      if (!updated) return toText({ success: false, error: 'School not found' });
      return toText({ success: true, school: updated });
    },
  );
};
