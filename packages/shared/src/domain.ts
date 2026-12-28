export type SchoolType = 'es' | 'js' | 'hs' | 'cs' | 'ss';
export type OwnerType = 'pub' | 'prv' | 'nat';
export type ClassroomStatus = '教室' | '候補' | '閉校';
export type CompetitorStyle = '個別' | '集団' | '映像' | '併用' | '不明';
export type CompetitorStatus = 'ai_draft' | 'active' | 'closed' | 'rejected';
export type AiJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface School {
  id: string;
  pref_code: string;
  school_type: SchoolType;
  owner_type: OwnerType;
  name: string;
  address: string;
  lat: number;
  lng: number;
  gaccom_url: string | null;
  students_text: string | null;
  student_count: number | null;
  student_count_year: number | null;
  student_count_source: string | null;
  student_count_updated_at: string | null;
  memo: string;
  updated_at?: string;
}

export interface Classroom {
  id: string;
  name: string;
  status: ClassroomStatus;
  address: string;
  memo: string;
  lat: number;
  lng: number;
  created_at?: string;
  updated_at?: string;
}

export interface Competitor {
  id: string;
  name: string;
  brand: string;
  style: CompetitorStyle;
  target_grades: string[];
  status: CompetitorStatus;
  address: string;
  website_url: string | null;
  source_url: string | null;
  memo: string;
  lat: number;
  lng: number;
  detected_by: string;
  confidence: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface AiResearchJob {
  id: string;
  area_label: string;
  center_lat: number;
  center_lng: number;
  radius_meters: number;
  prompt_extra: string;
  status: AiJobStatus;
  found_count: number;
  inserted_count: number;
  summary: string;
  error_message: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface CatchmentSchoolItem extends School {
  distance_meters: number;
}

export interface CatchmentCompetitorItem extends Competitor {
  distance_meters: number;
}

export interface ComparisonRow {
  id: string;
  name: string;
  status: ClassroomStatus;
  address: string;
  memo: string;
  lat: number;
  lng: number;
  es: number;
  js: number;
  hs: number;
  other: number;
  total_schools: number;
  total_students: number;
  known_student_schools: number;
  pub: number;
  prv: number;
  nat: number;
  competitor_active: number;
  competitor_draft: number;
  nearest_classroom_name: string | null;
  nearest_classroom_meters: number | null;
  nearest_closed_name: string | null;
  nearest_closed_meters: number | null;
}

export const PREF_META: Record<string, { name: string; region: '九州' | '中国' | '四国' }> = {
  '31': { name: '鳥取県', region: '中国' },
  '32': { name: '島根県', region: '中国' },
  '33': { name: '岡山県', region: '中国' },
  '34': { name: '広島県', region: '中国' },
  '35': { name: '山口県', region: '中国' },
  '37': { name: '香川県', region: '四国' },
  '40': { name: '福岡県', region: '九州' },
  '41': { name: '佐賀県', region: '九州' },
  '42': { name: '長崎県', region: '九州' },
  '43': { name: '熊本県', region: '九州' },
  '44': { name: '大分県', region: '九州' },
  '45': { name: '宮崎県', region: '九州' },
  '46': { name: '鹿児島県', region: '九州' },
};

export const SCHOOL_TYPE_META: Record<SchoolType, { label: string; short: string; color: string }> = {
  es: { label: '小学校', short: '小', color: '#0284c7' },
  js: { label: '中学校', short: '中', color: '#2563eb' },
  hs: { label: '高等学校', short: '高', color: '#e11d48' },
  cs: { label: '義務教育学校', short: '義', color: '#0891b2' },
  ss: { label: '中等教育学校', short: '等', color: '#7c3aed' },
};

export const OWNER_LABELS: Record<OwnerType, string> = {
  pub: '公立',
  prv: '私立',
  nat: '国立',
};

export const normalizeClassroomStatus = (raw: unknown): ClassroomStatus => {
  const s = String(raw ?? '').trim();
  if (/閉|撤退|廃止|終了|close/i.test(s)) return '閉校';
  if (/候補|検討|予定|計画|新規|仮|candidate/i.test(s)) return '候補';
  return '教室';
};

export const normalizeCompetitorStyle = (raw: unknown): CompetitorStyle => {
  const s = String(raw ?? '').trim();
  if (s.includes('併用') || (s.includes('個別') && s.includes('集団'))) return '併用';
  if (s.includes('個別')) return '個別';
  if (s.includes('集団')) return '集団';
  if (s.includes('映像') || s.includes('オンライン')) return '映像';
  return '不明';
};

export const haversineMeters = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number => {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const formatDistance = (meters: number): string => {
  if (meters < 1000) return `${Math.round(meters)}m`;
  const km = meters / 1000;
  return Number.isInteger(km) ? `${km}km` : `${km.toFixed(1)}km`;
};

export const formatDistanceExact = (meters: number): string => {
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(2)}km`;
};

export const parseStudentCountFromText = (text: string | null | undefined): number | null => {
  if (!text) return null;
  const normalized = text.replace(/[０-９]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0xfee0),
  );
  const withUnit = normalized.match(/(\d[\d,]{0,5})\s*(?:人|名)/);
  const candidate = withUnit?.[1] ?? normalized.match(/^\s*(\d[\d,]{0,5})\s*$/)?.[1];
  if (!candidate) return null;
  const num = Number(candidate.replace(/,/g, ''));
  if (!Number.isInteger(num) || num < 0 || num > 100000) return null;
  return num;
};

export const formatStudentCountLabel = (
  count: number,
  year?: number | null,
): string => {
  const base = `${count.toLocaleString('ja-JP')}人`;
  return year ? `${base}（${year}年度）` : base;
};

export const getEffectiveStudentCount = (
  school: Pick<School, 'student_count' | 'students_text'>,
): number | null => {
  if (typeof school.student_count === 'number' && Number.isFinite(school.student_count)) {
    return school.student_count;
  }
  return parseStudentCountFromText(school.students_text);
};

export const formatSchoolStudents = (
  school: Pick<School, 'student_count' | 'student_count_year' | 'students_text'>,
): string | null => {
  if (typeof school.student_count === 'number' && Number.isFinite(school.student_count)) {
    return formatStudentCountLabel(school.student_count, school.student_count_year);
  }
  const text = school.students_text?.trim();
  return text || null;
};

export const isGaccomHost = (hostname: string): boolean => {
  const h = hostname.toLowerCase();
  return h === 'www.gaccom.jp' || h === 'gaccom.jp';
};

/** Normalize a Gaccom school URL (top page or subpage) to its `/students.html` page. */
export const normalizeGaccomStudentsUrl = (rawUrl: string | null | undefined): string | null => {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!isGaccomHost(u.hostname)) return null;
    const match = u.pathname.match(/^\/schools-(\d+)(?:\.html|\/.*)?$/i);
    if (!match) return null;
    return `https://www.gaccom.jp/schools-${match[1]}/students.html`;
  } catch {
    return null;
  }
};

export const buildGaccomSearchUrl = (
  name: string,
  address: string,
  prefCode: string,
): string => {
  const addr = String(address || '').trim();
  const match = addr.match(/^(.+?[都道府県])(.+?[市区町村郡])/);
  const prefPart = match ? match[1] : PREF_META[prefCode]?.name || '';
  const cityPart = match ? match[2] : '';

  let query = `site:gaccom.jp ${name}`;
  const shortPref = prefPart.replace(/[都道府県]$/, '');
  if (cityPart && !name.includes(cityPart.replace(/[市区町村]$/, ''))) {
    query += ` ${cityPart}`;
  } else if (shortPref && !name.includes(shortPref)) {
    query += ` ${prefPart}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
};

export const getGaccomLink = (school: Pick<School, 'name' | 'address' | 'pref_code' | 'gaccom_url'>) => {
  if (school.gaccom_url && school.gaccom_url.trim()) {
    return { url: school.gaccom_url.trim(), isDirect: true };
  }
  return {
    url: buildGaccomSearchUrl(school.name, school.address, school.pref_code),
    isDirect: false,
  };
};

export const getGoogleMapsCoordUrl = (lat: number, lng: number): string =>
  `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
