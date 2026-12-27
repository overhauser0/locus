const GSI_GEOCODE_URL = 'https://msearch.gsi.go.jp/address-search/AddressSearch?q=';

export interface GeocodeResult {
  lat: number;
  lng: number;
  title?: string;
}

export const geocodeAddressGsi = async (query: string): Promise<GeocodeResult | null> => {
  const q = query.trim();
  if (!q) return null;

  try {
    const res = await fetch(GSI_GEOCODE_URL + encodeURIComponent(q), {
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
