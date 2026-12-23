"use client";

import { Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { CaptureBar } from "@/components/capture-bar";
import { NotesView } from "@/components/notes-view";
import { ProjectFilter } from "@/components/project-filter";
import { matchesProject, TasksView } from "@/components/tasks-view";
import { Button, cx, PageHeader, Segmented } from "@/components/ui";
import { insertRow, useTable } from "@/lib/data";
import type { Task } from "@/lib/types";

type Tab = "gorevler" | "notlar";

export default function TasksNotesPage() {
  return (
    <Suspense>
      <TasksNotes />
    </Suspense>
  );
}

/** Görevler ve notlar tek panelde. URL: ?sekme=notlar (varsayılan görevler) & ?proje=<id|none> · derin bağlantı: ?gorev=<id>, ?not=<id>. */
function TasksNotes() {
  const router = useRouter();
  const params = useSearchParams();
  const tab: Tab = params.get("sekme") === "notlar" ? "notlar" : "gorevler";
  const project = params.get("proje") ?? "";
  const tasks = useTable("tasks");
  const notes = useTable("notes");
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  // Derin bağlantı: görev yüklenince penceresi açılır; kapatınca parametre adresten silinir
  const taskParam = params.get("gorev");
  const noteParam = params.get("not");
  const editing = (taskParam && tasks.rows.find((t) => t.id === taskParam)) || editingTask;
  const noteId = noteParam ?? selectedNoteId;

  function editTask(t: Task | null) {
    setEditingTask(t);
    if (taskParam) go({});
  }

  function selectNote(id: string | null) {
    setSelectedNoteId(id);
    if (noteParam) go({});
  }

  // go() adresi baştan kurar; gorev/not parametreleri böylece düşer
  function go(next: { tab?: Tab; project?: string }) {
    const qs = new URLSearchParams();
    if ((next.tab ?? tab) === "notlar") qs.set("sekme", "notlar");
    const p = next.project ?? project;
    if (p) qs.set("proje", p);
    const s = qs.toString();
    router.replace(s ? `/gorevler?${s}` : "/gorevler", { scroll: false });
  }

  // Proje çiplerindeki sayılar: görevlerde açık görev, notlarda not sayısı
  const counts: Record<string, number> = { "": 0, none: 0 };
  const counted = tab === "gorevler" ? tasks.rows.filter((t) => t.status !== "done") : notes.rows;
  for (const r of counted) {
    counts[""]++;
    const k = r.project_id ?? "none";
    counts[k] = (counts[k] ?? 0) + 1;
  }
  const openTasks = tasks.rows.filter((t) => t.status !== "done" && matchesProject(t.project_id, project)).length;
  const noteCount = notes.rows.filter((n) => matchesProject(n.project_id, project)).length;
  // Telefonda açık bir not varken başlık ve filtreler gizlenir, düzenleyici tüm alanı kullanır
  const noteOpen = tab === "notlar" && notes.rows.some((n) => n.id === noteId);

  async function createNote() {
    const note = await insertRow("notes", { title: "", content: "", pinned: false, project_id: project && project !== "none" ? project : null });
    if (note) selectNote(note.id);
  }

  return (
    <>
      <div className={cx(noteOpen && "hidden md:block")}>
        <PageHeader
          title="Görevler & Notlar"
          action={
            tab === "notlar" && (
              <Button variant="primary" onClick={createNote}>
                <Plus className="size-4" />
                Yeni not
              </Button>
            )
          }
        />
        <div className="mb-4 space-y-3">
          <Segmented
            value={tab}
            onChange={(t) => go({ tab: t })}
            options={[
              { value: "gorevler", label: "Görevler", count: tasks.loaded ? openTasks : undefined },
              { value: "notlar", label: "Notlar", count: notes.loaded ? noteCount : undefined },
            ]}
          />
          <ProjectFilter value={project} onChange={(p) => go({ project: p })} counts={counts} />
        </div>
      </div>

      {tab === "gorevler" ? (
        <>
          <CaptureBar className="mb-5" override={project && project !== "none" ? { project_id: project } : undefined} />
          <TasksView project={project} editing={editing} onEdit={editTask} />
        </>
      ) : (
        <NotesView project={project} selectedId={noteId} onSelect={selectNote} />
      )}
    </>
  );
}
