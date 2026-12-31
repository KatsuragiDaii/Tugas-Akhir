import ContentLayout from "~/partials/layout/content.layout";
import PageHeader from "~/components/PageHeader";
import "~/components/smartgrid/smartgrid.css";
import "./account-pages.css";

export function AccountPage(props) {
  return <ContentLayout bg="bg-sisgrid-bg">
    <div class="sg-page font-poppins account-page">
      <PageHeader title={props.title} icon={
        <svg class="w-12 h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true">
          <g transform={props.group ? "translate(-3 0)" : undefined}>
            <circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2Z"/>
          </g>
          {props.group && <path d="M16 3.5a4 4 0 0 1 0 7.5m2 3a6 6 0 0 1 4 6"/>}
        </svg>
      }/>
      {props.children}
    </div>
  </ContentLayout>;
}

export function roleLabel(role) {
  if (!role) return "Belum ditentukan";
  return /^plt/i.test(role) ? role.toUpperCase() : role.charAt(0).toUpperCase() + role.slice(1);
}
