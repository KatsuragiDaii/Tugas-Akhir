import Actual from '~/components/analytics/Actual';
import { createSignal, Show } from 'solid-js';
import ContentLayout from '~/partials/layout/content.layout';
import PageHeader from '~/components/PageHeader';
import { AnalyticsIcon } from '~/components/icons';
import { UseAuthCtx } from '~/context/auth.context';
import { canReadGrid } from '~/lib/smartgrid';
import CurveLab from '~/components/analytics/CurveLab';
import ScenarioLab from '~/components/analytics/ScenarioLab';
import PreviewCurveLab from '~/components/analytics/PreviewCurveLab';
import PreviewOptimization from '~/components/analytics/PreviewOptimization';
import '~/components/smartgrid/smartgrid.css';
import '~/components/analytics/analytics.css';
import '~/components/analytics/grid-layout.css';
import '~/components/analytics/preview-analytics.css';

function AnalyticsBody() {
  const [tab, setTab] = createSignal('actual');
  const selectByKey = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs=['actual','curves','scenario'];
    let next=tabs[(tabs.indexOf(tab())+(event.key==='ArrowRight'?1:2))%3];
    if(event.key==='Home') next='actual';
    if (event.key === 'End') next = 'scenario';
    setTab(next);
    document.getElementById(`ea-${next}-tab`)?.focus();
  };

  return <>
    <section class="sg-regulation">
      <div class="sg-control">
        <span class="sg-eyebrow">ANALITIK ENERGI</span>
        <h2>{tab()==="actual" ? "Pemantauan pembangkit" : tab()==="curves" ? "Kurva arus dan tegangan" : "Distribusi daya Smart Grid"}</h2>
        <p>{tab()==="actual" ? "Pantau daya PLTS, PLTB, PLTMH dan keluaran HMI Smart Grid." : tab()==="curves" ? "Bandingkan hasil pengukuran dengan kurva simulasi." : "Bandingkan rencana distribusi daya untuk cluster A, B dan C."}</p>
      </div>
      <div class="sg-confirmed">
        <span class="sg-eyebrow">RINGKASAN</span>
        <p>{tab()==="actual" ? "Data aktual · Waktu WIB" : "Pratinjau simulasi"}</p>
        <button type="button" class="sg-secondary ea-no-print" onClick={() => window.print()}>Cetak ringkasan</button>
      </div>
    </section>
    <div class="ea-preview-disclosure" hidden={tab()==="actual"}>
      <strong>PRATINJAU FITUR</strong>
      <span>Panel simulasi di bawah menggunakan data sintetis. Model AI belum dilatih. Rekomendasi dihitung di browser dan tidak dikirim ke alat.</span>
    </div>
    <div class="ea-main-tabs" role="tablist" aria-label="Bagian AI Analitik" onKeyDown={selectByKey}>
      <button type="button" role="tab" id="ea-actual-tab" aria-controls="ea-actual-panel" aria-selected={tab()==='actual'} tabindex={tab()==='actual'?0:-1} onClick={()=>setTab('actual')}>Data aktual</button>
      <button type="button" role="tab" id="ea-curves-tab" aria-controls="ea-curves-panel"
        aria-selected={tab() === 'curves'} tabindex={tab() === 'curves' ? 0 : -1}
        onClick={() => setTab('curves')}>Analitik kurva I–V</button>
      <button type="button" role="tab" id="ea-scenario-tab" aria-controls="ea-scenario-panel"
        aria-selected={tab() === 'scenario'} tabindex={tab() === 'scenario' ? 0 : -1}
        onClick={() => setTab('scenario')}>Optimasi SmartGrid</button>
    </div>
    <div class="ea-page">
    <div id="ea-actual-panel" role="tabpanel" aria-labelledby="ea-actual-tab" hidden={tab()!=='actual'}>
      <Actual/>
    </div>
    <div id="ea-curves-panel" role="tabpanel" aria-labelledby="ea-curves-tab" hidden={tab() !== 'curves'}>
      <details open class="ea-card ea-additional ea-no-print">
        <summary>Analisis log alat &amp; CSV</summary>
        <p class="ea-help">Muat data PLTS, PLTMH, atau PLTB untuk memeriksa hasil praktikum. Data pengukuran dianalisis terpisah dari kurva sintetis di bawah.</p>
        <CurveLab/>
      </details>
      <PreviewCurveLab/>
    </div>
    <div id="ea-scenario-panel" role="tabpanel" aria-labelledby="ea-scenario-tab" hidden={tab() !== 'scenario'}>
      <details open class="ea-card ea-additional ea-no-print">
        <summary>Perencanaan cluster lanjutan</summary>
        <p class="ea-help">Atur distribusi ke Cluster A–C menggunakan asumsi manual atau pembacaan Smart Grid. Rencana ini terpisah dari skenario sintetis di bawah.</p>
        <ScenarioLab/>
      </details>
      <PreviewOptimization/>
    </div>
    <p class="ea-footnote" hidden={tab()==="actual"}>Cetak ringkasan memuat pratinjau pada tab aktif. Gunakan tombol unduh di bagian lanjutan untuk menyimpan hasil pengukuran dan rencana cluster.</p>
    </div>
  </>;
}

export default function EnergyAnalytics() {
  const {auth} = UseAuthCtx();
  return <ContentLayout bg="bg-sisgrid-bg">
    <div class="sg-page analytics-shell font-poppins">
      <PageHeader title="AI Analitik & Optimasi" icon={<AnalyticsIcon class="w-12 h-12"/>}/>
      <Show when={canReadGrid(auth()?.role) && auth()?.token} keyed
        fallback={<p class="sg-notice sg-error" role="alert">Masuk dengan akun praktikum untuk membuka analisis data.</p>}>
        {() => <AnalyticsBody/>}
      </Show>
    </div>
  </ContentLayout>;
}
