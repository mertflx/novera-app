"use client";

import { ChevronLeft, ChevronRight, Clock, ImageUp, LoaderCircle, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { ExamIcon } from "@/components/icons";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button, Card, cx, EmptyState, Field, IconButton, Input, Modal, PageHeader, Select, SwipeRow, Tag, useNow } from "@/components/ui";
import { deleteRow, insertRow, updateRow, useSettings, useTable } from "@/lib/data";
import { daysBetween, daysLeftLabel, DAY_NAMES, hhmm, isoDay, lessonColor, MONTH_NAMES } from "@/lib/dates";
import type { ExamDraft } from "@/lib/exam-import";
import { imageCanvas } from "@/lib/image";
import { toast } from "@/lib/toast";
import { EXAM_KIND_LABEL, type Exam, type ExamKind } from "@/lib/types";

const pad = (n: number) => String(n).padStart(2, "0");
/** Yerel saate göre YYYY-MM-DD */
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromYmd = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const longDate = (s: string) => fromYmd(s).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" });
const byTime = (a: Exam, b: Exam) => a.exam_date.localeCompare(b.exam_date) || (a.start_time ?? "99").localeCompare(b.start_time ?? "99");
const timeRange = (e: Pick<Exam, "start_time" | "end_time">) => (e.start_time ? `${hhmm(e.start_time)}${e.end_time ? `–${hhmm(e.end_time)}` : ""}` : "Saat yok");

