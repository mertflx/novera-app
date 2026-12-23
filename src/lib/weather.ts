// Open-Meteo: ücretsiz, anahtarsız. Yalnızca koordinat gönderilir.

export type Weather = {
  temperature: number;
  apparent: number;
  code: number;
  isDay: boolean;
  high: number;
  low: number;
  hours: { time: Date; temperature: number; probability: number; precipitation: number; code: number }[];
  rainWindows: { from: Date; to: Date; maxProbability: number }[];
};

export async function fetchWeather(lat: number, lon: number, signal?: AbortSignal): Promise<Weather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
    `&current=temperature_2m,apparent_temperature,weather_code,is_day` +
    `&hourly=temperature_2m,precipitation_probability,precipitation,weather_code` +
    `&daily=temperature_2m_max,temperature_2m_min&forecast_days=2&timeformat=unixtime&timezone=auto`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("weather");
  const j = await res.json();

  const now = Date.now();
  const hours: Weather["hours"] = [];
  for (let i = 0; i < j.hourly.time.length; i++) {
    const time = new Date(j.hourly.time[i] * 1000);
    // İçinde bulunduğumuz saatten başlayarak 24 saat
    if (time.getTime() + 3600_000 <= now || hours.length >= 24) continue;
    hours.push({
      time,
      temperature: j.hourly.temperature_2m[i],
      probability: j.hourly.precipitation_probability[i] ?? 0,
      precipitation: j.hourly.precipitation[i] ?? 0,
      code: j.hourly.weather_code[i],
    });
  }

  // Art arda gelen yağışlı saatleri "14:00–17:00" gibi aralıklara topla
  const rainWindows: Weather["rainWindows"] = [];
  let open: Weather["rainWindows"][number] | null = null;
  for (const h of hours) {
    const wet = h.probability >= 50 || h.precipitation >= 0.2;
    const end = new Date(h.time.getTime() + 3600_000);
    if (wet) {
      if (open) {
        open.to = end;
        open.maxProbability = Math.max(open.maxProbability, h.probability);
      } else {
        open = { from: h.time, to: end, maxProbability: h.probability };
        rainWindows.push(open);
      }
    } else open = null;
  }

  return {
    temperature: j.current.temperature_2m,
    apparent: j.current.apparent_temperature,
    code: j.current.weather_code,
    isDay: j.current.is_day === 1,
    high: j.daily.temperature_2m_max[0],
    low: j.daily.temperature_2m_min[0],
    hours,
    rainWindows,
  };
}

export type Place = { name: string; region: string; latitude: number; longitude: number; timezone: string };

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const res = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=tr&format=json`,
    { signal },
  );
  if (!res.ok) return [];
  const j = await res.json();
  return (j.results ?? []).map((r: Record<string, unknown>) => ({
    name: r.name as string,
    region: [r.admin1, r.country].filter(Boolean).join(", "),
    latitude: r.latitude as number,
    longitude: r.longitude as number,
    timezone: (r.timezone as string) ?? "Europe/Istanbul",
  }));
}

/** WMO hava kodu → Türkçe açıklama + ikon anahtarı */
export function describeWeather(code: number): { label: string; icon: "sun" | "cloud-sun" | "cloud" | "fog" | "drizzle" | "rain" | "snow" | "storm" } {
  if (code === 0) return { label: "Açık", icon: "sun" };
  if (code <= 2) return { label: "Parçalı bulutlu", icon: "cloud-sun" };
  if (code === 3) return { label: "Bulutlu", icon: "cloud" };
  if (code <= 48) return { label: "Sisli", icon: "fog" };
  if (code <= 57) return { label: "Çisenti", icon: "drizzle" };
  if (code <= 67) return { label: "Yağmurlu", icon: "rain" };
  if (code <= 77) return { label: "Karlı", icon: "snow" };
  if (code <= 82) return { label: "Sağanak", icon: "rain" };
  if (code <= 86) return { label: "Kar sağanağı", icon: "snow" };
  return { label: "Gök gürültülü fırtına", icon: "storm" };
}
