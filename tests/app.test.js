// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY } from '../src/lib/places.js';

const html = readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
const fixture = (name) => readFileSync(path.resolve(__dirname, 'fixtures', name), 'utf8');
const $ = (s) => document.querySelector(s);

// Respostas simuladas da Open-Meteo, registradas em arrays simples.
const requests = [];
let offline = false;

async function fakeFetch(url) {
  requests.push(String(url));
  if (offline) throw new TypeError('Failed to fetch');
  const u = new URL(url);
  if (u.hostname.startsWith('geocoding')) {
    const name = u.searchParams.get('name');
    return new Response(name.startsWith('Pira') ? fixture('geocoding-piracicaba.json') : '{"generationtime_ms":0.3}');
  }
  return new Response(fixture('forecast-piracicaba.json'));
}

function type(text) {
  const input = $('#search-input');
  input.value = text;
  input.dispatchEvent(new Event('input'));
}
function key(k) {
  $('#search-input').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
}

beforeAll(async () => {
  document.documentElement.innerHTML = html.replace(/<script[\s\S]*?<\/script>/g, '');
  Element.prototype.scrollIntoView = () => {};
  globalThis.fetch = fakeFetch;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await import('../src/main.js');
});

describe('Nimbo', () => {
  it('abre na tela de boas-vindas com sugestões', () => {
    expect($('#app').dataset.state).toBe('welcome');
    expect($('#welcome').hidden).toBe(false);
    expect($('#dashboard').hidden).toBe(true);
    expect([...document.querySelectorAll('#suggestions .chip')].map((b) => b.textContent)).toContain('São Paulo');
  });

  it('busca cidades com atraso e não repete a mesma consulta', async () => {
    type('P');
    await vi.advanceTimersByTimeAsync(400);
    expect(requests).toHaveLength(0);

    type('Pira');
    type('Piracicaba');
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect($('#search-list').hidden).toBe(false));
    expect(requests.filter((r) => r.includes('geocoding'))).toHaveLength(1);
    const options = document.querySelectorAll('#search-list [role="option"]');
    expect(options).toHaveLength(2);
    expect(options[0].textContent).toContain('São Paulo, Brasil');
    expect($('#search-input').getAttribute('aria-expanded')).toBe('true');
  });

  it('navega pelas opções com o teclado e abre a cidade escolhida', async () => {
    key('ArrowDown');
    key('ArrowDown');
    key('ArrowUp');
    expect($('#search-input').getAttribute('aria-activedescendant')).toBe('place-option-0');
    key('Enter');
    await vi.waitFor(() => expect($('#app').dataset.state).toBe('ready'));
    expect($('#search-list').hidden).toBe(true);
    expect($('#place-name').textContent).toBe('Piracicaba');
    expect($('#now-temp').textContent).toBe('30°');
    expect($('#now-condition').textContent).toBe('Parcialmente nublado');
    expect($('#local-time').textContent).toBe('quinta-feira, 3 de dezembro · 14:15 no horário local');
    expect($('#d-wind').textContent).toBe('11 km/h · SE');
    expect($('#d-uv').textContent).toBe('11,3 · Extremo');
    expect($('#app').dataset.sky).toBe('cloudy-day');
    expect(document.querySelectorAll('#hourly .hour')).toHaveLength(24);
    expect($('#hourly .hour__time').textContent).toBe('Agora');
    const days = [...document.querySelectorAll('#daily .day__name')].map((d) => d.textContent);
    expect(days.slice(0, 3)).toEqual(['Hoje', 'Amanhã', 'Sáb., 5']);
    expect(document.title).toBe('30° Piracicaba — Nimbo');
  });

  it('mostra aviso quando a busca não encontra nada', async () => {
    type('Cidade Inexistente');
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect($('.search__empty')).not.toBeNull());
    expect($('.search__empty').textContent).toContain('Nenhuma cidade encontrada');
    key('Escape');
    expect($('#search-list').hidden).toBe(true);
  });

  it('favorita a cidade e salva a preferência', () => {
    $('#fav-toggle').click();
    expect($('#fav-toggle').getAttribute('aria-pressed')).toBe('true');
    expect($('#favorites').hidden).toBe(false);
    expect($('#favorites .chip').getAttribute('aria-current')).toBe('true');
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(saved.favorites[0].name).toBe('Piracicaba');
    expect(saved.last.name).toBe('Piracicaba');
  });

  it('troca para Fahrenheit e busca de novo com as unidades certas', async () => {
    const before = requests.length;
    $('[data-units="imperial"]').click();
    await vi.waitFor(() => expect(requests.length).toBe(before + 1));
    expect(requests.at(-1)).toContain('temperature_unit=fahrenheit');
    expect($('[data-units="imperial"]').getAttribute('aria-checked')).toBe('true');
    $('[data-units="metric"]').click();
    await vi.waitFor(() => expect($('#app').dataset.state).toBe('ready'));
  });

  it('usa o cache dentro do prazo, sem nova requisição', async () => {
    const before = requests.length;
    $('#favorites .chip').click();
    await vi.waitFor(() => expect($('#app').dataset.state).toBe('ready'));
    expect(requests.length).toBe(before);
  });

  it('sem internet, mostra a última previsão salva com aviso', async () => {
    offline = true;
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    $('#favorites .chip').click();
    await vi.waitFor(() => expect($('#banner').hidden).toBe(false));
    expect($('#banner-text').textContent).toMatch(/Sem conexão.*previsão salva/);
    expect($('#app').dataset.stale).toBe('true');
    expect($('#place-name').textContent).toBe('Piracicaba');

    offline = false;
    $('#retry').click();
    await vi.waitFor(() => expect($('#app').dataset.stale).toBeUndefined());
    expect($('#banner').hidden).toBe(true);
  });

  it('sem internet e sem cache, mostra erro com "Tentar novamente"', async () => {
    offline = true;
    $('#suggestions .chip').click(); // São Paulo nunca foi consultada
    await vi.waitFor(() => expect($('#app').dataset.state).toBe('error'));
    expect($('#retry').hidden).toBe(false);
    expect($('#welcome').hidden).toBe(false);
    offline = false;
    $('#retry').click();
    await vi.waitFor(() => expect($('#app').dataset.state).toBe('ready'));
    expect($('#place-name').textContent).toBe('São Paulo');
  });

  it('avisa quando a geolocalização não está disponível', async () => {
    $('#locate').click();
    await vi.waitFor(() => expect($('#banner').hidden).toBe(false));
    expect($('#banner-text').textContent).toMatch(/geolocalização|HTTPS/);
    expect($('#locate').disabled).toBe(false);
  });

  it('atalho "/" leva o foco para a busca', () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe($('#search-input'));
  });
});
