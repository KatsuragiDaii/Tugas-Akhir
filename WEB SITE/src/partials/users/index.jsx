import AccountEditor from "~/components/AccountEditor";
import { createMemo, createResource, createSignal, For, Show } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import { roleLabel } from "~/components/AccountPage";
import { db } from "~/lib/db";

export default function ContentUsers() {
  const { auth } = UseAuthCtx();
  const token = () => ["admin","dosen","asisten","root"].includes(auth()?.role) && auth()?.token;
  const manage = () => ["admin","root"].includes(auth()?.role);
  const [editor,setEditor] = createSignal(null);
  const [notice,setNotice] = createSignal("");
  const open = (mode,user) => { setNotice("");setEditor({mode,user}); };
  const saved = () => {
    setNotice({insert:"Pengguna ditambahkan.",edit:"Perubahan disimpan.",delete:"Pengguna dihapus.",password:"Kata sandi diganti."}[editor().mode]);
    setQuery(""); setRole(""); refetch();
  };
  const [query, setQuery] = createSignal("");
  const [role, setRole] = createSignal("");
  const [users, { refetch }] = createResource(token, async key => {
    const response = await db.user.findAll(key);
    if (!Array.isArray(response?.data)) throw Error("Daftar pengguna tidak tersedia.");
    return response.data;
  });
  const rows = () => users.error ? [] : users() || [];
  const roles = createMemo(() => [...new Set(rows().map(u => u.role).filter(Boolean))].sort());
  const filtered = createMemo(() => rows().filter(u =>
    (!role() || role() === u.role) && (u.name || "").toLowerCase().includes(query().trim().toLowerCase())
  ));

  return <Show when={token()} fallback={<p class="sg-notice sg-error">Akun ini tidak memiliki akses ke daftar pengguna.</p>}>
    <section class="sg-regulation">
      <div class="sg-control">
        <span class="sg-eyebrow">PENGGUNA SISGRID</span>
        <h2>Cari pengguna</h2>
        <div class="account-filters">
          <label>Nama pengguna<input type="search" placeholder="Cari nama…" value={query()} onInput={e => setQuery(e.currentTarget.value)}/></label>
          <label>Peran<select value={role()} onChange={e => setRole(e.currentTarget.value)}>
            <option value="">Semua peran</option>
            <For each={roles()}>{r => <option value={r}>{roleLabel(r)}</option>}</For>
          </select></label>
        </div>
      </div>
      <div class="sg-confirmed" aria-live="polite">
        <span class="sg-eyebrow">HASIL PENCARIAN</span>
        <div class="sg-target-number">{users.loading || users.error ? "—" : filtered().length} <span>akun</span></div>
        <p>{users.loading ? "Memuat daftar…" : users.error ? "Data belum tersedia" : "Dari " + rows().length + " akun terdaftar"}</p>
      </div>
    </section>
    <Show when={editor()} keyed>{item =>
      <AccountEditor mode={item.mode} user={item.user} onDismiss={()=>setEditor(null)} onSaved={saved}/>
    }</Show>
    <Show when={notice()}><p role="status" class="sg-notice">{notice()}</p></Show>
    <section class="sg-card">
      <div class="sg-intro"><h2>Daftar pengguna</h2>
        <div class="account-actions">
          <Show when={manage()}><button class="sg-primary" onClick={()=>open("insert")}>Tambah pengguna</button></Show>
          <button class="sg-secondary" disabled={users.loading} onClick={() => refetch()}>Muat ulang</button></div>
      </div>
      <Show when={users.error}><p role="alert" class="sg-notice sg-error">Gagal memuat pengguna. Coba muat ulang.</p></Show>
      <Show when={!users.loading && !users.error}>
        <Show when={filtered().length} fallback={<p class="sg-notice">Tidak ada pengguna yang cocok.</p>}>
          <div class="account-list">
            <For each={filtered()}>{user => {
              const own = () => user.id === auth()?.id;
              return <div class="account-row">
                <div><strong>{user.name}</strong> {own() && <span class="sg-pill sg-online">Anda</span>}</div>
                <span class="sg-pill sg-neutral">{roleLabel(user.role)}</span>
                  <Show when={manage()}>
                    <div class="account-actions">
                      <Show when={own()}><a class="account-link" href="/profile">Edit profil</a></Show>
                      <Show when={!own() && user.role!=="root"}>
                        <button class="sg-secondary" onClick={()=>open("edit",user)}>Edit</button>
                        <button class="sg-secondary" onClick={()=>open("password",user)}>Ganti kata sandi</button>
                        <button class="sg-secondary account-delete" onClick={()=>open("delete",user)}>Hapus</button>
                      </Show>
                    </div>
                  </Show>
              </div>;
            }}</For>
          </div>
        </Show>
      </Show>
    </section>
  </Show>;
}
