import '@fontsource/outfit/latin-300.css';
import '@fontsource/outfit/latin-400.css';
import '@fontsource/outfit/latin-500.css';
import '@fontsource/outfit/latin-600.css';
import './style.css';

import { WeatherError, createWeatherClient } from './lib/api.js';
import { createCache } from './lib/cache.js';
import { describeWeather } from './lib/codes.js';
import {
  clockTime,
  dayLabel,
  formatNumber,
  formatTemperature,
  longDate,
  nextHours,
  placeLabel,
  rangeBar,
  uvLevel,
  weekRange,
  windDirection,
} from './lib/forecast.js';
import { currentLocationPlace, formatCoordinates, getPosition } from './lib/geo.js';
import { loadPrefs, placeKey, samePlace, savePrefs, toggleFavorite } from './lib/places.js';
import { SUGGESTIONS } from './lib/suggestions.js';

const FORECAST_TTL = 15 * 60 * 1000;
const CACHE_MAX_AGE = 3 * 24 * 60 * 60 * 1000;
const SEARCH_DEBOUNCE = 250;

const $ = (sel) => document.querySelector(sel);
const app = $('#app');
const client = createWeatherClient();
const cache = createCache();
cache.prune(CACHE_MAX_AGE);

const state = {
  prefs: loadPrefs(),
  place: null,
  forecast: null,
  savedAt: 0,
  requestId: 0,
};

// ---------------------------------------------------------------- utilidades

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setIcon(svg, icon, label) {
  svg.querySelector('use').setAttribute('href', `#i-${icon}`);
  if (label) svg.setAttribute('aria-label', label);
}

const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

function showBanner(message, { retry = false } = {}) {
  $('#banner-text').textContent = message;
  $('#retry').hidden = !retry;
  $('#banner').hidden = false;
}

function hideBanner() {
  $('#banner').hidden = true;
}

// ---------------------------------------------------------------- previsão

async function loadPlace(place, { force = false } = {}) {
  const id = ++state.requestId;
  const units = state.prefs.units;
  const key = `${placeKey(place)}:${units}`;
  const cached = cache.get(key, FORECAST_TTL);

  state.place = place;
  state.prefs.last = place;
  savePrefs(state.prefs);
  renderFavorites();

  if (cached?.fresh && !force) {
    hideBanner();
    render(place, cached.value, cached.savedAt);
    return;
  }

  app.dataset.state = state.forecast ? 'refreshing' : 'loading';
  $('#dashboard').setAttribute('aria-busy', 'true');
  if (!state.forecast) showDashboardSkeleton(place);

  try {
    const forecast = await client.getForecast(place, { units });
    if (id !== state.requestId) return; // o usuário já pediu outra cidade
    cache.set(key, forecast);
    hideBanner();
    render(place, forecast, Date.now());
  } catch (error) {
    if (id !== state.requestId) return;
    const message = error instanceof WeatherError ? error.message : 'Não foi possível carregar a previsão.';
    if (cached) {
      render(place, cached.value, cached.savedAt);
      showBanner(`${message} Mostrando a previsão salva às ${timeFormat.format(cached.savedAt)}.`, { retry: true });
      app.dataset.stale = 'true';
    } else {
      app.dataset.state = 'error';
      state.forecast = null;
      $('#dashboard').hidden = true;
      $('#welcome').hidden = false;
      showBanner(message, { retry: true });
    }
  } finally {
    if (id === state.requestId) $('#dashboard').setAttribute('aria-busy', 'false');
  }
}

function showDashboardSkeleton(place) {
  const label = placeLabel(place);
  $('#welcome').hidden = true;
  $('#dashboard').hidden = false;
  $('#place-name').textContent = label.title;
  $('#place-region').textContent = place.isCurrentLocation ? formatCoordinates(place) : label.subtitle;
  $('#local-time').textContent = 'Carregando previsão…';
}

