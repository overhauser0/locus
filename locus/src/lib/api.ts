import type {
  AiResearchJob,
  Classroom,
  ClassroomStatus,
  ComparisonRow,
  Competitor,
  CompetitorStatus,
  CompetitorStyle,
  School,
} from '@locus/shared';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const authApi = {
  session: () => apiFetch<{ authenticated: boolean }>('/api/auth/session'),
  login: (password: string) =>
    apiFetch<{ success: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  logout: () => apiFetch<{ success: boolean }>('/api/auth/logout', { method: 'POST' }),
};

export const locusApi = {
  getSchools: () => apiFetch<{ schools: School[] }>('/api/locus/schools'),
  patchSchoolNote: (
    id: string,
    patch: {
      gaccom_url?: string | null;
      students_text?: string | null;
      student_count?: number | null;
      student_count_year?: number | null;
      student_count_source?: string | null;
      memo?: string;
    },
  ) =>
    apiFetch<{ school: School }>(`/api/locus/schools/${encodeURIComponent(id)}/note`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  researchSchoolStudents: (id: string) =>
    apiFetch<{
      found: boolean;
      school: School;
      student_count: number | null;
      student_count_year: number | null;
      gaccom_url: string | null;
      method: 'gaccom_direct' | 'gemini_verified' | 'gemini_search' | 'none';
      message: string;
    }>(`/api/locus/schools/${encodeURIComponent(id)}/research-students`, {
      method: 'POST',
    }),

  getClassrooms: () => apiFetch<{ classrooms: Classroom[] }>('/api/locus/classrooms'),
  createClassroom: (data: {
    name: string;
    status: ClassroomStatus;
    address: string;
    memo: string;
    lat: number;
    lng: number;
  }) =>
    apiFetch<{ classroom: Classroom }>('/api/locus/classrooms', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateClassroom: (id: string, data: Partial<Classroom>) =>
    apiFetch<{ classroom: Classroom }>(`/api/locus/classrooms/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteClassroom: (id: string) =>
    apiFetch<{ success: boolean }>(`/api/locus/classrooms/${id}`, { method: 'DELETE' }),
  importClassrooms: (
    mode: 'replace' | 'append',
    items: Array<{
      name: string;
      status?: string;
      address?: string;
      memo?: string;
      lat?: number;
      lng?: number;
    }>,
  ) =>
    apiFetch<{ importedCount: number; failed: string[]; classrooms: Classroom[] }>(
      '/api/locus/classrooms/import',
      { method: 'POST', body: JSON.stringify({ mode, items }) },
    ),

  getCompetitors: () => apiFetch<{ competitors: Competitor[] }>('/api/locus/competitors'),
  createCompetitor: (data: {
    name: string;
    brand: string;
    style: CompetitorStyle;
    target_grades: string[];
    status: CompetitorStatus;
    address: string;
    website_url?: string | null;
    memo: string;
    lat: number;
    lng: number;
  }) =>
    apiFetch<{ competitor: Competitor }>('/api/locus/competitors', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCompetitor: (id: string, data: Partial<Competitor>) =>
    apiFetch<{ competitor: Competitor }>(`/api/locus/competitors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  approveCompetitor: (id: string) =>
    apiFetch<{ competitor: Competitor }>(`/api/locus/competitors/${id}/approve`, {
      method: 'POST',
    }),
  rejectCompetitor: (id: string) =>
    apiFetch<{ competitor: Competitor }>(`/api/locus/competitors/${id}/reject`, {
      method: 'POST',
    }),
  deleteCompetitor: (id: string) =>
    apiFetch<{ success: boolean }>(`/api/locus/competitors/${id}`, { method: 'DELETE' }),

  getComparison: (radius: number, owners: string[]) =>
    apiFetch<{ radius_meters: number; rows: ComparisonRow[] }>(
      `/api/locus/analytics/comparison?radius=${radius}&owners=${encodeURIComponent(owners.join(','))}`,
    ),

  startAiResearch: (data: {
    area_label: string;
    center_lat: number;
    center_lng: number;
    radius_meters: number;
    prompt_extra: string;
  }) =>
    apiFetch<{ job: AiResearchJob }>('/api/locus/ai/research-competitors', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getAiJobs: () => apiFetch<{ jobs: AiResearchJob[] }>('/api/locus/ai/jobs'),

  geocode: (q: string) =>
    apiFetch<{ found: boolean; lat?: number; lng?: number; title?: string }>(
      `/api/locus/geocode?q=${encodeURIComponent(q)}`,
    ),
};
