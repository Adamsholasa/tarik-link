# PROGRESS.md — Universal Link Downloader

Status proyek: **MVP siap uji & deploy (Milestone 1–5 selesai di kode; tinggal uji Colab/Android & deploy frontend)**\
Acuan utama: `PRD.md` · Aturan kerja: `AGENTS.md`

## Checklist Milestone MVP

### 1. Setup Backend Inti (`backend/`)

* \[x\] Inisialisasi struktur folder & `requirements.txt`
* \[x\] `config.py` (env vars: `TEMP_DIR`, `MAX_FILE_MB`, `JOB_TTL_SEC`, `ALLOWED_ORIGINS`, `API_KEY`)
* \[x\] `schemas.py` & `routers/health.py` (`GET /api/health`)
* \[x\] `services/url_router.py` (validasi anti-SSRF + deteksi engine otomatis)
* \[x\] `services/ytdlp_service.py` (inspect JSON + download + merge `FFmpeg` + konversi MP3/M4A)
* \[x\] `services/job_manager.py` (background job, progress state, auto-cleanup TTL 10 menit)
* \[x\] `routers/downloader.py` (`/inspect`, `/download`, `/status/{job_id}`, `/file/{job_id}`)
* \[x\] `utils/sanitize.py` (sanitasi nama file untuk header download)

### 2. Runner Google Colab (`colab/`)

* \[x\] `colab/run_backend_colab.ipynb` (install deps, cek `ffmpeg`, jalankan `uvicorn` + `cloudflared`)
* \[x\] `colab/README.md` (panduan singkat nyalakan server & salin URL tunnel)
* \[ \] Uji end-to-end dengan 1 link TikTok & 1 link YouTube publik

### 3. Setup Frontend PWA (`frontend/`)

* \[x\] Inisialisasi React + Vite + Tailwind CSS + `vite-plugin-pwa`
* \[x\] `types/api.ts`, `services/apiClient.ts`, dan `services/historyStore.ts`
* \[x\] Komponen inti: `Header`, `UrlInputCard`, `PreviewCard`, `JobProgress`, `SettingsModal`, `HistoryList`
* \[x\] Hook `useDownloadJob.ts` (polling status & trigger unduh file)
* \[ \] Uji ganti `Backend Base URL` dari `SettingsModal` ke URL tunnel Colab

### 4. Engine Tambahan (P1)

* \[x\] `services/direct_service.py` (streaming file langsung `.mp4`, `.mp3`, `.pdf`, `.zip`, `.apk`)
* \[x\] `services/gallery_service.py` (gambar/carousel IG, X, Pinterest + zip bundler jika multi-file)

### 5. Aktivasi PWA & Pengujian Akhir MVP

* \[x\] Konfigurasi `manifest` + ikon (`icon-192.png`, `icon-512.png`) + `share_target` Android
* \[x\] Hook `useShareTarget.ts` untuk menangkap URL dari menu *Share* Android
* \[x\] Cek keamanan dasar (tolak URL localhost/IP privat, file `/tmp/downloads/` terhapus otomatis)
* \[ \] `npm run build` bersih & deploy frontend ke Vercel / Cloudflare Pages / GitHub Pages *(build sudah bersih, tinggal deploy manual)*

## Log Progres

