import { NextResponse, type NextRequest } from "next/server";
import { GROQ_VISION_MODEL, groqChat, groqErrorResponse } from "@/lib/groq";
import { normaliseExams } from "@/lib/exam-import";
import { supabaseServer } from "@/lib/supabase/server";

// Sınav takvimi görselinden (ekran görüntüsü, fotoğraf, PDF'in ekran görüntüsü) sınavları okur.
// Model yalnızca görüneni aktarır; tarih/saat doğrulaması kodda yapılır. Yalnızca giriş yapmış kullanıcı.

const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 5_600_000; // ~4 MB ikili veri

function system(today: string) {
  return `Sen bir üniversite sınav takvimi görselindeki sınavları AYNEN okuyan bir OCR yardımcısısın. Yalnızca görselde gerçekten yazanı aktar; uydurma.

Bugünün tarihi: ${today}. Görselde yıl yazmıyorsa, sınavın bugüne en yakın GELECEK tarihine düşecek yılı kullan (akademik takvim: Eylül–Haziran).

Her sınav için şu alanları içeren bir nesne üret:
- "title": dersin adı (ders kodu da varsa "MAT1001 Matematik I" gibi birlikte). Gereksiz büyük harfi düzeltme, olduğu gibi yaz.
- "date": "YYYY-MM-DD" biçiminde sınav tarihi. "12.01.2027", "12 Ocak", "12/01" gibi gösterimleri çevir.
- "start": "HH:MM" başlangıç saati, yoksa null. "13.30" → "13:30".
- "end": "HH:MM" bitiş saati, yoksa null.
- "room": derslik/salon/amfi bilgisi, yoksa "".
- "kind": görselde ya da başlıkta "vize/ara sınav/midterm" geçiyorsa "vize", "final/yarıyıl sonu" ise "final", "bütünleme" ise "butunleme", "quiz" ise "quiz"; bilinmiyorsa "diger".

Tablo halindeki takvimlerde her hücreyi kendi gün ve saat sütunuyla eşleştir. Aynı ders birden fazla şube/grup için farklı saatte yazıyorsa hepsini ayrı satır olarak ver. Gözetmen adlarını, öğretim üyesi adlarını ve sayfa başlıklarını atla.

Yanıt YALNIZCA şu biçimde geçerli JSON olsun, başka metin yok: {"exams":[{"title":"Matematik I","date":"2027-01-12","start":"13:30","end":"15:00","room":"A-101","kind":"final"}]}`;
}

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
  const today = typeof body?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  if (!IMAGE.test(image)) return NextResponse.json({ error: "Geçerli bir görüntü (JPEG, PNG veya WebP) seç." }, { status: 400 });
  if (image.length > MAX_IMAGE_CHARS) return NextResponse.json({ error: "Görüntü çok büyük (en fazla ~4 MB)." }, { status: 400 });

  try {
    const out = await groqChat({
      model: GROQ_VISION_MODEL,
      temperature: 0,
      maxTokens: 4000,
      json: true,
      messages: [
        { role: "system", content: system(today) },
        {
          role: "user",
          content: [
            { type: "text", text: "Bu sınav takvimindeki sınavları JSON olarak aktar." },
            { type: "image_url", image_url: { url: image } },
          ],
        },
      ],
    });
    const raw = parseJson(out);
    if (raw === null) return NextResponse.json({ error: "Görüntü okunamadı, daha net bir görselle tekrar dene." }, { status: 502 });
    const rows = Array.isArray(raw) ? raw : (raw as { exams?: unknown }).exams;
    return NextResponse.json({ exams: normaliseExams(Array.isArray(rows) ? rows : []) });
  } catch (e) {
    const { error, status } = groqErrorResponse(e);
    return NextResponse.json({ error }, { status });
  }
}
