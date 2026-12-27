import { describe, expect, it } from 'vitest';
import {
  createDefaultFilterState,
  parseStoredFilters,
  type PersistedFilterState,
} from './filter-storage';

describe('locus filter localStorage persistence', () => {
  it('round-trips a custom filter selection cleanly', () => {
    const custom: PersistedFilterState = {
      visibleClsStatuses: ['教室'],
      visibleCompStatuses: ['active', 'closed'],
      visibleSchoolTypes: ['es', 'js'],
      visibleOwners: ['pub'],
      visiblePrefs: ['40', '41'],
      useClustering: false,
      showCircles: false,
      radiusMeters: 1500,
      circleTargets: ['候補'],
    };

    const parsed = parseStoredFilters(JSON.stringify(custom));
    expect(parsed).toEqual(custom);
  });

  it('preserves explicitly empty checkbox selections', () => {
    const emptySelection: PersistedFilterState = {
      visibleClsStatuses: [],
      visibleCompStatuses: [],
      visibleSchoolTypes: [],
      visibleOwners: [],
      visiblePrefs: [],
      useClustering: false,
      showCircles: false,
      radiusMeters: 500,
      circleTargets: [],
    };

    const parsed = parseStoredFilters(JSON.stringify(emptySelection));
    expect(parsed).toEqual(emptySelection);
  });

  it('sanitizes invalid entries and falls back missing fields to defaults', () => {
    const defaults = createDefaultFilterState();
    const parsed = parseStoredFilters(
      JSON.stringify({
        visibleClsStatuses: ['教室', '存在しない区分', '教室'],
        visibleSchoolTypes: ['es', 'invalid'],
        radiusMeters: 999999,
        useClustering: 'not-a-boolean',
      }),
    );

    expect(parsed).toEqual({
      ...defaults,
      visibleClsStatuses: ['教室'],
      visibleSchoolTypes: ['es'],
      radiusMeters: defaults.radiusMeters,
      useClustering: defaults.useClustering,
    });
  });

  it('returns null for empty or corrupted JSON', () => {
    expect(parseStoredFilters(null)).toBeNull();
    expect(parseStoredFilters('')).toBeNull();
    expect(parseStoredFilters('{broken json')).toBeNull();
    expect(parseStoredFilters('[]')).toBeNull();
  });
});
