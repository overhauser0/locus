import { describe, expect, it } from 'vitest';
import { getGeolocationErrorMessage } from './geolocation';

describe('geolocation helpers', () => {
  it('returns insecure-context guidance when not in a secure context', () => {
    expect(getGeolocationErrorMessage(null, false)).toContain('HTTPS');
  });

  it('maps standard GeolocationPositionError codes to Japanese messages', () => {
    expect(getGeolocationErrorMessage({ code: 1 })).toContain('許可されていません');
    expect(getGeolocationErrorMessage({ code: 2 })).toContain('特定できませんでした');
    expect(getGeolocationErrorMessage({ code: 3 })).toContain('タイムアウト');
    expect(getGeolocationErrorMessage({ code: 99 })).toContain('失敗しました');
  });
});
