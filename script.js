"use strict";

const SEARCH_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const PREFIX = "my-city-weather:v1:";
const CACHE_LIFETIME = 30 * 60 * 1000;
const CURRENT_FIELDS = [
  "temperature_2m", "apparent_temperature", "relative_humidity_2m",
  "wind_speed_10m", "weather_code", "is_day"
];
const DAILY_FIELDS = [
  "weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max"
];

// One WMO table supplies both the current card and the seven daily cards.
const weatherGroups = [
  [[0], "صاف", "sun"],
  [[1, 2], "کمی ابری", "part"],
  [[3], "ابری", "cloud"],
  [[45, 48], "مه", "fog"],
  [[51, 53, 55, 56, 57], "نم نم باران", "drizzle"],
  [[61, 63, 65, 66, 67], "باران", "rain"],
  [[71, 73, 75, 77], "برف", "snow"],
  [[80, 81, 82], "رگبار باران", "showers"],
  [[85, 86], "رگبار برف", "snowshowers"],
  [[95, 96, 99], "رعد و برق", "storm"]
];
const numberFormat = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const weekday = new Intl.DateTimeFormat("fa-IR", { weekday: "long", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric", timeZone: "UTC" });

// Static IDs belong to index.html. Only forecast and result rows are repeated.
function element(id) {
  return document.getElementById(id);
}

// Storage can be disabled or a previous entry can contain invalid JSON.
function readSaved(key) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key));
  } catch {
    return null;
  }
}

// A full or disabled storage area must not prevent live weather from being shown.
function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // The current view and recent buttons remain available in memory.
  }
}

// Different search spellings for the same coordinates share one forecast entry.
function cityKey(city) {
  return "forecast:" + city.latitude + "," + city.longitude;
}

// Geocoding may omit a province or country. Coordinates and a name identify usable results.
function validCity(city) {
  return typeof city?.name === "string" && city.name.trim() !== "" &&
    Number.isFinite(city.latitude) && Math.abs(city.latitude) <= 90 &&
    Number.isFinite(city.longitude) && Math.abs(city.longitude) <= 180;
}

// Decode civil dates in UTC so a viewer's time zone cannot shift the forecast weekday.
function civilDate(value) {
  return new Date(value + "T00:00:00Z");
}

// Reject broken responses before saving them. Individual missing measurements may be null.
function validForecast(data) {
  const { current, daily } = data ?? {};
  if (!current || !daily || ![0, 1].includes(current.is_day)) return false;
  for (const field of CURRENT_FIELDS) {
    if (current[field] !== null && !Number.isFinite(current[field])) return false;
  }
  if (!Array.isArray(daily.time) || daily.time.length !== 7) return false;
  for (const date of daily.time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(civilDate(date).getTime())) return false;
  }
  for (const field of DAILY_FIELDS) {
    const values = daily[field];
    if (!Array.isArray(values) || values.length !== 7) return false;
    for (const value of values) {
      if (value !== null && !Number.isFinite(value)) return false;
    }
  }
  return true;
}

let unit = readSaved("unit") === "F" ? "F" : "C";
const savedRecent = readSaved("recent");
let recentCities = Array.isArray(savedRecent) ? savedRecent.filter(validCity).slice(0, 5) : [];
let displayed = null;
let busy = false;

// Keep all feedback in the page, including empty input and network failure.
function message(text, isError = false) {
  element("message").textContent = text;
  element("message").classList.toggle("error", isError);
  element("message").classList.remove("visually-hidden");
}

// Disable every route that could start a second request until the current action finishes.
function setBusy(value) {
  busy = value;
  element("submit").disabled = value;
  element("clear-query").disabled = value;
  element("query").readOnly = value;
  for (const button of document.querySelectorAll("#choice-list button, #recent-list button")) {
    button.disabled = value;
  }
  element("search-form").setAttribute("aria-busy", String(value));
}

