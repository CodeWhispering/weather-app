import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { KNOWN_CODES, describeWeather } from '../src/lib/codes.js';
import {
  clockTime,
  dayLabel,
  formatTemperature,
  longDate,
  nextHours,
  normalizeForecast,
  placeLabel,
  rangeBar,
  uvLevel,
  weekRange,
  windDirection,
} from '../src/lib/forecast.js';

const raw = JSON.parse(readFileSync(path.resolve(__dirname, 'fixtures/forecast-piracicaba.json'), 'utf8'));

describe('normalizeForecast', () => {
  const f = normalizeForecast(raw);

  it('extrai condições atuais, unidades e fuso', () => {
    expect(f.current).toMatchObject({ time: '2026-12-03T14:15', temperature: 29.6, apparent: 30.8, humidity: 48, code: 2, isDay: true, windSpeed: 11.2, windDirection: 135 });
    expect(f.units).toEqual({ temperature: '°C', wind: 'km/h', precipitation: 'mm' });
    expect(f.timezone).toBe('America/Sao_Paulo');
    expect(f.timezoneAbbreviation).toBe('GMT-3');
  });

  it('transforma colunas em linhas por dia e por hora', () => {
    expect(f.daily[2]).toMatchObject({ date: '2026-12-05', code: 95, max: 27.8, min: 19.8, precipitationProbability: 80, sunrise: '2026-12-05T05:16' });
    expect(f.hourly[0]).toMatchObject({ time: '2026-12-03T00:00', isDay: false });
    expect(f.hourly[12].isDay).toBe(true);
  });

  it('aceita valores nulos e colunas ausentes', () => {
    const copy = structuredClone(raw);
    copy.daily.uv_index_max[0] = null;
    delete copy.hourly.precipitation_probability;
    const g = normalizeForecast(copy);
    expect(g.daily[0].uvIndex).toBeNull();
    expect(g.hourly[0].precipitationProbability).toBeNull();
  });

  it('converte "mp/h" da API em "mph"', () => {
    const copy = structuredClone(raw);
    copy.current_units.wind_speed_10m = 'mp/h';
    copy.hourly_units.temperature_2m = '°F';
    expect(normalizeForecast(copy, 'imperial').units).toMatchObject({ wind: 'mph', temperature: '°F' });
  });

  it('rejeita colunas com tamanho diferente da coluna de tempo', () => {
    const copy = structuredClone(raw);
    copy.daily.temperature_2m_max.pop();
    expect(() => normalizeForecast(copy)).toThrow(/inconsistente/);
    expect(() => normalizeForecast({})).toThrow();
  });
});

describe('nextHours', () => {
  const { hourly } = normalizeForecast(raw);

  it('começa na hora cheia atual da cidade', () => {
    const hours = nextHours(hourly, '2026-12-03T14:15', 24);
    expect(hours).toHaveLength(24);
    expect(hours[0].time).toBe('2026-12-03T14:00');
    expect(hours.at(-1).time).toBe('2026-12-04T13:00');
  });

  it('para no fim dos dados disponíveis', () => {
    expect(nextHours(hourly, '2026-12-09T20:00', 24)).toHaveLength(4);
    expect(nextHours(hourly, '2027-01-01T00:00', 24)).toEqual([]);
  });
});

describe('formatação', () => {
  it('temperatura arredondada, sem "-0"', () => {
    expect(formatTemperature(29.6)).toBe('30°');
    expect(formatTemperature(-0.3)).toBe('0°');
    expect(formatTemperature(-4.6)).toBe('-5°');
    expect(formatTemperature(null)).toBe('—');
  });

  it('direção do vento em português', () => {
    expect(windDirection(0)).toMatchObject({ short: 'N', name: 'norte' });
    expect(windDirection(135).short).toBe('SE');
    expect(windDirection(260).short).toBe('O');
    expect(windDirection(350).short).toBe('N');
    expect(windDirection(-45).short).toBe('NO');
    expect(windDirection(null)).toBeNull();
  });

  it('horário local sem conversão de fuso', () => {
    expect(clockTime('2026-12-03T05:16')).toBe('05:16');
    expect(clockTime(undefined)).toBe('—');
  });

  it('rótulos de dia', () => {
    expect(dayLabel('2026-12-03', '2026-12-03')).toBe('Hoje');
    expect(dayLabel('2026-12-04', '2026-12-03')).toBe('Amanhã');
    expect(dayLabel('2026-12-05', '2026-12-03')).toBe('Sáb., 5');
    expect(dayLabel('2027-01-01', '2026-12-31')).toBe('Amanhã');
    expect(longDate('2026-12-03')).toBe('quinta-feira, 3 de dezembro');
  });

  it('escala de UV da OMS', () => {
    expect(uvLevel(2.9)).toBe('Baixo');
    expect(uvLevel(5)).toBe('Moderado');
    expect(uvLevel(7.9)).toBe('Alto');
    expect(uvLevel(10)).toBe('Muito alto');
    expect(uvLevel(11.3)).toBe('Extremo');
    expect(uvLevel(null)).toBeNull();
  });

  it('barras de mínima e máxima dentro da faixa da semana', () => {
    const { daily } = normalizeForecast(raw);
    const range = weekRange(daily);
    expect(range).toEqual({ min: 17.6, max: 31.2 });
    const bar = rangeBar(daily[0], range);
    expect(bar.left).toBeCloseTo(13.24, 1);
    expect(bar.left + bar.width).toBeCloseTo(100, 5);
    expect(rangeBar({ min: 20, max: 20 }, { min: 20, max: 20 }).width).toBe(4);
    expect(rangeBar({ min: null, max: 1 }, range)).toBeNull();
    expect(weekRange([])).toBeNull();
  });

  it('nome e região do lugar sem repetições', () => {
    expect(placeLabel({ name: 'Piracicaba', admin1: 'São Paulo', country: 'Brasil' })).toEqual({ title: 'Piracicaba', subtitle: 'São Paulo, Brasil' });
    expect(placeLabel({ name: 'Lisboa', admin1: 'Lisboa', country: 'Portugal' }).subtitle).toBe('Portugal');
    expect(placeLabel({ name: 'Mônaco', admin1: '', country: 'Mônaco' }).subtitle).toBe('');
  });
});

describe('describeWeather', () => {
  it('cobre todos os códigos WMO da documentação', () => {
    expect(KNOWN_CODES).toHaveLength(29);
    for (const code of KNOWN_CODES) {
      const d = describeWeather(code);
      expect(d.label).not.toBe('Condição indisponível');
      expect(d.sky).toMatch(/-(day)$/);
    }
  });

  it('troca sol por lua à noite', () => {
    expect(describeWeather(0, false)).toMatchObject({ icon: 'clear-night', sky: 'clear-night', label: 'Céu limpo' });
    expect(describeWeather(2, false).icon).toBe('partly-night');
    expect(describeWeather(61, false).icon).toBe('rain');
    expect(describeWeather(95, true).sky).toBe('storm-day');
  });

  it('tem fallback para códigos desconhecidos', () => {
    expect(describeWeather(42)).toMatchObject({ label: 'Condição indisponível', icon: 'unknown' });
    expect(describeWeather(null, false).sky).toBe('cloudy-night');
  });
});
