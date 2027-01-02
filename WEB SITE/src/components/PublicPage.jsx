import { Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { UseAuthCtx } from "~/context/auth.context";
import "./public-page.css";

export function EnterLink(props) {
  const { isLogin } = UseAuthCtx();
  return <a class="lab-enter" href={isLogin() ? "/dashboard" : "/login"}>
    {isLogin() ? "Buka dashboard" : props.short ? "Masuk" : "Masuk ke dashboard"}
    <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" aria-hidden="true">
      <path d="M4 12h16m-7-7 7 7-7 7"/>
    </svg>
  </a>;
}

export function Campus(props) {
  return <div class="lab-campus">
    <img src="/update.jpg" alt="Gedung Telkom University dengan latar pegunungan Bandung"/>
    {props.children}
  </div>;
}

export default function PublicPage(props) {
  const location = useLocation();
  const path = () => location.pathname.replace(/\/+$/, "") || "/";
  return <div class="lab-public font-poppins">
    <header class="lab-top">
      <div class="lab-width">
        <a href="/" aria-label="Beranda SISGRID"><img src="/sisgrid-logo.svg" alt="SISGRID Laboratory"/></a>
        <nav aria-label="Navigasi utama">
          <a href="/" aria-current={path()==="/" ? "page" : undefined}>Beranda</a>
          <a href="/about" aria-current={path()==="/about" ? "page" : undefined}>Tentang</a>
          <Show when={path()!=="/login"}><EnterLink short/></Show>
        </nav>
      </div>
    </header>
    <div class="lab-width lab-content">{props.children}</div>
    <footer class="lab-bottom">
      <div class="lab-width">
        <img src="/lengkap-utama.png" alt="Fakultas Teknik Elektro, Telkom University"/>
        <span>SISGRID Laboratory · Telkom University</span>
      </div>
    </footer>
  </div>;
}
