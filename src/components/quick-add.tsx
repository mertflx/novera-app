"use client";

import { ChevronDown } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTable } from "@/lib/data";
import type { CaptureRequest } from "@/lib/capture/types";
import { sortProjects } from "@/lib/projects";
import { CaptureBar } from "./capture-bar";
import { cx, Field, Input, Select, Textarea } from "./ui";

type Override = NonNullable<CaptureRequest["override"]>;

/**
 * Her sayfadan açılan hızlı ekleme sayfası. Telefonda görünür alanın altına (klavyenin üstüne) yapışır;
 * varsayılan görünüm tek satırdır, elle seçim gerekirse "Detaylar" açılır. Masaüstünde ortalanmış kart.
 */
export function QuickAdd({ onClose, defaultProject }: { onClose: () => void; defaultProject: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const projects = useTable("projects");
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("");
  // "auto": sunucu belirlesin · "": Gelen Kutusu · id: proje
  const [projectId, setProjectId] = useState(defaultProject && defaultProject !== "none" ? defaultProject : "auto");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [priority, setPriority] = useState("");
  const [description, setDescription] = useState("");

  // Yalnızca kullanıcının gerçekten seçtikleri gönderilir
  const override: Override = {
    ...(type && { type: type as Override["type"] }),
    ...(projectId !== "auto" && { project_id: projectId || null }),
    ...(date && { date }),
    ...(time && { time }),
    ...(priority && { priority: Number(priority) as Override["priority"] }),
    ...(description.trim() && { description: description.trim() }),
  };
  const projectName = projects.rows.find((p) => p.id === projectId)?.name;

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    d.showModal();
    // Aynı dokunuşun içinde odaklan: iOS klavyeyi ancak böyle hemen açar
    inputRef.current?.focus({ preventScroll: true });
    return () => d.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label="Hızlı ekle"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="absolute inset-x-0 top-[var(--vv-page-top,0px)] bottom-auto m-0 h-[var(--vv-height,100dvh)] max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-text backdrop:bg-black/60"
    >
      <div
        className="flex h-full flex-col justify-end pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] sm:items-center sm:justify-start sm:px-6 sm:pt-[10vh]"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div className="sheet-in safe-bottom-sheet flex max-h-full w-full flex-col rounded-t-[28px] border border-b-0 border-line bg-surface pt-1 shadow-pop [--sheet-padding:0.75rem] sm:max-h-[80vh] sm:max-w-lg sm:rounded-3xl sm:border-b sm:pt-4 sm:pb-3">
          <button type="button" onClick={onClose} aria-label="Kapat" className="mx-auto flex h-11 w-16 shrink-0 items-center justify-center sm:hidden">
            <span className="h-1 w-10 rounded-full bg-line-strong" />
          </button>

          <CaptureBar inputRef={inputRef} override={override} onSubmitted={onClose} className="shrink-0 px-4" />

          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex min-h-11 max-w-full shrink-0 items-center gap-1 self-start px-5 text-[13px] text-muted hover:text-text"
          >
            <span className="truncate">{projectName ? `Detaylar · ${projectName}` : "Detaylar"}</span>
            <ChevronDown className={cx("size-4 shrink-0 transition-transform", open && "rotate-180")} />
          </button>

          {/* Yer daralırsa (klavye açıkken) yalnızca bu bölüm kayar */}
          {open && (
            <div className="grid min-h-0 grid-cols-2 gap-3 overflow-y-auto overscroll-contain px-5 pt-1 pb-2">
              <Field label="Tür">
                <Select className="h-11" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="">Otomatik</option>
                  <option value="task">Görev</option>
                  <option value="event">Etkinlik</option>
                  <option value="note">Not</option>
                </Select>
              </Field>
              <Field label="Proje">
                <Select className="h-11" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="auto">Otomatik</option>
                  <option value="">Gelen Kutusu</option>
                  {sortProjects(projects.rows).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tarih">
                <Input className="h-11 min-w-0" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Saat">
                <Input className="h-11 min-w-0" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </Field>
              <Field label="Öncelik">
                <Select className="h-11" value={priority} onChange={(e) => setPriority(e.target.value)}>
                  <option value="">Otomatik</option>
                  <option value="0">Normal</option>
                  <option value="1">Önemli</option>
                  <option value="2">Acil</option>
                </Select>
              </Field>
              <div className="col-span-2">
                <Field label="Açıklama">
                  <Textarea rows={2} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
                </Field>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
