/**
 * Normalização e formatação da previsão da Open-Meteo.
 *
 * Com `timezone=auto` a API devolve horários locais da cidade consultada no
 * formato "AAAA-MM-DDTHH:MM", sem fuso. Por isso as datas são tratadas como
 * texto: convertê-las com `new Date()` aplicaria o fuso do navegador e
 * mostraria o horário errado para cidades de outros fusos.
 */

const DEFAULT_UNITS = {
  metric: { temperature: '°C', wind: 'km/h', precipitation: 'mm' },
  imperial: { temperature: '°F', wind: 'mph', precipitation: 'inch' },
};

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function column(block, key, length) {
  const values = block?.[key];
  if (values === undefined) return Array(length).fill(null);
  if (!Array.isArray(values) || values.length !== length) throw new Error(`Coluna "${key}" inconsistente`);
  return values;
}

function unitLabel(unit, fallback) {
  if (typeof unit !== 'string' || !unit) return fallback;
  return unit === 'mp/h' || unit === 'mph' ? 'mph' : unit;
}

/**
 * @param {any} body Resposta de /v1/forecast
 * @param {'metric'|'imperial'} unitSystem
 */
export function normalizeForecast(body, unitSystem = 'metric') {
  const current = body?.current;
  if (!current || typeof current.time !== 'string' || num(current.temperature_2m) === null) {
    throw new Error('Bloco "current" ausente ou incompleto');
  }

  const hourlyTimes = body.hourly?.time;
  const dailyTimes = body.daily?.time;
  if (!Array.isArray(hourlyTimes) || !Array.isArray(dailyTimes) || dailyTimes.length === 0) {
    throw new Error('Blocos "hourly" e "daily" ausentes');
  }

  const fallback = DEFAULT_UNITS[unitSystem] ?? DEFAULT_UNITS.metric;
  const units = {
    temperature: unitLabel(body.hourly_units?.temperature_2m ?? body.current_units?.temperature_2m, fallback.temperature),
    wind: unitLabel(body.current_units?.wind_speed_10m, fallback.wind),
    precipitation: unitLabel(body.daily_units?.precipitation_sum, fallback.precipitation),
  };

  const h = hourlyTimes.length;
  const hTemp = column(body.hourly, 'temperature_2m', h);
  const hProb = column(body.hourly, 'precipitation_probability', h);
  const hCode = column(body.hourly, 'weather_code', h);
  const hDay = column(body.hourly, 'is_day', h);

  const d = dailyTimes.length;
  const dCode = column(body.daily, 'weather_code', d);
  const dMax = column(body.daily, 'temperature_2m_max', d);
  const dMin = column(body.daily, 'temperature_2m_min', d);
  const dProb = column(body.daily, 'precipitation_probability_max', d);
  const dSum = column(body.daily, 'precipitation_sum', d);
  const dRise = column(body.daily, 'sunrise', d);
  const dSet = column(body.daily, 'sunset', d);
  const dUv = column(body.daily, 'uv_index_max', d);

  return {
    unitSystem,
    units,
    timezone: typeof body.timezone === 'string' ? body.timezone : '',
    timezoneAbbreviation: typeof body.timezone_abbreviation === 'string' ? body.timezone_abbreviation : '',
    elevation: num(body.elevation),
    current: {
      time: current.time,
      temperature: current.temperature_2m,
      apparent: num(current.apparent_temperature),
      humidity: num(current.relative_humidity_2m),
      precipitation: num(current.precipitation),
      code: num(current.weather_code),
      isDay: current.is_day !== 0,
      windSpeed: num(current.wind_speed_10m),
      windDirection: num(current.wind_direction_10m),
    },
    hourly: hourlyTimes.map((time, i) => ({
      time,
      temperature: num(hTemp[i]),
      precipitationProbability: num(hProb[i]),
      code: num(hCode[i]),
      isDay: hDay[i] !== 0,
    })),
    daily: dailyTimes.map((date, i) => ({
      date,
      code: num(dCode[i]),
      max: num(dMax[i]),
      min: num(dMin[i]),
      precipitationProbability: num(dProb[i]),
      precipitationSum: num(dSum[i]),
      sunrise: typeof dRise[i] === 'string' ? dRise[i] : null,
      sunset: typeof dSet[i] === 'string' ? dSet[i] : null,
      uvIndex: num(dUv[i]),
    })),
  };
}

