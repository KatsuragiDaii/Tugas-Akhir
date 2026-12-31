import { For, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { UseAuthCtx } from "~/context/auth.context";
import { NavIcon } from "~/components/icons";

// Role staff selalu melihat semua menu; role lain (plts, pltb, pltmh, praktikan)
// hanya melihat menu yang mencantumkan role-nya di `roles` (json/menu-json.jsx).
const STAFF_ROLES = ["root", "admin", "dosen", "asisten"];

const INFORMATION_LINKS = [
    { label: "Beranda", url: "/", icon: "home" },
    { label: "Tentang", url: "/about", icon: "info" },
];

// Tautan halaman publik tersedia untuk semua akun; tidak mengubah izin praktikum.
export function InformationNav(props) {
    const location = useLocation();
    const isActive = (item) => (location.pathname.replace(/\/+$/, "") || "/") === item.url;
    return (
        <nav aria-label="Informasi website" class={props.compact ? "w-full" : "mt-auto shrink-0 border-t border-white/20 px-2.5 py-4"}>
            <ul class={props.compact ? "grid grid-cols-2 gap-2" : "space-y-2"}>
                <For each={INFORMATION_LINKS}>{item => (
                    <li>
                        <a href={item.url} aria-current={isActive(item) ? "page" : undefined}
                            class={`flex min-h-11 items-center gap-3 rounded-full font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${props.compact ? "justify-center px-3 py-2 text-sm" : "px-5 py-2.5 text-[15px]"} ${isActive(item) ? "bg-white text-sisgrid" : "text-white hover:bg-white/10"}`}>
                            <NavIcon name={item.icon} class={props.compact ? "w-5 h-5 shrink-0" : "w-6 h-6 shrink-0"} />
                            {item.label}
                        </a>
                    </li>
                )}</For>
            </ul>
        </nav>
    );
}

export default function Sidebar(props) {

    const { auth } = UseAuthCtx();
    const location = useLocation();

    const canSee = (item) => {
        const role = auth() && auth().role;
        if (!role) return false;
        if (STAFF_ROLES.includes(role)) return true;
        return !!(item.roles && item.roles.includes(role));
    };

    // "/plts" juga aktif saat berada di "/plts/ongrid", "/plts/offgrid", dst.
    const isActive = (item) =>
        location.pathname === item.url || location.pathname.startsWith(`${item.url}/`);

    return (
        <aside class="hidden md:flex w-[216px] shrink-0 h-full min-h-0 flex-col overflow-y-auto overscroll-y-none bg-sisgrid text-white font-poppins">
            <a href="/dashboard" aria-label="Dashboard SISGRID" class="flex shrink-0 items-center justify-center px-6 pt-7 pb-9 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
                <img src="/sisgrid-logo.svg" alt="Logo SISGRID" width="168" height="56" class="w-full h-16 object-contain" />
            </a>

            <nav class="shrink-0 px-2.5 pb-4" aria-label="Menu utama">
                <ul class="space-y-2">
                    <For each={props.items}>
                        {(item) => (
                            <Show when={canSee(item)}>
                                <li>
                                    <a
                                        href={item.url}
                                        aria-current={isActive(item) ? "page" : undefined}
                                        class={`flex items-center gap-3 rounded-full px-5 py-2.5 text-[15px] font-bold transition-colors ${
                                            isActive(item) ? "bg-white text-sisgrid" : "text-white hover:bg-white/10"
                                        }`}
                                    >
                                        <NavIcon name={item.icon} class="w-6 h-6 shrink-0" />
                                        {item.label}
                                    </a>
                                </li>
                            </Show>
                        )}
                    </For>
                </ul>
            </nav>
            <InformationNav />
        </aside>
    );
}
