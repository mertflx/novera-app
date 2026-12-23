"use client";

import { LogOut, Monitor, Moon, Plus, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { resetData, updateSettings, useSettings, useTable } from "@/lib/data";
import { flush, setNavigator } from "@/lib/capture/outbox";
import { sortProjects } from "@/lib/projects";
import { supabase } from "@/lib/supabase/client";
import { dismissToast, useToasts } from "@/lib/toast";
import type { Settings } from "@/lib/types";
import {
  AgendaIcon, BirthdayIcon, ExamIcon, HomeIcon, GiftIcon, LessonIcon, LinksIcon, MoreIcon, PortfolioIcon, SettingsIcon, SubscriptionIcon, TaskIcon,
} from "./icons";
import { Logo, LogoMark } from "./logo";
import { QuickAdd } from "./quick-add";
import { cx, Modal, ProjectIcon, THUMB, useThumb } from "./ui";

const NAV = [
  { href: "/", label: "Genel Bakış", short: "Bugün", icon: HomeIcon },
  { href: "/ajanda", label: "Ajanda", short: "Ajanda", icon: AgendaIcon },
  { href: "/gorevler", label: "Görevler & Notlar", short: "Görevler", icon: TaskIcon },
  { href: "/dersler", label: "Dersler", short: "Dersler", icon: LessonIcon },
  { href: "/sinavlar", label: "Sınav Takvimi", short: "Sınavlar", icon: ExamIcon },
  { href: "/dogum-gunleri", label: "Doğum Günleri", short: "Doğum günü", icon: BirthdayIcon },
  { href: "/portfoy", label: "Portföy", short: "Portföy", icon: PortfolioIcon },
  { href: "/abonelikler", label: "Abonelikler", short: "Abonelikler", icon: SubscriptionIcon },
  { href: "/projelerim", label: "Projelerim", short: "Projelerim", icon: LinksIcon },
  { href: "/hediyeler", label: "Hediye Fikirleri", short: "Hediyeler", icon: GiftIcon },
] as const;

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href) || (href === "/gorevler" && pathname.startsWith("/notlar"));

/** Görevler sayfasında seçili proje, hızlı eklemeye varsayılan olur. */
const boardProject = () =>
  window.location.pathname.startsWith("/gorevler") ? (new URLSearchParams(window.location.search).get("proje") ?? "") : "";

export type Theme = NonNullable<Settings["theme"]>;

const localTheme = () => (localStorage.getItem("novera-theme") as Theme) || "dark";

function applyTheme(theme: Theme) {
  const resolved = theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;
  const set = () => {
    document.documentElement.dataset.theme = resolved;
    // Durum çubuğu (saatin olduğu şerit) sayfa zeminiyle aynı renkte kalsın
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
  };
  // Destekleyen tarayıcıda eski ve yeni tema birbirine geçer
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(set);
  else set();
}

export function ThemeSwitch() {
  const { settings } = useSettings();
  const [local, setTheme] = useState<Theme>("dark");
  // Hesaptaki seçim önceliklidir; yüklenene kadar bu cihazdaki
  const theme = settings?.theme ?? local;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage yalnızca istemcide okunabilir
    setTheme(localTheme());
  }, []);
  const pick = (t: Theme) => {
    setTheme(t);
    localStorage.setItem("novera-theme", t);
    applyTheme(t);
    // Sütun henüz yoksa (undefined) yalnızca cihazda kalır
    if (settings?.theme !== undefined) void updateSettings({ theme: t });
  };
  const [thumbRef, thumbStyle] = useThumb<HTMLDivElement>(theme);
  const options = [
    { value: "light" as const, label: "Açık", icon: Sun },
    { value: "dark" as const, label: "Koyu", icon: Moon },
    { value: "system" as const, label: "Sistem", icon: Monitor },
  ];
  return (
    <div ref={thumbRef} className="relative grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Tema">
      <span aria-hidden="true" className={cx(THUMB, "bg-surface-3 shadow-[inset_0_0_0_1px_var(--line-strong)]")} style={thumbStyle} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          onClick={() => pick(o.value)}
          className={cx(
            "relative flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors",
            theme === o.value ? "text-text" : "text-muted hover:text-text",
          )}
        >
          <o.icon className="size-3.5" />
          {o.label}
        </button>
      ))}
    </div>
  );
}

