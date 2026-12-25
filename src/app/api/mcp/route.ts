import type { SupabaseClient } from "@supabase/supabase-js";
import { buildFeed, completeTask, rpc, runCapture, type FeedData, type FeedTask } from "@/lib/capture/engine";
import type { CaptureResult } from "@/lib/capture/types";
import { isFund } from "@/lib/holding-import";
import { dbMessage, InputError, MANAGE_TOOLS, parseWrite, SPECS } from "@/lib/mcp/manage";
import { birthdaysView, eventsView, examsView, giftsView, linksView, portfolioView, projectLines, scheduleView, subscriptionsView, type ManageData, type ShelfData, type View } from "@/lib/mcp/views";
import { fetchQuotes } from "@/lib/quotes-server";
import { foreignCurrencies, rateSymbol } from "@/lib/subscriptions";
import { oauthSecret, publicOrigin } from "@/lib/oauth";
import { bearer, tokenClient } from "@/lib/supabase/token";

// Durumsuz MCP sunucusu (Streamable HTTP, yalnızca JSON yanıt). Anahtar yalnızca Authorization başlığından
// okunur; adreste taşınmaz, çünkü adresler sunucu kayıtlarına yazılır. ChatGPT ve Claude anahtarı OAuth ile alır (lib/oauth.ts).

