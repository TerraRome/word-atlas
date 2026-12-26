# AGENTS.md — Word Atlas

Panduan untuk agen AI (Claude, Gemini) yang bekerja di proyek ini. Baca seluruhnya sebelum mulai.

## Pemilik & bahasa
- Pemilik: Terra. Balas dalam **Bahasa Indonesia**, singkat dan jelas.
- Aplikasi punya dua bahasa: Indonesia (bawaan) dan Mandarin (asli). Arti kata yang belum diterjemahkan tampil dalam bahasa Inggris.
- Keputusan desain yang ditandai terkunci hanya boleh diubah dengan persetujuan Terra. Kalau ragu, tanya dulu.

## Proyek
- Word Atlas adalah aplikasi web kosakata IELTS: 7.298 kata bergambar, audio UK/US, dan pengulangan FSRS. Tidak ada akun atau server; progres tersimpan di browser.
- Stack: React 19, TypeScript (strict), Vite, ts-fsrs, WebGL2. Tanpa library state atau UI framework.
- `origin` = `TerraRome/word-atlas` (fork publik). `upstream` = `designfuchen/word-atlas`.
- Cara pakai: `README.en.md`. Format data: `docs/dataset.md`. Pembuatan data: `docs/pipeline.md`. Belajar dan FSRS: `docs/learning-model.md`.

### Peta kode
- `src/pages/`, `src/ui/`: halaman dan komponen. Teks UI lewat `t("kalimat Mandarin", params)` dari `src/lib/i18n/`; kalimat Mandarin adalah kuncinya. Teks baru wajib punya terjemahan Indonesia, dan `npm run check:i18n` memeriksanya.
- `src/atlas/`: tipe dan pemuat data. `src/store/`: progres, sesi, kuis, FSRS, ekspor Anki.
- `src/lib/`: pencarian, audio, teks, tes penempatan. `src/galaxy/`: peta bintang.
- `public/sw.js`: cache offline, hanya aktif di build produksi.

### Data
- Isi kata tersimpan di tiga bentuk yang harus sinkron: `data/word-atlas.json`, `data/word-atlas.csv`, dan `public/atlas/` (`index.json` + `entries/0.json`–`72.json`, 100 kata per file).
- Terjemahan Indonesia adalah lapisan terpisah: sumbernya `data/translations/id/`, hasil build-nya `public/atlas/i18n/id/`. Data asli tidak diubah. Setelah mengubah sumbernya, jalankan `npm run build:i18n-data` lalu `npm run check:translations`. Gaya bahasanya di `docs/translation-id.md`.
- `scripts/atlas/build_atlas.py` membuat ketiganya dari `.local/forge/`, yang tidak ada di repo. Jangan jalankan di sini: tanpa sumber itu hasilnya kosong dan menimpa data yang ada.
- Jangan ubah `id` kata, urutan kata, `id` dataset (`word-atlas-open`), atau kunci `word-atlas:v2:*`. Progres belajar bergantung pada semuanya.
- `PUBLIC_MANIFEST.json` dibuat oleh `scripts/package_public.py`; jangan edit manual.

### Lisensi
- Kode: MIT (`LICENSE`). Data, gambar, dan audio: CC BY 4.0 (`CONTENT_LICENSE.md`).
- Pertahankan atribusi `Word Atlas contributors — CC BY 4.0` beserta tautan lisensi, dan nyatakan bila isi diubah atau diterjemahkan.

## Alur Kerja Senior Dev

Tentukan ukuran tugas dulu, sebutkan dalam satu baris, lalu ikuti alurnya.
Skill bertanda (user) hanya bisa dijalankan pengguna. Saat tiba di langkah itu, berhenti dan minta pengguna mengetik perintahnya.

### Tugas kecil
Satu sampai beberapa file, lingkup jelas, tidak kritis.
1. Perjelas permintaan: `/mattpocock-skills:grill-me` (user), singkat saja.
2. Kerjakan dengan `ponytail:ponytail`. Untuk bug, tambah `mattpocock-skills:diagnosing-bugs`.
3. Review sekali dengan `ponytail:ponytail-review`.

Lewati spec, tiket, dan retro.

### Tugas sedang/besar atau area kritis
Fitur multi-modul, perubahan massal pada data kata, atau perubahan format progres belajar.
1. Sekali per repo, sebelum langkah 3: `/mattpocock-skills:setup-matt-pocock-skills` (user). Lewati bila `docs/agents/issue-tracker.md` sudah ada.
2. Perjelas rencana: `/mattpocock-skills:grill-with-docs` (user).
3. Tulis spec: `/mattpocock-skills:to-spec` (user).
4. Pecah jadi tiket: `/mattpocock-skills:to-tickets` (user).
5. Kerjakan: `/mattpocock-skills:implement-spec` (user), dengan `mattpocock-skills:tdd`.
6. Review dengan `mattpocock-skills:code-review`.
7. Tulis isi PR dengan `mattpocock-skills:pr`.
8. Jika perlu, evaluasi: `/mattpocock-skills:retro` (user).

