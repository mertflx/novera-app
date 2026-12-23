"use client";

import { ChevronLeft, ChevronRight, ImagePlus, Pipette, Trash2 } from "lucide-react";
import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { deleteRow, insertRow, updateRow, useTable } from "@/lib/data";
import { fileToLogo, isHexColor, sortProjects } from "@/lib/projects";
import { toast } from "@/lib/toast";
import { PROJECT_COLORS, type Project } from "@/lib/types";
import { Button, cx, Field, IconButton, Input, Modal, ProjectIcon } from "./ui";

/** Veritabanı kısıtlarıyla aynı: yalnızca png/webp/jpeg data URL, en fazla 80 000 karakter. */
const LOGO_RE = /^data:image\/(png|webp|jpeg);base64,/;
const LOGO_MAX = 80_000;
const RAINBOW = "conic-gradient(from 0deg, #F87171, #FBBF24, #34D399, #22D3EE, #60A5FA, #A78BFA, #F472B6, #F87171)";

/** "a78bfa" / "#a78bfa" → "#A78BFA" (geçerliliği isHexColor ile ayrıca denetlenir). */
const normHex = (v: string) => {
  const t = v.trim();
  return (t.startsWith("#") ? t : `#${t}`).toUpperCase();
};

/** Virgülle ayrılmış metin → anahtar kelimeler: kırpılır, Türkçe büyük/küçük harfe duyarsız tekilleştirilir. */
function parseKeywords(text: string): string[] {
  const seen = new Map<string, string>();
  for (const part of text.split(/[,\n]/)) {
    const word = part.trim().slice(0, 40).trim();
    const key = word.toLocaleLowerCase("tr");
    if (word && !seen.has(key)) seen.set(key, word);
  }
  return [...seen.values()].slice(0, 60);
}

/**
 * Verilen id sırasını kalıcı yapar: her projeye sort_order = sıra + 1 yazar, yalnızca değişenleri günceller.
 * Listede olmayan (ör. sürükleme sırasında başka cihazdan eklenen) projeler mevcut sıralarıyla sona eklenir.
 */
export function saveProjectOrder(ids: string[], rows: Project[]) {
  const byId = new Map(rows.map((p) => [p.id, p]));
  const order = ids.filter((id) => byId.has(id));
  for (const p of sortProjects(rows)) if (!order.includes(p.id)) order.push(p.id);
  order.forEach((id, i) => {
    if (byId.get(id)?.sort_order !== i + 1) void updateRow("projects", id, { sort_order: i + 1 });
  });
}

function Section({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <span className="mb-1.5 block text-[13px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-faint">{hint}</span>}
    </div>
  );
}

