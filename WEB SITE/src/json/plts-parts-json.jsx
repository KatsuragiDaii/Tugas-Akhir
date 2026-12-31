// Bagian-bagian simulator PLTS yang bisa diklik di model 3D (components/simulator/pv-model.js).
//  - name        : nama yang ditampilkan; harus sama dengan nama yang dipakai di pv-model.js
//  - description : penjelasan singkat yang muncul di bawah model saat bagian dipilih
//  - control     : kontrol yang ikut difokuskan saat bagian diklik (kunci di CONTROL_IDS),
//                  atau null bila bagian itu tidak punya kontrol
//  - chip        : true bila bagian ditampilkan sebagai tombol pilih (akses keyboard / layar sentuh)
// Bagian yang tidak tercantum di sini tetap bisa diklik; yang tampil hanya namanya.

// id elemen kontrol di halaman /plts (partials/plts/index.jsx). Kemiringan berupa slider saat simulasi
// dan tombol naik/turun saat alat online; id yang sama dipakai keduanya (hanya satu yang ada di halaman).
export const CONTROL_IDS = {
    tilt: "ctl-tilt",
    light: "ctl-light",
    fan: "ctl-fan",
    heater: "ctl-heater",
};

// Seluruh bagian berada pada model alat yang sama.
export const PLTS_PARTS = [
    { name: "Panel surya", chip: true, control: "tilt",
      description: "Modul PV dengan sel, busbar, kaca, dan backsheet. Sudut mengikuti kontrol kemiringan: 0° mendatar, 90° tegak." },
    { name: "Bingkai panel", control: "tilt",
      description: "Bingkai aluminium dan baut pengikat di tepi modul PV." },
    { name: "Dudukan panel",
      description: "Dua penyangga putih dengan kaki dan pengaku untuk menopang poros panel." },
    { name: "Poros panel", control: "tilt",
      description: "Poros dan bearing tempat panel berputar saat sudutnya diubah." },
    { name: "Aktuator kemiringan", chip: true, control: "tilt",
      description: "Batang pengatur sudut terhubung ke sisi belakang panel dan ikut bergerak saat kemiringan berubah." },
    { name: "Motor penggerak", control: "tilt",
      description: "Representasi motor dan gearbox pada rak bawah sesuai tampilan potongan PDF." },
    { name: "Lampu simulator", chip: true, control: "light",
      description: "Lima lampu reflektor pada rak tegak, tersusun 2–1–2. Pijar lampu mengikuti intensitas cahaya." },
    { name: "Rak lampu",
      description: "Bidang dan bingkai penyangga lima lampu yang berhadapan dengan panel PV." },
    { name: "Dudukan lampu", description: "Bracket pemasangan rumah lampu pada rak." },
    { name: "Status kipas", control: "fan",
      description: "Indikator hijau HMI mewakili status kipas. PDF tidak menetapkan lokasi fisik kipas." },
    { name: "Status pemanas", control: "heater",
      description: "Indikator merah HMI mewakili status pemanas. PDF tidak menetapkan lokasi fisik pemanas." },
    { name: "Status lampu", control: "light",
      description: "Indikator kuning HMI mengikuti pengaturan intensitas cahaya simulator." },
    { name: "Kontrol PV", chip: true,
      description: "Kotak kontrol putih pada muka biru: HMI, indikator, engsel, kunci, dan gland kabel." },
    { name: "Layar HMI", description: "Representasi layar HMI. Pengukuran alat tetap dibaca pada panel monitoring website." },
    { name: "Kabinet PV", description: "Penutup biru pada muka kabinet praktikum." },
    { name: "Pintu samping", chip: true,
      description: "Pintu kuning berpasangan dengan engsel, pegangan, dan kunci. Gunakan Buka pintu samping untuk melihat ruang dalam." },
    { name: "Atap kabinet",
      description: "Penutup biru dengan bidang tepi miring, tetap terpasang pada rakitan. Aktifkan Kabinet transparan untuk melihat melalui atap." },
    { name: "Engsel pintu", description: "Engsel di tepi depan dan belakang pintu samping." },
    { name: "Pegangan pintu", description: "Pegangan untuk membuka penutup kabinet." },
    { name: "Kunci pintu", description: "Kunci pada daun pintu kuning." },
    { name: "Kunci kotak kontrol", description: "Dua kunci pada kotak HMI." },
    { name: "Engsel kotak kontrol", description: "Engsel pada sisi kotak HMI." },
    { name: "Gland kabel", description: "Jalur masuk kabel di bawah kotak kontrol." },
    { name: "Junction box", description: "Kotak sambungan listrik pada belakang panel PV." },
    { name: "Kabel panel", description: "Representasi kabel dari junction box di belakang panel." },
    { name: "Rangka panel", description: "Penguat pada sisi belakang modul PV." },
    { name: "Dinding belakang", description: "Penutup biru pada sisi belakang kabinet." },
    { name: "Rak dasar", description: "Rak dasar yang menopang motor dan dudukan panel." },
    { name: "Rangka bawah", description: "Rangka dasar penghubung ke roda." },
    { name: "Rangka", description: "Tiang dan pengikat kabinet." },
    { name: "Roda", chip: true,
      description: "Empat caster dengan bracket, ban, poros, dan tuas rem untuk memindahkan alat." },
];

export const partInfo = (name) => PLTS_PARTS.find((part) => part.name === name);
