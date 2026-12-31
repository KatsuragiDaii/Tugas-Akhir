import { Show } from "solid-js";
import ContentDashboard from "~/partials/dashboard";
import ContentLayout from "~/partials/layout/content.layout.jsx";
import Preload from "~/components/Preload";
import { UseAuthCtx } from "~/context/auth.context";

export default function Dashboard() {
  const { auth } = UseAuthCtx();
  return <ContentLayout bg="bg-sisgrid-bg">
    <Show when={auth()?.username} fallback={<Preload />}><ContentDashboard /></Show>
  </ContentLayout>;
}