export function ProjectModal({ project, onClose, onDeleted }: { project: Project | null; onClose: () => void; onDeleted: () => void }) {
  const projects = useTable("projects");
  const sorted = sortProjects(projects.rows);
  const initialColor = (project?.color ?? PROJECT_COLORS[0]).toUpperCase();
  const [name, setName] = useState(project?.name ?? "");
  const [color, setColor] = useState(initialColor); // son geçerli renk
  const [hex, setHex] = useState(initialColor); // metin kutusundaki ham değer
  const [logo, setLogo] = useState<string | null>(project?.logo ?? null);
  const [keywords, setKeywords] = useState((project?.keywords ?? []).join(", "));
  const [reading, setReading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const hexValid = isHexColor(normHex(hex));
  const isPreset = PROJECT_COLORS.includes(color);
  const canSave = !!name.trim() && hexValid && !reading;
  const index = project ? sorted.findIndex((p) => p.id === project.id) : -1;

  const pick = (c: string) => {
    const up = c.toUpperCase();
    setColor(up);
    setHex(up);
  };
  const onHex = (v: string) => {
    setHex(v);
    const n = normHex(v);
    if (isHexColor(n)) setColor(n);
  };

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // aynı dosya yeniden seçilebilsin
    if (!file) return;
    setReading(true);
    try {
      if (file.type && !file.type.startsWith("image/")) throw new Error("görsel değil");
      const url = await fileToLogo(file);
      if (!LOGO_RE.test(url) || url.length > LOGO_MAX) throw new Error("logo çok büyük");
      setLogo(url);
    } catch {
      toast("Görsel okunamadı.", "error");
    } finally {
      setReading(false);
    }
  }

  /** Sürüklemeye alternatif: komşusuyla yer değiştir (anında kaydedilir). */
  function move(delta: -1 | 1) {
    if (!project) return;
    const ids = sorted.map((p) => p.id);
    const i = ids.indexOf(project.id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    saveProjectOrder(ids, sorted);
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed || !hexValid || reading) return;
    const values = { name: trimmed, color, logo, keywords: parseKeywords(keywords) };
    if (project) await updateRow("projects", project.id, values);
    else await insertRow("projects", { ...values, sort_order: sorted.reduce((m, p) => Math.max(m, p.sort_order), 0) + 1 });
    onClose();
  }

  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={project ? "Projeyi düzenle" : "Yeni proje"}
      footer={
        <>
          {project &&
            (confirming ? (
              <Button
                variant="danger"
                className="mr-auto"
                onClick={async () => {
                  await deleteRow("projects", project.id);
                  onDeleted();
                  onClose();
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
          <Button variant="primary" onClick={save} disabled={!canSave}>
            Kaydet
          </Button>
        </>
      }
    >
      {/* Canlı önizleme: çipin filtre satırındaki görünümü */}
      <div className="flex min-h-16 items-center justify-center rounded-2xl border border-line bg-surface-2 px-4 py-3">
        <span className="flex h-9 max-w-full items-center gap-2 rounded-[10px] border border-accent-text bg-accent-soft px-3 text-[13px] font-medium text-text">
          <ProjectIcon project={{ name, color, logo }} className="size-[18px]" />
          <span className="truncate">{name.trim() || "Proje adı"}</span>
        </span>
      </div>

      <Field label="Proje adı">
        <Input autoFocus={!project} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} placeholder="örn. Yan Proje" enterKeyHint="done" />
      </Field>

      <Field label="Anahtar kelimeler" hint="Bu kelimeler geçen kayıtlar otomatik bu projeye gider.">
        <Input className="h-11" value={keywords} onChange={(e) => setKeywords(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} placeholder="örn. komite, afiş, sponsor" autoCapitalize="none" enterKeyHint="done" />
      </Field>

      <Section label="Renk" hint={hexValid ? undefined : <span className="text-danger">Geçerli bir renk kodu gir, örn. #A78BFA</span>}>
        <div className="flex flex-wrap gap-2.5">
          {PROJECT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Renk ${c}`}
              aria-pressed={color === c}
              onClick={() => pick(c)}
              className={cx("size-9 rounded-full transition-transform", color === c && "scale-110 ring-2 ring-text ring-offset-2 ring-offset-surface")}
              style={{ background: c }}
            />
          ))}
          {/* Özel renk: görünmez yerel renk seçici, gökkuşağı yuvarlağın üstünü kaplar (iOS'ta display:none ile açılmaz) */}
          <span
            className={cx("relative size-9 shrink-0 rounded-full transition-transform", !isPreset && "scale-110 ring-2 ring-text ring-offset-2 ring-offset-surface")}
            style={{ background: isPreset ? RAINBOW : color }}
            title="Özel renk"
          >
            <Pipette className="pointer-events-none absolute inset-0 m-auto size-4 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]" />
            <input
              type="color"
              aria-label="Özel renk seç"
              value={color.toLowerCase()}
              onChange={(e) => pick(e.target.value)}
              className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full border-0 opacity-0"
            />
          </span>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <span className="size-6 shrink-0 rounded-md border border-line" style={{ background: color }} />
          <Input
            aria-label="Renk kodu (HEX)"
            aria-invalid={!hexValid}
            value={hex}
            onChange={(e) => onHex(e.target.value)}
            maxLength={7}
            spellCheck={false}
            autoCapitalize="characters"
            autoCorrect="off"
            placeholder="#A78BFA"
            className={cx("h-9 w-32 font-mono text-sm uppercase", !hexValid && "border-danger focus:border-danger")}
          />
        </div>
      </Section>

      <Section label="Logo" hint="İsteğe bağlı. Görsel kare kırpılıp küçültülür.">
        <div className="flex items-center gap-3">
          <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface-2 text-faint">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- küçük data URL; optimizasyona gerek yok
              <img src={logo} alt="Proje logosu" className="size-full object-cover" />
            ) : (
              <ImagePlus className="size-5" />
            )}
          </span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={reading} onClick={() => fileRef.current?.click()}>
              {reading ? "Okunuyor…" : logo ? "Değiştir" : "Logo yükle"}
            </Button>
            {logo && (
              <Button size="sm" variant="ghost" onClick={() => setLogo(null)}>
                Kaldır
              </Button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
        </div>
      </Section>

      {project && index >= 0 && sorted.length > 1 && (
        <Section label="Sıra" hint="Çipi basılı tutup sürükleyerek de taşıyabilirsin.">
          <div className="flex items-center gap-2">
            <IconButton label="Sola taşı" className="border border-line bg-surface-2" disabled={index === 0} onClick={() => move(-1)}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <span className="tabular min-w-12 text-center text-[13px] text-muted">
              {index + 1} / {sorted.length}
            </span>
            <IconButton label="Sağa taşı" className="border border-line bg-surface-2" disabled={index === sorted.length - 1} onClick={() => move(1)}>
              <ChevronRight className="size-4" />
            </IconButton>
          </div>
        </Section>
      )}

      {confirming && <p className="text-[13px] text-muted">Proje silinir; içindeki görev ve notlar silinmez, “Projesiz” olur.</p>}
    </Modal>
  );
}
