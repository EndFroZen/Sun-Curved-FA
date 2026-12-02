// Shared UI helpers: escaping, $, icons, spinner, right-click menu, confirm / input dialogs.

import { marked } from "marked";
import manualMd from "./manual.md?raw";

import { esc } from "./esc";
export { esc };
export const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

// ---------- our own right-click menu ----------

export type MenuItem = [label: string, ic: keyof typeof ICONS, run: () => void];
export const hideMenu = () => $("#ctx").classList.add("hidden");

export function contextMenu(e: MouseEvent, items: MenuItem[]) {
  e.preventDefault();
  const m = $("#ctx");
  m.innerHTML = items
    .map(([label, ic], i) => `<button data-mi="${i}" class="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left hover:bg-amber-500 hover:text-black">${icon(ic)} ${esc(label)}</button>`)
    .join("");
  m.querySelectorAll<HTMLElement>("[data-mi]").forEach((b) => (b.onclick = () => (hideMenu(), items[+b.dataset.mi!][2]())));
  m.classList.remove("hidden");
  m.style.left = `${Math.min(e.clientX, innerWidth - m.offsetWidth - 4)}px`;
  m.style.top = `${Math.min(e.clientY, innerHeight - m.offsetHeight - 4)}px`;
}

// ---------- icons (inline SVG, no emoji) ----------