function render(place, forecast, savedAt) {
  state.forecast = forecast;
  state.savedAt = savedAt;
  app.dataset.state = 'ready';
  delete app.dataset.stale;
  $('#welcome').hidden = true;
  $('#dashboard').hidden = false;

  const { current, daily, units } = forecast;
  const today = daily[0];
  const condition = describeWeather(current.code, current.isDay);
  app.dataset.sky = condition.sky;

  const label = placeLabel(place);
  $('#place-name').textContent = label.title;
  $('#place-region').textContent = place.isCurrentLocation ? formatCoordinates(place) : label.subtitle;
  document.title = `${formatTemperature(current.temperature)} ${label.title} — Nimbo`;

  $('#local-time').textContent = `${longDate(current.time.slice(0, 10))} · ${clockTime(current.time)} no horário local`;
  setIcon($('#now-icon'), condition.icon);
  $('#now-temp').textContent = formatTemperature(current.temperature);
  $('#now-unit').textContent = units.temperature.replace('°', '');
  $('#now-condition').textContent = condition.label;
  $('#now-range').textContent = `Máx ${formatTemperature(today.max)} · Mín ${formatTemperature(today.min)}`;

  $('#d-feels').textContent = formatTemperature(current.apparent);
  $('#d-humidity').textContent = Number.isFinite(current.humidity) ? `${formatNumber(current.humidity)}%` : '—';
  const wind = windDirection(current.windDirection);
  $('#d-wind').textContent = Number.isFinite(current.windSpeed)
    ? `${formatNumber(current.windSpeed)} ${units.wind}${wind ? ` · ${wind.short}` : ''}`
    : '—';
  const arrow = $('#wind-arrow');
  arrow.hidden = !wind;
  if (wind) {
    // A direção indica de onde o vento vem; a seta aponta para onde ele vai.
    arrow.style.transform = `rotate(${wind.degrees}deg)`;
    $('#d-wind').title = `Vento de ${wind.name} (${Math.round(wind.degrees)}°)`;
  }
  const rainParts = [];
  if (Number.isFinite(today.precipitationProbability)) rainParts.push(`${today.precipitationProbability}%`);
  if (Number.isFinite(today.precipitationSum)) rainParts.push(`${formatNumber(today.precipitationSum, 1)} ${units.precipitation}`);
  $('#d-rain').textContent = rainParts.join(' · ') || '—';
  const uv = uvLevel(today.uvIndex);
  $('#d-uv').textContent = uv ? `${formatNumber(today.uvIndex, 1)} · ${uv}` : '—';
  $('#d-sun').textContent = today.sunrise ? `↑ ${clockTime(today.sunrise)}  ↓ ${clockTime(today.sunset)}` : '—';

  const meta = [`Atualizado às ${timeFormat.format(savedAt)}`];
  if (forecast.timezone) meta.push(`fuso ${forecast.timezone}${forecast.timezoneAbbreviation ? ` (${forecast.timezoneAbbreviation})` : ''}`);
  if (Number.isFinite(forecast.elevation)) meta.push(`altitude ${formatNumber(forecast.elevation)} m`);
  $('#now-meta').textContent = meta.join(' · ');

  renderFavToggle();
  renderHourly(forecast);
  renderDaily(forecast);
}

function renderHourly(forecast) {
  const hours = nextHours(forecast.hourly, forecast.current.time, 24);
  const track = $('#hourly');
  const tpl = $('#tpl-hour');
  const nodes = hours.map((hour, i) => {
    const node = tpl.content.firstElementChild.cloneNode(true);
    const condition = describeWeather(hour.code, hour.isDay);
    const time = i === 0 ? 'Agora' : clockTime(hour.time);
    node.querySelector('.hour__time').textContent = time;
    setIcon(node.querySelector('.hour__icon'), condition.icon, condition.label);
    node.querySelector('.hour__temp').textContent = formatTemperature(hour.temperature);
    const rain = node.querySelector('.hour__rain');
    const prob = hour.precipitationProbability;
    rain.textContent = Number.isFinite(prob) ? `${prob}%` : '—';
    rain.classList.toggle('is-low', !Number.isFinite(prob) || prob < 20);
    rain.title = 'Chance de chuva';
    node.setAttribute('aria-label', `${time}: ${formatTemperature(hour.temperature)}, ${condition.label}, chance de chuva ${Number.isFinite(prob) ? `${prob}%` : 'indisponível'}`);
    if (hour.time.endsWith('T00:00') && i > 0) node.classList.add('is-midnight');
    return node;
  });
  const line = buildHourlyLine(hours);
  track.replaceChildren(...nodes, line);
  // Alinha a linha ao espaço reservado em cada coluna (.hour__plot).
  const plot = track.querySelector('.hour__plot');
  if (plot) line.style.top = `${plot.offsetTop}px`;
}

