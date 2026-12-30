import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { WeatherError, createWeatherClient, normalizePlace } from '../src/lib/api.js';

const fixture = (name) => JSON.parse(readFileSync(path.resolve(__dirname, 'fixtures', name), 'utf8'));
const geo = fixture('geocoding-piracicaba.json');
const forecast = fixture('forecast-piracicaba.json');

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('searchPlaces', () => {
  it('monta a URL da geocodificação e normaliza os resultados', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(geo));
    const client = createWeatherClient({ fetchImpl });
    const places = await client.searchPlaces('  Piracicaba ');
    const url = new URL(fetchImpl.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://geocoding-api.open-meteo.com/v1/search');
    expect(url.searchParams.get('name')).toBe('Piracicaba');
    expect(url.searchParams.get('language')).toBe('pt');
    expect(url.searchParams.get('count')).toBe('8');
    expect(places).toHaveLength(2);
    expect(places[0]).toMatchObject({
      name: 'Piracicaba',
      admin1: 'São Paulo',
      country: 'Brasil',
      countryCode: 'BR',
      timezone: 'America/Sao_Paulo',
    });
  });

  it('não faz requisição para buscas com menos de 2 caracteres', async () => {
    const fetchImpl = vi.fn();
    const client = createWeatherClient({ fetchImpl });
    expect(await client.searchPlaces('a')).toEqual([]);
    expect(await client.searchPlaces('   ')).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('trata a ausência de "results" como lista vazia', async () => {
    const client = createWeatherClient({ fetchImpl: async () => jsonResponse({ generationtime_ms: 0.4 }) });
    expect(await client.searchPlaces('xyzxyz')).toEqual([]);
  });

  it('descarta resultados sem nome ou com coordenadas inválidas', () => {
    expect(normalizePlace({ name: 'X', latitude: 91, longitude: 0 })).toBeNull();
    expect(normalizePlace({ name: '', latitude: 1, longitude: 1 })).toBeNull();
    expect(normalizePlace(null)).toBeNull();
    expect(normalizePlace({ name: 'Ok', latitude: 1, longitude: 2 })).toMatchObject({ id: null, admin1: '', countryCode: '' });
  });

  it('rejeita "results" em formato inesperado', async () => {
    const client = createWeatherClient({ fetchImpl: async () => jsonResponse({ results: 'x' }) });
    await expect(client.searchPlaces('Rio')).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('propaga o cancelamento como erro "aborted"', async () => {
    const fetchImpl = (url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('Abortado', 'AbortError'))));
    const client = createWeatherClient({ fetchImpl });
    const controller = new AbortController();
    const promise = client.searchPlaces('Recife', { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ kind: 'aborted' });
  });
});

describe('getForecast', () => {
  it('pede current, hourly e daily com fuso automático', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(forecast));
    const client = createWeatherClient({ fetchImpl });
    const result = await client.getForecast({ latitude: -22.72528, longitude: -47.64917 });
    const url = new URL(fetchImpl.mock.calls[0][0]);
    expect(url.pathname).toBe('/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('-22.7253');
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(url.searchParams.get('forecast_days')).toBe('7');
    expect(url.searchParams.get('current')).toContain('weather_code');
    expect(url.searchParams.get('daily')).toContain('uv_index_max');
    expect(url.searchParams.get('temperature_unit')).toBe('celsius');
    expect(result.current.temperature).toBe(29.6);
    expect(result.daily).toHaveLength(7);
    expect(result.hourly).toHaveLength(168);
  });

  it('usa Fahrenheit, mph e polegadas no sistema imperial', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(forecast));
    await createWeatherClient({ fetchImpl }).getForecast({ latitude: 0, longitude: 0 }, { units: 'imperial' });
    const params = new URL(fetchImpl.mock.calls[0][0]).searchParams;
    expect(params.get('temperature_unit')).toBe('fahrenheit');
    expect(params.get('wind_speed_unit')).toBe('mph');
    expect(params.get('precipitation_unit')).toBe('inch');
  });

  it('valida coordenadas e unidades antes de chamar a API', async () => {
    const fetchImpl = vi.fn();
    const client = createWeatherClient({ fetchImpl });
    await expect(client.getForecast({ latitude: 100, longitude: 0 })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(client.getForecast({ latitude: 0, longitude: 0 }, { units: 'kelvin' })).rejects.toMatchObject({ kind: 'invalid' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('mostra o motivo devolvido pela API em erros HTTP', async () => {
    const client = createWeatherClient({
      fetchImpl: async () => jsonResponse({ error: true, reason: 'Latitude must be in range of -90 to 90°.' }, 400),
    });
    const error = await client.getForecast({ latitude: 1, longitude: 1 }).catch((e) => e);
    expect(error).toBeInstanceOf(WeatherError);
    expect(error.kind).toBe('http');
    expect(error.status).toBe(400);
    expect(error.message).toContain('Latitude must be in range');
  });

  it('classifica falha de rede, tempo esgotado e JSON inválido', async () => {
    const offline = createWeatherClient({ fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
    await expect(offline.getForecast({ latitude: 0, longitude: 0 })).rejects.toMatchObject({ kind: 'network' });

    const slow = createWeatherClient({
      timeoutMs: 20,
      fetchImpl: (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('abort')))),
    });
    await expect(slow.getForecast({ latitude: 0, longitude: 0 })).rejects.toMatchObject({ kind: 'timeout' });

    const broken = createWeatherClient({ fetchImpl: async () => new Response('<html>', { status: 200 }) });
    await expect(broken.getForecast({ latitude: 0, longitude: 0 })).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('rejeita previsões sem os blocos esperados', async () => {
    const client = createWeatherClient({ fetchImpl: async () => jsonResponse({ latitude: 0, longitude: 0 }) });
    await expect(client.getForecast({ latitude: 0, longitude: 0 })).rejects.toMatchObject({ kind: 'invalid' });
  });
});