Di alur ini jangan pakai `ponytail` atau `ponytail-review`.

### Aturan umum
- Keputusan arsitektur yang sulit dibatalkan: jelaskan pilihan dan risikonya, lalu tunggu persetujuan.
- Periksa diff dan jalankan tes sebelum bilang selesai. Jika tes gagal, katakan apa adanya.
- Satu tugas per sesi. Untuk tugas yang tidak berkaitan, sarankan sesi baru.
- Commit atau push hanya jika diminta. PR ditujukan ke `TerraRome/word-atlas`, bukan ke `upstream`, kecuali Terra meminta.

## Pembagian peran
- **Claude (orkestrator):** plan, membagi tugas, keputusan, dan review. Tidak menulis perubahan kode besar sendiri; edit satu dua baris boleh.
- **Gemini lewat `agy` (`coder` / `fixer`):** implementasi dan perbaikan bug. Kalau menerima brief dari Claude, lewati fase plan dan review: kerjakan, jalankan tes, lalu lapor.
- **`explorer`:** memetakan kode. **`designer`:** UI/UX. **`oracle`:** saran untuk keputusan sulit.
- Brief harus lengkap: path absolut proyek (`H:/Project AI/word-atlas`), tujuan, file, plan, kriteria selesai, dan ukuran tugas (kecil atau sedang/besar).
- Bagian yang terpisah boleh paralel; bagian yang menyentuh file sama dikerjakan bergantian.
- Orkestrator memeriksa diff dan hasil tes sebelum menyatakan selesai.

## Aturan kerja bersama
- Mulai: cek `git status`, lalu `git pull` bila working tree bersih. Buat branch sendiri untuk setiap tugas (`claude/<nama-task>` atau `gemini/<nama-task>`); jangan commit langsung ke `main`.
- Commit kecil dengan pesan jelas.
- Jangan `git reset`, `git clean`, `git stash`, atau membuang perubahan milik Terra.
- Jangan commit `.env*`, `.local/`, `node_modules/`, atau `dist/`.
- Repo ini publik: jangan menaruh API key atau data pribadi di file, issue, atau PR.
- Repo berisi puluhan ribu file media. Hindari pemindaian rekursif seluruh repo; batasi ke `src`, `scripts`, `docs`, `e2e`, dan file data yang diperlukan.
- Jangan tambah dependency tanpa evaluasi, dan jangan rombak arsitektur tanpa alasan teknis kuat.
- Perubahan tampilan besar: tawarkan pilihan ke Terra dulu.
- Masalah di luar cakupan dicatat dan dilaporkan, tidak ikut dikerjakan.

## Menjalankan
```powershell
npm ci          # pasang dependency dari lockfile
npm run dev     # http://127.0.0.1:5188
```
Port 5188 bersifat strict. Kalau sudah terpakai, mungkin server Terra sedang berjalan: jangan dimatikan, pakai `npm run dev -- --port 5189`.

## Tes & definisi selesai
```powershell
node --import tsx --test src/lib/text.test.ts   # satu file, saat mengerjakan
npm test                                        # semua unit test
npm run check:atlas                             # bila menyentuh data kata atau media
npm run build                                   # cek tipe + build produksi
npm run test:e2e                                # bila menyentuh UI atau alur
python -m unittest discover -s scripts -p "test_*.py" -v   # bila menyentuh scripts/package_public.py
```
- **Jangan over-test.** Selama mengerjakan dan meninjau, jalankan hanya tes yang terkait dengan perubahan. Yang tidak berkaitan tidak perlu dites ulang.
- **Full suite cukup sekali**, di akhir sebelum PR: `npm test`, `npm run check:atlas`, dan `npm run build` (sama dengan CI, yang juga menjalankan tes Python). Kalau ada yang gagal, perbaiki lalu ulangi hanya tes yang gagal dan yang terkait perbaikannya.
- Reviewer memakai hasil tes yang sudah dilaporkan untuk commit yang sama, tidak mengulangnya.
- `npm run test:py` memakai `python3`, yang tidak bisa dijalankan di laptop ini. Pakai perintah `python` di atas.
- `test:e2e` memakai `dist/` yang sudah ada, jadi build ulang dulu. Isi `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` dengan path Chromium bila browser Playwright belum terpasang.
- Logika baru yang tidak sepele wajib punya tes.
- Perubahan visual dicek di browser: mode terang, mode gelap, dan lebar 375px.
- Selesai berarti permintaan terpenuhi, tes yang relevan lulus, dan review sudah ditindaklanjuti.
- Jangan klaim lulus tanpa bukti. Laporkan perubahan, hasil tes, serta yang dilewati atau masih berisiko.

## Agent skills

### Issue tracker

Spec dan tiket disimpan sebagai file markdown lokal di `.scratch/`. Lihat `docs/agents/issue-tracker.md`.

### Triage labels

Memakai lima label bawaan. Lihat `docs/agents/triage-labels.md`.

### Domain docs

Single-context: satu `GLOSSARY.md` dan `docs/adr/` di root. Lihat `docs/agents/domain.md`.