/** Linha da temperatura sobre a faixa horária (SVG desenhado à mão, sem biblioteca). */
function buildHourlyLine(hours) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'hourly__line');
  svg.setAttribute('aria-hidden', 'true');
  const width = 72;
  const height = 40;
  const values = hours.map((h) => h.temperature).filter(Number.isFinite);
  svg.setAttribute('viewBox', `0 0 ${hours.length * width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  if (values.length < 2) return svg;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const pad = 6;
  const points = hours
    .map((h, i) => (Number.isFinite(h.temperature) ? [i * width + width / 2, height - pad - ((h.temperature - min) / span) * (height - pad * 2)] : null))
    .filter(Boolean);
  const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = document.createElementNS(NS, 'path');
  area.setAttribute('class', 'hourly__area');
  area.setAttribute('d', `${d} L${points.at(-1)[0]} ${height} L${points[0][0]} ${height} Z`);
  const line = document.createElementNS(NS, 'path');
  line.setAttribute('class', 'hourly__stroke');
  line.setAttribute('d', d);
  line.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(area, line);
  return svg;
}

function renderDaily(forecast) {
  const today = forecast.current.time.slice(0, 10);
  const range = weekRange(forecast.daily);
  const tpl = $('#tpl-day');
  const nodes = forecast.daily.map((day) => {
    const node = tpl.content.firstElementChild.cloneNode(true);
    const condition = describeWeather(day.code, true);
    const name = dayLabel(day.date, today);
    node.querySelector('.day__name').textContent = name;
    node.querySelector('.day__name').title = longDate(day.date);
    setIcon(node.querySelector('.day__icon'), condition.icon, condition.label);
    const rain = node.querySelector('.day__rain');
    const prob = day.precipitationProbability;
    rain.textContent = Number.isFinite(prob) && prob >= 10 ? `${prob}%` : '';
    rain.title = 'Chance de chuva';
    node.querySelector('.day__min').textContent = formatTemperature(day.min);
    node.querySelector('.day__max').textContent = formatTemperature(day.max);
    const bar = rangeBar(day, range);
    const fill = node.querySelector('.day__bar span');
    if (bar) {
      fill.style.left = `${bar.left}%`;
      fill.style.width = `${bar.width}%`;
    } else {
      fill.hidden = true;
    }
    if (day.date === today && range && Number.isFinite(forecast.current.temperature)) {
      const dot = el('i', 'day__now');
      const pos = ((forecast.current.temperature - range.min) / (range.max - range.min || 1)) * 100;
      dot.style.left = `${Math.min(Math.max(pos, 0), 100)}%`;
      node.querySelector('.day__bar').append(dot);
    }
    node.setAttribute(
      'aria-label',
      `${name}: ${condition.label}, mínima ${formatTemperature(day.min)}, máxima ${formatTemperature(day.max)}${Number.isFinite(prob) ? `, chance de chuva ${prob}%` : ''}`,
    );
    return node;
  });
  $('#daily').replaceChildren(...nodes);
}

// ---------------------------------------------------------------- favoritos

function renderFavorites() {
  const nav = $('#favorites');
  const { favorites } = state.prefs;
  nav.hidden = favorites.length === 0;
  nav.replaceChildren(
    ...favorites.map((place) => {
      const button = el('button', 'chip', place.name);
      button.type = 'button';
      button.title = placeLabel(place).subtitle || place.name;
      if (samePlace(place, state.place)) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => loadPlace(place));
      return button;
    }),
  );
}

function renderFavToggle() {
  const isFav = state.prefs.favorites.some((f) => samePlace(f, state.place));
  $('#fav-toggle').setAttribute('aria-pressed', String(isFav));
  $('#fav-label').textContent = isFav ? 'Favorita' : 'Favoritar';
}

$('#fav-toggle').addEventListener('click', () => {
  if (!state.place) return;
  const result = toggleFavorite(state.prefs.favorites, state.place);
  if (result.full) {
    showBanner('Você já tem 8 cidades favoritas. Remova uma para adicionar outra.');
    return;
  }
  state.prefs.favorites = result.favorites;
  savePrefs(state.prefs);
  renderFavorites();
  renderFavToggle();
});

// ---------------------------------------------------------------- busca

const searchInput = $('#search-input');
const searchList = $('#search-list');
const searchCache = new Map();
let searchTimer = 0;
let searchController = null;
let options = [];
let active = -1;

function openList() {
  searchList.hidden = false;
  searchInput.setAttribute('aria-expanded', 'true');
}

function closeList() {
  searchList.hidden = true;
  searchInput.setAttribute('aria-expanded', 'false');
  searchInput.removeAttribute('aria-activedescendant');
  active = -1;
}

function setActive(index) {
  const items = searchList.querySelectorAll('[role="option"]');
  if (items.length === 0) return;
  active = (index + items.length) % items.length;
  items.forEach((item, i) => item.setAttribute('aria-selected', String(i === active)));
  searchInput.setAttribute('aria-activedescendant', items[active].id);
  items[active].scrollIntoView({ block: 'nearest' });
}

function renderOptions(query, places) {
  options = places;
  active = -1;
  if (places.length === 0) {
    searchList.replaceChildren(el('li', 'search__empty', `Nenhuma cidade encontrada para “${query}”.`));
    $('#search-status').textContent = 'Nenhuma cidade encontrada.';
  } else {
    searchList.replaceChildren(
      ...places.map((place, i) => {
        const li = el('li', 'search__option');
        li.id = `place-option-${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        const label = placeLabel(place);
        li.append(el('span', 'search__name', label.title), el('span', 'search__region', label.subtitle));
        if (place.countryCode) li.append(el('span', 'search__cc', place.countryCode));
        li.addEventListener('mousedown', (event) => event.preventDefault());
        li.addEventListener('click', () => choose(i));
        return li;
      }),
    );
    $('#search-status').textContent = `${places.length} ${places.length === 1 ? 'cidade encontrada' : 'cidades encontradas'}.`;
  }
  openList();
}

