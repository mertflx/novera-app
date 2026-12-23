"use client";

import { Check, Copy, Loader2, Maximize2, Minimize2, Sparkles, Undo2 } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { toast } from "@/lib/toast";
import { cx, fitHeight } from "./ui";

/** Veritabanındaki açıklama sınırı. */
export const DESCRIPTION_MAX = 5000;
const AI_INPUT_MAX = 6000;
/** Bu sınırı geçen metin "uzun yazı" sayılır ve yazarken odak moduna geçilir. */
const isLong = (t: string) => t.length > 220 || t.split("\n").length > 5;

/** Panoya kopyalar; kısa süreliğine `copied` true olur. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      toast("Kopyalanamadı.", "error");
      return;
    }
    setCopied(true);
    toast("Kopyalandı", "success");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }
  return { copied, copy };
}

/** Kopyala düğmesi; kopyalandıktan sonra kısa süre onay işareti gösterir. size="sm" araç çubukları için. */
export function CopyButton({ text, label = "Kopyala", size = "md" }: { text: string; label?: string; size?: "sm" | "md" }) {
  const { copied, copy } = useCopy();
  return (
    <ToolIcon label={copied ? "Kopyalandı" : label} size={size} disabled={!text.trim()} onClick={() => copy(text)} className={copied ? "text-success" : undefined}>
      {copied ? <Check /> : <Copy />}
    </ToolIcon>
  );
}

function ToolIcon({ label, size = "sm", className, ...props }: ComponentProps<"button"> & { label: string; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface-2 hover:text-text disabled:pointer-events-none disabled:opacity-40",
        size === "sm" ? "size-8 [&>svg]:size-4" : "size-9 [&>svg]:size-4.5",
        className,
      )}
    />
  );
}

/**
 * Görev açıklaması: küçük hâlde içeriğe göre büyüyen alan; uzun yazıya geçilince (ya da elle) tam ekran odak modu.
 * İki modda da aynı <textarea> kullanılır, böylece odak, imleç ve iOS klavyesi korunur.
 * Odak modunu üst bileşen tutar (pencere boyutu ve diğer alanların gizlenmesi için).
 */