* **2026-12-30** — Draft `PRD.md`, `AGENTS.md`, dan `PROGRESS.md` selesai disusun. Arsitektur dikunci ke Frontend PWA + Backend FastAPI + Runner Google Colab (siap pindah ke Docker/VPS kapan saja).
* **2026-12-30** — Milestone 1 (Backend Inti) beres! Struktur `backend/` sudah lengkap (`config.py`, `schemas.py`, `sanitize.py`, `url_router.py`, `ytdlp_service.py`, `job_manager.py`, router `health` & `downloader`, plus `main.py`). Sudah lolos cek sintaks, import, `GET /api/health` (`yt-dlp 2026.12.12`, `ffmpeg` terdeteksi), proteksi anti-SSRF HTTP 400 (`127.0.0.1`, `169.254.169.254`, IP privat/loopback, skema non-http), opsional `X-API-Key`, dan auto-cleanup folder unduhan pasca-streaming maupun lewat TTL.
* **2026-12-30** — Milestone 2 (Runner Google Colab) rampung! Notebook idempoten `colab/run_backend_colab.ipynb` (7 sel kode: konfigurasi env/sumber git atau upload zip, cek `ffmpeg`, install deps + upgrade `yt-dlp`, start `uvicorn` + polling `/api/health`, `cloudflared` Quick Tunnel, smoke test opsional, dan sel stop/cleanup), panduan `colab/README.md`, serta `backend/Dockerfile` siap VPS sudah dibuat. Validasi JSON nbformat v4.5, `ast.parse` semua sel Python, dan cek tanpa hardcoded URL/token lolos bersih. Tinggal uji manual end-to-end di Google Colab dengan link TikTok & YouTube publik.
* **2026-12-30** — Milestone 3 (Frontend PWA) beres! Proyek React + TypeScript + Vite + Tailwind CSS v4 + `vite-plugin-pwa` (sudah termasuk `share_target` di manifest) berdiri di `frontend/`. Tipe `src/types/api.ts` cocok 100% dengan `backend/app/schemas.py`; seluruh komunikasi backend lewat `src/services/apiClient.ts`; setting dinamis (`backendUrl`, `apiKey`, kualitas/mode bawaan, tema terang/gelap) & riwayat lokal lewat `src/services/historyStore.ts`; polling progres 1.5 detik & simpan file lewat `src/hooks/useDownloadJob.ts`; plus semua komponen UI mobile-first (`Header`, `UrlInputCard`, `PreviewCard` dengan toggle No Watermark TikTok, `JobProgress`, `HistoryList`, `SettingsModal` + banner Offline). `npm run typecheck` dan `npm run build` lolos bersih tanpa error maupun URL tunnel hardcoded.
* **2026-12-30** — Milestone 4 (Engine Tambahan) beres! `backend/app/services/direct_service.py` (inspect `HEAD`/Range fallback + chunked streaming hemat RAM + cek `MAX_FILE_MB` + re-validasi anti-SSRF di setiap redirect) dan `backend/app/services/gallery_service.py` (`gallery-dl` list-arg tanpa `shell=True`, 1 file langsung atau multi-file dibungkus `.zip` aman tanpa path traversal + hapus folder mentah) sudah disambungkan penuh ke `job_manager.py` dan `routers/downloader.py` menggantikan respons `501`. `py_compile`, uji regresi Milestone 1, dan uji otomatis Milestone 4 (unit + end-to-end API + auto-cleanup folder job) semuanya lolos hijau.
* **2026-12-30** — Milestone 5 (Aktivasi PWA & Finishing MVP) tuntas! Ikon `icon-192.png` dan `icon-512.png` sudah digenerate seragam dari `icon.svg`, terdaftar di `vite.config.ts` (`any` & `maskable`) plus `apple-touch-icon` di `index.html`. Hook `useShareTarget.ts` sudah tersambung ke `App.tsx` untuk mengekstrak URL dari share sheet Android (termasuk teks campur), auto-inspect jika backend `Online`, dan membersihkan query param URL. Root repo juga dirapikan dengan `.gitignore`, `frontend/.env.example`, dan `README.md`. `npm run typecheck`, `npm run build`, pengecekan `dist/manifest.webmanifest`, serta `py_compile` & regresi backend semuanya lolos bersih!
* **2026-12-30** — Upgrade alur unduh, opsi tunnel Colab, & motion high-craft! Saat `apiKey` kosong, browser langsung memicu Download Manager native ke `/api/file/{job_id}` (tanpa `fetch().blob()` yang bikin nyangkut/makan RAM) plus tautan cadangan di `JobProgress`; saat `apiKey` terisi, `downloadJobFile` menampilkan progres streaming chunked. Notebook `colab/run_backend_colab.ipynb` kini mendukung `TUNNEL_PROVIDER` (`cloudflared`, `localhost_run` dengan regex `.lhr.life`, dan `ngrok` dengan `NGROK_AUTHTOKEN` opsional). Di sisi UI (`framer-motion` + `prefers-reduced-motion`): Bento Grid dengan spotlight border desktop, radar ping status Online, theme wipe `View Transitions` melingkar, sliding tab indicator + instant green tick + error shake, skeleton shimmer anti layout-shift, tombol morphing + rolling percent `tabular-nums` + floating status pill, stagger 40ms + delete collapse & Undo toast pada riwayat, serta hold-to-confirm 1.2s + spring modal di `SettingsModal`. `npm run typecheck`, `npm run build`, dan validasi JSON/AST `.ipynb` lolos hijau!
* **2026-12-31** — Upgrade inti Downloader ala `imputnet/cobalt` rampung! Kontrak API di `PRD.md`, `backend/app/schemas.py`, dan `frontend/src/types/api.ts` disinkronkan dengan `redirect`-first (`delivery: 'redirect' | 'job'`), `mode='mute'`, `audio_format='best'|'mp3'|'m4a'|'opus'|'wav'`, `audio_bitrate`, 4 `filename_style` (`classic`, `pretty`, `basic`, `nerdy`), `force_proxy`, serta `picker_items[]` (+ `picker_audio_url`). Backend `ytdlp_service`, `gallery_service`, `sanitize.py`, dan router `/api/download` lolos `py_compile` serta uji otomatis `verify_m1`, `verify_m4`, dan `verify_cobalt` (termasuk anti-SSRF pada redirect & nol folder temp saat redirect). Frontend menghadirkan tab `Otomatis/Audio/Mute/Gambar/File`, tombol `Paste & Unduh`, `#hash` URL, grid Picker, serta tombol fallback `"Gagal / diblokir CDN? Unduh lewat server"` (`force_proxy: true`). `npm run typecheck`, `npm run build`, dan E2E browser Playwright (`390×844` mobile & `1280×800` desktop, 0 error console, 0 overflow) lolos semua!
* **2026-12-31 (Fase 2 Audit & Siap Deploy)** — Seluruh perbaikan audit & persiapan deploy 24/7 ke **Hugging Face Spaces (Docker)** beres!
  * **Backend:** Menambahkan proteksi anti-redirect di `ytdlp_service.resolve_redirect` untuk CDN yang terikat Cookie/Referer/IP (TikTok, YouTube, Instagram, Facebook, Bilibili, maupun format dengan header `Cookie`/`Referer`/`Authorization`) agar otomatis masuk jalur server streaming proxy (`Content-Disposition: attachment`, tidak lagi layar hitam `0:00`). Menambahkan dukungan opsional `YTDLP_COOKIES_FILE`, pemetaan pesan error ramah bahasa Indonesia (`utils/errors.py` untuk HTTP 429, cek anti-bot YouTube, konten privat, geo-block), serta rate-limiter ringan per IP (`services/rate_limiter.py`, default `/api/inspect` 20/menit & `/api/download` 10/menit via env var, baca `X-Forwarded-For` / `CF-Connecting-IP`).
  * **Deploy & Colab:** `backend/Dockerfile` kini fleksibel membaca `${PORT:-7860}` untuk Hugging Face Spaces (dengan `chmod 1777 /tmp/downloads` non-root) plus `backend/.dockerignore`, lengkap dengan panduan langkah demi langkah di `DEPLOY.md`. Notebook `colab/run_backend_colab.ipynb` dan `colab/README.md` disinkronkan dengan opsi `YTDLP_COOKIES_FILE`.
  * **Frontend UX:** Memperpendek placeholder `#media-url-input`, `#settings-backend-url`, dan `#settings-api-key` agar nol teks terpotong di mobile `390px`; membesarkan target sentuh tombol clear & switch `force_proxy` minimal `44×44px`; mengubah `SettingsModal` memakai header dan footer sticky agar tombol Simpan/Batal selalu terlihat; serta merapikan copy onboarding saat server belum terhubung.
  * **Repo & Verifikasi:** Menormalisasi casing root docs (`PRD.md`, `AGENTS.md`, `PROGRESS.md`) di Git index + menambah `.codegraph/` & `cookies.txt` ke `.gitignore`. Lolos `py_compile`, validasi JSON `.ipynb`, unit & HTTP `TestClient` backend (`verify_phase2.py`), `npm run typecheck`, `npm run build`, dan `playwright-cli` E2E (`390×844` & `1280×800`, mode terang & gelap, 0 console/page error, 0 overflow, 0 placeholder terpotong).
