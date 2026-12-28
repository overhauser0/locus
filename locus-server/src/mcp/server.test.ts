import { describe, expect, it, afterEach } from 'vitest';
import { extractMcpApiKey, getExpectedMcpApiKey } from './auth';
import { createMcpRouter, isMcpWriteEnabled } from './server';
import { competitorCreateSchema, schoolNotePatchSchema } from '../models/schemas';
import { parseGaccomStudentsHtml } from '../services/school-students.service';

describe('locus-server MCP auth, Zod schemas & Gaccom parser', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('extracts bearer token or X-API-KEY header', () => {
    expect(
      extractMcpApiKey((k) => (k === 'Authorization' ? 'Bearer secret-token' : undefined)),
    ).toBe('secret-token');
    expect(
      extractMcpApiKey((k) => (k === 'X-API-KEY' ? 'header-key' : undefined)),
    ).toBe('header-key');
  });

  it('falls back MCP_API_KEY to LOCUS_API_KEY and defaults MCP_ALLOW_WRITE to false', () => {
    delete process.env.MCP_API_KEY;
    process.env.LOCUS_API_KEY = 'fallback-key';
    expect(getExpectedMcpApiKey()).toBe('fallback-key');

    process.env.MCP_API_KEY = 'dedicated-mcp-key';
    expect(getExpectedMcpApiKey()).toBe('dedicated-mcp-key');

    delete process.env.MCP_ALLOW_WRITE;
    expect(isMcpWriteEnabled()).toBe(false);
    process.env.MCP_ALLOW_WRITE = 'true';
    expect(isMcpWriteEnabled()).toBe(true);
  });

  it('exposes read-only tools by default and full CRUD tools when MCP_ALLOW_WRITE=true', async () => {
    process.env.MCP_API_KEY = 'test-secret';
    const router = createMcpRouter();

    const listTools = async () => {
      const res = await router.request('/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: 'Bearer test-secret',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { result?: { tools?: Array<{ name: string }> } };
      return (body.result?.tools ?? []).map((t) => t.name);
    };

    delete process.env.MCP_ALLOW_WRITE;
    const readOnlyTools = await listTools();
    expect(readOnlyTools).toEqual(
      expect.arrayContaining([
        'search_schools',
        'list_classrooms',
        'get_classroom',
        'list_competitors',
        'get_competitor',
        'analyze_catchment',
      ]),
    );
    expect(readOnlyTools).not.toContain('create_classroom');
    expect(readOnlyTools).not.toContain('delete_classroom');

    process.env.MCP_ALLOW_WRITE = 'true';
    const allTools = await listTools();
    expect(allTools).toEqual(
      expect.arrayContaining([
        'search_schools',
        'list_classrooms',
        'get_classroom',
        'create_classroom',
        'update_classroom',
        'delete_classroom',
        'list_competitors',
        'get_competitor',
        'create_competitor',
        'upsert_competitor_draft',
        'update_competitor',
        'delete_competitor',
        'analyze_catchment',
        'update_school_note',
        'research_school_students',
      ]),
    );
  });

  it('validates competitor and school note payloads cleanly', () => {
    const comp = competitorCreateSchema.parse({
      name: '明光義塾 博多駅前教室',
      brand: '明光義塾',
      style: '個別',
      lat: 33.59,
      lng: 130.42,
    });
    expect(comp.status).toBe('active');

    const note = schoolNotePatchSchema.parse({
      gaccom_url: '',
      students_text: '620名',
      student_count: 620,
      student_count_year: 2025,
      student_count_source: 'gaccom',
      memo: '重点校',
    });
    expect(note.gaccom_url).toBeNull();
    expect(note.student_count).toBe(620);
    expect(note.student_count_year).toBe(2025);
  });

  it('parses latest total student count and survey year from Gaccom students HTML', () => {
    const widgetHtml = `
      <html>
        <head><title>舞鶴小学校(福岡県福岡市中央区) - 学年別の児童生徒数・学級数 | ガッコム</title></head>
        <body>
          <li>※&nbsp;福岡市立舞鶴小学校の児童生徒情報の調査年度は【2025年5月1日】です。</li>
          <div>
            <p class="countupNum" data-end-num="886">&nbsp;</p>
            <p class="graph_value_name">学校全体</p>
            <p class="graph_value_name">児童数</p>
            <p class="graph_value_name">【2025年度】</p>
          </div>
        </body>
      </html>
    `;
    const parsedWidget = parseGaccomStudentsHtml(widgetHtml);
    expect(parsedWidget.student_count).toBe(886);
    expect(parsedWidget.student_count_year).toBe(2025);
    expect(parsedWidget.page_title).toContain('舞鶴小学校');

    const tableHtml = `
      <html>
        <head><title>大名小学校(福岡県福岡市中央区) - 学年別の児童生徒数・学級数 | ガッコム</title></head>
        <body>
          <p>福岡市立大名小学校の児童生徒情報の調査年度は【2025年5月1日】です。</p>
          <table>
            <tr><th></th><th>児童数</th><th>学級規模</th></tr>
            <tr><th>学校全体</th><td>1,050人</td><td></td></tr>
            <tr><th>通常学級</th><td>1,046人</td><td>37.4人</td></tr>
          </table>
        </body>
      </html>
    `;
    const parsedTable = parseGaccomStudentsHtml(tableHtml);
    expect(parsedTable.student_count).toBe(1050);
    expect(parsedTable.student_count_year).toBe(2025);
  });
});
