"use client";

import { ShieldCheck } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { LogoMark } from "@/components/logo";
import { Button, Field, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";

/** Girişten sonra gidilecek yer. Dışarı yönlendirmeye kapalı: yalnızca OAuth onay ekranı kabul edilir. */
function afterLogin() {
  const next = new URLSearchParams(window.location.search).get("devam");
  return next?.startsWith("/baglan?") ? next : "/";
}

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "signup" | "recovery">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const recoveryPending = useRef(false);

  function changeMode(next: typeof mode) {
    setMode(next);
    setPassword("");
    setMessage(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || recoveryPending.current) return;
    setBusy(true);
    setMessage(null);
    const auth = supabase().auth;
    if (mode === "recovery") {
      recoveryPending.current = true;
      const failed = { text: "Sıfırlama isteği gönderilemedi. Biraz sonra tekrar dene.", ok: false };
      try {
        const { error } = await auth.resetPasswordForEmail(email.trim(), {
          redirectTo: new URL("/sifre-yenile/dogrula", window.location.origin).href,
        });
        if (error?.code === "over_email_send_rate_limit") {
          setMessage({ text: "E-posta gönderim sınırına ulaşıldı. Bir saate kadar bekleyip tekrar dene.", ok: false });
        } else if (error?.status === 429) {
          setMessage({ text: "Çok fazla istek gönderildi. Birkaç dakika bekleyip tekrar dene.", ok: false });
        } else if (error) {
          setMessage(failed);
        } else {
          setMessage({ text: "Bu adresle kayıtlı bir hesap varsa sıfırlama bağlantısı gönderildi. Bağlantıyı bu tarayıcıda aç.", ok: true });
        }
      } catch {
        setMessage(failed);
      } finally {
        recoveryPending.current = false;
        setBusy(false);
      }
      return;
    }
    if (mode === "login") {
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) {
        // Hangi alanın yanlış olduğunu bilerek söylemiyoruz.
        setMessage({ text: error.message.includes("confirmed") ? "E-postanı henüz onaylamadın. Gelen kutunu kontrol et." : "E-posta veya şifre hatalı.", ok: false });
        setBusy(false);
        return;
      }
      window.location.href = afterLogin();
      return;
    }
    if (password.length < 12) {
      setMessage({ text: "Şifre en az 12 karakter olmalı.", ok: false });
      setBusy(false);
      return;
    }
    const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
    if (error) {
      setMessage({ text: "Hesap oluşturulamadı. Bu Novera zaten bir sahibe bağlı olabilir.", ok: false });
    } else if (data.session) {
      window.location.href = "/";
      return;
    } else {
      setMessage({ text: "Onay bağlantısı e-postana gönderildi. Onayladıktan sonra giriş yap.", ok: true });
      setMode("login");
    }
    setBusy(false);
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      {/* Geniş ekranda marka yüzü: sabah göğü üstünde Kapı */}
      <div aria-hidden="true" className="relative hidden items-end justify-center overflow-hidden bg-[#c9dcff] [--brand:#1437b8] lg:flex">
        <LogoMark className="door-rise -mb-[7%] h-[78%] w-auto" decorative />
      </div>
      <div className="flex items-center justify-center px-5 py-10">
        <div className="stagger w-full max-w-sm">
          <div className="mb-8 flex flex-col items-center gap-4 text-center">
            <LogoMark className="door-rise h-16 w-auto lg:hidden" />
            <div>
              <h1 className="font-display text-[34px] leading-tight font-bold tracking-[-0.04em]">Novera</h1>
              <p className="mt-1.5 text-sm text-muted">Tek alan. Net odak.</p>
            </div>
          </div>

          <form onSubmit={submit} className="space-y-4 rounded-3xl border border-line bg-surface p-6">
            <Field label="E-posta">
              <Input type="email" required autoComplete="email" inputMode="email" value={email} disabled={mode === "recovery" && busy} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {mode !== "recovery" && (
              <Field label="Şifre" hint={mode === "signup" ? "En az 12 karakter. Başka yerde kullanmadığın bir şifre seç." : undefined}>
                <Input
                  type="password"
                  required
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            )}
            {mode === "login" && (
              <button type="button" disabled={busy} onClick={() => changeMode("recovery")} className="block text-[13px] font-medium text-accent-text hover:underline">
                Şifremi unuttum
              </button>
            )}
            {message && (
              <p role="alert" className={`rounded-[10px] px-3 py-2.5 text-[13px] ${message.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
                {message.text}
              </p>
            )}
            <Button type="submit" variant="primary" disabled={busy} className="w-full">
              {busy ? "Bekle…" : { login: "Giriş yap", signup: "Hesabı oluştur", recovery: "Sıfırlama bağlantısı gönder" }[mode]}
            </Button>
          </form>

          <button
            type="button"
            disabled={busy}
            onClick={() => changeMode(mode === "login" ? "signup" : "login")}
            className="mx-auto mt-4 block text-[13px] text-muted hover:text-text"
          >
            {mode === "login" ? "İlk kurulum mu? Sahip hesabını oluştur" : "Giriş ekranına dön"}
          </button>

          <p className="mt-8 flex items-center justify-center gap-2 text-xs text-faint">
            <ShieldCheck className="size-3.5" />
            Bu uygulama tek bir kişiye özeldir.
          </p>
      </div>
      </div>
    </main>
  );
}
