// Server-side proxy for EA FC Clubs match history.
// EA's endpoint is undocumented and may change without notice.
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Yalnızca GET isteği desteklenir." });
  }

  const clubId = String(req.query.clubId || "");
  const platform = String(req.query.platform || "common-gen5");
  if (!/^\d{1,12}$/.test(clubId)) return res.status(400).json({ error: "Club ID geçersiz." });
  if (!["common-gen5", "nx", "common-gen4"].includes(platform)) return res.status(400).json({ error: "Platform desteklenmiyor." });

  const matchTypes = [
    { api: "leagueMatch", label: "Lig maçı", defaultType: "league" },
    { api: "friendlyMatch", label: "Dostluk / hazırlık maçı", defaultType: "training" },
    { api: "playoffMatch", label: "Play-off maçı", defaultType: "tournament" }
  ];
  const headers = {
    "accept": "application/json",
    "accept-language": "en-US,en;q=0.9",
    "sec-ch-ua": '"Google Chrome";v="141", "Not?A_Brand";v="8", "Chromium";v="141"',
    "sec-fetch-site": "same-origin",
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36"
  };

  try {
    // Impit reproduces a real browser TLS/HTTP fingerprint; a User-Agent alone is not enough for EA/Akamai.
    const { Impit } = await import("impit");
    const browserClient = new Impit({ browser: "chrome" });
    const output = [];
    for (const type of matchTypes) {
      const url = new URL("https://proclubs.ea.com/api/fc/clubs/matches");
      url.searchParams.set("platform", platform);
      url.searchParams.set("clubIds", clubId);
      url.searchParams.set("matchType", type.api);
      url.searchParams.set("maxResultCount", "10");
      const response = await browserClient.fetch(url.toString(), { headers, signal: AbortSignal.timeout(20000) });
      if (!response.ok) {
        const detail = response.status === 403
          ? "EA erişimi reddetti (403). EA geçici olarak sunucu isteklerini engelliyor olabilir."
          : `EA sunucusu HTTP ${response.status} yanıtı verdi.`;
        throw new Error(detail);
      }
      const rows = await response.json();
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        const own = row.clubs && row.clubs[clubId];
        if (!own) continue;
        const opponentEntry = Object.entries(row.clubs).find(([id]) => id !== clubId);
        const opponent = opponentEntry ? opponentEntry[1] : {};
        const opponentName = opponent.details?.name || opponent.name || opponent.clubName || "Bilinmeyen rakip";
        const playerMap = row.players && row.players[clubId] ? row.players[clubId] : {};
        const players = Object.entries(playerMap).map(([id, p]) => ({
          id,
          name: p.playername || p.name || "Bilinmeyen oyuncu",
          goals: Number(p.goals || 0),
          assists: Number(p.assists || 0),
          rating: p.rating === undefined || p.rating === null || p.rating === "" ? null : Number(p.rating),
          position: p.pos || null,
          playedSeconds: Number(p.secondsPlayed || p.gameTime || 0)
        }));
        const timestamp = Number(row.timestamp || own.date || 0);
        const matchId = String(row.matchId || `${timestamp}-${opponentEntry?.[0] || "opponent"}-${type.api}`);
        output.push({
          matchId,
          matchDate: timestamp ? new Date(timestamp * 1000).toISOString() : new Date().toISOString(),
          opponent: opponentName,
          goalsFor: Number(own.goals ?? own.score ?? 0),
          goalsAgainst: Number(own.goalsAgainst ?? 0),
          sourceType: type.api,
          sourceLabel: type.label,
          defaultType: type.defaultType,
          playerCount: players.length,
          playerGoals: players.reduce((sum, p) => sum + p.goals, 0),
          playerAssists: players.reduce((sum, p) => sum + p.assists, 0),
          players,
          raw: row
        });
      }
    }
    output.sort((a, b) => new Date(b.matchDate) - new Date(a.matchDate));
    return res.status(200).json({ clubId, platform, count: output.length, matches: output });
  } catch (error) {
    console.error("Tracker fetch failed:", error);
    return res.status(502).json({ error: error.message || "EA Tracker verisi alınamadı." });
  }
};
