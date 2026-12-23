import { useId } from "react";

const DOOR = "M12 88V50A38 38 0 0 1 46.16 12.19L63 52V14.29A38 38 0 0 1 88 50V88H53.92L37 48V88Z";

/** Novera imza sembolü — "Kapı". public/brand/novera-mark.svg ile aynı geometri. decorative: ekran okuyucudan gizlenir. */
export function LogoMark({ className, decorative }: { className?: string; decorative?: boolean }) {
  return (
    <svg viewBox="8 8 84 84" className={className} {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": "Novera" })}>
      <path d={DOOR} fill="var(--brand)" />
    </svg>
  );
}

/** Kapı, bugünün görevleri bittikçe tabandan dolar. value 0–1 arasıdır. */
export function LogoProgress({ value, className }: { value: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="8 8 84 84" fill="none" className={className} aria-hidden="true">
      <clipPath id={id}>
        <path d={DOOR} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill="var(--surface-3)" />
        <rect
          y="12"
          width="100"
          height="88"
          fill="var(--brand)"
          style={{ transform: `translateY(${(1 - Math.min(Math.max(value, 0), 1)) * 76}px)`, transition: "transform 0.7s var(--ease)" }}
        />
      </g>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <LogoMark className="h-7 w-auto" />
      <span className="font-display text-[21px] font-bold tracking-[-0.04em]">Novera</span>
    </span>
  );
}
