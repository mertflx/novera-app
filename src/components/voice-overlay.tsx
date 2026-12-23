"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { VoiceStatus } from "@/lib/capture/voice";
import "./voice-overlay.css";

const POINTS = 9;

/** Kapalı, yumuşak bir leke: çevredeki noktalardan geçen Catmull-Rom eğrisi. */
function blob(radius: number, wobble: number, phase: number) {
  const p = Array.from({ length: POINTS }, (_, i) => {
    const a = (i / POINTS) * Math.PI * 2;
    const r = radius * (1 + wobble * (0.6 * Math.sin(3 * a + phase) + 0.4 * Math.sin(2 * a - phase * 1.4)));
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  const at = (i: number) => p[(i + POINTS) % POINTS];
  const n = (v: number) => v.toFixed(2);
  let d = `M${n(p[0][0])} ${n(p[0][1])}`;
  for (let i = 0; i < POINTS; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`;
  }
  return `${d}Z`;
}

/** Tam ekran dinleme görünümü. Yalnızca kullanıcı bitirince ya da vazgeçince kapanır. */
export function VoiceOverlay({
  status,
  final,
  interim,
  message,
  level,
  onFinish,
  onCancel,
  onResume,
}: {
  status: VoiceStatus;
  final: string;
  interim: string;
  message: string;
  level: () => number;
  onFinish: () => void;
  onCancel: () => void;
  onResume: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const shape = useRef<SVGPathElement>(null);
  const halo = useRef<SVGPathElement>(null);
  const stopped = status === "stopped";

  useLayoutEffect(() => {
    const d = dialog.current;
    if (!d) return;
    d.showModal();
    done.current?.focus({ preventScroll: true });
    return () => d.close();
  }, []);

  // En yeni satır görünür kalsın
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [final, interim]);

  // Nokta her karede doğrudan DOM'a çizilir; React durumu güncellenmez
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let smooth = 0;
    let phase = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const target = stopped ? 0 : level();
      // Hızlı yükselir, yavaş söner
      smooth += (target - smooth) * (1 - Math.exp(-dt / (target > smooth ? 70 : 260)));
      const still = calm.matches;
      const breath = stopped ? 0 : Math.sin(now / 900);
      if (!still && !stopped) phase += dt * (0.0011 + smooth * 0.004);
      const radius = 56 * (1 + (still ? 0.06 : 0.14) * smooth + (still ? 0 : 0.025 * breath));
      const wobble = still ? 0 : stopped ? 0.015 : 0.03 + smooth * 0.11;
      shape.current?.setAttribute("d", blob(radius, wobble, phase));
      halo.current?.setAttribute("d", blob(radius * (1.14 + smooth * 0.12), wobble * 0.8, phase * 0.7 + 2));
      if (shape.current) shape.current.style.opacity = still && !stopped ? String(0.82 + 0.09 * breath + 0.09 * smooth) : "1";
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [level, stopped]);

  const empty = !final && !interim;

  return (
    <dialog
      ref={dialog}
      aria-label="Sesle ekle"
      className="voice-overlay"
      // Alttaki pencere (hızlı ekle) bu olayları görmemeli: yoksa o da kapanır
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }}
      onClose={(e) => {
        e.stopPropagation();
        if (!dialog.current?.open) onCancel();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="voice-stage">
        <button
          type="button"
          className="voice-dot"
          data-stopped={stopped || undefined}
          onClick={stopped ? onResume : onFinish}
          aria-label={stopped ? "Dinlemeye devam et" : "Dinlemeyi bitir"}
        >
          <svg viewBox="-100 -100 200 200" aria-hidden="true">
            <path ref={halo} className="voice-halo" />
            <path ref={shape} className="voice-shape" />
          </svg>
        </button>

        <div ref={scroller} className="voice-transcript" aria-live="polite">
          {empty ? (
            <p className="voice-placeholder">{stopped ? "Henüz bir şey duyulmadı." : "Dinliyorum…"}</p>
          ) : (
            <p>
              {final} {interim && <span className="voice-interim">{interim}</span>}
            </p>
          )}
        </div>
      </div>

      <div className="voice-footer">
        <p role="status" className="voice-note">
          {stopped ? `${message} Devam etmek için noktaya dokun.` : "Sen bitirene kadar dinler."}
        </p>
        <div className="voice-actions">
          <button type="button" className="voice-discard" onClick={onCancel}>
            Vazgeç
          </button>
          <button ref={done} type="button" className="voice-done" onClick={onFinish}>
            Bitir
          </button>
        </div>
      </div>
    </dialog>
  );
}
