import AccountEditor from "~/components/AccountEditor";
import { createSignal, Show } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import { roleLabel } from "~/components/AccountPage";

export default function FormUser() {
  const { auth, logout } = UseAuthCtx();
  const [editing,setEditing] = createSignal(false);
  const [saved,setSaved] = createSignal(false);
  return <>
    <section class="sg-regulation">
      <div class="sg-control">
        <span class="sg-eyebrow">AKUN SISGRID</span>
        <div class="account-identity">
          <span class="account-avatar" aria-hidden="true">{auth()?.username?.slice(0,2).toUpperCase()}</span>
          <div><h2>{auth()?.username}</h2><span class="sg-pill sg-online"><i/>Sedang masuk</span></div>
        </div>
        <div class="sg-action-row"><button class="sg-primary" onClick={()=>{setSaved(false);setEditing(true)}}>Edit profil</button></div>
      </div>
      <div class="sg-confirmed">
        <span class="sg-eyebrow">PERAN AKUN</span>
        <strong class="account-role">{roleLabel(auth()?.role)}</strong>
        <Show when={["root","admin","dosen","asisten"].includes(auth()?.role)}>
          <a class="account-link" href="/users">Pengaturan User →</a>
        </Show>
      </div>
    </section>
    <Show when={saved()}><p role="status" class="sg-notice">Profil berhasil disimpan.</p></Show>
    <Show when={editing()}>
      <AccountEditor mode="profile" user={{name:auth()?.username}} onDismiss={()=>setEditing(false)} onSaved={()=>setSaved(true)}/>
    </Show>
    <section class="sg-card sg-intro">
      <div><h2>Sesi perangkat</h2><p>Keluar dari dashboard di browser ini.</p></div>
      <button type="button" class="sg-secondary" onClick={logout}>Keluar</button>
    </section>
  </>;
}
