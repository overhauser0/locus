import { GoogleGenerativeAI } from '@google/generative-ai';
import { z } from 'zod';
import {
  formatStudentCountLabel,
  isGaccomHost,
  normalizeGaccomStudentsUrl,
  OWNER_LABELS,
  PREF_META,
  SCHOOL_TYPE_META,
} from '../../../packages/shared/src/domain';
import type { SchoolRow } from '../db/types';
import * as schoolRepo from '../repositories/school.repository';

export interface ParsedGaccomStudents {
  student_count: number | null;
  student_count_year: number | null;
  page_title: string | null;
}

export interface ResearchSchoolStudentsResult {
  found: boolean;
  school: SchoolRow;
  student_count: number | null;
  student_count_year: number | null;
  gaccom_url: string | null;
  method: 'gaccom_direct' | 'gemini_verified' | 'gemini_search' | 'none';
  message: string;
}

const geminiStudentResponseSchema = z.object({
  found: z.boolean().default(false),
  student_count: z.number().int().min(0).max(100000).nullable().optional(),
  student_count_year: z.number().int().min(1990).max(2100).nullable().optional(),
  gaccom_url: z.string().trim().nullable().optional(),
  reason: z.string().trim().optional().default(''),
});

const toHalfWidthDigits = (input: string): string =>
  input.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

const stripHtmlTags = (html: string): string =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Pure parser for Gaccom's `/schools-<id>/students.html` HTML.
 * Extracts the latest survey year and school-wide total student count ("学校全体").
 */
export const parseGaccomStudentsHtml = (html: string): ParsedGaccomStudents => {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? stripHtmlTags(titleMatch[1]) : null;

  const plainText = toHalfWidthDigits(stripHtmlTags(html));

  // Extract latest survey year, preferring explicit survey date phrases
  let year: number | null = null;
  const surveyDateMatch =
    plainText.match(/調査年度(?:は)?[【\[]?\s*(20\d{2})\s*年/) ||
    plainText.match(/【\s*(20\d{2})\s*年度\s*】/) ||
    plainText.match(/(20\d{2})\s*年\s*5\s*月\s*1\s*日/) ||
    plainText.match(/(20\d{2})\s*年度/);
  if (surveyDateMatch) {
    const parsedYear = Number(surveyDateMatch[1]);
    if (parsedYear >= 1990 && parsedYear <= 2100) {
      year = parsedYear;
    }
  }

  let studentCount: number | null = null;

  // Pattern 1 (Live Gaccom markup): count-up widget with data-end-num followed by 学校全体 + 児童数/生徒数
  const widgetMatch = html.match(
    /data-end-num=["'](\d[\d,]*)["'][^>]*>[\s\S]{0,200}?>\s*学校全体\s*<[\s\S]{0,120}?>\s*(?:児童数|生徒数|児童生徒数)\s*<(?:[\s\S]{0,120}?【\s*(20\d{2})\s*年度\s*】)?/i,
  );
  if (widgetMatch) {
    const n = Number(widgetMatch[1].replace(/,/g, ''));
    if (Number.isInteger(n) && n >= 0 && n <= 100000) {
      studentCount = n;
    }
    if (widgetMatch[2]) {
      const widgetYear = Number(widgetMatch[2]);
      if (widgetYear >= 1990 && widgetYear <= 2100) {
        year = widgetYear;
      }
    }
  }

  // Pattern 2: Table row fallback (<tr><th>学校全体</th><td>1,050人</td></tr>)
  if (studentCount === null) {
    const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRegex.exec(html)) !== null) {
      const rowText = toHalfWidthDigits(stripHtmlTags(rowMatch[1]));
      if (!/(?:学校全体|全校|全体|合計)/.test(rowText)) continue;
      if (/学級数/.test(rowText) && !/(?:児童数|生徒数|\d+人)/.test(rowText)) continue;
      const countMatch = rowText.match(
        /(?:学校全体|全校|全体|合計)[^\d]{0,20}(\d[\d,]{0,5})\s*(?:人|名)/,
      );
      if (countMatch) {
        const n = Number(countMatch[1].replace(/,/g, ''));
        if (Number.isInteger(n) && n >= 0 && n <= 100000) {
          studentCount = n;
          break;
        }
      }
    }
  }

  // Pattern 3: Flattened text fallback
  if (studentCount === null) {
    const fallbackMatch = plainText.match(
      /(?:学校全体|全校(?:児童|生徒)?数?|児童生徒数(?:合計)?)\s*[:：]?\s*(\d[\d,]{0,5})\s*(?:人|名)/,
    );
    if (fallbackMatch) {
      const n = Number(fallbackMatch[1].replace(/,/g, ''));
      if (Number.isInteger(n) && n >= 0 && n <= 100000) {
        studentCount = n;
      }
    }
  }

  return {
    student_count: studentCount,
    student_count_year: year,
    page_title: pageTitle,
  };
};

