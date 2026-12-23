"use client";

import { X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { SYMBOL_ICONS } from "@/components/icons";
import { projectSymbol } from "@/lib/project-symbol";
import type { Project } from "@/lib/types";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Her 30 saniyede güncellenen "şimdi". Sunucu/istemci uyumsuzluğunu önlemek için ilk boyamada null. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, intervalMs);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}

type ButtonProps = ComponentProps<"button"> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" };

export function Button({ variant = "secondary", size = "md", className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] font-semibold transition-[background-color,color,transform] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
        size === "md" ? "h-10 px-4 text-sm" : "h-8 px-3 text-[13px]",
        variant === "primary" && "bg-accent text-on-accent hover:bg-accent-hover",
        variant === "secondary" && "border border-line bg-surface-2 text-text hover:bg-surface-3",
        variant === "ghost" && "text-muted hover:bg-surface-2 hover:text-text",
        variant === "danger" && "bg-danger-soft text-danger hover:brightness-110",
        className,
      )}
    />
  );
}

export function IconButton({ label, className, ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={cx(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] text-muted transition-[background-color,color,transform] hover:bg-surface-2 hover:text-text active:scale-90 disabled:opacity-40",
        className,
      )}
    />
  );
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={cx("min-w-0 rounded-2xl border border-line bg-surface", className)} />;
}

export function CardHeader({ icon, title, badge, action }: { icon?: ReactNode; title: string; badge?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-3 px-5 pt-4">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="flex items-center gap-2 text-[13px] font-medium text-muted">
          {icon && <span className="text-faint [&>svg]:size-4">{icon}</span>}
          {title}
        </h2>
        {badge}
      </div>
      {action}
    </header>
  );
}

const fieldBase =
  "w-full rounded-[10px] border border-line bg-surface-2 px-3 text-text placeholder:text-faint transition-colors focus:border-accent-text focus:outline-none";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={cx(fieldBase, "h-10", className)} />;
}
export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} className={cx(fieldBase, "py-2.5 leading-relaxed", className)} />;
}
/** Metin alanını içeriğine uydurur. Pencere henüz açılmadıysa ölçü 0 çıkar; bir sonraki karede yeniden ölçülür. */
export function fitHeight(el: HTMLTextAreaElement): () => void {
  const fit = () => {
    el.style.height = "auto";
    if (!el.scrollHeight) return false;
    el.style.height = `${el.scrollHeight + 2}px`;
    return true;
  };
  if (fit()) return () => {};
  const frame = requestAnimationFrame(fit);
  return () => cancelAnimationFrame(frame);
}
/** İçeriğe göre büyüyen metin alanı. Üst sınırı className ile (örn. max-h-[40dvh]) ver. */
export function AutoTextarea({ className, value, ...props }: ComponentProps<"textarea">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (ref.current) return fitHeight(ref.current);
  }, [value]);
  return <textarea ref={ref} value={value} {...props} className={cx(fieldBase, "resize-none py-2.5 leading-relaxed", className)} />;
}
export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select {...props} className={cx(fieldBase, "h-10 appearance-none pr-8", className)} />;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-faint">{hint}</span>}
    </label>
  );
}

/**
 * Seçili düğmenin arkasında kayan zemin için ölçü. Kapsayıcıda aria-selected="true" ya da aria-checked="true"
 * olan öğeyi izler; yazı tipi yüklenmesi ve boyut değişiminde yeniden ölçer.
 */