export async function signOut() {
  await supabase().auth.signOut();
  resetData();
  window.location.href = "/giris";
}

function Toasts() {
  const toasts = useToasts();
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] z-50 flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      {toasts.map((t) => {
        // Üçten fazla seçenek tek satıra sığmaz: mesajın altına sarılır
        const stacked = (t.actions?.length ?? 0) > 2;
        return (
          <div
            key={t.id}
            className={cx(
              "pop-in pointer-events-auto flex max-w-full rounded-2xl border bg-surface text-sm font-medium shadow-pop sm:max-w-md",
              stacked ? "flex-col" : "items-center",
              t.kind === "error" ? "border-danger/40 text-danger" : "border-line text-text",
            )}
          >
            <span className={cx("min-w-0 px-4 py-2.5", t.actions ? "line-clamp-2" : "line-clamp-3")}>{t.message}</span>
            {t.actions && (
              <div className={cx("flex min-w-0 pr-1", stacked ? "flex-wrap px-1" : "shrink-0")}>
                {t.actions.map((a, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      dismissToast(t.id);
                      a.onClick();
                    }}
                    className="min-h-11 max-w-full truncate rounded-xl px-3 font-semibold text-accent-text hover:bg-surface-2"
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState<{ project: string } | null>(null);
  const scroller = useRef<HTMLElement>(null);
  const { settings } = useSettings();
  const projects = useTable("projects");
  const tasks = useTable("tasks");
  const openCount = tasks.rows.filter((t) => t.status !== "done").length;
  // Sınav takvimi ayarlardan kapatılabilir; ayarlar yüklenene kadar gösterme ki kapalıyken bir an belirmesin
  const nav = NAV.filter((item) => item.href !== "/sinavlar" || settings?.show_exams);
  // Telefonda alt çubuk: iki sekme · büyük ekleme tuşu · bir sekme · Diğer
  const TABS_LEFT = nav.slice(0, 2);
  const TABS_RIGHT = nav.slice(2, 3);
  const MORE = nav.slice(3);

  // Bekleyen kayıtları gönder; bildirim düğmeleri uygulama içinde gezinsin
  useEffect(() => {
    setNavigator((href) => router.push(href));
    void flush();
  }, [router]);

  // Masaüstü kısayolu: "n" hızlı eklemeyi açar
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "n" || e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable || el?.closest("input, textarea, select") || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setQuickAdd({ project: boardProject() });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Bildirimler için service worker
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);

  // Tema hesaba bağlı: hesapta yoksa bu cihazdaki seçim kaydedilir, farklıysa hesaptaki uygulanır
  const savedTheme = settings?.theme;
  const themeSeeded = useRef(false);
  useEffect(() => {
    // undefined: ayarlar yüklenmedi ya da sütun yok
    if (savedTheme === undefined) return;
    if (savedTheme === null) {
      // Kayıt başarısız olursa değer null'a döner; bir kez denenir
      if (themeSeeded.current) return;
      themeSeeded.current = true;
      void updateSettings({ theme: localTheme() });
    } else if (savedTheme !== localTheme()) {
      localStorage.setItem("novera-theme", savedTheme);
      applyTheme(savedTheme);
    }
  }, [savedTheme]);

  // "Sistem" seçiliyken telefon gece moduna geçerse uygulama da geçsin
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: light)");
    const onChange = () => localStorage.getItem("novera-theme") === "system" && applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Oturum başka sekmede/cihazda kapatılırsa bu sekmeyi de kapat
  useEffect(() => {
    const { data } = supabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        resetData();
        router.replace("/giris");
      }
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  // Sayfa değişince içerik en üstten başlasın (kaydırılan öğe artık pencere değil, <main>)
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [pathname]);

  const openQuickAdd = () => setQuickAdd({ project: boardProject() });

  const sortedProjects = sortProjects(projects.rows);
  const navIndex = nav.findIndex((item) => isActive(pathname, item.href));
  const moreActive = MORE.some((item) => isActive(pathname, item.href)) || pathname.startsWith("/ayarlar");
  // Alt çubuktaki seçim zemini beş sütundan birine kayar: 0, 1, (ekle), 3, 4
  const tabSlot = moreActive ? 4 : navIndex > 1 ? 3 : navIndex;
  const tab = (item: (typeof NAV)[number]) => {
    const active = isActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cx("relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors", active ? "text-accent-text" : "text-faint")}
      >
        <item.icon className="size-[22px]" strokeWidth={active ? 2 : 1.65} />
        {item.short}
      </Link>
    );
  };

  return (
    // Kabuk görünür alana sabitlenir; belge hiç kaydırılmaz. Böylece iOS'ta klavye ya da pencere açılınca
    // sayfa yukarı kaymaz ve üst çubuğun altına içerik girip bulanıklaşmaz.
    <div className="safe-app-shell fixed inset-x-0 top-[var(--vv-top,0px)] flex h-[var(--app-h,100dvh)] overflow-hidden bg-bg">
      {/* Masaüstü kenar çubuğu */}
      <aside className="hidden h-full w-[248px] shrink-0 flex-col border-r border-line bg-sidebar md:flex">
        <Link href="/" className="group px-5 pt-6 pb-4">
          <Logo />
        </Link>
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={openQuickAdd}
            aria-haspopup="dialog"
            className="group flex h-10 w-full items-center gap-2.5 rounded-[10px] bg-accent px-3 text-sm font-semibold text-on-accent transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98]"
          >
            <Plus className="size-[18px] transition-transform duration-300 ease-(--spring) group-hover:rotate-90" />
            <span className="flex-1 text-left">Hızlı ekle</span>
            <kbd aria-hidden="true" className="rounded-[5px] border border-current/35 px-1.5 font-sans text-[11px] leading-[18px] font-medium">N</kbd>
          </button>
        </div>
        <nav className="relative flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Ana menü">
          {/* Seçili satırın zemini: satırlar 36px, araları 2px */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-3 left-3 h-9 rounded-[10px] bg-accent-soft transition-[transform,opacity] duration-300 ease-(--ease)"
            style={{ transform: `translateY(${Math.max(navIndex, 0) * 38}px)`, opacity: navIndex < 0 ? 0 : 1 }}
          />
          {nav.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "relative flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-sm transition-colors",
                  active ? "font-semibold text-accent-text" : "text-muted hover:bg-surface-2 hover:text-text",
                )}
              >
                <item.icon className="size-[18px]" strokeWidth={active ? 2 : 1.5} />
                <span className="flex-1">{item.label}</span>
                {item.href === "/gorevler" && openCount > 0 && (
                  <span className="tabular font-mono text-xs text-faint">{openCount}</span>
                )}
              </Link>
            );
          })}

          {sortedProjects.length > 0 && (
            <div className="pt-6">
              <p className="px-3 pb-2 text-xs font-medium text-faint">Projeler</p>
              {sortedProjects.map((p) => (
                <Link
                  key={p.id}
                  href={`/gorevler?proje=${p.id}`}
                  className="flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-text"
                >
                  <span className="flex w-[18px] justify-center">
                    <ProjectIcon project={p} className="size-[18px]" />
                  </span>
                  <span className="truncate">{p.name}</span>
                </Link>
              ))}
            </div>
          )}
        </nav>

        <div className="space-y-2 border-t border-line p-3">
          <Link
            href="/ayarlar"
            aria-current={pathname.startsWith("/ayarlar") ? "page" : undefined}
            className={cx(
              "flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-sm transition-colors",
              pathname.startsWith("/ayarlar") ? "bg-accent-soft font-semibold text-accent-text" : "text-muted hover:bg-surface-2 hover:text-text",
            )}
          >
            <SettingsIcon className="size-[18px]" strokeWidth={1.5} />
            Ayarlar
          </Link>
          <ThemeSwitch />
          <div className="flex items-center gap-2 px-1 pt-1">
            <span className="flex size-8 items-center justify-center rounded-full bg-surface-3 text-xs font-medium text-muted">
              {(settings?.display_name || "N").slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{settings?.display_name || "Novera"}</span>
            <button type="button" onClick={signOut} aria-label="Çıkış yap" title="Çıkış yap" className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-danger">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobil üst çubuk: opak ve akışın içinde — saydamlık/bulanıklık yok, durum çubuğu payı kendi içinde */}
        <header className="safe-top shrink-0 bg-bg md:hidden">
          <div className="flex h-12 items-center px-4">
            <Link href="/" className="flex items-center gap-2">
              <LogoMark className="h-6 w-auto" />
              <span className="font-display text-lg font-bold tracking-[-0.04em]">Novera</span>
            </Link>
          </div>
        </header>

        <main ref={scroller} id="app-scroll" className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain">
          <div className="mx-auto w-full max-w-[1320px] px-4 pt-5 pb-8 md:px-8 md:pt-8 md:pb-10">
            {/* Anahtar yol olunca her sayfa geçişinde giriş hareketi baştan oynar */}
            <div key={pathname} className="page-in">
              {children}
            </div>
          </div>
        </main>

        <nav className="kb-hide safe-nav relative z-10 shrink-0 border-t border-line bg-bg md:hidden" aria-label="Ana menü">
          <div className="relative grid h-15 grid-cols-5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 flex h-full w-1/5 justify-center transition-[transform,opacity] duration-350 ease-(--ease)"
              style={{ transform: `translateX(${Math.max(tabSlot, 0) * 100}%)`, opacity: tabSlot < 0 ? 0 : 1 }}
            >
              <span className="mt-[7px] h-7 w-13 rounded-full bg-accent-soft" />
            </span>
            {TABS_LEFT.map(tab)}
            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={openQuickAdd}
                aria-label="Hızlı ekle"
                aria-haspopup="dialog"
                className="flex h-10 w-14 items-center justify-center rounded-2xl bg-accent text-on-accent transition-transform active:scale-95"
              >
                <Plus className="size-6" strokeWidth={2} />
              </button>
            </div>
            {TABS_RIGHT.map(tab)}
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-haspopup="dialog"
              className={cx(
                "relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                moreActive ? "text-accent-text" : "text-faint",
              )}
            >
              <MoreIcon className="size-[22px]" strokeWidth={1.65} />
              Diğer
            </button>
          </div>
        </nav>
      </div>

      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="Menü">
        <div className="grid grid-cols-2 gap-2">
          {[...MORE, { href: "/ayarlar", label: "Ayarlar", icon: SettingsIcon }].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              className="flex h-12 items-center gap-3 rounded-xl border border-line bg-surface-2 px-3.5 text-sm font-medium"
            >
              <item.icon className="size-5 shrink-0 text-muted" strokeWidth={1.5} />
              {item.label}
            </Link>
          ))}
        </div>
        {sortedProjects.length > 0 && (
          <div>
            <p className="pb-2 text-xs font-medium text-faint">Projeler</p>
            <div className="flex flex-wrap gap-2">
              {sortedProjects.map((p) => (
                <Link
                  key={p.id}
                  href={`/gorevler?proje=${p.id}`}
                  onClick={() => setMenuOpen(false)}
                  className="flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-[13px]"
                >
                  <ProjectIcon project={p} />
                  {p.name}
                </Link>
              ))}
            </div>
          </div>
        )}
        <ThemeSwitch />
      </Modal>

      {quickAdd && (
        <QuickAdd onClose={() => setQuickAdd(null)} defaultProject={quickAdd.project} />
      )}

      <Toasts />
    </div>
  );
}
