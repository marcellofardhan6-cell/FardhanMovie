# FardTV

Katalog film & streaming berbasis TMDB. Dark mode, tanpa iklan, multi-server player. Deploy-ready untuk Vercel.

## Menjalankan Lokal

```bash
npm install
npm run dev      # development
npm run build && npm run start   # production
```

Buka [http://localhost:3000](http://localhost:3000).

## Deploy ke Vercel

1. Push repo ini ke GitHub
2. Import di [vercel.com/new](https://vercel.com/new) — framework terdeteksi otomatis (Next.js), nama project bisa diisi `fardhanflix`
3. Tambahkan Environment Variables di dashboard Vercel:

| Key | Value |
|---|---|
| `TMDB_API_KEY` | API key (v3) dari TMDB |
| `TMDB_READ_ACCESS_TOKEN` | API Read Access Token (v4, JWT panjang) |
| `NEXT_PUBLIC_TMDB_IMAGE_BASE` | `https://image.tmdb.org/t/p` |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL dari Supabase (Project Settings > API) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon/public key dari Supabase (Project Settings > API) |

4. Deploy

## Setup Akun & Sinkronisasi (Supabase)

Agar daftar Favorites & Continue Watching tersinkron antar perangkat (dengan migrasi otomatis data guest dari localStorage tanpa hilang):

1. Buat project gratis di [supabase.com](https://supabase.com/)
2. Buka **SQL Editor**, lalu jalankan isi file `supabase/schema.sql` untuk membuat tabel `user_favorites` dan `user_watch_history` beserta Row Level Security (RLS).
3. Di **Project Settings > API**, salin `Project URL` dan `anon public key` ke `.env.local` (lokal) atau Environment Variables di Vercel sebagai `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Di **Authentication > URL Configuration**:
   - **Site URL**: `https://fardtv.my.id` (atau domain Vercel kamu)
   - **Redirect URLs**: tambahkan `https://fardtv.my.id/auth/callback` dan `http://localhost:3000/auth/callback`
5. Untuk **Login dengan Google**: buka **Authentication > Providers > Google**, aktifkan, lalu masukkan Client ID & Client Secret dari Google Cloud Console (Authorized Redirect URI mengikuti Callback URL yang ditampilkan Supabase).

## Mendapatkan TMDB API Key

1. Buat akun di [themoviedb.org](https://www.themoviedb.org/)
2. **Settings > API**
3. Request API key (pilih "Developer")
4. Salin **API Read Access Token** (JWT panjang) — dipakai untuk `TMDB_READ_ACCESS_TOKEN`

## Server Player

Multi-server embed dengan fallback. Klik nama server di atas player untuk ganti jika satu server down:

| # | Provider | Catatan |
|---|----------|---------|
| 1 | VidFast | Paling stabil |
| 2 | VidLink | Stabil |
| 3 | VidSrc.pm | |
| 4 | VidSrc.to | |
| 5 | VidSrc.cc | |
| 6 | 2Embed | |
| 7 | NontonGo | Konten Indonesia/Asia |
| 8 | AutoEmbed | |
| 9 | MoviesAPI | |
| 10 | Smashy | |

Player **tanpa sandbox** — hampir semua provider embed menolak iframe sandboxed ("Playback blocked").

## Struktur

```
app/          — Next.js App Router (halaman)
components/   — UI components (player, card, carousel, dst.)
lib/tmdb.ts   — TMDB API helper (id-ID + fallback en-US)
_old-laravel/ — arsip project Laravel lama (tidak dipakai)
```
