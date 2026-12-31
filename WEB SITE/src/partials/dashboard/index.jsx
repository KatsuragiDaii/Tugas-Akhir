import { For, Show } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import PageHeader from "~/components/PageHeader";
import { GridIcon, NavIcon } from "~/components/icons";
import { InformationNav } from "~/components/responsive/sidebar.responsive";
import { canReadGrid } from "~/lib/smartgrid";
import "./dashboard.css";

const items = [
  {
    title: "PLTS",
    role: "plts",
    icon: "sun", category: "Tenaga surya",
    description: "Pelajari panel surya, konversi energi, dan kinerja sistem fotovoltaik.",
    extraInfo: `Praktikum Pembangkit Listrik Tenaga Surya (PLTS) ini dirancang untuk memberikan pemahaman mendalam mengenai teknologi energi terbarukan, khususnya tenaga surya.
Dalam praktikum ini, mahasiswa akan mempelajari:
1. Komponen utama PLTS seperti panel surya, inverter, baterai, dan pengontrol daya.
2. Prinsip kerja PLTS, mulai dari konversi energi matahari menjadi listrik hingga distribusi ke beban.
3. Perancangan sistem PLTS, perhitungan kebutuhan energi, efisiensi sistem, dan konfigurasi panel.
4. Simulasi dan implementasi sistem PLTS skala kecil.
Dengan memahami teknologi ini, mahasiswa diharapkan dapat mendukung transisi energi bersih di masa depan.`,
    url: "/plts",
    imageUrl: "/plts.jpg",
  },
  {
    title: "PLTB",
    role: "pltb",
    icon: "wind", category: "Tenaga bayu",
    description: "Amati pengaruh aliran angin terhadap putaran turbin dan daya listrik.",
    extraInfo: `Praktikum PLTB (Pembangkit Listrik Tenaga Bayu) adalah kegiatan pembelajaran praktis untuk memahami prinsip kerja, komponen, dan teknologi yang digunakan dalam pembangkit listrik berbasis energi angin.
Mahasiswa akan mempelajari:
1. Konsep konversi energi angin menjadi energi listrik.
2. Pengoperasian berbagai jenis turbin angin dan sistem PLTB skala kecil.
3. Pengukuran kecepatan angin, daya listrik yang dihasilkan, dan analisis kinerja sistem.
4. Penerapan energi terbarukan dan dampaknya terhadap keberlanjutan lingkungan.
Melalui praktikum ini, mahasiswa tidak hanya belajar teori tetapi juga mendapat pengalaman langsung yang dapat diaplikasikan di dunia nyata.`,
    url: "/pltb",
    imageUrl: "/pltb.jpg",
  },
  {
    title: "PLTMH",
    role: "pltmh",
    icon: "drop", category: "Tenaga mikrohidro",
    description: "Eksplorasi turbin Pelton, Crossflow, Kaplan, dan Francis dalam satu alat.",
    extraInfo: `Praktikum Pembangkit Listrik Tenaga Mikro Hidro (PLTMH) berfokus pada prinsip kerja, perancangan, instalasi, dan pengoperasian sistem PLTMH.
Dalam praktikum ini, mahasiswa akan mempelajari:
1. Observasi dan analisis lokasi untuk pembangkit mikro hidro.
2. Perancangan sistem PLTMH, termasuk perhitungan daya dan pemilihan turbin.
3. Simulasi atau instalasi sistem PLTMH skala kecil.
4. Evaluasi efisiensi dan kinerja sistem, serta solusi untuk permasalahan teknis.
Melalui praktikum ini, mahasiswa akan mendapatkan wawasan akademik dan keterampilan teknis dalam energi terbarukan.`,
    url: "/pltmh",
    imageUrl: "/pltmh.jpg",
  },
];

function PracticumCard(props) {
  const item = props.item;
  return <article class={`dash-card dash-card-${item.role}`}>
    <div class="dash-card-image">
      <img src={item.imageUrl} alt={`Ilustrasi pembangkit ${item.title}`} width="640" height="360" loading="lazy" />
      <span class="dash-category"><NavIcon name={item.icon} class="w-4 h-4" />{item.category}</span>
    </div>
    <div class="dash-card-body">
      <div class="dash-card-heading"><h3>{item.title}</h3><span class="dash-card-icon"><NavIcon name={item.icon} class="w-6 h-6" /></span></div>
      <p>{item.description}</p>
      <div class="dash-card-tags"><span>Model 3D</span><span>Monitoring & kontrol</span></div>
      <a class="dash-open" href={item.url}>Buka {item.title}</a>
      <details class="dash-info"><summary>Pelajari praktikum</summary><div>{item.extraInfo}</div></details>
    </div>
  </article>;
}

export default function ContentDashboard() {
  const { auth } = UseAuthCtx();
  const visibleItems = () => items.filter(item => ["root", "admin", "dosen", "asisten"].includes(auth()?.role) || item.role === auth()?.role);
  return <div class="dash-page font-poppins">
    <div class="dash-mobile-brand"><a href="/dashboard" aria-label="Dashboard SISGRID"><img src="/sisgrid-logo.svg" alt="Logo SISGRID" width="150" height="48" /></a><InformationNav compact /></div>
    <PageHeader title="Dashboard" icon={<GridIcon class="w-10 h-10 sm:w-12 sm:h-12" />} />
    <section class="dash-welcome" aria-labelledby="dash-welcome-title">
      <div><span class="dash-eyebrow">LABORATORIUM ENERGI TERBARUKAN</span><h2 id="dash-welcome-title">Mulai praktikum Anda.</h2>
        <p>Jelajahi model 3D, pantau pengukuran, dan kendalikan pembangkit dari satu tempat.</p></div>
      <div class="dash-welcome-note"><strong>Belajar dari alat nyata</strong><p>Periksa koneksi dan kondisi alat pada halaman praktikum sebelum memulai pengujian.</p></div>
    </section>
    <Show when={visibleItems().length}>
      <section aria-labelledby="dash-plants-title">
        <div class="dash-section-heading"><div><h2 id="dash-plants-title">Pilih pembangkit</h2><p>Akses praktikum sesuai penugasan akun Anda.</p></div><span>Model 3D · Data log 5 detik</span></div>
        <div class="dash-grid"><For each={visibleItems()}>{item => <PracticumCard item={item} />}</For></div>
      </section>
    </Show>
    <Show when={canReadGrid(auth()?.role)}>
      <section class="dash-smartgrid" aria-labelledby="dash-grid-title">
        <div class="dash-smartgrid-icon"><GridIcon class="w-9 h-9" /></div>
        <div class="dash-smartgrid-copy"><span class="dash-eyebrow">PRAKTIKUM TERHUBUNG</span><h2 id="dash-grid-title">Smart Grid</h2>
          <p>Pantau PLTS, PLTMH, dan PLTB, lalu susun kombinasi sumber untuk Cluster A, B, dan C.</p>
          <span class="dash-grid-note">Pengukuran sumber dari alat nyata; penyaluran cluster direncanakan dalam praktikum.</span></div>
        <a href="/smartgrid" class="dash-open">Buka Smart Grid</a>
      </section>
    </Show>
    <Show when={!visibleItems().length && !canReadGrid(auth()?.role)}><div class="dash-empty">Belum ada praktikum untuk akun ini. Hubungi pengelola untuk penugasan akses.</div></Show>
  </div>;
}
