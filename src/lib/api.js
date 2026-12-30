/**
 * Cliente das APIs abertas da Open-Meteo (https://open-meteo.com).
 *
 * - Geocodificação: https://geocoding-api.open-meteo.com/v1/search
 * - Previsão:       https://api.open-meteo.com/v1/forecast
 *
 * Não exigem chave para uso não comercial. Os dados são licenciados sob
 * CC BY 4.0 e a atribuição aparece no rodapé do app.
 *
 * O `fetch` é injetável para que os testes rodem sem rede.
 */
import { normalizeForecast } from './forecast.js';

export const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

export const CURRENT_VARS = [
  'temperature_2m',
  'relative_humidity_2m',
  'apparent_temperature',
  'is_day',
  'precipitation',
  'weather_code',
  'wind_speed_10m',
  'wind_direction_10m',
];
export const HOURLY_VARS = ['temperature_2m', 'precipitation_probability', 'weather_code', 'is_day'];
export const DAILY_VARS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_probability_max',
  'precipitation_sum',
  'sunrise',
  'sunset',
  'uv_index_max',
];

export const UNITS = {
  metric: { temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm' },
  imperial: { temperature_unit: 'fahrenheit', wind_speed_unit: 'mph', precipitation_unit: 'inch' },
};

export class WeatherError extends Error {
  /**
   * @param {string} message Mensagem amigável
   * @param {'network'|'timeout'|'http'|'invalid'|'aborted'} kind
   * @param {{ status?: number, cause?: unknown }} [details]
   */
  constructor(message, kind, details = {}) {
    super(message, { cause: details.cause });
    this.name = 'WeatherError';
    this.kind = kind;
    this.status = details.status;
  }
}

export function isValidCoordinate(lat, lon) {
  return (
    Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
  );
}

/** Transforma um resultado da geocodificação no formato usado pelo app. */
export function normalizePlace(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { id, name, latitude, longitude } = raw;
  if (typeof name !== 'string' || !name.trim() || !isValidCoordinate(latitude, longitude)) return null;
  return {
    id: Number.isInteger(id) ? id : null,
    name: name.trim(),
    admin1: typeof raw.admin1 === 'string' && raw.admin1 ? raw.admin1 : '',
    country: typeof raw.country === 'string' ? raw.country : '',
    countryCode: typeof raw.country_code === 'string' ? raw.country_code.toUpperCase() : '',
    latitude,
    longitude,
    timezone: typeof raw.timezone === 'string' ? raw.timezone : '',
    population: Number.isFinite(raw.population) ? raw.population : 0,
  };
}

export function createWeatherClient({
  fetchImpl = (...args) => globalThis.fetch(...args),
  geocodingUrl = GEOCODING_URL,
  forecastUrl = FORECAST_URL,
  timeoutMs = 10000,
} = {}) {
  async function request(url, { signal, service }) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) controller.abort();

    let response;
    try {
      response = await fetchImpl(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    } catch (error) {
      if (timedOut) throw new WeatherError(`O serviço de ${service} demorou demais para responder.`, 'timeout', { cause: error });
      if (controller.signal.aborted) throw new WeatherError('Requisição cancelada.', 'aborted', { cause: error });
      throw new WeatherError(`Sem conexão com o serviço de ${service}.`, 'network', { cause: error });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }

    let body = null;
    try {
      body = await response.json();
    } catch (error) {
      if (response.ok) throw new WeatherError(`Resposta inesperada do serviço de ${service}.`, 'invalid', { cause: error });
    }
    if (!response.ok) {
      // A Open-Meteo responde erros como { "error": true, "reason": "..." }.
      const reason = body && typeof body.reason === 'string' ? ` (${body.reason})` : '';
      throw new WeatherError(`O serviço de ${service} respondeu com erro ${response.status}${reason}.`, 'http', {
        status: response.status,
      });
    }
    if (!body || typeof body !== 'object') {
      throw new WeatherError(`Resposta inesperada do serviço de ${service}.`, 'invalid');
    }
    return body;
  }

  return {
    /**
     * Busca cidades pelo nome. Buscas com menos de 2 caracteres não geram
     * requisição (a API não devolve resultados para elas).
     */
    async searchPlaces(query, { count = 8, language = 'pt', signal } = {}) {
      const name = String(query ?? '').trim().replace(/\s+/g, ' ');
      if (name.length < 2) return [];
      if (name.length > 100) throw new WeatherError('Nome de cidade muito longo.', 'invalid');
      const params = new URLSearchParams({ name, count: String(count), language, format: 'json' });
      const body = await request(`${geocodingUrl}?${params}`, { signal, service: 'busca de cidades' });
      // Sem resultados, a API omite o campo "results".
      if (body.results === undefined) return [];
      if (!Array.isArray(body.results)) throw new WeatherError('Lista de cidades em formato inesperado.', 'invalid');
      return body.results.map(normalizePlace).filter(Boolean);
    },

    /** Condições atuais, próximas horas e 7 dias para uma coordenada. */
    async getForecast({ latitude, longitude }, { units = 'metric', signal } = {}) {
      if (!isValidCoordinate(latitude, longitude)) throw new WeatherError('Coordenadas inválidas.', 'invalid');
      const unitParams = UNITS[units];
      if (!unitParams) throw new WeatherError(`Sistema de unidades desconhecido: ${units}`, 'invalid');
      const params = new URLSearchParams({
        latitude: latitude.toFixed(4),
        longitude: longitude.toFixed(4),
        current: CURRENT_VARS.join(','),
        hourly: HOURLY_VARS.join(','),
        daily: DAILY_VARS.join(','),
        timezone: 'auto',
        forecast_days: '7',
        ...unitParams,
      });
      const body = await request(`${forecastUrl}?${params}`, { signal, service: 'previsão do tempo' });
      try {
        return normalizeForecast(body, units);
      } catch (error) {
        throw new WeatherError('Previsão em formato inesperado.', 'invalid', { cause: error });
      }
    },
  };
}