const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const ORIGINS = ["https://chatgpt.com", "https://chat.openai.com", "https://claude.ai"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const str = (description: string, maxLength: number) => ({ type: "string", description, minLength: 1, maxLength });
const schema = (properties: Obj = {}, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const read = { readOnlyHint: true };
const write = { readOnlyHint: false, destructiveHint: false };

const TOOLS = [
  {
    name: "novera_ekle",
    description: "Türkçe serbest metinden görev, etkinlik, hatırlatma ya da not ekler; 'X'i tamamladım' ve 'X'i yarına ertele' gibi cümleleri de işler.",
    inputSchema: schema({ metin: str("Kullanıcının cümlesi, ör. 'Yarın 3 komite toplantısı'", 2000) }, ["metin"]),
    annotations: write,
  },
  {
    name: "novera_ajanda",
    description: "Bugünden başlayarak etkinlik, görev, ders, sınav ve doğum günlerini listeler.",
    inputSchema: schema({ gun: { type: "integer", description: "Kaç günlük (varsayılan 7)", minimum: 1, maximum: 60 } }),
    annotations: read,
  },
  { name: "novera_gorevler", description: "Açık görevleri kimlikleriyle listeler.", inputSchema: schema(), annotations: read },
  {
    name: "novera_tamamla",
    description: "Kimliği verilen görevi tamamlandı olarak işaretler (kimlik için novera_gorevler).",
    inputSchema: schema({ id: str("Görev kimliği (uuid)", 36) }, ["id"]),
    annotations: write,
  },
  {
    name: "novera_not_ara",
    description: "Notlarda arama yapar; sorgu boşsa son notları döndürür.",
    inputSchema: schema({ sorgu: { type: "string", description: "Aranacak ifade", maxLength: 200 } }),
    annotations: read,
  },
  {
    name: "novera_geri_al",
    description: "Ekleme ya da tamamlama işlemini, dönen key ile geri alır.",
    inputSchema: schema({ key: str("İşlem anahtarı (uuid)", 36) }, ["key"]),
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
];

/** api_manage_read verisinden beslenen listeleme araçları */
const LISTS: Record<string, { description: string; view: (data: ManageData, now: Date) => View | Promise<View> }> = {
  novera_portfoy: {
    description: "Portföydeki hisse ve fonları canlı fiyat, değer, günlük ve haftalık değişim, maliyete göre kâr/zarar ve para birimi başına toplamlarla listeler (fiyatlar gecikmeli olabilir; fonlar canlı değildir). Yalnızca bilgi; alım satım yapılmaz.",
    async view({ holdings }) {
      const symbols = [...new Set(holdings.filter((h) => !isFund(h.symbol)).map((h) => h.symbol))].slice(0, 60);
      return portfolioView(holdings, Object.fromEntries((await fetchQuotes(symbols)).map((q) => [q.symbol, q])));
    },
  },
  novera_dogum_gunleri: {
    description: "Tüm doğum günlerini en yakından uzağa, kimlikleriyle listeler.",
    view: (d, now) => birthdaysView(d.birthdays, now, d.timezone),
  },
  novera_ders_programi: {
    description: "Haftalık ders programlarını ve derslerini kimlikleriyle listeler.",
    view: (d) => scheduleView(d.schedules),
  },
  novera_sinavlar: {
    description: "Sınavları (son 6 ay ve sonrası) tarih sırasıyla, kimlikleriyle listeler.",
    view: (d, now) => examsView(d.exams, now, d.timezone),
  },
  novera_etkinlikler: {
    description: "Takvim etkinliklerini (son 30 gün ve sonrası) kimlikleriyle, ayrıca projeleri proje_id ile listeler. Etkinlik düzenlemeden önce kullan; genel bakış için novera_ajanda.",
    view: (d) => eventsView(d),
  },
};

/** api_shelf_read verisinden beslenen listeleme araçları */
const SHELF: Record<string, { description: string; view: (data: ShelfData, now: Date) => View | Promise<View> }> = {
  novera_proje_linkleri: {
    description: "Projelerim sayfasındaki proje linklerini (uygulama, düzenleme sayfası vb. adresler) kimlikleriyle listeler. Kullanıcı bir projesinin adresini sorduğunda kullan.",
    view: linksView,
  },
  novera_hediye_fikirleri: {
    description: "Hediye fikirlerini link ve son bilinen fiyatla, kimlikleriyle listeler. Özel bilgidir: yalnızca kullanıcı hediyeleri sorduğunda kullan.",
    view: giftsView,
  },
  novera_abonelikler: {
    description: "Abonelikleri fiyat, dönem, sıradaki yenilenme tarihi ve TL toplamlarıyla (aylık, yıllık, 30 gün), kimlikleriyle listeler.",
    async view(data, now) {
      const symbols = foreignCurrencies(data.subscriptions.filter((s) => s.active)).map(rateSymbol);
      const rates = Object.fromEntries((await fetchQuotes(symbols)).map((q) => [q.symbol.slice(0, 3), q.price]));
      return subscriptionsView(data, now, rates);
    },
  },
};
const SHELF_TABLES = ["project_links", "gift_ideas", "subscriptions"];

TOOLS.push(
  ...Object.entries({ ...LISTS, ...SHELF }).map(([name, { description }]) => ({ name, description, inputSchema: schema(), annotations: read })),
  {
    name: "novera_notlar",
    description: "Notları kimlikleri ve içeriklerinin başıyla, ayrıca projeleri proje_id ile listeler. Not güncellemeden ya da silmeden önce kullan.",
    inputSchema: schema({ sorgu: { type: "string", description: "Aranacak ifade", maxLength: 200 } }),
    annotations: read,
  },
  ...MANAGE_TOOLS,
);

const manageRead = (db: SupabaseClient, token: string) => rpc<ManageData>(db, "api_manage_read", { p_token: token });

class BadParams extends Error {}

const reply = (text: string, structuredContent: Obj, isError = false) => ({ content: [{ type: "text", text }], structuredContent, ...(isError && { isError }) });

function captureReply(r: CaptureResult) {
  const lines = [r.message, ...(r.choices ?? []).map((c) => `- ${c.title}${c.when ? ` · ${c.when}` : ""} (id: ${c.id})`)];
  if (r.key) lines.push(`key: ${r.key}`);
  return reply(lines.join("\n"), r);
}

const feed = async (db: SupabaseClient, token: string, days: number) => buildFeed(await rpc<FeedData>(db, "api_feed", { p_token: token }), new Date(), days);

const taskLine = (t: FeedTask) => `- ${t.title}${t.when ? ` · ${t.when}` : ""}${t.project ? ` · ${t.project.name}` : ""} (id: ${t.id})`;

async function callTool(db: SupabaseClient, token: string, name: unknown, args: Obj) {
  const need = (value: unknown, ok: boolean) => {
    if (!ok) throw new BadParams("Geçersiz parametre.");
    return value as string;
  };
  switch (name) {
    case "novera_ekle": {
      const text = need(args.metin, typeof args.metin === "string" && args.metin.trim().length > 0 && args.metin.length <= 2000).trim();
      return () => runCapture(db, token, { text, source: "mcp" }).then(captureReply);
    }
    case "novera_ajanda": {
      const days = args.gun ?? 7;
      need(days, Number.isInteger(days) && (days as number) >= 1 && (days as number) <= 60);
      return async () => {
        const { agenda } = await feed(db, token, days as number);
        const items = agenda.slice(0, 200);
        const text = items.map((i) => `- ${i.when} · ${i.title} [${i.kind}]${i.location ? ` · ${i.location}` : ""}`).join("\n");
        return reply(text || "Ajanda boş.", { items });
      };
    }
    case "novera_gorevler":
      return async () => {
        const { tasks } = await feed(db, token, 1);
        const groups = [["Geciken", tasks.overdue], ["Bugün", tasks.today], ["İleri tarihli", tasks.later], ["Tarihsiz", tasks.undated]] as const;
        const text = groups.filter(([, list]) => list.length).map(([title, list]) => `${title}:\n${list.slice(0, 50).map(taskLine).join("\n")}`).join("\n\n");
        return reply(text || "Açık görev yok.", { overdue: tasks.overdue.slice(0, 50), today: tasks.today.slice(0, 50), later: tasks.later.slice(0, 50), undated: tasks.undated.slice(0, 50) });
      };
    case "novera_tamamla": {
      const id = need(args.id, typeof args.id === "string" && UUID.test(args.id));
      return () => completeTask(db, token, id).then(captureReply);
    }
    case "novera_not_ara": {
      const query = args.sorgu ?? "";
      need(query, typeof query === "string" && query.length <= 200);
      return async () => {
        const notes = await rpc<{ title: string; content: string }[]>(db, "api_notes", { p_token: token, p_query: query });
        return reply(notes.map((n) => [n.title, n.content].filter(Boolean).join("\n")).join("\n\n---\n\n") || "Not bulunamadı.", { notes });
      };
    }
    case "novera_geri_al": {
      const key = need(args.key, typeof args.key === "string" && UUID.test(args.key));
      return async () => {
        const ok = await rpc<boolean>(db, "api_undo", { p_token: token, p_key: key });
        return reply(ok ? "Geri alındı." : "Geri alınacak işlem bulunamadı.", { ok }, !ok);
      };
    }
    case "novera_notlar": {
      const query = args.sorgu ?? "";
      need(query, typeof query === "string" && query.length <= 200);
      return async () => {
        const [notes, { projects }] = await Promise.all([
          rpc<{ id: string; title: string; content: string }[]>(db, "api_notes", { p_token: token, p_query: query }),
          manageRead(db, token),
        ]);
        const text = notes.map((n) => `- ${n.title || n.content.slice(0, 60)} (id: ${n.id})${n.title && n.content ? `\n  ${n.content.slice(0, 200)}` : ""}`).join("\n");
        return reply((text || "Not bulunamadı.") + projectLines(projects), { notes, projects });
      };
    }
    default:
      if (typeof name === "string" && Object.hasOwn(LISTS, name)) {
        return async () => {
          const view = await LISTS[name].view(await manageRead(db, token), new Date());
          return reply(view.text, view.data);
        };
      }
      if (typeof name === "string" && Object.hasOwn(SHELF, name)) {
        return async () => {
          const view = await SHELF[name].view(await rpc<ShelfData>(db, "api_shelf_read", { p_token: token }), new Date());
          return reply(view.text, view.data);
        };
      }
      if (typeof name === "string" && Object.hasOwn(SPECS, name)) return manage(db, token, name, args);
      throw new BadParams("Bilinmeyen araç.");
  }
}

/** *_duzenle araçları. Girdi ve veritabanı hataları, modelin düzeltebilmesi için isError sonucu olarak döner. */
function manage(db: SupabaseClient, token: string, name: string, args: Obj) {
  let change: ReturnType<typeof parseWrite>;
  try {
    change = parseWrite(name, args);
  } catch (e) {
    if (!(e instanceof InputError)) throw e;
    return async () => reply(e.message, {}, true);
  }
  return async () => {
    try {
      // Saat dilimi yalnızca tarih/saat çevirisi gereken tablolarda okunur
      const tz = change.op !== "delete" && (change.table === "events" || change.table === "tasks") ? (await manageRead(db, token)).timezone : "UTC";
      const result = await rpc<{ row: Obj | null; previous: Obj | null }>(db, SHELF_TABLES.includes(change.table) ? "api_shelf_write" : "api_manage_write", {
        p_token: token, p_table: change.table, p_op: change.op, p_id: change.id, p_values: change.values(tz),
      });
      const done = { insert: "Eklendi", update: "Güncellendi", delete: "Silindi" }[change.op];
      // Eski hâl de yazılır: yanlış işlem bu değerlerle geri alınabilir
      const lines = [`${done}.`, result.row && `Kayıt: ${brief(result.row)}`, result.previous && `Önceki: ${brief(result.previous)}`];
      return reply(lines.filter(Boolean).join("\n"), result);
    } catch (e) {
      return reply(dbMessage(e), {}, true);
    }
  };
}

const brief = (row: Obj) => JSON.stringify(row, (_key, v) => (typeof v === "string" && v.length > 300 ? `${v.slice(0, 300)}…` : v));

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

/** Tek JSON-RPC iletisi; bildirim ya da istemci yanıtıysa null */
async function handle(db: SupabaseClient, token: string, msg: unknown) {
  if (!isObj(msg) || msg.jsonrpc !== "2.0") return rpcError(null, -32600, "Geçersiz istek.");
  const { id, method } = msg;
  if (typeof method !== "string") return "result" in msg || "error" in msg ? null : rpcError(id ?? null, -32600, "Geçersiz istek.");
  if (id === undefined) return null;
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const params = isObj(msg.params) ? msg.params : {};

  switch (method) {
    case "initialize":
      return ok({
        protocolVersion: VERSIONS.includes(params.protocolVersion as string) ? params.protocolVersion : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "novera", title: "Novera", version: "1.3.0" },
        instructions:
          "Novera kişisel asistanı: ajanda, görevler, notlar, etkinlikler, ders programı, sınavlar, doğum günleri, portföy kaydı, proje linkleri, hediye fikirleri ve abonelikler. " +
          "Serbest cümleyle görev, etkinlik ya da not eklemek için cümleyi olduğu gibi novera_ekle'ye ver; belirli alanları eklemek, değiştirmek ya da silmek için *_duzenle araçlarını kullan. " +
          "Hediye fikirlerini nota değil novera_hediye_duzenle'ye, proje adreslerini novera_proje_linki_duzenle'ye, abonelikleri nota ya da göreve değil novera_abonelik_duzenle'ye yaz. " +
          "Kimlikleri önce listeleme araçlarından al, uydurma. Silmeden önce kullanıcının neyi kastettiğinden emin ol. " +
          "Portföy ve abonelik araçları yalnızca kayıt tutar; alım satım, ödeme ya da iptal yapılamaz.",
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      let run;
      try {
        if (params.arguments !== undefined && !isObj(params.arguments)) throw new BadParams("Geçersiz parametre.");
        run = await callTool(db, token, params.name, (params.arguments as Obj | undefined) ?? {});
      } catch (e) {
        if (e instanceof BadParams) return rpcError(id, -32602, e.message);
        throw e;
      }
      try {
        return ok(await run());
      } catch {
        return ok(reply("İşlem yapılamadı, tekrar dene.", {}, true));
      }
    }
    default:
      return rpcError(id, -32601, "Bilinmeyen yöntem.");
  }
}

const fail = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE });

/** 401: OAuth bilen istemci, başlıktaki adresten yetki sunucusunu bulur. */
function unauthorized(request: Request) {
  const response = fail("Erişim anahtarı geçersiz.", 401);
  const metadata = oauthSecret() ? ` resource_metadata="${publicOrigin(request)}/.well-known/oauth-protected-resource/api/mcp"` : "";
  response.headers.set("WWW-Authenticate", `Bearer${metadata}`);
  return response;
}

/** Tarayıcıdan gelen yabancı kaynaklar reddedilir; Origin yoksa sunucu istemcisidir. */
function originAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || ORIGINS.includes(origin)) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  return URL.canParse(origin) && new URL(origin).host === host;
}

