"use client";

import { Bot, ChevronDown, ChevronLeft, Copy, LayoutGrid, Tv } from "lucide-react";
import { AgendaIcon, MicIcon } from "@/components/icons";
import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, Card, PageHeader } from "@/components/ui";
import { updateSettings, useSettings } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import type { Settings } from "@/lib/types";
import { WIDGET_PALETTES, widgetScript } from "@/lib/widget-script";

type Kind = "shortcut" | "mcp" | "feed" | "calendar";
type TokenRow = { id: string; label: string; last_used_at: string | null; created_at: string };

const noSubscribe = () => () => {};
/** Sunucuda boş, istemcide sitenin adresi. */
const useOrigin = () =>
  useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );

const day = (iso: string) => new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Kopyalandı", "success");
  } catch {
    toast("Kopyalanamadı. Metni seçip elle kopyala.", "error");
  }
}

/** Kapalı duran satır: içerik ilk açılışta kurulur, kapanınca (üretilen anahtarla birlikte) korunur. */
function Integration({ icon, title, summary, children }: { icon: ReactNode; title: string; summary: string; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <Card>
      <details className="group" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-2xl px-5 py-3 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
          <span className="text-accent-text [&>svg]:size-[18px]">{icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{title}</span>
            <span className="mt-0.5 block text-[13px] text-muted">{summary}</span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-faint transition-transform group-open:rotate-180" />
        </summary>
        {opened && <div className="space-y-4 border-t border-line px-5 py-4 text-sm">{children}</div>}
      </details>
    </Card>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-muted">{label}</p>
      <div className="flex items-stretch gap-2">
        <code className="min-w-0 flex-1 rounded-[10px] border border-line bg-surface-2 px-3 py-2.5 font-mono text-xs break-all select-all">{value}</code>
        <Button className="min-h-11 self-center" aria-label={`${label}: kopyala`} onClick={() => copy(value)}>
          <Copy className="size-4" />
          Kopyala
        </Button>
      </div>
    </div>
  );
}

const Steps = ({ children }: { children: ReactNode }) => <ol className="list-decimal space-y-2 pl-5 text-muted marker:text-faint">{children}</ol>;
const B = ({ children }: { children: ReactNode }) => <span className="font-medium text-text">{children}</span>;
const Warn = ({ children }: { children: ReactNode }) => <p className="rounded-[10px] bg-warn-soft px-3 py-2.5 text-[13px] text-warn">{children}</p>;

/** Bir entegrasyonun erişim anahtarları. Düz anahtar yalnızca bu bileşenin belleğinde durur; hiçbir yere yazılmaz. */
function useTokens(kind: Kind, label: string) {
  const [rows, setRows] = useState<TokenRow[] | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      supabase()
        .from("api_tokens")
        .select("id,kind,label,last_used_at,created_at")
        .eq("kind", kind)
        .order("created_at", { ascending: false })
        .then(({ data, error }) => {
          if (error) toast("Anahtarlar yüklenemedi.", "error");
          else setRows(data as TokenRow[]);
        }),
    [kind],
  );
  useEffect(() => void load(), [load]);

  async function create(): Promise<string | null> {
    setBusy(true);
    const { data, error } = await supabase().rpc("create_api_token", { p_kind: kind, p_label: label });
    setBusy(false);
    if (error) {
      toast(error.message.includes("too many") ? "En fazla 20 anahtar olabilir. Kullanmadıklarını iptal et." : "Anahtar oluşturulamadı.", "error");
      return null;
    }
    setToken(data as string);
    void load();
    return data as string;
  }

  async function revoke(id: string) {
    const { error } = await supabase().from("api_tokens").delete().eq("id", id);
    if (error) return toast("Anahtar iptal edilemedi.", "error");
    // Hangi satırın ekrandaki anahtara ait olduğu bilinemez; iptalden sonra gösterme
    setToken(null);
    toast("Anahtar iptal edildi", "success");
    void load();
  }

  return { rows, token, busy, create, revoke, load };
}
type Tokens = ReturnType<typeof useTokens>;

