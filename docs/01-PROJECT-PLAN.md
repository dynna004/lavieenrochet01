# Amigurumi 3D Studio
## Project Planning Document

**Project Name:** Amigurumi 3D Studio  
**Repository:** `lavieenroschet01`  
**Project Type:** Web Application  
**Project Status:** Planning and Preparation  
**Document Version:** 1.0

---

# 1. Project Overview

## 1.1. Description

Amigurumi 3D Studio adalah aplikasi berbasis web yang dirancang untuk membantu pengguna membuat, mengedit, mengelola, dan memvisualisasikan pola crochet amigurumi dalam bentuk tiga dimensi (3D).

Aplikasi ini menggabungkan penyusunan pola crochet secara visual menggunakan puzzle editor, penyuntingan pola melalui teks, serta visualisasi hasil pola dalam bentuk model 3D.

Pengguna dapat membuat pola amigurumi melalui dua pendekatan, yaitu menyusun bagian-bagian terpisah seperti kepala, badan, tangan, kaki, dan telinga, atau membuat pola sebagai satu rangkaian pengerjaan yang berkelanjutan.

Setiap perubahan yang dilakukan melalui puzzle editor maupun text editor harus selalu tersinkronisasi. Dengan demikian, pengguna dapat berpindah metode penyuntingan tanpa kehilangan konsistensi pola.

Pola yang telah dibuat kemudian diproses oleh pattern engine untuk menghasilkan visualisasi 3D. Pada tahap awal, visualisasi menggunakan bentuk geometris sederhana. Pengembangan berikutnya akan diarahkan pada tampilan yang lebih realistis dengan tekstur benang crochet.

## 1.2. Vision

Menjadi aplikasi desain amigurumi yang mengintegrasikan pembuatan pola crochet, penyuntingan visual dan tekstual, serta visualisasi 3D dalam satu lingkungan kerja yang mudah digunakan.

## 1.3. Main Concept

Amigurumi 3D Studio dibangun dengan konsep:

**Create Pattern → Edit Pattern → Validate Pattern → Generate 3D Model**

Pola crochet merupakan pusat utama aplikasi. Model 3D dihasilkan berdasarkan pola yang dibuat pengguna, bukan sebaliknya.

---

# 2. Problem Statement

Pembuatan pola amigurumi umumnya dilakukan melalui catatan teks, dokumen, atau aplikasi pencatatan sederhana. Cara tersebut memiliki beberapa keterbatasan.

1. Pengguna harus memahami notasi crochet dan menghitung jumlah tusukan secara manual.
2. Kesalahan dalam jumlah stitch atau urutan pengerjaan dapat menyebabkan bentuk amigurumi tidak sesuai.
3. Pola berbasis teks sulit memberikan gambaran visual mengenai hasil akhir.
4. Pengguna perlu berpindah antara aplikasi pencatatan pola dan aplikasi visualisasi apabila ingin melihat bentuk model.
5. Penyuntingan pola dapat menjadi kurang praktis bagi pengguna yang lebih menyukai pendekatan visual.
6. Tidak semua pengguna terbiasa membaca dan menulis notasi crochet secara manual.

Amigurumi 3D Studio dikembangkan untuk mengatasi permasalahan tersebut dengan menggabungkan editor pola, validasi pola, dan visualisasi tiga dimensi dalam satu aplikasi.

---

# 3. Project Objectives

Tujuan pengembangan aplikasi:

1. Menyediakan media untuk membuat pola amigurumi secara digital.
2. Memfasilitasi pembuatan pola menggunakan editor visual berbasis puzzle.
3. Menyediakan editor teks untuk membuat dan mengubah pola secara manual.
4. Menjaga sinkronisasi antara puzzle editor dan text editor.
5. Membantu pengguna memeriksa kesesuaian jumlah stitch dan urutan pola.
6. Menghasilkan visualisasi 3D berdasarkan pola crochet yang dibuat.
7. Mendukung pembuatan amigurumi yang terdiri atas beberapa bagian maupun satu rangkaian pengerjaan.
8. Menyediakan pengaturan warna pada bagian-bagian model.
9. Memungkinkan pengguna menyimpan, membuka, dan mengelola proyek secara lokal.

---

# 4. Target Users

Target pengguna aplikasi meliputi:

