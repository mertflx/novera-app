import { redirect } from "next/navigation";

/** Notlar artık görevlerle aynı panelde; eski bağlantılar, PWA kısayolu ve bildirimler için yönlendirme. */
export default async function NotesRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { proje } = await searchParams;
  const qs = new URLSearchParams({ sekme: "notlar" });
  if (typeof proje === "string" && proje) qs.set("proje", proje);
  redirect(`/gorevler?${qs.toString()}`);
}