// 2D line icons, 24x24, drawn with currentColor so they follow text colour and theme.
export const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54Z"/>',
  network: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8"/>',
  list: '<path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13"/>',
  none: "", // blank slot keeps menu labels aligned
  refresh: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  arrowUp: '<path d="m5 12 7-7 7 7M12 19V5"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  corner: '<path d="m15 10 5 5-5 5"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
  arrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  maximize: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  minimize: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  logs: '<path d="M3 5h.01M3 12h.01M3 19h.01M8 5h13M8 12h13M8 19h13"/>',
  terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  navBack: '<path d="M15.5 6.2v11.6a1 1 0 0 1-1.6.8L6.8 12.8a1 1 0 0 1 0-1.6l7.1-5.8a1 1 0 0 1 1.6.8z"/>',
  navHome: '<circle cx="12" cy="12" r="6.8"/>',
  navApps: '<rect x="5.6" y="5.6" width="12.8" height="12.8" rx="3.2"/>',
  table: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M3 15h18M9 9v12"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  plug: '<path d="M12 22v-5M9 8V2M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
  play: '<path d="m6 3 14 9-14 9z"/>',
  playAll: '<path d="m4 4 9 8-9 8z"/><path d="m13 4 9 8-9 8z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  unplug: '<path d="m19 5 3-3M2 22l3-3"/><path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z"/><path d="m18 12-6-6 2.3-2.3a2.4 2.4 0 0 1 3.4 0l2.6 2.6a2.4 2.4 0 0 1 0 3.4Z"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
};
export const icon = (name: keyof typeof ICONS, cls = "h-4 w-4") =>
  `<svg class="${cls} shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

/** Amber ring spinner. */
export const spinner = (cls = "h-4 w-4") => `<span class="${cls} inline-block shrink-0 animate-spin rounded-full border-2 border-amber-500/25 border-t-amber-500"></span>`;

export function confirmBox(title: string, text: string, ok: string) {
  const dlg = $<HTMLDialogElement>("#confirm");
  document.querySelectorAll("#confirm-input, #confirm [data-inonly]").forEach((el) => el.classList.add("hidden"));
  $("#confirm-icon").innerHTML = icon("x", "h-[18px] w-[18px]");
  $("#confirm-title").textContent = title;
  $("#confirm-text").textContent = text;
  $("#confirm-text").className = "text-sm text-zinc-400";
  $("#confirm-ok").textContent = ok;
  $<HTMLButtonElement>("#confirm-ok").disabled = false;
  dlg.returnValue = "";
  dlg.showModal();
  $("#confirm-ok").focus();
  return new Promise<boolean>((res) => dlg.addEventListener("close", () => res(dlg.returnValue === "ok"), { once: true }));
}

/** confirmBox with a text field; resolves to the trimmed value, or "" on cancel. */
export async function inputBox(title: string, where: string, ok: string, kind: "file" | "folder", placeholder: string) {
  const inp = $<HTMLInputElement>("#confirm-input");
  const okBtn = $<HTMLButtonElement>("#confirm-ok");
  const done = confirmBox(title, where, ok);
  $("#confirm-icon").innerHTML = icon(kind, "h-[18px] w-[18px]");
  $("#confirm-text").className = "truncate rounded-md bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-500"; // path chip
  $("#confirm-text").title = where;
  inp.value = "";
  inp.placeholder = placeholder;
  document.querySelectorAll("#confirm-input, #confirm [data-inonly]").forEach((el) => el.classList.remove("hidden"));
  okBtn.disabled = true;
  inp.oninput = () => (okBtn.disabled = !inp.value.trim());
  inp.focus();
  // Enter would submit via the first button (Cancel), so close as OK ourselves
  inp.onkeydown = (e) => void (e.key === "Enter" && (e.preventDefault(), inp.value.trim() && $<HTMLDialogElement>("#confirm").close("ok")));
  return (await done) ? inp.value.trim() : "";
}


export type Status = "connecting" | "live" | "closed";

export let artSeq = 0;
/** Hand-drawn 3D app illustrations, 64x64; `#{id}` is made unique per instance. */
export const ART = {
  rocket: `
    <defs>
      <linearGradient id="{id}b" x1="0" x2="1"><stop offset="0" stop-color="#64748b"/><stop offset=".35" stop-color="#fff"/><stop offset=".7" stop-color="#e2e8f0"/><stop offset="1" stop-color="#475569"/></linearGradient>
      <linearGradient id="{id}f" x1="0" x2="1"><stop offset="0" stop-color="#fb923c"/><stop offset=".5" stop-color="#ef4444"/><stop offset="1" stop-color="#9f1239"/></linearGradient>
      <linearGradient id="{id}fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fef08a"/><stop offset=".45" stop-color="#f97316"/><stop offset="1" stop-color="#dc2626" stop-opacity="0"/></linearGradient>
      <radialGradient id="{id}g" cx=".35" cy=".3"><stop offset="0" stop-color="#bae6fd"/><stop offset=".6" stop-color="#0ea5e9"/><stop offset="1" stop-color="#1e3a8a"/></radialGradient>
      <radialGradient id="{id}h"><stop offset="0" stop-color="#fb923c" stop-opacity=".55"/><stop offset="1" stop-color="#fb923c" stop-opacity="0"/></radialGradient>
    </defs>
    <circle cx="22" cy="44" r="20" fill="url(#{id}h)"/>
    <g transform="rotate(45 32 32)">
      <path d="M26.5 46Q32 66 37.5 46Z" fill="url(#{id}fl)"><animate attributeName="d" values="M26.5 46Q32 66 37.5 46Z;M26.5 46Q32 60 37.5 46Z;M26.5 46Q32 66 37.5 46Z" dur=".5s" repeatCount="indefinite"/></path>
      <path d="M24 32 15 46l9-2Z" fill="url(#{id}f)"/><path d="M40 32l9 14-9-2Z" fill="url(#{id}f)"/>
      <path d="M32 5c8 8 10.5 21 8.5 39h-17C21.5 26 24 13 32 5Z" fill="url(#{id}b)"/>
      <path d="M32 5c3.6 3.6 6 7.6 7.4 12.5H24.6C26 12.6 28.4 8.6 32 5Z" fill="url(#{id}f)"/>
      <rect x="25.5" y="44" width="13" height="3.5" rx="1.2" fill="#334155"/>
      <path d="M31 36h2v12h-2Z" fill="url(#{id}f)"/>
      <circle cx="32" cy="26" r="5.6" fill="#cbd5e1"/><circle cx="32" cy="26" r="4.2" fill="url(#{id}g)"/>
      <circle cx="30.4" cy="24.4" r="1.3" fill="#fff" opacity=".9"/>
    </g>`,
  terminal: `
    <defs>
      <linearGradient id="{id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#64748b"/><stop offset="1" stop-color="#1e293b"/></linearGradient>
      <radialGradient id="{id}s" cx=".3" cy=".25" r="1"><stop offset="0" stop-color="#065f46"/><stop offset="1" stop-color="#020617"/></radialGradient>
      <linearGradient id="{id}st" x1="0" x2="1"><stop offset="0" stop-color="#334155"/><stop offset=".5" stop-color="#94a3b8"/><stop offset="1" stop-color="#334155"/></linearGradient>
      <filter id="{id}glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <path d="M25 46h14l4 9H21Z" fill="url(#{id}st)"/>
    <ellipse cx="32" cy="56" rx="14" ry="2.6" fill="#1e293b"/>
    <rect x="5" y="11" width="54" height="39" rx="7" fill="#020617"/>
    <rect x="5" y="8" width="54" height="39" rx="7" fill="url(#{id}b)"/>
    <rect x="5.6" y="8.6" width="52.8" height="37.8" rx="6.4" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.2"/>
    <circle cx="11" cy="12.5" r="1.3" fill="#f87171"/><circle cx="15" cy="12.5" r="1.3" fill="#fbbf24"/><circle cx="19" cy="12.5" r="1.3" fill="#34d399"/>
    <rect x="9" y="16" width="46" height="27" rx="3" fill="url(#{id}s)"/>
    <g fill="none" stroke="#4ade80" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" filter="url(#{id}glow)">
      <path d="m15 23 5 4-5 4"/>
    </g>
    <rect x="23" y="29.5" width="8" height="2.6" rx=".8" fill="#4ade80" filter="url(#{id}glow)"><animate attributeName="opacity" values="1;1;0;0" keyTimes="0;.5;.5;1" dur="1.1s" repeatCount="indefinite"/></rect>
    <rect x="15" y="36" width="22" height="1.6" rx=".8" fill="#4ade80" opacity=".35"/>
    <rect x="15" y="39.5" width="14" height="1.6" rx=".8" fill="#4ade80" opacity=".2"/>
    <path d="M9 16h18L15 43H9Z" fill="#fff" opacity=".06"/>`,
  folder: `
    <defs>
      <linearGradient id="{id}k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d4ed8"/><stop offset="1" stop-color="#172554"/></linearGradient>
      <linearGradient id="{id}fr" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#7dd3fc"/><stop offset=".55" stop-color="#3b82f6"/><stop offset="1" stop-color="#1e40af"/></linearGradient>
      <linearGradient id="{id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cbd5e1"/></linearGradient>
    </defs>
    <path d="M7 16a3 3 0 0 1 3-3h13l4.5 4.5H54a3 3 0 0 1 3 3V50a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3Z" fill="url(#{id}k)"/>
    <g transform="rotate(-7 32 30)"><rect x="13" y="17" width="34" height="26" rx="2" fill="#e2e8f0"/></g>
    <g transform="rotate(5 32 30)">
      <rect x="16" y="15" width="34" height="26" rx="2" fill="url(#{id}p)"/>
      <rect x="20" y="20" width="18" height="2" rx="1" fill="#94a3b8"/><rect x="20" y="25" width="24" height="2" rx="1" fill="#cbd5e1"/><rect x="20" y="30" width="14" height="2" rx="1" fill="#cbd5e1"/>
    </g>
    <path d="M5 29.5A3 3 0 0 1 8 26.3h48a3 3 0 0 1 3 3.4l-2.6 20.6A3.2 3.2 0 0 1 53.2 53H10.8a3.2 3.2 0 0 1-3.2-2.7Z" fill="url(#{id}fr)"/>
    <path d="M8 27.6h48" stroke="#fff" stroke-opacity=".6" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M9 30h46l-1 7c-14 3-30 3-44 0Z" fill="#fff" opacity=".12"/>`,
  file: `
    <defs><linearGradient id="{id}p" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cbd5e1"/></linearGradient></defs>
    <path d="M14 6h24l14 14v36a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z" fill="#334155" opacity=".45" transform="translate(2.5 3)"/>
    <path d="M14 6h24l14 14v36a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z" fill="url(#{id}p)"/>
    <path d="M38 6v11a3 3 0 0 0 3 3h11Z" fill="#94a3b8"/>
    <rect x="17" y="25" width="22" height="3" rx="1.5" fill="#cbd5e1"/><rect x="17" y="31" width="16" height="3" rx="1.5" fill="#cbd5e1"/>
    <rect x="11" y="40" width="41" height="11" fill="{c}"/><rect x="11" y="40" width="41" height="3" fill="#fff" opacity=".3"/>`,
  devops: `
    <defs>
      <linearGradient id="{id}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#334155"/><stop offset="1" stop-color="#0f172a"/></linearGradient>
      <linearGradient id="{id}l" x1="0" x2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset=".5" stop-color="#a78bfa"/><stop offset="1" stop-color="#f59e0b"/></linearGradient>
      <filter id="{id}glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <rect x="4" y="7" width="56" height="54" rx="14" fill="#020617"/>
    <rect x="4" y="4" width="56" height="54" rx="14" fill="url(#{id}bg)"/>
    <rect x="4.6" y="4.6" width="54.8" height="52.8" rx="13.4" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1.2"/>
    <path d="M32 31c-4-5-7-8-11.5-8a8 8 0 0 0 0 16c4.5 0 7.5-3 11.5-8s7-8 11.5-8a8 8 0 0 1 0 16c-4.5 0-7.5-3-11.5-8Z" fill="none" stroke="#020617" stroke-opacity=".6" stroke-width="7" transform="translate(0 2)"/>
    <path d="M32 31c-4-5-7-8-11.5-8a8 8 0 0 0 0 16c4.5 0 7.5-3 11.5-8s7-8 11.5-8a8 8 0 0 1 0 16c-4.5 0-7.5-3-11.5-8Z" fill="none" stroke="url(#{id}l)" stroke-width="6" stroke-linecap="round" filter="url(#{id}glow)"/>
    <path d="M32 31c-4-5-7-8-11.5-8a8 8 0 0 0 0 16c4.5 0 7.5-3 11.5-8s7-8 11.5-8a8 8 0 0 1 0 16c-4.5 0-7.5-3-11.5-8Z" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.6" stroke-dasharray="6 58" pathLength="64"><animate attributeName="stroke-dashoffset" values="0;-64" dur="2.4s" repeatCount="indefinite"/></path>
    <path d="M8 18a14 14 0 0 1 14-10h20a14 14 0 0 1 14 10Z" fill="#fff" opacity=".07"/>`,
  settings: `
    <defs>
      <linearGradient id="{id}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#52525b"/><stop offset="1" stop-color="#18181b"/></linearGradient>
      <linearGradient id="{id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f4f5"/><stop offset=".5" stop-color="#a1a1aa"/><stop offset="1" stop-color="#52525b"/></linearGradient>
    </defs>
    <rect x="4" y="7" width="56" height="54" rx="14" fill="#09090b"/>
    <rect x="4" y="4" width="56" height="54" rx="14" fill="url(#{id}bg)"/>
    <rect x="4.6" y="4.6" width="54.8" height="52.8" rx="13.4" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1.2"/>
    <g transform="translate(0 2)" opacity=".5"><circle cx="32" cy="31" r="13" fill="none" stroke="#000" stroke-width="7" stroke-dasharray="5.1 5.1"/></g>
    <g>
      <animateTransform attributeName="transform" type="rotate" from="0 32 31" to="360 32 31" dur="12s" repeatCount="indefinite"/>
      <circle cx="32" cy="31" r="15" fill="none" stroke="url(#{id}g)" stroke-width="6" stroke-dasharray="5.9 5.9"/>
      <circle cx="32" cy="31" r="12.5" fill="url(#{id}g)"/>
      <circle cx="32" cy="31" r="5" fill="#27272a"/>
      <circle cx="32" cy="31" r="5" fill="none" stroke="#000" stroke-opacity=".4" stroke-width="1"/>
    </g>
    <path d="M8 18a14 14 0 0 1 14-10h20a14 14 0 0 1 14 10Z" fill="#fff" opacity=".07"/>`,
  clock: `
    <defs>
      <linearGradient id="{id}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0f172a"/></linearGradient>
      <linearGradient id="{id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde68a"/><stop offset=".5" stop-color="#f59e0b"/><stop offset="1" stop-color="#b45309"/></linearGradient>
    </defs>
    <rect x="4" y="7" width="56" height="54" rx="14" fill="#020617"/>
    <rect x="4" y="4" width="56" height="54" rx="14" fill="url(#{id}bg)"/>
    <rect x="4.6" y="4.6" width="54.8" height="52.8" rx="13.4" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1.2"/>
    <g>
      <animateTransform attributeName="transform" type="rotate" from="0 32 31" to="360 32 31" dur="10s" repeatCount="indefinite"/>
      <circle cx="32" cy="31" r="17" fill="none" stroke="url(#{id}g)" stroke-width="6" stroke-dasharray="3.4 3.28"/>
      <circle cx="32" cy="31" r="14.5" fill="url(#{id}g)"/>
    </g>
    <circle cx="32" cy="31" r="10.5" fill="#0f172a"/>
    <g stroke="#fde68a" stroke-width="2.4" stroke-linecap="round"><path d="M32 31v-7"/><path d="M32 31l5 3"/></g>
    <circle cx="32" cy="31" r="1.8" fill="#fde68a"/>
    <path d="M8 18a14 14 0 0 1 14-10h20a14 14 0 0 1 14 10Z" fill="#fff" opacity=".07"/>`,
  post: `
    <defs>
      <linearGradient id="{id}bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb923c"/><stop offset="1" stop-color="#c2410c"/></linearGradient>
      <radialGradient id="{id}s" cx=".35" cy=".3"><stop offset="0" stop-color="#fef9c3"/><stop offset=".6" stop-color="#fde047"/><stop offset="1" stop-color="#f59e0b"/></radialGradient>
    </defs>
    <rect x="4" y="7" width="56" height="54" rx="14" fill="#7c2d12"/>
    <rect x="4" y="4" width="56" height="54" rx="14" fill="url(#{id}bg)"/>
    <g stroke="#fef3c7" stroke-width="2.4" stroke-linecap="round" opacity=".85">
      <animateTransform attributeName="transform" type="rotate" from="0 32 31" to="360 32 31" dur="12s" repeatCount="indefinite"/>
      <path d="M32 11v5M32 46v5M12 31h5M47 31h5M18 17l3.5 3.5M42.5 41.5 46 45M18 45l3.5-3.5M42.5 20.5 46 17"/>
    </g>
    <circle cx="32" cy="31" r="11" fill="url(#{id}s)"/>
    <path d="M26 31h12m-4-4 4 4-4 4" fill="none" stroke="#9a3412" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M8 18a14 14 0 0 1 14-10h20a14 14 0 0 1 14 10Z" fill="#fff" opacity=".1"/>`,
  database: `
    <defs><linearGradient id="{id}s" x1="0" x2="1"><stop offset="0" stop-color="#0e7490"/><stop offset=".4" stop-color="#22d3ee"/><stop offset="1" stop-color="#155e75"/></linearGradient></defs>
    <rect x="4" y="7" width="56" height="54" rx="14" fill="#020617"/>
    <rect x="4" y="4" width="56" height="54" rx="14" fill="#0f172a"/>
    <path d="M16 16v28c0 4 7 7 16 7s16-3 16-7V16Z" fill="url(#{id}s)"/>
    <g fill="none" stroke="#0f172a" stroke-opacity=".5" stroke-width="1.5"><path d="M16 26c0 4 7 7 16 7s16-3 16-7"/><path d="M16 35c0 4 7 7 16 7s16-3 16-7"/></g>
    <ellipse cx="32" cy="16" rx="16" ry="6" fill="#a5f3fc"/>
    <path d="M22 44c4-10 10-2 14-12s6-4 8-6" fill="none" stroke="#fbbf24" stroke-width="2.4" stroke-linecap="round"/>`,
  notepad: `
    <defs><linearGradient id="{id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fef9c3"/><stop offset="1" stop-color="#fde68a"/></linearGradient></defs>
    <rect x="4" y="7" width="56" height="54" rx="14" fill="#a16207"/>
    <rect x="4" y="4" width="56" height="54" rx="14" fill="url(#{id}p)"/>
    <path d="M4 16a12 12 0 0 1 12-12h32a12 12 0 0 1 12 12v2H4Z" fill="#facc15"/>
    <g stroke="#ca8a04" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"><path d="M14 28h36M14 36h36M14 44h24"/></g>
    <g transform="rotate(40 44 40)"><rect x="41" y="22" width="6" height="24" rx="1.5" fill="#f97316"/><path d="M41 46l3 6 3-6Z" fill="#fde68a"/><path d="M43.2 50.4 44 52l.8-1.6Z" fill="#27272a"/><rect x="41" y="20" width="6" height="4" rx="1.5" fill="#f472b6"/></g>`,
  // ponytail: date baked in at launch; goes stale if the app stays open past midnight.
  calendar: `
    <defs><linearGradient id="{id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f87171"/><stop offset="1" stop-color="#b91c1c"/></linearGradient></defs>
    <rect x="4" y="7" width="56" height="54" rx="14" fill="#52525b"/>
    <rect x="4" y="4" width="56" height="54" rx="14" fill="#fafafa"/>
    <path d="M4 18a14 14 0 0 1 14-14h28a14 14 0 0 1 14 14v2H4Z" fill="url(#{id}t)"/>
    <text x="32" y="16" text-anchor="middle" font-size="8" font-weight="700" fill="#fff" font-family="system-ui">${new Date().toLocaleString("en", { weekday: "short" }).toUpperCase()}</text>
    <text x="32" y="48" text-anchor="middle" font-size="26" font-weight="700" fill="#18181b" font-family="system-ui">${new Date().getDate()}</text>`,
};
/** `{c}` in the art is an accent colour (file type band). */
export const appArt = (name: keyof typeof ART, cls = "h-20 w-20 drop-shadow-[0_8px_10px_rgb(0_0_0/0.45)]", c = "#94a3b8") =>
  `<svg class="app-art ${cls} shrink-0 overflow-visible" viewBox="0 0 64 64" aria-hidden="true">${ART[name].replace(/\{id\}/g, `a${++artSeq}`).replace(/\{c\}/g, c)}</svg>`;