1. Pemula yang sedang mempelajari crochet dan amigurumi.
2. Penggemar crochet yang ingin membuat pola sendiri.
3. Pembuat pola atau pattern designer amigurumi.
4. Pengguna yang ingin melihat perkiraan bentuk amigurumi sebelum membuatnya secara fisik.
5. Pengguna yang ingin mengelola pola crochet secara digital.

Aplikasi dirancang agar dapat digunakan oleh pengguna pemula maupun pengguna yang sudah memiliki pengalaman dalam membuat amigurumi.

---

# 5. Core Features

## 5.1. Project Management

Fitur untuk mengelola proyek amigurumi.

Kemampuan utama:
- Membuat proyek baru.
- Memberikan nama dan deskripsi proyek.
- Membuka proyek yang sudah tersimpan.
- Menyimpan perubahan proyek.
- Mengelola bagian-bagian amigurumi.
- Menghapus proyek.
- Menyimpan proyek menggunakan penyimpanan lokal browser.

## 5.2. Puzzle Editor

Editor visual untuk membuat pola crochet menggunakan blok-blok instruksi.

Konsepnya terinspirasi dari visual programming seperti Scratch, tetapi dirancang khusus untuk kebutuhan crochet.

Blok dasar yang direncanakan:

| Block | Fungsi |
|---|---|
| MR | Membuat magic ring |
| CH | Membuat chain |
| SC | Single crochet |
| HDC | Half double crochet |
| DC | Double crochet |
| SL ST | Slip stitch |
| INC | Increase |
| DEC | Decrease |
| Repeat | Mengulang instruksi |
| Round | Menandai putaran pola |

Kemampuan utama:
- Menambahkan blok instruksi.
- Menghapus blok.
- Mengubah urutan blok.
- Mengatur jumlah pengulangan.
- Mengatur jumlah stitch.
- Mengelompokkan instruksi berdasarkan round.
- Menampilkan hasil pola dalam bentuk teks.

## 5.3. Manual Text Editor

Editor untuk menulis dan mengubah pola crochet secara langsung menggunakan teks.

Contoh pola:

```text
Round 1: MR 6 SC (6)
Round 2: INC x6 (12)
Round 3: (SC, INC) x6 (18)
Round 4: (2 SC, INC) x6 (24)
Round 5: 24 SC (24)
```

Kemampuan utama:
- Menulis pola secara manual.
- Mengubah pola yang sudah dibuat.
- Memberikan penyorotan sintaks apabila memungkinkan.
- Memeriksa struktur dan format pola.
- Menampilkan informasi kesalahan pola.
- Memperbarui puzzle editor berdasarkan perubahan teks.

## 5.4. Pattern Synchronization

Fitur inti yang menghubungkan puzzle editor dan text editor.

Prinsip utama:

**Both editors must use one shared pattern data model as their single source of truth.**

Artinya, kedua editor tidak menyimpan pola dengan struktur data masing-masing yang terpisah.

Alur sinkronisasi:

1. Pengguna membuat pola melalui puzzle editor.
2. Pola diterjemahkan ke dalam shared pattern model.
3. Text editor menampilkan representasi teks dari model tersebut.
4. Jika pengguna mengubah teks, sistem memprosesnya kembali ke shared pattern model.
5. Puzzle editor diperbarui berdasarkan model yang sama.
6. Perubahan pola diteruskan ke proses validasi dan visualisasi 3D.

Sinkronisasi harus memperhatikan:
- Perubahan instruksi.
- Perubahan jumlah pengulangan.
- Perubahan jumlah stitch.
- Perubahan urutan pengerjaan.
- Penambahan dan penghapusan round.
- Penanganan pola yang tidak valid.
- Pencegahan konflik pembaruan antareditor.

## 5.5. Pattern Validation

Fitur untuk memeriksa pola crochet.

Validasi awal meliputi:
- Pemeriksaan format instruksi.
- Pemeriksaan notasi crochet yang didukung.
- Pemeriksaan jumlah stitch.
- Pemeriksaan operasi increase dan decrease.
- Pemeriksaan jumlah pengulangan.
- Pemeriksaan konsistensi antar-round.
- Pemberian informasi kesalahan kepada pengguna.

Sistem harus dapat membedakan kesalahan sintaks, kesalahan struktur pola, dan ketidaksesuaian perhitungan stitch.

Validasi tidak boleh menganggap semua pola harus mengikuti satu bentuk standar karena beberapa pola crochet memiliki teknik dan struktur pengerjaan yang berbeda.

## 5.6. 3D Preview

Fitur untuk menampilkan model amigurumi berdasarkan pola crochet.

