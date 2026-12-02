import { getWeather, temperature, weatherCondition } from './weather.js';

const PAGE_SIZE = 6;
const featured = ['JPN', 'FRA', 'BRA', 'CAN', 'AUS', 'ZAF', 'IND', 'NZL', 'BGD'];
const localFlags = new Set(['JP', 'FR', 'BR', 'CA', 'AU', 'ZA', 'IN', 'NZ', 'BD', 'DE', 'US', 'GB']);
const byId = (id) => document.getElementById(id);
const ui = {
  form: byId('country-search'),
  search: byId('search-input'),
  clear: byId('search-clear'),
  shortcut: byId('search-shortcut'),
  heading: byId('explore-title'),
  regions: byId('region-filters'),
  sort: byId('country-sort'),
  grid: byId('country-grid'),
  count: byId('result-count'),
  message: byId('results-message'),
  more: byId('more-results'),
  moreButton: byId('load-more'),
  source: byId('country-source'),
  dialog: byId('weather-dialog'),
  weatherTitle: byId('weather-title'),
  weatherLocation: byId('weather-location'),
  weatherStatus: byId('weather-status'),
  weatherContent: byId('weather-content'),
};

const state = {
  countries: [],
  status: 'loading',
  region: 'all',
  query: '',
  sort: 'featured',
  limit: PAGE_SIZE,
  unit: preferredUnit(),
};

let weatherCountry = null;
let weatherRequest = null;
let weatherTrigger = null;

