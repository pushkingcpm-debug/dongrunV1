// Netlify Function — proxies every /api/donghive/* request to the upstream API.
// Wired up via the redirect rule in netlify.toml.
const UPSTREAM_BASE = "https://api.senplay.web.id/api/donghive";

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  try {
    // event.path is the ORIGINAL request path (/api/donghive/...), thanks to the
    // redirect's 200 status (rewrite, not redirect) configured in netlify.toml.
    const suffix = event.path.replace(/^\/api\/donghive/, "");
    const qs = event.rawQuery ? `?${event.rawQuery}` : "";
    const upstreamUrl = `${UPSTREAM_BASE}${suffix}${qs}`;

    const upstreamRes = await fetch(upstreamUrl, { headers: { Accept: "application/json" } });
    const body = await upstreamRes.text();

    return {
      statusCode: upstreamRes.status,
      headers: {
        ...headers,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=120, stale-while-revalidate=300",
      },
      body,
    };
  } catch (err) {
    return {
      statusCode: 502,
      headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ ok: false, status: "error", message: "Proxy failed to reach upstream API", detail: String(err) }),
    };
  }
};