* **2026-12-31 (Tahap 1: Modular App Shell & 10 Client-Side Tools)** — Frontend `tarik-link` resmi naik kelas menjadi Modular Multi-Tool PWA bergaya Warm Paper Bento tanpa menyentuh `backend/` maupun merusak alur core Downloader di halaman default (`/`)!
  * **App Shell & Navigasi:** `AppSidebar.tsx` (desktop `>= 1024px`, collapsible, pencarian cepat `Ctrl+K`, menu Downloader/Semua Tools/4 kategori) dan `MobileBottomNav.tsx` (mobile `< 1024px` thumb-friendly + safe-area) tersambung dengan SPA hash routing (`#tools`, `#tools/<kategori>`, `#tool/<id>`) sambil tetap memprioritaskan `#https://...` lewat `useShareTarget.ts`.
  * **10 Tools Lazy-Loaded (`tools/registry.ts`):** Maker (`QR Code Generator` PNG/SVG/Wi-Fi, `Brat Text Generator` Canvas, `Photo Enhancer` sharpen/kontras/kecerahan/upscale 2x + Before/After Slider), Dev & Teks (`JSON Formatter & Validator`, `Password & SHA-256 Generator`, `Color Picker & WCAG Checker`), Utilitas (`Kalkulator Diskon & Cicilan`, `Kalkulator BMI & Target Tabungan`), dan Islami (`Kalkulator Zakat`, `Tasbih Digital` `localStorage` + konfirmasi reset).
  * **Verifikasi:** `npm run typecheck` & `npm run build` lolos 0 error dengan seluruh 10 tool ter-split dalam chunk lazy terpisah (`QrCodeTool`, `PhotoEnhancerTool`, dll.), serta `playwright-cli` E2E (`1280×800` & `390×844`, mode terang & gelap) memastikan Downloader, `#hash` share URL, navigasi desktop/mobile, QR Code, Photo Enhancer Before/After, JSON Formatter, dan Tasbih Digital berjalan mulus dengan `0` console error, `0` page error, dan `0` horizontal overflow.
