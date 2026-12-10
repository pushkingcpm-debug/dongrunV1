/* DongRun render helpers — pure functions returning HTML strings */
const DongRunRender = (() => {
  const PLACEHOLDER =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 300'><defs><radialGradient id='g' cx='50%' cy='38%' r='70%'><stop offset='0' stop-color='#3a0a12'/><stop offset='1' stop-color='#0a0a0c'/></radialGradient></defs><rect width='200' height='300' fill='url(#g)'/><path d='M78 112l60 38-60 38z' fill='#f00122' opacity='.9'/><path d='M92 132l26 18-26 18z' fill='#0a0a0c'/></svg>`
    );

  function esc(str = "") {
    return String(str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function slugToTitle(slug = "") {
    return slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }

  // ---------- images ----------
  const IMG_RE = /\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i;
  function findImg(o, depth = 0) {
    if (!o || depth > 2) return "";
    if (typeof o === "string") return IMG_RE.test(o) || /^(https?:)?\/\/.+(image|img|poster|thumb|cover|cdn)/i.test(o) ? o : "";
    if (typeof o !== "object") return "";
    const keys = Object.keys(o);
    const pref = keys.filter((k) => /^(image|img|poster|thumbnail|thumb|cover|banner|photo|picture)/i.test(k));
    for (const k of [...pref, ...keys.filter((k) => !pref.includes(k))]) {
      const v = o[k];
      const hit = typeof v === "string" ? (pref.includes(k) || IMG_RE.test(v) ? v : "") : findImg(v, depth + 1);
      if (hit) return hit;
    }
    return "";
  }
  function imgOf(item) {
    if (!item) return "";
    return fixUrl(findImg(item));
  }
  function fixUrl(u) {
    u = String(u || "").trim();
    if (!u || u.startsWith("data:")) return u;
    if (u.startsWith("//")) return "https:" + u;
    return u.replace(/^http:\/\//i, "https://");
  }
  // goes through our own image proxy (see /api/img) — beats hotlink protection
  function viaProxy(u) { return /^https?:\/\//i.test(u) ? "/api/img?u=" + encodeURIComponent(u) : u; }
  // <img> that never stays blank: direct → proxy → series detail image → placeholder
  function pic(item, cls = "") {
    const src = imgOf(item);
    const slug = item && item.slug ? esc(item.slug) : "";
    return `<img class="${cls}" ${src ? `src="${esc(src)}" data-orig="${esc(src)}"` : `src="${PLACEHOLDER}" data-need="1"`} data-slug="${slug}" data-title="${esc((item && item.title) || "")}" alt="${esc((item && item.title) || "")}" decoding="async" referrerpolicy="no-referrer" onerror="DongRunRender.imgFail(this)">`;
  }
  // 2 lapis cadangan terakhir: halaman detail (donghive/animexin) → cari judul sama di Animexin
  const detailCache = new Map();
  function fetchImage(slug, title) {
    const key = slug || ("t:" + title);
    if (!detailCache.has(key)) {
      detailCache.set(key, (async () => {
        let u = "";
        if (slug) { try { u = imgOf(await DongRunAPI.detail(slug)); } catch (_) {} }
        if (!u && title && typeof DongRunAX !== "undefined") {
          try {
            const n = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
            const items = await DongRunAX.search(title);
            const hit = items.find((i) => n(i.title) === n(title) && i.image) || items.find((i) => i.image && (n(i.title).includes(n(title)) || n(title).includes(n(i.title))));
            if (hit) u = fixUrl(hit.image);
          } catch (_) {}
        }
        return u;
      })());
    }
    return detailCache.get(key);
  }
  const viaWeserv = (u) => "https://images.weserv.nl/?url=" + encodeURIComponent(String(u).replace(/^https?:\/\//i, "")) + "&w=500&output=webp";
  // rantai: langsung → proxy sendiri (/api/img) → weserv → gambar dari detail/pencarian → placeholder
  function imgFail(el) {
    const step = +(el.dataset.step || 0);
    el.dataset.step = step + 1;
    const orig = el.dataset.orig || "";
    if (orig && step === 0) { el.src = viaProxy(orig); return; }
    if (orig && step === 1) { el.src = viaWeserv(orig); return; }
    if (step <= 2 && (el.dataset.slug || el.dataset.title)) {
      el.dataset.step = 3;
      fetchImage(el.dataset.slug, el.dataset.title).then((u) => {
        if (u && u !== orig) { el.dataset.orig = u; el.dataset.step = 0; el.src = u; } else { el.onerror = null; el.src = PLACEHOLDER; }
      });
      return;
    }
    el.onerror = null; el.src = PLACEHOLDER;
  }
  // gambar yang datanya kosong dari awal: isi dari detail/pencarian
  function hydrate(root = document) {
    root.querySelectorAll("img[data-need]").forEach((el) => {
      el.removeAttribute("data-need");
      if (!el.dataset.slug && !el.dataset.title) return;
      fetchImage(el.dataset.slug, el.dataset.title).then((u) => { if (u) { el.dataset.orig = u; el.dataset.step = 0; el.src = u; } });
    });
  }

  // ---------- small bits ----------
  function badgeClass(status = "") {
    const s = status.toLowerCase();
    if (s.includes("ongoing")) return "b-ongoing";
    if (s.includes("complet")) return "b-completed";
    return "b-upcoming";
  }
  const ICON = {
    chev: `<svg class="chev" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>`,
    fire: `<svg class="fire" viewBox="0 0 24 24"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z"/></svg>`,
    play: `<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>`,
    bell: `<svg viewBox="0 0 24 24"><path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0"/></svg>`,
    more: `<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>`,
    star: `<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z"/></svg>`,
    back: `<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>`,
    bookmark: `<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>`,
    plus: `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`,
    share: `<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg>`,
    trash: `<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>`,
    close: `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
    check: `<svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
    camera: `<svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/></svg>`,
    calendar: `<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 11h16"/></svg>`,
    down: `<svg class="dn" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>`,
    verified: `<svg class="vf" viewBox="0 0 24 24"><path d="M12 2.5l2.4 1.8 3 .1.9 2.9 2.4 1.8-.9 2.8.9 2.8-2.4 1.8-.9 2.9-3 .1L12 21.5l-2.4-1.8-3-.1-.9-2.9-2.4-1.8.9-2.8-.9-2.8 2.4-1.8.9-2.9 3-.1z"/><path d="M8.5 12.2l2.4 2.4 4.6-4.8" class="tick"/></svg>`,
  };

  // ---------- cards ----------
  // poster with title overlay (rails)
  function card(item) {
    const ep = item.latestEpisode ? `<span class="c-ep">EP ${esc(item.latestEpisode)}</span>` : "";
    return `
      <a class="card" href="#/anime/${encodeURIComponent(item.slug)}">
        <div class="c-poster">
          ${pic(item)}
          ${ep}
          <div class="c-over"><span>${esc(item.title)}</span></div>
        </div>
      </a>`;
  }
  // poster with title beneath (grids)
  function gridCard(item) {
    const ep = item.latestEpisode ? `<span class="c-ep">EP ${esc(item.latestEpisode)}</span>` : "";
    return `
      <a class="gcard" href="#/anime/${encodeURIComponent(item.slug)}">
        <div class="c-poster">
          ${pic(item)}
          ${item.status ? `<span class="c-badge ${badgeClass(item.status)}">${esc(item.status)}</span>` : ""}
          ${ep}
        </div>
        <div class="g-title">${esc(item.title)}</div>
        <div class="g-sub">${esc(item.type || "Donghua")}</div>
      </a>`;
  }
  function rail(items = []) {
    if (!items.length) return empty("Belum ada judul di kategori ini.");
    return `<div class="rail">${items.map(card).join("")}</div>`;
  }
  function grid(items = []) {
    if (!items.length) return empty("Tidak ada judul yang cocok.");
    return `<div class="grid">${items.map(gridCard).join("")}</div>`;
  }
  // numbered list row (Popular Saat Ini)
  function rankRow(item, i) {
    const meta = [item.type || "Donghua", item.latestEpisode ? `${item.latestEpisode} Episode` : item.status].filter(Boolean).join(" • ");
    return `
      <a class="row" href="#/anime/${encodeURIComponent(item.slug)}">
        <span class="rank">${i + 1}</span>
        <div class="row-card">
          <div class="thumb">${pic(item)}</div>
          <div class="row-info"><b>${esc(item.title)}</b><small>${esc(meta)}</small></div>
          ${i === 0 ? ICON.fire : ICON.chev}
        </div>
      </a>`;
  }
  function rankList(items = []) {
    if (!items.length) return empty("Belum ada data.");
    return `<div class="rank-list">${items.map(rankRow).join("")}</div>`;
  }

  // ---------- states ----------
  function loading(msg = "Memuat…") {
    return `<div class="state"><div class="ring"></div><p>${esc(msg)}</p></div>`;
  }
  function empty(msg = "Tidak ada data.") {
    return `<div class="state"><h3>Kosong</h3><p>${esc(msg)}</p></div>`;
  }
  function error(msg = "Terjadi kesalahan saat memuat data.") {
    return `<div class="state"><h3>Gagal memuat</h3><p>${esc(msg)}</p><button class="btn btn-ghost" onclick="location.reload()">Coba lagi</button></div>`;
  }
  function pager(page, hasMore, prev, next) {
    return `
      <div class="pager">
        <button ${prev} ${page <= 1 ? "disabled" : ""}>&larr; Sebelumnya</button>
        <span>Hal. ${page}</span>
        <button ${next} ${hasMore ? "" : "disabled"}>Berikutnya &rarr;</button>
      </div>`;
  }
  function chips(items, isActive, href, cls = "") {
    return `<div class="chips ${cls}">${items.map((it) => `<a href="${href(it)}" class="chip${isActive(it) ? " active" : ""}">${esc(it.label)}</a>`).join("")}</div>`;
  }
  function pageHead(title, back = true, right = "") {
    return `<div class="page-head">${back ? `<button class="icon-btn" onclick="history.length>1?history.back():(location.hash='#/')" aria-label="Kembali">${ICON.back}</button>` : ""}<h1>${esc(title)}</h1>${right ? `<span class="ph-r">${right}</span>` : ""}</div>`;
  }
  function sectionHead(title, href, label = "Lihat Semua", icon = "") {
    return `<div class="sec-head"><h2>${esc(title)}${icon}</h2>${href ? `<a href="${href}">${label} ${ICON.chev}</a>` : ""}</div>`;
  }

  return { esc, slugToTitle, imgOf, fixUrl, pic, imgFail, hydrate, badgeClass, ICON, PLACEHOLDER, card, gridCard, rail, grid, rankRow, rankList, loading, empty, error, pager, chips, pageHead, sectionHead };
})();
