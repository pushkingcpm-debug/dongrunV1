/* DongRun — hash router + halaman */
(() => {
  const app = document.getElementById("app");
  const R = DongRunRender;
  const API = DongRunAPI;
  const AX = DongRunAX;
  const S = DongRunStore;
  const I = R.ICON;

  const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const DAY_SHORT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
  const DAY_FULL = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

  let heroTimer = null;
  let msgHandler = null;

  // ---------- utils ----------
  const qs = (o) => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => v != null && p.set(k, v)); return p.toString(); };
  const num = (v) => { const m = String(v ?? "").match(/[\d.]+/); return m ? parseFloat(m[0]) : NaN; };
  const toGenreSlug = (n) => n.toLowerCase().trim().replace(/\s+/g, "-");
  function setTab(key) {
    document.querySelectorAll("[data-tab]").forEach((a) => a.classList.toggle("active", a.dataset.tab === key));
  }
  function mode(m) { document.body.dataset.mode = m; } // "" (tanpa topbar) | "home" (topbar transparan di atas hero) | "bare"
  function done() { R.hydrate(app); }
  function toast(msg) {
    let t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 1800);
  }
  const GENRES = ["Action", "Fantasy", "Adventure", "Romance", "Comedy", "Supernatural", "Xianxia", "Martial Arts", "Drama", "Historical", "Cultivation", "Demons", "Game", "Isekai", "Mystery", "Psychological", "Reincarnation", "Sci-fi", "Super Power", "Urban Fantasy", "War", "Wuxia"];
  const GENRE_LABEL = { Action: "Aksi", Fantasy: "Fantasi", Adventure: "Petualangan", Comedy: "Komedi", "Martial Arts": "Seni Bela Diri", Historical: "Sejarah", Mystery: "Misteri", Game: "Game", War: "Perang" };

  // cari judul yang sama di Animexin (cache per judul)
  const axMatch = new Map();
  const normT = (t = "") => t.toLowerCase().replace(/[^a-z0-9]/g, "");
  function findAxSeries(title) {
    const key = normT(title);
    if (!axMatch.has(key)) {
      axMatch.set(key, AX.search(title).then((items) => {
        return items.find((i) => normT(i.title) === key) || items.find((i) => { const n = normT(i.title); return n && key && (n.includes(key) || key.includes(n)); }) || null;
      }).catch(() => null));
    }
    return axMatch.get(key);
  }

  // cek apakah sebuah server benar-benar bisa diputar.
  //  - Dailymotion: tanya API publiknya (video masih ada, tidak private, boleh di-embed).
  //  - Host lain: cek host-nya bisa dijangkau (no-cors); gagal jaringan/timeout = server mati.
  // Kalau pengecekan sendiri tidak bisa dilakukan, server dianggap bisa supaya tidak salah buang.
  const probe = new Map();
  function isPlayable(url) {
    url = String(url);
    if (probe.has(url)) return probe.get(url);
    const m = url.match(/[?&]video=([a-z0-9]+)/i) || url.match(/dailymotion\.com\/(?:embed\/)?video\/([a-z0-9]+)/i);
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
    let p;
    if (m) {
      p = fetch(`https://api.dailymotion.com/video/${m[1]}?fields=embeddable,private,status`, { signal: ctl.signal })
        .then(async (r) => {
          if (r.status === 404 || r.status === 403) return false;
          if (!r.ok) return true;
          const j = await r.json();
          return j.embeddable !== false && j.private !== true && (!j.status || j.status === "published");
        })
        .catch(() => true);
    } else {
      p = fetch(url, { mode: "no-cors", signal: ctl.signal, cache: "no-store" })
        .then(() => true)
        .catch(() => false);
    }
    p = p.finally(() => clearTimeout(t));
    probe.set(url, p);
    return p;
  }

  // gabungkan dua sumber selang-seling, buang judul kembar
  function merge(a, b) {
    a = a || []; b = b || [];
    const seen = new Set(), out = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      for (const x of [a[i], b[i]]) {
        if (!x) continue;
        const k = normT(x.title);
        if (k && !seen.has(k)) { seen.add(k); out.push(x); }
      }
    }
    return out;
  }
  // jalankan dua sumber; satu gagal tidak apa-apa, dua-duanya gagal baru error
  async function both(pa, pb) {
    const [x, y] = await Promise.allSettled([pa, pb]);
    const A = x.status === "fulfilled" ? x.value : [], B = y.status === "fulfilled" ? y.value : [];
    if (x.status === "rejected" && y.status === "rejected") throw x.reason;
    return merge(A, B);
  }
  const safe = (p) => p.catch(() => []);

  // ---------- HOME ----------
  async function viewHome() {
    setTab("home"); mode("home");
    app.innerHTML = R.loading("Menyiapkan beranda…");
    try {
      const [latest, popular, ongoing, upcoming, completed] = await Promise.all([
        both(API.list("latest", 1), AX.list("latest", 1)),
        both(API.popular("weekly", 1), AX.popular(1)).catch(() => []),
        both(API.list("ongoing", 1), AX.list("ongoing", 1)),
        both(API.list("upcoming", 1), AX.list("upcoming", 1)).catch(() => []),
        both(API.list("completed", 1), AX.list("completed", 1)).catch(() => []),
      ]);
      const trending = (popular && popular.length ? popular : latest) || [];
      const heroes = trending.slice(0, 5);
      const cont = S.history().slice(0, 1)[0];

      app.innerHTML = `
        ${heroes.length ? heroHtml(heroes) : ""}
        ${cont ? continueHtml(cont) : ""}
        ${R.sectionHead("Trending Donghua", "#/jelajah/populer", "Lihat Semua", I.fire)}
        ${R.rail(trending)}
        ${R.sectionHead("Update Terbaru", "#/browse/latest")}
        ${R.rail(latest)}
        ${R.sectionHead("Sedang Tayang", "#/browse/ongoing")}
        ${R.rail(ongoing)}
        ${upcoming && upcoming.length ? R.sectionHead("Akan Tayang", "#/browse/upcoming") + R.rail(upcoming) : ""}
        ${completed && completed.length ? R.sectionHead("Tamat", "#/browse/completed") + R.rail(completed) : ""}
      `;
      if (heroes.length) startHero(heroes.length);
      done();
    } catch (e) { app.innerHTML = R.error(e.message); }
  }

  function heroHtml(items) {
    return `
      <section class="hero" id="hero">
        ${items.map((it, i) => `
          <div class="hero-slide${i === 0 ? " on" : ""}">
            ${R.pic(it, "hero-img")}
            <div class="hero-shade"></div>
            <div class="hero-body">
              <h1>${R.esc(it.title)}</h1>
              <p>Donghua Terbaik Sepanjang Masa!</p>
              <div class="hero-cta">
                <a class="btn btn-red" href="#/anime/${encodeURIComponent(it.slug)}">${I.play} Tonton Sekarang</a>
                <button class="btn-round" data-wl='${R.esc(JSON.stringify({ slug: it.slug, title: it.title, image: R.imgOf(it), type: it.type, status: it.status, latestEpisode: it.latestEpisode }))}' aria-label="Watchlist">${S.inWatchlist(it.slug) ? I.bookmark : I.plus}</button>
              </div>
            </div>
          </div>`).join("")}
        <div class="dots">${items.map((_, i) => `<i class="${i === 0 ? "on" : ""}" data-i="${i}"></i>`).join("")}</div>
      </section>`;
  }
  function startHero(n) {
    clearInterval(heroTimer);
    const hero = document.getElementById("hero");
    if (!hero) return;
    const slides = hero.querySelectorAll(".hero-slide"), dots = hero.querySelectorAll(".dots i");
    let cur = 0;
    const go = (i) => {
      cur = (i + n) % n;
      slides.forEach((s, k) => s.classList.toggle("on", k === cur));
      dots.forEach((d, k) => d.classList.toggle("on", k === cur));
    };
    dots.forEach((d) => d.addEventListener("click", () => go(+d.dataset.i)));
    let x0 = null;
    hero.addEventListener("touchstart", (e) => (x0 = e.touches[0].clientX), { passive: true });
    hero.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1)); x0 = null; });
    if (n > 1) heroTimer = setInterval(() => go(cur + 1), 5500);
  }
  function continueHtml(h) {
    return `
      ${R.sectionHead("Lanjutkan Menonton", "#/history")}
      <a class="cont" href="#/watch/${encodeURIComponent(h.episodeSlug)}">
        <div class="cont-thumb">${R.pic({ image: h.image, slug: h.slug, title: h.title })}</div>
        <div class="cont-info"><b>${R.esc(h.title)}</b><small>Episode ${R.esc(h.episode)}</small></div>
        <span class="cont-play">${I.play}</span>
        <i class="cont-bar"><u></u></i>
      </a>`;
  }

  // ---------- EXPLORE ----------
  const POP_SEARCH = [["Soul Land 2", "Soul Land 2"], ["Perfect World", "Perfect World"], ["BTTH", "Battle Through the Heavens"]];
  async function viewExplore(params) {
    setTab("explore"); mode("");
    const showAll = params.get("g") === "all";
    const list = showAll ? GENRES : GENRES.slice(0, 7);
    const genreChips = list.map((g) => `<a class="chip${g === "Action" ? " hot" : ""}" href="#/genre/${toGenreSlug(g)}">${R.esc(GENRE_LABEL[g] || g)}</a>`).join("");
    app.innerHTML = `
      <form class="searchbar" id="exSearch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.5-4.5"/></svg><input id="exInput" type="search" placeholder="Cari donghua..." autocomplete="off"></form>
      <div class="sec-head tight"><h2>Pencarian Populer</h2></div>
      <div class="chips wrap">${POP_SEARCH.map(([l, q]) => `<a class="chip" href="#/search?${qs({ q })}">${R.esc(l)}</a>`).join("")}</div>
      <div class="sec-head"><h2>Genre</h2><a href="#/genres">Lihat Semua ${I.chev}</a></div>
      <div class="chips wrap">${genreChips}<a class="chip more-chip" href="#/explore?${qs({ g: showAll ? null : "all" })}">${showAll ? "Ringkas" : "Lainnya"} <svg viewBox="0 0 24 24" class="${showAll ? "up" : ""}"><path d="M6 9l6 6 6-6"/></svg></a></div>
      ${R.sectionHead("Sedang Tayang", "#/browse/ongoing")}
      <div id="exList">${R.loading()}</div>`;
    bindExSearch(params);
    try {
      const data = await both(API.list("ongoing", 1), AX.list("ongoing", 1));
      document.getElementById("exList").innerHTML = R.rail((data || []).slice(0, 18));
      done();
    } catch (e) { document.getElementById("exList").innerHTML = R.error(e.message); }
  }
  function bindExSearch(params) {
    const f = document.getElementById("exSearch"), inp = document.getElementById("exInput");
    if (!f) return;
    f.addEventListener("submit", (e) => { e.preventDefault(); const q = inp.value.trim(); if (q) location.hash = `#/search?${qs({ q })}`; });
    if (params.get("focus")) setTimeout(() => inp.focus(), 60);
  }

  async function viewPopular(period) {
    setTab("explore"); mode("");
    const P = [{ key: "weekly", label: "Mingguan" }, { key: "monthly", label: "Bulanan" }, { key: "all", label: "Sepanjang Masa" }];
    period = period || "weekly";
    app.innerHTML = `${R.pageHead("Populer")}${R.chips(P, (p) => p.key === period, (p) => `#/jelajah/populer/${p.key}`, "scroll")}<div id="pl">${R.loading()}</div>`;
    try { document.getElementById("pl").innerHTML = R.rankList(await both(API.popular(period, 1), AX.popular(1))); done(); }
    catch (e) { document.getElementById("pl").innerHTML = R.error(e.message); }
  }

  function viewGenres() {
    setTab("explore"); mode("");
    app.innerHTML = `${R.pageHead("Semua Genre")}<div class="chips wrap">${GENRES.map((g) => `<a class="chip" href="#/genre/${toGenreSlug(g)}">${R.esc(GENRE_LABEL[g] || g)}</a>`).join("")}</div>`;
  }

  // ---------- BROWSE / GENRE / SEARCH ----------
  const BROWSE_TABS = [
    { key: "latest", label: "Terbaru" }, { key: "ongoing", label: "Ongoing" }, { key: "completed", label: "Tamat" },
    { key: "upcoming", label: "Akan Tayang" }, { key: "hiatus", label: "Hiatus" },
  ];
  async function viewBrowse(cat, page) {
    page = Math.max(1, parseInt(page || "1", 10));
    setTab("explore"); mode("");
    const head = `${R.pageHead("Jelajah")}${R.chips(BROWSE_TABS, (t) => t.key === cat, (t) => `#/browse/${t.key}`, "scroll")}`;
    app.innerHTML = head + R.loading();
    try {
      const data = await both(API.list(cat, page), AX.list(cat, page));
      app.innerHTML = head + R.grid(data) + R.pager(page, data && data.length > 0, `onclick="location.hash='#/browse/${cat}/${page - 1}'"`, `onclick="location.hash='#/browse/${cat}/${page + 1}'"`);
      done();
    } catch (e) { app.innerHTML = head + R.error(e.message); }
  }
  async function viewSeason(slug, page) {
    page = Math.max(1, parseInt(page || "1", 10));
    setTab("explore"); mode("");
    const head = R.pageHead("Season: " + R.slugToTitle(slug));
    app.innerHTML = head + R.loading();
    try {
      const data = await AX.season(slug, page);
      app.innerHTML = head + R.grid(data) + R.pager(page, data && data.length > 0, `onclick="location.hash='#/season/${slug}/${page - 1}'"`, `onclick="location.hash='#/season/${slug}/${page + 1}'"`);
      done();
    } catch (e) { app.innerHTML = head + R.error(e.message); }
  }
  async function viewStudio(slug, page) {
    page = Math.max(1, parseInt(page || "1", 10));
    setTab("explore"); mode("");
    const head = R.pageHead("Studio: " + R.slugToTitle(slug));
    app.innerHTML = head + R.loading();
    try {
      const data = await both(API.studio(slug, page), AX.studio(slug, page));
      app.innerHTML = head + R.grid(data) + R.pager(page, data && data.length > 0, `onclick="location.hash='#/studio/${slug}/${page - 1}'"`, `onclick="location.hash='#/studio/${slug}/${page + 1}'"`);
      done();
    } catch (e) { app.innerHTML = head + R.error(e.message); }
  }
  async function viewGenre(genre, page) {
    page = Math.max(1, parseInt(page || "1", 10));
    setTab("explore"); mode("");
    const head = R.pageHead("Genre: " + R.slugToTitle(genre));
    app.innerHTML = head + R.loading();
    try {
      const data = await both(API.genre(genre, page), AX.genre(genre, page));
      app.innerHTML = head + R.grid(data) + R.pager(page, data && data.length > 0, `onclick="location.hash='#/genre/${genre}/${page - 1}'"`, `onclick="location.hash='#/genre/${genre}/${page + 1}'"`);
      done();
    } catch (e) { app.innerHTML = head + R.error(e.message); }
  }
  async function viewSearch(q) {
    setTab("explore"); mode("");
    app.innerHTML = `${R.pageHead("Hasil Pencarian")}<form class="searchbar" id="exSearch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.5-4.5"/></svg><input id="exInput" type="search" value="${R.esc(q)}" placeholder="Cari donghua..."></form><div id="sr">${R.loading("Mencari…")}</div>`;
    bindExSearch(new URLSearchParams());
    try {
      const [a, b] = await Promise.allSettled([API.search(q), AX.search(q)]);
      const A = a.status === "fulfilled" ? a.value || [] : [];
      const B = b.status === "fulfilled" ? b.value || [] : [];
      if (!A.length && !B.length && a.status === "rejected" && b.status === "rejected") throw a.reason;
      const seen = new Set(A.map((i) => normT(i.title)));
      const data = A.concat(B.filter((i) => !seen.has(normT(i.title))));
      document.getElementById("sr").innerHTML = `<p class="muted">${data.length} judul untuk “${R.esc(q)}”</p>${R.grid(data)}`;
      done();
    } catch (e) { document.getElementById("sr").innerHTML = R.error(e.message); }
  }

  // ---------- DETAIL ----------
  const typeLabel = (t) => (!t || /^ona$/i.test(t) ? "Donghua" : t);
  async function viewDetail(slug, params) {
    setTab(""); mode("bare");
    let tab = params.get("t") || "detail";
    app.innerHTML = R.loading("Memuat detail…");
    try {
      const d = AX.isAx(slug) ? await AX.detail(slug) : await API.detail(slug);
      const eps = d.episodes || [];
      const item = { slug, title: d.title, image: R.imgOf(d), type: d.type, status: d.status, latestEpisode: eps[0] && eps[0].episode };
      const hist = S.history().find((h) => h.slug === slug);
      const first = eps.length ? eps[eps.length - 1] : null; // API lists newest first
      const playEp = hist ? eps.find((e) => e.slug === hist.episodeSlug) || first : first;
      const saved = S.inWatchlist(slug);
      const synopsis = d.synopsis || "Sinopsis belum tersedia.";
      const genres = d.genres || [];

      app.innerHTML = `
        <section class="d-hero">
          ${R.pic(item, "d-bg")}
          <div class="d-shade"></div>
          <div class="d-bar">
            <button class="icon-btn glass" onclick="history.length>1?history.back():(location.hash='#/')" aria-label="Kembali">${I.back}</button>
            <span class="d-bar-r">
              <button class="icon-btn glass" id="shareBtn" aria-label="Bagikan">${I.share}</button>
              <button class="icon-btn glass" id="moreBtn" aria-label="Lainnya">${I.more}</button>
            </span>
          </div>
          <div class="pop" id="pop" hidden>
            <button id="popCopy">Salin link</button>
            <button id="popWl">${saved ? "Hapus dari Watchlist" : "Tambah ke Watchlist"}</button>
          </div>
          <div class="d-main">
            <h1>${R.esc(d.title)}</h1>
            <div class="d-rate">${d.rating ? `${I.star}<b>${R.esc(d.rating)}</b>` : ""}</div>
            <div class="chips"><span class="chip solid">${R.esc(typeLabel(d.type))}</span>${genres.slice(0, 2).map((g) => `<span class="chip solid">${R.esc(GENRE_LABEL[g] || g)}</span>`).join("")}</div>
          </div>
        </section>

        <div class="d-body">
          <p class="d-short">${R.esc(synopsis)}</p>
          <div class="d-cta">
            ${playEp ? `<a class="btn btn-red wide" href="#/watch/${encodeURIComponent(playEp.slug)}">${I.play} ${hist ? "Lanjutkan Ep " + R.esc(playEp.episode) : "Tonton Sekarang"}</a>` : `<span class="btn btn-ghost wide disabled">Belum ada episode</span>`}
            <button class="btn-sq" id="wlBtn" aria-label="Watchlist">${I.bookmark}</button>
          </div>
          <div class="tabs3">
            <a href="#/anime/${encodeURIComponent(slug)}" class="${tab === "detail" ? "active" : ""}">Detail</a>
            <a href="#/anime/${encodeURIComponent(slug)}?t=episode" class="${tab === "episode" ? "active" : ""}">Episode</a>
            <a href="#/anime/${encodeURIComponent(slug)}?t=komentar" class="${tab === "komentar" ? "active" : ""}">Komentar</a>
          </div>
          <div id="dTab"></div>
        </div>`;

      const wl = document.getElementById("wlBtn"), popWl = document.getElementById("popWl"), pop = document.getElementById("pop");
      wl.classList.toggle("on", saved);
      const toggleWl = () => { const on = S.toggleWatchlist(item); wl.classList.toggle("on", on); popWl.textContent = on ? "Hapus dari Watchlist" : "Tambah ke Watchlist"; toast(on ? "Ditambahkan ke Watchlist" : "Dihapus dari Watchlist"); };
      wl.addEventListener("click", toggleWl);
      popWl.addEventListener("click", () => { pop.hidden = true; toggleWl(); });
      document.getElementById("moreBtn").addEventListener("click", (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; });
      document.getElementById("popCopy").addEventListener("click", async () => { pop.hidden = true; try { await navigator.clipboard.writeText(location.href); toast("Link disalin"); } catch (_) { toast("Gagal menyalin link"); } });
      document.querySelector(".d-body").addEventListener("click", () => { pop.hidden = true; });
      document.getElementById("shareBtn").addEventListener("click", async () => {
        try { if (navigator.share) await navigator.share({ title: d.title, url: location.href }); else { await navigator.clipboard.writeText(location.href); toast("Link disalin"); } } catch (_) {}
      });

      const box = document.getElementById("dTab");
      if (tab === "episode") {
        box.innerHTML = episodeGrid(eps, hist && hist.episodeSlug);
      } else if (tab === "komentar") {
        box.innerHTML = commentsHtml(slug);
        bindComments(slug, box);
      } else {
        const info = [["Status", d.status], ["Studio", d.studio], ["Durasi", d.duration], ["Tipe", typeLabel(d.type)], ["Rilis", d.released], ["Episode", d.totalEpisodes ?? (eps.length || null)], ["Negara", d.country]].filter((r) => r[1]);
        box.innerHTML = `
          <dl class="info-rows">${info.map(([k, v]) => `<div><dt>${k}</dt><dd>: ${k === "Studio" ? `<a href="#/studio/${encodeURIComponent(toGenreSlug(String(v)))}" class="lnk">${R.esc(v)}</a>` : R.esc(v)}</dd></div>`).join("")}</dl>
          <div class="sec-head"><h2>Sinopsis</h2><button class="more-link" id="synBtn">Lihat Selengkapnya <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button></div>
          <p class="syn clamp" id="syn">${R.esc(synopsis)}</p>
          <div class="chips wrap">${genres.map((g) => `<a class="chip" href="#/genre/${encodeURIComponent(toGenreSlug(g))}">${R.esc(GENRE_LABEL[g] || g)}</a>`).join("")}</div>
          ${eps.length ? `<div class="sec-head"><h2>Episode Terbaru</h2><a href="#/anime/${encodeURIComponent(slug)}?t=episode">Semua ${I.chev}</a></div>${episodeGrid(eps.slice(0, 10), hist && hist.episodeSlug)}` : ""}`;
        const sb = document.getElementById("synBtn"), sy = document.getElementById("syn");
        sb.addEventListener("click", () => { const open = sy.classList.toggle("clamp") === false; sb.classList.toggle("open", open); sb.firstChild.textContent = open ? "Ringkas " : "Lihat Selengkapnya "; });
      }
      done();
    } catch (e) { app.innerHTML = R.pageHead("Detail") + R.error(e.message); }
  }
  function episodeGrid(eps, curSlug, cls = "") {
    if (!eps.length) return R.empty("Belum ada episode yang tayang.");
    return `<div class="ep-nums ${cls}">${eps.map((e) => `<a href="#/watch/${encodeURIComponent(e.slug)}" class="${e.slug === curSlug ? "on" : ""}" title="${R.esc(e.date || "")}">${R.esc(e.episode ?? "")}</a>`).join("")}</div>`;
  }
  function commentsHtml(slug) {
    const list = S.comments(slug);
    return `
      <form class="cmt-form" id="cmtForm"><input id="cmtIn" maxlength="300" placeholder="Tulis komentar…" autocomplete="off"><button class="btn btn-red" type="submit">Kirim</button></form>
      <div class="cmts">${list.length ? list.map((c) => `<div class="cmt"><span class="av">${R.esc(c.name.charAt(0).toUpperCase())}</span><div><b>${R.esc(c.name)}</b><p>${R.esc(c.text)}</p></div></div>`).join("") : `<p class="muted">Belum ada komentar. Jadi yang pertama!</p>`}</div>`;
  }
  function bindComments(slug, box) {
    box.querySelector("#cmtForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const v = box.querySelector("#cmtIn").value.trim();
      if (!v) return;
      S.addComment(slug, v);
      box.innerHTML = commentsHtml(slug); bindComments(slug, box);
    });
  }

  // ---------- WATCH ----------
  async function viewWatch(epSlug) {
    setTab(""); mode("bare");
    app.innerHTML = R.loading("Menyiapkan pemutar…");
    try {
      const isAxEp = AX.isAx(epSlug);
      const ep = isAxEp ? await AX.episode(epSlug) : await API.episode(epSlug);
      const seriesSlug = ep.series && ep.series.slug;
      let sd = null;
      if (seriesSlug) { try { sd = isAxEp ? await AX.detail(seriesSlug) : await API.detail(seriesSlug); } catch (_) {} }
      const eps = (sd && sd.episodes) || [];
      const sorted = eps.slice().sort((a, b) => num(a.episode) - num(b.episode));
      const idx = sorted.findIndex((e) => e.slug === epSlug);
      const cur = idx >= 0 ? sorted[idx] : null;
      const epNo = (cur && cur.episode) ?? ep.episode ?? "";
      const next = idx >= 0 ? sorted.slice(idx + 1, idx + 6) : [];
      const prev = idx > 0 ? sorted[idx - 1] : null;
      const image = R.imgOf(sd) || R.imgOf(ep.series);

      // servers: primary stream + alternates (if API gives them)
      const servers = [];
      const add = (url) => { url = R.fixUrl(url); if (url && !servers.some((s) => s.url === url)) servers.push({ url }); };
      add(ep.stream && ep.stream.url);
      add(ep.source && ep.source.player);
      [].concat(ep.servers || ep.mirrors || []).forEach((s) => typeof s === "string" ? add(s) : add(s.url || s.embed));
      (ep.players || []).forEach((u) => add(u));
      const withApi = (u) => (/dailymotion\.com/.test(u) && !/api=/.test(u) ? u + (u.includes("?") ? "&" : "?") + "api=postMessage" : u);
      const srvOpts = () => servers.map((_, i) => `<option value="${i}">${i === 0 ? "DR" : "Server " + (i + 1)}</option>`).join("");

      if (seriesSlug && sd) S.addHistory({ slug: seriesSlug, title: sd.title, image, episode: epNo, episodeSlug: epSlug });

      app.innerHTML = `
        <div class="player-top">
          <div class="player" id="player">
            ${servers.length ? `<iframe id="frame" src="${R.esc(withApi(servers[0].url))}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe>` : R.error("Sumber video tidak tersedia untuk episode ini.")}
            <button class="icon-btn glass p-back" onclick="history.length>1?history.back():(location.hash='#/')" aria-label="Kembali">${I.back}</button>
          </div>
        </div>
        <div class="w-body">
          <h1>${R.esc((sd && sd.title) || ep.title || "")}</h1>
          <p class="w-ep">Episode ${R.esc(epNo)}</p>
          <div class="w-ctrl">
            <label class="sel"><select id="srvSel" aria-label="Server">${srvOpts()}</select>${I.down}</label>
            ${next[0] ? `<a class="w-next" href="#/watch/${encodeURIComponent(next[0].slug)}">Next Ep ${I.chev}</a>` : `<span class="w-next off">Next Ep ${I.chev}</span>`}
          </div>
          <div class="tabs2" id="wTabs"><button class="on" data-t="eps">Episode</button><button data-t="info">Info</button></div>
          <div id="wEps">${sorted.length ? episodeGrid(sorted, epSlug, "five") : R.empty("Daftar episode tidak tersedia.")}</div>
          <div id="wInfo" hidden>
            ${sd && sd.synopsis ? `<p class="syn">${R.esc(sd.synopsis.length > 320 ? sd.synopsis.slice(0, 320) + "…" : sd.synopsis)}</p>` : ""}
            <div class="toggle-row"><span><svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/></svg>Auto Next Episode</span><label class="sw"><input type="checkbox" id="autoNext" ${S.autoNext() ? "checked" : ""}><i></i></label></div>
            <div class="w-nav">
              ${prev ? `<a class="btn btn-ghost" href="#/watch/${encodeURIComponent(prev.slug)}">← Ep ${R.esc(prev.episode)}</a>` : "<span></span>"}
              ${seriesSlug ? `<a class="btn btn-ghost" href="#/anime/${encodeURIComponent(seriesSlug)}">Detail</a>` : ""}
            </div>
            <div id="dlBox"></div>
          </div>
        </div>`;

      const epsBox = document.getElementById("wEps");
      const curEl = epsBox.querySelector(".on");
      if (curEl) epsBox.scrollTop = Math.max(0, curEl.offsetTop - epsBox.clientHeight / 2);
      document.getElementById("wTabs").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-t]");
        if (!b) return;
        document.querySelectorAll("#wTabs button").forEach((x) => x.classList.toggle("on", x === b));
        document.getElementById("wEps").hidden = b.dataset.t !== "eps";
        document.getElementById("wInfo").hidden = b.dataset.t !== "info";
      });

      const setFrame = (url) => {
        let fr = document.getElementById("frame");
        if (!fr) { fr = document.createElement("iframe"); fr.id = "frame"; fr.allow = "autoplay; fullscreen; picture-in-picture"; fr.allowFullscreen = true; document.getElementById("player").prepend(fr); document.querySelector("#player .state")?.remove(); }
        fr.src = withApi(url);
      };
      document.getElementById("srvSel").addEventListener("change", (e) => { const s = servers[+e.target.value]; if (s) setFrame(s.url); });
      document.getElementById("autoNext").addEventListener("change", (e) => S.setAutoNext(e.target.checked));

      // auto-next: dengarkan event "ended" dari pemutar (jika embed mendukung)
      if (msgHandler) window.removeEventListener("message", msgHandler);
      msgHandler = (ev) => {
        const raw = typeof ev.data === "string" ? ev.data : JSON.stringify(ev.data || "");
        if (!/event=end|"event":"end|"event":"ended|video_end|event=ended/i.test(raw)) return;
        if (S.autoNext() && next[0]) { toast("Lanjut ke Episode " + next[0].episode); location.hash = `#/watch/${encodeURIComponent(next[0].slug)}`; }
      };
      window.addEventListener("message", msgHandler);

      // --- sumber tambahan: cari judul yang sama di Animexin → server cadangan + download ---
      const showDownloads = (list) => {
        if (!list || !list.length) return;
        const by = {};
        list.forEach((d) => { (by[d.language || "Lainnya"] = by[d.language || "Lainnya"] || []).push(d); });
        const box = document.getElementById("dlBox");
        if (!box) return;
        box.innerHTML = `<div class="sec-head"><h2>Download</h2></div>` + Object.entries(by).map(([lang, ds]) => `<div class="dl-lang"><small>${R.esc(lang)}</small><div class="dl-btns">${ds.map((d) => `<a class="dl" href="${R.esc(d.url)}" target="_blank" rel="noopener noreferrer">${R.esc(d.provider || "Link")}${d.quality ? " · " + R.esc(d.quality) : ""}</a>`).join("")}</div></div>`).join("");
      };
      // pilih server yang benar-benar bisa diputar → jadi server utama "DR"; sisanya Server 2, 3, …
      const finalize = async (urls) => {
        const uniq = [...new Set(urls.map(R.fixUrl).filter(Boolean))];
        if (!uniq.length) return;
        const ok = await Promise.all(uniq.map(isPlayable));
        let list = uniq.filter((_, i) => ok[i]);
        if (!list.length) list = uniq; // tidak ada yang terverifikasi → pertahankan semua
        const prevMain = servers[0] && servers[0].url;
        servers.length = 0;
        list.forEach((u) => servers.push({ url: u }));
        const sel = document.getElementById("srvSel");
        if (!sel) return; // halaman sudah berganti
        sel.innerHTML = srvOpts();
        if (servers[0].url !== prevMain) setFrame(servers[0].url);
      };
      if (isAxEp) { showDownloads(ep.downloads); finalize(servers.map((x) => x.url)); }
      else if (sd) {
        findAxSeries(sd.title).then(async (m) => {
          if (!m) return null;
          const axd = await AX.detail(m.slug);
          const hit = (axd.episodes || []).find((e) => num(e.episode) === num(epNo));
          return hit ? AX.episode(hit.slug) : null;
        }).catch(() => null).then((axe) => {
          finalize([...servers.map((x) => x.url), ...((axe && axe.players) || [])]);
          if (axe) showDownloads(axe.downloads);
        });
      } else { finalize(servers.map((x) => x.url)); }
      done();
    } catch (e) { app.innerHTML = R.pageHead("Nonton") + R.error(e.message); }
  }

  // ---------- SCHEDULE ----------
  async function viewSchedule(params) {
    setTab("schedule"); mode("");
    const now = new Date();
    const todayIdx = (now.getDay() + 6) % 7; // Mon=0
    const sel = params.get("d") != null ? Math.min(6, Math.max(0, +params.get("d"))) : todayIdx;
    const monday = new Date(now); monday.setDate(now.getDate() - todayIdx);
    const strip = DAY_SHORT.map((s, i) => { const dt = new Date(monday); dt.setDate(monday.getDate() + i); return `<a href="#/schedule?d=${i}" class="${i === sel ? "on" : ""}"><small>${s}</small><b>${String(dt.getDate()).padStart(2, "0")}</b></a>`; }).join("");
    app.innerHTML = `${R.pageHead("Jadwal Tayang", true, `<a class="icon-btn" href="#/schedule" aria-label="Hari ini">${I.calendar}</a>`)}<div class="week">${strip}</div><div id="sch">${R.loading("Memuat jadwal…")}</div>`;
    try {
      const data = await API.schedule();
      const items = ((data.schedule || data || {})[DAY_ORDER[sel]]) || [];
      const rem = S.reminders();
      document.getElementById("sch").innerHTML = `<p class="muted">${DAY_FULL[sel]} • ${items.length} judul</p>` + (items.length ? `<div class="sch-list">${items.map((it) => `
        <div class="sch-row">
          <a class="sch-link" href="#/anime/${encodeURIComponent(it.slug)}">
            <div class="thumb wide">${R.pic(it)}</div>
            <div class="row-info"><b>${R.esc(it.title)}</b><small>${R.esc(it.time || "—")} WIB${it.episode ? " • Ep " + R.esc(it.episode) : ""}</small></div>
          </a>
          <button class="bell${rem.includes(it.slug) ? " on" : ""}" data-slug="${R.esc(it.slug)}" aria-label="Ingatkan">${I.bell}</button>
        </div>`).join("")}</div>` : R.empty("Tidak ada jadwal di hari ini."));
      document.querySelectorAll(".bell").forEach((b) => b.addEventListener("click", () => {
        if (!S.settings().notif) { toast("Notifikasi dimatikan di Pengaturan"); return; }
        const on = S.toggleReminder(b.dataset.slug); b.classList.toggle("on", on); toast(on ? "Pengingat aktif" : "Pengingat dimatikan");
      }));
      done();
    } catch (e) { document.getElementById("sch").innerHTML = R.error(e.message); }
  }

  // ---------- WATCHLIST / HISTORY ----------
  function viewWatchlist(editing = false) {
    setTab("watchlist"); mode("");
    const list = S.watchlist();
    app.innerHTML = `
      <div class="page-head wl-head"><span class="wl-ico">${I.bookmark}</span><h1>Watchlist</h1>${list.length ? `<button class="icon-btn${editing ? " on" : ""}" id="wlTrash" aria-label="Hapus">${I.trash}</button>` : ""}</div>
      ${list.length ? `<div class="wl-grid${editing ? " edit" : ""}">${list.map((it) => `
        <div class="wcard">
          <a href="#/anime/${encodeURIComponent(it.slug)}"><div class="c-poster">${R.pic(it)}<div class="c-over"><span>${R.esc(it.title)}</span></div></div></a>
          <button class="wx" data-slug="${R.esc(it.slug)}" aria-label="Hapus ${R.esc(it.title)}">${I.close}</button>
        </div>`).join("")}</div>
        ${editing ? `<button class="btn btn-ghost wide" id="wlClear">Hapus Semua</button>` : ""}` : R.empty("Belum ada donghua di watchlist. Tekan ikon bookmark di halaman detail.")}`;
    const tr = document.getElementById("wlTrash");
    if (tr) tr.addEventListener("click", () => viewWatchlist(!editing));
    document.querySelectorAll(".wx").forEach((b) => b.addEventListener("click", () => {
      const it = list.find((x) => x.slug === b.dataset.slug);
      if (it) { S.toggleWatchlist(it); viewWatchlist(true); }
    }));
    const cl = document.getElementById("wlClear");
    if (cl) cl.addEventListener("click", () => { if (confirm("Hapus semua dari watchlist?")) { list.forEach((it) => S.toggleWatchlist(it)); viewWatchlist(false); } });
    done();
  }
  function viewHistory() {
    setTab("profile"); mode("");
    const list = S.history();
    app.innerHTML = `${R.pageHead("Riwayat Tontonan")}${list.length ? `<div class="wl-list">${list.map((h) => `
      <a class="wl-row sch-link" href="#/watch/${encodeURIComponent(h.episodeSlug)}"><div class="thumb">${R.pic({ image: h.image, slug: h.slug, title: h.title })}</div>
      <div class="row-info"><b>${R.esc(h.title)}</b><small>Episode ${R.esc(h.episode)}</small></div>${I.chev}</a>`).join("")}</div><button class="btn btn-ghost wide" id="clrH">Hapus Riwayat</button>` : R.empty("Belum ada riwayat tontonan.")}`;
    const c = document.getElementById("clrH");
    if (c) c.addEventListener("click", () => { if (confirm("Hapus semua riwayat?")) { S.clearHistory(); viewHistory(); } });
    done();
  }

  // ---------- PROFILE ----------
  const QUALITIES = [{ v: "auto", l: "Otomatis" }, { v: "1080p", l: "1080P" }, { v: "720p", l: "720P" }, { v: "480p", l: "480P" }, { v: "360p", l: "360P" }];
  const LANGS = [{ v: "ms", l: "Bahasa Melayu" }, { v: "id", l: "Bahasa Indonesia" }];
  const THEMES = [{ v: "dark", l: "Gelap" }, { v: "amoled", l: "Hitam AMOLED" }];
  const labelOf = (arr, v) => (arr.find((x) => x.v === v) || arr[0]).l;
  const FRAMES = 5;

  function applyTheme() { document.documentElement.dataset.theme = S.settings().theme || "dark"; }

  function sheet(title, opts, cur, pick) {
    const old = document.getElementById("sheet"); if (old) old.remove();
    const el = document.createElement("div");
    el.id = "sheet"; el.className = "sheet-bg";
    el.innerHTML = `<div class="sheet" role="dialog" aria-label="${R.esc(title)}"><h3>${R.esc(title)}</h3>${opts.map((o) => `<button data-v="${R.esc(o.v)}" class="${o.v === cur ? "on" : ""}"><span>${R.esc(o.l)}</span>${o.v === cur ? I.check : ""}</button>`).join("")}</div>`;
    el.addEventListener("click", (e) => {
      if (e.target === el) { el.remove(); return; }
      const b = e.target.closest("button[data-v]");
      if (b) { el.remove(); pick(b.dataset.v); }
    });
    document.body.appendChild(el);
  }
  function fileToDataUrl(file, w, h) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onerror = rej;
      r.onload = () => {
        const img = new Image();
        img.onerror = rej;
        img.onload = () => {
          const c = document.createElement("canvas"); c.width = w; c.height = h;
          const k = Math.max(w / img.width, h / img.height), iw = img.width * k, ih = img.height * k;
          c.getContext("2d").drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
          res(c.toDataURL("image/jpeg", 0.82));
        };
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }
  const avatarHtml = (p, cls = "") => `<span class="avatar f${(p.frame || 0) % FRAMES} ${cls}"><img src="${R.esc(p.avatar || "img/icon.png")}" alt="" class="${p.avatar ? "" : "def"}"></span>`;
  const bannerCss = (p) => `background-image:url('${(p.banner || "img/banner-default.jpg").replace(/'/g, "%27")}')`;

  function viewProfile(params) {
    setTab("profile"); mode("");
    const sub = params.get("p");
    if (sub === "edit") return viewProfileEdit();
    if (sub === "settings") return viewSettings();
    if (sub === "download") { app.innerHTML = `${R.pageHead("Download")}${R.empty("Belum ada unduhan. Tautan unduh tersedia di tab Info pada halaman nonton, jika sumber menyediakannya.")}`; return; }
    if (sub === "data") return viewData();
    if (sub === "about") {
      app.innerHTML = `${R.pageHead("Tentang DONGRUN")}<div class="about"><img src="img/logo.png" alt="DongRun"><p>Nonton Donghua Tanpa Batas.</p><p class="muted">Data judul, episode, dan tautan putar diambil dari API pihak ketiga. DongRun tidak meng-hosting berkas video apa pun.</p><p class="muted">Versi 1.0.0</p></div>`;
      return;
    }
    const p = S.profile(), st = S.settings();
    const menu = [
      ["Riwayat Tontonan", "#/history", `<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>`],
      ["Watchlist Saya", "#/watchlist", `<path d="M12 3.5l2.7 5.5 6 .9-4.4 4.2 1 6L12 17.3 6.7 20l1-6L3.3 9.9l6-.9z"/>`],
      ["Download", "#/profile?p=download", `<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>`],
      ["Pengaturan", "#/profile?p=settings", GEAR],
      ["Bahasa", "", `<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>`, "lang", labelOf(LANGS, st.lang)],
      ["Tema Aplikasi", "", `<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>`, "theme", labelOf(THEMES, st.theme)],
      ["Tentang DONGRUN", "#/profile?p=about", `<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>`],
      ["Keluar", "", `<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/>`, "logout"],
    ];
    app.innerHTML = `
      <section class="prof">
        <div class="prof-banner" style="${bannerCss(p)}"></div>
        <a class="prof-av" href="#/profile?p=edit" aria-label="Kustomisasi profil">${avatarHtml(p)}</a>
        <h1>${R.esc(p.name)} ${I.verified}</h1>
        <p class="prof-role">Pengguna Biasa</p>
        <div class="stats"><div><b>${S.history().length}</b><small>Ditonton</small></div><div><b>${S.watchlist().length}</b><small>Watchlist</small></div><div><b>0</b><small>Download</small></div></div>
      </section>
      <div class="menu">${menu.map(([t, h, ic, act, val]) => `<a href="${h || "#/profile"}" data-act="${act || ""}"><svg viewBox="0 0 24 24">${ic}</svg><span>${t}</span>${val ? `<em>${R.esc(val)}</em>` : ""}${I.chev}</a>`).join("")}</div>`;
    app.querySelectorAll(".menu a").forEach((a) => a.addEventListener("click", (e) => {
      const act = a.dataset.act;
      if (!act) return;
      e.preventDefault();
      if (act === "lang") sheet("Bahasa", LANGS, st.lang, (v) => { S.setSetting("lang", v); viewProfile(params); });
      if (act === "theme") sheet("Tema Aplikasi", THEMES, st.theme, (v) => { S.setSetting("theme", v); applyTheme(); viewProfile(params); });
      if (act === "logout" && confirm("Keluar dan hapus data lokal di perangkat ini?")) { S.resetAll(); applyTheme(); viewProfile(new URLSearchParams()); }
    }));
    done();
  }
  const GEAR = `<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2L10 21h4l.6-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>`;

  function viewProfileEdit() {
    const draft = { ...S.profile() };
    app.innerHTML = `
      <div class="pe">
        <div class="pe-top">${R.pageHead("Kustomisasi Profil")}</div>
        <div class="pe-banner" id="peBanner" style="${bannerCss(draft)}"></div>
        <div class="pe-av"><span id="peAv">${avatarHtml(draft)}</span><button class="cam" id="peCam" aria-label="Ganti avatar">${I.camera}</button></div>
        <div class="pe-btns"><button class="btn btn-ghost" id="peAvBtn">Ubah Avatar</button><button class="btn btn-ghost" id="peBnBtn">Ubah Banner</button></div>
        <input type="file" accept="image/*" id="peAvIn" hidden><input type="file" accept="image/*" id="peBnIn" hidden>
        <label class="pe-name"><small>Nama</small><input id="peName" maxlength="24" value="${R.esc(draft.name)}" autocomplete="off"></label>
        <h3 class="pe-h">Pilih Bingkai Avatar</h3>
        <div class="frames" id="peFrames">${Array.from({ length: FRAMES }, (_, i) => `<button class="${(draft.frame || 0) === i ? "on" : ""}" data-f="${i}" aria-label="Bingkai ${i + 1}">${avatarHtml({ ...draft, frame: i })}</button>`).join("")}</div>
        <button class="btn btn-red wide" id="peSave">Simpan Perubahan</button>
      </div>`;
    const redraw = () => {
      document.getElementById("peAv").innerHTML = avatarHtml(draft);
      document.getElementById("peBanner").setAttribute("style", bannerCss(draft));
      document.querySelectorAll("#peFrames button").forEach((b) => { b.innerHTML = avatarHtml({ ...draft, frame: +b.dataset.f }); b.classList.toggle("on", (draft.frame || 0) === +b.dataset.f); });
    };
    const pickFile = (btnIds, inId, w, h, key) => {
      btnIds.forEach((id) => document.getElementById(id).addEventListener("click", () => document.getElementById(inId).click()));
      document.getElementById(inId).addEventListener("change", async (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        try { draft[key] = await fileToDataUrl(f, w, h); redraw(); } catch (_) { toast("Gambar tidak bisa dibaca"); }
      });
    };
    pickFile(["peAvBtn", "peCam"], "peAvIn", 256, 256, "avatar");
    pickFile(["peBnBtn"], "peBnIn", 900, 400, "banner");
    document.getElementById("peFrames").addEventListener("click", (e) => { const b = e.target.closest("button[data-f]"); if (b) { draft.frame = +b.dataset.f; redraw(); } });
    document.getElementById("peSave").addEventListener("click", () => {
      draft.name = document.getElementById("peName").value.trim().slice(0, 24) || "Zamri";
      S.setProfile(draft);
      toast("Profil disimpan");
      location.hash = "#/profile";
    });
  }

  function viewSettings() {
    const st = S.settings();
    const rows = [
      ["Notifikasi", `<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0"/>`, "notif", st.notif ? "Aktif" : "Nonaktif"],
      ["Kualitas Video", `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 11h2v4M14 11h2v4"/>`, "quality", labelOf(QUALITIES, st.quality)],
      ["Penggunaan Data", `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`, "data", ""],
      ["Bahasa", `<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>`, "lang", labelOf(LANGS, st.lang)],
      ["Tema Aplikasi", `<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>`, "theme", labelOf(THEMES, st.theme)],
      ["Auto Next Episode", `<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>`, "auto", ""],
      ["Beri Kami Penilaian", `<path d="M12 3.5l2.7 5.5 6 .9-4.4 4.2 1 6L12 17.3 6.7 20l1-6L3.3 9.9l6-.9z"/>`, "rate", ""],
      ["Tentang DONGRUN", `<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>`, "about", ""],
      ["Versi Aplikasi", `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`, "ver", "v1.0.0"],
    ];
    app.innerHTML = `${R.pageHead("Pengaturan")}
      <div class="menu set">${rows.map(([t, ic, act, val]) => `
        <a href="#/profile?p=settings" data-act="${act}"><svg viewBox="0 0 24 24">${ic}</svg><span>${t}</span>${act === "auto" ? `<label class="sw" onclick="event.stopPropagation()"><input type="checkbox" id="sAuto" ${S.autoNext() ? "checked" : ""}><i></i></label>` : `${val ? `<em>${R.esc(val)}</em>` : ""}${act === "ver" ? "" : I.chev}`}</a>`).join("")}</div>
      <img src="img/logo.png" alt="DongRun" class="set-logo"><p class="set-tag">Nonton Donghua Tanpa Batas</p>`;
    const again = () => viewSettings();
    document.getElementById("sAuto").addEventListener("change", (e) => S.setAutoNext(e.target.checked));
    app.querySelectorAll(".menu a").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      const act = a.dataset.act;
      if (act === "notif") sheet("Notifikasi Pengingat", [{ v: "1", l: "Aktif" }, { v: "0", l: "Nonaktif" }], st.notif ? "1" : "0", (v) => { S.setSetting("notif", v === "1"); again(); });
      if (act === "quality") sheet("Kualitas Video", QUALITIES, st.quality, (v) => { S.setSetting("quality", v); again(); });
      if (act === "lang") sheet("Bahasa", LANGS, st.lang, (v) => { S.setSetting("lang", v); again(); });
      if (act === "theme") sheet("Tema Aplikasi", THEMES, st.theme, (v) => { S.setSetting("theme", v); applyTheme(); again(); });
      if (act === "data") location.hash = "#/profile?p=data";
      if (act === "about") location.hash = "#/profile?p=about";
      if (act === "rate") sheet("Beri Kami Penilaian", [5, 4, 3, 2, 1].map((n) => ({ v: String(n), l: "★".repeat(n) + "☆".repeat(5 - n) })), String(st.rating || ""), (v) => { S.setSetting("rating", +v); toast("Terima kasih atas penilaianmu!"); });
    }));
  }

  function viewData() {
    app.innerHTML = `${R.pageHead("Penggunaan Data")}
      <div class="menu"><div class="kv"><span>Watchlist</span><b>${S.watchlist().length} judul</b></div><div class="kv"><span>Riwayat tontonan</span><b>${S.history().length} judul</b></div><div class="kv"><span>Pengingat jadwal</span><b>${S.reminders().length} judul</b></div></div>
      <p class="muted">Semua data disimpan lokal di perangkat ini dan tidak dikirim ke server.</p>
      <button class="btn btn-ghost wide" id="sReset">Reset Semua Data Lokal</button>`;
    document.getElementById("sReset").addEventListener("click", () => { if (confirm("Hapus watchlist, riwayat, dan profil di perangkat ini?")) { S.resetAll(); applyTheme(); toast("Data direset"); location.hash = "#/profile"; } });
  }

  function view404() { setTab(""); mode(""); app.innerHTML = R.pageHead("Oops") + R.empty("Halaman tidak ditemukan."); }

  // ---------- router ----------
  function route() {
    const hash = location.hash.replace(/^#/, "") || "/";
    const [path, q] = hash.split("?");
    const parts = path.split("/").filter(Boolean);
    const params = new URLSearchParams(q || "");
    clearInterval(heroTimer);
    const openSheet = document.getElementById("sheet"); if (openSheet) openSheet.remove();
    if (msgHandler) { window.removeEventListener("message", msgHandler); msgHandler = null; }
    window.scrollTo(0, 0);

    const [a, b, c] = parts;
    if (!a) return viewHome();
    if (a === "explore") return viewExplore(params);
    if (a === "jelajah") return viewPopular(a && b === "populer" ? c : "weekly");
    if (a === "genres") return viewGenres();
    if (a === "browse") return viewBrowse(b || "latest", c);
    if (a === "genre") return viewGenre(b, c);
    if (a === "studio") return viewStudio(b, c);
    if (a === "season") return viewSeason(b || "season-1", c);
    if (a === "anime") return viewDetail(decodeURIComponent(b || ""), params);
    if (a === "watch") return viewWatch(decodeURIComponent(b || ""));
    if (a === "schedule") return viewSchedule(params);
    if (a === "watchlist") return viewWatchlist();
    if (a === "history") return viewHistory();
    if (a === "profile") return viewProfile(params);
    if (a === "search") return viewSearch(params.get("q") || "");
    return view404();
  }

  // quick watchlist toggle on hero
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-wl]");
    if (!b) return;
    const item = JSON.parse(b.dataset.wl);
    const on = S.toggleWatchlist(item);
    b.innerHTML = on ? I.bookmark : I.plus;
    toast(on ? "Ditambahkan ke Watchlist" : "Dihapus dari Watchlist");
  });

  // ---------- boot ----------
  window.addEventListener("hashchange", route);
  window.addEventListener("DOMContentLoaded", () => {
    applyTheme();
    route();
    // Splash = layar pertama saat aplikasi dibuka (latar: img/splash-bg.jpg). Tampil sekali per sesi.
    const splash = document.getElementById("splash");
    let seen = false;
    try { seen = sessionStorage.getItem("dr:splash") === "1"; sessionStorage.setItem("dr:splash", "1"); } catch (_) {}
    if (seen) { splash.remove(); return; }
    const t0 = Date.now(), img = splash.querySelector("img");
    const hide = () => {
      setTimeout(() => { splash.classList.add("hide"); setTimeout(() => splash.remove(), 600); }, Math.max(0, 1800 - (Date.now() - t0)));
    };
    if (img && !img.complete) { img.addEventListener("load", hide); img.addEventListener("error", hide); setTimeout(hide, 4000); } else hide();
  });
})();
