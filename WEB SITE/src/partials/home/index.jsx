import { Campus, EnterLink } from "~/components/PublicPage";
import { SunIcon, WindIcon, DropIcon, GridIcon, AnalyticsIcon } from "~/components/icons";

export default function HomeContent() {
  const modules = [
    [SunIcon,"PLTS","Iradiasi dan daya panel surya"],
    [WindIcon,"PLTB","Kecepatan angin dan putaran turbin"],
    [DropIcon,"PLTMH","Debit air dan kinerja turbin"],
    [GridIcon,"Smart Grid","Distribusi daya antarklaster"],
    [AnalyticsIcon,"AI Analitik","Data pengukuran dan simulasi"]
  ];
  return <>
    <section class="lab-split">
      <div class="lab-copy">
        <span class="lab-kicker">SISGRID Laboratory</span>
        <h1>Praktikum Energi Baru Terbarukan</h1>
        <p>Amati pembangkitan listrik dari matahari, angin, dan air. Bandingkan hasil pengukuran dan telusuri distribusi daya melalui Smart Grid.</p>
        <div class="lab-actions"><EnterLink/><a class="lab-more" href="/about">Tentang praktikum</a></div>
      </div>
      <Campus/>
    </section>
    <section aria-labelledby="modules">
      <h2 id="modules">Modul praktikum</h2>
      <div class="lab-modules">{modules.map(([Icon,title,text]) =>
        <article class="lab-card"><Icon class="lab-symbol"/><h3>{title}</h3><p>{text}</p></article>
      )}</div>
    </section>
  </>;
}
