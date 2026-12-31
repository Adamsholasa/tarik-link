# Panduan Deploy 24/7 — Hugging Face Spaces (Backend) + Vercel (Frontend)

Panduan ini menjelaskan cara men-deploy backend `FastAPI + yt-dlp + gallery-dl + FFmpeg` ke **Hugging Face Spaces (Docker)** gratis agar siap diakses publik 24/7 dari frontend PWA di Vercel (`https://tarik-link.vercel.app`).

---

## Ringkasan Arsitektur Produksi

```text
Pengunjung (HP/Desktop)
  -> Frontend PWA (https://tarik-link.vercel.app, VITE_API_BASE_URL diset)
  -> Backend FastAPI Docker (https://<username>-<space>.hf.space, port 7860)
       - CORS: ALLOWED_ORIGINS=https://tarik-link.vercel.app
       - Rate limit publik: /api/inspect (20/menit), /api/download (10/menit)
       - Auto-cleanup /tmp/downloads/{job_id}
```

---

## Langkah 1 — Buat Space Docker di Hugging Face

1. Login ke [Hugging Face](https://huggingface.co/) lalu buka **Spaces → Create new Space**.
2. Isi detail Space:
   - **Space name:** mis. `tarik-link-api`
   - **License:** pilih sesuai kebutuhan (mis. `mit`)
   - **Select the Space SDK:** pilih **Docker → Blank**
   - **Space hardware:** **CPU basic · 2 vCPU · 16 GB RAM (Free)**
   - **Visibility:** **Public** (agar semua pengunjung frontend bisa mengakses endpoint tanpa token Hugging Face; ubah ke Private hanya jika memang khusus pribadi)
3. Klik **Create Space**.

---

## Langkah 2 — Siapkan File Backend di Repository Space

Di Hugging Face Spaces, `Dockerfile` harus berada di root repository Space. Clone repo Space kamu (atau unggah file lewat UI web **Files → Add file**):

Salin **seluruh isi folder `backend/`** dari repo ini ke root repo Space sehingga strukturnya menjadi:

```text
<root-space>/
├── README.md          (dari Hugging Face Space, tambahkan metadata app_port di bawah)
├── Dockerfile         (salinan backend/Dockerfile)
├── .dockerignore      (salinan backend/.dockerignore)
├── requirements.txt   (salinan backend/requirements.txt)
└── app/               (salinan folder backend/app/)
```

Pastikan bagian paling atas `README.md` di repo **Hugging Face Space** memiliki frontmatter YAML berikut agar Space memakai Docker pada port `7860`:

```yaml
---
title: Tarik Link API
emoji: ⚡
colorFrom: yellow
colorTo: gray
sdk: docker
app_port: 7860
---
```

Lalu commit dan push ke repository Hugging Face Space. Tunggu tab **App / Logs** selesai build Docker image dan menampilkan status **Running**.

URL backend publik Space kamu akan berbentuk:
`https://<username>-tarik-link-api.hf.space` *(cek tombol `⋮ → Embed this Space` atau lihat "Direct URL" di Space jika perlu memastikan domain `.hf.space` yang aktif)*.

---

## Langkah 3 — Atur Variables & Secrets di Hugging Face Space

Buka halaman Space kamu → **Settings → Variables and secrets**:

### Variables (Wajib / Disarankan)

| Nama Variable | Nilai Contoh | Fungsi |
| :--- | :--- | :--- |
| `ALLOWED_ORIGINS` | `https://tarik-link.vercel.app` | Membatasi akses CORS hanya dari domain frontend kamu (pisahkan koma jika lebih dari satu, mis. tambah `http://localhost:5173` saat dev) |
| `RATE_LIMIT_INSPECT_PER_MIN` | `20` | Batas permintaan `POST /api/inspect` per IP per menit (`0` untuk menonaktifkan) |
| `RATE_LIMIT_DOWNLOAD_PER_MIN` | `10` | Batas permintaan `POST /api/download` per IP per menit (`0` untuk menonaktifkan) |
| `MAX_FILE_MB` | `500` | Batas maksimal ukuran unduhan per tugas |
| `JOB_TTL_SEC` | `600` | Waktu hidup file sementara sebelum auto-cleanup (detik) |
| `TRUST_PROXY_HEADERS` | `true` | Membaca IP asli pengunjung dari `X-Forwarded-For` / `CF-Connecting-IP` di balik proxy |

### Secrets (Opsional)

| Nama Secret | Fungsi |
| :--- | :--- |
| `API_KEY` | Kosongkan jika ingin terbuka untuk publik. Jika diisi, hanya pengguna yang memasukkan API Key di Pengaturan PWA yang dapat mengakses backend. |
| `YTDLP_COOKIES_FILE` | Isi hanya jika kamu menyertakan file cookies Netscape (mis. `/tmp/cookies.txt` atau mount aman; jangan pernah commit `cookies.txt` ke repo publik!). |

> **Catatan keamanan untuk repo Public Space:** Jangan pernah menaruh file `cookies.txt` atau token rahasia di file Git repository Space publik! Gunakan **Space Secrets** jika membutuhkan kredensial sensitif.

Verifikasi backend Space sudah aktif dengan membuka di browser:
`https://<username>-<nama-space>.hf.space/api/health`

Pastikan respons JSON berisi `"status": "ok"`, `"ytdlp_version"`, dan `"ffmpeg_available": true`.

---

## Langkah 4 — Sambungkan Frontend Vercel (`VITE_API_BASE_URL`)

Agar pengunjung baru yang membuka `https://tarik-link.vercel.app` langsung berstatus **Online** tanpa harus mengisi URL backend secara manual:

1. Buka dashboard proyek di **Vercel → Settings → Environment Variables**.
2. Tambahkan variabel baru:
   - **Key:** `VITE_API_BASE_URL`
   - **Value:** `https://<username>-<nama-space>.hf.space` *(tanpa garis miring `/` di akhir)*
   - **Environment:** centang **Production** (dan Preview jika diinginkan)
3. Klik **Save**, lalu masuk ke tab **Deployments → klik `⋮` pada deployment terbaru → Redeploy** (Vite membaca `VITE_*` saat proses build, sehingga redeploy wajib dilakukan setelah mengubah env var).

---

## Langkah 5 — Uji End-to-End Setelah Deploy

1. Buka `https://tarik-link.vercel.app` dari tab Incognito/baru (untuk menguji pengalaman pengunjung pertama tanpa `localStorage` lama).
2. Pastikan badge di kanan atas langsung menunjukkan **Online** beserta versi `yt-dlp`.
3. Uji satu tautan TikTok/YouTube/Instagram/X/Direct file, tekan **Cek Link**, lalu **Unduh Sekarang** dan pastikan file terunduh ke perangkat (bukan layar video hitam `0:00`).

---

## Troubleshooting Singkat

- **CORS error di console browser:** Pastikan nilai `ALLOWED_ORIGINS` di Space persis sama dengan origin URL Vercel (`https://tarik-link.vercel.app`, tanpa `/` di akhir), lalu restart Space.
- **Space sempat tertidur setelah ~48 jam tanpa trafik:** Request pertama akan membangunkan Space (tunggu 15–30 detik lalu klik **Cek Ulang** di banner).
- **YouTube/Instagram membatasi IP datacenter (HTTP 429 / anti-bot):** Coba tunggu beberapa menit, ubah opsi **Selalu unduh lewat server (Force Proxy)** sesuai kebutuhan, atau gunakan runner pribadi [`colab/README.md`](colab/README.md) / VPS dengan `YTDLP_COOKIES_FILE` privat.
