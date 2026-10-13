// Weather Advisory (SO6): real forecast from Open-Meteo (free, no API key needed, so no secret
// is stored in the website). Data licence CC BY 4.0: we must show "Weather data by Open-Meteo.com".
// Location: Brgy. Binday, San Fabian, Pangasinan (16.1227 N, 120.4547 E, source: PhilAtlas).
//
// The advisory is RULE-BASED (not AI and not an official PAGASA warning).
// The thresholds below are the group's documented assumptions; change them here if needed.

export const LOCATION = { name: 'Brgy. Binday, San Fabian, Pangasinan', latitude: 16.1227, longitude: 120.4547 }

export const RULES = {
  daysAhead: 3, //            look at today and the next 2 days
  heavyRainMm: 50, //         RED: 50 mm or more of rain in one day
  strongWindKmh: 60, //       RED: wind of 60 km/h or more
  rainMm: 15, //              YELLOW: 15 mm or more of rain in one day
  rainChance: 70, //          YELLOW: 70% or higher chance of rain
  hotC: 35, //                YELLOW: 35 °C or hotter
}

const API =
  'https://api.open-meteo.com/v1/forecast' +
  `?latitude=${LOCATION.latitude}&longitude=${LOCATION.longitude}` +
  '&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m' +
  '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max' +
  '&timezone=Asia%2FManila&forecast_days=7'

const CACHE_KEY = 'efarm-weather'
const CACHE_MINUTES = 15

// WMO weather codes used by Open-Meteo
const CODES = {
  0: ['Clear sky', '☀️'], 1: ['Mainly clear', '🌤️'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁️'],
  45: ['Fog', '🌫️'], 48: ['Fog', '🌫️'],
  51: ['Light drizzle', '🌦️'], 53: ['Drizzle', '🌦️'], 55: ['Heavy drizzle', '🌧️'],
  56: ['Freezing drizzle', '🌧️'], 57: ['Freezing drizzle', '🌧️'],
  61: ['Slight rain', '🌦️'], 63: ['Moderate rain', '🌧️'], 65: ['Heavy rain', '🌧️'],
  66: ['Freezing rain', '🌧️'], 67: ['Freezing rain', '🌧️'],
  71: ['Slight snow', '🌨️'], 73: ['Snow', '🌨️'], 75: ['Heavy snow', '🌨️'], 77: ['Snow grains', '🌨️'],
  80: ['Rain showers', '🌦️'], 81: ['Rain showers', '🌧️'], 82: ['Violent rain showers', '⛈️'],
  85: ['Snow showers', '🌨️'], 86: ['Snow showers', '🌨️'],
  95: ['Thunderstorm', '⛈️'], 96: ['Thunderstorm with hail', '⛈️'], 99: ['Thunderstorm with hail', '⛈️'],
}

export function describe(code) {
  const [label, icon] = CODES[code] ?? ['Unknown', '🌡️']
  return { label, icon }
}

// Reads the forecast (kept for 15 minutes in this browser so the free service is not overused)
export async function fetchWeather() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CACHE_KEY))
    if (saved && Date.now() - saved.fetchedAt < CACHE_MINUTES * 60000) return saved
  } catch {
    // no cache available
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  let json
  try {
    const response = await fetch(API, { signal: controller.signal })
    if (!response.ok) throw new Error(`Weather service answered ${response.status}`)
    json = await response.json()
  } finally {
    clearTimeout(timer)
  }

  const d = json.daily
  const result = {
    fetchedAt: Date.now(),
    current: {
      time: json.current.time,
      temperature: json.current.temperature_2m,
      humidity: json.current.relative_humidity_2m,
      precipitation: json.current.precipitation,
      code: json.current.weather_code,
      wind: json.current.wind_speed_10m,
    },
    daily: d.time.map((date, i) => ({
      date,
      code: d.weather_code[i],
      max: d.temperature_2m_max[i],
      min: d.temperature_2m_min[i],
      rain: d.precipitation_sum[i] ?? 0,
      rainChance: d.precipitation_probability_max[i] ?? 0,
      wind: d.wind_speed_10m_max[i] ?? 0,
    })),
  }
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(result))
  } catch {
    // ignore
  }
  return result
}

function dayName(iso, index) {
  if (index === 0) return 'today'
  if (index === 1) return 'tomorrow'
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'long' })
}

// Turns the forecast into Red / Yellow / Green advisories using RULES
export function buildAdvisories(daily) {
  const days = daily.slice(0, RULES.daysAhead)
  const red = []
  const yellow = []

  days.forEach((day, i) => {
    const when = dayName(day.date, i)
    if (day.rain >= RULES.heavyRainMm) {
      red.push(`Heavy rain (${day.rain} mm) expected ${when}. Keep harvested palay and grains covered and check drainage in low-lying fields.`)
    } else if (day.rain >= RULES.rainMm || day.rainChance >= RULES.rainChance) {
      yellow.push(`Rain likely ${when} (${day.rain} mm, ${day.rainChance}% chance). Avoid drying grain outdoors and plan harvesting around it.`)
    }
    if (day.wind >= RULES.strongWindKmh) {
      red.push(`Strong winds up to ${day.wind} km/h ${when}. Secure drying areas and tall crops like corn.`)
    }
    if (day.max >= RULES.hotC) {
      yellow.push(`Very hot ${when} (up to ${day.max} °C). Water crops early in the morning and keep harvested produce in the shade.`)
    }
  })

  const advisories = []
  if (red.length) advisories.push({ level: 'red', title: 'RED ALERT', messages: red, icon: '/images/home/icon-alert-drop.png' })
  if (yellow.length) advisories.push({ level: 'yellow', title: 'YELLOW ALERT', messages: yellow, icon: '/images/home/icon-alert-drop.png' })
  if (advisories.length === 0) {
    advisories.push({
      level: 'green',
      title: 'GREEN ADVISORY',
      messages: [`No heavy rain, strong wind or extreme heat expected in the next ${RULES.daysAhead} days. Good conditions for harvesting and drying.`],
      icon: '/images/home/icon-alert-sun.png',
    })
  }
  return advisories
}

export function formatTime(isoLocal) {
  // Open-Meteo returns local Manila time like "2026-10-13T09:45"
  const [date, time] = isoLocal.split('T')
  const [h, m] = time.split(':').map(Number)
  const day = new Date(`${date}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
  return `${day}, ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