* **2026-12-31 (Tahap 2: 6 Tool Baru + PDF & File + Favorit/Pin)** — Katalog `frontend/` kini lengkap berisi **16 tool client-side** dalam 5 kategori (`Maker`, `PDF & File`, `Dev & Teks`, `Utilitas`, `Islami`) tanpa mengubah apa pun di `backend/`:
  * **Favorit/Pin & Terakhir Dipakai (`toolPrefsStore.ts`):** Kartu di `ToolsCatalog.tsx` kini punya tombol Pin bintang (`aria-pressed`), bagian cepat **Favorit** & **Terakhir Dipakai** (maks 4) di atas katalog, serta pintasan **Favorit** langsung di `AppSidebar.tsx` yang tersimpan permanen di `localStorage`.
  * **6 Tool Baru Lazy-Loaded:** `Code Snippet Card` (2x DPR Canvas + syntax highlighting + unduh PNG), `Image Compressor & Converter` (batch WebP/JPEG/PNG + persentase hemat ukuran), `Images to PDF & Gabung PDF` (berbasis `pdf-lib`, terisolasi di chunk terpisah `442.45 kB`), `Base64 & URL Encoder/Decoder` (UTF-8 & File ke Data URI), `Word Counter & Case Converter` (`UPPER/lower/Title/camel/snake/kebab/slug`), serta `Kalender & Konverter Hijriah` (`Intl` `islamic-umalqura`).
  * **Verifikasi:** `npm run typecheck` & `npm run build` lolos 0 error (`pdf-lib` ter-split rapi tanpa membebani bundle Downloader awal `156.72 kB` gzip). `playwright-cli` E2E (`1280×800` & `390×844`, mode terang & gelap) memverifikasi total `16` tool, filter `PDF & File`, persistensi pin saat reload, seluruh tool baru (termasuk file PDF nyata yang diunduh oleh `PdfSuiteTool`), serta regresi `#https://...` Downloader dengan `0` console error, `0` page error, dan `0` horizontal overflow.
