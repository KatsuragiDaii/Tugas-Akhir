import { createEffect, onMount, Show } from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";
import { UseAuthCtx } from "~/context/auth.context";
import { menuRows } from "~/json/menu-json";
import { roles } from "~/json/role-json";

import { Toaster } from "solid-toast";
import MyNavBar from "~/partials/MyNavBar";
import Sidebar from "~/components/responsive/sidebar.responsive";

export default function MainLayoutResponsive(props) {

    const location = useLocation();
    const navigate = useNavigate();
    const { auth, loadUser } = UseAuthCtx();
    let pageContent;

    // Halaman yang sudah memakai tampilan baru (header sendiri, tanpa MyNavBar putih).
    // Untuk menerapkan ke halaman lain, tambahkan path-nya di sini.
    const REDESIGNED_PATHS = ["/dashboard", "/plts", "/pltmh", "/pltb", "/smartgrid", "/ai-analitik", "/profile", "/users"];
    const redesigned = () => REDESIGNED_PATHS.includes(location.pathname.replace(/\/+$/, ""));

    // Navigation must reset the actual scroll container, not the locked body.
    createEffect(() => {
        location.pathname;
        pageContent?.scrollTo({ top: 0, left: 0 });
    });

    onMount(
        async () => {
            loadUser()
                .then(
                    resolve => {
                        if (auth() && auth().username === undefined) navigate(import.meta.env.VITE_REDIRECT_TO_HOME);
                    }
                )
        }
    )

    createEffect(
        () => {
            if (location.pathname !== "/" && location.pathname !== "/about") {
                if (!auth() || !auth().username) navigate(import.meta.env.VITE_REDIRECT_TO_LOGIN)
            }
            if (location.pathname === "/users" && auth() && auth().role === roles.praktikan) navigate(import.meta.env.VITE_REDIRECT_TO_HOME)
            // console.log("main.layout.jsx:createEffect",auth())
        }
    )

    return (
        <div class="sisgrid-shell flex w-full bg-sisgrid-bg">
            {/* Sidebar */}
            <Show when={location.pathname !== "/" && location.pathname !== "/about" && location.pathname !== "/login"}>
                <Sidebar items={menuRows} />
            </Show>

            {/* Main Content */}
            <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                {/* Header with toggle button */}
                <Show when={!redesigned()}>
                    <div class="shrink-0"><MyNavBar /></div>
                </Show>

                {/* Page content */}
                <main ref={pageContent} id="page-content" tabindex="0" aria-label="Konten halaman" class={`sisgrid-page-scroll flex-1 w-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sisgrid ${redesigned() ? "bg-sisgrid-bg" : "bg-gray-100"}`}>
                    <div class="min-h-full min-w-0">
                        {/* Your main content goes here */}
                        <Toaster />
                        {props.children}
                    </div>
                </main>

            </div>
        </div>
    );
}