export async function POST(request: Request) {
  if (!originAllowed(request)) return fail("İzin verilmeyen kaynak.", 403);
  const token = bearer(request);
  if (!token) return unauthorized(request);

  const db = tokenClient();
  // api_notes yalnızca MCP anahtarını kabul eder; eşleşmeyen sorguyla her istekte yetki denetlenir
  const { error } = await db.rpc("api_notes", { p_token: token, p_query: "\u0001yetki-denetimi" });
  if (error) return error.code === "28000" ? unauthorized(request) : fail("Sunucuya ulaşılamadı.", 500);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(rpcError(null, -32700, "JSON çözümlenemedi."), { status: 400, headers: NO_STORE });
  }
  const batch = Array.isArray(body);
  if (batch && ((body as unknown[]).length === 0 || (body as unknown[]).length > 20)) {
    return Response.json(rpcError(null, -32600, "Geçersiz istek."), { status: 400, headers: NO_STORE });
  }
  const answers = [];
  for (const msg of batch ? (body as unknown[]) : [body]) {
    const answer = await handle(db, token, msg);
    if (answer) answers.push(answer);
  }
  if (!answers.length) return new Response(null, { status: 202, headers: NO_STORE });
  return Response.json(batch ? answers : answers[0], { headers: NO_STORE });
}

const notAllowed = () => new Response(null, { status: 405, headers: { ...NO_STORE, Allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
