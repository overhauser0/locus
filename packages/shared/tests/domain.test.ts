import { describe, expect, it } from 'vitest';
import {
  buildGaccomSearchUrl,
  formatSchoolStudents,
  getEffectiveStudentCount,
  getGaccomLink,
  getGoogleMapsCoordUrl,
  normalizeClassroomStatus,
  normalizeCompetitorStyle,
  normalizeGaccomStudentsUrl,
  parseStudentCountFromText,
} from '../src/domain';
import { buildCsvWithBom, parseCsvText } from '../src/csv';
import { createSessionToken, verifySessionToken } from '../src/server/session';
import { isSafeProxyPath } from '../src/server/proxy';

describe('@locus/shared domain & security helpers', () => {
  it('normalizes classroom statuses including legacy labels', () => {
    expect(normalizeClassroomStatus('')).toBe('教室');
    expect(normalizeClassroomStatus('既存')).toBe('教室');
    expect(normalizeClassroomStatus('教室')).toBe('教室');
    expect(normalizeClassroomStatus('出店候補')).toBe('候補');
    expect(normalizeClassroomStatus('候補')).toBe('候補');
    expect(normalizeClassroomStatus('閉校')).toBe('閉校');
    expect(normalizeClassroomStatus('撤退')).toBe('閉校');
  });

  it('normalizes competitor styles', () => {
    expect(normalizeCompetitorStyle('個別指導')).toBe('個別');
    expect(normalizeCompetitorStyle('集団授業')).toBe('集団');
    expect(normalizeCompetitorStyle('個別・集団併用')).toBe('併用');
    expect(normalizeCompetitorStyle('映像授業')).toBe('映像');
    expect(normalizeCompetitorStyle('')).toBe('不明');
  });

  it('builds Gaccom links preferring direct URL and normalizes students.html safely', () => {
    const direct = getGaccomLink({
      name: '福岡市立大名小学校',
      address: '福岡県福岡市中央区大名1-1',
      pref_code: '40',
      gaccom_url: 'https://www.gaccom.jp/schools-12345/',
    });
    expect(direct).toEqual({ url: 'https://www.gaccom.jp/schools-12345/', isDirect: true });

    expect(normalizeGaccomStudentsUrl('https://www.gaccom.jp/schools-33645.html')).toBe(
      'https://www.gaccom.jp/schools-33645/students.html',
    );
    expect(normalizeGaccomStudentsUrl('https://gaccom.jp/schools-33645/')).toBe(
      'https://www.gaccom.jp/schools-33645/students.html',
    );
    expect(normalizeGaccomStudentsUrl('https://evil.example.com/schools-33645.html')).toBeNull();
    expect(normalizeGaccomStudentsUrl('https://www.gaccom.jp/search/p40/')).toBeNull();

    const search = buildGaccomSearchUrl('大名小学校', '福岡県福岡市中央区大名1-1', '40');
    expect(search).toContain('site%3Agaccom.jp');
    expect(getGoogleMapsCoordUrl(33.59, 130.42)).toBe(
      'https://www.google.com/maps/search/?api=1&query=33.59,130.42',
    );
  });

  it('parses and formats school student counts cleanly', () => {
    expect(parseStudentCountFromText('620名')).toBe(620);
    expect(parseStudentCountFromText('1,050人（2025年度）')).toBe(1050);
    expect(parseStudentCountFromText('６８２人')).toBe(682);
    expect(parseStudentCountFromText('不明')).toBeNull();

    expect(
      formatSchoolStudents({
        student_count: 1050,
        student_count_year: 2025,
        students_text: '古い文字列',
      }),
    ).toBe('1,050人（2025年度）');
    expect(
      getEffectiveStudentCount({
        student_count: null,
        students_text: '620名',
      }),
    ).toBe(620);
  });

  it('parses and builds UTF-8 BOM CSV cleanly', () => {
    const csv = buildCsvWithBom(['教室名', 'メモ'], [['博多教室', '駅チカ, "好立地"']]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const rows = parseCsvText(csv);
    expect(rows).toEqual([
      ['教室名', 'メモ'],
      ['博多教室', '駅チカ, "好立地"'],
    ]);
  });

  it('creates and verifies HMAC session tokens and safe proxy paths', () => {
    const secret = 'test-secret-key-at-least-32-chars-long';
    const token = createSessionToken('locus', secret, 3600, 1000);
    expect(verifySessionToken(token, 'locus', secret, 1500)).not.toBeNull();
    expect(verifySessionToken(token, 'locus', secret, 5000)).toBeNull();
    expect(verifySessionToken(token + 'x', 'locus', secret, 1500)).toBeNull();

    expect(isSafeProxyPath(['schools', '40:test'])).toBe(true);
    expect(isSafeProxyPath(['..', 'auth'])).toBe(false);
    expect(isSafeProxyPath(['schools%2F..'])).toBe(false);
  });
});
