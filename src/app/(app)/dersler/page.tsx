"use client";

import { Check, MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { LessonIcon } from "@/components/icons";
import { useState } from "react";
import { FinalCalculator } from "@/components/final-calculator";
import { Button, Card, cx, EmptyState, Field, IconButton, Input, Modal, PageHeader, Segmented, Select, SwipeRow, Tag, useNow } from "@/components/ui";
import { deleteRow, insertRow, updateRow, useTable } from "@/lib/data";
import { DAY_NAMES, duration, hhmm, isoDay, lessonColor, toMinutes } from "@/lib/dates";
import { PROJECT_COLORS, type Lesson, type Schedule } from "@/lib/types";

export default function LessonsPage() {
  const schedules = useTable("schedules");
  const lessons = useTable("lessons");
  const now = useNow();
  const [picked, setPicked] = useState<string | null>(null);
  const [editingLesson, setEditingLesson] = useState<Lesson | { day: number } | null>(null);
  const [editingSchedule, setEditingSchedule] = useState<Schedule | "new" | null>(null);
  const [editMode, setEditMode] = useState(false);

  const sorted = [...schedules.rows].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.created_at.localeCompare(b.created_at));
  const current = sorted.find((s) => s.id === picked) ?? sorted[0];
  const mine = current ? lessons.rows.filter((l) => l.schedule_id === current.id) : [];
  const today = now ? isoDay(now) : 0;
  const nowMin = now ? now.getHours() * 60 + now.getMinutes() : -1;
  // Düzenleme modunda tüm günler (hafta sonu dahil); normalde yalnızca dersi olan günler
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => editMode || mine.some((l) => l.day === d));

  return (
    <>
      <PageHeader
        title="Dersler"
        subtitle="Haftalık programların. Yıldızlı program ana sayfada ve bildirimlerde kullanılır."
        action={
          current && (
            <div className="flex items-center gap-2">
              <Button onClick={() => setEditMode((v) => !v)} aria-pressed={editMode}>
                {editMode ? <Check className="size-4" /> : <Pencil className="size-4" />}
                {editMode ? "Bitti" : "Düzenle"}
              </Button>
              <Button variant="primary" onClick={() => setEditingLesson({ day: today && today <= 5 ? today : 1 })}>
                <Plus className="size-4" />
                Ders ekle
              </Button>
            </div>
          )
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2 pb-1">
        {sorted.length > 0 && (
          <Segmented wrap value={current?.id ?? ""} onChange={setPicked} options={sorted.map((s) => ({ value: s.id, label: `${s.is_primary ? "★ " : ""}${s.name}` }))} />
        )}
        {current && (
          <IconButton label="Programı düzenle" onClick={() => setEditingSchedule(current)}>
            <Pencil className="size-4" />
          </IconButton>
        )}
        <Button size="sm" variant="ghost" onClick={() => setEditingSchedule("new")}>
          <Plus className="size-4" />
          Program
        </Button>
      </div>

      {!schedules.loaded || !lessons.loaded ? (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="skeleton h-44" />
          <div className="skeleton h-44" />
          <div className="skeleton h-44" />
        </div>
      ) : !current ? (
        <EmptyState icon={<LessonIcon />} title="Henüz program yok" hint="Kendi ders programını oluşturarak başla." action={<Button variant="primary" onClick={() => setEditingSchedule("new")}>Program oluştur</Button>} />
      ) : mine.length === 0 && !editMode ? (
        <EmptyState
          icon={<LessonIcon />}
          title="Bu programda henüz ders yok"
          hint="İlk dersini ekleyerek programı doldurmaya başla."
          action={
            <Button variant="primary" onClick={() => setEditingLesson({ day: today && today <= 5 ? today : 1 })}>
              Ders ekle
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {days.map((day) => {
            const list = mine.filter((l) => l.day === day).sort((a, b) => a.start_time.localeCompare(b.start_time));
            const isToday = day === today;
            return (
              <Card key={day} className={cx("p-4", isToday && "border-accent-text/60")}>
                <header className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    {DAY_NAMES[day - 1]}
                    {isToday && <Tag tone="accent">Bugün</Tag>}
                  </h2>
                  {list.length > 0 ? (
                    <span className="tabular text-xs text-faint">
                      {list.length} ders · {duration(list.reduce((t, l) => t + toMinutes(l.end_time) - toMinutes(l.start_time), 0))}
                    </span>
                  ) : (
                    <span className="text-xs text-faint">Boş gün</span>
                  )}
                </header>
                <ul className="space-y-2">
                  {list.map((l) => {
                    const live = isToday && toMinutes(l.start_time) <= nowMin && nowMin < toMinutes(l.end_time);
                    const color = lessonColor(l.title);
                    return (
                      <li key={l.id}>
                        <SwipeRow
                          actions={[
                            { label: "Düzenle", icon: <Pencil className="size-4" />, tone: "muted", onClick: () => setEditingLesson(l) },
                            { label: "Sil", icon: <Trash2 className="size-4" />, tone: "danger", onClick: () => void deleteRow("lessons", l.id) },
                          ]}
                        >
                          <button
                            type="button"
                            onClick={() => setEditingLesson(l)}
                            style={live ? undefined : { background: `color-mix(in srgb, ${color} 9%, var(--surface-2))` }}
                            className={cx(
                              "flex w-full items-stretch gap-3 rounded-xl border py-3 pr-3 pl-0 text-left transition-colors hover:border-line-strong",
                              live ? "border-accent-text bg-accent-soft" : "border-line",
                            )}
                          >
                            <span className="ml-0.5 w-1 shrink-0 self-stretch rounded-full" style={{ background: color }} />
                            <span className="tabular w-[52px] shrink-0 self-center text-xs leading-tight text-muted">
                              <span className="block text-sm font-semibold text-text">{hhmm(l.start_time)}</span>
                              {hhmm(l.end_time)}
                            </span>
                            <span className="min-w-0 flex-1 self-center">
                              <span className="block text-sm leading-snug font-medium">{l.title}</span>
                              {l.room && (
                                <span className="mt-0.5 flex items-center gap-1 text-xs text-faint">
                                  <MapPin className="size-3" />
                                  {l.room}
                                </span>
                              )}
                            </span>
                            {live && (
                              <span className="self-center">
                                <Tag tone="accent">Şimdi</Tag>
                              </span>
                            )}
                          </button>
                        </SwipeRow>
                      </li>
                    );
                  })}
                </ul>
                {editMode && (
                <button type="button" onClick={() => setEditingLesson({ day })} className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-medium text-faint hover:bg-surface-2 hover:text-text">
                  <Plus className="size-4" />
                  Ders ekle
                </button>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <div className="mt-6 max-w-2xl">
        <FinalCalculator />
      </div>

      {editingLesson && current && (
        <LessonModal
          key={"id" in editingLesson ? editingLesson.id : `new-${editingLesson.day}`}
          lesson={"id" in editingLesson ? editingLesson : null}
          day={editingLesson.day}
          scheduleId={current.id}
          onClose={() => setEditingLesson(null)}
        />
      )}
      {editingSchedule && (
        <ScheduleModal
          key={editingSchedule === "new" ? "new" : editingSchedule.id}
          schedule={editingSchedule === "new" ? null : editingSchedule}
          all={schedules.rows}
          onClose={() => setEditingSchedule(null)}
          onCreated={setPicked}
        />
      )}
    </>
  );
}

function LessonModal({ lesson, day, scheduleId, onClose }: { lesson: Lesson | null; day: number; scheduleId: string; onClose: () => void }) {
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [room, setRoom] = useState(lesson?.room ?? "");
  const [d, setD] = useState(lesson?.day ?? day);
  const [start, setStart] = useState(lesson ? hhmm(lesson.start_time) : "09:00");
  const [end, setEnd] = useState(lesson ? hhmm(lesson.end_time) : "10:00");
  const valid = title.trim() && start && end && start < end;

  async function save() {
    if (!valid) return;
    const values = { title: title.trim(), room: room.trim(), day: d, start_time: `${start}:00`, end_time: `${end}:00` };
    onClose();
    if (lesson) await updateRow("lessons", lesson.id, values);
    else await insertRow("lessons", { ...values, schedule_id: scheduleId });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={lesson ? "Dersi düzenle" : "Ders ekle"}
      footer={
        <>
          {lesson && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onClose();
                void deleteRow("lessons", lesson.id);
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
      <Field label="Ders adı">
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="örn. İstatistik" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Gün">
          <Select value={d} onChange={(e) => setD(Number(e.target.value))}>
            {DAY_NAMES.map((n, i) => (
              <option key={n} value={i + 1}>
                {n}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Derslik">
          <Input value={room} onChange={(e) => setRoom(e.target.value)} placeholder="örn. Derslik 202" />
        </Field>
        <Field label="Başlangıç">
          <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Bitiş">
          <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      {start && end && start >= end && <p className="text-[13px] text-danger">Bitiş saati başlangıçtan sonra olmalı.</p>}
    </Modal>
  );
}

function ScheduleModal({ schedule, all, onClose, onCreated }: { schedule: Schedule | null; all: Schedule[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState(schedule?.name ?? "");
  const [color, setColor] = useState(schedule?.color ?? PROJECT_COLORS[all.length % PROJECT_COLORS.length]);
  const [confirming, setConfirming] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    onClose();
    if (schedule) await updateRow("schedules", schedule.id, { name: trimmed, color });
    else {
      const created = await insertRow("schedules", { name: trimmed, color, is_primary: all.length === 0 });
      if (created) onCreated(created.id);
    }
  }

  async function makePrimary() {
    if (!schedule) return;
    onClose();
    // Önce eskisini kaldır: veritabanı aynı anda yalnızca bir ana programa izin verir
    for (const s of all) if (s.is_primary && s.id !== schedule.id) await updateRow("schedules", s.id, { is_primary: false });
    await updateRow("schedules", schedule.id, { is_primary: true });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={schedule ? "Programı düzenle" : "Yeni program"}
      footer={
        <>
          {schedule &&
            (confirming ? (
              <Button
                variant="danger"
                className="mr-auto"
                onClick={() => {
                  onClose();
                  void deleteRow("schedules", schedule.id);
                }}
              >
                Eminim, sil
              </Button>
            ) : (
              <Button variant="ghost" className="mr-auto" onClick={() => setConfirming(true)}>
                <Trash2 className="size-4" />
                Sil
              </Button>
            ))}
          <Button onClick={onClose}>Vazgeç</Button>
          <Button variant="primary" onClick={save} disabled={!name.trim()}>
            Kaydet
          </Button>
        </>
      }
    >
      <Field label="Program adı">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="örn. Benim programım" />
      </Field>
      <Field label="Renk">
        <div className="flex flex-wrap gap-2">
          {PROJECT_COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Renk ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={cx("size-9 rounded-full transition-transform", color === c && "scale-110 ring-2 ring-text ring-offset-2 ring-offset-surface")} style={{ background: c }} />
          ))}
        </div>
      </Field>
      {schedule && !schedule.is_primary && (
        <Button onClick={makePrimary} className="w-full">
          <Star className="size-4" />
          Ana programım yap
        </Button>
      )}
      {schedule?.is_primary && <p className="text-[13px] text-muted">★ Bu senin ana programın: ana sayfadaki “sıradaki ders” ve ders bildirimleri buradan gelir.</p>}
      {confirming && <p className="text-[13px] text-danger">Program ve içindeki tüm dersler kalıcı olarak silinir.</p>}
    </Modal>
  );
}
