"use client";

import { ArrowRight, BusFront, ChevronRight, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun, Umbrella } from "lucide-react";
import { AgendaMark } from "@/components/agenda-mark";
import { AgendaIcon, BirthdayIcon, ExamIcon, LessonIcon, PortfolioIcon } from "@/components/icons";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CaptureBar } from "@/components/capture-bar";
import { LogoMark, LogoProgress } from "@/components/logo";
import { Card, CardHeader, CheckCircle, cx, EmptyState, leaveDelay, ProjectIcon, Tag, useNow } from "@/components/ui";
import { lessonsWith, nextUp, type AgendaItem } from "@/lib/agenda";
import { addDays, DAYS_TR, fromWall, NO_TIME, toWall, weekday, whenLabel } from "@/lib/capture/time";
import { updateRow, useSettings, useTable } from "@/lib/data";
import { daysLeftLabel, MONTH_NAMES, upcomingBirthdays } from "@/lib/dates";
import { displaySymbol } from "@/lib/holding-import";
import { money, percent, portfolioTotals, useQuotes } from "@/lib/quotes";
import { toast } from "@/lib/toast";
import { openMoovit, SCHOOL } from "@/lib/transit";
import type { Project, Task } from "@/lib/types";
import { agendaProject, agendaWhen, DEFAULT_TZ, isPast, useAgenda } from "@/lib/use-agenda";
import { describeWeather, fetchWeather, type Weather } from "@/lib/weather";

const WEATHER_ICONS = {
  sun: Sun, "cloud-sun": CloudSun, cloud: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning,
};
const clock = (d: Date) => d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
const UPCOMING_LIMIT = 6;
const UNDATED_LIMIT = 5;

