/**
 * Atalhos da tela inicial. Coordenadas do centro de cada cidade (GeoNames).
 * Ao clicar, a previsão é buscada normalmente na Open-Meteo.
 */
export const SUGGESTIONS = [
  { name: 'São Paulo', admin1: 'São Paulo', country: 'Brasil', countryCode: 'BR', latitude: -23.5475, longitude: -46.63611, timezone: 'America/Sao_Paulo' },
  { name: 'Rio de Janeiro', admin1: 'Rio de Janeiro', country: 'Brasil', countryCode: 'BR', latitude: -22.90642, longitude: -43.18223, timezone: 'America/Sao_Paulo' },
  { name: 'Brasília', admin1: 'Distrito Federal', country: 'Brasil', countryCode: 'BR', latitude: -15.77972, longitude: -47.92972, timezone: 'America/Sao_Paulo' },
  { name: 'Salvador', admin1: 'Bahia', country: 'Brasil', countryCode: 'BR', latitude: -12.97111, longitude: -38.51083, timezone: 'America/Bahia' },
  { name: 'Porto Alegre', admin1: 'Rio Grande do Sul', country: 'Brasil', countryCode: 'BR', latitude: -30.03306, longitude: -51.23, timezone: 'America/Sao_Paulo' },
  { name: 'Manaus', admin1: 'Amazonas', country: 'Brasil', countryCode: 'BR', latitude: -3.10194, longitude: -60.025, timezone: 'America/Manaus' },
  { name: 'Lisboa', admin1: 'Lisboa', country: 'Portugal', countryCode: 'PT', latitude: 38.71667, longitude: -9.13333, timezone: 'Europe/Lisbon' },
].map((place) => ({ id: null, population: 0, ...place }));