export default function ExamsPage() {
  const { settings, loaded } = useSettings();
  const exams = useTable("exams");
  const now = useNow();
  const today = now ? ymd(now) : "";
  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Exam | { date: string } | null>(null);
  const [found, setFound] = useState<ExamDraft[] | null>(null);
  const [reading, setReading] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const all = [...exams.rows].sort(byTime);
  const view = month ?? (now ? { y: now.getFullYear(), m: now.getMonth() } : null);
  const day = selected ?? today;
  const upcoming = all.filter((e) => e.exam_date >= today);
  const past = all.filter((e) => e.exam_date < today).reverse();

  async function onPick(file: File | undefined) {
    if (!file || reading) return;
    setReading(true);
    try {
      const canvas = await imageCanvas(file, 2000);
      const image = canvas.toDataURL("image/jpeg", 0.88);
      const res = await fetch("/api/exams/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image, today: today || ymd(new Date()) }),
        signal: AbortSignal.timeout(40000),
      }).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (!res?.ok) toast(data?.error ?? "Görüntü okunamadı, tekrar dene.", "error");
      else if (!Array.isArray(data?.exams) || data.exams.length === 0) toast("Görselde sınav bulunamadı. Daha net bir görsel dene.", "error");
      else setFound(data.exams);
    } catch {
      toast("Görüntü okunamadı, tekrar dene.", "error");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (loaded && settings && !settings.show_exams)
    return (
      <>
        <PageHeader title="Sınav takvimi" />
        <EmptyState
          icon={<ExamIcon />}
          title="Sınav takvimi kapalı"
          hint="Ayarlardan açtığında menüde görünür."
          action={
            <Link href="/ayarlar">
              <Button variant="primary">Ayarlara git</Button>
            </Link>
          }
        />
      </>
    );

  const importButton = (
    <Button onClick={() => fileRef.current?.click()} disabled={reading}>
      {reading ? <LoaderCircle className="size-4 animate-spin" /> : <ImageUp className="size-4" />}
      {reading ? "Okunuyor…" : (
        <>
          <span className="sm:hidden">Görselden</span>
          <span className="hidden sm:inline">Görselden ekle</span>
        </>
      )}
    </Button>
  );

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <PageHeader
        title="Sınav takvimi"
        subtitle="Sınavlarını ekle ya da takvimin fotoğrafını yükle; hangi gün ne sınavın olduğunu buradan gör."
        action={
          <>
            {importButton}
            <Button variant="primary" onClick={() => setEditing({ date: day || ymd(new Date()) })}>
              <Plus className="size-4" />
              <span className="sm:hidden">Ekle</span>
              <span className="hidden sm:inline">Sınav ekle</span>
            </Button>
          </>
        }
      />

      {!exams.loaded || !view ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="skeleton h-80" />
          <div className="skeleton h-80" />
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          icon={<ExamIcon />}
          title="Henüz sınav yok"
          hint="Sınav takviminin ekran görüntüsünü ya da fotoğrafını yükle, sınavları senin için okuyayım. İstersen tek tek de ekleyebilirsin."
          action={importButton}
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5">
          <div className="space-y-4">
            <MonthCalendar
              year={view.y}
              month={view.m}
              exams={all}
              today={today}
              selected={day}
              onSelect={setSelected}
              onMove={(delta) => {
                const d = new Date(view.y, view.m + delta, 1);
                setMonth({ y: d.getFullYear(), m: d.getMonth() });
              }}
              onToday={() => {
                setMonth(null);
                setSelected(null);
              }}
            />
            <DayPanel date={day} today={today} exams={all.filter((e) => e.exam_date === day)} onEdit={setEditing} onAdd={() => setEditing({ date: day })} />
          </div>

          <Card className="p-4">
            <h2 className="mb-3 text-base font-semibold">Yaklaşan sınavlar</h2>
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted">Önünde sınav yok. 🎉</p>
            ) : (
              <ExamGroups exams={upcoming} today={today} onEdit={setEditing} onPickDay={(d) => {
                setSelected(d);
                const date = fromYmd(d);
                setMonth({ y: date.getFullYear(), m: date.getMonth() });
              }} />
            )}
            {past.length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <button type="button" onClick={() => setShowPast((v) => !v)} className="text-[13px] font-medium text-muted hover:text-text">
                  {showPast ? "Geçmiş sınavları gizle" : `Geçmiş sınavlar (${past.length})`}
                </button>
                {showPast && <ExamGroups className="mt-3 opacity-70" exams={past} today={today} onEdit={setEditing} />}
              </div>
            )}
          </Card>
        </div>
      )}

      {editing && (
        <ExamModal
          key={"id" in editing ? editing.id : `new-${editing.date}`}
          exam={"id" in editing ? editing : null}
          date={"id" in editing ? editing.exam_date : editing.date}
          onClose={() => setEditing(null)}
        />
      )}
      {found && (
        <ImportModal
          rows={found}
          onClose={() => setFound(null)}
          onSaved={(first) => {
            setFound(null);
            const d = fromYmd(first);
            setMonth({ y: d.getFullYear(), m: d.getMonth() });
            setSelected(first);
          }}
        />
      )}
    </>
  );
}

