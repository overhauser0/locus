const GSI_GEOCODE_URL = 'https://msearch.gsi.go.jp/address-search/AddressSearch?q=';

export interface GeocodeResult {
  lat: number;
  lng: number;
  title?: string;
}

const fetchGsiGeocode = async (query: string): Promise<GeocodeResult | null> => {
  try {
    const res = await fetch(GSI_GEOCODE_URL + encodeURIComponent(query), {
      headers: { 'User-Agent': 'LocusServer/0.1' },
    });
    if (!res.ok) return null;
    const arr = (await res.json()) as Array<{
      geometry?: { coordinates?: [number, number] };
      properties?: { title?: string };
    }>;
    if (Array.isArray(arr) && arr.length > 0 && arr[0].geometry?.coordinates) {
      const [lng, lat] = arr[0].geometry.coordinates;
      return {
        lat: Math.round(lat * 100000) / 100000,
        lng: Math.round(lng * 100000) / 100000,
        title: arr[0].properties?.title,
      };
    }
  } catch (err) {
    console.warn('[Geocode] GSI request failed:', err);
  }
  return null;
};

export const geocodeAddressGsi = async (query: string): Promise<GeocodeResult | null> => {
  const q = query.trim();
  if (!q) return null;

  const exact = await fetchGsiGeocode(q);
  if (exact) return exact;

  // Fallback: strip building name / floor suffix after first space (half-width or full-width)
  const stripped = q.split(/[\s\u3000]+/)[0]?.trim();
  if (stripped && stripped !== q) {
    return fetchGsiGeocode(stripped);
  }

  return null;
};
