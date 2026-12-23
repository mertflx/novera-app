"use client";

import { Plus } from "lucide-react";
import { AgendaMark } from "@/components/agenda-mark";
import { AgendaIcon } from "@/components/icons";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { EventModal } from "@/components/event-modal";
import { Button, CheckCircle, cx, EmptyState, PageHeader, Segmented, useNow } from "@/components/ui";
import type { AgendaItem } from "@/lib/agenda";
import { addDays, DAYS_TR, toWall, weekday } from "@/lib/capture/time";
import { updateRow, useSettings, useTable } from "@/lib/data";
import { MONTH_NAMES } from "@/lib/dates";
import type { CalendarEvent } from "@/lib/types";
import { DEFAULT_TZ, isPast, useAgenda } from "@/lib/use-agenda";

const STEP = 14;
const MAX_DAYS = 90;

export default function AgendaPage() {
  return (
    <Suspense>
      <Agenda />
    </Suspense>
  );
}

/** "Bugün · 22 Aralık Salı" */
function dayHeading(date: string, today: string) {
  const [y, m, d] = date.split("-").map(Number);
  const full = `${d} ${MONTH_NAMES[m - 1]} ${DAYS_TR[weekday(date) - 1]}${String(y) === today.slice(0, 4) ? "" : ` ${y}`}`;
  if (date === today) return `Bugün · ${full}`;
  if (date === addDays(today, 1)) return `Yarın · ${full}`;
  return full;
}

/** Birleşik ajanda. URL: ?etkinlik=<id> o etkinliğin penceresini açar. */
function Agenda() {
  const router = useRouter();
  const linkedId = useSearchParams().get("etkinlik");
  const now = useNow();
  const { settings } = useSettings();
  const events = useTable("events");
  const projects = useTable("projects");
  const [days, setDays] = useState(STEP);
  const [filter, setFilter] = useState<"all" | "events">("all");
  // null: kapalı · { event: null }: yeni etkinlik
  const [editing, setEditing] = useState<{ event: CalendarEvent | null } | null>(null);
  const { items, loaded } = useAgenda(now, days);

  const tz = settings?.timezone || DEFAULT_TZ;
  const today = now ? toWall(now, tz).date : "";
  // Derin bağlantı aralık dışındaki etkinliği de açar
  const linked = linkedId ? events.rows.find((e) => e.id === linkedId) : undefined;
  const modal = editing ?? (linked ? { event: linked } : null);

  function closeModal() {
    setEditing(null);
    if (linkedId) router.replace("/ajanda", { scroll: false });
  }

  const groups = new Map<string, AgendaItem[]>();
  for (const item of items) {
    if (filter === "events" && item.kind !== "event") continue;
    const list = groups.get(item.date);
    if (list) list.push(item);
    else groups.set(item.date, [item]);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Ajanda"
        action={
          <Button variant="primary" onClick={() => setEditing({ event: null })}>
            <Plus className="size-4" />
            Yeni etkinlik
          </Button>
        }
      />
      <Segmented
        className="mb-5"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "Tümü" },
          { value: "events", label: "Etkinlikler" },
        ]}
      />

      {!loaded || !now ? (
        <div className="space-y-2" aria-busy="true">
          <div className="skeleton h-5 w-44" />
          <div className="skeleton h-14" />
          <div className="skeleton h-14" />
          <div className="skeleton mt-5 h-5 w-36" />
          <div className="skeleton h-14" />
        </div>
      ) : (
        <>
          {groups.size === 0 ? (
            <EmptyState icon={<AgendaIcon />} title={filter === "events" ? "Etkinlik yok" : "Ajanda boş"} hint={`Önümüzdeki ${days} günde kayıt bulunmuyor.`} />
          ) : (
            <div key={filter} className="stagger space-y-6">
              {[...groups].map(([date, list]) => (
                <section key={date}>
                  <h2 className={cx("mb-1.5 text-[13px] font-semibold", date === today ? "text-accent-text" : "text-muted")}>{dayHeading(date, today)}</h2>
                  <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                    {list.map((item) => (
                      <li key={item.key} className="flex">
                        <RowTarget
                          item={item}
                          onEvent={() => {
                            const event = events.rows.find((e) => e.id === item.id);
                            if (event) setEditing({ event });
                          }}
                        >
                          <span className={cx("flex min-h-11 items-center gap-3 px-4 py-2", isPast(item, now) && "opacity-50")}>
                            <TimeCell item={item} tz={tz} />
                            <AgendaMark item={item} projects={projects.rows} />
                            <span className="min-w-0 flex-1">
                              <span className={cx("block text-[15px] leading-snug break-words", item.done && "line-through")}>{item.title}</span>
                              {item.location && <span className="block truncate text-xs text-faint">{item.location}</span>}
                            </span>
                          </span>
                        </RowTarget>
                        {item.kind === "event" && (
                          <button
                            type="button"
                            aria-label={item.done ? `"${item.title}" etkinliğini geri al` : `"${item.title}" etkinliğini tamamla`}
                            onClick={() => void updateRow("events", item.id, { completed_at: item.done ? null : new Date().toISOString() })}
                            className="group flex w-12 shrink-0 items-center justify-center"
                          >
                            <CheckCircle checked={!!item.done} />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
          {days < MAX_DAYS && (
            <div className="mt-5 flex justify-center">
              <Button variant="ghost" onClick={() => setDays((d) => Math.min(d + STEP, MAX_DAYS))}>
                Daha fazla göster
              </Button>
            </div>
          )}
        </>
      )}

      {modal && <EventModal key={modal.event?.id ?? "new"} event={modal.event} onClose={closeModal} />}
    </div>
  );
}

/** Etkinlik pencere açar, diğer türler kendi sayfasına gider. */
function RowTarget({ item, onEvent, children }: { item: AgendaItem; onEvent: () => void; children: ReactNode }) {
  const className = "block min-w-0 flex-1 text-left transition-colors hover:bg-surface-2";
  return item.kind === "event" ? (
    <button type="button" onClick={onEvent} className={className}>
      {children}
    </button>
  ) : (
    <Link href={item.href} className={className}>
      {children}
    </Link>
  );
}

function TimeCell({ item, tz }: { item: AgendaItem; tz: string }) {
  const start = toWall(item.start, tz);
  // Önceki günden sarkan etkinlikte başlangıç saati yanıltır
  const carried = !item.allDay && start.date < item.date;
  const end = item.end && !item.allDay ? toWall(item.end, tz) : null;
  return (
    <span className="tabular w-14 shrink-0 text-[13px] leading-tight">
      {item.kind === "birthday" ? null : item.allDay ? (
        <span className="text-xs text-faint">Tüm gün</span>
      ) : (
        <>
          <span className="block font-medium">{carried ? "Sürüyor" : start.time.replace(":", ".")}</span>
          {end && end.date === item.date && item.end !== item.start && <span className="block text-xs text-faint">{end.time.replace(":", ".")}</span>}
        </>
      )}
    </span>
  );
}
