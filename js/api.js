/* DongRun API client — dua sumber digabung:
 *   donghive : /api/donghive/*   (sumber utama)
 *   animexin : /api/animexin/*   (sumber tambahan + server cadangan)
 * Keduanya lewat proxy same-origin (lihat /api dan /netlify). Data Animexin
 * dinormalkan ke bentuk yang sama dengan donghive; slug-nya diberi awalan "ax:"
 * supaya tidak bentrok dan router tahu harus memanggil sumber yang mana.
 */
const DongRunAPI = (() => {
  const BASE = "/api/donghive";
  const AX_BASE = "/api/animexin";
  const AX = "ax:";
  const cache = new Map();
  const CACHE_TTL = 5 * 60 * 1000;

  async function request(path, base = BASE) {
    const key = base + path;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < CACHE_TTL) return hit.v;
    const res = await fetch(base + path, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`API ${res.status} on ${path}`);
    const json = await res.json();
    if (json.ok === false) throw new Error(json.message || "API returned an error");
    cache.set(key, { v: json.data, t: Date.now() });
    return json.data;
  }

  const isAx = (s) => String(s || "").startsWith(AX);
  const raw = (s) => String(s).slice(AX.length);
  const normTitle = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "");

  // ---------- animexin normalizers ----------
  const axItem = (i) => ({ ...i, slug: AX + i.slug, source: "ax" });
  const axItems = (d) => ((d && (d.items || (Array.isArray(d) ? d : []))) || []).filter((i) => i && i.slug).map(axItem);

  function axSynopsis(s = "") {
    const m = s.search(/\sIndo\s/);
    let out = m >= 0 ? s.slice(m + 6) : s;
    return out.replace(/\s*\S[^.!?]*Subtitle indonesia,[^]*$/i, "").trim();
  }
  async function axDetail(slug) {
    const d = await request(`/anime/${encodeURIComponent(slug)}`, AX_BASE);
    return {
      title: d.title, image: d.image, rating: d.rating != null ? String(d.rating) : "",
      status: d.status, type: d.type, studio: d.studio, released: d.released, country: d.country,
      totalEpisodes: d.totalEpisodes, synopsis: axSynopsis(d.synopsis),
      genres: (d.genres || []).map((g) => (typeof g === "string" ? g : g.name)).filter(Boolean),
      episodes: (d.episodes || []).map((e) => ({ slug: AX + e.slug, episode: e.number, date: e.date, title: e.title })),
      source: "ax",
    };
  }
  async function axEpisode(slug) {
    const d = await request(`/episode/${encodeURIComponent(slug)}`, AX_BASE);
    const players = (d.players || []).filter((p) => p && p.url);
    return {
      title: d.title, episode: d.episode,
      series: d.series ? { ...d.series, slug: AX + d.series.slug } : null,
      stream: { url: players[0] && players[0].url },
      servers: players.slice(1).map((p) => ({ url: p.url })),
      downloads: d.downloads || [], source: "ax",
    };
  }

  // ---------- cross-source: cari episode yang sama di Animexin (server cadangan) ----------
  const mirrorCache = new Map();
  function mirror(title, epNo) {
    const key = normTitle(title) + "|" + epNo;
    if (!mirrorCache.has(key)) {
      mirrorCache.set(key, (async () => {
        const r = await request(`/search?q=${encodeURIComponent(title)}&page=1`, AX_BASE);
        const items = (r && r.items) || [];
        const t = normTitle(title);
        const hit = items.find((i) => normTitle(i.title) === t) || items.find((i) => normTitle(i.title).includes(t) || t.includes(normTitle(i.title)));
        if (!hit) return null;
        const d = await request(`/anime/${encodeURIComponent(hit.slug)}`, AX_BASE);
        const e = (d.episodes || []).find((x) => String(x.number) === String(epNo));
        if (!e) return null;
        return axEpisode(e.slug);
      })().catch(() => null));
    }
    return mirrorCache.get(key);
  }

  const dedupe = (arr) => {
    const seen = new Set();
    return arr.filter((i) => { const k = normTitle(i.title); if (seen.has(k)) return false; seen.add(k); return true; });
  };

  return {
    isAx, mirror,
    // category: "" | "latest" | "latest-added" | "ongoing" | "completed" | "upcoming" | "hiatus" | "ax"
    list(category = "", page = 1) {
      if (category === "ax") return this.axSeason("season-1", page);
      if (!category) return request(`?page=${page}`);
      return request(`/manga/${category}?page=${page}`);
    },
    axSeason(season = "season-1", page = 1) {
      return request(`/anime/season/${encodeURIComponent(season)}?page=${page}`, AX_BASE).then(axItems);
    },
    genre(slug, page = 1) { return request(`/manga/genre/${encodeURIComponent(slug)}?page=${page}`); },
    season(slug, page = 1) { return request(`/manga/season/${encodeURIComponent(slug)}?page=${page}`); },
    studio(slug, page = 1) { return request(`/manga/studio/${encodeURIComponent(slug)}?page=${page}`); },
    detail(slug) {
      if (isAx(slug)) return axDetail(raw(slug));
      return request(`/manga/${encodeURIComponent(slug)}`);
    },
    episode(epSlug) {
      if (isAx(epSlug)) return axEpisode(raw(epSlug));
      return request(`/episode/${encodeURIComponent(epSlug)}`);
    },
    schedule() { return request(`/schedule`); },
    // gabungan: donghive dulu, lalu Animexin (judul kembar dibuang)
    async search(q) {
      const [a, b] = await Promise.allSettled([
        request(`/search?q=${encodeURIComponent(q)}`),
        request(`/search?q=${encodeURIComponent(q)}&page=1`, AX_BASE).then(axItems),
      ]);
      if (a.status === "rejected" && b.status === "rejected") throw a.reason;
      return dedupe([...(a.status === "fulfilled" ? a.value || [] : []), ...(b.status === "fulfilled" ? b.value || [] : [])]);
    },
    popular(period = "weekly", page = 1) { return request(`/manga/popular?period=${encodeURIComponent(period)}&page=${page}`); },
    order(key = "default", page = 1) { return request(`/manga/order/${encodeURIComponent(key)}?page=${page}`); },
    az(letter = "A", page = 1) { return request(`/manga/az/${encodeURIComponent(letter)}?page=${page}`); },
    type(typeSlug, page = 1) { return request(`/manga/type/${encodeURIComponent(typeSlug)}?page=${page}`); },
    options() { return request(`/manga/options`); },
  };
})();