export function useThumb<E extends HTMLElement>(value: string) {
  const ref = useRef<E>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>('[aria-selected="true"], [aria-checked="true"]');
      const next = el && { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      setBox((old) => (old && next && old.x === next.x && old.y === next.y && old.w === next.w && old.h === next.h ? old : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    for (const child of root.children) ro.observe(child);
    return () => ro.disconnect();
  }, [value]);
  const style = box ? { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h } : { opacity: 0 };
  return [ref, style] as const;
}

export const THUMB = "pointer-events-none absolute top-0 left-0 rounded-lg transition-[transform,width,height] duration-300 ease-(--ease)";

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  wrap = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
  className?: string;
  wrap?: boolean;
}) {
  const [thumbRef, thumbStyle] = useThumb<HTMLDivElement>(value);
  return (
    <div ref={thumbRef} role="tablist" className={cx("relative inline-flex max-w-full gap-1 rounded-xl bg-surface-2 p-1", wrap ? "flex-wrap" : "overflow-x-auto", className)}>
      <span aria-hidden="true" className={cx(THUMB, "bg-surface shadow-sm ring-1 ring-line")} style={thumbStyle} />
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "relative flex shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors",
            wrap ? "min-h-8 max-w-full py-1.5 text-left wrap-anywhere" : "h-8 whitespace-nowrap",
            o.value === value ? "text-text" : "text-muted hover:text-text",
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="tabular text-xs text-faint">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Tamamlama çemberi. checked olunca dolar ve tik çizilir; animate yalnızca o anda yapılan işarette verilir. */
export function CheckCircle({ checked, animate, late, className }: { checked: boolean; animate?: boolean; late?: boolean; className?: string }) {
  return (
    <span
      className={cx(
        "flex size-[22px] items-center justify-center rounded-full border-[1.65px] transition-colors",
        checked ? "border-accent bg-accent text-on-accent" : cx("group-hover:border-accent-text group-hover:bg-accent-soft", late ? "border-danger" : "border-line-strong"),
        animate && "check-pop",
        className,
      )}
    >
      {checked && (
        <svg aria-hidden="true" viewBox="0 0 12 12" fill="none" className="size-3.5">
          <path d="M2.6 6.4 5 8.7l4.5-5.2" pathLength={1} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" className={cx(animate && "check-draw")} />
        </svg>
      )}
    </span>
  );
}

/** Tamamlanan satırın çıkış süresi; hareket azaltılmışsa beklenmez. */
export const leaveDelay = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 480);

/** Projenin logosu varsa logo, yoksa adına göre kategori simgesi (proje renginde). */
export function ProjectIcon({ project, className }: { project: Pick<Project, "name" | "color" | "logo">; className?: string }) {
  // Dışarıdan boyut verildiyse varsayılanı ekleme: iki size-* sınıfında hangisinin kazanacağı CSS sırasına kalır
  const classes = cx(!/(^|\s)size-/.test(className ?? "") && "size-4", "shrink-0", className);
  if (project.logo) {
    // eslint-disable-next-line @next/next/no-img-element -- küçük data URL; optimizasyona gerek yok
    return <img src={project.logo} alt="" className={cx("rounded-[5px] object-cover", classes)} />;
  }
  const Icon = SYMBOL_ICONS[projectSymbol(project.name) ?? "folder"];
  // Metin rengiyle karıştırmak, açık ve koyu temada okunur kalmasını sağlar
  return <Icon className={classes} style={{ color: `color-mix(in srgb, ${project.color} 72%, var(--text))` }} />;
}

export function Tag({ tone = "muted", children, color, project }: { tone?: "muted" | "accent" | "danger" | "warn" | "success" | "info"; children: ReactNode; color?: string; project?: Pick<Project, "name" | "color" | "logo"> }) {
  const tones = {
    muted: "bg-surface-2 text-muted",
    accent: "bg-accent-soft text-accent-text",
    danger: "bg-danger-soft text-danger",
    warn: "bg-warn-soft text-warn",
    success: "bg-success-soft text-success",
    info: "bg-info-soft text-info",
  };
  return (
    <span className={cx("inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap", tones[tone])}>
      {project ? <ProjectIcon project={project} /> : color && <span className="size-2 rounded-full" style={{ background: color }} />}
      {children}
    </span>
  );
}

/** Görevin altındaki sade bilgi satırı: "Okul · Bugün 23:59". Gecikmiş ya da acil görevde tarih kırmızı yazılır. */
export function TaskMeta({ project, due, urgent, className }: { project?: string; due?: string; urgent?: boolean; className?: string }) {
  const urgentOnly = urgent && !due;
  if (!project && !due && !urgentOnly) return null;
  return (
    <p className={cx("tabular mt-0.5 truncate text-xs text-faint", className)}>
      {project}
      {project && (due || urgentOnly) && " · "}
      {due && <span className={cx(urgent && "font-semibold text-danger")}>{due}</span>}
      {urgentOnly && <span className="font-semibold text-danger">Acil</span>}
    </p>
  );
}

export function EmptyState({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <span className="mb-1 flex size-11 items-center justify-center rounded-xl bg-surface-2 text-muted [&>svg]:size-5">{icon}</span>
      <p className="text-sm font-semibold">{title}</p>
      {hint && <p className="max-w-xs text-[13px] text-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-[26px] font-semibold md:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}

/**
 * Masaüstünde ortalanmış pencere, telefonda alttan açılan sayfa.
 * Pencere her zaman görünür alanın (klavye hariç) içinde kalır; böylece iOS'ta klavye açılınca içerik kaymaz.
 * size="full": telefonda tüm ekranı kaplar (uzun metin yazmak için).
 */
export function Modal({ open, onClose, title, children, footer, size = "md", headerAction, dismissible = true }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: "md" | "lg" | "full"; headerAction?: ReactNode; dismissible?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const d = ref.current;
    if (!open || !d) return;
    d.showModal();
    return () => d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={open ? titleId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) onClose();
      }}
      // Üst katmandaki mutlak pencere belge koordinatlarını kullanır. iOS klavye
      // için sayfayı kaydırdığında görünür alanı pageTop ve height ile takip et.
      className="absolute inset-x-0 top-[var(--vv-page-top,0px)] bottom-auto m-0 h-[var(--vv-height,100dvh)] max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-text "
    >
      {open && (
        <div
          className="flex h-full items-end justify-center pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] in-data-kb:items-center sm:items-center sm:p-6 sm:in-data-kb:py-2"
          onClick={(e) => dismissible && e.target === e.currentTarget && onClose()}
        >
          <div
            className={cx(
              "sheet-in flex w-full flex-col border border-line bg-surface shadow-pop sm:rounded-3xl",
              size === "full" ? "h-full sm:h-[min(820px,100%)] sm:max-w-3xl" : "max-h-[92%] rounded-t-3xl in-data-kb:max-h-full sm:max-h-full",
              size === "md" && "sm:max-w-lg",
              size === "lg" && "sm:max-w-2xl",
            )}
          >
            <header className={cx("flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3 in-data-kb:py-2", size === "full" && "safe-top-sheet")}>
              <h2 id={titleId} className="min-w-0 truncate text-base font-semibold">{title}</h2>
              <div className="flex items-center gap-1">
                {headerAction}
                <IconButton label="Kapat" onClick={onClose} disabled={!dismissible}>
                  <X className="size-4.5" />
                </IconButton>
              </div>
            </header>
            <div className={cx("min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4 in-data-kb:pt-3", footer ? "pb-4 in-data-kb:pb-3" : "safe-bottom-sheet [--sheet-padding:1rem]")}>
              {children}
            </div>
            {footer && <footer className="safe-bottom-sheet flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 py-3 in-data-kb:pt-2 in-data-kb:[--sheet-padding:0.5rem]">{footer}</footer>}
          </div>
        </div>
      )}
    </dialog>
  );
}

/* ---------- iOS tarzı kaydırarak işlem (sola kaydır → Düzenle / Sil) ---------- */

export type SwipeAction = { label: string; icon: ReactNode; tone?: "danger" | "accent" | "muted"; onClick: () => void };

const ACTION_W = 68;
let closeOpenRow: (() => void) | null = null;

/**
 * Dokunmatik ekranda satırı sola kaydırınca sağda işlem düğmelerini açar. Fare ile etkisizdir
 * (masaüstünde satıra tıklayıp düzenleme penceresi kullanılır). Aynı anda yalnızca bir satır açık kalır.
 */
export function SwipeRow({ actions, children, className, onSwipeRight }: { actions: SwipeAction[]; children: ReactNode; className?: string; onSwipeRight?: () => void }) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const g = useRef({ id: -1, startX: 0, startY: 0, base: 0, active: false, moved: false });
  const width = actions.length * ACTION_W;
  const close = () => setX(0);
  const closeRef = useRef(close);

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse") return;
    g.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, base: x, active: false, moved: false };
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const s = g.current;
    if (s.id !== e.pointerId) return;
    const dx = e.clientX - s.startX;
    const dy = e.clientY - s.startY;
    if (!s.active) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      s.active = true;
      s.moved = true;
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      if (closeOpenRow && closeOpenRow !== closeRef.current) closeOpenRow();
    }
    const raw = s.base + dx;
    // Sınırların ötesinde lastik etkisi
    setX(raw > 0 ? raw * 0.15 : raw < -width ? -width + (raw + width) * 0.25 : raw);
  }
  function up(e: ReactPointerEvent<HTMLDivElement>) {
    const s = g.current;
    if (s.id !== e.pointerId) return;
    s.id = -1;
    if (!s.active) return;
    setDragging(false);
    const complete = x > width / 2 && onSwipeRight;
    const open = x < -width / 2;
    setX(open ? -width : 0);
    if (complete) onSwipeRight();
    if (open) closeOpenRow = closeRef.current;
    else if (closeOpenRow === closeRef.current) closeOpenRow = null;
  }

  return (
    <div className={cx("relative overflow-hidden rounded-xl", className)}>
      <div
        className={cx("absolute inset-y-0 right-0 flex", !dragging && "transition-[visibility] duration-200", x === 0 && "invisible")}
        style={{ width }}
        aria-hidden={x === 0}
      >
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            tabIndex={x === 0 ? -1 : 0}
            onClick={() => {
              close();
              a.onClick();
            }}
            className={cx(
              "flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold [&>svg]:size-[18px]",
              a.tone === "danger" ? "bg-danger text-white" : a.tone === "accent" ? "bg-accent text-on-accent" : "bg-surface-3 text-text",
            )}
          >
            {a.icon}
            {a.label}
          </button>
        ))}
      </div>
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(e) => {
          // Kaydırma bittiğinde ya da satır açıkken gelen tıklama içeriği açmasın, satırı kapatsın
          if (g.current.moved || x !== 0) {
            e.preventDefault();
            e.stopPropagation();
            g.current.moved = false;
            if (!dragging) close();
          }
        }}
        style={{ transform: `translateX(${x}px)`, touchAction: "pan-y" }}
        className={cx("no-callout relative", !dragging && "transition-transform duration-200 ease-out")}
      >
        {children}
      </div>
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx("relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40", checked ? "bg-accent" : "bg-surface-3")}
    >
      <span className={cx("absolute top-0.5 left-0.5 size-5 rounded-full shadow transition-[transform,background-color] duration-300 ease-(--spring)", checked ? "translate-x-5 bg-on-accent" : "bg-white")} />
    </button>
  );
}
