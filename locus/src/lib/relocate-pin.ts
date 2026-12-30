import { haversineMeters } from '@locus/shared';

export type RelocatePinKind = 'classroom' | 'competitor';

export interface RelocatePinTarget {
  kind: RelocatePinKind;
  id: string;
  name: string;
  originalLat: number;
  originalLng: number;
  lat: number;
  lng: number;
}

const COORD_PRECISION = 1e6;
const MOVE_EPSILON = 1e-7;

export function roundCoord(value: number): number {
  return Math.round(value * COORD_PRECISION) / COORD_PRECISION;
}

export function createRelocateTarget(params: {
  kind: RelocatePinKind;
  id: string;
  name: string;
  lat: number;
  lng: number;
}): RelocatePinTarget {
  const lat = roundCoord(params.lat);
  const lng = roundCoord(params.lng);
  return {
    kind: params.kind,
    id: params.id,
    name: params.name,
    originalLat: lat,
    originalLng: lng,
    lat,
    lng,
  };
}

export function moveRelocateTarget(
  target: RelocatePinTarget,
  lat: number,
  lng: number,
): RelocatePinTarget {
  return {
    ...target,
    lat: roundCoord(lat),
    lng: roundCoord(lng),
  };
}

export function resetRelocateTarget(target: RelocatePinTarget): RelocatePinTarget {
  return {
    ...target,
    lat: target.originalLat,
    lng: target.originalLng,
  };
}

export function hasRelocated(target: RelocatePinTarget | null): boolean {
  if (!target) return false;
  return (
    Math.abs(target.lat - target.originalLat) > MOVE_EPSILON ||
    Math.abs(target.lng - target.originalLng) > MOVE_EPSILON
  );
}

export function relocationDistanceMeters(target: RelocatePinTarget): number {
  return haversineMeters(target.originalLat, target.originalLng, target.lat, target.lng);
}
