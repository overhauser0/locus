import { describe, expect, it } from 'vitest';
import {
  createRelocateTarget,
  hasRelocated,
  moveRelocateTarget,
  relocationDistanceMeters,
  resetRelocateTarget,
  roundCoord,
} from './relocate-pin';

describe('relocate-pin helpers', () => {
  it('rounds coordinates to 6 decimal places', () => {
    expect(roundCoord(33.590123456)).toBe(33.590123);
    expect(roundCoord(130.4017896)).toBe(130.40179);
  });

  it('tracks move and reset state accurately', () => {
    const target = createRelocateTarget({
      kind: 'classroom',
      id: 'cls-1',
      name: 'テスト校',
      lat: 33.590123,
      lng: 130.40179,
    });
    expect(hasRelocated(null)).toBe(false);
    expect(hasRelocated(target)).toBe(false);
    expect(relocationDistanceMeters(target)).toBe(0);

    const moved = moveRelocateTarget(target, 33.591123, 130.40279);
    expect(hasRelocated(moved)).toBe(true);
    expect(relocationDistanceMeters(moved)).toBeGreaterThan(100);
    expect(relocationDistanceMeters(moved)).toBeLessThan(200);

    const reset = resetRelocateTarget(moved);
    expect(hasRelocated(reset)).toBe(false);
    expect(reset.lat).toBe(target.originalLat);
    expect(reset.lng).toBe(target.originalLng);
  });
});
