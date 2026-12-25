"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

const ERRORS: Record<string, string> = {
  too_many_tokens: "En fazla 20 anahtar olabilir. Ayarlar → Entegrasyonlar bölümünden kullanmadıklarını iptal et.",
  unauthorized: "Oturumun kapanmış. Sayfayı yenileyip tekrar giriş yap.",
};

export function ConsentForm({ params, cancelUrl }: { params: Record<string, string | string[] | undefined>; cancelUrl: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form gönderimi yerine fetch: CSP'deki form-action 'self' başka siteye yönlenen formu engeller
  async function approve() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/oauth/onay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) });
      const body = (await res.json()) as { redirect?: string; error?: string };
      if (body.redirect) {
        window.location.assign(body.redirect);
        return;
      }
      setError(ERRORS[body.error ?? ""] ?? "Bağlantı kurulamadı. Tekrar dene.");
    } catch {
      setError("Sunucuya ulaşılamadı. Tekrar dene.");
    }
    setBusy(false);
  }

  return (
    <>
      {error && <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-[13px] text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button className="min-h-11 flex-1" disabled={busy} onClick={() => window.location.assign(cancelUrl)}>Vazgeç</Button>
        <Button variant="primary" className="min-h-11 flex-1" disabled={busy} onClick={() => void approve()}>{busy ? "Bağlanıyor…" : "İzin ver"}</Button>
      </div>
    </>
  );
}
