import { describe, expect, it } from 'vitest';
import { hasFormChanges } from './modal-dirty';

describe('modal dirty state detection', () => {
  it('returns false when all fields match baseline', () => {
    const base = {
      name: '早稲田本校',
      status: '教室',
      lat: '35.706',
      lng: '139.719',
      memo: '',
    };
    expect(hasFormChanges(base, { ...base })).toBe(false);
  });

  it('returns true when any text, numeric, or boolean field differs', () => {
    const base = {
      name: '早稲田本校',
      radius: 2000,
      extra: '',
      active: true,
    };
    expect(hasFormChanges(base, { ...base, name: '早稲田本校 ' })).toBe(true);
    expect(hasFormChanges(base, { ...base, radius: 3000 })).toBe(true);
    expect(hasFormChanges(base, { ...base, extra: '個別指導中心' })).toBe(true);
    expect(hasFormChanges(base, { ...base, active: false })).toBe(true);
  });
});