// App art stays still until hovered: pause each one as it lands in the DOM, play while the pointer is on its button.
export const arts = (n: Node) => (n instanceof Element ? [...(n.matches(".app-art") ? [n] : []), ...n.querySelectorAll(".app-art")] : []) as SVGSVGElement[];
// `.live` art (app headers) always plays, unless the OS asks for reduced motion.
export const stillMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => arts(n).forEach((s) => (s.classList.contains("live") && !stillMotion) || s.pauseAnimations()))))
  .observe(document.body, { childList: true, subtree: true });
export const hoverArt = (play: boolean) => (e: MouseEvent) => {
  const b = (e.target as Element).closest("button");
  if (!b || b.contains(e.relatedTarget as Node)) return; // moving between children of the same button
  arts(b).forEach((s) => s.classList.contains("live") || (play ? s.unpauseAnimations() : s.pauseAnimations()));
};


// Colour band on file icons, by extension.
export const FILE_COLORS: [RegExp, string][] = [
  [/\.(ts|tsx|js|jsx|mjs|py|go|rs|java|c|cpp|h|php|rb|sh|bash|zsh)$/i, "#8b5cf6"],
  [/\.(png|jpe?g|gif|webp|svg|ico|bmp)$/i, "#ec4899"],
  [/\.(zip|gz|tgz|tar|xz|bz2|7z|rar|deb|rpm)$/i, "#f59e0b"],
  [/\.(json|ya?ml|toml|ini|conf|cfg|env|xml)$|^\.|rc$/i, "#10b981"],
  [/\.(md|txt|log|csv|pdf|docx?)$/i, "#3b82f6"],
  [/\.(db|sqlite3?|sql)$/i, "#ef4444"],
];
export const fileColor = (name: string) => FILE_COLORS.find(([re]) => re.test(name))?.[1];

export type LogLevel = "info" | "step" | "ok" | "warn" | "err" | "note";
export const LOG_COLOR: Record<LogLevel, string> = { info: "text-zinc-400", step: "font-semibold text-zinc-100", ok: "text-emerald-400", warn: "text-amber-400", err: "text-red-400", note: "font-medium text-sky-400" };

export const dot = (s: Status | undefined) =>
  `<span class="inline-block h-2 w-2 shrink-0 rounded-full ${
    s === "live" ? "bg-emerald-400" : s === "connecting" ? "animate-pulse bg-amber-400" : s === "closed" ? "bg-red-500" : "bg-zinc-600"
  }"></span>`;

/** Offline manual: bundled markdown (src/manual.md), rendered on first open. */
export function openManual() {
  const body = $("#manual-body");
  if (!body.innerHTML) body.innerHTML = marked.parse(manualMd, { async: false });
  $<HTMLDialogElement>("#manual").showModal();
}
