module.exports = function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    ok: true,
    message: "Vercel API route is running",
    node: process.version,
    timestamp: new Date().toISOString()
  });
};