export function DescriptionEditor({
  value,
  onChange,
  title,
  expanded,
  onExpandedChange,
}: {
  value: string;
  onChange: (v: string) => void;
  title: string;
  expanded: boolean;
  onExpandedChange: (v: boolean) => void;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<string | null>(null);
  // Kullanıcı odak modunu kendisi kapattıysa bu pencerede bir daha otomatik açma
  const userCollapsed = useRef(false);
  const restoreSel = useRef<{ start: number; end: number } | null>(null);

  // Küçük hâlde içeriğe göre büyü; odak modunda yüksekliği flex belirler
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (expanded) {
      el.style.height = "";
      return;
    }
    return fitHeight(el);
  }, [value, expanded]);

  // Otomatik geçişte odak/imleç kaybolduysa geri getir (aynı öğe olduğu için normalde kaybolmaz)
  useLayoutEffect(() => {
    const el = ref.current;
    const sel = restoreSel.current;
    if (!expanded || !el || !sel) return;
    restoreSel.current = null;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    el.setSelectionRange(sel.start, sel.end);
  }, [expanded]);

  function change(next: string) {
    setUndo(null);
    onChange(next);
    const el = ref.current;
    if (el && !expanded && !userCollapsed.current && next.length > value.length && isLong(next)) {
      restoreSel.current = { start: el.selectionStart, end: el.selectionEnd };
      onExpandedChange(true);
    }
  }

  function expand() {
    // Dokunma olayının içinde odaklan: iOS klavyeyi yalnızca kullanıcı hareketiyle açar
    ref.current?.focus({ preventScroll: true });
    onExpandedChange(true);
  }

  function collapse() {
    userCollapsed.current = true;
    ref.current?.blur();
    onExpandedChange(false);
  }

  async function polish() {
    const before = value;
    if (!before.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/ai/polish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: before.slice(0, AI_INPUT_MAX), title: title.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { text?: unknown; error?: unknown };
      if (!res.ok || typeof data.text !== "string") {
        toast(typeof data.error === "string" && data.error ? data.error : "Metin düzenlenemedi.", "error");
        return;
      }
      onChange(data.text.slice(0, DESCRIPTION_MAX));
      setUndo(before);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        ref.current?.animate(
          [{ opacity: 0.35, borderColor: "var(--accent-text)" }, { opacity: 1 }],
          { duration: 420, easing: "ease-out" },
        );
      }
    } catch {
      toast("Bağlantı kurulamadı. Tekrar dene.", "error");
    } finally {
      setBusy(false);
    }
  }

  const empty = !value.trim();
  const tools = (
    <>
      {undo !== null && !busy && (
        <button
          type="button"
          onClick={() => {
            onChange(undo);
            setUndo(null);
          }}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] px-2 text-[13px] font-medium text-muted hover:bg-surface-2 hover:text-text"
        >
          <Undo2 className="size-4" />
          Geri al
        </button>
      )}
      <button
        type="button"
        onClick={polish}
        disabled={empty || busy}
        title="Yazım hatalarını düzelt, gerekirse maddelere ayır"
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] bg-accent-soft px-2.5 text-[13px] font-semibold whitespace-nowrap text-accent-text transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? <Loader2 className="size-4 motion-safe:animate-spin" /> : <Sparkles className="size-4" />}
        {busy ? (
          "Düzenleniyor…"
        ) : (
          <span>
            AI<span className="max-[379px]:hidden"> ile düzenle</span>
          </span>
        )}
      </button>
      <CopyButton text={value} label="Açıklamayı kopyala" size="sm" />
    </>
  );

  return (
    <div className={cx(expanded ? "flex min-h-0 flex-1 flex-col gap-2" : "block")}>
      {expanded ? (
        <>
          <div className="flex shrink-0 items-center gap-2">
            <div className="min-w-0 flex-1">
              <label htmlFor={id} className="block text-[13px] font-medium text-muted">
                Açıklama
              </label>
              <p className="truncate text-xs text-faint">{title.trim() || "Başlıksız görev"}</p>
            </div>
            <button
              type="button"
              onClick={collapse}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-line bg-surface-2 px-3 text-[13px] font-semibold text-text hover:bg-surface-3"
            >
              <Minimize2 className="size-4" />
              Bitti
            </button>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            {tools}
            {value.length > DESCRIPTION_MAX - 500 && <span className="tabular ml-auto text-xs text-faint">{value.length}/{DESCRIPTION_MAX}</span>}
          </div>
        </>
      ) : (
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <label htmlFor={id} className="text-[13px] font-medium text-muted">
            Açıklama
          </label>
          <div className="flex items-center gap-1">
            {tools}
            <ToolIcon label="Büyüt" onClick={expand}>
              <Maximize2 />
            </ToolIcon>
          </div>
        </div>
      )}
      <textarea
        ref={ref}
        id={id}
        rows={3}
        value={value}
        maxLength={DESCRIPTION_MAX}
        readOnly={busy}
        aria-busy={busy}
        onChange={(e) => change(e.target.value)}
        placeholder={expanded ? "Ayrıntıları yaz…" : "İsteğe bağlı ayrıntılar"}
        className={cx(
          "w-full resize-none rounded-[10px] border border-line bg-surface-2 text-text placeholder:text-faint transition-colors focus:border-accent-text focus:outline-none",
          expanded ? "min-h-0 flex-1 px-4 py-3 text-[17px] leading-7 md:text-[16px]" : "max-h-[30dvh] overflow-y-auto px-3 py-2.5 leading-relaxed",
          busy && "opacity-60",
        )}
      />
    </div>
  );
}
