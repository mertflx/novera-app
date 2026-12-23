"use client";

import { Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTable } from "@/lib/data";
import { sortProjects } from "@/lib/projects";
import type { Project } from "@/lib/types";
import { ProjectModal, saveProjectOrder } from "./project-modal";
import { cx, ProjectIcon } from "./ui";

/* Sürükleyerek sıralama ayarları */
const HOLD_MS = 350; // dokunmatik: bu kadar basılı tutunca sürükleme başlar
const TOUCH_SLOP = 8; // süre dolmadan bundan fazla kayarsa kullanıcı satırı kaydırıyordur
const MOUSE_SLOP = 6; // fare: bu kadar yatay sürükleyince hemen başlar
const GAP = 8; // satırdaki gap-2
const EDGE = 48; // kenara bu kadar yaklaşınca satır kendiliğinden kayar
const MAX_SPEED = 14; // kare başına en fazla piksel

type Drag = { id: string; ids: string[]; from: number; to: number; dx: number; shift: number };

/**
 * Proje çipleri: filtreleme + proje ekleme/düzenleme. value: "" = tümü, "none" = projesiz, aksi halde proje id.
 * Proje çipleri basılı tutup (fareyle doğrudan) sürüklenerek yeniden sıralanır.
 */
export function ProjectFilter({ value, onChange, counts }: { value: string; onChange: (v: string) => void; counts?: Record<string, number> }) {
  const projects = useTable("projects");
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const sorted = useMemo(() => sortProjects(projects.rows), [projects.rows]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [settling, setSettling] = useState(false); // bırakma karesinde geçiş animasyonu kapalı (zıplamayı önler)
  const rowRef = useRef<HTMLDivElement>(null);
  const projectsRef = useRef<Project[]>([]);
  const suppressClickUntil = useRef(0);

  useEffect(() => {
    projectsRef.current = sorted;
  }, [sorted]);

  /*
   * Hareket yönetimi tamamen yerel dinleyicilerle:
   * - Dokunmatik: touch olayları. iOS Safari'de pointer olayları yetmez; tarayıcı hareketi kaydırma sayıp pointercancel
   *   gönderebilir. touchmove pasif olmayan dinleyiciyle alınır ve sürükleme sırasında preventDefault ile kaydırma engellenir.
   *   Süre dolmadan parmak kayarsa zamanlayıcı iptal edilir ve yerel kaydırma serbest kalır.
   * - Fare: pointer olayları (pointerType === "mouse"); dokunmatikten gelen pointer olayları yok sayılır.
   */
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;

    const g = {
      mode: "idle" as "idle" | "pending" | "active",
      input: "touch" as "touch" | "mouse",
      pointer: -1,
      id: "",
      startX: 0,
      startY: 0,
      lastX: 0,
      startScroll: 0,
      items: [] as { id: string; left: number; width: number }[],
      from: 0,
      to: 0,
      timer: 0,
      raf: 0,
    };

    const reset = () => {
      if (g.timer) clearTimeout(g.timer);
      if (g.raf) cancelAnimationFrame(g.raf);
      g.timer = g.raf = 0;
      g.mode = "idle";
      g.pointer = -1;
    };

    const itemOf = (t: EventTarget | null) => (t instanceof Element && !t.closest("[data-edit]") ? t.closest<HTMLElement>("[data-project-id]") : null);

    const begin = (input: "touch" | "mouse", pointer: number, el: HTMLElement, x: number, y: number) => {
      reset();
      suppressClickUntil.current = 0;
      g.mode = "pending";
      g.input = input;
      g.pointer = pointer;
      g.id = el.dataset.projectId ?? "";
      g.startX = g.lastX = x;
      g.startY = y;
      if (input === "touch") g.timer = window.setTimeout(activate, HOLD_MS);
    };

    /** Sürükleme kipine geç; başarılıysa true. */
    function activate(): boolean {
      g.timer = 0;
      // Konumlar satırın içerik koordinatlarında (row "relative"; offsetLeft dönüşümlerden ve kaydırmadan etkilenmez)
      g.items = Array.from(row!.querySelectorAll<HTMLElement>("[data-project-id]")).map((el) => ({
        id: el.dataset.projectId ?? "",
        left: el.offsetLeft,
        width: el.offsetWidth,
      }));
      g.from = g.to = g.items.findIndex((i) => i.id === g.id);
      if (g.from < 0 || g.items.length < 2) {
        reset();
        return false;
      }
      g.mode = "active";
      g.startScroll = row!.scrollLeft;
      if ("vibrate" in navigator) navigator.vibrate(10);
      setDrag({ id: g.id, ids: g.items.map((i) => i.id), from: g.from, to: g.from, dx: 0, shift: g.items[g.from].width + GAP });
      g.raf = requestAnimationFrame(tick);
      return true;
    }

    function update() {
      const it = g.items;
      const me = it[g.from];
      const first = it[0];
      const last = it[it.length - 1];
      // Parmak hareketi + o sırada satırın kendiliğinden kaydığı miktar; Tümü ile Projesiz arasında kalsın
      let dx = g.lastX - g.startX + row!.scrollLeft - g.startScroll;
      dx = Math.min(Math.max(dx, first.left - me.left), last.left + last.width - me.left - me.width);
      const center = me.left + dx + me.width / 2;
      let to = 0;
      for (let i = 0; i < it.length; i++) if (i !== g.from && it[i].left + it[i].width / 2 < center) to++;
      g.to = to;
      setDrag((d) => d && { ...d, to, dx });
    }

    /** Parmak/imleç kenara yakınsa satırı kaydır. */
    function tick() {
      if (g.mode !== "active") return;
      const r = row!.getBoundingClientRect();
      const edge = Math.min(EDGE, r.width / 4);
      let v = 0;
      if (g.lastX < r.left + edge) v = -Math.min(1, (r.left + edge - g.lastX) / edge);
      else if (g.lastX > r.right - edge) v = Math.min(1, (g.lastX - (r.right - edge)) / edge);
      if (v) {
        const before = row!.scrollLeft;
        row!.scrollLeft += Math.sign(v) * Math.max(2, Math.round(Math.abs(v) * MAX_SPEED));
        if (row!.scrollLeft !== before) update();
      }
      g.raf = requestAnimationFrame(tick);
    }

    function finish(commit: boolean) {
      const wasActive = g.mode === "active";
      const { from, to, items } = g;
      reset();
      if (!wasActive) return;
      suppressClickUntil.current = Date.now() + 400; // bırakmanın ardından gelen tıklama filtreyi değiştirmesin
      if (commit && to !== from) {
        const ids = items.map((i) => i.id);
        const [moved] = ids.splice(from, 1);
        ids.splice(to, 0, moved);
        setSettling(true);
        setDrag(null);
        saveProjectOrder(ids, projectsRef.current); // iyimser: sıra aynı render'da değişir
        requestAnimationFrame(() => requestAnimationFrame(() => setSettling(false)));
      } else {
        setDrag(null); // yerine animasyonla döner
      }
    }

    /* ---- dokunmatik ---- */
    const findTouch = (list: TouchList) => Array.from(list).find((t) => t.identifier === g.pointer);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 1) return finish(false); // ikinci parmak: vazgeç
      const el = itemOf(e.target);
      const t = e.changedTouches[0];
      if (el && t) begin("touch", t.identifier, el, t.clientX, t.clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (g.mode === "idle" || g.input !== "touch") return;
      const t = findTouch(e.changedTouches);
      if (!t) return;
      if (g.mode === "pending") {
        // Süre dolmadan kaydı: kaydırma niyeti, yerel kaydırmaya karışma
        if (Math.hypot(t.clientX - g.startX, t.clientY - g.startY) > TOUCH_SLOP) reset();
        return;
      }
      if (!e.cancelable) return finish(false); // tarayıcı hareketi çoktan kaydırmaya çevirdi
      e.preventDefault(); // sürüklerken satır ve sayfa kaymasın
      g.lastX = t.clientX;
      update();
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (g.mode === "idle" || g.input !== "touch" || !findTouch(e.changedTouches)) return;
      if (g.mode === "active" && e.cancelable) e.preventDefault(); // sentetik click'i engelle
      finish(true);
    };
    const onTouchCancel = (e: TouchEvent) => {
      if (g.input === "touch" && findTouch(e.changedTouches)) finish(false);
    };

    /* ---- fare ---- */
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const el = itemOf(e.target);
      if (el) begin("mouse", e.pointerId, el, e.clientX, e.clientY);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (g.mode === "idle" || g.input !== "mouse" || e.pointerId !== g.pointer) return;
      g.lastX = e.clientX;
      if (g.mode === "pending") {
        if (Math.abs(e.clientX - g.startX) <= MOUSE_SLOP) return;
        if (!activate()) return;
      }
      update();
    };
    const onPointerEnd = (e: PointerEvent) => {
      if (g.mode === "idle" || g.input !== "mouse" || e.pointerId !== g.pointer) return;
      finish(e.type === "pointerup");
    };
    const onSelectStart = (e: Event) => {
      if (g.mode === "active") e.preventDefault();
    };

    const passive = { passive: true };
    const active = { passive: false };
    row.addEventListener("touchstart", onTouchStart, passive);
    row.addEventListener("touchmove", onTouchMove, active);
    row.addEventListener("touchend", onTouchEnd, active);
    row.addEventListener("touchcancel", onTouchCancel, passive);
    row.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, passive);
    window.addEventListener("pointerup", onPointerEnd, passive);
    window.addEventListener("pointercancel", onPointerEnd, passive);
    document.addEventListener("selectstart", onSelectStart);
    return () => {
      reset();
      row.removeEventListener("touchstart", onTouchStart);
      row.removeEventListener("touchmove", onTouchMove);
      row.removeEventListener("touchend", onTouchEnd);
      row.removeEventListener("touchcancel", onTouchCancel);
      row.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      document.removeEventListener("selectstart", onSelectStart);
    };
  }, []);

  const chip = (id: string, label: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={value === id}
      onClick={() => onChange(id)}
      className={cx(
        "flex h-9 shrink-0 items-center gap-2 rounded-[10px] border px-3 text-[13px] font-medium whitespace-nowrap transition-colors",
        value === id ? "border-accent-text bg-accent-soft text-text" : "border-line text-muted hover:text-text",
      )}
    >
      {label}
      {counts?.[id] !== undefined && <span className="tabular text-xs text-faint">{counts[id]}</span>}
    </button>
  );

  const projectChip = (p: Project) => {
    const selected = value === p.id;
    const dragged = drag?.id === p.id;
    let tx = 0;
    if (drag) {
      const i = drag.ids.indexOf(p.id);
      if (dragged) tx = drag.dx;
      else if (drag.from < drag.to && i > drag.from && i <= drag.to) tx = -drag.shift;
      else if (drag.from > drag.to && i >= drag.to && i < drag.from) tx = drag.shift;
    }
    return (
      <div
        key={p.id}
        data-project-id={p.id}
        style={{ transform: tx ? `translate3d(${tx}px,0,0)` : undefined, touchAction: "manipulation" }}
        className={cx(
          "no-callout flex h-9 shrink-0 items-center rounded-[10px] border text-[13px] font-medium whitespace-nowrap [&_img]:pointer-events-none",
          dragged
            ? "z-10 scale-105 cursor-grabbing border-accent-text bg-surface-3 text-text shadow-lg ring-2 shadow-black/30 ring-accent-text transition-[scale,box-shadow] duration-150"
            : cx(
                selected ? "border-accent-text bg-accent-soft text-text" : "border-line text-muted hover:text-text",
                !settling && "transition-[transform,scale,color,background-color,border-color] duration-200 ease-out",
              ),
        )}
      >
        <button type="button" aria-pressed={selected} onClick={() => onChange(p.id)} className={cx("flex h-full items-center gap-2 pl-3", selected ? "pr-1.5" : "pr-3")}>
          <ProjectIcon project={p} className="size-[18px]" />
          {p.name}
          {counts?.[p.id] !== undefined && <span className="tabular text-xs text-faint">{counts[p.id]}</span>}
        </button>
        {selected && (
          <button
            type="button"
            data-edit
            aria-label={`${p.name} projesini düzenle`}
            title="Projeyi düzenle"
            onClick={() => setEditing(p)}
            className="mr-1 flex size-7 items-center justify-center rounded-md text-faint hover:bg-surface-2 hover:text-text"
          >
            <Pencil className="size-3.5" />
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      <div
        ref={rowRef}
        // Dikeyde ölçek/halka kırpılmasın diye iç boşluk; üst kenar eski yerinde kalır
        className="relative -mt-1.5 flex items-center gap-2 overflow-x-auto pt-1.5 pb-1.5"
        onClickCapture={(e) => {
          if (Date.now() < suppressClickUntil.current) {
            suppressClickUntil.current = 0;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onContextMenu={(e) => {
          // iOS/Android uzun basma menüsü sürüklemeyle çakışmasın
          if (e.target instanceof Element && e.target.closest("[data-project-id]")) e.preventDefault();
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {chip("", "Tümü")}
        {sorted.map(projectChip)}
        {chip("none", "Projesiz")}
        <button type="button" onClick={() => setEditing("new")} className="flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-dashed border-line-strong px-3 text-[13px] font-medium text-faint hover:text-text">
          <Plus className="size-4" />
          Proje
        </button>
      </div>
      {/* Pencere satırın dışında: satırın tıklama/sürükleme dinleyicileri pencereye karışmasın */}
      {editing && (
        <ProjectModal
          key={editing === "new" ? "new" : editing.id}
          project={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDeleted={() => onChange("")}
        />
      )}
    </>
  );
}
