// MCP listeleme araçlarının saf biçimlendiricileri (api_manage_read verisinden metin + yapılandırılmış çıktı).
import { dayDiff, DAYS_TR, toWall } from "../capture/time.ts";
import { displaySymbol, isFund } from "../holding-import.ts";
import { CYCLES, nextRenewal, subscriptionTotals, toTry, type Rates } from "../subscriptions.ts";
import type { Birthday, CalendarEvent, Exam, GiftIdea, Holding, Lesson, ProjectLink, Quote, Schedule, Subscription } from "../types";

export type ManageData = {
  timezone: string;
  projects: { id: string; name: string }[];
  schedules: (Pick<Schedule, "id" | "name" | "is_primary"> & { lessons: Lesson[] })[];
  birthdays: Birthday[];
  exams: Exam[];
  events: CalendarEvent[];
  holdings: Holding[];
};

export type View = { text: string; data: Record<string, unknown> };

const round = (n: number) => Math.round(n * 100) / 100;
const num = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${num(Math.abs(n))}`;
const hm = (t: string | null) => (t ? t.slice(0, 5) : "");

/** Toplamlar src/lib/quotes.ts içindeki portfolioTotals ile aynı hesaptır: fonlar ve fiyatsızlar katılmaz. */
export function portfolio(holdings: Holding[], quotes: Record<string, Quote>) {
  const totals = new Map<string, { currency: string; value: number; dayChange: number; weekChange: number; weekKnown: boolean; cost: number | null }>();
  const rows = holdings.map((h) => {
    const fund = isFund(h.symbol);
    const q = fund ? undefined : quotes[h.symbol];
    const qty = h.quantity;
    const live = q && qty !== null ? { q, qty } : null;
    const week = live && live.q.weekAgoClose != null ? (live.q.price - live.q.weekAgoClose) * live.qty : null;
    if (live) {
      const { q, qty } = live;
      const t = totals.get(q.currency) ?? { currency: q.currency, value: 0, dayChange: 0, weekChange: 0, weekKnown: true, cost: 0 };
      t.value += q.price * qty;
      t.dayChange += (q.price - q.previousClose) * qty;
      if (week === null) t.weekKnown = false;
      else t.weekChange += week;
      t.cost = t.cost === null || h.avg_cost === null ? null : t.cost + h.avg_cost * qty;
      totals.set(q.currency, t);
    }
    return {
      id: h.id,
      symbol: h.symbol,
      name: q?.name || h.name || displaySymbol(h.symbol),
      quantity: qty,
      avgCost: h.avg_cost,
      price: q?.price ?? null,
      currency: q?.currency ?? (fund ? "TRY" : null),
      value: live ? round(live.q.price * live.qty) : fund ? h.snapshot_value : null,
      /** Fonlarda canlı fiyat yoktur; değer son aktarılan tutardır */
      snapshot: fund,
      dayChange: live ? round((live.q.price - live.q.previousClose) * live.qty) : null,
      weekChange: week === null ? null : round(week),
      profit: live && h.avg_cost !== null ? round((live.q.price - h.avg_cost) * live.qty) : null,
      profitRatio: live && h.avg_cost ? live.q.price / h.avg_cost - 1 : null,
    };
  });
  return {
    holdings: rows,
    totals: [...totals.values()]
      .sort((a, b) => b.value - a.value)
      .map((t) => ({
        currency: t.currency,
        value: round(t.value),
        dayChange: round(t.dayChange),
        weekChange: t.weekKnown ? round(t.weekChange) : null,
        cost: t.cost === null ? null : round(t.cost),
        profit: t.cost === null ? null : round(t.value - t.cost),
      })),
  };
}

export function portfolioView(holdings: Holding[], quotes: Record<string, Quote>): View {
  const report = portfolio(holdings, quotes);
  const lines = report.holdings.map((r) => {
    const parts = [
      `${displaySymbol(r.symbol)}${r.quantity === null ? "" : ` · ${num(r.quantity)} adet`}`,
      r.price !== null && `fiyat ${num(r.price)} ${r.currency}`,
      r.value !== null ? `değer ${num(r.value)} ${r.currency}${r.snapshot ? " (aktarılan, canlı değil)" : ""}` : "fiyat alınamadı",
      r.dayChange !== null && `bugün ${signed(r.dayChange)}`,
      r.weekChange !== null && `hafta ${signed(r.weekChange)}`,
      r.profit !== null && `maliyete göre ${signed(r.profit)}`,
    ];
    return `- ${parts.filter(Boolean).join(" · ")} (id: ${r.id})`;
  });
  const totals = report.totals.map((t) =>
    [`Toplam ${t.currency}: ${num(t.value)}`, `bugün ${signed(t.dayChange)}`, t.weekChange !== null && `hafta ${signed(t.weekChange)}`, t.profit !== null && `maliyete göre ${signed(t.profit)}`]
      .filter(Boolean)
      .join(" · "),
  );
  return { text: lines.length ? [...lines, ...totals].join("\n") : "Portföy boş.", data: report };
}

export function birthdaysView(list: Birthday[], now: Date, tz: string): View {
  const today = toWall(now, tz).date;
  const year = Number(today.slice(0, 4));
  const on = (b: Birthday, y: number) => new Date(Date.UTC(y, b.month - 1, b.day)).toISOString().slice(0, 10);
  const birthdays = list
    .map((b) => {
      const next = on(b, year) >= today ? on(b, year) : on(b, year + 1);
      return { ...b, next, daysLeft: dayDiff(today, next), turns: b.year ? Number(next.slice(0, 4)) - b.year : null };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
  const text = birthdays
    .map((b) => `- ${b.name} · ${b.day}.${b.month}${b.year ? `.${b.year}` : ""} · ${b.daysLeft === 0 ? "bugün" : `${b.daysLeft} gün sonra`}${b.turns ? ` · ${b.turns} yaşında olacak` : ""}${b.note ? ` · ${b.note}` : ""} (id: ${b.id})`)
    .join("\n");
  return { text: text || "Kayıtlı doğum günü yok.", data: { birthdays } };
}

export function scheduleView(schedules: ManageData["schedules"]): View {
  const text = schedules
    .map((s) => {
      const lessons = s.lessons.map((l) => `- ${DAYS_TR[l.day - 1]} ${hm(l.start_time)}-${hm(l.end_time)} · ${l.title}${l.room ? ` · ${l.room}` : ""} (id: ${l.id})`);
      return [`${s.name}${s.is_primary ? " (ana program)" : ""} · program_id: ${s.id}`, ...(lessons.length ? lessons : ["- Ders yok"])].join("\n");
    })
    .join("\n\n");
  return { text: text || "Ders programı yok.", data: { schedules } };
}

export function examsView(exams: Exam[], now: Date, tz: string): View {
  const today = toWall(now, tz).date;
  const text = exams
    .map((x) => `- ${x.exam_date}${x.start_time ? ` ${hm(x.start_time)}${x.end_time ? `-${hm(x.end_time)}` : ""}` : ""} · ${x.title} [${x.kind}]${x.room ? ` · ${x.room}` : ""}${x.exam_date < today ? " · geçti" : ""} (id: ${x.id})`)
    .join("\n");
  return { text: text || "Kayıtlı sınav yok.", data: { exams } };
}

export const projectLines = (projects: ManageData["projects"]) =>
  projects.length ? `\n\nProjeler:\n${projects.map((p) => `- ${p.name} (proje_id: ${p.id})`).join("\n")}` : "";

export function eventsView(data: ManageData): View {
  const tz = data.timezone;
  const events = data.events.map((e) => {
    const start = toWall(e.starts_at, tz);
    const end = toWall(e.ends_at, tz);
    return { id: e.id, title: e.title, date: start.date, time: start.time, endDate: end.date, endTime: end.time, location: e.location, description: e.description, projectId: e.project_id, recurrence: e.recurrence };
  });
  const text = events
    .map((e) => `- ${e.date} ${e.time}-${e.endDate === e.date ? "" : `${e.endDate} `}${e.endTime} · ${e.title}${e.location ? ` · ${e.location}` : ""}${e.recurrence ? " · tekrarlı" : ""} (id: ${e.id})`)
    .join("\n");
  return { text: (text || "Etkinlik yok.") + projectLines(data.projects), data: { events, projects: data.projects } };
}

/** api_shelf_read çıktısı */
export type ShelfData = { links: ProjectLink[]; gifts: GiftIdea[]; subscriptions: Subscription[]; timezone: string };

export function linksView({ links }: ShelfData): View {
  const text = links.map((l) => `- ${l.title}${l.pinned ? " (sabit)" : ""} · ${l.url}${l.note ? ` · ${l.note}` : ""} (id: ${l.id})`).join("\n");
  return { text: text || "Kayıtlı proje linki yok.", data: { links } };
}

export function giftsView({ gifts }: ShelfData): View {
  const text = gifts
    .map((g) => {
      const price = g.price !== null && `${num(g.price)} ${g.currency}${g.price_checked_at ? ` (${g.price_checked_at.slice(0, 10)})` : ""}`;
      return `- ${[g.title, price, g.url, g.note].filter(Boolean).join(" · ")} (id: ${g.id})`;
    })
    .join("\n");
  return { text: text || "Kayıtlı hediye fikri yok.", data: { gifts } };
}

/** Etkinler sıradaki ödemeye göre, durdurulanlar sonda; toplamlar TL'dir. */
export function subscriptionsView({ subscriptions, timezone }: ShelfData, now: Date, rates: Rates): View {
  const today = toWall(now, timezone).date;
  const rows = subscriptions
    .map((s) => {
      const next = s.active ? nextRenewal(s.renews_on, s.cycle, today) : null;
      const amountTry = toTry(s.amount, s.currency, rates);
      return { ...s, nextRenewal: next, daysLeft: next === null ? null : dayDiff(today, next), amountTry: amountTry === null ? null : round(amountTry) };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || (a.nextRenewal ?? "").localeCompare(b.nextRenewal ?? ""));
  const raw = subscriptionTotals(subscriptions, rates, today);
  const totals = { monthly: round(raw.monthly), yearly: round(raw.yearly), next30: round(raw.next30), missing: raw.missing };
  const lines = rows.map((r) => {
    const parts = [
      r.name,
      `${num(r.amount)} ${r.currency} / ${CYCLES[r.cycle].short}`,
      r.currency !== "TRY" && r.amountTry !== null && `≈ ${num(r.amountTry)} TRY`,
      r.nextRenewal === null ? "durduruldu" : `sıradaki ${r.nextRenewal} (${r.daysLeft === 0 ? "bugün" : `${r.daysLeft} gün sonra`})`,
      r.url,
      r.note,
    ];
    return `- ${parts.filter(Boolean).join(" · ")} (id: ${r.id})`;
  });
  const summary = [
    `Aylık ortalama: ${num(totals.monthly)} TRY`,
    `Yıllık: ${num(totals.yearly)} TRY`,
    `30 gün içinde ödenecek: ${num(totals.next30)} TRY`,
    ...(totals.missing.length ? [`Kuru alınamadığı için toplama katılmayan: ${totals.missing.join(", ")}`] : []),
  ];
  return { text: lines.length ? [...lines, ...summary].join("\n") : "Kayıtlı abonelik yok.", data: { subscriptions: rows, totals } };
}
