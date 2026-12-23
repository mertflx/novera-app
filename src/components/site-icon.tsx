"use client";

import { useEffect, useState } from "react";

/** Yeni ya da düzenlenen kayıt sunucuya henüz yazılmamış olabilir: kısa aralıklarla yeniden dene */
const RETRY_MS = [1500, 4000];

/** Sitenin ikonu; yüklenene kadar, bulunamazsa ya da adres yoksa adın ilk harfi. Adres değişince sıfırlanması için key={src} ver. */
export function SiteIcon({ title, src }: { title: string; src: string | null }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!failed || attempt >= RETRY_MS.length) return;
    const timer = setTimeout(() => {
      setFailed(false);
      setAttempt(attempt + 1);
    }, RETRY_MS[attempt]);
    return () => clearTimeout(timer);
  }, [failed, attempt]);

  return (
    // Saydam ve koyu ikonlar (ör. GitHub) koyu temada kaybolmasın diye yüklenen ikonun zemini beyazdır
    <span aria-hidden className={`relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl text-sm font-semibold text-muted ${loaded ? "bg-white" : "bg-surface-2"}`}>
      {!loaded && [...title.trim()][0]?.toLocaleUpperCase("tr-TR")}
      {src && !failed && (
        // Oturum çerezi gereken kendi ucumuz: next/image iyileştiricisi çerez göndermez
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 size-full object-contain ${loaded ? "" : "opacity-0"}`}
        />
      )}
    </span>
  );
}
