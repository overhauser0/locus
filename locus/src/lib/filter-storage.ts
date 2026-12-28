import type {
  ClassroomStatus,
  CompetitorStatus,
  OwnerType,
  SchoolType,
} from '@locus/shared';

export const FILTER_STORAGE_KEY = 'locus.filters.v1';

export const PREF_ORDER: readonly string[] = [
  '40',
  '41',
  '42',
  '43',
  '44',
  '45',
  '46',
  '31',
  '32',
  '33',
  '34',
  '35',
  '37',
];

const VALID_CLS_STATUSES = new Set<ClassroomStatus>(['教室', '候補', '閉校']);
const VALID_COMP_STATUSES = new Set<CompetitorStatus>(['active', 'ai_draft', 'closed']);
const VALID_SCHOOL_TYPES = new Set<SchoolType>(['es', 'js', 'hs', 'cs', 'ss']);
const VALID_OWNERS = new Set<OwnerType>(['pub', 'prv', 'nat']);
const VALID_PREFS = new Set<string>(PREF_ORDER);
const VALID_RADII = new Set<number>([500, 1000, 1500, 2000, 3000, 5000]);

export interface PersistedFilterState {
  visibleClsStatuses: ClassroomStatus[];
  visibleCompStatuses: CompetitorStatus[];
  visibleSchoolTypes: SchoolType[];
  visibleOwners: OwnerType[];
  visiblePrefs: string[];
  useClustering: boolean;
  showCircles: boolean;
  radiusMeters: number;
  circleTargets: ClassroomStatus[];
}

export const createDefaultFilterState = (): PersistedFilterState => ({
  visibleClsStatuses: ['教室', '候補', '閉校'],
  visibleCompStatuses: ['active', 'ai_draft'],
  visibleSchoolTypes: ['es', 'js', 'hs', 'cs', 'ss'],
  visibleOwners: ['pub', 'prv', 'nat'],
  visiblePrefs: [...PREF_ORDER],
  useClustering: true,
  showCircles: true,
  radiusMeters: 2000,
  circleTargets: ['教室', '候補'],
});

const sanitizeClsStatusArray = (
  raw: unknown,
  fallback: ClassroomStatus[],
): ClassroomStatus[] => {
  if (!Array.isArray(raw)) return fallback;
  const deduped = new Set<ClassroomStatus>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const normalized = item.startsWith('閉') ? '閉校' : item;
    if (VALID_CLS_STATUSES.has(normalized as ClassroomStatus)) {
      deduped.add(normalized as ClassroomStatus);
    }
  }
  return Array.from(deduped);
};

const sanitizeArray = <T extends string>(
  raw: unknown,
  allowed: Set<T>,
  fallback: T[],
): T[] => {
  if (!Array.isArray(raw)) return fallback;
  const deduped = new Set<T>();
  for (const item of raw) {
    if (typeof item === 'string' && allowed.has(item as T)) {
      deduped.add(item as T);
    }
  }
  return Array.from(deduped);
};

export const parseStoredFilters = (raw: string | null): PersistedFilterState | null => {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  const defaults = createDefaultFilterState();

  return {
    visibleClsStatuses: sanitizeClsStatusArray(
      obj.visibleClsStatuses,
      defaults.visibleClsStatuses,
    ),
    visibleCompStatuses: sanitizeArray(
      obj.visibleCompStatuses,
      VALID_COMP_STATUSES,
      defaults.visibleCompStatuses,
    ),
    visibleSchoolTypes: sanitizeArray(
      obj.visibleSchoolTypes,
      VALID_SCHOOL_TYPES,
      defaults.visibleSchoolTypes,
    ),
    visibleOwners: sanitizeArray(obj.visibleOwners, VALID_OWNERS, defaults.visibleOwners),
    visiblePrefs: sanitizeArray(obj.visiblePrefs, VALID_PREFS, defaults.visiblePrefs),
    useClustering:
      typeof obj.useClustering === 'boolean' ? obj.useClustering : defaults.useClustering,
    showCircles: typeof obj.showCircles === 'boolean' ? obj.showCircles : defaults.showCircles,
    radiusMeters:
      typeof obj.radiusMeters === 'number' && VALID_RADII.has(obj.radiusMeters)
        ? obj.radiusMeters
        : defaults.radiusMeters,
    circleTargets: sanitizeClsStatusArray(
      obj.circleTargets,
      defaults.circleTargets,
    ),
  };
};

export const loadStoredFilters = (): PersistedFilterState | null => {
  if (typeof window === 'undefined') return null;
  try {
    return parseStoredFilters(window.localStorage.getItem(FILTER_STORAGE_KEY));
  } catch {
    return null;
  }
};

export const saveStoredFilters = (state: PersistedFilterState): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode errors
  }
};