Tahap awal:
- Menghasilkan bentuk geometris sederhana.
- Menampilkan bentuk bola dan oval.
- Menampilkan bentuk silinder.
- Menampilkan bentuk yang melebar atau menyempit.
- Menggabungkan beberapa bagian menjadi satu model.
- Memungkinkan pengguna memutar model.
- Memungkinkan pengguna melakukan zoom.
- Mengatur warna pada setiap bagian.

Tahap pengembangan berikutnya:
- Meningkatkan detail geometri.
- Menambahkan tekstur benang.
- Mengembangkan representasi stitch yang lebih realistis.
- Menampilkan karakteristik permukaan crochet.
- Meningkatkan kemiripan model 3D dengan hasil amigurumi fisik.

Visualisasi 3D merupakan representasi perkiraan bentuk berdasarkan pola. Hasilnya tidak selalu identik dengan hasil rajutan fisik karena ukuran benang, tension, jenis hook, dan teknik pengguna dapat memengaruhi bentuk akhir.

## 5.7. Amigurumi Part Management

Aplikasi mendukung dua pendekatan pembuatan amigurumi.

**A. Part-Based Construction**

Pengguna membuat beberapa bagian secara terpisah, seperti:
- Head.
- Body.
- Arms.
- Legs.
- Ears.
- Tail.
- Additional parts.

Setiap bagian mempunyai pola, pengaturan warna, dan representasi 3D sendiri. Bagian-bagian tersebut dapat digabungkan menjadi satu model.

**B. Continuous Pattern Construction**

Pengguna membuat pola sebagai satu rangkaian pengerjaan yang berkelanjutan tanpa memisahkan setiap bagian menjadi proyek tersendiri.

Sistem tetap harus mampu memproses pola dan menghasilkan bentuk 3D berdasarkan instruksi yang tersedia.

Kedua pendekatan tersebut harus didukung dalam arsitektur aplikasi.

## 5.8. Material and Color Settings

Pengaturan tampilan model amigurumi.

Tahap awal:
- Memilih warna untuk setiap bagian.
- Mengubah warna bagian tertentu.
- Menampilkan warna pada model 3D.

Pengembangan berikutnya:
- Pengaturan ketebalan benang.
- Variasi material benang.
- Tekstur crochet.
- Pengaturan tingkat detail permukaan.

## 5.9. Local Storage

Penyimpanan proyek secara lokal menggunakan IndexedDB.

Data yang disimpan meliputi:
- Informasi proyek.
- Struktur pola crochet.
- Data bagian amigurumi.
- Pengaturan warna.
- Konfigurasi model 3D.

Pengembangan cloud storage dan akun pengguna dapat dipertimbangkan setelah MVP selesai.

---

# 6. MVP Scope

MVP merupakan versi awal aplikasi yang berfokus pada fitur utama dan dapat digunakan untuk membuktikan konsep aplikasi.

## 6.1. Features Included in MVP

1. Membuat dan mengelola proyek.
2. Membuat pola menggunakan puzzle editor.
3. Menulis pola menggunakan text editor.
4. Sinkronisasi kedua editor.
5. Mendukung blok crochet dasar.
6. Mengatur round dan repeat.
7. Menghitung jumlah stitch.
8. Melakukan validasi pola dasar.
9. Menghasilkan visualisasi 3D sederhana.
10. Mendukung bentuk dasar seperti bola, oval, dan silinder.
11. Menggabungkan beberapa bagian amigurumi.
12. Memutar dan melakukan zoom pada model.
13. Mengatur warna setiap bagian.
14. Menyimpan dan membuka proyek secara lokal.

## 6.2. Features Not Included in MVP

Fitur berikut tidak menjadi prioritas pengembangan awal:

- Simulasi fisika benang.
- Simulasi rajutan setiap loop secara individual.
- AI untuk menghasilkan pola otomatis.
- Marketplace pola crochet.
- Akun pengguna dan cloud synchronization.
- Kolaborasi secara real-time.
- Animasi proses merajut.
- Ekspor model 3D dengan animasi kompleks.
- Tekstur benang realistis dengan detail tinggi.
- Integrasi Rust/WebAssembly pada MVP tahap awal (dijadwalkan secara terencana pada fase Rust/WASM setelah engine TypeScript dan test fixtures stabil).

Fitur tersebut dapat dikembangkan setelah fungsi utama aplikasi berjalan dengan baik.

---

# 7. Technology Stack

Teknologi yang direncanakan:

