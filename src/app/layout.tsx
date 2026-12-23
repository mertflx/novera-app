import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { ViewportFix } from "@/components/viewport-fix";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

// Logo yazısı, başlıklar ve büyük sayılar için
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Novera", template: "%s · Novera" },
  description: "Kişisel asistan: dersler, görevler, notlar ve gün özeti.",
  applicationName: "Novera",
  robots: { index: false, follow: false },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // iPhone'da sayfa ekranın alt kenarına kadar uzanır; pay env(safe-area-inset-*) ile içeride bırakılır
  viewportFit: "cover",
};

// Tema, ilk boyamadan önce uygulanır (yanıp sönmeyi önler). theme-color bilerek burada kurulur: durum çubuğu
// telefonun değil uygulamanın temasını izlemeli; React'in yönettiği bir etiket olsaydı gezinmede eski rengine dönerdi.
const themeScript = `try{var t=localStorage.getItem("novera-theme")||"dark";if(t==="system")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t}catch(e){}var m=document.createElement("meta");m.name="theme-color";m.content=document.documentElement.dataset.theme==="light"?"#f5f8ff":"#0a0f1f";document.head.appendChild(m)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" data-theme="dark" className={`${inter.variable} ${jakarta.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <ViewportFix />
        {children}
      </body>
    </html>
  );
}
