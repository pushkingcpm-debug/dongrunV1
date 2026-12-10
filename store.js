/* DongRun local store — watchlist, riwayat, profil, pengaturan (localStorage) */
const DongRunStore = (() => {
  const mem = {};
  function read(key, def) {
    try {
      const v = localStorage.getItem("dongrun:" + key);
      return v == null ? def : JSON.parse(v);
    } catch (_) {
      return key in mem ? mem[key] : def;
    }
  }
  function write(key, val) {
    mem[key] = val;
    try { localStorage.setItem("dongrun:" + key, JSON.stringify(val)); } catch (_) {}
  }

  const slim = (i) => ({ slug: i.slug, title: i.title, image: i.image, type: i.type, status: i.status, latestEpisode: i.latestEpisode });

  return {
    // watchlist
    watchlist: () => read("watchlist", []),
    inWatchlist: (slug) => read("watchlist", []).some((i) => i.slug === slug),
    toggleWatchlist(item) {
      let list = read("watchlist", []);
      const has = list.some((i) => i.slug === item.slug);
      list = has ? list.filter((i) => i.slug !== item.slug) : [slim(item), ...list];
      write("watchlist", list);
      return !has;
    },
    // history: newest first, one entry per series
    history: () => read("history", []),
    addHistory(entry) {
      const list = read("history", []).filter((h) => h.slug !== entry.slug);
      list.unshift({ ...entry, t: Date.now() });
      write("history", list.slice(0, 60));
    },
    clearHistory: () => write("history", []),
    // reminders (bell on schedule)
    reminders: () => read("reminders", []),
    toggleReminder(slug) {
      let r = read("reminders", []);
      const has = r.includes(slug);
      r = has ? r.filter((s) => s !== slug) : [...r, slug];
      write("reminders", r);
      return !has;
    },
    // profile & settings
    profile: () => ({ name: "Zamri", avatar: "", banner: "", frame: 0, ...read("profile", {}) }),
    setProfile: (p) => write("profile", p),
    settings: () => ({ notif: true, quality: "auto", lang: "id", theme: "dark", rating: 0, ...read("settings", {}) }),
    setSetting(k, v) { write("settings", { ...read("settings", {}), [k]: v }); },
    autoNext: () => read("autonext", true),
    setAutoNext: (v) => write("autonext", !!v),
    // detail-page comments (lokal, per perangkat)
    comments: (slug) => read("comments:" + slug, []),
    addComment(slug, text) {
      const c = read("comments:" + slug, []);
      c.unshift({ name: read("profile", { name: "Zamri" }).name, text, t: Date.now() });
      write("comments:" + slug, c.slice(0, 50));
    },
    resetAll() {
      ["watchlist", "history", "reminders", "profile", "autonext", "settings"].forEach((k) => { delete mem[k]; try { localStorage.removeItem("dongrun:" + k); } catch (_) {} });
    },
  };
})();
