# Panduan Pengguna — Amigurumi 3D Studio (MVP v0.1.0)

## 1. Membuat & Mengelola Proyek
1. Di halaman **Dashboard**, klik **Create New Project**.
2. Masukkan **Project Name**, deskripsi (opsional), lalu pilih mode konstruksi:
   - **Part-Based Construction:** cocok untuk boneka yang terdiri atas beberapa bagian (*Head, Body, Arm, Leg, Ear, Tail*).
   - **Continuous Pattern:** cocok untuk pola satu rangkaian tanpa pemisahan bagian.
3. Semua perubahan otomatis tersimpan lokal di **IndexedDB** browser Anda (tekan `Ctrl+S` / `Cmd+S` atau tombol **Save** kapan saja untuk menyimpan segera).
4. Untuk menghapus proyek di Dashboard, klik **Delete** lalu konfirmasi pada kotak **Confirm Delete**.

---

## 2. Mengelola Bagian (Parts)
- Pada panel kiri (**Parts**), klik **Add Part** untuk menambah bagian baru (tersedia saran nama cepat *Head, Body, Arm, Leg, Ear, Tail*).
- Gunakan tombol **Hide / Show** untuk menyembunyikan atau menampilkan bagian di **3D Preview**.
- Gunakan tombol **Up / Down** untuk mengatur urutan, **Rename** untuk mengubah nama, dan **Remove** untuk menghapus.
- Anda dapat berpindah antara **Part-Based** dan **Continuous** kapan saja — data kedua mode tetap tersimpan aman.

---

## 3. Menyusun Pola dengan Puzzle Editor & Text Editor
Kolom kanan berisi **Pattern Editor** dengan dua tab yang selalu tersinkronisasi:
- **Tip cepat:** Pada pola kosong, klik **Load Sample Sphere** untuk langsung memuat contoh bola amigurumi 8 round.
- **Puzzle Editor:**
  - Klik **+ Add Round** (melingkar) atau **+ Add Row** (datar), lalu tambahkan blok (`MR`, `SC`, `HDC`, `DC`, `SL ST`, `CH`, `INC`, `DEC`, `Repeat`).
  - Geser pegangan `⋮⋮` (*drag-and-drop*) atau pakai tombol **Up / Down** untuk mengubah urutan.
  - Badge angka stitch terhitung (misal `18 st`) tampil langsung di tiap kartu Round/Row.
- **Text Editor:**
  - Mendukung format standar dan variasi umum (`R1:`, `Rnd 2:`, `6sc`, `slst`, komentar `# catatan`).
  - Klik **Format Canonical** untuk merapikan teks ke format standar.
  - Jika ada salah ketik, teks invalid **tetap dipertahankan** bersama pesan baris/kolom error, sementara Puzzle Editor & 3D Preview tetap memakai pola valid terakhir.

### Contoh Notasi yang Didukung
```text
# Bola amigurumi dasar
Round 1: MR 6 SC (6)
Round 2: INC x6 (12)
Round 3: (SC, INC) x6 (18)
Round 4: (2 SC, INC) x6 (24)
Round 5: 24 SC (24)
Round 6: (2 SC, DEC) x6 (18)
Round 7: (SC, DEC) x6 (12)
Round 8: DEC x6 (6)
```

### Aturan Perhitungan Stitch MVP
- `SC`, `HDC`, `DC`: mengonsumsi 1 stitch sebelumnya, menghasilkan 1 stitch (0 konsumsi jika langsung di dalam `MR`).
- `INC`: mengonsumsi 1 stitch, menghasilkan 2 stitch.
- `DEC`: mengonsumsi 2 stitch, menghasilkan 1 stitch (tidak boleh langsung di dalam `MR`).
- `CH`: bersifat struktural secara default (tidak otomatis menambah total round, memunculkan peringatan).
- `SL ST`: default untuk penyambungan/penutupan di akhir round (tidak menambah total stitch; penggunaan >1x atau di tengah round memunculkan peringatan).

---

## 4. Inspeksi 3D Preview, Perakitan, & Warna Benang
Kolom tengah terbesar menampilkan **3D Preview**:
- **Putar model:** klik & geser (*drag*) di area 3D.
- **Zoom:** gulir (*scroll*) mouse.
- **Reset Camera:** kembalikan sudut pandang awal.
- **Part Transform:** atur `Pos X`, `Pos Y`, `Pos Z`, dan `Scale` untuk merakit posisi beberapa bagian (misalnya meletakkan *Head* di atas *Body*).
- **Yarn Color:** pilih dari 10 warna benang preset atau klik **Custom** untuk memilih warna hex bebas. Perubahan warna tidak mengubah isi pola Anda.

> **Catatan:** Visualisasi 3D merupakan aproksimasi geometris bentuk dasar. Pola `Row` datar saja belum dirender sebagai mesh 3D pada MVP dan akan ditandai status **Unsupported** secara eksplisit.

