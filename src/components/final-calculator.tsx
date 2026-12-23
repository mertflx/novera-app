"use client";

import { Calculator, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteRow, insertRow, updateRow, updateSettings, useSettings, useTable } from "@/lib/data";
import { parseScore, requiredFinal } from "@/lib/grades";
import type { GradeCourse } from "@/lib/types";
import { Button, Card, cx, IconButton, Input } from "./ui";

/** Dersler sayfasındaki "Final hesaplayıcı": vizeyi gir, finalde en az kaç alman gerektiğini gör. */
export function FinalCalculator() {
  const { settings } = useSettings();
  const courses = useTable("grade_courses");
  const [name, setName] = useState("");
  const [midterm, setMidterm] = useState("");
  const target = settings?.grade_target ?? 50;
  const finalMin = settings?.grade_final_min ?? 50;
  const draftScore = parseScore(midterm);
  const rows = [...courses.rows].sort((a, b) => a.created_at.localeCompare(b.created_at));

  async function add() {
    if (!name.trim() || draftScore === null) return;
    const values = { name: name.trim(), midterm: draftScore };
    setName("");
    setMidterm("");
    await insertRow("grade_courses", values);
  }

  return (
    <Card className="p-4 md:p-5">
      <header className="mb-1 flex items-center gap-2.5">
        <span className="text-accent-text [&>svg]:size-[18px]">
          <Calculator />
        </span>
        <h2 className="text-base font-semibold">Final hesaplayıcı</h2>
      </header>
      <p className="mb-4 text-[13px] text-muted">
        Ham not = vize × %40 + final × %60. Vizeni gir, finalde en az kaç alman gerektiğini gör.
      </p>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <SettingNumber
          key={`t-${target}`}
          label="Hedef ham not"
          hint="Geçmek için hedeflediğin ortalama"
          value={target}
          min={1}
          disabled={!settings}
          onSave={(v) => updateSettings({ grade_target: v })}
        />
        <SettingNumber
          key={`m-${finalMin}`}
          label="Final barajı"
          hint="Finalden en az bu kadar alınmalı"
          value={finalMin}
          min={0}
          disabled={!settings}
          onSave={(v) => updateSettings({ grade_final_min: v })}
        />
      </div>

      {rows.length > 0 && (
        <ul className="mb-3 space-y-2">
          {rows.map((c) => (
            <CourseRow key={c.id} course={c} target={target} finalMin={finalMin} />
          ))}
        </ul>
      )}

      <form
        className="rounded-xl border border-dashed border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ders adı" aria-label="Ders adı" className="min-w-0 flex-1" maxLength={120} />
          <Input value={midterm} onChange={(e) => setMidterm(e.target.value)} placeholder="Vize" aria-label="Vize notu" inputMode="decimal" className="w-20 text-center" />
          <Button type="submit" variant="primary" disabled={!name.trim() || draftScore === null} aria-label="Dersi ekle">
            <Plus className="size-4" />
          </Button>
        </div>
        {draftScore !== null && <Result className="mt-2.5" midterm={draftScore} target={target} finalMin={finalMin} />}
        {midterm.trim() && draftScore === null && <p className="mt-2 text-[13px] text-danger">Vize 0 ile 100 arasında olmalı.</p>}
      </form>

      <p className="mt-3 text-[12px] leading-relaxed text-faint">
        Burada yalnızca ham not hesaplanır; harf notu üniversitenin kurallarına bağlıdır. Final barajı okuldan okula değişir, dersinin değerini buradan değiştirebilirsin. Vize dışında ödev/proje varsa yarıyıl içi ortalamanı vize olarak gir.
      </p>
    </Card>
  );
}

function SettingNumber({ label, hint, value, min, disabled, onSave }: { label: string; hint: string; value: number; min: number; disabled?: boolean; onSave: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const n = Math.round(Number(text.replace(",", ".")));
    if (Number.isFinite(n) && n >= min && n <= 100) {
      if (n !== value) onSave(n);
    } else setText(String(value));
  };
  return (
    <label className="block min-w-0">
      <span className="block text-[13px] font-medium">{label}</span>
      <span className="mb-1.5 block truncate text-[12px] text-faint">{hint}</span>
      <Input value={text} disabled={disabled} inputMode="numeric" onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} className="h-10" />
    </label>
  );
}

function CourseRow({ course, target, finalMin }: { course: GradeCourse; target: number; finalMin: number }) {
  const [text, setText] = useState(course.midterm == null ? "" : String(course.midterm).replace(".", ","));
  const score = parseScore(text);
  const saved = course.midterm == null ? null : Number(course.midterm);

  return (
    <li className="rounded-xl border border-line bg-surface-2/60 p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{course.name}</span>
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => score !== null && score !== saved && void updateRow("grade_courses", course.id, { midterm: score })}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          inputMode="decimal"
          aria-label={`${course.name} vize notu`}
          placeholder="Vize"
          className="h-9 w-[72px] text-center"
        />
        <IconButton label={`${course.name} dersini sil`} onClick={() => void deleteRow("grade_courses", course.id)}>
          <Trash2 className="size-4" />
        </IconButton>
      </div>
      {score !== null ? <Result className="mt-2" midterm={score} target={target} finalMin={finalMin} /> : <p className="mt-2 text-[13px] text-faint">Vize notunu gir.</p>}
    </li>
  );
}

function Result({ midterm, target, finalMin, className }: { midterm: number; target: number; finalMin: number; className?: string }) {
  const need = requiredFinal(midterm, target, finalMin);
  if (need.kind === "impossible")
    return (
      <p className={cx("text-[13px] text-danger", className)}>
        Bu vizeyle {target} ham nota ulaşılamıyor; finalden 100 alsan bile ortalaman {need.best.toLocaleString("tr-TR")} olur. Bütünleme ve bağıl değerlendirme yine de şans verebilir.
      </p>
    );
  const tone = need.final >= 85 ? "text-danger" : need.final >= 65 ? "text-warn" : "text-success";
  return (
    <div className={cx("flex items-baseline justify-between gap-3", className)}>
      <p className="text-[13px] text-muted">
        Finalde en az
        {need.byLimit && <span className="text-faint"> (baraj nedeniyle)</span>}
      </p>
      <p className={cx("tabular text-2xl leading-none font-semibold", tone)}>{need.final}</p>
    </div>
  );
}