## 7.1. Frontend

- React
- TypeScript
- Vite
- Tailwind CSS

Digunakan untuk membangun antarmuka dan struktur aplikasi web.

## 7.2. Visual Editor

- dnd-kit

Digunakan untuk mendukung interaksi drag-and-drop dalam puzzle editor.

## 7.3. Text Editor

- Monaco Editor

Digunakan sebagai editor teks pola crochet.

## 7.4. 3D Rendering

- Three.js
- React Three Fiber
- Drei

Digunakan untuk menghasilkan dan menampilkan visualisasi 3D di dalam aplikasi React.

## 7.5. Pattern Engine

- TypeScript (implementasi awal & referensi pada tahap MVP)
- Rust dan WebAssembly (fase terencana setelah engine TypeScript stabil)

Pada tahap awal dan MVP, pattern engine — mencakup parser, serializer, validator, perhitungan stitch, dan penerjemahan pola untuk kebutuhan model 3D — dikembangkan dan diuji terlebih dahulu menggunakan TypeScript. Pendekatan ini mempercepat iterasi dan menghasilkan test fixtures referensi saat grammar, data model, dan perilaku engine dimatangkan.

Rust dan WebAssembly merupakan fase terencana berikutnya setelah grammar, data model, dan test fixtures TypeScript stabil. Strategi ini sekaligus memudahkan pembelajaran dan penerapan Rust/WASM dengan acuan perilaku yang sudah teruji, tanpa menghambat penyelesaian MVP awal.

## 7.6. Local Storage

- IndexedDB

Digunakan untuk menyimpan proyek dan data pengguna secara lokal.

## 7.7. Version Control

- Git
- GitHub

Digunakan untuk pengelolaan kode sumber dan riwayat perubahan proyek.

Catatan: Pemilihan teknologi dapat dievaluasi selama tahap perancangan teknis apabila ditemukan kebutuhan atau kendala yang lebih tepat diselesaikan menggunakan teknologi lain. Perubahan harus didokumentasikan dan tidak dilakukan tanpa alasan teknis yang jelas.

---

# 8. System Design Principles

Pengembangan aplikasi harus mengikuti prinsip berikut.

## 8.1. Pattern-First Architecture

Pola crochet menjadi sumber utama seluruh proses aplikasi. Visualisasi 3D harus dihasilkan berdasarkan data pola yang telah diproses.

## 8.2. Single Source of Truth

Puzzle editor dan text editor menggunakan satu shared pattern data model. Tidak boleh terdapat dua sumber data pola yang berjalan secara terpisah.

## 8.3. Modular Architecture

Sistem harus dibangun dalam modul-modul terpisah agar pengembangan dan pemeliharaan lebih mudah.

Contoh modul:
- Project Management.
- Pattern Editor.
- Pattern Parser.
- Pattern Validator.
- Pattern Engine.
- 3D Generator.
- Material Manager.
- Local Storage.

## 8.4. Incremental Development

Pengembangan dilakukan secara bertahap. Fitur dasar harus berfungsi sebelum penambahan fitur yang lebih kompleks.

## 8.5. Separation of Concerns

Antarmuka pengguna, pemrosesan pola, penyimpanan, dan visualisasi 3D harus memiliki tanggung jawab yang jelas.

## 8.6. Maintainability

Kode harus mudah dipahami, dikembangkan, diuji, dan diperbaiki.

---

# 9. Development Roadmap

Pengembangan direncanakan dalam beberapa fase.

## Phase 1: Project Setup and Foundation

- Menyiapkan struktur proyek.
- Menginisialisasi React, TypeScript, dan Vite.
- Mengatur Tailwind CSS.
- Menyiapkan struktur folder.
- Menyiapkan aturan coding.
- Membuat layout dasar aplikasi.

**Expected Output:** Kerangka aplikasi web yang dapat dijalankan.

## Phase 2: UI/UX and Project Management

- Membuat dashboard.
- Membuat workspace editor.
- Membuat panel proyek.
- Membuat sistem tambah dan hapus proyek.
- Membuat sistem pengelolaan bagian amigurumi.
- Mengimplementasikan penyimpanan lokal.

**Expected Output:** Pengguna dapat membuat dan mengelola proyek.

## Phase 3: Pattern Editor

- Mengembangkan puzzle editor.
- Mengembangkan text editor.
- Membuat blok instruksi crochet.
- Mengimplementasikan pengelolaan round dan repeat.
- Mengembangkan shared pattern data model.
- Mengimplementasikan sinkronisasi kedua editor.