function CreateButton({ t, children, onClick }: { t: Tokens; children: ReactNode; onClick?: () => void }) {
  return (
    <Button variant="primary" className="min-h-11 w-full sm:w-auto" disabled={t.busy} onClick={onClick ?? (() => void t.create())}>
      {t.busy ? "Oluşturuluyor…" : children}
    </Button>
  );
}

const ONCE = "Bu anahtar yalnızca şimdi gösteriliyor; sayfadan çıkınca bir daha görülemez. Kimseyle paylaşma.";

function TokenList({ t }: { t: Tokens }) {
  const [confirming, setConfirming] = useState<string | null>(null);
  if (!t.rows?.length) return null;
  return (
    <div className="border-t border-line pt-3">
      <p className="text-[13px] font-medium text-muted">Geçerli anahtarlar</p>
      <ul>
        {t.rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line py-2 last:border-0">
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.label || "Adsız"}</span>
              <span className="tabular block text-xs text-faint">
                Oluşturuldu: {day(r.created_at)} · {r.last_used_at ? `Son kullanım: ${day(r.last_used_at)}` : "Hiç kullanılmadı"}
              </span>
            </span>
            {confirming === r.id ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] text-muted">Bağlı entegrasyon çalışmaz olur.</span>
                <Button variant="danger" className="min-h-11" onClick={() => void t.revoke(r.id)}>
                  Eminim, iptal et
                </Button>
                <Button className="min-h-11" onClick={() => setConfirming(null)}>
                  Vazgeç
                </Button>
              </span>
            ) : (
              <Button variant="ghost" className="min-h-11" aria-label={`${r.label || "Adsız"} anahtarını iptal et`} onClick={() => setConfirming(r.id)}>
                İptal et
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ShortcutPanel({ origin }: { origin: string }) {
  const t = useTokens("shortcut", "iPhone kestirmesi");
  const url = `${origin}/api/capture?format=text`;
  const header = `Bearer ${t.token ?? "<anahtar>"}`;
  return (
    <>
      <CreateButton t={t}>Anahtar oluştur</CreateButton>
      {t.token && <Warn>{ONCE}</Warn>}
      <CopyRow label="Adres (URL)" value={url} />
      {t.token ? <CopyRow label="Authorization değeri" value={header} /> : <p className="text-[13px] text-faint">Authorization değeri, anahtar oluşturunca burada görünür.</p>}
      <Steps>
        <li>
          iPhone&apos;da <B>Kestirmeler</B> uygulamasını aç, <B>+</B> ile yeni kestirme oluştur ve adını <B>Novera Hızlı Ekle</B> yap.
        </li>
        <li>
          <B>Metni Dikte Et</B> eylemini ekle. Dil: <B>Türkçe</B>, Dinlemeyi Durdur: <B>Duraklamadan Sonra</B>.
        </li>
        <li>
          <B>URL&apos;nin İçeriğini Al</B> eylemini ekle ve URL alanına yukarıdaki adresi yapıştır.
        </li>
        <li>
          Eylemin ayrıntılarını aç. Yöntem: <B>POST</B>. Üstbilgiler: anahtar <B>Authorization</B>, değer yukarıdaki <B>Bearer …</B> metni.
        </li>
        <li>
          İstek Gövdesi: <B>JSON</B>. Yeni bir <B>Metin</B> alanı ekle; anahtarı <B>text</B>, değeri <B>Dikte Edilen Metin</B> değişkeni.
        </li>
        <li>
          <B>Bildirimi Göster</B> eylemini ekle ve içeriğine <B>URL&apos;nin İçeriği</B> değişkenini koy.
        </li>
      </Steps>
      <div>
        <p className="mb-2 font-semibold">Nereden çalıştırılır</p>
        <ul className="list-disc space-y-2 pl-5 text-muted marker:text-faint">
          <li>
            <B>Arkaya Dokunma:</B> Ayarlar → Erişilebilirlik → Dokunma → Arkaya Dokunma → Çift Dokunma → Novera Hızlı Ekle.
          </li>
          <li>
            <B>Siri:</B> “Hey Siri, Novera Hızlı Ekle”.
          </li>
          <li>
            <B>Kilit ekranı ve Denetim Merkezi</B> (iOS 18 ve sonrası): Denetimler → Kestirme → Novera Hızlı Ekle.
          </li>
          <li>
            <B>Ana ekran:</B> kestirmede Paylaş → Ana Ekrana Ekle.
          </li>
          <li>
            <B>Apple Watch:</B> kestirme ayrıntılarında “Apple Watch&apos;ta Göster”.
          </li>
        </ul>
      </div>
      <p className="text-[13px] text-faint">Telefon kilitliyken iOS önce kilidi açmanı isteyebilir. Eylem adları iOS sürümüne göre biraz farklı olabilir.</p>
      <TokenList t={t} />
    </>
  );
}

const WIDGET_THEMES: { value: Settings["widget_theme"]; label: string }[] = [
  { value: "dark", label: "Gece" },
  { value: "black", label: "Siyah" },
  { value: "blue", label: "Mavi" },
  { value: "violet", label: "Mor" },
  { value: "green", label: "Yeşil" },
  { value: "light", label: "Açık" },
  { value: "auto", label: "Uygulamayla aynı" },
];
const WIDGET_OPEN: { value: Settings["widget_open"]; label: string; hint: string }[] = [
  { value: "app", label: "Ana ekrandaki uygulama", hint: "Novera'yı Safari'den ana ekrana eklemiş olman gerekir" },
  { value: "app_alt", label: "Ana ekrandaki uygulama (2. yöntem)", hint: "İlki hata verirse ya da hiçbir şey açmazsa bunu dene" },
  { value: "browser", label: "Safari", hint: "Her zaman çalışır, doğrudan ilgili kaydı açar" },
];

/** Widget'ın teması ve dokunma davranışı. Hesaba kaydedilir; widget bir sonraki yenilenmesinde alır. */
function WidgetOptions() {
  const { settings } = useSettings();
  if (!settings) return null;
  const swatch = (t: Settings["widget_theme"]) => {
    if (t === "auto") return `linear-gradient(135deg, ${WIDGET_PALETTES.light.bg[1]} 50%, ${WIDGET_PALETTES.dark.bg[1]} 50%)`;
    return `linear-gradient(160deg, ${WIDGET_PALETTES[t].bg.join(", ")})`;
  };
  return (
    <>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium text-muted">Widget teması</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {WIDGET_THEMES.map((o) => (
            <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] border border-line px-3 py-2 text-[13px] font-medium has-checked:border-accent-text has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-accent-text">
              <input type="radio" name="widget-theme" className="sr-only" checked={settings.widget_theme === o.value} onChange={() => void updateSettings({ widget_theme: o.value })} />
              <span aria-hidden="true" className="size-6 shrink-0 rounded-md border border-line-strong" style={{ background: swatch(o.value) }} />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium text-muted">Dokununca açılsın</legend>
        <div className="space-y-2">
          {WIDGET_OPEN.map((o) => (
            <label key={o.value} className="block cursor-pointer rounded-[10px] border border-line px-3 py-2.5 has-checked:border-accent-text has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-accent-text">
              <input type="radio" name="widget-open" className="sr-only" checked={settings.widget_open === o.value} onChange={() => void updateSettings({ widget_open: o.value })} />
              <span className="block text-[13px] font-medium">{o.label}</span>
              <span className="mt-0.5 block text-xs text-muted">{o.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

function WidgetPanel({ origin }: { origin: string }) {
  const t = useTokens("feed", "iPhone widget'ı");
  const script = t.token ? widgetScript(origin, t.token) : null;

  // Safari panoya yalnızca dokunma anında yazdırır; bu yüzden pano, anahtar beklenmeden söz (Promise) ile açılır
  function createAndCopy() {
    const text = t.create().then((token) => {
      if (!token) throw new Error("anahtar yok");
      return new Blob([widgetScript(origin, token)], { type: "text/plain" });
    });
    text.catch(() => {}); // hata create() içinde bildirildi
    try {
      navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]).then(
        () => toast("Betik kopyalandı", "success"),
        () => {}, // Aşağıdaki "Betiği kopyala" düğmesi yedek yol
      );
    } catch {
      // ClipboardItem yoksa yedek düğme kullanılır
    }
  }

  return (
    <>
      <WidgetOptions />
      <p className="border-t border-line pt-4 font-semibold">Kurulum</p>
      <Steps>
        <li>
          App Store&apos;dan ücretsiz <B>Scriptable</B> uygulamasını yükle.
        </li>
        <li>Aşağıdaki düğmeyle betiği kopyala.</li>
        <li>
          Scriptable&apos;da <B>+</B> ile yeni betik aç, yapıştır ve adını <B>Novera</B> yap. Bir kez çalıştırınca önizleme görünür.
        </li>
        <li>
          Ana ekranda boş yere basılı tut → widget ekle → <B>Scriptable</B> → boyut seç. Sonra widget&apos;a basılı tutup düzenle ve <B>Script: Novera</B> seç.
        </li>
        <li>Kilit ekranı için: kilit ekranını özelleştir → widget alanı → Scriptable → dikdörtgen ya da satır içi → Script: Novera.</li>
      </Steps>
      <CreateButton t={t} onClick={createAndCopy}>
        Anahtar oluştur ve betiği kopyala
      </CreateButton>
      {script && (
        <>
          <Warn>Betiğin içinde erişim anahtarın var; kimseyle paylaşma. Sayfadan çıkınca bu betik bir daha gösterilmez.</Warn>
          <Button className="min-h-11" onClick={() => copy(script)}>
            <Copy className="size-4" />
            Betiği kopyala
          </Button>
          <textarea readOnly aria-label="Widget betiği" value={script} rows={5} className="w-full rounded-[10px] border border-line bg-surface-2 p-3 font-mono text-xs" />
        </>
      )}
      <p className="text-[13px] text-faint">Tema, logolar ve yeni tasarımlar widget&apos;a kendiliğinden gelir. Ne sıklıkla yenileneceğine iOS karar verir; değişiklik birkaç dakika gecikebilir.</p>
      <TokenList t={t} />
    </>
  );
}

function CalendarPanel({ origin }: { origin: string }) {
  const t = useTokens("calendar", "Takvim aboneliği");
  const url = t.token ? `${origin}/api/calendar/${t.token}.ics` : null;
  return (
    <>
      <p className="text-muted">
        Tek yönlüdür: Novera → takvim. Google kendi hızında yeniler, birkaç saat sürebilir; Google&apos;da yaptığın değişiklikler Novera&apos;ya geri gelmez.
      </p>
      <CreateButton t={t}>Takvim adresi oluştur</CreateButton>
      {url && (
        <>
          <Warn>{ONCE} Adresi bilen herkes takvimini okuyabilir.</Warn>
          <CopyRow label="Takvim adresi" value={url} />
          <a href={url.replace(/^https?:/, "webcal:")} className="inline-flex min-h-11 items-center rounded-[10px] border border-line bg-surface-2 px-4 font-semibold hover:bg-surface-3">
            Apple Takvim&apos;e abone ol
          </a>
        </>
      )}
      <Steps>
        <li>
          <B>Google Takvim</B> (bilgisayarda, web): “Diğer takvimler” yanındaki <B>+</B> → <B>URL ile</B> → adresi yapıştır → Takvim ekle.
        </li>
        <li>
          <B>Apple Takvim:</B> adresi oluşturduktan sonra çıkan abone ol bağlantısına dokun ve onayla.
        </li>
      </Steps>
      <TokenList t={t} />
    </>
  );
}

function McpPanel({ origin }: { origin: string }) {
  const t = useTokens("mcp", "ChatGPT / MCP");
  return (
    <>
      <p className="text-muted">Bağlanan asistan kayıt ekleyebilir, ajandanı ve görevlerini okuyabilir, görev tamamlayabilir ve notlarında arama yapabilir.</p>
      <CopyRow label="Sunucu adresi" value={`${origin}/api/mcp`} />
      <p className="text-muted">
        <B>ChatGPT ve Claude:</B> bağlayıcı eklerken bu adresi yapıştır, kimlik doğrulama olarak <B>OAuth</B> seç. Açılan Novera ekranında izin ver; anahtar kopyalaman gerekmez.
      </p>
      <p className="text-muted">
        <B>Başlık gönderebilen istemciler:</B> anahtar oluşturup Authorization değeri olarak ekle.
      </p>
      <Warn>Anahtarı bilen herkes verilerini okuyabilir ve değiştirebilir. Anahtarı adrese yazma; eski “/api/mcp/nvr_…” adresleri artık çalışmaz, o anahtarları aşağıdan iptal et.</Warn>
      <CreateButton t={t}>Anahtar oluştur</CreateButton>
      {t.token && (
        <>
          <Warn>{ONCE}</Warn>
          <CopyRow label="Authorization değeri" value={`Bearer ${t.token}`} />
        </>
      )}
      <TokenList t={t} />
    </>
  );
}

function TvPanel({ origin }: { origin: string }) {
  const t = useTokens("feed", "Televizyon");
  return (
    <>
      <p className="text-muted">Televizyon uygulaman bu adresten sıradaki etkinliği, bugünün ve yaklaşan günlerin ajandasını ve açık görevleri (bugün, gecikmiş, tarihsiz) okur. Yalnızca okuma yapar.</p>
      <CopyRow label="Adres (URL)" value={`${origin}/api/feed`} />
      <CreateButton t={t}>Anahtar oluştur</CreateButton>
      {t.token && (
        <>
          <Warn>{ONCE}</Warn>
          <CopyRow label="Authorization değeri" value={`Bearer ${t.token}`} />
        </>
      )}
      <TokenList t={t} />
    </>
  );
}

export default function IntegrationsPage() {
  const origin = useOrigin();
  return (
    <div className="max-w-2xl">
      <Link href="/ayarlar" className="mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 pr-3 text-sm font-medium text-muted hover:text-text">
        <ChevronLeft className="size-4" />
        Ayarlar
      </Link>
      <PageHeader title="Entegrasyonlar" subtitle="İhtiyacın olanı aç; her biri kendi anahtarıyla çalışır." />
      <div className="space-y-3">
        <Integration icon={<MicIcon />} title="iPhone hızlı sesli kayıt" summary="Kestirmeler ile söyle, kaydedilsin">
          <ShortcutPanel origin={origin} />
        </Integration>
        <Integration icon={<LayoutGrid />} title="iPhone widget'ı" summary="Scriptable ile ana ekran ve kilit ekranı">
          <WidgetPanel origin={origin} />
        </Integration>
        <Integration icon={<AgendaIcon />} title="Takvim aboneliği" summary="Google Takvim ve Apple Takvim">
          <CalendarPanel origin={origin} />
        </Integration>
        <Integration icon={<Bot />} title="ChatGPT ve diğer MCP istemcileri" summary="Asistanın Novera'yı kullansın">
          <McpPanel origin={origin} />
        </Integration>
        <Integration icon={<Tv />} title="Televizyon" summary="Ajandayı televizyonda göster">
          <TvPanel origin={origin} />
        </Integration>
      </div>
    </div>
  );
}