* **2026-12-31 (Tahap 3: Genap 20 Tools + PWA Install + Polish README)** — Suite tool client-side `tarik-link` genap menjadi **20 tools** di 5 kategori tanpa menyentuh `backend/`:
  * **4 Tool Baru Lazy-Loaded:** `PDF Split & Putar Halaman` (`PdfSplitTool.tsx` berbasis `pdf-lib`), `Watermark & Crop Rasio Foto` (`PhotoWatermarkTool.tsx` rasio `1:1`/`4:5`/`9:16`/`16:9` + watermark sudut/tengah/diagonal), `Markdown Editor & Preview` (`MarkdownPreviewTool.tsx` dengan renderer AST React aman bebas `dangerouslySetInnerHTML`), dan `Konverter Satuan & Kecepatan Data` (`UnitConverterTool.tsx` Data, Mbps ke MB/s, Panjang, Berat, Suhu).
  * **PWA Install Non-Intrusif:** Hook `usePwaInstall.ts` (`beforeinstallprompt` + `appinstalled`) memunculkan tombol **Instal App** di footer `AppSidebar.tsx` desktop dan tombol **Instal** di `Header.tsx` mobile saat browser mendukung instalasi.
  * **Dokumentasi & Verifikasi:** `PRD.md` dan `README.md` portofolio diperbarui akurat. `npm run typecheck` & `npm run build` lolos 0 error (seluruh 20 tool ter-split di chunk lazy terpisah). `playwright-cli` E2E (`1280×800` & `390×844`, terang & gelap) memverifikasi 20 tool, tombol Instal App saat `beforeinstallprompt`, PDF Split (`dua-halaman-split.pdf` halaman `2` rotasi `90°`), Watermark `1:1`, sanitasi XSS `<script>` & `javascript:` pada Markdown, akurasi `100 Mbps -> 12.5 MB/s`, dan regresi Downloader `#https://...` dengan `0` console error, `0` page error, dan `0` overflow.

## Catatan & Kendala yang Diantisipasi

* **URL Tunnel Colab berubah tiap restart:** Wajib isi/update lewat `SettingsModal` di PWA tanpa *re-deploy* frontend.
* **IP Datacenter Colab & YouTube:** Jika YouTube memicu cek bot saat testing, catat link yang gagal; fitur upload `cookies.txt` disiapkan untuk fase v1.1 (setelah MVP beres).
* **Idle timeout Colab:** Dipakai untuk development & pemakaian pribadi dulu; kalau nanti butuh online 24/7, tinggal pindahkan folder `backend/` ke VPS/Docker (`backend/Dockerfile`).

## Langkah Berikutnya

1. Deploy `frontend/` ke Vercel atau Cloudflare Pages (Root Directory `frontend`, build `npm run build`, output `dist`).
2. Jalankan `colab/run_backend_colab.ipynb` di Google Colab (tambahkan domain deploy ke `ALLOWED_ORIGINS`), salin URL `https://*.trycloudflare.com` ke **Pengaturan** PWA.
3. Uji end-to-end link TikTok/YouTube serta install PWA & *Share Target* di Android Chrome.