**Expected Output:** Pengguna dapat membuat dan mengubah pola melalui dua editor yang tersinkronisasi.

## Phase 4: TypeScript Pattern Engine and Validation

- Mengembangkan dan memfinalkan pattern engine menggunakan TypeScript.
- Membuat dan menguji parser serta serializer pola di TypeScript.
- Membuat validasi sintaks dan struktur pola.
- Mengembangkan perhitungan stitch dan validasi antar-round.
- Menambahkan pengujian round-trip serta test fixtures pada engine TypeScript.

**Expected Output:** Pola dapat diproses, diserialisasi, dan divalidasi secara stabil oleh pattern engine berbasis TypeScript.

## Phase 5: Basic 3D Generator

- Mengembangkan generator bentuk dasar.
- Menghubungkan data pola dengan geometri 3D.
- Mengembangkan bentuk bola, oval, dan silinder.
- Menggabungkan beberapa bagian amigurumi.
- Mengimplementasikan kontrol rotasi dan zoom.

**Expected Output:** Pola dapat menghasilkan representasi 3D sederhana.

## Phase 6: Appearance and Material

- Mengembangkan pengaturan warna.
- Menambahkan material dasar.
- Meningkatkan kualitas visualisasi.
- Menyiapkan fondasi tekstur benang.

**Expected Output:** Model 3D dapat dikustomisasi secara visual.

## Phase 7: Rust/WASM Pattern Engine (Planned)

- Dilakukan setelah grammar, data model, dan test fixtures pada pattern engine TypeScript stabil.
- Membangun ulang atau memigrasikan modul pemrosesan pola (parser, serializer, validator, dan perhitungan stitch) menggunakan Rust dan WebAssembly.
- Mengintegrasikan engine Rust/WASM di balik adapter TypeScript yang sudah disiapkan.
- Menjalankan pengujian kesetaraan hasil (*equivalence tests*) agar output dan diagnostik Rust/WASM setara dengan implementasi TypeScript.

**Expected Output:** Engine Rust/WASM yang terintegrasi ke aplikasi web dan teruji setara dengan implementasi TypeScript.

## Phase 8: Integration and Testing

- Menguji seluruh fitur.
- Menguji sinkronisasi editor.
- Menguji validasi pola.
- Menguji konsistensi hasil 3D.
- Memperbaiki bug.
- Mengoptimalkan performa.
- Menyiapkan dokumentasi penggunaan.

**Expected Output:** Aplikasi yang terintegrasi penuh dan siap digunakan.

---

# 10. Testing Strategy

Pengujian dilakukan secara bertahap berdasarkan modul aplikasi.

## 10.1. Functional Testing

Memastikan setiap fitur berjalan sesuai kebutuhan.

## 10.2. Synchronization Testing

Memastikan perubahan melalui puzzle editor dan text editor selalu menghasilkan data pola yang konsisten.

## 10.3. Pattern Validation Testing

Memastikan sistem dapat mendeteksi kesalahan sintaks, jumlah stitch, dan struktur pola.

## 10.4. 3D Rendering Testing

Memastikan perubahan pola menghasilkan perubahan representasi model 3D yang sesuai.

## 10.5. Storage Testing

Memastikan proyek dapat disimpan, dibuka kembali, dan tidak kehilangan data.

## 10.6. Integration Testing

Memastikan seluruh modul dapat bekerja bersama tanpa konflik.

---

# 11. Development Workflow and AI Agent Guidelines

Antigravity digunakan sebagai AI coding assistant dalam proses pengembangan.

Aturan kerja:

1. Pengembangan harus mengikuti dokumen perencanaan proyek.
2. Pekerjaan dilakukan secara bertahap sesuai roadmap.
3. Jangan mengembangkan seluruh aplikasi sekaligus dalam satu instruksi besar.
4. Sebelum mengimplementasikan fitur, pahami struktur proyek dan kebutuhan fitur tersebut.
5. Gunakan teknologi yang telah disepakati kecuali terdapat alasan teknis yang kuat untuk mengubahnya.
6. Hindari membuat komponen atau fungsi yang tidak diperlukan.
7. Pisahkan kode berdasarkan tanggung jawab modul.
8. Pastikan setiap fitur dapat dijalankan dan diuji sebelum melanjutkan ke tahap berikutnya.
9. Jangan menghapus atau mengubah fitur yang sudah berjalan tanpa alasan yang jelas.
10. Dokumentasikan perubahan arsitektur dan keputusan teknis.
11. Jangan memasukkan dependency yang tidak diperlukan.
12. Perhatikan keamanan dan validasi input pengguna.
13. Jangan mengarang fungsi atau API dari library yang digunakan; periksa dokumentasi resmi jika diperlukan.