function choose(index) {
  const place = options[index];
  if (!place) return;
  closeList();
  searchInput.value = '';
  searchInput.blur();
  loadPlace(place);
}

async function runSearch(query) {
  const key = query.toLocaleLowerCase('pt-BR');
  if (searchCache.has(key)) {
    renderOptions(query, searchCache.get(key));
    return;
  }
  searchController?.abort();
  searchController = new AbortController();
  $('#search-spinner').hidden = false;
  try {
    const places = await client.searchPlaces(query, { signal: searchController.signal });
    if (searchCache.size > 30) searchCache.delete(searchCache.keys().next().value);
    searchCache.set(key, places);
    if (searchInput.value.trim() === query) renderOptions(query, places);
  } catch (error) {
    if (error.kind === 'aborted') return;
    searchList.replaceChildren(el('li', 'search__empty search__empty--error', error.message));
    openList();
  } finally {
    $('#search-spinner').hidden = true;
  }
}

searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const query = searchInput.value.trim().replace(/\s+/g, ' ');
  if (query.length < 2) {
    searchController?.abort();
    $('#search-spinner').hidden = true;
    closeList();
    return;
  }
  searchTimer = setTimeout(() => runSearch(query), SEARCH_DEBOUNCE);
});

searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (searchList.hidden && options.length) openList();
    event.preventDefault();
    setActive(active + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (!searchList.hidden && options.length) choose(active >= 0 ? active : 0);
  } else if (event.key === 'Escape') {
    if (!searchList.hidden) {
      event.preventDefault();
      closeList();
    }
  }
});

searchInput.addEventListener('blur', () => setTimeout(closeList, 120));
searchInput.addEventListener('focus', () => {
  if (searchInput.value.trim().length >= 2 && searchList.children.length) openList();
});

document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input, textarea, select, [contenteditable="true"]');
  if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    searchInput.focus();
  }
});

// ---------------------------------------------------------------- localização

const locateButton = $('#locate');
locateButton.addEventListener('click', async () => {
  locateButton.disabled = true;
  locateButton.querySelector('span').textContent = 'Localizando…';
  try {
    const position = await getPosition();
    hideBanner();
    await loadPlace(currentLocationPlace(position));
  } catch (error) {
    showBanner(error.message);
  } finally {
    locateButton.disabled = false;
    locateButton.querySelector('span').textContent = 'Minha localização';
  }
});

// ---------------------------------------------------------------- unidades

function renderUnits() {
  for (const button of document.querySelectorAll('[data-units]')) {
    button.setAttribute('aria-checked', String(button.dataset.units === state.prefs.units));
  }
}

for (const button of document.querySelectorAll('[data-units]')) {
  button.addEventListener('click', () => {
    if (state.prefs.units === button.dataset.units) return;
    state.prefs.units = button.dataset.units;
    savePrefs(state.prefs);
    renderUnits();
    if (state.place) loadPlace(state.place);
  });
}

// ---------------------------------------------------------------- demais eventos

$('#retry').addEventListener('click', () => {
  hideBanner();
  if (state.place) loadPlace(state.place, { force: true });
});
$('#banner-close').addEventListener('click', hideBanner);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.place && Date.now() - state.savedAt > FORECAST_TTL) {
    loadPlace(state.place);
  }
});

$('#suggestions').replaceChildren(
  ...SUGGESTIONS.map((place) => {
    const button = el('button', 'chip chip--light', place.name);
    button.type = 'button';
    button.addEventListener('click', () => loadPlace(place));
    return button;
  }),
);

// ---------------------------------------------------------------- início

renderUnits();
renderFavorites();
if (state.prefs.last) loadPlace(state.prefs.last);
