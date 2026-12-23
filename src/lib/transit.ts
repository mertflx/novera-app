// Okul günlerinde tek dokunuşla otobüs bakmak için Moovit bağlantısı.
// Başlangıç verilmez: Moovit yolculuğu o anki konumdan başlatır (konum Novera'ya hiç gelmez).

type Place = { name: string; latitude: number; longitude: number };

/** Okulun yeri .env.local'daki NEXT_PUBLIC_SCHOOL_* değerlerinden gelir; tanımlı değilse null (otobüs düğmesi görünmez). */
export const SCHOOL: Place | null = readSchool();

function readSchool(): Place | null {
  const name = process.env.NEXT_PUBLIC_SCHOOL_NAME?.trim();
  const latitude = Number.parseFloat(process.env.NEXT_PUBLIC_SCHOOL_LATITUDE ?? "");
  const longitude = Number.parseFloat(process.env.NEXT_PUBLIC_SCHOOL_LONGITUDE ?? "");
  return name && Number.isFinite(latitude) && Number.isFinite(longitude) ? { name, latitude, longitude } : null;
}

/** Moovit uygulamasını doğrudan yol tarifi ekranında açar. */
export function moovitAppUrl(dest: Place) {
  const q = new URLSearchParams({
    dest_lat: String(dest.latitude),
    dest_lon: String(dest.longitude),
    dest_name: dest.name,
    auto_run: "true",
    partner_id: "novera",
  });
  return `moovit://directions?${q}`;
}

/** Uygulama yüklü değilse açılan web sürümü. */
export function moovitWebUrl(dest: Place) {
  const q = new URLSearchParams({ to: dest.name, tll: `${dest.latitude}_${dest.longitude}`, lang: "tr" });
  return `https://moovitapp.com/?${q}`;
}

/** Önce uygulamayı dener; kısa sürede uygulamaya geçilmediyse web sürümünü açar. */
export function openMoovit(dest: Place) {
  const timer = setTimeout(() => {
    if (document.visibilityState === "visible") window.location.href = moovitWebUrl(dest);
  }, 1600);
  const cancel = () => clearTimeout(timer);
  document.addEventListener("visibilitychange", cancel, { once: true });
  window.addEventListener("pagehide", cancel, { once: true });
  window.location.href = moovitAppUrl(dest);
}
