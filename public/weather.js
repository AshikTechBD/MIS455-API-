const weatherCache = new Map();
const cacheLifetime = 5 * 60_000;

export async function getWeather([latitude, longitude], signal) {
  const key = `${latitude},${longitude}`;
  const cached = weatherCache.get(key);
  if (cached && Date.now() - cached.at < cacheLifetime) return cached.data;

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude,
    longitude,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    precipitation_unit: 'mm',
    timezone: 'auto',
    forecast_days: 3,
  });

  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
  if (!response.ok) throw new Error(`Open-Meteo returned HTTP ${response.status}`);
  const data = await response.json();
  if (!Number.isFinite(data.current?.temperature_2m)) throw new Error('Current conditions were not returned');
  weatherCache.set(key, { at: Date.now(), data });
  return data;
}

// WMO weather interpretation codes from the Open-Meteo documentation.
export function weatherCondition(code, isDay = true) {
  if (code === 0) return ['Clear sky', isDay ? 'sun' : 'moon'];
  if (code === 1) return ['Mainly clear', isDay ? 'cloud-sun' : 'moon'];
  if (code === 2) return ['Partly cloudy', isDay ? 'cloud-sun' : 'cloud'];
  if (code === 3) return ['Overcast', 'cloud'];
  if ([45, 48].includes(code)) return ['Fog', 'fog'];
  if ([51, 53, 55].includes(code)) return ['Drizzle', 'rain'];
  if ([56, 57].includes(code)) return ['Freezing drizzle', 'rain'];
  if ([61, 63, 65].includes(code)) return ['Rain', 'rain'];
  if ([66, 67].includes(code)) return ['Freezing rain', 'rain'];
  if ([71, 73, 75, 77].includes(code)) return ['Snow', 'snow'];
  if ([80, 81, 82].includes(code)) return ['Rain showers', 'rain'];
  if ([85, 86].includes(code)) return ['Snow showers', 'snow'];
  if (code === 95) return ['Thunderstorm', 'storm'];
  if ([96, 99].includes(code)) return ['Storm with hail', 'storm'];
  return ['Conditions unknown', 'info'];
}

export function temperature(value, unit, compact = false) {
  if (!Number.isFinite(value)) return '—';
  const amount = Math.round(unit === 'f' ? value * 1.8 + 32 : value);
  return `${amount}°${compact ? '' : unit.toUpperCase()}`;
}
