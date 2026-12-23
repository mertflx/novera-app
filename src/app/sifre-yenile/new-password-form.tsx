"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Field, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";

export function NewPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    if (password.length < 12 || password !== fields.get("confirmation")) {
      setError(password.length < 12 ? "Şifre en az 12 karakter olmalı." : "Şifreler eşleşmiyor.");
      return;
    }

    setBusy(true);
    setError("");
    const { error } = await supabase().auth.updateUser({ password });
    setBusy(false);
    if (error) {
      setError(error.code === "same_password"
        ? "Önceki şifrenden farklı bir şifre seç."
        : "Şifre değiştirilemedi. Tekrar dene veya yeni bir sıfırlama bağlantısı iste.");
      return;
    }
    setSaved(true);
  }

  const card = "space-y-4 rounded-3xl border border-line bg-surface p-6";
  if (saved) {
    return (
      <div className={card}>
        <p role="status" className="text-sm text-success">Şifren güncellendi.</p>
        <Link href="/" className="text-sm font-medium text-accent-text hover:underline">Novera’ya devam et</Link>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={submit} className={card}>
      <Field label="Yeni şifre" hint="En az 12 karakter.">
        <Input name="password" type="password" autoComplete="new-password" required minLength={12} />
      </Field>
      <Field label="Yeni şifreyi tekrar yaz">
        <Input name="confirmation" type="password" autoComplete="new-password" required minLength={12} />
      </Field>
      {error && <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-[13px] text-danger">{error}</p>}
      <Button type="submit" variant="primary" disabled={busy} className="w-full">{busy ? "Bekle…" : "Şifreyi güncelle"}</Button>
    </form>
  );
}
