// Authenticated VENOM FC performance analysis through Vercel AI Gateway.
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

    const gatewayCredential = process.env.AI_GATEWAY_API_KEY || req.headers["x-vercel-oidc-token"];
    if (!gatewayCredential) {
      return res.status(503).json({ error: "Vercel AI Gateway kimliği bulunamadı. Üretim dağıtımında OIDC etkin olmalı." });
    }

    const mode = ["team","player","comparison"].includes(body.mode) ? body.mode : "team";
    const systemPrompt = [
      "Sen VENOM FC adlı FC 27 Pro Clubs takımının profesyonel performans analistisin.",
      "Yalnızca gönderilen istatistikleri kullan; veri veya oyuncu özelliği uydurma. Türkçe, kısa, yapıcı ve teknik ol.",
      "Oyuncu yorumlarında yalnızca en az 3 farklı maç örneklemi bulunan oyuncuları değerlendir. Daha az maçlı oyuncular hakkında performans hükmü verme.",
      mode === "player" ? "Tek oyuncunun birincil mevki rolüne göre performansını değerlendir. Güçlü yanını, gelişim alanını ve uygulanabilir bir öneriyi kısa yaz. Kaleci için clean sheet; diğer mevkiler için gol/asist/rating katkısını bağlamında yorumla." :
      mode === "comparison" ? "İki oyuncuyu aynı seçili kategori ve maç örneklemi içinde adil biçimde karşılaştır. Birincil mevki farkını hesaba kat; tek bir istatistikten kazanan ilan etme. İki oyuncu için ayrı güçlü yön ve gelişim önerisi, ardından kısa genel sonuç ver." :
      "Takımın gelişmesi gereken alanları savunma/kaleci, hücum üretimi, orta saha bağlantısı, mevki rotasyonu ve rating istikrarı açısından incele. Veriye dayalı öncelikler ve uygulanabilir antrenman/kadro önerileri ver.",
      "Turnuva veya antrenman verisini lig başarısı gibi sunma. Antrenman maçlarını resmi sonuç değerlendirmesine katma.",
      "En fazla 220 kelime kullan. Sayıları doğru aktar."
    ].join("\n");

    const upstream = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + gatewayCredential,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "openai/gpt-6-astra",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: "Analiz türü: " + mode + "\nSeçili kategori: " + body.category + "\nGönderilen veriler (JSON):\n" + safePayload }
        ],
        max_completion_tokens: 700
      }),
      signal: AbortSignal.timeout(45000)
    });

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("AI Gateway error:", upstream.status, result?.error?.message || "unknown");
      return res.status(502).json({
        error: upstream.status === 402 || upstream.status === 403
          ? "Vercel AI Gateway kullanımı için hesapta faturalandırma etkinleştirilmeli ve ödeme yöntemi eklenmeli."
          : "Yapay zekâ servisi şu anda yanıt veremedi. Biraz sonra tekrar dene."
      });
    }
    const analysis = result?.choices?.[0]?.message?.content;
    if (typeof analysis !== "string" || !analysis.trim()) {
      return res.status(502).json({ error: "Yapay zekâ boş yanıt döndürdü. Tekrar deneyebilirsin." });
    }
    return res.status(200).json({ analysis: analysis.trim(), model: "openai/gpt-6-astra" });
  } catch (error) {
    console.error("ai-analysis failed:", error?.message || error);
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timeout ? 504 : 500).json({
      error: timeout ? "Yapay zekâ yanıtı zaman aşımına uğradı. Tekrar dene." : "Yapay zekâ analizi sırasında sunucu hatası oluştu."
    });
  }
};
