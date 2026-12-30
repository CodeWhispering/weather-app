/**
 * Preferências salvas no navegador: cidades favoritas, última cidade aberta
 * e sistema de unidades. Tudo o que vem do localStorage é validado, porque
 * pode ter sido editado à mão ou salvo por uma versão antiga do app.
 */
import { isValidCoordinate } from './api.js';

export const STORAGE_KEY = 'nimbo:prefs:v1';
export const MAX_FAVORITES = 8;

const text = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function sanitizePlace(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name);
  if (!name || !isValidCoordinate(raw.latitude, raw.longitude)) return null;
  return {
    id: Number.isInteger(raw.id) ? raw.id : null,
    name,
    admin1: text(raw.admin1),
    country: text(raw.country),
    countryCode: /^[A-Z]{2}$/.test(raw.countryCode) ? raw.countryCode : '',
    latitude: raw.latitude,
    longitude: raw.longitude,
    timezone: text(raw.timezone, 60),
    population: Number.isFinite(raw.population) ? raw.population : 0,
    ...(raw.isCurrentLocation === true ? { isCurrentLocation: true } : {}),
  };
}

/** Identidade de um lugar: o id da geocodificação ou as coordenadas arredondadas (~1 km). */
export function placeKey(place) {
  if (Number.isInteger(place.id)) return `id:${place.id}`;
  return `geo:${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`;
}

export function samePlace(a, b) {
  return Boolean(a && b) && placeKey(a) === placeKey(b);
}

export function defaultPrefs() {
  return { favorites: [], last: null, units: 'metric' };
}

export function loadPrefs(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return defaultPrefs();
    const favorites = [];
    for (const item of Array.isArray(raw.favorites) ? raw.favorites : []) {
      const place = sanitizePlace(item);
      if (place && !favorites.some((f) => samePlace(f, place)) && favorites.length < MAX_FAVORITES) favorites.push(place);
    }
    return {
      favorites,
      last: sanitizePlace(raw.last),
      units: raw.units === 'imperial' ? 'imperial' : 'metric',
    };
  } catch {
    return defaultPrefs();
  }
}

export function savePrefs(prefs, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

/**
 * Adiciona ou remove dos favoritos.
 * @returns {{ favorites: object[], added: boolean, full: boolean }}
 */
export function toggleFavorite(favorites, place) {
  if (favorites.some((f) => samePlace(f, place))) {
    return { favorites: favorites.filter((f) => !samePlace(f, place)), added: false, full: false };
  }
  if (favorites.length >= MAX_FAVORITES) return { favorites, added: false, full: true };
  return { favorites: [...favorites, place], added: true, full: false };
}
