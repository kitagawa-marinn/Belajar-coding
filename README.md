# KodeKuy

Website belajar pemrograman: 17 camp, latihan singkat, ujian akhir, sertifikat, nyawa, streak, liga mingguan, dan peringkat.
Dibuat dengan Next.js dan Supabase.

Situs: https://belajar-coding-coral.vercel.app

## Menjalankan di komputer

    npm install
    cp .env.example .env.local   # isi dua nilainya
    npm run dev

## Environment variables (lokal dan Vercel)

| Nama | Isi |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_...`) |

Jangan pernah memakai secret key atau service_role key. Aplikasi tidak memerlukannya.

## Database

Skema, RLS, dan fungsi ada di `supabase/migrations/` (jalankan berurutan).
Data soal beserta kunci jawaban **sengaja tidak disimpan di repositori ini** (file `supabase/seed*` diabaikan git),
karena repositori publik akan membocorkan jawaban.

## Pengaturan wajib di Supabase

Authentication → Sign In / Providers → Email → matikan **Confirm email**, atau pasang SMTP sendiri.
Email bawaan Supabase hanya terkirim ke anggota tim proyek, jadi tanpa langkah ini orang lain tidak bisa mendaftar.

Di Authentication → URL Configuration:

- Site URL: alamat situs.
- Redirect URLs: tambahkan `<alamat situs>/reset-password` (dipakai lupa password).

Lupa password mengirim email, jadi untuk pengguna di luar tim proyek tetap perlu SMTP sendiri.

## Aturan permainan

- Nyawa: maksimal 5, berkurang 1 tiap jawaban salah pada soal yang belum selesai, pulih 1 tiap 30 menit. Ujian akhir dan Praktik tidak memakai nyawa.
- Streak: hari berturut-turut (WIB) dengan minimal satu jawaban benar. Hanya untuk akun.
- Liga: Perunggu, Perak, Emas, Berlian. Minggu mulai Senin 00.00 WIB. Tiga besar dengan minimal 50 XP naik; seminggu penuh tanpa XP turun satu tingkat.
- Nyawa tamu dihitung di browser, jadi bisa direset dengan menghapus data browser.

## Admin

Halaman `/admin` (menunya hanya muncul untuk admin) berisi daftar pengguna dan progresnya, isi ulang nyawa, reset XP, serta tambah, ubah, dan hapus materi dan soal. Email pengguna tidak ditampilkan.

Jalankan `supabase/migrations/0003_admin.sql`, daftarkan akun lewat situs, lalu jadikan admin dari SQL Editor:

```sql
insert into private.admins (user_id) select id from auth.users where email = '<email akun>';
```

Hak admin diperiksa server pada tiap aksi. Materi tanpa soal disembunyikan dari pelajar. Reset XP tidak menghapus progres, jadi soal yang sudah benar tidak memberi XP lagi.

## Keamanan

- RLS aktif di semua tabel; pengguna hanya membaca datanya sendiri.
- Kunci jawaban ada di skema `private`.
- XP hanya bertambah lewat fungsi database yang memeriksa jawaban.
- Peringkat hanya mengeluarkan urutan, username, dan XP (maksimal 50).
- Keterbatasan: tamu bisa mencoba soal dulu sebelum mendaftar, jadi peringkat bukan untuk lomba serius.

## Batas paket gratis

- Supabase: proyek bisa dijeda bila sepi selama 7 hari (pulihkan dari dashboard), dan tidak ada backup yang bisa diunduh.
- Vercel Hobby: hanya untuk pemakaian pribadi atau non-komersial
  ([Terms, bagian 4](https://vercel.com/legal/terms)); melewati batas pemakaian bisa membuat proyek dijeda.

## Uji sebelum dibagikan

1. Daftar akun di perangkat A, selesaikan satu materi, catat XP.
2. Masuk dengan akun yang sama di perangkat B: XP dan progres harus sama.
3. Hapus data browser di perangkat A, masuk lagi: progres harus tetap ada.
4. Buat akun kedua: keduanya muncul di Peringkat, dan progres akun pertama tidak terlihat.
5. Coba mode tamu, lalu daftar: jawaban tamu yang benar ikut tersimpan ke akun.
