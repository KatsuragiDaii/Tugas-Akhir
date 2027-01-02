import PublicPage, { EnterLink } from "~/components/PublicPage";
import { SunIcon, WindIcon, DropIcon } from "~/components/icons";

export default function About() {
  const plants = [
    [SunIcon,"PLTS","Tenaga Surya","/plts.jpg","Pelajari cara sel fotovoltaik mengubah cahaya menjadi listrik. Bandingkan sistem yang terhubung ke jaringan dengan sistem mandiri yang memakai baterai."],
    [WindIcon,"PLTB","Tenaga Bayu","/pltb.jpg","Ubah kecepatan angin dan amati putaran turbin. Bandingkan perubahan tegangan, arus, dan daya keluaran generator."],
    [DropIcon,"PLTMH","Tenaga Mikrohidro","/pltmh.jpg","Pelajari hubungan antara debit air, tekanan, dan putaran turbin. Bandingkan kinerja turbin Pelton, Cross Flow, Kaplan, dan Francis."]
  ];
  return <PublicPage>
    <section class="lab-about">
      <div class="lab-copy">
        <span class="lab-kicker">SISGRID Laboratory</span>
        <h1>Tentang praktikum</h1>
        <p>Di Laboratorium SISGRID Telkom University, mahasiswa mempelajari cara merancang, mengoperasikan, dan mengevaluasi tiga jenis pembangkit energi terbarukan.</p>
      </div>
      <div class="lab-goal">
        <h2>Tujuan pembelajaran</h2>
        <p>Gunakan hasil pengukuran untuk menilai efisiensi pembangkit, mengenali kendala operasi, dan merencanakan pembagian daya.</p>
      </div>
    </section>
    <section aria-labelledby="plants">
      <h2 id="plants">Sistem pembangkit</h2>
      <div class="lab-plants">{plants.map(([Icon,code,title,image,description]) =>
        <article class="lab-card">
          <img src={image} alt={title}/>
          <div><h3><Icon class="lab-symbol"/>{code} · {title}</h3><p>{description}</p></div>
        </article>
      )}</div>
    </section>
    <section class="lab-card lab-summary">
      <div><h2>Smart Grid dan AI Analitik</h2>
      <p>Pantau distribusi daya antarklaster di Smart Grid. Di AI Analitik, tinjau log harian, analisis kurva arus dan tegangan, atau bandingkan skenario simulasi.</p></div>
      <EnterLink/>
    </section>
  </PublicPage>;
}