export default function DashboardPage() {
  const now = useNow();
  const { settings } = useSettings();
  const tz = settings?.timezone || DEFAULT_TZ;
  const today = now ? toWall(now, tz).date : "";
  // 8 gün: haftada tek olan ders bugün bittiyse gelecek haftaki de görünsün
  const { items, loaded } = useAgenda(now, 8);
  const tasks = useTable("tasks");
  const projects = useTable("projects");
  const hero = now && loaded ? nextUp(items, now) : null;
  // Sıradaki kayıt dersse o günün kalan dersleri de aynı kartta
  const heroLessons = lessonsWith(items, hero);
  // Başlıktaki havaya dokununca ayrıntı kartı başlığın altında açılır
  const [weatherOpen, setWeatherOpen] = useState(false);
  const weather = useWeather();
  const portfolio = usePortfolio();

  const open = tasks.rows.filter((t) => t.status !== "done");
  const dated = open
    .filter((t) => t.due_at)
    .map((t) => ({ task: t, due: toWall(t.due_at!, tz) }))
    .sort((a, b) => a.task.due_at!.localeCompare(b.task.due_at!));
  const dueToday = dated.filter((d) => d.due.date === today);
  const overdue = today ? dated.filter((d) => d.due.date < today) : [];
  // Bugünün görevleri: açık olanlar (gecikenler dahil) ve bugün tamamlananlar
  const doneToday = today ? tasks.rows.filter((t) => t.status === "done" && t.completed_at && toWall(t.completed_at, tz).date === today).length : 0;
  const undated = open
    .filter((t) => !t.due_at)
    .sort((a, b) => b.priority - a.priority || b.created_at.localeCompare(a.created_at))
    .slice(0, UNDATED_LIMIT);

  // Görevler yarından başlar: bugünküler "Bugün" listesinde. Dersler görevleri dışarıda
  // bırakmasın diye görevlerin ve diğer kayıtların sınırı ayrı sayılır.
  let upcoming: AgendaItem[] = [];
  if (now && loaded) {
    const count = { task: 0, other: 0 };
    const inHero = new Set([hero?.key, ...heroLessons.map((l) => l.key)]);
    upcoming = items.filter((i) => {
      if (inHero.has(i.key) || i.date > addDays(today, 6)) return false;
      if (i.kind === "task" && i.date <= today) return false;
      if (i.kind === "lesson" && i.date > addDays(today, 1)) return false;
      if (isPast(i, now)) return false;
      return ++count[i.kind === "task" ? "task" : "other"] <= UPCOMING_LIMIT;
    });
  }

  const row = (t: Task, when: string, late: boolean) => (
    <TaskRow key={t.id} task={t} project={projects.rows.find((p) => p.id === t.project_id)} when={when} late={late} />
  );

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-3 md:gap-4">
        <div className="min-w-0">
          {/* Başlık bağlamı adlandırır: bugünün tarihi. Selamlama yok. */}
          <h1 className="font-display text-[26px] font-semibold md:text-[32px]">
            {today ? `${DAYS_TR[weekday(today) - 1]}, ${Number(today.slice(8))} ${MONTH_NAMES[Number(today.slice(5, 7)) - 1]}` : " "}
          </h1>
          <p className="tabular mt-1 hidden min-h-5 text-sm text-muted md:block">{loaded ? daySummary(items, today, dueToday.length + overdue.length) : ""}</p>
        </div>
        {/* Hava her zaman en sağda, içerik kenarına dayalı */}
        <div className="flex shrink-0 items-center gap-5">
          {tasks.loaded && today && <DayProgress done={doneToday} total={doneToday + dueToday.length + overdue.length} />}
          <HeaderWeather state={weather} open={weatherOpen} onToggle={() => setWeatherOpen((o) => !o)} />
        </div>
      </header>

      {weatherOpen && weather.weather && <WeatherCard weather={weather.weather} />}

      <PortfolioLine portfolio={portfolio} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="stagger min-w-0 space-y-5">
          <NextUpCard now={now} tz={tz} item={hero} lessons={heroLessons} loaded={loaded} schoolDay={items.some((i) => i.kind === "lesson" && i.date === today)} projects={projects.rows} />

          <CaptureBar />

          <Section title="Bugün" href="/gorevler" link="Tüm görevler">
            {!tasks.loaded || !now ? (
              <RowSkeleton />
            ) : (
              <>
                {dueToday.length === 0 && <p className="px-3 py-2.5 text-sm text-faint">Bugün için görev yok.</p>}
                {dueToday.length > 0 && <ul>{dueToday.map((d) => row(d.task, d.due.time === NO_TIME ? "" : d.due.time.replace(":", "."), d.task.due_at! < now.toISOString()))}</ul>}
              </>
            )}
          </Section>

          <Section title="Yaklaşan" href="/ajanda" link="Ajanda">
            {!now || !loaded ? (
              <RowSkeleton />
            ) : upcoming.length === 0 ? (
              <p className="px-3 py-2.5 text-sm text-faint">Önümüzdeki 7 günde başka kayıt yok.</p>
            ) : (
              <ul>
                {upcoming.map((i) => (
                  <li key={i.key}>
                    <Link href={i.href} className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-surface-2">
                      <AgendaMark item={i} projects={projects.rows} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{i.title}</span>
                        {i.location && <span className="block truncate text-xs text-faint">{i.location}</span>}
                      </span>
                      <span className="tabular shrink-0 text-xs text-muted">{agendaWhen(i, now, tz)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {now && overdue.length > 0 && (
            <Section title="Geciken" href="/gorevler" link="Tüm görevler">
              <ul>{overdue.map((d) => row(d.task, whenLabel(d.task.due_at, now, tz), true))}</ul>
            </Section>
          )}

          {now && tasks.loaded && undated.length > 0 && (
            <Section title="Tarihsiz" href="/gorevler" link="Tüm görevler">
              <ul>{undated.map((t) => row(t, "", false))}</ul>
            </Section>
          )}
        </div>

        <aside aria-label="Diğer" className="stagger grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-1">
          <PortfolioCard portfolio={portfolio} className="hidden md:col-span-2 md:block lg:col-span-1" />
          <BirthdaysCard now={now} className="col-span-2 lg:col-span-1" />
        </aside>
      </div>
    </div>
  );
}

/** Bugün biten / toplam görev; görev yoksa hiç görünmez. */
function DayProgress({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  return (
    <div className="hidden shrink-0 items-center gap-2.5 md:flex" role="img" aria-label={`Bugün ${total} görevden ${done} tanesi tamam`}>
      <p className="tabular text-right text-sm leading-tight font-semibold">
        {done}/{total}
        <span className="block text-xs font-normal text-muted">{done === total ? "hepsi tamam" : "tamam"}</span>
      </p>
      <LogoProgress value={done / total} className="size-11" />
    </div>
  );
}

/** Başlığın altındaki kısa özet: "2 ders, 1 etkinlik ve 3 görev bugün". Görev sayısına gecikenler de girer. */
function daySummary(items: AgendaItem[], today: string, taskCount: number) {
  const count = (kind: AgendaItem["kind"]) => items.filter((i) => i.kind === kind && i.date === today).length;
  const all: [number, string][] = [
    [count("lesson"), "ders"],
    [count("exam"), "sınav"],
    [count("event"), "etkinlik"],
    [taskCount, "görev"],
  ];
  const parts = all.filter(([n]) => n).map(([n, label]) => `${n} ${label}`);
  if (!parts.length) return "Bugün planlı bir şey yok";
  const last = parts.pop();
  return `${parts.length ? `${parts.join(", ")} ve ` : ""}${last} bugün`;
}

/* ---------- Sıradaki etkinlik ---------- */

const NEXT_ICON = { event: AgendaIcon, lesson: LessonIcon, exam: ExamIcon };
const NEXT_TITLE = { event: ["Sıradaki etkinlik", "Şu anki etkinlik"], lesson: ["Sıradaki ders", "Şu anki ders"], exam: ["Sıradaki sınav", "Şu anki sınav"] };

function NextUpCard({ now, tz, item, lessons, loaded, schoolDay, projects }: { now: Date | null; tz: string; item: AgendaItem | null; lessons: AgendaItem[]; loaded: boolean; schoolDay: boolean; projects: Project[] }) {
  if (!now || !loaded) return <div className="skeleton h-16 rounded-2xl md:h-32" aria-busy="true" />;
  if (!item) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
        <p className="text-sm text-muted">Önümüzdeki 7 günde saatli bir kayıt yok.</p>
        <MoreLink href="/ajanda" label="Ajanda" />
      </div>
    );
  }
  const ongoing = item.start <= now.toISOString();
  const titles = NEXT_TITLE[item.kind as keyof typeof NEXT_TITLE];
  const project = agendaProject(item, projects);
  const end = item.end && item.end !== item.start ? toWall(item.end, tz) : null;
  const endTime = end && end.date === toWall(item.start, tz).date ? end.time.replace(":", ".") : "";
  const startMs = Date.parse(item.start);
  const endMs = item.end ? Date.parse(item.end) : startMs;
  const elapsed = ongoing && !item.allDay && endMs > startMs ? Math.min(1, (now.getTime() - startMs) / (endMs - startMs)) : null;

  const Icon = NEXT_ICON[item.kind as keyof typeof NEXT_ICON] ?? AgendaIcon;
  const minutes = Math.ceil((startMs - now.getTime()) / 60_000);
  const left = ongoing ? "Şu an" : minutes < 60 ? `${minutes} dk sonra` : minutes < 720 ? `${Math.round(minutes / 60)} sa sonra` : "";
  const bus = item.kind === "lesson" && schoolDay ? SCHOOL : null;
  const mobileBus = bus && (
    <button type="button" onClick={() => openMoovit(bus)} className="flex h-11 w-full items-center gap-3 border-t border-line px-4 text-left text-sm font-medium active:bg-accent-soft">
      <BusFront className="size-5 shrink-0 text-muted" strokeWidth={1.7} />
      <span className="flex-1">Otobüse bak</span>
      <ArrowRight className="size-4 shrink-0 text-muted" />
    </button>
  );
  const deskBus = bus && (
    <button
      type="button"
      onClick={() => openMoovit(bus)}
      className="mt-3.5 flex h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 text-left transition-[border-color,transform] hover:border-line-strong active:scale-[0.99]"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
        <BusFront className="size-[18px]" strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">Otobüse bak</span>
        <span className="block truncate text-xs text-faint">Konumundan {bus.name} · Moovit</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-faint" />
    </button>
  );
  const progress = elapsed !== null && (
    <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-accent-soft" role="progressbar" aria-label="Geçen süre" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(elapsed * 100)}>
      <div className="h-full origin-left rounded-full bg-text transition-transform duration-700 ease-(--ease)" style={{ transform: `scaleX(${elapsed})` }} />
    </div>
  );
  const decoration = (
    <div aria-hidden="true" className="pointer-events-none absolute -right-6 -bottom-14 opacity-[0.13] [--brand:#fff] md:right-4 md:-bottom-16">
      <LogoMark className="door-rise h-48 w-auto md:h-60" decorative />
    </div>
  );

  if (lessons.length > 1) {
    const day = whenLabel(fromWall(item.date, NO_TIME, tz), now, tz);
    const title = ongoing ? "Bugünkü dersler" : "Sıradaki dersler";
    const hours = (l: AgendaItem) => [l.start, l.end ?? l.start].map((iso) => toWall(iso, tz).time.replace(":", ".")).join("–");
    const row = (l: AgendaItem) => (
      <>
        <span className="block leading-snug font-semibold break-words">{l.title}</span>
        <span className="tabular mt-0.5 block text-[13px] text-muted">
          <span className="font-medium text-text">{hours(l)}</span>
          {l.location && ` · ${l.location}`}
        </span>
      </>
    );
    return (
      <>
        <div className="hero-lesson overflow-hidden rounded-2xl md:hidden">
          <div className="flex items-baseline justify-between gap-3 px-4 pt-3 text-[13px] text-muted">
            <h2>
              {title} · <span className="font-semibold text-text">{day}</span>
            </h2>
            {left && <span className="tabular shrink-0">{left}</span>}
          </div>
          <ul className="divide-y divide-line">
            {lessons.map((l) => (
              <li key={l.key}>
                <Link href={l.href} className="flex items-center gap-3 px-4 py-2.5">
                  {project ? <ProjectIcon project={project} className="size-7 rounded-md" /> : <LessonIcon className="size-6 shrink-0 text-muted" />}
                  <span className="min-w-0 flex-1 text-base">{row(l)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {mobileBus}
        </div>
        <Card className="hero-lesson relative hidden overflow-hidden rounded-[18px] md:block">
          {decoration}
          <div className="relative">
            <CardHeader title={title} action={<MoreLink href="/dersler" label="Program" />} />
            <div className="px-5 pt-2 pb-5">
              <p className="text-[13px] font-semibold">
                {day}
                {left && <span className="tabular font-normal text-muted"> · {left}</span>}
              </p>
              <ul className="divide-y divide-line">
                {lessons.map((l, index) => (
                  <li key={l.key} className="py-2.5">
                    <Link href={l.href} className="flex items-start gap-3">
                      {project && <ProjectIcon project={project} className="mt-0.5 size-7 rounded-md" />}
                      <span className="font-display min-w-0 flex-1 text-xl tracking-tight">{row(l)}</span>
                    </Link>
                    {index === 0 && progress}
                  </li>
                ))}
              </ul>
              {deskBus}
            </div>
          </div>
        </Card>
      </>
    );
  }

  return (
    <>
    {/* Telefonda tek satır */}
    <div className="hero-lesson overflow-hidden rounded-2xl md:hidden">
      <Link href={item.href} className="flex items-center gap-3 px-4 py-3">
        {project ? <ProjectIcon project={project} className="size-7 rounded-md" /> : <Icon className="size-6 shrink-0 text-muted" />}
        <span className="min-w-0 flex-1">
          <span className="sr-only">{titles[ongoing ? 1 : 0]}: </span>
          <span className="block truncate text-base leading-snug font-semibold">{item.title}</span>
          <span className="tabular block truncate text-[13px] text-muted">
            {ongoing ? (endTime ? `Bitiş ${endTime}` : "Sürüyor") : `${whenLabel(item.start, now, tz)}${endTime && `–${endTime}`}`}
            {item.location && ` · ${item.location}`}
          </span>
        </span>
        {left && <span className="tabular shrink-0 text-[13px] text-muted">{left}</span>}
      </Link>
      {mobileBus}
    </div>
    <Card className="hero-lesson relative hidden overflow-hidden rounded-[18px] md:block">
      {decoration}
      <div className="relative">
        <CardHeader title={titles[ongoing ? 1 : 0]} action={<MoreLink href={item.kind === "lesson" ? "/dersler" : "/ajanda"} label={item.kind === "lesson" ? "Program" : "Ajanda"} />} />
        <div className="px-5 pt-3 pb-5">
          <Link href={item.href} className="font-display flex items-start gap-3 text-2xl leading-tight font-bold tracking-tight break-words md:text-4xl">
            {project && <ProjectIcon project={project} className="mt-1 size-9 rounded-lg" />}
            <span className="min-w-0">{item.title}</span>
          </Link>
          <p className="tabular mt-2 text-[13px] text-muted">
            <span className="font-medium text-text">
              {ongoing ? "Şu an" : whenLabel(item.start, now, tz)}
              {endTime && (ongoing ? ` · bitiş ${endTime}` : `–${endTime}`)}
            </span>
            {item.location && ` · ${item.location}`}
            {item.projectId && project && ` · ${project.name}`}
          </p>
          {deskBus}
          {progress}
        </div>
      </div>
    </Card>
    </>
  );
}

/* ---------- Listeler ---------- */

function Section({ title, href, link, children }: { title: string; href: string; link: string; children: ReactNode }) {
  return (
    <section>
      <header className="mb-1 flex items-center justify-between gap-3 px-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {/* Telefonda aynı sayfalar alt menüde */}
        <span className="hidden md:block"><MoreLink href={href} label={link} /></span>
      </header>
      {children}
    </section>
  );
}

function RowSkeleton() {
  return (
    <div className="space-y-2 px-3 py-1" aria-busy="true">
      <div className="skeleton h-9" />
      <div className="skeleton h-9" />
    </div>
  );
}

async function complete(task: Task) {
  const ok = await updateRow("tasks", task.id, { status: "done", completed_at: new Date().toISOString() });
  if (!ok) return false;
  // Geri alınca tekrarlayan görevin doğan kopyasını veritabanı kaldırır
  const undo = () => void updateRow("tasks", task.id, { status: task.status, completed_at: null });
  toast("Tamamlandı", "success", { actions: [{ label: "Geri Al", onClick: undo }] });
  return true;
}

/** Sade görev satırı: tek dokunuşla tamamlanan çember, başlık, varsa saat ve proje logosu ya da simgesi. */
function TaskRow({ task, project, when, late }: { task: Task; project?: Project; when: string; late: boolean }) {
  const [leaving, setLeaving] = useState(false);
  function finish() {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => void complete(task).then(() => setLeaving(false)), leaveDelay());
  }
  return (
    <li className="collapsible" data-leaving={leaving || undefined}>
      <div className="flex items-center gap-1 rounded-xl transition-colors hover:bg-surface-2">
        <button type="button" aria-label={`"${task.title}" görevini tamamla`} onClick={finish} className="group flex size-11 shrink-0 items-center justify-center rounded-full">
          <CheckCircle checked={leaving} animate={leaving} late={late} />
        </button>
        <Link href={`/gorevler?gorev=${task.id}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-2 pr-3">
          {project && (
            <>
              <ProjectIcon project={project} className="size-5" />
              <span className="sr-only">{project.name}</span>
            </>
          )}
          <span className={cx("min-w-0 flex-1 text-[15px] leading-snug break-words transition-colors", leaving ? "text-faint line-through" : late && "text-danger")}>{task.title}</span>
          {when && <span className={cx("tabular shrink-0 text-xs", late ? "text-danger" : "text-faint")}>{when}</span>}
        </Link>
      </div>
    </li>
  );
}

/* ---------- Hava durumu ---------- */

type WeatherState = { weather: Weather | null; failed: boolean };

function useWeather(): WeatherState {
  const { settings } = useSettings();
  const lat = settings?.latitude ?? null;
  const lon = settings?.longitude ?? null;
  const [state, setState] = useState<WeatherState>({ weather: null, failed: false });

  useEffect(() => {
    if (lat === null || lon === null) return;
    const ctrl = new AbortController();
    const load = () =>
      fetchWeather(lat, lon, ctrl.signal)
        .then((weather) => setState({ weather, failed: false }))
        .catch((e) => e?.name !== "AbortError" && setState((s) => ({ ...s, failed: true })));
    void load();
    const id = setInterval(load, 15 * 60_000);
    return () => {
      ctrl.abort();
      clearInterval(id);
    };
  }, [lat, lon]);

  return state;
}

const rainDay = (d: Date) => (d.getDate() !== new Date().getDate() ? "Yarın " : "");

/** Açık gecede güneş yerine ay */
function WeatherIcon({ weather, className, strokeWidth }: { weather: Weather; className: string; strokeWidth: number }) {
  const { icon } = describeWeather(weather.code);
  const Icon = icon === "sun" && !weather.isDay ? Moon : WEATHER_ICONS[icon];
  return <Icon aria-hidden="true" className={className} strokeWidth={strokeWidth} />;
}

/** Başlığın sağ ucu: simge, sıcaklık ve yağmur saati ya da durum. Dokununca ayrıntı açılır. */
function HeaderWeather({ state, open, onToggle }: { state: WeatherState; open: boolean; onToggle: () => void }) {
  const { settings, loaded } = useSettings();
  const w = state.weather;

  if (loaded && (settings?.latitude == null || settings.longitude == null)) {
    return <Link href="/ayarlar" className="flex min-h-11 items-center justify-end text-right text-sm text-accent-text">Şehir seç</Link>;
  }
  if (!w) {
    return state.failed ? <p className="text-right text-xs text-faint">Hava alınamıyor</p> : <div className="skeleton h-9 w-20" aria-busy="true" />;
  }

  const rain = w.rainWindows[0];
  const text = rain ? `${rainDay(rain.from)}${clock(rain.from)} yağmur` : describeWeather(w.code).label;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`Hava ${Math.round(w.temperature)} derece, ${text}. Ayrıntıyı ${open ? "kapat" : "aç"}`}
      className="flex min-h-11 items-center gap-2 text-right"
    >
      <WeatherIcon weather={w} className="size-7 shrink-0 text-muted" strokeWidth={1.6} />
      <span className="block">
        <span className="tabular block text-xl leading-none font-semibold">{Math.round(w.temperature)}°</span>
        <span className={cx("mt-1 block max-w-28 truncate text-xs whitespace-nowrap", rain ? "text-info" : "text-muted")}>{text}</span>
      </span>
    </button>
  );
}

/** Havanın altındaki kısa portföy özeti: toplam, günlük ve haftalık durum. Her para birimi ayrı satır. */
function PortfolioLine({ portfolio }: { portfolio: Portfolio }) {
  const { holdings, loading, totals } = portfolio;
  if (!holdings.loaded || !portfolio.settingsLoaded || (loading && totals.length === 0 && holdings.rows.length > 0)) return <div className="skeleton -mt-3 h-11 md:ml-auto md:w-80" aria-busy="true" />;
  if (!totals.length) return null;

  // Telefonda kuruşsuz: üç sütun 360px'e sığsın
  const short = (value: number, currency: string) => money(Math.round(value), currency).replace(/,00(?!\d)/, "");
  const signed = (value: number, text: string) => `${value >= 0 ? "+" : "−"}${text}`;
  const rows = totals.map((t) => ({
    ...t,
    changes: [
      ...(t.dayKnown ? [{ label: "Gün", change: t.dayChange }] : []),
      ...(t.weekKnown ? [{ label: "Hafta", change: t.weekChange }] : []),
    ],
  }));
  const spoken = rows.map((t) => [`toplam ${money(t.value, t.currency)}`, ...t.changes.map((c) => `${c.label === "Gün" ? "günlük" : "haftalık"} ${signed(c.change, money(Math.abs(c.change), t.currency))}`)].join(", "));
  const amount = (value: number, currency: string) => (
    <>
      <span className="md:hidden">{short(value, currency)}</span>
      <span className="hidden md:inline">{money(value, currency)}</span>
    </>
  );

  return (
    <Link href="/portfoy" aria-label={`Portföy: ${spoken.join("; ")}. Ayrıntıya git`} className="tabular -mt-3 block space-y-1 md:ml-auto md:w-fit md:text-right">
      {rows.map((t) => (
        <span key={t.currency} className="grid min-h-11 grid-cols-3 content-center gap-x-3 whitespace-nowrap md:flex md:justify-end md:gap-x-6">
          <span>
            <span className="block text-[11px] text-muted">{t.unpriced > 0 ? "Toplam (eksik)" : "Toplam"}</span>
            <span className="block text-sm font-semibold" title={t.snapshotValue > 0 ? "Son aktarılan fon/hisse değerleri dahil" : undefined}>{amount(t.value, t.currency)}</span>
          </span>
          {t.changes.map(({ label, change }) => {
            const before = t.quotedValue - change;
            const tone = change >= 0 ? "text-success" : "text-danger";
            return (
              <span key={label}>
                <span className="block text-[11px] text-muted" title="Fiyatı alınan hisselerin değişimi">
                  {label}
                  {before > 0 && <span className={cx("ml-1", tone)}>{percent(change / before)}</span>}
                </span>
                <span className={cx("block text-sm", tone)}>
                  {change >= 0 ? "+" : "−"}
                  {amount(Math.abs(change), t.currency)}
                </span>
              </span>
            );
          })}
        </span>
      ))}
    </Link>
  );
}

/** Başlığın altında açılan hava ayrıntısı. */
function WeatherCard({ weather: w }: { weather: Weather }) {
  const { settings } = useSettings();
  return (
    <Card>
      <CardHeader icon={<CloudSun />} title={settings?.city_name ?? "Hava durumu"} />
      <div className="px-4 pt-2 pb-4 md:px-5 md:pt-3 md:pb-5">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 md:gap-3">
              <p className="tabular font-display text-5xl leading-none font-semibold tracking-tight md:text-4xl">{Math.round(w.temperature)}°</p>
              <p className="tabular text-xs font-medium text-muted md:text-sm">
                <span aria-label={`En yüksek ${Math.round(w.high)} derece`}>↑{Math.round(w.high)}°</span>{" "}
                <span aria-label={`En düşük ${Math.round(w.low)} derece`}>↓{Math.round(w.low)}°</span>
              </p>
            </div>
            <p className="mt-1 text-sm text-muted">
              {describeWeather(w.code).label} · hissedilen {Math.round(w.apparent)}°
            </p>
          </div>
          <WeatherIcon weather={w} className="size-12 shrink-0 text-muted" strokeWidth={1.5} />
        </div>

        <div className={cx("mt-4 flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm", w.rainWindows.length ? "bg-info-soft text-info" : "bg-surface-2 text-muted")}>
          <Umbrella className="mt-0.5 size-4 shrink-0" />
          {w.rainWindows.length ? (
            <div className="space-y-0.5 font-medium">
              {w.rainWindows.slice(0, 3).map((r) => (
                <p key={r.from.getTime()} className="tabular">
                  {rainDay(r.from)}
                  {clock(r.from)}–{clock(r.to)} arası yağış bekleniyor
                  {r.maxProbability > 0 && <span className="font-normal opacity-80"> · %{Math.round(r.maxProbability)}</span>}
                </p>
              ))}
            </div>
          ) : (
            <p>Önümüzdeki 24 saatte yağış beklenmiyor.</p>
          )}
        </div>

        <div className="mt-4 flex gap-1 overflow-x-auto pb-1">
          {w.hours.slice(0, 12).map((h, i) => {
            const HIcon = WEATHER_ICONS[describeWeather(h.code).icon];
            return (
              <div key={h.time.getTime()} className="flex min-w-12 flex-1 flex-col items-center gap-1.5 rounded-lg py-1.5 text-xs">
                <span className="tabular text-faint">{i === 0 ? "Şimdi" : clock(h.time).slice(0, 2)}</span>
                <HIcon className="size-4 text-muted" strokeWidth={1.65} />
                <span className="tabular font-medium">{Math.round(h.temperature)}°</span>
                <span className={cx("tabular text-[10px]", h.probability >= 50 ? "font-medium text-info" : "text-faint")}>%{Math.round(h.probability)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

/* ---------- Portföy ---------- */

function usePortfolio() {
  const holdings = useTable("holdings");
  const quotes = useQuotes(holdings.rows);
  const { settings, loaded: settingsLoaded } = useSettings();
  return { ...quotes, holdings, settingsLoaded, totals: portfolioTotals(holdings.rows, quotes.quotes, settings?.portfolio_cash_try ?? null) };
}
type Portfolio = ReturnType<typeof usePortfolio>;

function PortfolioCard({ className, portfolio }: { className?: string; portfolio: Portfolio }) {
  const { holdings, quotes, loading, failed, totals } = portfolio;

  return (
    <Card className={className}>
      <CardHeader icon={<PortfolioIcon />} title="Portföy" action={<span className="hidden md:block"><MoreLink href="/portfoy" label="Detay" /></span>} />
      <div className="px-4 pt-2 pb-4 md:px-5 md:pt-3">
        {!holdings.loaded || !portfolio.settingsLoaded || (loading && totals.length === 0) ? (
          <div className="py-2">
            <div className="skeleton h-16" />
          </div>
        ) : holdings.rows.length === 0 && totals.length === 0 ? (
          <EmptyState icon={<PortfolioIcon />} title="Hisse eklenmedi" hint="Sahip olduğun hisseleri ekle, günlük durumunu buradan izle." action={<Link href="/portfoy" className="text-[13px] font-medium text-accent-text">Hisse ekle</Link>} />
        ) : (
          <>
            {failed && totals.length === 0 && <p className="py-3 text-sm text-muted">Fiyatlar şu an alınamıyor.</p>}
            <ul className="divide-y divide-line">
              {holdings.rows.slice(0, 5).map((h) => {
                const q = quotes[h.symbol];
                const change = q && q.previousClose ? q.price / q.previousClose - 1 : 0;
                return (
                  <li key={h.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="font-medium">{displaySymbol(h.symbol)}</span>
                    {q ? (
                      <span className="tabular flex items-center gap-2.5">
                        <span className="text-muted">{money(q.price, q.currency)}</span>
                        <span className={cx("w-16 text-right text-[13px]", change >= 0 ? "text-success" : "text-danger")}>{percent(change)}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-faint">{h.snapshot_value ? `${money(h.snapshot_value, "TRY")} · Aktarılan` : "—"}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}

/* ---------- Doğum günleri ---------- */

function BirthdaysCard({ now, className }: { now: Date | null; className?: string }) {
  const birthdays = useTable("birthdays");
  const list = now ? upcomingBirthdays(birthdays.rows, now).slice(0, 4) : [];

  return (
    <Card className={className}>
      <CardHeader icon={<BirthdayIcon />} title="Doğum günleri" action={<MoreLink href="/dogum-gunleri" label="Tümü" />} />
      <div className="px-5 pt-2 pb-4">
        {!birthdays.loaded || !now ? (
          <div className="space-y-2 py-2">
            <div className="skeleton h-9" />
            <div className="skeleton h-9" />
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon={<BirthdayIcon />} title="Kayıt yok" hint="Sevdiklerinin doğum günlerini ekle." />
        ) : (
          <ul className="divide-y divide-line">
            {list.map(({ birthday, daysLeft, date }) => (
              <li key={birthday.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm">{birthday.name}</p>
                  <p className="text-xs text-faint">
                    {date.getDate()} {MONTH_NAMES[date.getMonth()]}
                  </p>
                </div>
                <Tag tone={daysLeft === 0 ? "accent" : daysLeft <= 7 ? "warn" : "muted"}>{daysLeft === 0 ? "Bugün" : daysLeftLabel(daysLeft)}</Tag>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function MoreLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="flex items-center gap-0.5 text-xs font-medium text-faint transition-colors hover:text-text">
      {label}
      <ChevronRight className="size-3.5" />
    </Link>
  );
}