## Git Workflow

Pemilik repository bertanggung jawab atas seluruh aktivitas commit dan push.

Antigravity hanya bertugas:
- Membuat file.
- Mengubah kode.
- Memperbaiki bug.
- Menjalankan pemeriksaan dan pengujian.
- Memberikan ringkasan perubahan.

Antigravity tidak boleh:
- Menjalankan `git commit`.
- Menjalankan `git push`.
- Mengubah riwayat Git.
- Menghapus branch atau repository.

Setiap perubahan harus ditinjau dan disetujui pemilik proyek sebelum dilakukan commit secara manual.

---

# 12. Expected Final Product

Hasil akhir yang diharapkan adalah aplikasi web yang memungkinkan pengguna:

1. Membuat proyek amigurumi.
2. Menentukan apakah pola dibuat sebagai bagian terpisah atau satu rangkaian.
3. Membuat pola melalui puzzle editor.
4. Menulis pola melalui text editor.
5. Mengedit pola melalui kedua editor secara tersinkronisasi.
6. Memeriksa kesalahan dan jumlah stitch.
7. Menghasilkan visualisasi 3D berdasarkan pola.
8. Menggabungkan beberapa bagian amigurumi.
9. Mengatur warna dan tampilan model.
10. Menyimpan dan membuka kembali proyek.

Aplikasi diharapkan menjadi lingkungan kerja terintegrasi untuk proses perancangan pola crochet hingga visualisasi model amigurumi.

---

# 13. Project Success Criteria

MVP dianggap berhasil apabila:

- Aplikasi web dapat dijalankan dengan stabil.
- Pengguna dapat membuat dan mengelola proyek.
- Puzzle editor dapat menyusun instruksi crochet dasar.
- Text editor dapat membaca dan mengubah pola yang didukung.
- Kedua editor menggunakan satu sumber data pola dan tersinkronisasi.
- Pattern engine berbasis TypeScript dapat memproses, menserialisasi, dan memvalidasi pola dasar sebagai acuan MVP awal (sebelum fase integrasi terencana Rust/WASM di Phase 7).
- Sistem dapat menghitung jumlah stitch untuk pola yang didukung.
- Model 3D sederhana dapat dihasilkan dari data pola.
- Sistem mendukung pembuatan model dengan beberapa bagian.
- Pengguna dapat mengubah warna bagian model.
- Proyek dapat disimpan dan dibuka kembali tanpa kehilangan data.

---

# 14. Future Development

Setelah MVP selesai, pengembangan dapat diarahkan pada:

1. Visualisasi tekstur benang yang lebih realistis.
2. Representasi stitch secara lebih detail.
3. Pengaturan jenis dan ketebalan benang.
4. Simulasi bentuk berdasarkan karakteristik benang dan tension.
5. Fitur ekspor pola ke PDF.
6. Fitur ekspor model 3D.
7. Sistem akun dan penyimpanan cloud.
8. Berbagi proyek dan pola.
9. AI-assisted pattern creation.
10. Fitur komunitas dan marketplace pola.
11. Pengembangan lanjutan engine Rust/WASM (misalnya komputasi geometri lanjutan dan simulasi benang).

Pengembangan fitur lanjutan harus mempertimbangkan stabilitas sistem utama dan kebutuhan pengguna.

---

# 15. Conclusion

Amigurumi 3D Studio dirancang sebagai aplikasi berbasis web yang mengintegrasikan pembuatan pola crochet, penyuntingan visual dan tekstual, validasi pola, serta visualisasi model tiga dimensi.

Fokus utama pengembangan adalah membangun sistem pola yang terstruktur dan tersinkronisasi. Puzzle editor dan text editor menjadi dua antarmuka untuk mengelola sumber data pola yang sama. Selanjutnya, pattern engine memproses data tersebut untuk menghasilkan representasi 3D.

Pengembangan dilakukan secara bertahap dengan mengutamakan fungsionalitas inti, modularitas, konsistensi data, dan kemudahan pengembangan di masa mendatang.

**Core Principle: One Pattern, Two Editors, One Synchronized System, and One 3D Visualization.**