/* Animexin client (https://api.senplay.web.id/api/animexin) — hasilnya dinormalisasi
 * ke bentuk yang sama dengan donghive. Slug diberi awalan "ax:" supaya router tahu
 * sumbernya. */
const DongRunAX = (() => {
  const BASE = "/api/animexin";
  const cache = new Map();
  const TTL = 5 * 60 * 1000;
  const raw = (s = "") => String(s).replace(/^ax:/, "");
  const pre = (s) => "ax:" + s;

  async function request(path) {
    const hit = cache.get(path);
    if (hit && Date.now() - hit.t < TTL) return hit.v;
    const res = await fetch(BASE + path, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`AX ${res.status} on ${path}`);
    const json = await res.json();
    if (json.ok === false) throw new Error(json.message || "AX API error");
    cache.set(path, { v: json.data, t: Date.now() });
    return json.data;
  }
  const item = (it) => ({
    title: it.title, slug: pre(it.slug), image: it.image, type: it.type, status: it.status,
    latestEpisode: it.latestEpisode, rating: it.rating, sub: it.sub, src: "ax",
  });
  // sinopsis API ini "Eng … Indo …": ambil bagian Indonesia kalau ada
  function synopsis(s = "") {
    const m = s.match(/\bIndo\s+([\s\S]+)/);
    let out = m ? m[1] : s.replace(/^Eng\s+/, "");
    return out.replace(/\s*[^.!?]*Subtitle indonesia,[\s\S]*$/i, "").trim() || s;
  }

  return {
    raw, pre, isAx: (s = "") => String(s).startsWith("ax:"),
    async search(q, page = 1) {
      const d = await request(`/search?q=${encodeURIComponent(q)}&page=${page}`);
      return (d.items || []).map(item);
    },
    // cat: latest | ongoing | completed | upcoming | hiatus
    // "latest" memakai endpoint /anime/latest-added (judul paling baru ditambah);
    // endpoint /anime/latest lama tidak memuat judul terbaru, jadi hanya jadi cadangan.
    async list(cat, page = 1) {
      if (cat === "latest") {
        try {
          const added = await this.latestAdded(page);
          if (added.length) return added;
        } catch (e) { /* jatuh ke endpoint lama */ }
      }
      const d = await request(`/anime/${encodeURIComponent(cat)}?page=${page}`);
      return (d.items || []).map(item);
    },
    async latestAdded(page = 1) {
      const d = await request(`/anime/latest-added?page=${page}`);
      return (d.items || []).map(item);
    },
    async popular(page = 1) {
      const d = await request(`/anime/popular?page=${page}`);
      return (d.items || []).map(item);
    },
    async order(key = "popular", page = 1) {
      const d = await request(`/anime/order/${encodeURIComponent(key)}?page=${page}`);
      return (d.items || []).map(item);
    },
    async genre(slug, page = 1) {
      const d = await request(`/anime/genre/${encodeURIComponent(slug)}?page=${page}`);
      return (d.items || []).map(item);
    },
    async studio(slug, page = 1) {
      const d = await request(`/anime/studio/${encodeURIComponent(slug)}?page=${page}`);
      return (d.items || []).map(item);
    },
    async season(slug, page = 1) {
      const d = await request(`/anime/season/${encodeURIComponent(slug)}?page=${page}`);
      return (d.items || []).map(item);
    },
    async detail(slug) {
      const d = await request(`/anime/${encodeURIComponent(raw(slug))}`);
      const eps = (d.episodes || []).map((e) => ({ slug: pre(e.slug), rawSlug: e.slug, episode: e.number, date: e.date, title: e.title }));
      return {
        ...d, src: "ax", slug: pre(d.slug), rating: d.rating != null ? String(d.rating) : "",
        genres: (d.genres || []).map((g) => g.name || g), synopsis: synopsis(d.synopsis),
        episodes: eps, totalEpisodes: d.totalEpisodes || eps.length,
      };
    },
    async episode(slug) {
      const d = await request(`/episode/${encodeURIComponent(raw(slug))}`);
      return {
        title: d.title, episode: d.episode, slug: pre(d.slug),
        series: d.series ? { title: d.series.title, slug: pre(d.series.slug) } : null,
        players: (d.players || []).map((p) => p.url).filter(Boolean),
        downloads: d.downloads || [],
      };
    },
  };
})();
