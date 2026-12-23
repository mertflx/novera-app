// Logosu olmayan projenin simgesi adından bulunur: "Alışveriş" → sepet, "Kariyer" → çanta.
// Sitedeki ikonlar (ui.tsx) ve iPhone widget'ı aynı eşlemeyi kullanır.
import { CATEGORIES } from "./capture/categories.ts";
import { fold } from "./capture/parse.ts";

export type ProjectSymbol = "lesson" | "shopping" | "health" | "finance" | "career" | "home" | "personal";

const SYMBOLS: Record<string, ProjectSymbol> = {
  Ders: "lesson",
  Alışveriş: "shopping",
  Sağlık: "health",
  Finans: "finance",
  Kariyer: "career",
  Ev: "home",
  Kişisel: "personal",
};

const BY_NAME = new Map(CATEGORIES.flatMap((c) => [c.name, ...c.aliases].map((n) => [fold(n), SYMBOLS[c.name]] as const)));

/** Projenin adı bilinen bir kategori (ya da takma adı) ise simgesi, değilse null. */
export const projectSymbol = (name: string): ProjectSymbol | null => BY_NAME.get(fold(name.trim())) ?? null;
