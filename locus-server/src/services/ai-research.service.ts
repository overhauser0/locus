import { GoogleGenerativeAI } from '@google/generative-ai';
import { z } from 'zod';
import {
  haversineMeters,
  normalizeCompetitorStyle,
} from '../../../packages/shared/src/domain';
import { geocodeAddressGsi } from '../utils/geocode';
import * as aiJobRepo from '../repositories/ai-job.repository';
import * as competitorRepo from '../repositories/competitor.repository';

const discoveredItemSchema = z.object({
  name: z.string().min(1),
  brand: z.string().optional().default(''),
  style: z.string().optional().default('不明'),
  target_grades: z.array(z.string()).optional().default([]),
  address: z.string().optional().default(''),
  website_url: z.string().optional().nullable(),
  source_url: z.string().optional().nullable(),
  memo: z.string().optional().default(''),
  lat: z.number().optional().nullable(),
  lng: z.number().optional().nullable(),
  confidence: z.number().int().min(0).max(100).optional().nullable(),
});

const geminiResponseSchema = z.object({
  summary: z.string().optional().default(''),
  competitors: z.array(discoveredItemSchema).default([]),
});

interface PlaceCandidate {
  name: string;
  address: string;
  lat: number;
  lng: number;
  website_url: string | null;
  source_url: string | null;
  memo: string;
}

/** Optional Google Places API (New) nearby text search for high-precision coordinates. */
const searchGooglePlaces = async (
  lat: number,
  lng: number,
  radiusMeters: number,
  areaLabel: string,
): Promise<PlaceCandidate[]> => {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!apiKey) return [];

  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.displayName,places.formattedAddress,places.location,places.websiteUri,places.googleMapsUri,places.businessStatus',
      },
      body: JSON.stringify({
        textQuery: `${areaLabel} 学習塾 予備校 個別指導`,
        languageCode: 'ja',
        locationBias: {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius: Math.min(radiusMeters, 10000),
          },
        },
        maxResultCount: 20,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      places?: Array<{
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
        websiteUri?: string;
        googleMapsUri?: string;
        businessStatus?: string;
      }>;
    };

    const out: PlaceCandidate[] = [];
    for (const p of data.places || []) {
      if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') continue;
      const pLat = p.location?.latitude;
      const pLng = p.location?.longitude;
      const name = p.displayName?.text?.trim();
      if (!name || typeof pLat !== 'number' || typeof pLng !== 'number') continue;
      if (haversineMeters(lat, lng, pLat, pLng) > radiusMeters * 1.2) continue;

      out.push({
        name,
        address: (p.formattedAddress || '').replace(/^日本、\s*〒?\d{3}-?\d{4}\s*/, '').trim(),
        lat: Math.round(pLat * 100000) / 100000,
        lng: Math.round(pLng * 100000) / 100000,
        website_url: p.websiteUri || null,
        source_url: p.googleMapsUri || null,
        memo: 'Google Places API経由で検出',
      });
    }
    return out;
  } catch (err) {
    console.warn('[AI Research] Google Places search failed:', err);
    return [];
  }
};

/** Extract JSON block safely from Gemini text output. */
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

