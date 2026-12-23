import { NextResponse, type NextRequest } from "next/server";
import { GROQ_VISION_MODEL, groqChat, groqErrorResponse } from "@/lib/groq";
import { normaliseHoldings, type ReadHolding } from "@/lib/holding-import";
import { supabaseServer } from "@/lib/supabase/server";

// Aracı kurum ekran görüntüsünden hisseleri okur. Model yalnızca görüneni aktarır (sembol, birim fiyat,
// toplam değer); adet kodda hesaplanır: adet = toplam değer ÷ birim fiyat. Yalnızca giriş yapmış kullanıcı.

const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 5_600_000; // ~4 MB ikili veri

const SYSTEM = `Sen bir aracı kurum uygulaması ekran görüntüsünden portföy satırlarını AYNEN okuyan bir OCR yardımcısısın. Yalnızca görüntüde gerçekten yazan değerleri aktar; hiçbir şeyi tahmin etme, hesaplama veya uydurma.

Her hisse/varlık satırı için şu alanları içeren bir nesne üret:
- "symbol": satırdaki sembol (örn. ASELS, AAPL), büyük harfle.
- "price": sembolün altında yazan BİRİM fiyat (hisse başına), düz sayı. Yoksa null.
- "value": satırın sağında yazan TOPLAM pozisyon değeri, düz sayı. Yoksa null.
- "quantity": YALNIZCA ekranda açıkça "adet" olarak yazıyorsa o sayı; yoksa null. Fiyat ve değerden adet hesaplama.
- "avg_cost": YALNIZCA ekranda açıkça ortalama maliyet olarak yazıyorsa; yoksa null.
- "market": önce bölüm başlığına bak. "Yatırım fonları"/"TEFAS" bölümündeki yatırım fonu için "FUND" (örn. TMG, TTA), ₺ ile yazılsa bile "BIST" deme. BIST hissesi için "BIST", ABD hissesi için "US", diğer varlıklar için "OTHER".
- Yatırım fonunun kodu ve toplam değeri görünüyorsa, birim fiyat veya adet görünmese bile satırı mutlaka döndür. Günlük değişimi birim fiyat veya toplam değer sanma.

Sayı biçimi: Türkçe gösterimi düz JSON sayısına çevir ("₺2.702,00" → 2702.00, "₺337,75" → 337.75). Para simgelerini, yüzdeleri ve günlük değişim tutarlarını yok say; değer olarak günlük değişimi değil, büyük toplam tutarı al.

Atla: nakit bakiyeler (TL, USD satırları), toplam portföy tutarları, bölüm başlıkları, günlük kâr/zarar, listeler ve menüler.

Yanıt YALNIZCA şu biçimde geçerli JSON olsun, başka metin yok: {"holdings":[{"symbol":"ASELS","price":337.75,"value":2702.0,"quantity":null,"avg_cost":null,"market":"BIST"}]}`;

function parseJson(text: string): unknown {
  const t = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch {
      return null;
    }
  }
}

export async function POST(request: NextRequest) {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "Oturum açman gerekiyor." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const image = typeof body?.image === "string" ? body.image : "";
  if (!IMAGE.test(image)) return NextResponse.json({ error: "Geçerli bir görüntü (JPEG, PNG veya WebP) seç." }, { status: 400 });
  if (image.length > MAX_IMAGE_CHARS) return NextResponse.json({ error: "Görüntü çok büyük (en fazla ~4 MB)." }, { status: 400 });

  try {
    const out = await groqChat({
      model: GROQ_VISION_MODEL,
      temperature: 0,
      maxTokens: 3000,
      json: true,
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: [
            { type: "text", text: "Bu ekran görüntüsündeki portföy satırlarını JSON olarak aktar." },
            { type: "image_url", image_url: { url: image } },
          ],
        },
      ],
    });
    const raw = parseJson(out);
    if (raw === null) return NextResponse.json({ error: "Görüntü okunamadı, daha net bir ekran görüntüsüyle tekrar dene." }, { status: 502 });
    const rows = Array.isArray(raw) ? raw : (raw as { holdings?: unknown }).holdings;
    return NextResponse.json({ holdings: normaliseHoldings(Array.isArray(rows) ? rows as ReadHolding[] : []) });
  } catch (e) {
    const { error, status } = groqErrorResponse(e);
    return NextResponse.json({ error }, { status });
  }
}
