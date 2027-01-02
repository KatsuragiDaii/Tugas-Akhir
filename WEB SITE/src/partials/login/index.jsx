import { createSignal, Show, onMount } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import { UseMsgCtx } from "~/context/msg.context";

export default function FormLogin() {
  const { login } = UseAuthCtx();
  const { msg, setMsg } = UseMsgCtx();
  const [visible, setVisible] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  onMount(() => setMsg(""));
  async function submit(event) {
    event.preventDefault();
    if (busy()) return;
    const data = new FormData(event.currentTarget);
    setMsg("");
    setBusy(true);
    try { await login({username:data.get("username").trim(),password:data.get("password")}); }
    finally { setBusy(false); }
  }
  return <form class="lab-form" onSubmit={submit}>
    <span class="lab-kicker">SISGRID Laboratory</span>
    <h1>Masuk</h1>
    <p>Gunakan akun praktikum Anda untuk membuka dashboard.</p>
    <label for="lab-user">Nama pengguna</label>
    <input id="lab-user" name="username" type="text" required autocomplete="username" placeholder="Nama pengguna Anda" autocapitalize="none"/>
    <label for="lab-pass">Kata sandi</label>
    <div class="lab-pass">
      <input id="lab-pass" name="password" type={visible()?"text":"password"} required autocomplete="current-password" placeholder="Kata sandi Anda"/>
      <button type="button" aria-label={visible()?"Sembunyikan kata sandi":"Tampilkan kata sandi"} onClick={()=>setVisible(!visible())}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3"/>
          <Show when={visible()}><path d="M3 3 21 21"/></Show>
        </svg>
      </button>
    </div>
    <Show when={typeof msg()==="string" && msg()}><p class="lab-error" role="alert">{msg()}</p></Show>
    <button type="submit" class="lab-enter" disabled={busy()}>{busy()?"Memeriksa akun…":"Masuk"}</button>
  </form>;
}
