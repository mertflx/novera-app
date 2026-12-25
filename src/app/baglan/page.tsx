import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { oauthSecret, parseAuthRequest, redirectWith } from "@/lib/oauth";
import { ConsentForm } from "./consent-form";

/** OAuth onay ekranı. Oturumu proxy denetler; açık değilse girişten sonra buraya dönülür. */
export default async function ConnectPage({ searchParams }: PageProps<"/baglan">) {
  const params = await searchParams;
  const auth = oauthSecret() ? parseAuthRequest(params) : null;

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="stagger w-full max-w-sm space-y-5">
        <LogoMark className="door-rise mx-auto h-16 w-auto" />
        <h1 className="font-display text-center text-3xl font-bold tracking-[-0.03em]">{auth ? "Novera'ya bağlan" : "Bağlanılamadı"}</h1>
        <div className="space-y-4 rounded-3xl border border-line bg-surface p-6 text-sm">
          {auth ? (
            <>
              <p><strong>{auth.clientName}</strong> Novera hesabına erişmek istiyor.</p>
              <p className="text-muted">Kayıtlarını okuyabilir, ekleyebilir, değiştirebilir ve silebilir. İzni istediğin zaman Ayarlar → Entegrasyonlar bölümünden iptal edebilirsin.</p>
              <p className="text-[13px] break-all text-faint">Dönüş adresi: {new URL(auth.redirectUri).host}</p>
              <ConsentForm params={params} cancelUrl={redirectWith(auth, { error: "access_denied" })} />
            </>
          ) : (
            <>
              <p>Bağlantı isteği geçersiz ya da bu istemci desteklenmiyor.</p>
              <Link href="/ayarlar/entegrasyonlar" className="font-medium text-accent-text hover:underline">Entegrasyonlara git</Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