/**
 * Próximas `count` horas a partir da hora atual da cidade (inclusive).
 * O horário atual vem em intervalos de 15 min ("14:15"); a hora cheia
 * correspondente é "14:00".
 */
export function nextHours(hourly, currentTime, count = 24) {
  const hourKey = String(currentTime).slice(0, 13);
  let start = hourly.findIndex((h) => h.time.slice(0, 13) === hourKey);
  if (start === -1) start = hourly.findIndex((h) => h.time > currentTime);
  if (start === -1) return [];
  return hourly.slice(start, start + count);
}

const COMPASS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
const COMPASS_NAMES = {
  N: 'norte', NE: 'nordeste', L: 'leste', SE: 'sudeste', S: 'sul', SO: 'sudoeste', O: 'oeste', NO: 'noroeste',
};

/** Direção de onde o vento sopra, em 8 pontos (rosa dos ventos em português). */
export function windDirection(degrees) {
  if (!Number.isFinite(degrees)) return null;
  const normalized = ((degrees % 360) + 360) % 360;
  const short = COMPASS[Math.round(normalized / 45) % 8];
  return { short, name: COMPASS_NAMES[short], degrees: normalized };
}

export function formatTemperature(value) {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  return `${Object.is(rounded, -0) ? 0 : rounded}°`;
}

export function formatNumber(value, digits = 0) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
}

/** "2026-12-03T14:15" → "14:15" */
export function clockTime(isoLocal) {
  const match = /T(\d{2}):(\d{2})/.exec(String(isoLocal ?? ''));
  return match ? `${match[1]}:${match[2]}` : '—';
}

const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
const longFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

function utcNoon(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** Rótulo do dia na lista de 7 dias: "Hoje", "Amanhã" ou "sex., 5". */
export function dayLabel(date, today) {
  if (date === today) return 'Hoje';
  const diff = Math.round((utcNoon(date) - utcNoon(today)) / 86400000);
  if (diff === 1) return 'Amanhã';
  return weekdayFormat.format(utcNoon(date)).replace(/^\w/, (c) => c.toUpperCase());
}

/** "quinta-feira, 3 de dezembro" */
export function longDate(date) {
  return longFormat.format(utcNoon(date));
}

/** Extremos da semana, usados para posicionar as barras de mínima/máxima. */
export function weekRange(daily) {
  const values = daily.flatMap((d) => [d.min, d.max]).filter(Number.isFinite);
  if (values.length === 0) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** Posição (em %) da barra de um dia dentro da faixa da semana. */
export function rangeBar(day, range) {
  if (!range || !Number.isFinite(day.min) || !Number.isFinite(day.max)) return null;
  const span = range.max - range.min || 1;
  const left = ((day.min - range.min) / span) * 100;
  const width = Math.max(((day.max - day.min) / span) * 100, 4);
  return { left: Math.min(left, 100 - width), width };
}

/** Escala de UV da OMS. */
export function uvLevel(uv) {
  if (!Number.isFinite(uv)) return null;
  if (uv < 3) return 'Baixo';
  if (uv < 6) return 'Moderado';
  if (uv < 8) return 'Alto';
  if (uv < 11) return 'Muito alto';
  return 'Extremo';
}

/** "Piracicaba" + "São Paulo, Brasil" */
export function placeLabel(place) {
  const region = [place.admin1, place.country].filter((part, i, all) => part && all.indexOf(part) === i);
  if (region[0] === place.name) region.shift();
  return { title: place.name, subtitle: region.join(', ') };
}