function MonthCalendar({
  year, month, exams, today, selected, onSelect, onMove, onToday,
}: {
  year: number; month: number; exams: Exam[]; today: string; selected: string;
  onSelect: (d: string) => void; onMove: (delta: number) => void; onToday: () => void;
}) {
  const first = new Date(year, month, 1);
  const lead = isoDay(first) - 1;
  const count = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, i) => {
    const n = i - lead + 1;
    return n >= 1 && n <= count ? ymd(new Date(year, month, n)) : null;
  });
  const byDay = new Map<string, Exam[]>();
  for (const e of exams) byDay.set(e.exam_date, [...(byDay.get(e.exam_date) ?? []), e]);
  const monthCount = exams.filter((e) => e.exam_date.startsWith(`${year}-${pad(month + 1)}`)).length;

  return (
    <Card className="p-3 md:p-4">
      <header className="mb-3 flex items-center gap-2">
        <h2 className="flex-1 text-base font-semibold">
          {MONTH_NAMES[month]} {year}
          {monthCount > 0 && <span className="ml-2 text-xs font-normal text-faint">{monthCount} sınav</span>}
        </h2>
        <Button size="sm" variant="ghost" onClick={onToday}>
          Bugün
        </Button>
        <IconButton label="Önceki ay" onClick={() => onMove(-1)}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <IconButton label="Sonraki ay" onClick={() => onMove(1)}>
          <ChevronRight className="size-4" />
        </IconButton>
      </header>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-faint">
        {DAY_NAMES.map((d) => (
          <span key={d} className="pb-1">
            {d.slice(0, 3)}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const list = byDay.get(d) ?? [];
          const isSel = d === selected;
          const isToday = d === today;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelect(d)}
              aria-pressed={isSel}
              aria-label={`${longDate(d)}${list.length ? `, ${list.length} sınav` : ""}`}
              className={cx(
                "flex min-h-[52px] flex-col items-stretch rounded-lg border p-1 text-left transition-colors md:min-h-[84px] md:p-1.5",
                isSel ? "border-accent-text bg-accent-soft" : list.length ? "border-line bg-surface-2" : "border-transparent hover:bg-surface-2",
              )}
            >
              <span
                className={cx(
                  "tabular mx-auto flex size-6 items-center justify-center rounded-full text-xs md:mx-0",
                  isToday ? "bg-accent font-semibold text-on-accent" : list.length ? "font-semibold text-text" : "text-muted",
                )}
              >
                {Number(d.slice(8))}
              </span>
              {list.length > 0 && (
                <>
                  {/* Telefonda renkli noktalar, geniş ekranda ders adları */}
                  <span className="mt-1 flex flex-wrap justify-center gap-0.5 md:hidden">
                    {list.slice(0, 3).map((e) => (
                      <span key={e.id} className="size-1.5 rounded-full" style={{ background: lessonColor(e.title) }} />
                    ))}
                  </span>
                  <span className="mt-1 hidden space-y-0.5 md:block">
                    {list.slice(0, 2).map((e) => (
                      <span
                        key={e.id}
                        className="block truncate rounded px-1 py-px text-[11px] leading-tight font-medium"
                        style={{ background: `color-mix(in srgb, ${lessonColor(e.title)} 22%, transparent)` }}
                      >
                        {e.title}
                      </span>
                    ))}
                    {list.length > 2 && <span className="block px-1 text-[10px] text-faint">+{list.length - 2}</span>}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function DayPanel({ date, today, exams, onEdit, onAdd }: { date: string; today: string; exams: Exam[]; onEdit: (e: Exam) => void; onAdd: () => void }) {
  if (!date) return null;
  const offset = today ? daysBetween(fromYmd(today), fromYmd(date)) : 0;
  return (
    <Card className="p-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold first-letter:uppercase">{longDate(date)}</h2>
        {offset >= 0 && offset <= 60 && <Tag tone={offset <= 2 ? "danger" : offset <= 7 ? "warn" : "muted"}>{daysLeftLabel(offset)}</Tag>}
      </header>
      {exams.length === 0 ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">Bu gün sınavın yok.</p>
          <Button size="sm" variant="ghost" onClick={onAdd}>
            <Plus className="size-4" />
            Bu güne ekle
          </Button>
        </div>
      ) : (
        <ul className="space-y-2">
          {exams.map((e) => (
            <li key={e.id}>
              <ExamRow exam={e} onEdit={onEdit} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ExamRow({ exam, onEdit }: { exam: Exam; onEdit: (e: Exam) => void }) {
  const color = lessonColor(exam.title);
  return (
    <SwipeRow
      actions={[
        { label: "Düzenle", icon: <Pencil className="size-4" />, tone: "muted", onClick: () => onEdit(exam) },
        { label: "Sil", icon: <Trash2 className="size-4" />, tone: "danger", onClick: () => void deleteRow("exams", exam.id) },
      ]}
    >
      <button
        type="button"
        onClick={() => onEdit(exam)}
        style={{ background: `color-mix(in srgb, ${color} 9%, var(--surface-2))` }}
        className="flex w-full items-stretch gap-3 rounded-xl border border-line py-3 pr-3 pl-0 text-left transition-colors hover:border-line-strong"
      >
        <span className="ml-0.5 w-1 shrink-0 self-stretch rounded-full" style={{ background: color }} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm leading-snug font-medium">{exam.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="tabular flex items-center gap-1">
              <Clock className="size-3" />
              {timeRange(exam)}
            </span>
            {exam.room && (
              <span className="flex items-center gap-1">
                <MapPin className="size-3" />
                {exam.room}
              </span>
            )}
          </span>
        </span>
        <span className="self-center">
          <Tag tone={exam.kind === "final" ? "accent" : exam.kind === "butunleme" ? "warn" : "muted"}>{EXAM_KIND_LABEL[exam.kind]}</Tag>
        </span>
      </button>
    </SwipeRow>
  );
}

function ExamGroups({ exams, today, onEdit, onPickDay, className }: { exams: Exam[]; today: string; onEdit: (e: Exam) => void; onPickDay?: (d: string) => void; className?: string }) {
  const groups: [string, Exam[]][] = [];
  for (const e of exams) {
    const last = groups.at(-1);
    if (last && last[0] === e.exam_date) last[1].push(e);
    else groups.push([e.exam_date, [e]]);
  }
  return (
    <div className={cx("space-y-4", className)}>
      {groups.map(([date, list]) => {
        const offset = today ? daysBetween(fromYmd(today), fromYmd(date)) : 0;
        return (
          <section key={date}>
            <button type="button" onClick={() => onPickDay?.(date)} className="mb-1.5 flex w-full items-center justify-between gap-2 text-left">
              <span className="text-[13px] font-semibold first-letter:uppercase">{longDate(date)}</span>
              {offset >= 0 && <span className={cx("tabular text-xs", offset <= 2 ? "text-danger" : offset <= 7 ? "text-warn" : "text-faint")}>{daysLeftLabel(offset)}</span>}
            </button>
            <ul className="space-y-2">
              {list.map((e) => (
                <li key={e.id}>
                  <ExamRow exam={e} onEdit={onEdit} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function ExamFields({ value, onChange }: { value: ExamDraft; onChange: (v: ExamDraft) => void }) {
  const set = (patch: Partial<ExamDraft>) => onChange({ ...value, ...patch });
  return (
    <>
      <Field label="Ders">
        <Input value={value.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} placeholder="örn. Matematik I" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tarih">
          <Input type="date" value={value.exam_date} onChange={(e) => set({ exam_date: e.target.value })} />
        </Field>
        <Field label="Tür">
          <Select value={value.kind} onChange={(e) => set({ kind: e.target.value as ExamKind })}>
            {Object.entries(EXAM_KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Başlangıç">
          <Input type="time" value={value.start_time ?? ""} onChange={(e) => set({ start_time: e.target.value || null })} />
        </Field>
        <Field label="Bitiş">
          <Input type="time" value={value.end_time ?? ""} onChange={(e) => set({ end_time: e.target.value || null })} />
        </Field>
      </div>
      <Field label="Derslik">
        <Input value={value.room} maxLength={80} onChange={(e) => set({ room: e.target.value })} placeholder="örn. A-101" />
      </Field>
    </>
  );
}

const draftValid = (d: ExamDraft) => Boolean(d.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(d.exam_date) && (!d.start_time || !d.end_time || d.start_time < d.end_time));
const toRow = (d: ExamDraft) => ({
  title: d.title.trim(),
  kind: d.kind,
  exam_date: d.exam_date,
  start_time: d.start_time ? `${d.start_time.slice(0, 5)}:00` : null,
  end_time: d.start_time && d.end_time ? `${d.end_time.slice(0, 5)}:00` : null,
  room: d.room.trim(),
});

function ExamModal({ exam, date, onClose }: { exam: Exam | null; date: string; onClose: () => void }) {
  const [draft, setDraft] = useState<ExamDraft>(
    exam
      ? { title: exam.title, kind: exam.kind, exam_date: exam.exam_date, start_time: exam.start_time && hhmm(exam.start_time), end_time: exam.end_time && hhmm(exam.end_time), room: exam.room }
      : { title: "", kind: "final", exam_date: date, start_time: "09:00", end_time: null, room: "" },
  );
  const valid = draftValid(draft);

  async function save() {
    if (!valid) return;
    onClose();
    if (exam) await updateRow("exams", exam.id, toRow(draft));
    else await insertRow("exams", toRow(draft));
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={exam ? "Sınavı düzenle" : "Sınav ekle"}
      footer={
        <>
          {exam && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onClose();
                void deleteRow("exams", exam.id);
              }}
            >
              <Trash2 className="size-4" />
              Sil
            </Button>
          )}
          <Button onClick={onClose}>Vazgeç</Button>
          <Button variant="primary" onClick={save} disabled={!valid}>
            Kaydet
          </Button>
        </>
      }
    >
      <ExamFields value={draft} onChange={setDraft} />
      {draft.start_time && draft.end_time && draft.start_time >= draft.end_time && <p className="text-[13px] text-danger">Bitiş saati başlangıçtan sonra olmalı.</p>}
    </Modal>
  );
}

function ImportModal({ rows, onClose, onSaved }: { rows: ExamDraft[]; onClose: () => void; onSaved: (firstDate: string) => void }) {
  const [items, setItems] = useState(() => rows.map((r) => ({ ...r, on: true })));
  const [open, setOpen] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const chosen = items.filter((i) => i.on);
  const valid = chosen.length > 0 && chosen.every(draftValid);

  async function save() {
    if (!valid || saving) return;
    setSaving(true);
    let ok = 0;
    for (const item of chosen) if (await insertRow("exams", toRow(item))) ok++;
    setSaving(false);
    if (ok) toast(`${ok} sınav eklendi`, "success");
    onSaved([...chosen].sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0].exam_date);
  }

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={`${rows.length} sınav bulundu`}
      footer={
        <>
          <Button onClick={onClose}>Vazgeç</Button>
          <Button variant="primary" onClick={save} disabled={!valid || saving}>
            {saving ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {chosen.length} sınavı ekle
          </Button>
        </>
      }
    >
      <p className="text-[13px] text-muted">Kaydetmeden önce kontrol et: yanlış okunan satıra dokunup düzelt, istemediklerinin işaretini kaldır.</p>
      <ul className="space-y-2">
        {items.map((item, i) => (
          <li key={i} className={cx("rounded-xl border p-3", item.on ? "border-line bg-surface-2/60" : "border-line opacity-50", !draftValid(item) && item.on && "border-danger/60")}>
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={item.on}
                onChange={(e) => setItems((all) => all.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))}
                aria-label={`${item.title} sınavını ekle`}
                className="mt-1 size-4 shrink-0 accent-[var(--accent)]"
              />
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === i ? null : i)}>
                <span className="block text-sm font-medium">{item.title || "Adsız"}</span>
                <span className="tabular mt-0.5 block text-xs text-muted">
                  {/^\d{4}-\d{2}-\d{2}$/.test(item.exam_date) ? longDate(item.exam_date) : "Tarih yok"} · {timeRange(item)}
                  {item.room && ` · ${item.room}`} · {EXAM_KIND_LABEL[item.kind]}
                </span>
              </button>
              <IconButton label="Düzenle" onClick={() => setOpen(open === i ? null : i)}>
                <Pencil className="size-4" />
              </IconButton>
            </div>
            {open === i && (
              <div className="mt-3 space-y-3 border-t border-line pt-3">
                <ExamFields value={item} onChange={(v) => setItems((all) => all.map((x, j) => (j === i ? { ...x, ...v } : x)))} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
