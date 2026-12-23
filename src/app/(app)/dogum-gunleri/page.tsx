"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { BirthdayIcon } from "@/components/icons";
import { useState } from "react";
import { Button, Card, cx, EmptyState, Field, Input, Modal, PageHeader, Select, SwipeRow, Tag, useNow } from "@/components/ui";
import { deleteRow, insertRow, updateRow, useTable } from "@/lib/data";
import { daysLeftLabel, MONTH_NAMES, upcomingBirthdays, zodiac } from "@/lib/dates";
import type { Birthday } from "@/lib/types";

export default function BirthdaysPage() {
  const birthdays = useTable("birthdays");
  const now = useNow();
  const [editing, setEditing] = useState<Birthday | "new" | null>(null);
  const list = now ? upcomingBirthdays(birthdays.rows, now) : [];

  // Yaklaşma sırasına göre, aya göre gruplanmış
  const groups: { label: string; items: typeof list }[] = [];
  for (const item of list) {
    const label = `${MONTH_NAMES[item.date.getMonth()]} ${item.date.getFullYear()}`;
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }

  return (
    <>
      <PageHeader
        title="Doğum Günleri"
        subtitle="Sevdiklerinin özel günleri. Bir gün önce ve o gün bildirim alırsın."
        action={
          <Button variant="primary" onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            Kişi ekle
          </Button>
        }
      />

      {!birthdays.loaded || !now ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div className="skeleton h-40" />
          <div className="skeleton h-40" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState icon={<BirthdayIcon />} title="Henüz kimse eklenmedi" hint="İlk doğum gününü ekleyerek başla." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <Card key={g.label} className="p-4">
              <h2 className="mb-2 text-[13px] font-medium text-muted">{g.label}</h2>
              <ul className="divide-y divide-line">
                {g.items.map(({ birthday, date, daysLeft, turns }) => (
                  <li key={birthday.id}>
                    <SwipeRow
                      actions={[
                        { label: "Düzenle", icon: <Pencil className="size-4" />, tone: "muted", onClick: () => setEditing(birthday) },
                        { label: "Sil", icon: <Trash2 className="size-4" />, tone: "danger", onClick: () => void deleteRow("birthdays", birthday.id) },
                      ]}
                    >
                      <button type="button" onClick={() => setEditing(birthday)} className="flex w-full items-center gap-3 bg-surface py-2.5 text-left">
                        <span className={cx("tabular flex size-10 shrink-0 flex-col items-center justify-center rounded-xl text-sm leading-none font-semibold", daysLeft === 0 ? "bg-accent text-on-accent" : "bg-surface-2")}>
                          {date.getDate()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{birthday.name}</span>
                          <span className="flex min-w-0 items-center gap-1.5 text-xs text-faint">
                            <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 whitespace-nowrap text-muted">
                              {zodiac(birthday.month, birthday.day).symbol} {zodiac(birthday.month, birthday.day).name}
                            </span>
                            <span className="min-w-0 truncate">
                              {date.toLocaleDateString("tr-TR", { weekday: "long" })}
                              {turns ? ` · ${turns} yaşına giriyor` : ""}
                              {birthday.note ? ` · ${birthday.note}` : ""}
                            </span>
                          </span>
                        </span>
                        <Tag tone={daysLeft === 0 ? "accent" : daysLeft <= 7 ? "warn" : "muted"}>{daysLeft === 0 ? "Bugün" : daysLeftLabel(daysLeft)}</Tag>
                      </button>
                    </SwipeRow>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {editing && <BirthdayModal key={editing === "new" ? "new" : editing.id} birthday={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function BirthdayModal({ birthday, onClose }: { birthday: Birthday | null; onClose: () => void }) {
  const [name, setName] = useState(birthday?.name ?? "");
  const [day, setDay] = useState(birthday?.day ?? 1);
  const [month, setMonth] = useState(birthday?.month ?? 1);
  const [year, setYear] = useState(birthday?.year ? String(birthday.year) : "");
  const [note, setNote] = useState(birthday?.note ?? "");
  const maxDay = new Date(2024, month, 0).getDate(); // artık yıl: 29 Şubat'a izin ver
  const yearNum = year ? Number(year) : null;
  const valid = name.trim() && day <= maxDay && (yearNum === null || (yearNum >= 1900 && yearNum <= new Date().getFullYear()));

  async function save() {
    if (!valid) return;
    const values = { name: name.trim(), day, month, year: yearNum, note: note.trim() };
    onClose();
    if (birthday) await updateRow("birthdays", birthday.id, values);
    else await insertRow("birthdays", values);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={birthday ? "Kişiyi düzenle" : "Doğum günü ekle"}
      footer={
        <>
          {birthday && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onClose();
                void deleteRow("birthdays", birthday.id);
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
      <Field label="İsim">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="örn. Annem" />
      </Field>
      <div className="grid grid-cols-[1fr_1.6fr_1.2fr] gap-3">
        <Field label="Gün">
          <Select value={Math.min(day, maxDay)} onChange={(e) => setDay(Number(e.target.value))}>
            {Array.from({ length: maxDay }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ay">
          <Select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Yıl (isteğe bağlı)">
          <Input inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} placeholder="—" />
        </Field>
      </div>
      <p className="text-[13px] text-muted">
        Burç: {zodiac(month, Math.min(day, maxDay)).symbol} {zodiac(month, Math.min(day, maxDay)).name}
      </p>
      <Field label="Not">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hediye fikri, hatırlatma…" />
      </Field>
    </Modal>
  );
}
