# DongRun

Aplikasi nonton donghua subtitle Indonesia (tampilan mobile merah-hitam, sesuai desain DongRun). Static site (HTML/CSS/JS murni,
tanpa build step) yang mengambil data langsung dari API:

```
https://api.senplay.web.id/api/donghive
```

## Struktur

```
dongrun/
├── index.html
├── css/style.css
├── js/
│   ├── api.js     -> wrapper semua endpoint API (lewat proxy, lihat bawah)
│   ├── render.js  -> helper render kartu/grid/state
│   └── app.js     -> router hash (#/...) + semua halaman
├── api/proxy.js             -> proxy CORS untuk Vercel (satu serverless function)
├── vercel.json               -> rewrite /api/donghive/* -> /api/proxy (biar tidak pakai nama file bertanda kurung)
├── netlify/functions/      -> proxy CORS untuk Netlify (function)
└── netlify.toml             -> rewrite rule biar proxy Netlify kepanggil di /api/donghive/*
```

## Proxy CORS (kenapa ada)

Browser nge-block request `fetch()` langsung dari situs kamu ke
`api.senplay.web.id` kalau API itu tidak mengirim header
`Access-Control-Allow-Origin`. Supaya DongRun tetap jalan di manapun
di-deploy, `js/api.js` memanggil endpoint sendiri di `/api/donghive/...`
(same-origin, jadi CORS tidak masalah), dan endpoint itu yang meneruskan
request ke API asli + menambahkan header CORS di balasannya.

Sudah disiapkan dua implementasi, tinggal pilih sesuai platform:
- **Vercel**: `api/proxy.js` (satu function biasa, nama file tanpa tanda kurung) + `vercel.json` yang me-rewrite `/api/donghive/*` ke function itu. Redeploy project, lalu tes buka langsung `https://<domain-kamu>.vercel.app/api/donghive?page=1` di browser — harus keluar JSON, bukan halaman 404 Vercel.
- **Netlify**: `netlify/functions/donghive.js` + `netlify.toml` — otomatis aktif begitu di-deploy ke Netlify.

### Kalau masih muncul "API 404 on ..."
Itu tandanya request ke `/api/donghive/...` dibalas 404 oleh platform hosting-nya
sendiri (bukan oleh API aslinya) — artinya function/rewrite-nya belum jalan. Coba:
1. Pastikan kamu redeploy ulang setelah update ini (perubahan file di `api/` dan
   `vercel.json` butuh deploy baru, cache deployment lama tidak otomatis update).
2. Buka langsung `https://<domain>/api/donghive?page=1` di tab baru. Kalau itu
   juga 404, berarti function-nya memang belum ke-deploy — cek tab "Functions"
   di dashboard Vercel project kamu, harus ada `proxy`.
3. Kalau project di-import dari ZIP lewat drag-and-drop (bukan dari Git), kadang
   lebih aman push ke GitHub dulu baru import ke Vercel — deteksi foldernya lebih konsisten.

Kalau mau deploy ke hosting yang tidak bisa jalanin server code (GitHub Pages,
hosting statis murni), proxy ini tidak akan jalan — lihat bagian "Deploy ke
hosting statis tanpa proxy" di bawah.

## Splash screen
Layar pertama saat aplikasi dibuka memakai latar `img/splash-bg.jpg` (+ `splash-bg.webp`). Jangan hapus file ini. Splash tampil sekali per sesi (logika di `js/app.js`, bagian boot). `img/banner-default.jpg` = banner profil bawaan.

## Tampilan baru

- Logo asli ada di `img/` (`logo.png`, `icon.png`, `icon-192.png`), warna utama merah `#f00122`.
- Semua poster donghua tampil lewat `R.pic()` (`js/render.js`): referrer dihapus (anti-hotlink), kalau gambar kosong/gagal otomatis diambil dari halaman detail, terakhir placeholder bertema DongRun.
- Watchlist, riwayat, pengingat jadwal, komentar & profil disimpan lokal di browser (`js/store.js`).

