"use client";

import { Check, CheckSquare, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { DescriptionEditor, DESCRIPTION_MAX } from "./description-editor";
import { Button, CheckCircle, cx, EmptyState, Field, Input, leaveDelay, Modal, ProjectIcon, Select, SwipeRow, useNow, type SwipeAction } from "./ui";
import { discard, retry, useOutbox } from "@/lib/capture/outbox";
import { toWall, whenLabel } from "@/lib/capture/time";
import { deleteRow, refreshTable, updateRow, useSettings, useTable } from "@/lib/data";
import { fromLocalInput, toLocalInput } from "@/lib/dates";
import { sortProjects } from "@/lib/projects";
import { toast } from "@/lib/toast";
import { STATUS_LABEL, type Priority, type Project, type Task, type TaskStatus } from "@/lib/types";

/** Düzenlenen görev ya da yeni görev taslağı. */

const STATUSES: TaskStatus[] = ["todo", "doing", "waiting", "done"];

const RECURRENCES = [
  { value: "", label: "Yok" },
  { value: "FREQ=DAILY", label: "Her gün" },
  { value: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", label: "Hafta içi" },
  { value: "FREQ=WEEKLY", label: "Her hafta" },
  { value: "FREQ=MONTHLY", label: "Her ay" },
  { value: "FREQ=YEARLY", label: "Her yıl" },
];

function sortOpen(a: Task, b: Task) {
  if (a.due_at && b.due_at) return Date.parse(a.due_at) - Date.parse(b.due_at);
  return b.priority - a.priority || b.created_at.localeCompare(a.created_at);
}

async function moveTo(task: Task, status: TaskStatus) {
  const ok = await updateRow("tasks", task.id, { status, completed_at: status === "done" ? new Date().toISOString() : null });
  // Tekrarlayan görevde sonraki kaydı veritabanı oluşturur ya da siler
  if (ok && task.recurrence) refreshTable("tasks");
  return ok;
}

async function complete(task: Task) {
  const ok = await moveTo(task, "done");
  if (ok) toast("Tamamlandı", "success", { actions: [{ label: "Geri Al", onClick: () => void moveTo(task, task.status) }] });
  return ok;
}

const removeTask = (task: Task) => void deleteRow("tasks", task.id).then((ok) => ok && toast("Görev silindi"));

export const matchesProject = (projectId: string | null, filter: string) =>
  filter === "" ? true : filter === "none" ? !projectId : projectId === filter;

/** Sade görev listesi: açık görevler zamana göre gruplanır, tamamlananlar altta kapalı durur. */
export function TasksView({ project, editing, onEdit }: { project: string; editing: Task | null; onEdit: (t: Task | null) => void }) {
  const tasks = useTable("tasks");
  const projects = useTable("projects");
  const { settings } = useSettings();
  const outbox = useOutbox().filter((e) => e.state === "failed" || e.held);
  const now = useNow();
  const [showDone, setShowDone] = useState(false);
  const tz = settings?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

  const visible = tasks.rows.filter((t) => matchesProject(t.project_id, project));
  const done = visible.filter((t) => t.status === "done").sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
  const open = visible.filter((t) => t.status !== "done").sort(sortOpen);

  const groups: { title: string; rows: Task[] }[] = [];
  if (now) {
    const today = toWall(now, tz).date;
    const overdue = (t: Task) => Boolean(t.due_at) && Date.parse(t.due_at!) < now.getTime();
    const isToday = (t: Task) => Boolean(t.due_at) && toWall(t.due_at!, tz).date === today;
    groups.push(
      { title: "Gecikenler", rows: open.filter(overdue) },
      { title: "Bugün", rows: open.filter((t) => !overdue(t) && isToday(t)) },
      { title: "Yaklaşan", rows: open.filter((t) => t.due_at && !overdue(t) && !isToday(t)) },
      { title: "Tarihsiz", rows: open.filter((t) => !t.due_at) },
    );
  }

  const row = (t: Task) => (
    <TaskRow
      key={t.id}
      task={t}
      project={project ? undefined : projects.rows.find((p) => p.id === t.project_id)}
      now={now!}
      tz={tz}
      onOpen={() => onEdit(t)}
    />
  );

  return (
    <>
      {outbox.length > 0 && (
        <ul aria-label="Gönderilmeyi bekleyenler" className="mb-4">
          {outbox.map((e) => (
            <li key={e.key} className="flex items-center gap-2 border-b border-line py-1 pl-3">
              <div className="min-w-0 flex-1 py-1">
                <p className="truncate text-[15px] text-muted">{e.text}</p>
                <p className={cx("text-xs", e.state === "failed" ? "text-danger" : "text-faint")}>{e.state === "failed" ? e.error : "Bekliyor"}</p>
              </div>
              {e.state === "failed" && (
                <>
                  <button type="button" onClick={() => retry(e.key)} className="min-h-11 shrink-0 px-2 text-[13px] font-semibold text-accent-text">
                    Yeniden dene
                  </button>
                  <button type="button" onClick={() => discard(e.key)} className="min-h-11 shrink-0 px-2 text-[13px] text-muted">
                    Sil
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {!tasks.loaded || !now ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-12" />
          ))}
        </div>
      ) : (
        <div className="stagger space-y-5">
          {groups
            .filter((g) => g.rows.length > 0)
            .map((g) => (
              <section key={g.title}>
                <h2 className={cx("px-1 pb-1 text-[13px] font-semibold", g.title === "Gecikenler" ? "text-danger" : "text-muted")}>{g.title}</h2>
                <ul>{g.rows.map(row)}</ul>
              </section>
            ))}

          {visible.length === 0 && <EmptyState icon={<CheckSquare />} title="Henüz görev yok" hint="Yukarıya ne yapman gerektiğini yazman yeterli." />}

          {done.length > 0 && (
            <section>
              <button
                type="button"
                aria-expanded={showDone}
                onClick={() => setShowDone((v) => !v)}
                className="flex min-h-11 items-center gap-1.5 px-1 text-[13px] font-semibold text-muted hover:text-text"
              >
                <ChevronRight className={cx("size-4 transition-transform", showDone && "rotate-90")} />
                Tamamlananlar · {done.length}
              </button>
              {showDone && <ul>{done.slice(0, 50).map(row)}</ul>}
            </section>
          )}
        </div>
      )}

      {editing && (
        <TaskModal
          key={editing.id}
          task={editing}
          projects={sortProjects(projects.rows)}
          onClose={() => onEdit(null)}
        />
      )}
    </>
  );
}

function TaskRow({ task, project, now, tz, onOpen }: { task: Task; project?: Project; now: Date; tz: string; onOpen: () => void }) {
  const done = task.status === "done";
  // Önce tik çizilip satır kapanır, kayıt ardından taşınır. Sayfadan çıkılsa da kayıt yapılır.
  const [leaving, setLeaving] = useState(false);
  function finish() {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => void complete(task).then(() => setLeaving(false)), leaveDelay());
  }
  const due = done ? "" : whenLabel(task.due_at, now, tz);
  const overdue = Boolean(due) && Date.parse(task.due_at!) < now.getTime();
  const actions: SwipeAction[] = [
    ...(done ? [] : [{ label: "Bitti", icon: <Check />, tone: "accent" as const, onClick: finish }]),
    { label: "Düzenle", icon: <Pencil />, tone: "muted", onClick: onOpen },
    { label: "Sil", icon: <Trash2 />, tone: "danger", onClick: () => removeTask(task) },
  ];
  return (
    <li className="collapsible border-b border-line last:border-b-0" data-leaving={leaving || undefined}>
      <SwipeRow actions={actions} onSwipeRight={done ? undefined : finish}>
        {/* Zemin opak olmalı: kaydırma düğmeleri altta durur */}
        <div className="flex items-start bg-bg">
          <button
            type="button"
            aria-label={done ? `"${task.title}" görevini geri al` : `"${task.title}" görevini tamamla`}
            onClick={() => (done ? void moveTo(task, "todo") : finish())}
            className="group flex size-11 shrink-0 items-center justify-center"
          >
            <CheckCircle checked={done || leaving} animate={leaving} />
          </button>
          <button type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 items-start gap-2.5 py-2.5 pr-2 pl-1 text-left">
            {project && <ProjectIcon project={project} className="mt-0.5 size-5" />}
            <span className="min-w-0 flex-1">
              <span className={cx("block text-[15px] leading-6 break-words", (done || leaving) && "text-faint line-through")}>{task.title}</span>
              {(due || project) && (
                <span className="tabular flex min-w-0 items-center gap-2 text-xs text-faint">
                  {due && <span className={cx("shrink-0", overdue && "text-danger")}>{due}</span>}
                  {project && (
                    <span className="min-w-0 truncate">{project.name}</span>
                  )}
                </span>
              )}
            </span>
          </button>
        </div>
      </SwipeRow>
    </li>
  );
}

function TaskModal({ task, projects, onClose }: { task: Task; projects: Project[]; onClose: () => void }) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [projectId, setProjectId] = useState(task.project_id ?? "");
  const [priority, setPriority] = useState<Priority>(task.priority);
  const [due, setDue] = useState(toLocalInput(task.due_at));
  const [remind, setRemind] = useState(toLocalInput(task.remind_at));
  const [location, setLocation] = useState(task.location ?? "");
  const [recurrence, setRecurrence] = useState(task.recurrence ?? "");
  // Listede olmayan bir kural (ör. kayıt hattından gelen) kaydederken kaybolmasın
  const custom = task.recurrence && !RECURRENCES.some((r) => r.value === task.recurrence) ? task.recurrence : null;
  // Açıklamaya odaklanma modu: pencere tam ekran olur, diğer alanlar gizlenir (durumları korunur).
  const [focusMode, setFocusMode] = useState(false);

  async function save() {
    const trimmed = title.trim();
    if (!trimmed) return;
    const values = {
      title: trimmed,
      description: description.trim().slice(0, DESCRIPTION_MAX),
      status,
      project_id: projectId || null,
      priority,
      due_at: fromLocalInput(due),
      remind_at: fromLocalInput(remind),
      completed_at: status === "done" ? (task.completed_at ?? new Date().toISOString()) : null,
      location: location.trim().slice(0, 200),
      recurrence: recurrence || null,
    };
    onClose();
    const ok = await updateRow("tasks", task.id, values);
    if (ok && recurrence) refreshTable("tasks");
  }

  return (
    <Modal
      open
      onClose={onClose}
      size={focusMode ? "full" : "md"}
      title="Görevi düzenle"
      footer={
        focusMode ? undefined : (
          <>
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onClose();
                removeTask(task);
              }}
            >
              <Trash2 className="size-4" />
              Sil
            </Button>
            <Button onClick={onClose}>Vazgeç</Button>
            <Button variant="primary" onClick={save} disabled={!title.trim()}>
              Kaydet
            </Button>
          </>
        )
      }
    >
      {/* Ağaç yapısı iki modda da aynı kalır: açıklama alanı aynı DOM öğesi olarak kalır, odak ve imleç kaybolmaz. */}
      <div className={focusMode ? "flex h-full flex-col" : "space-y-4"}>
        <div className={cx(focusMode && "hidden")}>
          <Field label="Başlık">
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} placeholder="Ne yapılacak?" />
          </Field>
        </div>
        <DescriptionEditor value={description} onChange={setDescription} title={title} expanded={focusMode} onExpandedChange={setFocusMode} />
        <div className={cx("grid grid-cols-2 gap-3", focusMode && "hidden")}>
          <Field label="Proje">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Gelen Kutusu</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Durum">
            <Select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Öncelik">
            <Select value={priority} onChange={(e) => setPriority(Number(e.target.value) as Priority)}>
              <option value={0}>Normal</option>
              <option value={1}>Önemli</option>
              <option value={2}>Acil</option>
            </Select>
          </Field>
          <Field label="Bitiş zamanı">
            <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Field label="Hatırlatma">
            <Input type="datetime-local" value={remind} onChange={(e) => setRemind(e.target.value)} aria-describedby="remind-hint" />
          </Field>
          <Field label="Tekrar" hint={recurrence && !due && !remind ? "Tekrar için bitiş zamanı gerekir." : undefined}>
            <Select value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
              {RECURRENCES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
              {custom && <option value={custom}>Özel</option>}
            </Select>
          </Field>
          <div className="col-span-2">
            <Field label="Konum">
              <Input value={location} maxLength={200} onChange={(e) => setLocation(e.target.value)} />
            </Field>
          </div>
        </div>
        <p id="remind-hint" className={cx("text-xs text-faint", focusMode && "hidden")}>
          Hatırlatma seçersen bildirim yalnızca o anda gelir. Boş bırakırsan bitişe 24 saat ve 1 saat kala bildirilir.
        </p>
      </div>
    </Modal>
  );
}
