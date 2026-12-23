"use client";

import { Bell, ChevronRight, LogOut, MapPin, Palette, Plug, Search, ShieldCheck, Smartphone, User, Zap } from "lucide-react";
import { ExamIcon } from "@/components/icons";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { signOut, ThemeSwitch } from "@/components/app-shell";
import { Button, Card, Field, Input, PageHeader, Select, Switch } from "@/components/ui";
import { updateSettings, useSettings } from "@/lib/data";
import { disablePush, enablePush, isIOS, pushState, type PushState } from "@/lib/push";
import { supabase } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { searchPlaces, type Place } from "@/lib/weather";

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card className="p-5">
      <h2 className="mb-4 flex items-center gap-2.5 text-base font-semibold">
        <span className="text-accent-text [&>svg]:size-[18px]">{icon}</span>
        {title}
      </h2>
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="mt-0.5 text-[13px] text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export default function SettingsPage() {
  const { settings } = useSettings();

  return (
    <>
      <PageHeader title="Ayarlar" subtitle="Novera'yı kendine göre şekillendir." />
      <div className="grid max-w-5xl gap-4 md:gap-5 lg:grid-cols-2">
        <Section icon={<User />} title="Profil">
          {settings ? <NameField key={settings.user_id} initial={settings.display_name} /> : <div className="skeleton h-10" />}
        </Section>

        <Section icon={<MapPin />} title="Konum">
          <LocationPicker current={settings?.city_name ?? null} />
        </Section>

        <Section icon={<Zap />} title="Hızlı kayıt">
          <MinutesRow
            title="Etkinlik süresi"
            value={settings?.event_minutes ?? 60}
            options={[15, 30, 45, 60, 90, 120].map((m) => [m, `${m} dk`])}
            fallback={(m) => `${m} dk`}
            disabled={!settings}
            onChange={(v) => updateSettings({ event_minutes: v })}
          />
          <MinutesRow
            title="Etkinlik hatırlatması"
            value={settings?.event_remind_minutes ?? 30}
            options={[[-1, "Yok"], [0, "Başlangıçta"], [10, "10 dk önce"], [15, "15 dk önce"], [30, "30 dk önce"], [60, "60 dk önce"], [1440, "1 gün önce"]]}
            fallback={(m) => `${m} dk önce`}
            disabled={!settings}
            onChange={(v) => updateSettings({ event_remind_minutes: v })}
          />
          <MinutesRow
            title="Saatli görev hatırlatması"
            value={settings?.task_remind_minutes ?? 0}
            options={[[-1, "Yok"], [0, "Görev saatinde"], [10, "10 dk önce"], [30, "30 dk önce"], [60, "60 dk önce"]]}
            fallback={(m) => `${m} dk önce`}
            disabled={!settings}
            onChange={(v) => updateSettings({ task_remind_minutes: v })}
          />
          <Row title="Saat dilimi" hint="Konum seçince kendiliğinden ayarlanır.">
            <span className="shrink-0 text-sm text-muted">{settings?.timezone ?? "…"}</span>
          </Row>
          <div className="border-t border-line pt-4">
            <Row title="Karmaşık ifadelerde yapay zekâ" hint="Yalnızca yazdığın cümle ve proje adların Google Gemini'ye gider. Kapalıyken ya da kota dolunca kayıt yerel çözümlemeyle sürer.">
              {/* Dokunma alanını 44px'e tamamlar */}
              <span className="flex min-h-11 shrink-0 items-center">
                <Switch label="Karmaşık ifadelerde yapay zekâ" checked={settings?.ai_capture ?? false} disabled={!settings} onChange={(v) => updateSettings({ ai_capture: v })} />
              </span>
            </Row>
          </div>
        </Section>

        <Card className="self-start">
          <Link href="/ayarlar/entegrasyonlar" className="flex min-h-16 items-center gap-3 rounded-2xl p-5 hover:bg-surface-2">
            <Plug className="size-[18px] shrink-0 text-accent-text" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">Entegrasyonlar</span>
              <span className="mt-0.5 block text-[13px] text-muted">Kestirmeler, widget, takvim, ChatGPT, televizyon</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-faint" />
          </Link>
        </Card>

        <Section icon={<Bell />} title="Bildirimler">
          <PushToggle />
          <div className="space-y-4 border-t border-line pt-4">
            <Row title="Görevler ve etkinlikler" hint="Bitişten 24 saat ve 1 saat önce, tarihli görevde önceki akşam; gecikince bir kez">
              <Switch label="Görev ve etkinlik bildirimleri" checked={settings?.notify_tasks ?? false} disabled={!settings} onChange={(v) => updateSettings({ notify_tasks: v })} />
            </Row>
            <Row title="Sınavlar" hint={settings && !settings.show_exams ? "Sınav takvimi kapalı." : "1 hafta önce, önceki akşam ve 2 saat önce"}>
              <Switch label="Sınav bildirimleri" checked={(settings?.show_exams && settings.notify_exams) ?? false} disabled={!settings?.show_exams} onChange={(v) => updateSettings({ notify_exams: v })} />
            </Row>
            <Row title="Sabah özeti" hint="Günün ders, sınav, etkinlik ve görevleri">
              <div className="flex shrink-0 items-center gap-3">
                <HourSelect label="Sabah özeti saati" value={settings?.digest_hour ?? 8} disabled={!settings?.notify_digest} onChange={(h) => updateSettings({ digest_hour: h })} />
                <Switch label="Sabah özeti" checked={settings?.notify_digest ?? false} disabled={!settings} onChange={(v) => updateSettings({ notify_digest: v })} />
              </div>
            </Row>
            <Row title="Dersler" hint="Ana programındaki dersler başlamadan önce">
              <div className="flex items-center gap-3">
                <Select
                  aria-label="Dersten kaç dakika önce"
                  value={settings?.lesson_lead_minutes ?? 15}
                  disabled={!settings?.notify_lessons}
                  onChange={(e) => updateSettings({ lesson_lead_minutes: Number(e.target.value) })}
                  className="h-9 w-auto"
                >
                  {[10, 15, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} dk önce
                    </option>
                  ))}
                </Select>
                <Switch label="Ders bildirimleri" checked={settings?.notify_lessons ?? false} disabled={!settings} onChange={(v) => updateSettings({ notify_lessons: v })} />
              </div>
            </Row>
            <Row
              title="Sabah hava durumu"
              hint={
                settings && settings.latitude == null
                  ? "Önce yukarıdan bir konum seç."
                  : "Günün en düşük/en yüksek sıcaklığı ve yağış saatleri"
              }
            >
              <div className="flex shrink-0 items-center gap-3">
                <HourSelect label="Hava durumu bildirim saati" value={settings?.weather_hour ?? 6} disabled={!settings?.notify_weather} onChange={(h) => updateSettings({ weather_hour: h })} />
                <Switch label="Sabah hava durumu bildirimi" checked={settings?.notify_weather ?? false} disabled={!settings} onChange={(v) => updateSettings({ notify_weather: v })} />
              </div>
            </Row>
            <Row title="Borsa kapanışı" hint="BIST ve ABD seansı kapanınca portföyünün günlük kâr/zararı">
              <Switch label="Borsa kapanışında günlük kâr/zarar" checked={settings?.notify_portfolio_close ?? false} disabled={!settings} onChange={(v) => updateSettings({ notify_portfolio_close: v })} />
            </Row>
            <Row title="Doğum günleri" hint="Bir gün önce akşam ve o gün sabah">
              <Switch label="Doğum günü bildirimleri" checked={settings?.notify_birthdays ?? false} disabled={!settings} onChange={(v) => updateSettings({ notify_birthdays: v })} />
            </Row>
            <Row
              title="Sessiz saatler"
              hint={settings && settings.quiet_start === settings.quiet_end ? "Kapalı" : "Görev, etkinlik ve sınav uyarıları bekler; seçtiğin hatırlatmalar yine gelir"}
            >
              <div className="flex shrink-0 items-center gap-1.5">
                <HourSelect label="Sessiz saat başlangıcı" value={settings?.quiet_start ?? 23} disabled={!settings} onChange={(h) => updateSettings({ quiet_start: h })} />
                <span className="text-muted">–</span>
                <HourSelect label="Sessiz saat bitişi" value={settings?.quiet_end ?? 8} disabled={!settings} onChange={(h) => updateSettings({ quiet_end: h })} />
              </div>
            </Row>
          </div>
        </Section>

        <Section icon={<ExamIcon />} title="Sınav takvimi">
          <Row title="Sınav takvimi menüsü" hint="Menüde Sınav Takvimi bölümünü ve ana sayfada yaklaşan sınavlarını gösterir.">
            <Switch label="Sınav takvimi menüsü" checked={settings?.show_exams ?? false} disabled={!settings} onChange={(v) => updateSettings({ show_exams: v })} />
          </Row>
        </Section>

        <Section icon={<Smartphone />} title="Telefona / bilgisayara yükle">
          <ol className="list-decimal space-y-2 pl-5 text-sm text-muted marker:text-faint">
            <li>
              <span className="font-medium text-text">iPhone / iPad:</span> Safari&apos;de bu sayfayı aç → Paylaş düğmesi → <span className="text-text">“Ana Ekrana Ekle”</span>.
            </li>
            <li>
              <span className="font-medium text-text">Mac:</span> Safari → Dosya → <span className="text-text">“Dock&apos;a Ekle”</span>. Chrome&apos;da adres çubuğundaki yükle simgesi.
            </li>
            <li>
              <span className="font-medium text-text">Windows:</span> Chrome / Edge adres çubuğundaki <span className="text-text">“Uygulamayı yükle”</span> simgesi.
            </li>
          </ol>
          <p className="text-[13px] text-muted">
            iPhone widget&apos;ı için ücretsiz Scriptable uygulamasını kullanan hazır betik{" "}
            <Link href="/ayarlar/entegrasyonlar" className="font-medium text-accent-text underline underline-offset-2">
              Entegrasyonlar
            </Link>{" "}
            sayfasında.
          </p>
          <p className="text-[13px] text-faint">Yükledikten sonra her cihazda bildirimleri bir kez açman gerekir.</p>
        </Section>

        <Section icon={<Palette />} title="Görünüm">
          <ThemeSwitch />
        </Section>

        <Section icon={<ShieldCheck />} title="Güvenlik">
          <PasswordChange />
          <div className="space-y-2 border-t border-line pt-4">
            <Button onClick={signOut} className="w-full">
              <LogOut className="size-4" />
              Bu cihazdan çıkış yap
            </Button>
            <Button
              variant="danger"
              className="w-full"
              onClick={async () => {
                await supabase().auth.signOut({ scope: "global" });
                window.location.href = "/giris";
              }}
            >
              Tüm cihazlardan çıkış yap
            </Button>
          </div>
          <p className="text-[13px] text-faint">Verilerin yalnızca senin hesabının okuyabileceği şekilde saklanır. Cihazda yalnızca henüz eşitlenmemiş hızlı kayıtlar, gönderilene kadar tutulur.</p>
        </Section>
      </div>
    </>
  );
}