## Fitur (lama)

- Beranda: hero + rail Update Terbaru, Ongoing, Upcoming, Completed
- Browse per status dengan tab + pagination (`#/browse/ongoing/2`)
- Halaman genre (`#/genre/fantasy`)
- Halaman detail: sinopsis, rating, genre, daftar episode (`#/anime/{slug}`)
- Halaman nonton dengan sidebar episode (`#/watch/{episode-slug}`)
- Jadwal tayang mingguan (`#/schedule`)
- Pencarian (`#/search?q=...`)
- Hub **Jelajah** (`#/jelajah/...`) dengan 5 mode:
  - Populer — mingguan/bulanan/sepanjang masa (`/jelajah/populer/weekly/1`)
  - Urutkan — default/terbaru/diperbarui/populer/rating/judul A-Z/Z-A (`/jelajah/urutkan/rating/1`)
  - A-Z — browse per huruf awal judul (`/jelajah/az/A/1`)
  - Tipe — ONA/TV/Movie/Special/OVA/BD/Music/Live Action (`/jelajah/tipe/ona/1`)
  - Genre — daftar genre (coba ambil dinamis dari provider, fallback ke daftar genre umum kalau providernya lagi error)

## Cara deploy

**Vercel (disarankan — proxy langsung aktif, zero config)**
1. Push folder ini ke repo GitHub, lalu import ke Vercel. Atau pakai CLI: `vercel` di dalam folder ini.
2. Build command: kosongkan. Output directory: `.` (root).
3. Deploy. Proxy di `api/donghive/` otomatis jadi serverless function.

**Netlify (proxy juga aktif, lewat netlify.toml)**
1. Push ke repo, import ke Netlify, atau drag-drop folder ini ke dashboard Netlify.
2. Build command: kosongkan. Publish directory: `.` (root). `netlify.toml` sudah mengatur functions dan rewrite-nya.
3. Deploy.

**GitHub Pages / hosting statis murni (tanpa proxy)**
GitHub Pages tidak bisa menjalankan server code, jadi folder `api/` dan
`netlify/` akan diabaikan begitu saja (tidak error, cuma tidak dipakai).
Supaya situs tetap bisa ambil data, buka `js/api.js` dan ganti baris `BASE`
ke URL upstream langsung:
```js
const BASE = "https://api.senplay.web.id/api/donghive";
```
Ini hanya akan berhasil kalau API tersebut memang mengirim header CORS yang
mengizinkan domain kamu. Kalau tidak, satu-satunya jalan adalah deploy ke
platform yang bisa menjalankan proxy (Vercel/Netlify di atas), atau hosting
apa pun yang mendukung serverless/edge function (Cloudflare Pages Functions,
dsb — strukturnya mirip, tinggal sesuaikan format handler-nya).

**Hosting statis lain yang mendukung function (cPanel dengan Node, dsb.)**
Upload seluruh isi folder `dongrun/` apa adanya; sesuaikan cara deploy
function proxy-nya dengan dokumentasi hosting tersebut.

## Catatan penting

- **CORS**: situs ini memanggil API dari browser langsung (`fetch`). Kalau API
  `api.senplay.web.id` tidak mengirim header `Access-Control-Allow-Origin` yang
  mengizinkan domain kamu, request akan diblokir browser. Kalau itu terjadi,
  solusinya pasang reverse-proxy kecil (misal 1 route serverless) yang
  meneruskan request ke API itu, lalu ubah `BASE` di `js/api.js` ke proxy kamu.
- **Video**: episode diputar lewat iframe embed Dailymotion yang dikasih API
  (`stream.url`). DongRun tidak meng-hosting video apa pun.
- **Ganti base API**: cukup edit satu baris `BASE` di `js/api.js`.
- Tidak ada dependency, tidak ada `npm install` — buka `index.html` di browser
  pun sudah jalan (asalkan CORS API mengizinkan).
