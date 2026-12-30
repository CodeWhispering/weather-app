/**
 * Códigos de condição do tempo da OMM (WMO), como usados pela Open-Meteo.
 * Tabela: https://open-meteo.com/en/docs (seção "WMO Weather interpretation codes").
 *
 * Cada código vira um rótulo em português, um ícone (símbolo do sprite SVG
 * em index.html) e um "céu" que define o fundo da página.
 */
const TABLE = {
  0: ['Céu limpo', 'clear', 'clear'],
  1: ['Predomínio de sol', 'partly', 'clear'],
  2: ['Parcialmente nublado', 'partly', 'cloudy'],
  3: ['Nublado', 'cloudy', 'cloudy'],
  45: ['Nevoeiro', 'fog', 'fog'],
  48: ['Nevoeiro com geada', 'fog', 'fog'],
  51: ['Garoa fraca', 'drizzle', 'rain'],
  53: ['Garoa moderada', 'drizzle', 'rain'],
  55: ['Garoa intensa', 'drizzle', 'rain'],
  56: ['Garoa congelante fraca', 'freezing', 'rain'],
  57: ['Garoa congelante intensa', 'freezing', 'rain'],
  61: ['Chuva fraca', 'rain', 'rain'],
  63: ['Chuva moderada', 'rain', 'rain'],
  65: ['Chuva forte', 'rain', 'rain'],
  66: ['Chuva congelante fraca', 'freezing', 'rain'],
  67: ['Chuva congelante forte', 'freezing', 'rain'],
  71: ['Neve fraca', 'snow', 'snow'],
  73: ['Neve moderada', 'snow', 'snow'],
  75: ['Neve forte', 'snow', 'snow'],
  77: ['Grãos de neve', 'snow', 'snow'],
  80: ['Pancadas de chuva fracas', 'rain', 'rain'],
  81: ['Pancadas de chuva moderadas', 'rain', 'rain'],
  82: ['Pancadas de chuva violentas', 'rain', 'storm'],
  85: ['Pancadas de neve fracas', 'snow', 'snow'],
  86: ['Pancadas de neve fortes', 'snow', 'snow'],
  95: ['Trovoada', 'storm', 'storm'],
  96: ['Trovoada com granizo fraco', 'storm', 'storm'],
  97: ['Trovoada forte', 'storm', 'storm'],
  99: ['Trovoada com granizo forte', 'storm', 'storm'],
};

/** Ícones que têm versão noturna (lua no lugar do sol). */
const NIGHT_ICONS = new Set(['clear', 'partly']);

/**
 * @param {number|null} code Código WMO
 * @param {boolean} [isDay=true]
 * @returns {{ code: number|null, label: string, icon: string, sky: string }}
 */
export function describeWeather(code, isDay = true) {
  const entry = TABLE[code];
  if (!entry) return { code: code ?? null, label: 'Condição indisponível', icon: 'unknown', sky: isDay ? 'cloudy-day' : 'cloudy-night' };
  const [label, icon, sky] = entry;
  return {
    code,
    label,
    icon: !isDay && NIGHT_ICONS.has(icon) ? `${icon}-night` : icon,
    sky: `${sky}-${isDay ? 'day' : 'night'}`,
  };
}

export const KNOWN_CODES = Object.keys(TABLE).map(Number);
