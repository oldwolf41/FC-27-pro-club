module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    const mod = await import("impit");
    const Impit = mod.Impit;
    if (!Impit) throw new Error("Impit sınıfı paketten alınamadı.");
    const client = new Impit({ browser: "chrome" });
    return res.status(200).json({
      ok: true,
      node: process.version,
      impitLoaded: true,
      clientCreated: !!client
    });
  } catch (error) {
    console.error("Tracker health check failed:", error);
    return res.status(500).json({
      ok: false,
      node: process.version,
      error: error && error.message ? error.message : String(error)
    });
  }
};
