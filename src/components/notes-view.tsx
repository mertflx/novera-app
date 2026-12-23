"use client";

import { ArrowLeft, FileText, Pin, PinOff, Search, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CopyButton } from "./description-editor";
import { matchesProject } from "./tasks-view";
import { Button, cx, EmptyState, IconButton, Input, ProjectIcon, Select, SwipeRow, useNow } from "./ui";
import { deleteRow, updateRow, useTable } from "@/lib/data";
import { timeAgo } from "@/lib/dates";
import { sortProjects } from "@/lib/projects";
import { toast } from "@/lib/toast";
import type { Note, Project } from "@/lib/types";

/** Not listesi + düzenleyici. Seçili not üst bileşende tutulur (telefonda başlığı gizlemek için). */
export function NotesView({ project, selectedId, onSelect }: { project: string; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const notes = useTable("notes");
  const projects = useTable("projects");
  const now = useNow();
  const [query, setQuery] = useState("");

  const q = query.trim().toLocaleLowerCase("tr");
  const visible = notes.rows
    .filter((n) => matchesProject(n.project_id, project))
    .filter((n) => !q || n.title.toLocaleLowerCase("tr").includes(q) || n.content.toLocaleLowerCase("tr").includes(q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));
  const selected = notes.rows.find((n) => n.id === selectedId) ?? null;

  function remove(n: Note) {
    if (n.id === selectedId) onSelect(null);
    void deleteRow("notes", n.id).then((ok) => ok && toast("Not silindi"));
  }

  return (
    <div className="grid gap-4 md:grid-cols-[320px_1fr] md:gap-5">
      <div className={cx("min-w-0", selected && "hidden md:block")}>
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Notlarda ara…" aria-label="Notlarda ara" className="pl-9" />
        </div>
        {!notes.loaded ? (
          <div className="space-y-2">
            <div className="skeleton h-20" />
            <div className="skeleton h-20" />
          </div>
        ) : visible.length === 0 ? (
          <EmptyState icon={<FileText />} title={q ? "Eşleşen not yok" : "Henüz not yok"} hint={q ? undefined : "“Yeni not” ile ilk notunu oluştur."} />
        ) : (
          <ul className="space-y-2 md:max-h-[calc(var(--app-h,100dvh)-320px)] md:overflow-y-auto md:pr-1">
            {visible.map((n) => {
              const p = projects.rows.find((x) => x.id === n.project_id);
              return (
                <li key={n.id}>
                  <SwipeRow
                    actions={[
                      { label: n.pinned ? "Kaldır" : "Sabitle", icon: n.pinned ? <PinOff /> : <Pin />, tone: "accent", onClick: () => void updateRow("notes", n.id, { pinned: !n.pinned }) },
                      { label: "Sil", icon: <Trash2 />, tone: "danger", onClick: () => remove(n) },
                    ]}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(n.id)}
                      className={cx(
                        // Arka plan opak olmalı (kaydırma düğmeleri altta kalır); seçili rengi yarı saydam olduğu için üstüne katmanlanır
                        "w-full rounded-xl border bg-surface p-3.5 text-left transition-colors",
                        n.id === selectedId ? "border-accent-text bg-linear-to-r from-accent-soft to-accent-soft" : "border-line hover:border-line-strong",
                      )}
                    >
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        {n.pinned && <Pin className="size-3.5 shrink-0 text-accent-text" />}
                        <span className="truncate">{n.title || "Başlıksız not"}</span>
                      </p>
                      {n.content && <p className="mt-1 line-clamp-2 text-[13px] break-words text-muted">{n.content}</p>}
                      <p className="mt-2 flex min-w-0 items-center gap-2 text-xs text-faint">
                        {p && (
                          <span className="flex min-w-0 items-center gap-1.5">
                            <ProjectIcon project={p} className="size-3.5" />
                            <span className="truncate">{p.name}</span>
                          </span>
                        )}
                        {now && <span className="shrink-0">{timeAgo(n.updated_at, now)}</span>}
                      </p>
                    </button>
                  </SwipeRow>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className={cx("min-w-0", !selected && "hidden md:block")}>
        {selected ? (
          <Editor key={selected.id} note={selected} projects={sortProjects(projects.rows)} onBack={() => onSelect(null)} />
        ) : (
          <div className="flex h-full min-h-[320px] items-center justify-center rounded-2xl border border-dashed border-line">
            <EmptyState icon={<FileText />} title="Bir not seç" hint="Soldan bir not seç ya da yenisini oluştur." />
          </div>
        )}
      </div>
    </div>
  );
}

/** Yazarken otomatik kaydeder (600 ms duraklamada ve çıkarken). */
function Editor({ note, projects, onBack }: { note: Note; projects: Project[]; onBack: () => void }) {
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [saved, setSaved] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const pending = useRef<{ title: string; content: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    void updateRow("notes", note.id, { ...p, updated_at: new Date().toISOString() }).then((ok) => ok && !pending.current && setSaved(true));
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });

  function change(next: { title: string; content: string }) {
    setTitle(next.title);
    setContent(next.content);
    setSaved(false);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), 600);
  }

  // Not değişirken, sekme gizlenirken veya sayfa kapanırken bekleyen değişikliği yaz
  useEffect(() => {
    const onHide = () => flushRef.current();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      flushRef.current();
    };
  }, []);

  const copyText = [title.trim(), content.trim()].filter(Boolean).join("\n\n");

  return (
    <div className="flex min-h-[calc(var(--app-h,100dvh)-190px)] flex-col rounded-2xl border border-line bg-surface md:min-h-[calc(var(--app-h,100dvh)-150px)]">
      <div className="flex items-center gap-1 border-b border-line px-2 py-2">
        <IconButton label="Notlara dön" onClick={onBack} className="md:hidden">
          <ArrowLeft className="size-5" />
        </IconButton>
        <Select
          value={note.project_id ?? ""}
          onChange={(e) => updateRow("notes", note.id, { project_id: e.target.value || null })}
          aria-label="Proje"
          className="h-9 w-auto max-w-[120px] min-w-0 sm:max-w-[160px] border-transparent bg-transparent text-[13px]"
        >
          <option value="">Projesiz</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <span className="ml-auto flex min-w-0 items-center px-1 text-xs text-faint" aria-live="polite">
          {/* Dar ekranda yalnızca durum noktası */}
          <span aria-hidden className={cx("size-1.5 shrink-0 rounded-full sm:hidden", saved ? "bg-success" : "bg-warn")} />
          <span className="truncate max-sm:sr-only">{saved ? "Kaydedildi" : "Kaydediliyor…"}</span>
        </span>
        {!confirming && <CopyButton text={copyText} label="Notu kopyala" />}
        <IconButton label={note.pinned ? "Sabitlemeyi kaldır" : "Sabitle"} onClick={() => updateRow("notes", note.id, { pinned: !note.pinned })} className={note.pinned ? "text-accent-text" : ""}>
          <Pin className="size-4.5" />
        </IconButton>
        {confirming ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              pending.current = null;
              onBack();
              void deleteRow("notes", note.id);
            }}
          >
            Eminim, sil
          </Button>
        ) : (
          <IconButton label="Notu sil" onClick={() => setConfirming(true)}>
            <Trash2 className="size-4.5" />
          </IconButton>
        )}
      </div>
      <input
        value={title}
        onChange={(e) => change({ title: e.target.value, content })}
        placeholder="Başlık"
        aria-label="Not başlığı"
        className="w-full bg-transparent px-5 pt-5 pb-2 text-2xl font-semibold tracking-tight placeholder:text-faint focus:outline-none"
      />
      <textarea
        value={content}
        onChange={(e) => change({ title, content: e.target.value })}
        placeholder="Yazmaya başla…"
        aria-label="Not içeriği"
        autoFocus={!note.title && !note.content}
        className="w-full flex-1 resize-none bg-transparent px-5 pt-1 pb-6 text-[16px] leading-relaxed placeholder:text-faint focus:outline-none"
      />
    </div>
  );
}
