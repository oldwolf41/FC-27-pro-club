// Authenticated VENOM FC performance analysis through Google Gemini API.
const recentRequests = new Map();

module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Yalnızca POST desteklenir." });
  }

  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) {
    return res.status(500).json({ error: "Supabase sunucu ayarları eksik." });
  }

  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Önce VENOM FC hesabına giriş yapmalısın." });

  try {
    const who = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}` }
    });
    if (!who.ok) return res.status(401).json({ error: "Oturum geçersiz veya süresi dolmuş. Tekrar giriş yap." });
    const caller = await who.json();

    const adminHeaders = { apikey: service, "Content-Type": "application/json" };
    if (!service.startsWith("sb_secret_")) adminHeaders.Authorization = "Bearer " + service;
    const profileRes = await fetch(
      `${url}/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=role,status`,
      { headers: adminHeaders }
    );
    if (!profileRes.ok) return res.status(502).json({ error: "Takım üyeliği doğrulanamadı." });
    const profiles = await profileRes.json();
    if (!profiles[0] || profiles[0].status !== "approved") {
      return res.status(403).json({ error: "Yapay zekâ analizi yalnızca onaylı takım üyelerine açık." });
    }

    const now = Date.now();
    const previous = recentRequests.get(caller.id) || [];
    const recent = previous.filter(t => now - t < 60000);
    if (recent.length >= 6) return res.status(429).json({ error: "Çok sık analiz isteği gönderildi. Bir dakika sonra tekrar dene." });
    recent.push(now);
    recentRequests.set(caller.id, recent);

    const body = req.body || {};
    const allowedCategories = ["Genel", "NEX", "EML", "Turnuva", "Antrenman"];
    if (!allowedCategories.includes(body.category)) return res.status(400).json({ error: "Analiz kategorisi geçersiz." });
    const payload = body.data;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return res.status(400).json({ error: "Analiz verisi eksik." });
    }
    const safePayload = JSON.stringify(payload);
    if (Buffer.byteLength(safePayload, "utf8") > 14000) {
      return res.status(413).json({ error: "Analiz verisi çok büyük. Daha az oyuncu verisiyle tekrar dene." });
    }

    const geminiApiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY;
    if (!geminiApiKey) {
      return res.status(503).json({ error: "Gemini API anahtarı henüz eklenmemiş. Vercel ortam değişkenlerine GEMINI_API_KEY eklenmeli." });
    }

    const mode = ["team","player","comparison","squad"].includes(body.mode) ? body.mode : "team";
    const systemPrompt = [
      "Sen VENOM FC adlı FC 27 Pro Clubs takımının profesyonel performans analistisin.",
      "Yalnızca gönderilen istatistikleri kullan; veri veya oyuncu özelliği uydurma. Türkçe, kısa, yapıcı ve teknik ol.",
      "Oyuncu yorumlarında yalnızca en az 3 farklı maç örneklemi bulunan oyuncuları değerlendir. Daha az maçlı oyuncular hakkında performans hükmü verme.",
      mode === "player" ? "Tek oyuncunun birincil mevki rolüne göre performansını değerlendir. Yalnızca 3 kısa cümle ve en fazla 45 kelime yaz: (1) oyuncunun rolü ve genel seviyesi, (2) verilerle desteklenen en güçlü yanı, (3) tek net gelişim önerisi. Giriş başlığı, uzun istatistik tekrarı, yarım cümle veya üç nokta kullanma. Kaleci için clean sheet; diğer mevkiler için gol/asist/rating katkısını bağlamında yorumla." :
      mode === "comparison" ? "İki oyuncuyu aynı seçili kategori ve maç örneklemi içinde adil biçimde karşılaştır. Birincil mevki farkını hesaba kat; tek bir istatistikten kazanan ilan etme. İki oyuncu için ayrı güçlü yön ve gelişim önerisi, ardından kısa genel sonuç ver." :
      mode === "squad" ? "Bu çıktı bir kadro afişi ve kadro videosunda gösterilecek. SADECE gönderilen seçili organizasyon ve ilk 11 verilerini değerlendir. Yanıtı tam olarak şu üç başlıkla ve bu sırayla ver: TAKIM DEĞERLENDİRMESİ: (en fazla 35 kelime, rating ve takım oyununa dair kısa teknik yorum); GÜÇLÜ YÖNLER: (en fazla 18 kelime, veride desteklenen 2-3 güçlü alan); GELİŞİM ÖNERİSİ: (en fazla 18 kelime, uygulanabilir tek öneri). Başlıkları değiştirme. İstatistikleri uydurma; yeterli veri yoksa bunu açıkça söyle. Oyuncu isimlerini gereksiz yere sıralama." :
      "Takımın gelişmesi gereken alanları savunma/kaleci, hücum üretimi, orta saha bağlantısı, mevki rotasyonu ve rating istikrarı açısından incele. Veriye dayalı öncelikler ve uygulanabilir antrenman/kadro önerileri ver.",
      "Turnuva veya antrenman verisini lig başarısı gibi sunma. Antrenman maçlarını resmi sonuç değerlendirmesine katma.",
      mode === "squad" ? "En fazla 75 kelime kullan. Sayıları doğru aktar." : "En fazla 220 kelime kullan. Sayıları doğru aktar."
    ].join("\n");

    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
      method: "POST",
      headers: {
        "x-goog-api-key": geminiApiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{
          role: "user",
          parts: [{ text: "Analiz türü: " + mode + "\nSeçili kategori: " + body.category + "\nGönderilen veriler (JSON):\n" + safePayload }]
        }],
        generationConfig: {
          maxOutputTokens: 700,
          temperature: 0.35
        }
      }),
      signal: AbortSignal.timeout(45000)
    });

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const providerMessage = result?.error?.message || "unknown";
      console.error("Gemini API error:", upstream.status, providerMessage);
      const status = upstream.status === 429 ? 429 : upstream.status === 400 ? 400 : 502;
      return res.status(status).json({
        error: upstream.status === 429
          ? "Gemini ücretsiz kullanım kotası dolmuş olabilir. Biraz sonra tekrar dene."
          : upstream.status === 400
            ? "Gemini isteği kabul etmedi. Analiz verilerini kontrol edip tekrar dene."
            : upstream.status === 403 || upstream.status === 401
              ? "Gemini API anahtarı geçersiz veya API erişimi etkin değil. Google AI Studio anahtarını kontrol et."
              : "Gemini yapay zekâ servisi şu anda yanıt veremedi. Biraz sonra tekrar dene."
      });
    }
    const analysis = result?.candidates?.[0]?.content?.parts
      ?.map(part => typeof part.text === "string" ? part.text : "")
      .filter(Boolean)
      .join("\n");
    if (typeof analysis !== "string" || !analysis.trim()) {
      const blocked = result?.promptFeedback?.blockReason;
      return res.status(502).json({
        error: blocked
          ? "Gemini bu isteği güvenlik filtresine takıldığı için yanıtlayamadı."
          : "Gemini boş yanıt döndürdü. Tekrar deneyebilirsin."
      });
    }
    return res.status(200).json({ analysis: analysis.trim(), model: "gemini-3.5-flash-lite" });
  } catch (error) {
    console.error("ai-analysis failed:", error?.message || error);
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timeout ? 504 : 500).json({
      error: timeout ? "Yapay zekâ yanıtı zaman aşımına uğradı. Tekrar dene." : "Yapay zekâ analizi sırasında sunucu hatası oluştu."
    });
  }
};