/**
 * Fetches a single Gaccom `/schools-<id>/students.html` page safely (strictly restricted to gaccom.jp).
 */
export const fetchGaccomStudentsDirect = async (
  rawUrl: string,
): Promise<{ url: string; parsed: ParsedGaccomStudents } | null> => {
  const studentsUrl = normalizeGaccomStudentsUrl(rawUrl);
  if (!studentsUrl) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(studentsUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'LocusSchoolInfoBot/1.0 (+https://github.com/overhauser0/locus)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ja,en;q=0.8',
      },
      signal: controller.signal,
    });

    if (!res.ok) return null;

    // Verify final URL after redirects is still gaccom.jp
    try {
      const finalUrl = new URL(res.url || studentsUrl);
      if (!isGaccomHost(finalUrl.hostname)) return null;
    } catch {
      return null;
    }

    const html = await res.text();
    return {
      url: studentsUrl,
      parsed: parseGaccomStudentsHtml(html),
    };
  } catch (err) {
    console.warn('[SchoolStudents] Direct Gaccom fetch failed:', err);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const extractJsonPayload = (raw: string): unknown => {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1) {
    throw new Error('AIの応答からJSONを抽出できませんでした');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
};

const researchWithGemini = async (
  school: SchoolRow,
): Promise<z.infer<typeof geminiStudentResponseSchema> | null> => {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) return null;

  const modelName = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const genAI = new GoogleGenerativeAI(geminiKey);
  const model = genAI.getGenerativeModel({
    model: modelName,
    tools: [{ googleSearch: {} } as never],
  });

  const prefName = PREF_META[school.pref_code]?.name || '';
  const typeLabel = SCHOOL_TYPE_META[school.school_type]?.label || school.school_type;
  const ownerLabel = OWNER_LABELS[school.owner_type] || school.owner_type;

  const prompt = `あなたは日本の学校データ調査アシスタントです。
以下の学校について、ガッコム（gaccom.jp）の児童生徒数ページ（/schools-XXXXX/students.html 等）から「直近年度の学校全体の児童数または生徒数（合計人数）」を調べてください。

対象校:
- 学校名: ${school.name}
- 種別: ${ownerLabel}${typeLabel}
- 都道府県: ${prefName}
- 所在地: ${school.address || '不明'}
${school.gaccom_url ? `- 参考ガッコムURL: ${school.gaccom_url}` : ''}

厳守ルール:
1. 必ず「学校名」と「都道府県・市区町村（所在地）」が一致する学校のみを対象とし、同名他校のデータは絶対に使わないこと。
2. 合計人数は学年別ではなく「学校全体（全校合計）」の数値を返すこと。
3. 推測や概算は禁止。明確な数値が確認できない場合（私立校や高校でガッコムに生徒数掲載がない等）は found: false, student_count: null とすること。
4. ガッコムの学校ページURLが見つかった場合は https://www.gaccom.jp/schools-XXXXX/students.html または https://www.gaccom.jp/schools-XXXXX.html 形式で返すこと。

以下の厳密なJSONのみを返してください（説明文は不要）:
{
  "found": true,
  "student_count": 682,
  "student_count_year": 2025,
  "gaccom_url": "https://www.gaccom.jp/schools-12345/students.html",
  "reason": "ガッコム2025年度データ（学校全体）より取得"
}`;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  return geminiStudentResponseSchema.parse(extractJsonPayload(text));
};

/**
 * Resolves the latest total student count from Gaccom (direct page fetch if URL is known,
 * or Gemini Google Search Grounding + direct verification) and persists it to PostgreSQL.
 */