const safeUrl = (val: string | null | undefined): string | null => {
  if (!val) return null;
  try {
    const u = new URL(val.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
};

export const runCompetitorResearchJob = async (jobId: string): Promise<void> => {
  const job = await aiJobRepo.findAiJobById(jobId);
  if (!job) return;

  await aiJobRepo.updateAiJob(jobId, { status: 'running' });

  try {
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const placesCandidates = await searchGooglePlaces(
      job.center_lat,
      job.center_lng,
      job.radius_meters,
      job.area_label,
    );

    if (!geminiKey && placesCandidates.length === 0) {
      throw new Error(
        'GEMINI_API_KEY または GOOGLE_PLACES_API_KEY が未設定です。.env を設定して再実行してください。',
      );
    }

    let discovered: z.infer<typeof discoveredItemSchema>[] = [];
    let summary = '';

    if (geminiKey) {
      const modelName = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const genAI = new GoogleGenerativeAI(geminiKey);
      const model = genAI.getGenerativeModel({
        model: modelName,
        // Enable Google Search Grounding for live Japanese cram school lookup
        tools: [{ googleSearch: {} } as never],
      });

      const placesContext =
        placesCandidates.length > 0
          ? `\n参考（Google Places検出候補）:\n${placesCandidates
              .map((p) => `- ${p.name} (${p.address})`)
              .join('\n')}`
          : '';

      const prompt = `あなたは日本の学習塾出店エリア調査アナリストです。
対象エリア「${job.area_label}」（中心座標: ${job.center_lat}, ${job.center_lng} / 半径 ${(job.radius_meters / 1000).toFixed(1)}km圏内）にある実在の学習塾・個別指導塾・予備校を調査してください。
${job.prompt_extra ? `追加条件: ${job.prompt_extra}\n` : ''}${placesContext}

以下の厳密なJSONのみを返してください（説明文は不要）:
{
  "summary": "エリアの競合傾向を2〜3行で要約",
  "competitors": [
    {
      "name": "塾名・校舎名（例：明光義塾 〇〇教室）",
      "brand": "ブランド名（例：明光義塾）",
      "style": "個別 | 集団 | 映像 | 併用 | 不明",
      "target_grades": ["小", "中", "高"],
      "address": "都道府県から始まる正確な住所",
      "website_url": "公式校舎ページURLまたはnull",
      "source_url": "確認元のURLまたはnull",
      "memo": "特徴・駅近・強みなどを簡潔に",
      "confidence": 85
    }
  ]
}
注意: 実在が確認できる営業中の校舎のみ最大15件まで挙げ、架空の住所は絶対に出さないでください。`;

      const result = await model.generateContent(prompt);
      const text = result.response.text();
      const parsed = geminiResponseSchema.parse(extractJsonPayload(text));
      summary = parsed.summary;
      discovered = parsed.competitors;
    }

    // Merge Places candidates that Gemini didn't include
    for (const p of placesCandidates) {
      const exists = discovered.some(
        (d) => d.name.includes(p.name) || p.name.includes(d.name),
      );
      if (!exists) {
        discovered.push({
          name: p.name,
          brand: '',
          style: '不明',
          target_grades: [],
          address: p.address,
          website_url: p.website_url,
          source_url: p.source_url,
          memo: p.memo,
          lat: p.lat,
          lng: p.lng,
          confidence: 90,
        });
      } else {
        // Enrich matching Gemini entry with exact Places coordinates
        const target = discovered.find(
          (d) => d.name.includes(p.name) || p.name.includes(d.name),
        );
        if (target && (target.lat == null || target.lng == null)) {
          target.lat = p.lat;
          target.lng = p.lng;
          if (!target.website_url && p.website_url) target.website_url = p.website_url;
        }
      }
    }

    let insertedCount = 0;
    for (const item of discovered) {
      let lat = item.lat ?? null;
      let lng = item.lng ?? null;

      if ((lat === null || lng === null) && item.address) {
        const geo = await geocodeAddressGsi(item.address);
        if (geo) {
          lat = geo.lat;
          lng = geo.lng;
        }
        await new Promise((r) => setTimeout(r, 120));
      }

      if (lat === null || lng === null) continue;
      if (haversineMeters(job.center_lat, job.center_lng, lat, lng) > job.radius_meters * 1.6) {
        continue;
      }

      const dup = await competitorRepo.findNearbyDuplicateCompetitor(item.name, lat, lng);
      if (dup) continue;

      await competitorRepo.createCompetitor({
        name: item.name.trim(),
        brand: (item.brand || '').trim(),
        style: normalizeCompetitorStyle(item.style),
        target_grades: item.target_grades || [],
        status: 'ai_draft',
        address: (item.address || '').trim(),
        website_url: safeUrl(item.website_url),
        source_url: safeUrl(item.source_url),
        memo: (item.memo || '').trim(),
        lat,
        lng,
        detected_by: placesCandidates.length > 0 && geminiKey ? 'ai_gemini_places' : geminiKey ? 'ai_gemini' : 'ai_places',
        confidence: item.confidence ?? 75,
      });
      insertedCount++;
    }

    await aiJobRepo.updateAiJob(jobId, {
      status: 'completed',
      found_count: discovered.length,
      inserted_count: insertedCount,
      summary:
        summary ||
        `${job.area_label} 周辺で ${discovered.length}件検出し、新規 ${insertedCount}件を承認待ち（AI検出）に登録しました。`,
      finished_at: new Date(),
    });
  } catch (err) {
    console.error('[AI Research] Job failed:', err);
    await aiJobRepo.updateAiJob(jobId, {
      status: 'failed',
      error_message: err instanceof Error ? err.message : String(err),
      finished_at: new Date(),
    });
  }
};
