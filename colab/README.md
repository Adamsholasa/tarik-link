# Runner Google Colab — Universal Link Downloader

Folder ini berisi notebook untuk menjalankan backend FastAPI (`backend/`) secara sementara di **Google Colab** dan mengeksposnya lewat **Cloudflare Quick Tunnel** (`https://*.trycloudflare.com`) agar bisa diakses dari frontend PWA tanpa menyewa VPS.

## Prasyarat

* Akun Google untuk membuka [Google Colab](https://colab.research.google.com/).
* Sumber kode `backend/`, lewat salah satu dari dua cara:
  1. **Mode `git` (disarankan):** URL repositori Git publik yang berisi folder `backend/`.
  2. **Mode `upload_zip`:** Arsip `.zip` lokal yang berisi folder `backend/` (beserta `requirements.txt` dan `app/`).

## Cara Menjalankan di Google Colab

1. Buka [colab/run_backend_colab.ipynb](run_backend_colab.ipynb) di Google Colab (upload file `.ipynb` atau buka langsung dari GitHub).
2. Pada **Sel 1 (Konfigurasi)**, atur parameter berikut:
   * `SOURCE_MODE`: pilih `"git"` atau `"upload_zip"`.
   * `REPO_URL`: jika pakai `"git"`, isi URL repo Git kamu (mis. `https://github.com/<username>/<repo>.git`).
   * `TUNNEL_PROVIDER`: pilih `"cloudflared"` (`https://*.trycloudflare.com`), `"localhost_run"` (`https://*.lhr.life`), atau `"ngrok"` (isi `NGROK_AUTHTOKEN`).
   * `ALLOWED_ORIGINS`: masukkan origin frontend PWA yang diizinkan, dipisah koma (mis. `http://localhost:5173,https://tarik-link.vercel.app`).
   * `API_KEY` *(opsional)*: isi token acak jika ingin mengaktifkan proteksi header `X-API-Key` supaya tunnel tidak dipakai sembarangan oleh pihak luar. Kosongkan jika belum dipakai.
   * `YTDLP_COOKIES_FILE` *(opsional)*: path ke file Netscape `cookies.txt` (mis. `/content/cookies.txt`) jika YouTube meminta verifikasi anti-bot atau Instagram mengembalikan `HTTP 429`. Kosongkan jika tidak dipakai.
   * `MAX_FILE_MB` & `JOB_TTL_SEC`: biarkan default (`500` MB dan `600` detik / 10 menit) atau sesuaikan kebutuhan.
3. Jalankan sel secara berurutan dari **Sel 1** sampai **Sel 5** (atau klik **Runtime → Run all**):
   * **Sel 2** memastikan `ffmpeg` terpasang (idempoten).
   * **Sel 3** mengambil kode `backend/`, memasang `requirements.txt`, dan memperbarui `yt-dlp` ke versi terbaru.
   * **Sel 4** menyalakan `uvicorn app.main:app` di background port `8000` lalu mengecek `GET http://127.0.0.1:8000/api/health` sampai `ok`.
   * **Sel 5** mengunduh `cloudflared` (jika belum ada), membuka Quick Tunnel, dan mencetak URL publik `https://*.trycloudflare.com`.
4. *(Opsional)* Jalankan **Sel 6** untuk uji cepat `/api/health`, validasi anti-SSRF, atau `POST /api/inspect` pada tautan publik langsung dari Colab.

## Menyambungkan URL Tunnel ke Frontend PWA

1. Salin URL publik yang dicetak di output **Sel 5** (format `https://<acak>.trycloudflare.com`, tanpa garis miring di akhir).
2. Buka frontend PWA Universal Link Downloader, lalu klik ikon **Pengaturan** (`SettingsModal`).
3. Tempel URL tersebut ke kolom **Backend Base URL**, lalu simpan.
4. Pastikan badge koneksi di header berubah menjadi **Online** dan menampilkan versi `yt-dlp`.

## Mematikan Server dengan Bersih

Jika selesai memakai atau ingin mereset sesi, jalankan **Sel 7 (Stop & Cleanup)** untuk menghentikan proses `cloudflared` dan `uvicorn` serta menghapus file sementara di `/tmp/downloads`.

## Catatan Penting & Troubleshooting

* **URL tunnel berubah setiap restart:** Cloudflare Quick Tunnel bersifat sementara. Setiap kali runtime Colab di-restart atau terputus karena *idle timeout*, jalankan ulang notebook lalu perbarui **Backend Base URL** di menu Pengaturan PWA (tidak perlu *re-deploy* frontend).
* **Batas durasi & idle Colab:** Colab gratis cocok untuk development, pengujian, dan pemakaian pribadi. Untuk layanan online 24/7, pindahkan folder `backend/` ke VPS/container menggunakan `backend/Dockerfile`.
* **YouTube membatasi IP datacenter Colab:** IP cloud Google Colab kadang memicu pemeriksaan anti-bot dari YouTube (mis. error *"Sign in to confirm you’re not a bot"*). Beberapa langkah yang bisa dicoba:
  1. Pastikan **Sel 3** sudah memperbarui `yt-dlp` ke versi terbaru.
  2. Uji dulu memakai tautan publik dari platform lain (TikTok, X, Instagram publik) untuk memastikan backend dan tunnel normal.
  3. Restart runtime Colab (*Runtime → Disconnect and delete runtime*) agar mendapat alokasi IP baru.
  4. Jika tetap sering terkena batasan YouTube atau HTTP 429 Instagram, unggah file `cookies.txt` (format Netscape, jangan di-commit ke Git) ke sesi Colab lalu isi path-nya pada `YTDLP_COOKIES_FILE` di Sel 1, atau deploy `backend/` secara permanen memakai `backend/Dockerfile` (lihat `DEPLOY.md`).
