import { createSignal, Show } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import { roleLabel } from "./AccountPage";

const labels = {
  profile: "Edit profil", insert: "Tambah pengguna", edit: "Edit pengguna",
  password: "Ganti kata sandi", delete: "Hapus pengguna"
};

export default function AccountEditor(props) {
  const { auth, saveSession } = UseAuthCtx();
  const user = props.user;
  const mode = props.mode;
  const self = mode === "profile";
  const [busy,setBusy] = createSignal(false);
  const [error,setError] = createSignal("");
  const [change,setChange] = createSignal(mode === "insert" || mode === "password");
  let dialog;
  const close = () => { if (!busy()) dialog.close(); };
  async function submit(event) {
    event.preventDefault();
    if (busy()) return;
    setError("");
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (change() && fields.password !== fields.confirm) return setError("Konfirmasi kata sandi tidak sama.");
    delete fields.confirm;
    if (!self && mode !== "insert") fields.id = user.id;
    setBusy(true);
    try {
      const response = await fetch(import.meta.env.VITE_API_SERVER_HOST + "/user/" + mode, {
        method:"POST", headers:{ "Content-Type":"application/json", Authorization:auth().token },
        body:JSON.stringify(fields)
      });
      const result = await response.json();
      if (!response.ok || result.error) return setError(result.message || "Perubahan gagal disimpan.");
      if (self) saveSession(result.data);
      props.onSaved();
      dialog.close();
    } catch {
      setError("Belum ada konfirmasi dari server. Periksa koneksi dan muat ulang.");
    } finally { setBusy(false); }
  }
  return <dialog ref={el => { dialog=el; queueMicrotask(() => { if (el.isConnected) el.showModal(); }); }}
    class="account-dialog" aria-labelledby="account-editor-title" onClose={props.onDismiss}
    onCancel={e => { if (busy()) e.preventDefault(); }}>
    <form onSubmit={submit}>
      <span class="sg-eyebrow">AKUN SISGRID</span>
      <h2 id="account-editor-title">{labels[mode]}</h2>
      <Show when={mode==="delete"}>
        <p>Hapus akun <strong>{user?.name}</strong>? Pengguna akan kehilangan akses. Tindakan ini tidak bisa dibatalkan.</p>
      </Show>
      <Show when={mode==="password"}><p>Akun <strong>{user?.name}</strong> harus masuk kembali setelah kata sandi diganti.</p></Show>
      <fieldset disabled={busy()}>
        <Show when={self || mode==="edit" || mode==="insert"}>
          <label>Nama pengguna<input required name="name" autocomplete="off" maxlength="255" value={user?.name || ""}/></label>
          <Show when={!self}>
            <label>Peran<select name="role" required>
              {["praktikan","asisten","dosen","admin"].map(r =>
                <option value={r} selected={r===(user?.role || "praktikan")}>{roleLabel(r)}</option>)}
            </select></label>
          </Show>
        </Show>
        <Show when={self}>
          <label>Kata sandi saat ini<input required name="currentPassword" type="password" autocomplete="current-password"/></label>
          <label class="account-check"><input type="checkbox" checked={change()} onChange={e=>setChange(e.currentTarget.checked)}/>Ganti kata sandi</label>
        </Show>
        <Show when={change()}>
          <label>Kata sandi baru<input type="password" required minlength="10" name="password" autocomplete="new-password" aria-describedby="account-hint"/></label>
          <small id="account-hint">Minimal 10 karakter, maksimal 72 byte.</small>
          <label>Konfirmasi kata sandi<input type="password" required minlength="10" name="confirm" autocomplete="new-password"/></label>
        </Show>
      </fieldset>
      <Show when={error()}><p class="sg-notice sg-error" role="alert">{error()}</p></Show>
      <div class="account-actions">
        <button type="button" disabled={busy()} class="sg-secondary" onClick={close}>Batal</button>
        <button type="submit" disabled={busy()} class="sg-primary" classList={{"account-danger": mode==="delete"}}>
          {busy() ? "Memproses…" : mode==="delete" ? "Ya, hapus" : "Simpan"}
        </button>
      </div>
    </form>
  </dialog>;
}
