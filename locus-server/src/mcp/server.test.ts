import { describe, expect, it, afterEach } from 'vitest';
import { extractMcpApiKey, getExpectedMcpApiKey } from './auth';
import { isMcpWriteEnabled } from './server';
import { competitorCreateSchema, schoolNotePatchSchema } from '../models/schemas';

describe('locus-server MCP auth & Zod schemas', () => {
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
      memo: '重点校',
    });
    expect(note.gaccom_url).toBeNull();
  });
});
