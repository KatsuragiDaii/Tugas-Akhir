export default function PlantConnection({live}) {
  return <div class="rounded-lg bg-sisgrid-bg px-3 py-2 text-sm leading-snug text-gray-700"
    data-testid="mode-note" data-mode={live.hasData()?"alat":"simulasi"}>
    <p role="status" class="flex items-center gap-2 font-semibold">
      <span class={"h-2.5 w-2.5 shrink-0 rounded-full "+(live.connected()?"bg-emerald-500":"bg-gray-400")} aria-hidden="true"/>
      {live.connected()?"Broker online":"Broker belum tersambung"} · {live.hasData()?"Mode alat":"Mode simulasi"}
    </p>
    <p class="mt-1">{!live.hasData()?"Menunggu data pertama. Kontrol hanya mengubah simulasi.":
      live.online()?"Data aktif. Kontrol mengirim perintah ke alat.":
      (live.connected()?"Data tertunda. ":"Koneksi terputus. ")+"Posisi terakhir dipertahankan. Perintah fisik menunggu data baru."}</p>
    {live.hasData() && <small>Data terakhir diterima {Math.floor(live.ageMs()/1000)} detik lalu.</small>}
  </div>;
}
