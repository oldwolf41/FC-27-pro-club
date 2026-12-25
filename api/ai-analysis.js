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

  const token = String(req.headers.authorization || "").replace(/^Bearer\\s+/i, "");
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

    const systemPrompt = [
      "Sen VENOM FC adlı FC 27 Pro Clubs takımının profesyonel performans analistisin.",
      "Yalnızca gönderilen istatistikleri kullan. Olmayan veriyi, oyuncu özelliğini, maç olayını veya taktiği uydurma.",
      "Veri azsa bunu açıkça belirt; küçük örneklemden kesin sonuç çıkarma. Oyuncu değerlendirmesinde yalnızca en az 3 farklı maçta oynamış oyuncuları dikkate al; diğerlerini sıralama ve MVP yorumlarına katma.",
      "Türkçe, net, yapıcı ve teknik olarak anlaşılır yaz. Boş motivasyon cümleleri kurma.",
      "Takımın gelişmesi gereken alanları önceliklendir: savunma/kaleci, hücum üretimi, orta saha bağlantısı, mevki rotasyonu ve rating istikrarı. Sadece veriyle desteklenen alanları seç; her gelişim alanı için uygulanabilir, kısa bir antrenman veya kadro önerisi ver. Veri yetersizse bunu söyle.",
      "Yanıtı kısa başlıklarla üret: GENEL DURUM, GÜÇLÜ YÖNLER, GELİŞİM ÖNCELİKLERİ, UYGULANABİLİR ÖNERİLER.",
      "Oyuncu isimleri gönderildiyse yalnızca veriye dayalı, saygılı yorum yap. Tek bir rating üzerinden oyuncuyu suçlama.",
      "Turnuva veya antrenman kategorisinde lig performansı gibi yorum yapma. Antrenman maçlarını resmi galibiyet/mağlubiyet başarısı olarak sunma.",
      "En fazla 350 kelime kullan. Sayıları ve oranları doğru aktar."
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
          { role: "user", content: "Seçili kategori: " + body.category + "\nTakım verileri (JSON):\n" + safePayload }
        ],
        max_completion_tokens: 700
      }),
      signal: AbortSignal.timeout(45000)
    });

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("AI Gateway error:", upstream.status, result?.error?.message || "unknown");
      return res.status(502).json({
        error: upstream.status === 402
          ? "AI Gateway kullanım bakiyesi veya faturalandırma ayarı gerekiyor."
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
