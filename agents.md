# AGENTS.md — Panduan Kerja Agent (`agy`)

Dokumen ini adalah aturan wajib bagi setiap agent AI yang menulis, mengubah, atau menguji kode di repositori **Universal Link Downloader**. Selalu baca `PRD.md` dan `PROGRESS.md` sebelum mulai mengerjakan task baru.

## 1. Ringkasan Proyek & Stack

* **Tujuan:** Web App (PWA) untuk menganalisis dan mengunduh media/file publik dari satu tautan via *smart routing* backend.
* **Frontend (`frontend/`):** React + Vite + Tailwind CSS + `vite-plugin-pwa` (mendukung *install* & `share_target` Android).
* **Backend (`backend/`):** Python + FastAPI + Uvicorn + `yt-dlp` + `gallery-dl` + `FFmpeg` + `httpx`.
* **Runtime MVP:** Google Colab + `cloudflared` (`colab/run_backend_colab.ipynb`), dengan arsitektur siap pindah ke Docker/VPS tanpa mengubah frontend.
* **Penyimpanan:** Tidak ada database server di MVP. Riwayat dan `Backend Base URL` disimpan di `localStorage` / `IndexedDB`.

## 2. Batasan Wajib (Do Not)

* **Jangan tambahkan** fitur di luar MVP (login user, database server, pembayaran, batch playlist, atau upload `cookies.txt`) kecuali diminta eksplisit oleh user.
* **Jangan mencoba melewati DRM** (Netflix, Spotify, Disney+, Prime Video) atau membuat mekanisme bypass paywall/CAPTCHA.
* **Jangan hardcode URL tunnel Google Colab** di kode frontend. Selalu baca base URL dari konfigurasi dinamis (`localStorage` dengan fallback `VITE_API_BASE_URL` saat dev).
* **Jangan gunakan `shell=True`** saat memanggil subprocess (`yt-dlp`, `gallery-dl`, `ffmpeg`). Selalu oper argumen sebagai list agar aman dari command injection.
* **Jangan simpan file hasil unduhan secara permanen** di disk backend atau memori RAM (pakai folder isolasi `/tmp/downloads/{job_id}/` dan auto-cleanup).

## 3. Standar Arsitektur & Kode

### Backend (`backend/`)

* Pertahankan pemisahan tanggung jawab:
  * `routers/` hanya validasi HTTP, manggil service, dan mengembalikan response Pydantic (`schemas.py`).
  * `services/url_router.py` menjadi satu-satunya pintu validasi URL (anti-SSRF) dan pemilihan engine (`yt-dlp`, `gallery-dl`, `direct`).
  * `services/job_manager.py` mengelola state job in-memory, batas ukuran file, timeout, dan penghapusan otomatis folder `/tmp/downloads/{job_id}/` setelah unduhan selesai atau TTL 10 menit.
* Keamanan minimal wajib aktif:
  * Validasi URL: hanya izinkan `http`/`https`; tolak `localhost`, loopback, link-local, dan IP privat (`127.0.0.1`, `10.x.x.x`, `169.254.x.x`, `172.16-31.x.x`, `192.168.x.x`).
  * Sanitasi semua nama file (`utils/sanitize.py`) sebelum dikirim lewat header `Content-Disposition`.
  * Konfigurasi CORS lewat env var `ALLOWED_ORIGINS` (jangan biarkan `*` tanpa kontrol saat produksi).
  * Opsional header `X-API-Key` jika env var `API_KEY` diisi.
* Pertahankan kontrak API sesuai `PRD.md`:
  * `GET /api/health`
  * `POST /api/inspect`
  * `POST /api/download`
  * `GET /api/status/{job_id}`
  * `GET /api/file/{job_id}`

### Frontend (`frontend/`)

* Desain **mobile-first**, bersih, satu layar utama tanpa alur berbelit.
* Semua pemanggilan backend wajib lewat `src/services/apiClient.ts` (tidak boleh `fetch` langsung tersebar di komponen).
* Tangani status `Offline` / backend Colab belum menyala dengan pesan yang ramah dan tombol pintas menuju `SettingsModal`.
* Simpan riwayat unduhan, kualitas favorit, dan `Backend Base URL` lewat `src/services/historyStore.ts`.
* Pastikan manifest PWA di `vite.config.ts` mendukung `share_target` (GET query `url` / `text`) agar URL dari tombol *Share* Android langsung terisi di input.

### Colab Runner (`colab/`)

* `colab/run_backend_colab.ipynb` harus idempoten: cek & install dependensi seperlunya, pastikan `ffmpeg` tersedia, jalankan `uvicorn` di background, buka `cloudflared` tunnel, lalu cetak URL `https://*.trycloudflare.com` dengan jelas.

## 4. Alur Kerja & Sinkronisasi Dokumen

1. Kerjakan perubahan secara bertahap dan fokus per milestone di `PROGRESS.md`.
2. Jika ada perubahan kontrak API, update `PRD.md`, `backend/app/schemas.py`, dan `frontend/src/types/api.ts` dalam satu paket yang sama.
3. Setelah setiap milestone atau perbaikan selesai, perbarui checklist dan log singkat (gaya santai, bahasa Indonesia) di `PROGRESS.md`.
4. Jangan ubah file di luar cakupan task yang sedang diminta.

## 5. Checklist Verifikasi Sebelum Selesai

* Backend: `GET /api/health` mengembalikan `status`, `ytdlp_version`, dan `ffmpeg_available`.
* Anti-SSRF: URL `http://127.0.0.1` dan `http://169.254.169.254` ditolak dengan HTTP `400`.
* Cleanup: folder `/tmp/downloads/{job_id}/` terhapus setelah file selesai dikirim atau melewati TTL.
* Frontend: `npm run build` lolos tanpa error TypeScript/Vite.
* Mobile UX: alur tempel link → cek link → pilih kualitas → unduh → riwayat lokal berfungsi baik di layar sempit.