export const researchAndSaveSchoolStudents = async (
  schoolId: string,
): Promise<ResearchSchoolStudentsResult | null> => {
  const school = await schoolRepo.findSchoolById(schoolId);
  if (!school) return null;

  let studentCount: number | null = null;
  let studentYear: number | null = null;
  let resolvedGaccomUrl: string | null = school.gaccom_url || null;
  let method: ResearchSchoolStudentsResult['method'] = 'none';
  let reason = '';

  // Step 1: If a direct Gaccom URL is already registered, fetch & parse it directly first
  if (school.gaccom_url) {
    const direct = await fetchGaccomStudentsDirect(school.gaccom_url);
    if (direct && direct.parsed.student_count !== null) {
      studentCount = direct.parsed.student_count;
      studentYear = direct.parsed.student_count_year;
      resolvedGaccomUrl = school.gaccom_url;
      method = 'gaccom_direct';
      reason = '登録済みガッコムページから直近の合計生徒数を取得しました';
    }
  }

  // Step 2: Otherwise use Gemini with Google Search Grounding to find Gaccom URL & student count
  if (studentCount === null) {
    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
    if (!hasGemini) {
      return {
        found: false,
        school,
        student_count: school.student_count,
        student_count_year: school.student_count_year,
        gaccom_url: school.gaccom_url,
        method: 'none',
        message: school.gaccom_url
          ? 'ガッコムページから生徒数を抽出できず、GEMINI_API_KEY も未設定です。'
          : 'GEMINI_API_KEY が未設定のため自動検索できません（ガッコムURLを登録するか GEMINI_API_KEY を設定してください）。',
      };
    }

    const aiResult = await researchWithGemini(school);
    if (aiResult) {
      const normalizedFromAi = normalizeGaccomStudentsUrl(aiResult.gaccom_url);
      if (normalizedFromAi) {
        resolvedGaccomUrl = resolvedGaccomUrl || normalizedFromAi;
        // Cross-check directly against the discovered Gaccom page when possible
        const verified = await fetchGaccomStudentsDirect(normalizedFromAi);
        if (verified && verified.parsed.student_count !== null) {
          studentCount = verified.parsed.student_count;
          studentYear = verified.parsed.student_count_year ?? aiResult.student_count_year ?? null;
          method = 'gemini_verified';
          reason = 'ガッコムページを特定し、一次ページから直近の合計生徒数を取得しました';
        }
      }

      if (studentCount === null && aiResult.found && typeof aiResult.student_count === 'number') {
        studentCount = aiResult.student_count;
        studentYear = aiResult.student_count_year ?? null;
        method = 'gemini_search';
        reason = aiResult.reason || 'ガッコム検索結果（AI）から直近の合計生徒数を取得しました';
      } else if (studentCount === null && aiResult.reason) {
        reason = aiResult.reason;
      }
    }
  }

  // Step 3: Persist results to DB
  if (studentCount !== null) {
    const studentsText = formatStudentCountLabel(studentCount, studentYear);
    const updated = await schoolRepo.updateSchoolNote(school.id, {
      gaccom_url: resolvedGaccomUrl ?? school.gaccom_url,
      student_count: studentCount,
      student_count_year: studentYear,
      student_count_source: 'gaccom',
      student_count_updated_at: new Date(),
      students_text: studentsText,
    });

    return {
      found: true,
      school: updated ?? school,
      student_count: studentCount,
      student_count_year: studentYear,
      gaccom_url: (updated ?? school).gaccom_url,
      method,
      message: reason || `${studentsText} を取得・保存しました`,
    };
  }

  // Save discovered Gaccom URL even if student count was unavailable on Gaccom
  if (resolvedGaccomUrl && !school.gaccom_url) {
    const updated = await schoolRepo.updateSchoolNote(school.id, {
      gaccom_url: resolvedGaccomUrl,
    });
    return {
      found: false,
      school: updated ?? school,
      student_count: school.student_count,
      student_count_year: school.student_count_year,
      gaccom_url: resolvedGaccomUrl,
      method: 'none',
      message:
        reason ||
        'ガッコムURLは特定できましたが、合計生徒数の掲載が見つかりませんでした（URLのみ保存しました）。',
    };
  }

  return {
    found: false,
    school,
    student_count: school.student_count,
    student_count_year: school.student_count_year,
    gaccom_url: school.gaccom_url,
    method: 'none',
    message: reason || 'ガッコムから直近の合計生徒数を特定できませんでした。',
  };
};
