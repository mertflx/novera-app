// Otomatik kategori: projesi belli olmayan kayda uygun projeyi bulur, yoksa hazır listeden yenisini önerir.
// Sıra: kullanıcının projeleri → ders programı → hazır liste → (isteğe bağlı) Gemini (categorize.ts). Kategori, projects satırıdır;
// ilk gerektiğinde veritabanı oluşturur (api_capture, values.category). Liste sabittir ki benzer adlı kategoriler çoğalmasın.
import { fold, hasPhrase, matchProject, words } from "./parse.ts";
import type { CaptureContext, Draft, NewCategory } from "./types";

type Projects = CaptureContext["projects"];
/** Var olan proje ya da oluşturulacak kategori */
export type Placement = Pick<Draft, "project_id" | "category">;

/** aliases: kullanıcının aynı işi gören projesi varsa (ör. Üniversite) yenisi açılmaz, o kullanılır */
// 4+ harfli kökler her eki kabul eder: "kira" kirazla, "burs" Bursa'yla eşleşir. Böyle kökler çekimli ya da iki kelimeli yazılır.
export const CATEGORIES: (NewCategory & { aliases: string[] })[] = [
  {
    name: "Ders", color: "#60A5FA", aliases: ["dersler", "üniversite", "okul"],
    keywords: ["ders", "sınav", "vize", "final", "bütünleme", "ödev", "quiz", "hoca", "laboratuvar", "üniversite", "okul", "slayt", "tez", "ders notu", "kampüs", "yurt başvurusu"],
  },
  {
    name: "Alışveriş", color: "#34D399", aliases: ["market"],
    keywords: ["alışveriş", "markete", "marketten", "sipariş", "ekmek", "süt", "yumurta", "peynir", "meyve", "sebze", "deterjan", "şampuan", "su al", "kahve al"],
  },
  {
    name: "Sağlık", color: "#F87171", aliases: ["spor", "sağlık ve spor"],
    keywords: ["sağlık", "doktor", "dişçi", "diş hekimi", "hastane", "eczane", "ilaç", "muayene", "tahlil", "reçete", "vitamin", "spor salonu", "antrenman", "koşuya", "diyet"],
  },
  {
    name: "Finans", color: "#FBBF24", aliases: ["para", "ödemeler", "faturalar"],
    keywords: ["fatura", "kirayı", "ev kirası", "kira öde", "banka", "kredi kartı", "borç", "havale", "vergi", "aidat", "bütçe", "burs başvurusu", "bursu", "kyk", "maaş", "abonelik", "iban"],
  },
  {
    name: "Kariyer", color: "#22D3EE", aliases: ["iş", "staj"],
    keywords: ["staj", "erasmus", "mülakat", "özgeçmiş", "cv", "linkedin", "iş başvurusu", "iş ilanı", "sertifika", "portfolyo", "hackathon", "burs mülakatı"],
  },
  {
    name: "Ev", color: "#FB923C", aliases: ["ev işleri"],
    keywords: ["çamaşır", "bulaşık", "ütü", "süpür", "temizlik", "evi temizle", "odayı topla", "çöp", "tamirci", "tesisatçı", "yemek yap"],
  },
  {
    name: "Kişisel", color: "#F472B6", aliases: ["özel"],
    keywords: ["kişisel", "annem", "babam", "kardeşim", "ailem", "aile", "arkadaş", "doğum günü", "hediye", "berber", "kuaför", "tatil", "bilet", "sinema", "konser bileti", "konsere", "pasaport", "kimlik", "ehliyet", "kitap oku", "günlük yaz"],
  },
];

const same = (a: string, b: string) => fold(a.trim()) === fold(b.trim());

/** Ad ya da takma adla var olan projeyi, yoksa oluşturulacak kategoriyi verir. */
export function place(name: string, projects: Projects): Placement | null {
  const own = projects.find((p) => same(p.name, name));
  if (own) return { project_id: own.id };
  const c = CATEGORIES.find((x) => same(x.name, name));
  if (!c) return null;
  const alias = projects.find((p) => c.aliases.some((a) => same(a, p.name)));
  return alias ? { project_id: alias.id } : { project_id: null, category: { name: c.name, color: c.color, keywords: c.keywords } };
}

const MINOR = new Set(["ve", "ile", "ya", "da", "de", "i", "ii", "iii", "iv", "v"]);

/** Ders programındaki bir dersin adı, ilk iki kelimesi ya da kısaltması geçiyor mu: "Genel Fizik Laboratuvarı" ~ "gfl" */
function mentionsLesson(text: string, lessons: string[]): boolean {
  const tokens = words(fold(text));
  return lessons.some((title) => {
    const parts = words(fold(title.replace(/\(.*?\)/g, " "))).filter((w) => !MINOR.has(w) && !/\d/.test(w));
    const initials = parts.map((w) => w[0]).join("");
    const short = parts.slice(0, 2).join(" ");
    return (short.length >= 5 && hasPhrase(tokens, short)) || (initials.length >= 3 && tokens.includes(initials));
  });
}

/** Ağ kullanmadan kategori; bulunamazsa null */
export function localCategory(text: string, projects: Projects, lessons: string[] = []): Placement | null {
  const own = matchProject(text, projects);
  if (own) return { project_id: own };
  if (mentionsLesson(text, lessons)) return place("Ders", projects);
  const name = matchProject(text, CATEGORIES.map((c) => ({ id: c.name, name: c.name, keywords: c.keywords })));
  return name ? place(name, projects) : null;
}
