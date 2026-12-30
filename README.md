![Nimbo — Previsão do Tempo](.github/banner.png)

# Nimbo — Previsão do Tempo

[![Testes](https://github.com/CodeWhispering/weather-app/actions/workflows/testes.yml/badge.svg)](https://github.com/CodeWhispering/weather-app/actions/workflows/testes.yml)

App de previsão do tempo com **busca de cidades com autocompletar**, **sua localização**, condições atuais, **próximas 24 horas** e **próximos 7 dias**, usando os dados abertos da [Open-Meteo](https://open-meteo.com). Não precisa de chave de API.

![Nimbo — desktop](screenshots/desktop.png)

## O problema

Muitos apps de clima são cheios de anúncios, pedem cadastro ou escondem o que importa. O Nimbo mostra em uma tela só o que você precisa para decidir o dia (temperatura, sensação, chance de chuva, vento, UV, nascer e pôr do sol) e mantém suas cidades favoritas a um clique. Se a internet cair, ele continua mostrando a última previsão salva, deixando claro que ela é antiga.

## Funcionalidades

- **Busca com autocompletar** (combobox acessível): atraso de 250 ms entre teclas, cancelamento da busca anterior (`AbortController`), cache das buscas na sessão, navegação com ↑ ↓ Enter Esc
- **Minha localização** via Geolocation API, com mensagens claras para permissão negada, tempo esgotado e página sem HTTPS
- **Agora**: temperatura, condição, sensação térmica, umidade, vento com direção (rosa dos ventos em português e seta), chuva do dia, índice UV com a escala da OMS, nascer e pôr do sol
- **Próximas 24 horas** com linha de temperatura em SVG e chance de chuva por hora
- **Próximos 7 dias** com barras de mínima e máxima na escala da semana e marcador da temperatura atual
- **Horário local da cidade** (`timezone=auto`), mesmo que ela esteja em outro fuso
- **°C / °F**: troca também o vento (km/h ↔ mph) e a chuva (mm ↔ polegadas)
- **Favoritos** (até 8) e reabertura automática da última cidade
- **Cache de 15 minutos** por cidade e unidade; **modo offline** com a última previsão salva e botão "Tentar novamente"
- O fundo do cartão principal muda conforme a condição e se é dia ou noite (12 "céus")
- Ícones SVG próprios para cada condição; os 29 códigos meteorológicos da OMM traduzidos
- Atalho `/` para buscar; tema escuro automático; responsivo do celular ao desktop

## Tecnologias

- **JavaScript (ES Modules)**, sem framework
- **Vite** e **Vitest** (com jsdom)
- **Fetch API**, `AbortController`, Geolocation API, `Intl`
- SVG desenhado à mão (ícones e gráfico), sem bibliotecas
- Fonte Outfit via `@fontsource` (sem chamadas ao Google Fonts)

## APIs usadas

| Uso | Endpoint |
|---|---|
| Busca de cidades | `GET https://geocoding-api.open-meteo.com/v1/search?name=…&count=8&language=pt` |
| Previsão | `GET https://api.open-meteo.com/v1/forecast?latitude=…&longitude=…&current=…&hourly=…&daily=…&timezone=auto` |

A Open-Meteo é gratuita para **uso não comercial**, com limite de 10.000 chamadas por dia, e exige atribuição. Os dados são licenciados sob **CC BY 4.0**: o rodapé do app traz o crédito e o link da licença. Para uso comercial, consulte os planos em [open-meteo.com/en/pricing](https://open-meteo.com/en/pricing).

## Estrutura

```
weather-app/
├── index.html            # Estrutura da página e sprite de ícones SVG
├── public/favicon.svg
├── src/
│   ├── main.js           # Estado, eventos e renderização
│   ├── style.css
│   └── lib/
│       ├── api.js        # Cliente HTTP: timeout, cancelamento e erros tipados
│       ├── forecast.js   # Normalização da resposta e formatação (puro)
│       ├── codes.js      # Códigos da OMM → rótulo, ícone e "céu"
│       ├── places.js     # Favoritos, última cidade e unidades (localStorage validado)
│       ├── cache.js      # Cache com prazo que preserva dados vencidos para o modo offline
│       ├── geo.js        # Geolocalização em Promise com erros em português
│       └── suggestions.js
├── tests/                # Vitest + fixtures no formato da API
└── screenshots/
```

## Instalação

> **No Windows:** dois cliques em `iniciar.bat` instalam as dependências (só na primeira vez) e abrem o projeto.

Requisitos: **Node.js 20+** e npm.

```bash
git clone https://github.com/CodeWhispering/weather-app.git
cd weather-app
npm install
```

Não há variáveis de ambiente: as APIs são públicas e não usam chave.

## Execução

```bash
npm run dev       # http://localhost:5173
npm run build     # gera dist/
npm run preview   # serve o build
```

A geolocalização só funciona em `localhost` ou em HTTPS (exigência dos navegadores).

## Testes

```bash
npm test
```

51 testes, sem acesso à internet: o `fetch` é substituído por respostas gravadas em `tests/fixtures/`, no formato documentado da Open-Meteo. Eles cobrem:

- o cliente da API (parâmetros, unidades, ausência de resultados, erros HTTP com o motivo da API, falha de rede, timeout, JSON inválido e cancelamento);
- a normalização da previsão (colunas inconsistentes, valores nulos, unidades) e as formatações;
- favoritos e preferências (dados corrompidos ou adulterados, storage indisponível), cache e geolocalização;
- a interface inteira em jsdom: busca com atraso, teclado, favoritos, troca de unidades, cache, modo offline e erro sem cache.

## Exemplos de uso

| Ação | Resultado |
|---|---|
| Digitar `Pira` e pressionar ↓ Enter | Abre Piracicaba (São Paulo, Brasil) |
| Clicar em "Minha localização" | Previsão para as suas coordenadas, ex.: "22,73° S, 47,65° O" |
| Clicar em °F | 30 °C vira 85 °F e o vento passa para mph |
| Abrir uma cidade favorita sem internet | Previsão salva + aviso "Mostrando a previsão salva às 14:02" |

## Capturas de tela

| Busca | À noite | Mobile |
|---|---|---|
| ![Busca](screenshots/search.png) | ![Noite](screenshots/night.png) | ![Mobile](screenshots/mobile.png) |

![Tela inicial](screenshots/welcome.png)

> As capturas foram geradas por um teste automatizado num ambiente sem acesso à internet, com respostas simuladas no formato oficial da Open-Meteo. Por isso os valores mostrados são ilustrativos. Com `npm run dev`, o app usa a previsão real.

## Licença

MIT. Dados meteorológicos © Open-Meteo, licença CC BY 4.0.