function HourSelect({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange: (h: number) => void }) {
  return (
    <Select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="h-9 w-auto">
      {Array.from({ length: 24 }, (_, h) => (
        <option key={h} value={h}>
          {String(h).padStart(2, "0")}:00
        </option>
      ))}
    </Select>
  );
}

function MinutesRow({ title, value, options, fallback, disabled, onChange }: { title: string; value: number; options: (string | number)[][]; fallback: (m: number) => string; disabled: boolean; onChange: (v: number) => void }) {
  // Listede olmayan kayıtlı değer de seçili görünsün
  const all = options.some(([m]) => m === value) ? options : [...options, [value, fallback(value)]].sort((a, b) => Number(a[0]) - Number(b[0]));
  return (
    <Row title={title}>
      <Select aria-label={title} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="min-h-11 w-auto! shrink-0">
        {all.map(([m, label]) => (
          <option key={m} value={m}>
            {label}
          </option>
        ))}
      </Select>
    </Row>
  );
}

function NameField({ initial }: { initial: string }) {
  const [name, setName] = useState(initial);
  return (
    <Field label="Sana nasıl hitap edeyim?">
      <Input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== initial && updateSettings({ display_name: name.trim() })} placeholder="Adın" />
    </Field>
  );
}

function LocationPicker({ current }: { current: string | null }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      searchPlaces(q, ctrl.signal)
        .then((r) => {
          setResults(r);
          setSearched(true);
        })
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [query]);

  const show = query.trim().length >= 2;

  return (
    <>
      <p className="text-sm text-muted">
        Şu an: <span className="font-medium text-text">{current ?? "Seçilmedi"}</span>
      </p>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Şehir veya ilçe ara…" aria-label="Şehir ara" className="pl-9" />
      </div>
      {show && results.length > 0 && (
        <ul className="overflow-hidden rounded-xl border border-line">
          {results.map((p) => (
            <li key={`${p.latitude},${p.longitude}`} className="border-b border-line last:border-0">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm hover:bg-surface-2"
                onClick={() => {
                  void updateSettings({ city_name: p.name, latitude: p.latitude, longitude: p.longitude, timezone: p.timezone });
                  setQuery("");
                  setResults([]);
                  toast(`Konum: ${p.name}`, "success");
                }}
              >
                <span className="font-medium">{p.name}</span>
                <span className="truncate text-xs text-faint">{p.region}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {show && searched && results.length === 0 && <p className="text-[13px] text-faint">Sonuç bulunamadı.</p>}
      <p className="text-[13px] text-faint">Hava durumu için yalnızca şehrin koordinatı kullanılır; cihaz konumun istenmez.</p>
    </>
  );
}

function PushToggle() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    pushState().then(setState, () => setState("unsupported"));
  }, []);

  async function toggle(on: boolean) {
    setBusy(true);
    try {
      setState(on ? await enablePush() : await disablePush());
    } catch {
      toast("Bildirimler açılamadı.", "error");
    }
    setBusy(false);
  }

  const hint =
    state === "needs-install"
      ? `Önce Novera'yı Ana Ekrana ekle${isIOS() ? " (Safari → Paylaş → Ana Ekrana Ekle)" : ""}, sonra uygulamadan aç.`
      : state === "unsupported"
        ? "Bu tarayıcı web bildirimlerini desteklemiyor."
        : state === "denied"
          ? "Bildirim izni reddedilmiş. Tarayıcı/site ayarlarından izin ver."
          : state === "on"
            ? "Bu cihaz bildirim alıyor."
            : "Her cihazda ayrı ayrı açılır.";

  return (
    <Row title="Bu cihazda bildirimler" hint={hint}>
      <Switch label="Bu cihazda bildirimler" checked={state === "on"} disabled={busy || state === null || state === "unsupported" || state === "needs-install" || state === "denied"} onChange={toggle} />
    </Row>
  );
}

function PasswordChange() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ password });
    setBusy(false);
    if (error) toast("Şifre değiştirilemedi. Yeniden giriş yapıp tekrar dene.", "error");
    else {
      setPassword("");
      toast("Şifre güncellendi", "success");
    }
  }
  return (
    <Field label="Yeni şifre" hint="En az 12 karakter.">
      <div className="flex gap-2">
        <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button onClick={save} disabled={busy || password.length < 12}>
          Güncelle
        </Button>
      </div>
    </Field>
  );
}
