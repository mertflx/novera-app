<p align="right"><a href="README.md">English</a> · <b>Türkçe</b></p>

<p align="center">
  <img src="public/icons/icon-192.png" alt="Novera logosu" width="88">
</p>

<h1 align="center">Novera</h1>

<p align="center">Dersleri, görevleri, notları ve günün özetini tek ekranda toplayan kişisel asistan.</p>

<p align="center">Next.js 16 · React 19 · Tailwind CSS 4 · Supabase</p>

<p align="center">
  <img src="docs/screenshots/genel-bakis.webp" alt="Novera genel bakış ekranı" width="100%">
</p>

<p align="center"><em>Görüntülerdeki bütün kayıtlar uydurma örnek veridir.</em></p>

## Neler yapar?

| Bölüm | İçerik |
|---|---|
| Genel Bakış | Sıradaki ders, bugünün görevleri, yaklaşan kayıtlar, hava durumu ve portföy özeti |
| Görevler & Notlar | Projeye göre süzme, öncelik, bitiş tarihi, tekrar ve hatırlatma |
| Ajanda | Ders, etkinlik ve görevler tek zaman çizelgesinde |
| Dersler | Haftalık programlar ve final notu hesaplayıcısı |
| Sınav Takvimi | Vize, final, bütünleme ve quiz tarihleri |
| Doğum Günleri | Yaklaşan günler ve kalan süre |
| Portföy | Hisselerin günlük durumu |
| Projelerim | Proje linkleri tek yerde, sitenin ikonuyla |
| Abonelikler | Yenilenme tarihleri ve toplam TL tutarı, hizmetin logosuyla |
| Hediye Fikirleri | PIN arkasında fikirler, linkler ve okunabiliyorsa güncel fiyat |

Kayıtlar Supabase Realtime ile cihazlar arasında eşitlenir. Uygulama telefona ana ekran uygulaması olarak kurulabilir; açık, koyu ve sistem teması vardır.

## Ekranlar

| ![Görevler & Notlar](docs/screenshots/gorevler.webp) | ![Ajanda](docs/screenshots/ajanda.webp) |
| :---: | :---: |
| **Görevler & Notlar** | **Ajanda** |

| ![Haftalık ders programı](docs/screenshots/dersler.webp) |
| :---: |
| **Haftalık ders programı** |

<p align="center">
  <img src="docs/screenshots/mobil.webp" alt="Novera telefon görünümü" width="300">
</p>

## Yerelde çalıştırma

```bash
npm install
cp .env.example .env.local   # kendi Supabase değerlerini yaz
npm run dev
```

Uygulama `http://localhost:3000` adresinde açılır. `supabase/migrations/` altındaki dosyaları kendi projene sürüm sırasıyla uygula. Önce `0002_cron.sql` içindeki iki `PROJE_REF` değerini kendi Supabase proje kimliğinle değiştir. Oluşturduğun ilk hesap sahip olur; veritabanı başka kayıt kabul etmez.

| Değişken | Görev |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase bağlantısı (tarayıcıya açık değerler) |
| `NEXT_PUBLIC_SCHOOL_NAME` · `NEXT_PUBLIC_SCHOOL_LATITUDE` · `NEXT_PUBLIC_SCHOOL_LONGITUDE` | İsteğe bağlı: ders günlerinde otobüs tarifi düğmesini açar |
| `GROQ_API_KEY` | Yalnızca sunucu |
| `OAUTH_SECRET` | Yalnızca sunucu, en az 32 rastgele karakter: ChatGPT ve Claude `/api/mcp` adresine OAuth ile bağlanır |
| `APP_ORIGIN` | İsteğe bağlı: site başka bir vekilin arkasındaysa dışarıdan görünen adresi |
| `GEMINI_API_KEY` · `GEMINI_MODEL` | İsteğe bağlı akıllı kayıt, yalnızca sunucu |

## Proje yapısı

```text
src/app/(app)/        Oturum gerektiren ekranlar
src/app/api/          Akıllı kayıt, içe aktarma, takvim ve MCP uçları
src/components/       Paylaşılan arayüz
src/lib/              Veri katmanı, tarih, hava durumu ve not hesapları
supabase/             Migration'lar ve bildirim işlevi
```

Erişim denetimi veritabanında satır düzeyi güvenlik (RLS) ile yapılır.
