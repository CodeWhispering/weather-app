import { describe, expect, it, vi } from 'vitest';
import { createCache } from '../src/lib/cache.js';
import { GeoError, currentLocationPlace, formatCoordinates, getPosition } from '../src/lib/geo.js';
import { MAX_FAVORITES, STORAGE_KEY, loadPrefs, placeKey, samePlace, savePrefs, toggleFavorite } from '../src/lib/places.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
    data,
  };
}

const pira = { id: 3453643, name: 'Piracicaba', admin1: 'São Paulo', country: 'Brasil', countryCode: 'BR', latitude: -22.72528, longitude: -47.64917, timezone: 'America/Sao_Paulo', population: 1 };

describe('preferências', () => {
  it('identifica lugares por id ou por coordenadas arredondadas', () => {
    expect(placeKey(pira)).toBe('id:3453643');
    expect(placeKey({ ...pira, id: null })).toBe('geo:-22.73,-47.65');
    expect(samePlace({ ...pira, id: null }, { ...pira, id: null, latitude: -22.7261 })).toBe(true);
  });

  it('salva e recarrega, validando o conteúdo', () => {
    const storage = memoryStorage();
    savePrefs({ favorites: [pira], last: pira, units: 'imperial' }, storage);
    expect(loadPrefs(storage)).toEqual({ favorites: [pira], last: pira, units: 'imperial' });
  });

  it('ignora dados corrompidos ou adulterados', () => {
    expect(loadPrefs(memoryStorage({ [STORAGE_KEY]: '{oops' }))).toEqual({ favorites: [], last: null, units: 'metric' });
    const tampered = memoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        favorites: [pira, pira, { name: 'Sem coordenadas' }, { name: '<b>X</b>', latitude: 'a', longitude: 0 }],
        last: { name: 'Lugar', latitude: 999, longitude: 0 },
        units: 'kelvin',
      }),
    });
    const prefs = loadPrefs(tampered);
    expect(prefs.favorites).toHaveLength(1);
    expect(prefs.last).toBeNull();
    expect(prefs.units).toBe('metric');
  });

  it('não quebra sem localStorage disponível', () => {
    const broken = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceeded'); } };
    expect(loadPrefs(broken).favorites).toEqual([]);
    expect(savePrefs(loadPrefs(broken), broken)).toBe(false);
  });

  it('adiciona, remove e limita favoritos', () => {
    let { favorites, added } = toggleFavorite([], pira);
    expect(added).toBe(true);
    ({ favorites, added } = toggleFavorite(favorites, { ...pira }));
    expect(added).toBe(false);
    expect(favorites).toEqual([]);
    const full = Array.from({ length: MAX_FAVORITES }, (_, i) => ({ ...pira, id: i }));
    expect(toggleFavorite(full, pira)).toMatchObject({ full: true, added: false });
  });
});

describe('cache', () => {
  it('devolve entradas vencidas marcadas como não frescas', () => {
    let now = 1_000;
    const cache = createCache({ storage: memoryStorage(), now: () => now });
    cache.set('a', { x: 1 });
    expect(cache.get('a', 500)).toEqual({ value: { x: 1 }, savedAt: 1_000, fresh: true });
    now = 2_000;
    expect(cache.get('a', 500).fresh).toBe(false);
    expect(cache.get('nada', 500)).toBeNull();
  });

  it('remove entradas antigas e corrompidas sem tocar em outras chaves', () => {
    let now = 0;
    const storage = memoryStorage({ 'outra:chave': 'x', 'nimbo:cache:ruim': '{' });
    const cache = createCache({ storage, now: () => now });
    cache.set('velha', 1);
    now = 10_000;
    cache.set('nova', 2);
    expect(cache.prune(5_000)).toBe(2);
    expect([...storage.data.keys()].sort()).toEqual(['nimbo:cache:nova', 'outra:chave']);
  });
});

describe('geolocalização', () => {
  it('resolve com as coordenadas', async () => {
    const geolocation = { getCurrentPosition: vi.fn((ok) => ok({ coords: { latitude: -22.7, longitude: -47.6, accuracy: 30 } })) };
    await expect(getPosition(geolocation, { secure: true })).resolves.toEqual({ latitude: -22.7, longitude: -47.6, accuracy: 30 });
  });

  it('traduz os erros do navegador', async () => {
    for (const [code, kind] of [[1, 'denied'], [2, 'unavailable'], [3, 'timeout'], [9, 'unknown']]) {
      const geolocation = { getCurrentPosition: (_, fail) => fail({ code }) };
      const error = await getPosition(geolocation, { secure: true }).catch((e) => e);
      expect(error).toBeInstanceOf(GeoError);
      expect(error.kind).toBe(kind);
    }
  });

  it('avisa quando não há suporte ou a página não é segura', async () => {
    await expect(getPosition(undefined)).rejects.toMatchObject({ kind: 'unsupported' });
    await expect(getPosition({ getCurrentPosition: vi.fn() }, { secure: false })).rejects.toMatchObject({ kind: 'insecure' });
  });

  it('cria o lugar "Minha localização" e formata as coordenadas', () => {
    const place = currentLocationPlace({ latitude: -22.725281, longitude: -47.649171 });
    expect(place).toMatchObject({ name: 'Minha localização', latitude: -22.7253, longitude: -47.6492, isCurrentLocation: true });
    expect(formatCoordinates(place)).toBe('22,73° S, 47,65° O');
    expect(formatCoordinates({ latitude: 38.7, longitude: 9.1 })).toBe('38,7° N, 9,1° L');
  });
});
