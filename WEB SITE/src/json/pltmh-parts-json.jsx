// Names match hydro-model.js; control keys and IDs retain the existing device mapping.
export const CONTROL_IDS = {
  pump: "ctl-pump",
  pelton: "ctl-pelton",
  crossFlow: "ctl-crossflow",
  kaplan: "ctl-kaplan",
  francis: "ctl-francis",
};

export const PLTMH_PARTS = [
  { name: "Cross Flow", chip: true, control: "crossFlow", description: "Rumah kotak paling kiri: runner berbentuk drum dengan sudu melengkung, poros mendatar, bantalan, dan saluran balik. Berputar ketika pompa dan katup Cross Flow aktif." },
  { name: "Pelton", chip: true, control: "pelton", description: "Rumah kotak kedua: roda dengan pasangan mangkuk, pembelah di tengah, dan nosel. Berputar ketika pompa dan katup Pelton aktif." },
  { name: "Francis", chip: true, control: "francis", description: "Rumah kotak ketiga: runner bersudu melengkung pada poros vertikal, dengan dudukan dan transmisi di bagian atas. Berputar ketika pompa dan katup Francis aktif." },
  { name: "Kaplan", chip: true, control: "kaplan", description: "Tabung transparan paling kanan: propeler pada poros vertikal, flensa baut, reducer atas–bawah, dan pipa suplai belakang yang lebih besar. Berputar ketika pompa dan katup Kaplan aktif." },
  { name: "Pompa", chip: true, control: "pump", description: "Pompa di dalam bak belakang, lengkap dengan rumah motor, saringan dasar, pegangan, outlet, dan kabel pelampung. Tampilan belakang memperlihatkan posisinya." },
  { name: "Reservoir", chip: true, control: null, description: "Bak terbuka di belakang rangka. Empat saluran balik berakhir di dalam bak; pompa mengembalikan air ke jalur suplai. Ketinggian air pada model bersifat ilustratif." },
  { name: "Pipa utama", chip: true, control: null, description: "Riser dan manifold di belakang panel, dengan sambungan union serta jalur besar menuju tabung kanan. Jejak aliran muncul hanya pada jalur menuju turbin aktif ketika pompa berjalan." },
  { name: "Kabinet kontrol", chip: true, control: null, description: "Kabinet di sisi kiri dengan daun pintu, engsel, kunci, kisi, dan panel HMI yang menghadap ke samping." },
  { name: "HMI", control: null, description: "Panel kontrol di sisi luar kabinet. Layar berisi skema ilustratif; lampu hijau menunjukkan pompa aktif. Nilai sensor ditampilkan pada monitoring website." },
  { name: "Rumah turbin", control: null, description: "Tiga rumah kotak dan satu tabung transparan. Seluruh rumah tetap terpasang saat rotor dan jalur air diperiksa." },
  { name: "Instrumentasi", control: null, description: "Strip konektor, kotak instrumen, sambungan poros, dan jalur kabel mengikuti bentuk yang tampak dalam PDF. Jenis sensor tidak ditetapkan oleh gambar referensi." },
  { name: "Permukaan air", control: null, description: "Permukaan air ilustratif di dalam reservoir; bukan pembacaan sensor ketinggian." },
  ...[
    ["Cross Flow", "crossFlow"], ["Pelton", "pelton"], ["Francis", "francis"], ["Kaplan", "kaplan"],
  ].map(([name, control]) => ({ name: `Katup ${name}`, control, description: `Katup pada jalur ${name}. Indikator hijau berarti katup aktif; air baru divisualisasikan mengalir ketika pompa juga berjalan.` })),
  { name: "Pipa turbin", control: null, description: "Pipa masuk dan saluran balik tiap rumah, dengan elbow, union, serta lubang tembus panel menuju bak belakang." },
  { name: "Rak tengah", control: null, description: "Rel dan penyangga terbuka di bawah keempat rumah turbin, memberi ruang bagi pipa keluaran." },
  { name: "Dinding belakang", control: null, description: "Panel kuning dengan lubang masuk dan balik pipa. Dapat dibuat transparan untuk memeriksa komponen di kedua sisi tanpa melepasnya." },
  { name: "Rangka", control: null, description: "Rangka logam dengan kaki miring pada sisi, tiang tengah, dan pengikat melintang." },
  { name: "Rangka bawah", control: null, description: "Bingkai dasar dengan pelat biru yang menopang rangka, reservoir, dan keseluruhan alat." },
  { name: "Roda", control: null, description: "Empat caster dengan ban, hub, garpu, dudukan putar, dan pedal rem." },
];
