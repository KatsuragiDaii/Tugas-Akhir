import { Show } from "solid-js";
import { UseAuthCtx } from "~/context/auth.context";
import FormUser from "../user/form.user";

export default function ContentProfile() {
  const { auth } = UseAuthCtx();
  return <Show when={auth()?.token} fallback={<a class="sg-notice" href="/login">Masuk untuk melihat profil</a>}>
    <FormUser/>
  </Show>;
}
