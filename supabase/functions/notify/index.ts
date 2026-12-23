// Novera — hatırlatma gönderici (Supabase Edge Function).
// pg_cron tarafından 5 dakikada bir çağrılır. Gizli anahtarlar veritabanındaki private.secrets
// tablosunda durur; bu işleve yalnızca doğru x-cron-secret başlığıyla erişilebilir.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { portfolioCloseNotifications, type Outgoing } from "./portfolio-close.ts";

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------------------------------------------------------------------------
// Sabah hava durumu metni (saf fonksiyonlar; src/lib/weather.ts ile aynı WMO eşlemesi)
// ---------------------------------------------------------------------------
export type Forecast = {
  hourly: {
    time: string[]; // yerel saat, "2026-11-10T14:00"
    precipitation_probability: (number | null)[];
    precipitation: (number | null)[];
    weather_code: (number | null)[];
  };
  daily: { temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[]; weather_code: (number | null)[] };
};

function describeCode(code: number): string {
  if (code === 0) return "Açık";
  if (code <= 2) return "Parçalı bulutlu";
  if (code === 3) return "Bulutlu";
  if (code <= 48) return "Sisli";
  if (code <= 57) return "Çisenti";
  if (code <= 67) return "Yağmurlu";
  if (code <= 77) return "Karlı";
  if (code <= 82) return "Sağanak";
  if (code <= 86) return "Kar sağanağı";
  return "Gök gürültülü fırtına";
}

function emojiFor(code: number): string {
  if (code === 0) return "☀️";
  if (code <= 2) return "⛅";
  if (code === 3) return "☁️";
  if (code <= 48) return "🌫️";
  if (code <= 67) return "🌧️";
  if (code <= 77) return "❄️";
  if (code <= 82) return "🌧️";
  if (code <= 86) return "❄️";
  return "⛈️";
}

const isSnow = (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86;
const isThunder = (c: number) => c >= 95 && c <= 99;

export function weatherMessage(cityName: string | null, f: Forecast, fromHour: number): { title: string; body: string } {
  const dayCode = f.daily.weather_code?.[0];
  const hi = f.daily.temperature_2m_max?.[0];
  const lo = f.daily.temperature_2m_min?.[0];
  const temps = typeof hi === "number" && typeof lo === "number" ? `En düşük ${Math.round(lo)}°, en yüksek ${Math.round(hi)}°.` : "";

  // Uygulamadaki kartla aynı pencere: gönderim saatinden itibaren 24 saat (gece ve yarın sabah dahil)
  const today = f.hourly.time[0]?.slice(0, 10);
  const startKey = `${today}T${String(fromHour).padStart(2, "0")}:00`;
  type Win = { from: string; to: string; maxMm: number; maxProb: number; snow: boolean; thunder: boolean; last: number };
  const wins: Win[] = [];
  let open: Win | null = null;
  let seen = 0;
  for (let i = 0; i < f.hourly.time.length && seen < 24; i++) {
    const t = f.hourly.time[i];
    if (t < startKey) continue;
    seen++;
    const prob = f.hourly.precipitation_probability[i] ?? 0;
    const mm = f.hourly.precipitation[i] ?? 0;
    const code = f.hourly.weather_code[i] ?? 0;
    const next = f.hourly.time[i + 1] ?? `${t.slice(0, 11)}${String((Number(t.slice(11, 13)) + 1) % 24).padStart(2, "0")}:00`;
    if (prob >= 50 || mm >= 0.2) {
      if (open && open.last === i - 1) {
        open.to = next;
        open.last = i;
        open.maxMm = Math.max(open.maxMm, mm);
        open.maxProb = Math.max(open.maxProb, prob);
        open.snow ||= isSnow(code);
        open.thunder ||= isThunder(code);
      } else {
        open = { from: t, to: next, maxMm: mm, maxProb: prob, snow: isSnow(code), thunder: isThunder(code), last: i };
        wins.push(open);
      }
    } else open = null;
  }

  const clock = (t: string) => t.slice(11, 16);
  const range = (w: Win) => `${w.from.slice(0, 10) !== today ? "yarın " : ""}${clock(w.from)}–${clock(w.to)}`;
  const label = (w: Win) => {
    if (w.thunder) return "gök gürültülü sağanak";
    if (w.snow) return w.maxMm < 1 ? "hafif kar" : w.maxMm < 4 ? "kar" : "yoğun kar";
    return w.maxMm < 1 ? "hafif yağmur" : w.maxMm < 4 ? "yağmur" : "şiddetli yağmur";
  };

  const shown = wins.slice(0, 3);
  let precip = "Önümüzdeki 24 saatte yağış beklenmiyor.";
  if (shown.length) {
    // Aynı türdeki pencereleri tek cümlede birleştir
    const groups = new Map<string, string[]>();
    for (const w of shown) groups.set(label(w), [...(groups.get(label(w)) ?? []), range(w)]);
    precip = [...groups].map(([l, rs]) => {
      const s = `${rs.join(" ve ")} arası ${l} bekleniyor.`;
      return s.charAt(0).toLocaleUpperCase("tr-TR") + s.slice(1);
    }).join(" ");
  }

  // Bugün yağmur varsa şemsiye uyarısı başlıkta: bildirimde kesilmeden görünür
  const rainToday = shown.some((w) => !w.snow && w.from.slice(0, 10) === today);
  const rainLater = shown.some((w) => !w.snow);
  const emoji = rainToday ? "☔ " : typeof dayCode === "number" ? emojiFor(dayCode) + " " : "";
  const city = cityName ? ` · ${cityName}` : "";
  const title = rainToday ? `${emoji}Şemsiyeni al${city}` : `${emoji}Bugün hava${city}`;

  const desc = typeof dayCode === "number" ? `${describeCode(dayCode)}.` : "";
  const umbrella = rainToday ? "Çıkarken şemsiyeni yanına al." : rainLater ? "Yarın için şemsiyeni hazırla." : "";
  // ~170 karakteri aşarsa önce hava açıklaması, sonra sıcaklıklar düşer; yağmur saatleri hep kalır
  const build = (...parts: string[]) => parts.filter(Boolean).join(" ");
  let body = build(desc, temps, precip, umbrella);
  if (body.length > 170) body = build(temps, precip, umbrella);
  if (body.length > 170) body = build(precip, umbrella);
  if (body.length > 170) body = precip;
  return { title, body };
}

function localHour(tz: string): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date());
  return Number(h) % 24;
}

