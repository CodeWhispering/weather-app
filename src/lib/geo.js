/**
 * Geolocalização do navegador em forma de Promise, com mensagens em português.
 * Exige contexto seguro (HTTPS ou localhost) e permissão do usuário.
 */
export class GeoError extends Error {
  constructor(message, kind) {
    super(message);
    this.name = 'GeoError';
    this.kind = kind;
  }
}

const MESSAGES = {
  1: ['Permissão de localização negada. Libere o acesso nas configurações do navegador ou busque a cidade pelo nome.', 'denied'],
  2: ['Não foi possível determinar sua localização agora.', 'unavailable'],
  3: ['A localização demorou demais para responder. Tente novamente.', 'timeout'],
};

export function getPosition(geolocation = globalThis.navigator?.geolocation, { timeoutMs = 10000, secure = globalThis.isSecureContext ?? true } = {}) {
  return new Promise((resolve, reject) => {
    if (!geolocation) {
      reject(new GeoError('Este navegador não oferece geolocalização.', 'unsupported'));
      return;
    }
    if (!secure) {
      reject(new GeoError('A localização só funciona em páginas HTTPS ou em localhost.', 'insecure'));
      return;
    }
    geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      (error) => {
        const [message, kind] = MESSAGES[error?.code] ?? ['Não foi possível obter sua localização.', 'unknown'];
        reject(new GeoError(message, kind));
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 10 * 60 * 1000 },
    );
  });
}

/** Lugar "Minha localização" a partir de coordenadas (a Open-Meteo não faz geocodificação reversa). */
export function currentLocationPlace({ latitude, longitude }) {
  return {
    id: null,
    name: 'Minha localização',
    admin1: '',
    country: '',
    countryCode: '',
    latitude: Math.round(latitude * 10000) / 10000,
    longitude: Math.round(longitude * 10000) / 10000,
    timezone: '',
    population: 0,
    isCurrentLocation: true,
  };
}

/** "22,72° S, 47,65° O" */
export function formatCoordinates({ latitude, longitude }) {
  const fmt = (v) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(Math.abs(v));
  return `${fmt(latitude)}° ${latitude < 0 ? 'S' : 'N'}, ${fmt(longitude)}° ${longitude < 0 ? 'O' : 'L'}`;
}
