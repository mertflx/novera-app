import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { supabaseServer } from "@/lib/supabase/server";
import { NewPasswordForm } from "./new-password-form";

export default async function ResetPasswordPage({ searchParams }: PageProps<"/sifre-yenile">) {
  const { gecersiz } = await searchParams;
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  const canReset = Boolean(data?.claims?.sub) && !gecersiz;

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="stagger w-full max-w-sm space-y-5">
        <LogoMark className="door-rise mx-auto h-16 w-auto" />
        <h1 className="font-display text-center text-3xl font-bold tracking-[-0.03em]">Şifreni yenile</h1>
        {canReset ? <NewPasswordForm /> : (
          <div className="space-y-4 rounded-3xl border border-line bg-surface p-6 text-sm">
            <p>Bu bağlantı geçersiz veya süresi dolmuş. Giriş ekranından yeni bir bağlantı iste ve aynı tarayıcıda aç.</p>
            <Link href="/giris" className="font-medium text-accent-text hover:underline">Giriş ekranına dön</Link>
          </div>
        )}
      </div>
    </main>
  );
}
