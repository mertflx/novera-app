// Bildirim etiketinden kaydı bulur: "task:<uuid>", "task:<uuid>:h1", "event:<uuid>:<başlangıç>", "event:<uuid>:eve:<başlangıç>".
// Etiketleri collect_smart_notifications üretir; public/sw.js aynı biçimi tanır.

export type NotificationTarget = { kind: "task" | "event"; id: string; /** Etkinliğin bildirildiği andaki başlangıcı (sn) */ startsAt: number | null };

const TAG = /^(task|event):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?::[a-z][a-z\d]*)?(?::(\d{9,11}))?$/;

export function parseTarget(tag: unknown): NotificationTarget | null {
  const m = typeof tag === "string" ? TAG.exec(tag) : null;
  return m && { kind: m[1] as "task" | "event", id: m[2], startsAt: m[3] ? Number(m[3]) : null };
}

/** Tekrarlayan etkinlik bildirimden sonra ileri taşındıysa bildirim artık onu göstermez */
export const isCurrent = (target: NotificationTarget, startsAt: string) =>
  target.startsAt === null || Math.abs(Date.parse(startsAt) / 1000 - target.startsAt) <= 1;
