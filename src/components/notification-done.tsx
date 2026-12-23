"use client";

// iPhone web bildirimlerinde düğme olmadığı için bildirime dokununca (public/sw.js → /?tamam=<etiket>) tek dokunuşluk onay açılır.
import { Check } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { updateRow, useSettings, useTable } from "@/lib/data";
import { whenLabel } from "@/lib/capture/time";
import { isCurrent, parseTarget, type NotificationTarget } from "@/lib/notification-target";
import { toast } from "@/lib/toast";
import { DEFAULT_TZ } from "@/lib/use-agenda";
import { Button, Modal, useNow } from "./ui";

export function NotificationDone() {
  return (
    <Suspense>
      <FromUrl />
    </Suspense>
  );
}

function FromUrl() {
  const target = parseTarget(useSearchParams().get("tamam"));
  return target && <Confirm target={target} />;
}

function Confirm({ target }: { target: NotificationTarget }) {
  const router = useRouter();
  const now = useNow();
  const { settings } = useSettings();
  const tasks = useTable("tasks");
  const events = useTable("events");
  const isTask = target.kind === "task";
  const task = isTask ? tasks.rows.find((t) => t.id === target.id) : undefined;
  const event = isTask ? undefined : events.rows.find((e) => e.id === target.id && isCurrent(target, e.starts_at));
  const record = task ?? event;
  const at = task?.due_at ?? event?.starts_at;
  const done = task ? task.status === "done" : !!event?.completed_at;
  const close = () => router.replace("/", { scroll: false });

  if (!now || !(isTask ? tasks : events).loaded) return null;

  async function complete() {
    close();
    const completed_at = new Date().toISOString();
    const ok = task ? await updateRow("tasks", task.id, { status: "done", completed_at }) : await updateRow("events", target.id, { completed_at });
    if (!ok) return;
    const undo = () => void (task ? updateRow("tasks", task.id, { status: task.status, completed_at: null }) : updateRow("events", target.id, { completed_at: null }));
    toast("Tamamlandı", "success", { actions: [{ label: "Geri Al", onClick: undo }] });
  }

  return (
    <Modal open onClose={close} title={isTask ? "Görev" : "Etkinlik"}>
      <div>
        <p className="font-display text-xl leading-snug font-semibold break-words">{record?.title ?? "Bu kayıt silinmiş ya da ileri bir tarihe taşınmış."}</p>
        {at && (
          <p className="tabular mt-1 text-sm text-muted">
            {whenLabel(at, now, settings?.timezone || DEFAULT_TZ)}
            {record?.location && ` · ${record.location}`}
          </p>
        )}
      </div>
      {record && !done && (
        <button type="button" onClick={() => void complete()} className="flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-accent text-base font-semibold text-on-accent transition-transform active:scale-[0.98]">
          <Check className="size-5" strokeWidth={2.4} />
          Tamamlandı
        </button>
      )}
      {done && <p className="flex items-center gap-2 text-sm text-success"><Check className="size-4" /> Zaten tamamlandı.</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={close}>{record && !done ? "Henüz değil" : "Kapat"}</Button>
        <Button onClick={() => router.replace(record ? (isTask ? `/gorevler?gorev=${target.id}` : `/ajanda?etkinlik=${target.id}`) : isTask ? "/gorevler" : "/ajanda")}>Ayrıntı</Button>
      </div>
    </Modal>
  );
}
