// Tombol on/off berupa bar teal: label di tengah ruang sebelah kiri saklar, saklar di kanan.
//
// props.label     teks di bar
// props.checked   true bila menyala
// props.onChange  dipanggil dengan nilai baru saat saklar diklik
// props.id        id tombol saklar (opsional); dipakai Simulator3D untuk memfokuskannya
// props.disabled  true untuk menolak klik maupun aktivasi keyboard
// props.describedBy  id keterangan pembatasan (opsional)
export default function SimToggle(props) {
  return (
    <div class={`flex items-center rounded-lg bg-sisgrid px-4 py-3 font-poppins text-white ${props.disabled ? "opacity-50" : ""}`} data-control-box>
      <span class="flex-1 text-center text-[15px] font-bold">{props.label}</span>
      <button
        id={props.id}
        type="button"
        role="switch"
        aria-checked={props.checked}
        aria-label={props.label}
        aria-describedby={props.describedBy}
        disabled={props.disabled}
        onClick={() => { if (!props.disabled) props.onChange(!props.checked); }}
        class={`relative ml-2 h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed ${
          props.checked ? "bg-emerald-400" : "bg-gray-500"
        }`}
      >
        <span
          class={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-gray-100 shadow transition-transform ${
            props.checked ? "translate-x-5" : ""
          }`}
        />
      </button>
    </div>
  );
}
