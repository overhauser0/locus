export interface UserLocation {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

export function getGeolocationErrorMessage(
  error: { code?: number } | null | undefined,
  isSecureContext = true,
): string {
  if (!isSecureContext) {
    return '現在地の取得にはHTTPS接続（またはlocalhost）が必要です';
  }
  switch (error?.code) {
    case 1:
      return '現在地の利用が許可されていません。ブラウザの位置情報設定を確認してください';
    case 2:
      return '現在地を特定できませんでした。電波状況や位置情報設定を確認してください';
    case 3:
      return '現在地の取得がタイムアウトしました。再度お試しください';
    default:
      return '現在地の取得に失敗しました';
  }
}

export function requestCurrentPosition(
  options?: PositionOptions,
): Promise<UserLocation> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('このブラウザでは現在地を取得できません'));
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      reject(new Error(getGeolocationErrorMessage(null, false)));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          timestamp: position.timestamp,
        });
      },
      (error) => {
        reject(new Error(getGeolocationErrorMessage(error, true)));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000,
        ...options,
      },
    );
  });
}
