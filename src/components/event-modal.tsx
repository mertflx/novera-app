"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Field, Input, Modal, Select, Textarea } from "./ui";
import { localCategory } from "@/lib/capture/categories";
import { fromWall, toWall } from "@/lib/capture/time";
import { deleteRow, insertRow, updateRow, useSettings, useTable } from "@/lib/data";
import { duration } from "@/lib/dates";
import { sortProjects } from "@/lib/projects";
import { toast } from "@/lib/toast";
import type { CalendarEvent, Settings } from "@/lib/types";
import { DEFAULT_TZ } from "@/lib/use-agenda";

const REMINDERS: [number, string][] = [
  [-1, "Yok"],
  [0, "Başlangıçta"],
  [10, "10 dk önce"],
  [30, "30 dk önce"],
  [60, "1 saat önce"],
  [1440, "1 gün önce"],
];

const REPEATS: [string, string][] = [
  ["", "Yok"],
  ["FREQ=DAILY", "Her gün"],
  ["FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "Hafta içi"],
  ["FREQ=WEEKLY", "Her hafta"],
  ["FREQ=MONTHLY", "Her ay"],
  ["FREQ=YEARLY", "Her yıl"],
];

/* Form değerleri "YYYY-MM-DDTHH:MM" duvar saatidir. Süre hesabı saat diliminden bağımsız yapılır;
   mutlak ana yalnızca kaydederken çevrilir. */
const ms = (v: string) => Date.parse(`${v}:00Z`);
const wall = (t: number) => new Date(t).toISOString().slice(0, 16);
const toInput = (iso: string, tz: string) => {
  const w = toWall(iso, tz);
  return `${w.date}T${w.time}`;
};
const fromInput = (v: string, tz: string) => fromWall(v.slice(0, 10), v.slice(11, 16), tz);

/** Etkinlik ekleme ve düzenleme. `event` boşsa yeni etkinlik. */
export function EventModal({ event, onClose }: { event: CalendarEvent | null; onClose: () => void }) {
  const { settings, loaded } = useSettings();
  // Varsayılanlar ve saat dilimi ayarlardan gelir
  if (!loaded || !settings) return null;
  return <EventForm key={event?.id ?? "new"} event={event} settings={settings} onClose={onClose} />;
}

function initialValues(event: CalendarEvent | null, settings: Settings, tz: string) {
  if (event) {
    const start = toInput(event.starts_at, tz);
    const length = Date.parse(event.ends_at) - Date.parse(event.starts_at);
    return {
      start,
      end: wall(ms(start) + length),
      length,
      remind: event.remind_at ? Math.round((Date.parse(event.starts_at) - Date.parse(event.remind_at)) / 60_000) : -1,
    };
  }
  // Sıradaki tam saat
  const now = toWall(new Date(), tz);
  const start = wall(ms(`${now.date}T${now.time.slice(0, 2)}:00`) + 3_600_000);
  const length = (settings.event_minutes ?? 60) * 60_000;
  return { start, end: wall(ms(start) + length), length, remind: settings.event_remind_minutes ?? -1 };
}

function EventForm({ event, settings, onClose }: { event: CalendarEvent | null; settings: Settings; onClose: () => void }) {
  const tz = settings.timezone || DEFAULT_TZ;
  const projects = useTable("projects");
  const lessons = useTable("lessons");
  const [initial] = useState(() => initialValues(event, settings, tz));
  const [title, setTitle] = useState(event?.title ?? "");
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [length, setLength] = useState(initial.length);
  const [location, setLocation] = useState(event?.location ?? "");
  // "auto" yalnızca yeni etkinlikte seçilebilir; veritabanına yazılmaz
  const [projectId, setProjectId] = useState(event ? (event.project_id ?? "") : "auto");
  const [remind, setRemind] = useState(initial.remind);
  const [recurrence, setRecurrence] = useState(event?.recurrence ?? "");
  const [description, setDescription] = useState(event?.description ?? "");

  const badEnd = !!start && !!end && ms(end) < ms(start);
  const valid = !!title.trim() && !!start && !!end && !badEnd;

  // Başlangıç kayınca süre korunur (hatırlatma zaten başlangıca göre tutulur)
  function changeStart(v: string) {
    setStart(v);
    if (v) setEnd(wall(ms(v) + length));
  }
  function changeEnd(v: string) {
    setEnd(v);
    if (v && start && ms(v) >= ms(start)) setLength(ms(v) - ms(start));
  }

  async function save() {
    if (!valid) return;
    const startsAt = fromInput(start, tz);
    const values = {
      title: title.trim(),
      description: description.trim(),
      location: location.trim(),
      project_id: projectId === "auto" ? null : projectId || null,
      starts_at: startsAt,
      ends_at: fromInput(end, tz),
      remind_at: remind === -1 ? null : new Date(Date.parse(startsAt) - remind * 60_000).toISOString(),
      recurrence: recurrence || null,
    };
    onClose();
    if (event) await updateRow("events", event.id, values);
    else {
      if (projectId === "auto") values.project_id = await autoProject(values.title);
      await insertRow("events", values);
    }
  }

  /** Başlığa uyan projeyi bulur, gerekiyorsa kategoriyi oluşturur. */
  async function autoProject(text: string): Promise<string | null> {
    // Liste yüklenmeden aynı kategori ikinci kez açılmasın
    if (!projects.loaded) return null;
    const found = localCategory(text, projects.rows, lessons.rows.map((l) => l.title));
    if (!found?.category) return found?.project_id ?? null;
    const sort_order = Math.max(0, ...projects.rows.map((p) => p.sort_order)) + 1;
    return (await insertRow("projects", { ...found.category, sort_order }))?.id ?? null;
  }

  function remove() {
    if (!event) return;
    onClose();
    void deleteRow("events", event.id).then((ok) => ok && toast("Etkinlik silindi"));
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={event ? "Etkinliği düzenle" : "Yeni etkinlik"}
      footer={
        <>
          {event && (
            <Button variant="ghost" className="mr-auto" onClick={remove}>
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
      <Field label="Başlık">
        <Input autoFocus={!event} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} placeholder="Etkinliğin adı" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Başlangıç">
          <Input type="datetime-local" value={start} onChange={(e) => changeStart(e.target.value)} />
        </Field>
        <Field label="Bitiş" hint={badEnd ? undefined : length >= 60_000 ? `Süre: ${duration(length / 60_000)}` : undefined}>
          <Input type="datetime-local" value={end} min={start} onChange={(e) => changeEnd(e.target.value)} aria-invalid={badEnd} />
          {badEnd && <span role="alert" className="mt-1.5 block text-xs text-danger">Bitiş, başlangıçtan önce olamaz.</span>}
        </Field>
      </div>
      <Field label="Konum">
        <Input maxLength={200} value={location} onChange={(e) => setLocation(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Proje">
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {!event && <option value="auto">Otomatik</option>}
            <option value="">Gelen Kutusu</option>
            {sortProjects(projects.rows).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Hatırlatma">
          <Select value={remind} onChange={(e) => setRemind(Number(e.target.value))}>
            {REMINDERS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            {!REMINDERS.some(([v]) => v === initial.remind) && (
              <option value={initial.remind}>{initial.remind > 0 ? `${duration(initial.remind)} önce` : `${duration(-initial.remind)} sonra`}</option>
            )}
          </Select>
        </Field>
        <Field label="Tekrar">
          <Select value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
            {REPEATS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            {event?.recurrence && !REPEATS.some(([v]) => v === event.recurrence) && <option value={event.recurrence}>Özel</option>}
          </Select>
        </Field>
      </div>
      <Field label="Açıklama">
        <Textarea rows={3} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
    </Modal>
  );
}