async function fetchForecast(lat: number, lon: number, tz: string): Promise<Forecast | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
      `&hourly=temperature_2m,precipitation_probability,precipitation,weather_code` +
      `&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=2&timezone=${encodeURIComponent(tz)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const j = await res.json();
    if (!j?.hourly?.time || !j?.daily) return null;
    return j as Forecast;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const { data: initialConfig, error: configError } = await db.rpc("notify_config");
  let config = initialConfig;
  if (configError || !config?.cron_secret) return new Response("not configured", { status: 500 });
  if (!safeEqual(req.headers.get("x-cron-secret") ?? "", config.cron_secret)) {
    return new Response("forbidden", { status: 403 });
  }

  // İlk çalıştırma: VAPID anahtar çiftini üret; özel anahtar veritabanından hiç çıkmaz.
  if (!config.vapid_private_key) {
    const keys = webpush.generateVAPIDKeys();
    await db.rpc("notify_store_vapid", { pub: keys.publicKey, priv: keys.privateKey });
    ({ data: config } = await db.rpc("notify_config"));
    if (!config?.vapid_private_key) return new Response("vapid setup failed", { status: 500 });
  }

  const { data: dueRows, error } = await db.rpc("collect_due_notifications");
  if (error) return Response.json({ error: "collect failed" }, { status: 500 });
  const due: Outgoing[] = [...(dueRows ?? [])];

  // Sabah hava durumu: tahmin alınamazsa kullanıcı sessizce atlanır (günlük kaydı zaten yazıldı)
  const { data: weatherRows } = await db.rpc("collect_weather_due");
  const weatherDue = (weatherRows ?? []) as { user_id: string; city_name: string | null; latitude: number; longitude: number; timezone: string }[];
  await Promise.all(
    weatherDue.map(async (u) => {
      const forecast = await fetchForecast(u.latitude, u.longitude, u.timezone);
      if (!forecast) return;
      try {
        const { title, body } = weatherMessage(u.city_name || null, forecast, localHour(u.timezone));
        due.push({ user_id: u.user_id, title, body, url: "/", tag: `weather:${u.user_id}` });
      } catch {
        // bozuk yanıt: atla
      }
    }),
  );

  try {
    due.push(...await portfolioCloseNotifications(db));
  } catch (error) {
    console.error("Portfolio close notifications failed", error);
  }
  if (!due.length) return Response.json({ sent: 0 });

  webpush.setVapidDetails(config.vapid_subject, config.vapid_public_key, config.vapid_private_key);

  const userIds = [...new Set(due.map((d: { user_id: string }) => d.user_id))];
  const { data: subs } = await db.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", userIds);

  let sent = 0;
  const dead: string[] = [];
  for (const n of due) {
    for (const s of (subs ?? []).filter((x) => x.user_id === n.user_id)) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.tag }),
          { TTL: 3600, urgency: "high" },
        );
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) dead.push(s.id); // abonelik artık geçersiz
      }
    }
  }
  if (dead.length) await db.from("push_subscriptions").delete().in("id", dead);

  return Response.json({ due: due.length, sent, pruned: dead.length });
});
