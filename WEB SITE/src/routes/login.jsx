import { onMount } from "solid-js";
import { useNavigate, useLocation } from "@solidjs/router";
import { UseAuthCtx } from "~/context/auth.context";
import PublicPage, { Campus } from "~/components/PublicPage";
import FormLogin from "~/partials/login";

export default function Login() {
  const { isLogin } = UseAuthCtx();
  const navigate = useNavigate();
  const route = useLocation();
  onMount(() => {
    if (new URLSearchParams(route.search).get("reauth") !== "1" && isLogin()) navigate("/dashboard");
  });
  return <PublicPage>
    <section class="lab-split lab-login">
      <Campus>
        <div><span class="lab-kicker">Telkom University</span>
          <h2>Praktikum Penerapan Sistem Cerdas Energi Baru Terbarukan</h2>
        </div>
      </Campus>
      <FormLogin/>
    </section>
  </PublicPage>;
}
