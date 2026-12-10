// Vercel serverless function — proxy untuk dua API.
//   /api/donghive[/...] -> /api/proxy?path=...            (donghive)
//   /api/animexin[/...] -> /api/proxy?src=animexin&path=...  (animexin)
// (lihat rewrite di vercel.json; query string asli ikut diteruskan)
const BASES = {
  donghive: "https://api.senplay.web.id/api/donghive",
  animexin: "https://api.senplay.web.id/api/animexin",
};

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  try {
    const { path, src, ...rest } = req.query || {};
    const base = BASES[src] || BASES.donghive;
    const suffix = path ? `/${Array.isArray(path) ? path.join("/") : path}` : "";
    const qs = new URLSearchParams(rest).toString();
    const upstreamUrl = `${base}${suffix}${qs ? `?${qs}` : ""}`;

    const upstreamRes = await fetch(upstreamUrl, { headers: { Accept: "application/json" } });
    const body = await upstreamRes.text();

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=120, stale-while-revalidate=300");
    res.status(upstreamRes.status).send(body);
  } catch (err) {
    res.status(502).json({ ok: false, status: "error", message: "Proxy failed to reach upstream API", detail: String(err) });
  }
};