// Build an encoded GET URL and treat HTTP errors and a stalled network as failures.
async function getJSON(endpoint, params) {
  const url = new URL(endpoint);
  url.search = new URLSearchParams(params);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    controller.signal.throwIfAborted();
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

// Return safe plain text and the icon symbol for this weather code.
function conditionFor(code, isDay = true) {
  for (const [codes, label, icon] of weatherGroups) {
    if (codes.includes(code)) return { label, icon: code === 0 && !isDay ? "moon" : icon };
  }
  return { label: "نامشخص", icon: "unknown" };
}

// Format a Celsius measurement from the API using the user's current display unit.
function temperature(value) {
  if (!Number.isFinite(value)) return "—";
  const converted = unit === "F" ? value * 9 / 5 + 32 : value;
  return numberFormat.format(converted) + (unit === "F" ? " °F" : " °C");
}

// Keep real zero values visible and distinguish missing percentages from zero.
function percent(value) {
  return Number.isFinite(value) ? numberFormat.format(value) + "٪" : "—";
}

// Build one card from the same index in all five parallel daily arrays.
function makeDay(daily, i) {
  const card = element("day-template").content.firstElementChild.cloneNode(true);
  const date = civilDate(daily.time[i]);
  const condition = conditionFor(daily.weather_code[i]);
  card.querySelector("h3").textContent = i === 0 ? "امروز" : weekday.format(date);
  const time = card.querySelector("time");
  time.dateTime = daily.time[i];
  time.textContent = shortDate.format(date);
  card.querySelector("use").setAttribute("href", "#i-" + condition.icon);
  card.querySelector(".day-condition").textContent = condition.label;
  const [high, low] = card.querySelectorAll("bdi");
  high.textContent = temperature(daily.temperature_2m_max[i]);
  low.textContent = temperature(daily.temperature_2m_min[i]);
  card.querySelector(".rain span").textContent = "بارش " + percent(daily.precipitation_probability_max[i]);
  return card;
}

// Render exclusively from the selected city's original Celsius data, even after toggling units.
function renderWeather() {
  const { city, data, source, receivedAt } = displayed;
  const { current, daily } = data;
  const isDay = current.is_day === 1;
  const condition = conditionFor(current.weather_code, isDay);
  element("weather").hidden = false;
  element("search-panel").classList.add("compact");
  element("current-card").classList.toggle("night", !isDay);
  element("city").textContent = city.name;
  element("place").textContent = [city.admin1, city.country || "کشور نامشخص"].filter(Boolean).join("، ");
  element("temperature").textContent = temperature(current.temperature_2m);
  element("condition").textContent = condition.label;
  element("current-icon").setAttribute("href", "#i-" + condition.icon);
  const feels = document.createElement("bdi");
  feels.dir = "ltr";
  feels.textContent = temperature(current.apparent_temperature);
  element("feels").replaceChildren(feels);
  element("humidity").textContent = percent(current.relative_humidity_2m);
  element("wind").textContent = Number.isFinite(current.wind_speed_10m)
    ? numberFormat.format(current.wind_speed_10m) + " کیلومتر بر ساعت" : "—";
  const minutes = Math.max(0, Math.floor((Date.now() - receivedAt) / 60000));
  const age = "دریافت " + numberFormat.format(minutes) + " دقیقه پیش";
  const sourceNames = { live: "اوپن‌متئو", cached: "از حافظهٔ موقت", stale: "از حافظهٔ موقت" };
  element("stale-badge").hidden = source !== "stale";
  element("source").textContent = sourceNames[source] + " · " + age;
  element("unit").textContent = unit === "C" ? "تغییر به فارنهایت" : "تغییر به سلسیوس";
  element("date-range").textContent = shortDate.format(civilDate(daily.time[0])) + " تا " + shortDate.format(civilDate(daily.time[6]));
  const cards = document.createDocumentFragment();
  for (let i = 0; i < daily.time.length; i++) cards.append(makeDay(daily, i));
  element("forecast").replaceChildren(cards);
}

// Create ordinary buttons so mouse, keyboard and touch follow the same selection path.
function cityButton(city) {
  const button = document.createElement("button");
  button.type = "button";
  button.disabled = busy;
  // A recent or explicitly chosen city already has coordinates.
  button.addEventListener("click", () => selectCity(city));
  return button;
}

// Show up to five distinct recently viewed places; disambiguate equal names if needed.
function renderRecent() {
  const list = element("recent-list");
  list.replaceChildren();
  element("recent").hidden = recentCities.length === 0;
  for (const city of recentCities) {
    const button = cityButton(city);
    const fullName = [city.name, city.admin1, city.country].filter(Boolean).join("، ");
    // Identically named places need more detail on the button itself.
    const sameName = recentCities.filter(other => other.name === city.name).length > 1;
    button.textContent = sameName ? fullName : city.name;
    button.title = fullName;
    list.append(button);
  }
}

// Only successfully displayed cities are recorded, ordered most recent first.
function remember(city) {
  recentCities = [city, ...recentCities.filter(previous => cityKey(previous) !== cityKey(city))].slice(0, 5);
  save("recent", recentCities);
  renderRecent();
}

// Return a verified entry even when expired, so failed refreshes can use it with a label.
function readForecast(city) {
  const cached = readSaved(cityKey(city));
  if (!Number.isFinite(cached?.receivedAt) || cached.receivedAt <= 0 ||
      cached.receivedAt > Date.now() || !validForecast(cached.data)) return null;
  return cached;
}

// Fetch only after a cache miss or expiry. Never substitute another city's weather.
async function loadWeather(city) {
  element("query").value = city.name;
  updateClearButton();
  element("choices").hidden = true;
  const cached = readForecast(city);
  let entry = cached;
  let source = "cached";
  if (!cached || Date.now() - cached.receivedAt >= CACHE_LIFETIME) {
    message("در حال دریافت هوای " + city.name + "…");
    try {
      const data = await getJSON(FORECAST_URL, {
        latitude: city.latitude, longitude: city.longitude,
        current: CURRENT_FIELDS.join(","), daily: DAILY_FIELDS.join(","),
        timezone: "auto", forecast_days: 7
      });
      if (!validForecast(data)) throw new Error("Invalid forecast");
      entry = { receivedAt: Date.now(), data };
      save(cityKey(city), entry);
      source = "live";
    } catch {
      if (!cached) throw new Error("Forecast unavailable");
      source = "stale";
    }
  }
  displayed = { city, ...entry, source };
  renderWeather();
  remember(city);
  if (source === "stale") {
    message("دریافت اطلاعات تازه ممکن نشد. آخرین گزارش ذخیره‌شدهٔ همین شهر نمایش داده می‌شود.", true);
  } else {
    message("هوای " + city.name + " نمایش داده شد.");
    element("message").classList.add("visually-hidden");
  }
}

// Keep the clear button available only when there is text to remove.
function updateClearButton() {
  element("clear-query").hidden = element("query").value.length === 0;
}

// Clear the field without changing the displayed city or sending a request.
function clearQuery() {
  element("query").value = "";
  updateClearButton();
  element("query").focus();
}

// Keep the search layout stable while replacing a city's report.
async function runRequest(action) {
  if (busy) return;
  setBusy(true);
  element("choices").hidden = true;
  element("search-panel").classList.add("compact");
  try {
    await action();
  } catch {
    displayed = null;
    element("weather").hidden = true;
    message("دریافت اطلاعات ممکن نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", true);
  } finally {
    setBusy(false);
  }
}

// Recent-city and result buttons skip the geocoding service.
function selectCity(city) {
  // Defer the forecast until the common loading state is in place.
  return runRequest(() => loadWeather(city));
}

// For ambiguous names, show city, province and country as text from the API.
function showChoices(cities) {
  const list = element("choice-list");
  list.replaceChildren();
  for (const city of cities) {
    const button = cityButton(city);
    const name = document.createElement("strong");
    const location = document.createElement("span");
    name.textContent = city.name;
    location.textContent = (city.admin1 || "استان نامشخص") + "، " + (city.country || "کشور نامشخص");
    button.append(name, location);
    list.append(button);
  }
  element("choices").hidden = false;
  message(numberFormat.format(cities.length) + " نتیجه پیدا شد.");
  element("choices-title").focus();
}

// Empty, absent, single and multiple result sets each have a distinct UI path.
async function searchCities(query) {
  message("در حال جستجوی شهر…");
  const data = await getJSON(SEARCH_URL, { name: query, count: 5, language: "fa" });
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid search");
  const results = data.results ?? [];
  if (!Array.isArray(results)) throw new Error("Invalid results");
  if (results.length === 0) {
    message("شهری با این نام پیدا نشد");
    return;
  }
  const cities = results.filter(validCity);
  if (!cities.length) throw new Error("Invalid coordinates");
  if (cities.length === 1) await loadWeather(cities[0]);
  else showChoices(cities);
}

// Intercept the form submit event so clicking and pressing Enter never reload the page.
function onSubmit(event) {
  event.preventDefault();
  if (busy) return;
  const query = element("query").value.trim();
  if (!query) {
    element("choices").hidden = true;
    message("لطفاً نام شهر را وارد کنید.", true);
    element("query").focus();
    return;
  }
  // Start the geocoding step only after validation.
  return runRequest(() => searchCities(query));
}

// Changing units only redraws the current view and persists the new preference.
function changeUnit() {
  if (!displayed) return;
  unit = unit === "C" ? "F" : "C";
  save("unit", unit);
  renderWeather();
}

element("today").textContent = new Intl.DateTimeFormat("fa-IR", {
  weekday: "long", day: "numeric", month: "long"
}).format(new Date());
element("search-form").addEventListener("submit", onSubmit);
element("query").addEventListener("input", updateClearButton);
element("clear-query").addEventListener("click", clearQuery);
element("unit").addEventListener("click", changeUnit);
renderRecent();
