export const intro: Record<string, string> = {
  // Placement CEFR levels & summaries (placement.ts)
  入门: "Pemula",
  基础: "Dasar",
  进阶: "Menengah",
  中高: "Lanjut",
  高级: "Mahir",
  精通: "Fasih",
  "正处在英语词汇启航阶段，先把最常用的核心星辰点亮，进步会非常直观。":
    "Baru mulai membangun kosakata. Fokus dulu ke kata inti sehari-hari agar progresnya cepat terasa.",
  "日常基础词已有一定积累，稳固高频表达后就能顺畅读懂常见话题。":
    "Kata dasar harian sudah cukup kuat. Perkuat kosakata sering pakai agar bacaan umum makin lancar.",
  "已跨过基础门槛，正迈向雅思核心词汇区间，坚持积累很快就能突破瓶颈。":
    "Fondasimu sudah lewat tahap dasar dan masuk area inti IELTS. Konsisten sebentar lagi akan naik kelas.",
  "具备扎实的中高阶词汇储备，攻克学术高频与同义替换就能冲刺高分。":
    "Kosakata menengah-lanjutmu sudah solid. Dalami kata akademik dan sinonim untuk mengejar skor tinggi.",
  "拥有优秀的高阶英语词汇视野，精炼 C1–C2 学术精词即可向顶尖表现迈进。":
    "Wawasan kosakata tingkat lanjutmu sangat baik. Asah kata akademik C1–C2 untuk hasil maksimal.",
  "词汇深度已达精通水准，足以从容驾驭复杂学术文本与精准地道表达。":
    "Penguasaan kosakatamu sudah di tingkat fasih, siap menghadapi teks akademik yang kompleks.",

  // Onboarding (Onboarding.tsx)
  日常词还不太稳: "Kata harian belum mantap",
  "目标 5.5 – 6 分": "Target 5.5 – 6",
  "目标 6.5 – 7 分": "Target 6.5 – 7",
  "冲刺 7.5 分以上": "Incar 7.5 ke atas",
  欢迎: "Selamat datang",
  "欢迎来到 Word Atlas": "Selamat datang di Word Atlas",
  "{count} 颗星，等你一颗颗点亮。": "{count} bintang menunggu kamu nyalakan satu per satu.",
  "你从哪里出发？": "Mau mulai dari tingkat mana?",
  "不确定等级？2 分钟测一下": "Belum yakin tingkatmu? Tes 2 menit dulu",
  "每天点亮几颗新星？": "Berapa kata baru per hari?",
  "{n} 颗": "{n} kata",
  "{n} 颗 · 推荐": "{n} · Saran",
  出发: "Mulai belajar",
  "不用注册。进度只留在这台设备上，随时可以在「我的」里修改。":
    "Tanpa akun. Progres tersimpan di perangkat ini dan bisa kamu ubah kapan saja di menu Saya.",

  // PlacementModal (PlacementModal.tsx)
  "起点等级已设为 {code}（{name}）": "Tingkat awal diatur ke {code} ({name})",
  "2 分钟词汇量定级": "Tes penempatan 2 menit",
  定级完成: "Tes selesai",
  "第 {current} / {total} 词": "Kata {current} / {total}",
  返回上一词: "Kembali ke kata sebelumnya",
  上一词: "Sebelumnya",
  关闭定级测试: "Tutup tes penempatan",
  "诚实自检：请按看到释义前的真实印象选择": "Jawab jujur sesuai ingatanmu sebelum melihat arti",
  "不确定？点此偷看释义": "Ragu? Intip artinya di sini",
  选择你对这个词的熟悉程度: "Pilih seberapa familiar kamu dengan kata ini",
  认识: "Tahu",
  一眼知道意思: "Langsung paham",
  有点印象: "Pernah lihat",
  似曾相识: "Agak ingat",
  不认识: "Belum tahu",
  完全陌生: "Masih asing",
  "快捷键 1 / 2 / 3 快速作答 · R 听发音 · 随时可关闭":
    "Pintasan 1 / 2 / 3 untuk menjawab · R dengar audio · Bisa ditutup kapan saja",
  词汇量估算结果: "Hasil perkiraan kosakata",
  估算英语词汇量: "Perkiraan kosakata Inggris",
  词: "kata",
  "雅思参考 {band}": "Kisaran IELTS {band}",
  "CEFR 六阶掌握度": "Penguasaan 6 tingkat CEFR",
  "推荐学习起点：{code}（{name}）": "Mulai disarankan: {code} ({name})",
  起点: "Mulai",
  "设为我的起点等级 ({code})": "Atur sebagai tingkat awal ({code})",
  "正在生成...": "Membuat kartu...",
  生成定级分享卡: "Bagikan kartu hasil",
  再测一次: "Tes ulang",

  // Splash (Splash.tsx)
  "欢迎打开雅思大门，点击进入": "Word Atlas · Kosakata IELTS lewat gambar, ketuk untuk masuk",
  欢迎打开雅思大门: "Kosakata IELTS lewat gambar",
  "点击开启 · 按任意键": "Ketuk untuk mulai · Tekan tombol apa saja",
  跳过: "Lewati",

  // Galaxy (Galaxy.tsx)
  "词汇星图：{total} 颗星，已点亮 {lit} 颗。可拖动旋转、滚动缩放，点击星星打开词条。":
    "Peta bintang kosakata: {total} bintang, {lit} menyala. Geser untuk memutar, gulir untuk zoom, ketuk bintang untuk membuka entri kata.",
  "/ {total} 颗星已点亮": "/ {total} bintang menyala",
  未学: "Belum dipelajari",
  学习中: "Sedang dipelajari",
  已掌握: "Hafal mantap",
  放大: "Perbesar",
  缩小: "Perkecil",
  回到全景: "Kembali ke tampilan penuh",
  飞到一颗已点亮的星: "Terbang ke bintang yang menyala",
  分享我的星图: "Bagikan peta bintangku",
  "拖动旋转 · 滚动缩放 · 点击星星打开词条":
    "Geser untuk memutar · Gulir untuk zoom · Ketuk bintang untuk buka kata",

  // Share cards (galaxy/share.ts, share.ts, sharePlacement.ts, shareSession.ts)
  我的词汇星图: "Peta bintang kosakataku",
  "已点亮 {n} 颗星": "{n} bintang menyala",
  "共 {total} 个雅思词 · 每学会一个，就点亮一颗":
    "Total {total} kata IELTS · Tiap kata yang dipelajari menyalakan satu bintang",
  星图已保存: "Peta bintang tersimpan",
  星图生成失败: "Gagal membuat peta bintang",

  "英 {ipa}": "UK {ipa}",
  "美 {ipa}": "US {ipa}",
  分享卡片已保存: "Kartu kata tersimpan",
  "卡片生成失败，请稍后再试": "Gagal membuat kartu, coba lagi nanti",

  "Word Atlas · 2 分钟词汇定级报告": "Word Atlas · Laporan Penempatan 2 Menit",
  "推荐起点 {code} · 雅思参考 {band}": "Mulai {code} · IELTS {band}",
  "综合掌握 {pct}%": "Penguasaan total {pct}%",
  定级分享卡已保存: "Kartu hasil penempatan tersimpan",
  "Word Atlas 词汇定级 · {code} (~{vocab} 词)": "Penempatan Word Atlas · {code} (~{vocab} kata)",
  "定级分享卡生成失败，请稍后再试": "Gagal membuat kartu penempatan, coba lagi nanti",

  "{date} · 今天点亮了 {n} 颗星": "{date} · {n} bintang menyala hari ini",
  "学了 {n} 个词，首次正确 {pct}%": "Belajar {n} kata, akurasi pertama {pct}%",
  "新词 {n} · 复习 {r} · 需要再见面 {w}": "Kata baru {n} · Ulangan {r} · Perlu diulang lagi {w}",
  成绩卡已保存: "Kartu hasil tersimpan",
  成绩卡生成失败: "Gagal membuat kartu hasil",
};