const collator = new Intl.Collator('en', { sensitivity: 'base' });
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const localTime = new Intl.DateTimeFormat('en', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('en', { timeZone: 'UTC', weekday: 'long' });
const htmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (text) => String(text ?? '').replace(/[&<>"']/g, (char) => htmlEscapes[char]);
const icon = (name, classes = '') => `<svg class="icon ${classes}" aria-hidden="true"><use href="./assets/icons.svg#${name}"/></svg>`;

function preferredUnit() {
  try {
    return localStorage.getItem('atlas-air-unit') === 'f' ? 'f' : 'c';
  } catch {
    return 'c';
  }
}

function updateUnitButtons() {
  document.querySelectorAll('button[data-unit]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.unit === state.unit));
  });
}

function setUnit(unit) {
  if (unit !== 'c' && unit !== 'f') return;
  state.unit = unit;
  try { localStorage.setItem('atlas-air-unit', unit); } catch { /* The setting still works for this visit. */ }
  updateUnitButtons();
  ui.weatherContent.querySelectorAll('[data-temp]').forEach((node) => {
    node.textContent = temperature(Number(node.dataset.temp), unit, node.hasAttribute('data-compact'));
  });
}

function searchable(text) {
  return text.normalize('NFKD').toLocaleLowerCase('en')
    .replace(/\p{Mark}/gu, '')
    .replace(/['’.]/g, '')
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
}

async function loadCountries() {
  state.status = 'loading';
  renderCountries();
  try {
    const response = await fetch('./data/countries.json', { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Country catalog returned HTTP ${response.status}`);
    const { countries, source, asOf } = await response.json();
    if (!Array.isArray(countries) || !countries.length) throw new Error('No country data was returned');

    state.countries = countries.map((country) => ({
      ...country,
      searchTerms: [country.name, ...country.aliases, country.code, country.alpha2, country.capital].filter(Boolean).map(searchable),
    }));
    state.status = 'ready';

    if (source === 'snapshot' && /^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
      const date = new Date(`${asOf}T12:00:00Z`);
      ui.source.textContent = `Country data snapshot · ${date.toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`;
    } else if (source === 'live') {
      ui.source.textContent = 'Live REST Countries data and capital-city forecasts.';
    }
  } catch {
    state.status = 'error';
  }
  renderCountries();
}

function matchesAndSort() {
  const query = searchable(state.query);
  const visible = state.countries.filter((country) => (
    (state.region === 'all' || country.region === state.region)
    && (!query || country.searchTerms.some((text) => text.includes(query)))
  ));
  const relevance = (country) => {
    if (!query || country.searchTerms.includes(query)) return 0;
    return country.searchTerms.some((text) => text.startsWith(query)) ? 1 : 2;
  };
  const nameSort = (a, b) => collator.compare(a.name, b.name);
  const featuredRank = (country) => {
    const rank = featured.indexOf(country.code);
    return rank === -1 ? featured.length : rank;
  };

  return visible.sort((a, b) => {
    if (state.sort === 'name-asc') return nameSort(a, b);
    if (state.sort === 'name-desc') return nameSort(b, a);
    if (state.sort === 'population') return (b.population ?? -1) - (a.population ?? -1) || nameSort(a, b);
    return relevance(a) - relevance(b) || featuredRank(a) - featuredRank(b) || nameSort(a, b);
  });
}

function flagMarkup(country, index) {
  const identity = escape(country.name);
  const local = localFlags.has(country.alpha2) ? `./assets/flags/${country.alpha2.toLowerCase()}.svg` : '';
  const remote = country.flag?.startsWith('https://') ? country.flag : '';
  const src = local || remote;

  return `<div class="flag-frame">
    ${src ? `<img class="flag-image" src="${escape(src)}" alt="Flag of ${identity}" loading="${index < PAGE_SIZE ? 'eager' : 'lazy'}" decoding="async"${local && remote ? ` data-remote="${escape(remote)}"` : ''}>` : ''}
    <span class="flag-fallback" role="img" aria-label="Flag unavailable for ${identity}"${src ? ' hidden' : ''}>${escape(country.alpha2 || country.code)}</span>
  </div>`;
}

function fact(label, value, symbol) {
  return `<div><dt>${icon(symbol)} ${label}</dt><dd>${escape(value)}</dd></div>`;
}

function countryCard(country, index) {
  const region = country.region === 'Antarctic' ? 'Antarctica' : country.region;
  const population = Number.isFinite(country.population) ? number.format(country.population) : '—';
  const area = Number.isFinite(country.area) ? `${number.format(country.area)} km²` : '—';
  return `<article class="country-card">
    <div class="flag-banner" data-region="${escape(country.region)}">
      ${flagMarkup(country, index)}
      <span class="region-badge">${escape(region)}</span>
    </div>
    <div class="card-body">
      <div class="card-heading"><h3>${escape(country.name)}</h3><span class="country-code">${escape(country.alpha2 || country.code)}</span></div>
      <dl class="card-facts">
        ${fact('Capital', country.capital || '—', 'pin')}
        ${fact('Population', population, 'people')}
        ${fact('Area', area, 'area')}
      </dl>
      <button type="button" class="weather-button" data-weather="${escape(country.code)}" aria-haspopup="dialog" aria-label="Weather details for ${escape(country.name)}">
        ${icon('cloud-sun')} Weather details ${icon('arrow-right', 'action-arrow')}
      </button>
    </div>
  </article>`;
}

function messageMarkup({ symbol, title, description, action, actionText }) {
  return `<span class="message-icon">${icon(symbol)}</span><h3>${title}</h3><p>${description}</p>
    ${action ? `<button type="button" class="secondary-button" data-action="${action}">${actionText}</button>` : ''}`;
}

function renderCountries() {
  ui.grid.setAttribute('aria-busy', String(state.status === 'loading'));
  ui.message.hidden = true;
  ui.more.hidden = true;

  if (state.status === 'loading') {
    ui.count.textContent = 'Loading country data…';
    ui.grid.innerHTML = '<div class="skeleton-card" aria-hidden="true"></div>'.repeat(3);
    return;
  }

  if (state.status === 'error') {
    ui.count.textContent = 'Country data unavailable';
    ui.grid.replaceChildren();
    ui.message.innerHTML = messageMarkup({
      symbol: 'info',
      title: 'Country data couldn’t load',
      description: 'Check your connection and try again.',
      action: 'retry-countries',
      actionText: 'Try again',
    });
    ui.message.hidden = false;
    return;
  }

  const matches = matchesAndSort();
  const visible = matches.slice(0, state.limit);
  ui.count.textContent = matches.length === 0 ? 'No matches'
    : matches.length === 1 ? '1 match'
      : `Showing ${number.format(visible.length)} of ${number.format(matches.length)}`;
  ui.grid.innerHTML = visible.map(countryCard).join('');

  if (!matches.length) {
    ui.message.innerHTML = messageMarkup({
      symbol: 'search',
      title: 'No countries found',
      description: 'Try another spelling, a capital city or a different region.',
      action: 'reset-filters',
      actionText: 'Reset filters',
    });
    ui.message.hidden = false;
  }
  ui.more.hidden = visible.length >= matches.length;
}

function applySearch() {
  const hasText = ui.search.value !== '';
  ui.clear.hidden = !hasText;
  ui.shortcut.hidden = hasText;
  if (state.query === ui.search.value) return;
  state.query = ui.search.value;
  state.limit = PAGE_SIZE;
  renderCountries();
}

function applyRegion(region) {
  state.region = region;
  state.limit = PAGE_SIZE;
  ui.regions.querySelectorAll('button[data-region]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.region === region));
  });
  renderCountries();
}

function resetFilters() {
  ui.search.value = '';
  ui.clear.hidden = true;
  ui.shortcut.hidden = false;
  ui.sort.value = 'featured';
  state.sort = 'featured';
  state.query = '';
  applyRegion('all');
  ui.search.focus();
}

function renderTemp(value, compact = false) {
  if (!Number.isFinite(value)) return '—';
  return `<span data-temp="${value}"${compact ? ' data-compact' : ''}>${temperature(value, state.unit, compact)}</span>`;
}

function renderForecast(daily) {
  if (!Array.isArray(daily?.time) || !daily.time.length) return '';
  const rows = daily.time.slice(0, 3).map((date, index) => {
    const stamp = new Date(`${date}T12:00:00Z`);
    if (!Number.isFinite(stamp.getTime())) return '';
    const label = index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : weekday.format(stamp);
    const [condition, symbol] = weatherCondition(daily.weather_code?.[index]);
    return `<li>
      <time datetime="${escape(date)}" class="forecast-day">${label}</time>
      ${icon(symbol)} <span class="forecast-label">${condition}</span>
      <span class="forecast-temp"><span class="sr-only">High: </span>${renderTemp(daily.temperature_2m_max?.[index], true)}
        <span class="forecast-low"><span class="sr-only">Low: </span>${renderTemp(daily.temperature_2m_min?.[index], true)}</span>
      </span>
    </li>`;
  }).join('');
  return rows ? `<section class="forecast" aria-label="3-day outlook"><h3>3-day outlook</h3><ul>${rows}</ul></section>` : '';
}

function metric(label, content, symbol) {
  return `<div><dt>${icon(symbol)} ${label}</dt><dd>${content}</dd></div>`;
}

function renderWeather({ current, daily }) {
  const [condition, symbol] = weatherCondition(current.weather_code, current.is_day !== 0);
  // Open-Meteo supplies local wall-clock time with timezone=auto. Format it without a browser timezone shift.
  const stamp = new Date(`${current.time}Z`);
  const time = Number.isFinite(stamp.getTime()) ? `<time datetime="${escape(current.time)}">${localTime.format(stamp)} local time</time>` : 'Current conditions';
  const headings = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const direction = Number.isFinite(current.wind_direction_10m)
    ? ` ${headings[(Math.round(current.wind_direction_10m / 45) + 8) % 8]}` : '';
  const wind = Number.isFinite(current.wind_speed_10m) ? `${Math.round(current.wind_speed_10m)} km/h${direction}` : '—';
  const humidity = Number.isFinite(current.relative_humidity_2m) ? `${Math.round(current.relative_humidity_2m)}%` : '—';
  const precipitation = Number.isFinite(current.precipitation) ? `${number.format(current.precipitation)} mm` : '—';

  ui.weatherContent.innerHTML = `<div class="weather-summary">
      <div class="weather-summary-top">
        <p>${icon('clock')} ${time}</p>
        <div class="unit-control" role="group" aria-label="Temperature units">
          <button type="button" data-unit="c" aria-label="Celsius">°C</button>
          <button type="button" data-unit="f" aria-label="Fahrenheit">°F</button>
        </div>
      </div>
      <div class="weather-reading">
        ${icon(symbol)}
        <div><p class="temperature">${renderTemp(current.temperature_2m)}</p><p class="weather-condition">${condition}</p></div>
      </div>
    </div>
    <dl class="weather-metrics">
      ${metric('Feels like', renderTemp(current.apparent_temperature), 'thermometer')}
      ${metric('Humidity', humidity, 'droplet')}
      ${metric('Wind', wind, 'wind')}
      ${metric('Precipitation', precipitation, 'rain')}
    </dl>
    ${renderForecast(daily)}`;
  updateUnitButtons();
}

async function loadWeather() {
  weatherRequest?.abort();
  const country = weatherCountry;
  if (!country) return;

  if (!country.coords) {
    ui.weatherContent.setAttribute('aria-busy', 'false');
    ui.weatherContent.innerHTML = `<div class="weather-message">${messageMarkup({
      symbol: 'info',
      title: 'Capital weather unavailable',
      description: 'The country directory does not have a capital location for this place.',
    })}</div>`;
    return;
  }

  const controller = new AbortController();
  weatherRequest = controller;
  ui.weatherContent.setAttribute('aria-busy', 'true');
  ui.weatherStatus.textContent = `Loading weather for ${country.capital}.`;
  ui.weatherContent.innerHTML = `<div class="weather-message" aria-hidden="true"><div class="spinner"></div><p>Loading weather for ${escape(country.capital)}…</p></div>`;
  try {
    const forecast = await getWeather(country.coords, controller.signal);
    if (ui.dialog.open && weatherRequest === controller) {
      renderWeather(forecast);
      ui.weatherStatus.textContent = `Weather for ${country.capital} is ready.`;
    }
  } catch {
    if (!ui.dialog.open || controller.signal.aborted || weatherRequest !== controller) return;
    ui.weatherStatus.textContent = 'Weather couldn’t load. You can try again.';
    ui.weatherContent.innerHTML = `<div class="weather-message">${messageMarkup({
      symbol: 'cloud',
      title: 'Weather couldn’t load',
      description: 'Open-Meteo is temporarily unavailable. Try again in a moment.',
      action: 'retry-weather',
      actionText: 'Try again',
    })}</div>`;
  } finally {
    if (weatherRequest === controller) ui.weatherContent.setAttribute('aria-busy', 'false');
  }
}

function openWeather(code, button) {
  const country = state.countries.find((record) => record.code === code);
  if (!country || ui.dialog.open) return;
  weatherCountry = country;
  weatherTrigger = button;
  ui.weatherTitle.textContent = country.capital || country.name;
  ui.weatherLocation.textContent = country.capital ? `${country.name} · Capital city` : country.region;
  ui.dialog.showModal();
  void loadWeather();
}

ui.search.addEventListener('input', applySearch);
ui.search.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && ui.search.value) {
    event.preventDefault();
    ui.search.value = '';
    applySearch();
  }
});
ui.clear.addEventListener('click', () => {
  ui.search.value = '';
  applySearch();
  ui.search.focus();
});
ui.form.addEventListener('submit', (event) => {
  event.preventDefault();
  applySearch();
  ui.heading.focus({ preventScroll: true });
  byId('explore').scrollIntoView({ block: 'start' });
});
ui.regions.addEventListener('click', (event) => {
  const chip = event.target.closest('button[data-region]');
  if (chip && state.region !== chip.dataset.region) applyRegion(chip.dataset.region);
});
ui.sort.addEventListener('change', () => {
  state.sort = ui.sort.value;
  state.limit = PAGE_SIZE;
  renderCountries();
});
ui.moreButton.addEventListener('click', (event) => {
  const firstNew = state.limit;
  state.limit += PAGE_SIZE;
  renderCountries();
  if (event.detail === 0 || ui.more.hidden) {
    ui.grid.children[firstNew]?.querySelector('button')?.focus({ preventScroll: event.detail !== 0 });
  }
});
ui.grid.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-weather]');
  if (button) openWeather(button.dataset.weather, button);
});
ui.grid.addEventListener('error', (event) => {
  const image = event.target;
  if (!image.matches('img.flag-image')) return;
  if (image.dataset.remote) {
    image.src = image.dataset.remote;
    delete image.dataset.remote;
  } else {
    image.hidden = true;
    image.nextElementSibling.hidden = false;
  }
}, true);

ui.dialog.addEventListener('click', (event) => {
  if (event.target === ui.dialog) ui.dialog.close();
});
ui.dialog.addEventListener('close', () => {
  weatherRequest?.abort();
  weatherRequest = null;
  weatherCountry = null;
  weatherTrigger?.focus({ preventScroll: true });
  weatherTrigger = null;
  ui.weatherStatus.textContent = '';
  ui.weatherContent.replaceChildren();
});
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.unit) setUnit(button.dataset.unit);
  if (button.dataset.action === 'reset-filters') resetFilters();
  if (button.dataset.action === 'retry-countries') void loadCountries();
  if (button.dataset.action === 'retry-weather') {
    ui.dialog.querySelector('.weather-close').focus();
    void loadWeather();
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key !== '/' || !(event.ctrlKey || event.metaKey) || event.altKey || ui.dialog.open) return;
  if (event.target.closest?.('textarea, [contenteditable]')) return;
  event.preventDefault();
  ui.search.focus();
});

updateUnitButtons();
void loadCountries();
