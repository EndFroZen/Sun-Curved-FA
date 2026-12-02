// Notepad app: notes as .md files under %APPDATA%\Sun Curved\notepad (np_* commands in lib.rs).
import type Database from "@tauri-apps/plugin-sql";
import { $, contextMenu, type MenuItem, esc, icon, inputBox, confirmBox } from "./ui";
import { createMdEditor, setImageResolver } from "./mdedit";
import { invoke } from "@tauri-apps/api/core";
import { pickIcon, lucide } from "./iconpick";
import { renderLines, paginate } from "./mdlines";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";

// Notepad page setup, chosen per note when it is created (kept in sqlite: notepad_meta)
// Notepad fonts (bundled via @fontsource, imported above); Thai falls back to Noto Sans Thai Looped. First = default.
export const NP_FONTS = [
  ["space", "Space Mono", `"Space Mono", "Noto Sans Thai Looped", monospace`],
  ["roboto", "Roboto Mono", `"Roboto Mono", "Noto Sans Thai Looped", monospace`],
  ["noto", "Noto Sans Thai Looped", `"Noto Sans Thai Looped", sans-serif`],
];
export let npSaveFailed = false; // last Notepad write failed: the note on screen is newer than its file

/** Wires the Notepad page (markup is in main.ts). Returns what the app switcher and the path bar show. */
export async function initNotepad(db: Database, showWhere: () => void) {
  // ----- Notepad: a list of plain-text notes (newest edit first); open one to edit, saved on every keystroke -----
  type Note = { id: number; name: string; text: string; t: number; folder?: string };
  // Files live in %APPDATA%\Sun Curved\notepad\[<folder>\]<name>.md (see np_* in lib.rs); id = file creation time.
  // ponytail: one level of folders (no folders inside folders), add nesting if people ask
  const npPage = $("#notepad"), npText = $("#np-text"), npList = $("#np-list");
  // live Markdown on the page: markup shows only on the line being edited (same editor as the calendar)
  let npLoading = false; // set() also fires onChange; that isn't an edit
  const npEd = createMdEditor(npText, { placeholder: "Type anything…  # heading  **bold**  - [ ] task", onSubmit: () => {}, onChange: () => npLoading || npEdited(),
    blocks: {
      menu: (e, items) => contextMenu(e, items.map(([l, run]): MenuItem => [l, l === "Delete" ? "trash" : l === "Duplicate" ? "plus" : "pencil", run])),
      // /image and Ctrl+V: bytes go to notepad/.assets/ (Rust), the note links .assets/<name>
      saveImage: async (f) => {
        const ext = (f.type.split("/")[1] ?? "png").replace("jpeg", "jpg");
        const name = await invoke<string>("np_save_image", new Uint8Array(await f.arrayBuffer()), { headers: { "x-ext": ext } }).catch((e) => { npErr(e); throw e; });
        return `.assets/${name}`;
      },
    } });
  // show .assets/ pictures from disk (blob URLs, loaded once per file); web images load as they are
  const npImgs = new Map<string, Promise<string>>();
  const npImgSrc = (url: string) => {
    if (/^(https?|data|blob):/i.test(url)) return url;
    const name = url.split("/").pop() ?? "";
    if (!npImgs.has(name)) npImgs.set(name, invoke<ArrayBuffer>("np_image", { name }).then((b) => URL.createObjectURL(new Blob([b]))).catch(() => ""));
    return npImgs.get(name)!;
  };
  setImageResolver(npImgSrc);
  npText.onmousedown = (e) => void (npEditing && e.target === npText && (e.preventDefault(), npEd.focus())); // click in the margins → keep typing
  const npErr = (e: unknown) => { $("#np-meta").textContent = `⚠ ${e}`; $("#np-meta").classList.add("text-red-400"); };
  const np = <T,>(cmd: string, a: Record<string, unknown>) => invoke<T>(cmd, a).catch((e) => { npErr(e); throw e; });
  const npWrite = (n: Note) => np<number>("np_write", { folder: n.folder ?? "", name: n.name, text: n.text });
  // a name Windows accepts as a file name (the UI name IS the file name)
  const npClean = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").trim().replace(/[. ]+$/, "") || "Note";
  let npDirs: string[] = [], notes: Note[] = [];
  const npUnique = (name: string, folder: string | undefined, skip?: Note) => {
    const taken = (s: string) => notes.some((n) => n !== skip && (n.folder ?? "") === (folder ?? "") && n.name.toLowerCase() === s.toLowerCase());
    let s = npClean(name);
    for (let i = 2; taken(s); i++) s = `${npClean(name)} (${i})`;
    return s;
  };
  try {
    ({ dirs: npDirs, notes } = await invoke<{ dirs: string[]; notes: Note[] }>("np_list"));
    notes.forEach((n) => n.folder ?? delete n.folder); // Rust sends null for top level
    npDirs.sort((a, b) => a.localeCompare(b));
  } catch (e) { console.error("notepad load", e); }
  // one-time move from the localStorage versions to files; pins/recent follow the new ids
  let old: Note[] = [];
  try { old = JSON.parse(localStorage.notepadFiles ?? "[]"); } catch {}
  if (localStorage.notepad) old.push({ id: 0, name: "Note", text: localStorage.notepad, t: Date.now() });
  if (old.length || localStorage.notepadFolders) {
    try {
      let oldDirs: string[] = [];
      try { oldDirs = JSON.parse(localStorage.notepadFolders ?? "[]"); } catch {}
      const dirMap = new Map(oldDirs.map((d) => [d, npClean(d)]));
      for (const d of new Set(dirMap.values())) if (!npDirs.includes(d)) await invoke("np_mkdir", { folder: d }), npDirs.push(d);
      const idMap = new Map<string, number>();
      for (const o of old) {
        const folder = o.folder && dirMap.get(o.folder);
        const n: Note = { id: 0, name: npUnique(o.name, folder), text: o.text, t: o.t, folder };
        notes.push(n);
        n.id = await invoke<number>("np_write", { folder: folder ?? "", name: n.name, text: n.text });
        idMap.set(`${o.id}`, n.id);
      }
      const pins: string[] = JSON.parse(localStorage.notepadPins ?? "[]"), rec: number[] = JSON.parse(localStorage.notepadRecent ?? "[]");
      localStorage.notepadPins = JSON.stringify(pins.map((p) => (p[0] === "n" ? `n:${idMap.get(p.slice(2))}` : `d:${dirMap.get(p.slice(2)) ?? p.slice(2)}`)));
      localStorage.notepadRecent = JSON.stringify(rec.map((id) => idMap.get(`${id}`)));
      ["notepad", "notepadFiles", "notepadFolders"].forEach((k) => localStorage.removeItem(k)); // only after every write succeeded
    } catch (e) { console.error("notepad migrate", e); } // old data stays in localStorage; next start tries again
  }
  let npDir: string | null = null; // folder being viewed, null = top level
  let npOpen: Note | null = null;
  const stamp = (t: number) => new Date(t).toLocaleString("sv").slice(0, 16).replace(":", "."); // 2026-11-12 15.30 (no ":" in file names)
  const npInfo = () => {
    showWhere();
    const ti = $<HTMLInputElement>("#np-title");
    ti.readOnly = !npOpen;
    if (document.activeElement !== ti) ti.value = npOpen ? npOpen.name : npDir ?? "";
    $("#np-meta").textContent = npOpen
      ? `${npOpen.folder ? `${npOpen.folder} · ` : ""}${npEd.get().split("\n").length} lines · ${npEd.get().length} chars`
      : `${npDir ? notes.filter((n) => n.folder === npDir).length : notes.length} notes`;
    if (npOpen && npSaveFailed) $("#np-meta").textContent += " · ⚠ not saved, check disk space";
    $("#np-meta").classList.toggle("text-red-400", !!npOpen && npSaveFailed);
  };
  // sidebar: pinned notes/folders ("n:<id>" | "d:<name>") + the 10 most recently opened notes (ids, newest first)
  const npLoad = (k: string): (string | number)[] => {
    try { return JSON.parse(localStorage[k] ?? "[]"); } catch { return []; }
  };
  let npPins = npLoad("notepadPins") as string[];
  const npSaveSide = () => (localStorage.notepadPins = JSON.stringify(npPins));
  // Recent = the 10 most recently opened notes, kept in sqlite (id = note id, at = when opened)
  await db.execute("CREATE TABLE IF NOT EXISTS notepad_recent (id INTEGER PRIMARY KEY, at INTEGER NOT NULL)");
  if (localStorage.notepadRecent) { // one-time move from localStorage (list is newest first)
    const old = npLoad("notepadRecent") as number[];
    for (const [i, id] of old.entries()) if (id) await db.execute("INSERT OR IGNORE INTO notepad_recent VALUES ($1, $2)", [id, Date.now() - i]);
    localStorage.removeItem("notepadRecent");
  }
  let npRecent = (await db.select<{ id: number }[]>("SELECT id FROM notepad_recent ORDER BY at DESC LIMIT 10")).map((r) => r.id);
  const npTouch = async (id: number) => {
    npRecent = [id, ...npRecent.filter((x) => x !== id)].slice(0, 10);
    await db.execute("INSERT OR REPLACE INTO notepad_recent VALUES ($1, $2)", [id, Date.now()]);
    await db.execute("DELETE FROM notepad_recent WHERE id NOT IN (SELECT id FROM notepad_recent ORDER BY at DESC LIMIT 10)");
  };
  // Paper style per note, picked in the New dialog and logged in sqlite (id = note id). Notes without a row: plain.
  // The page is no longer an A4 sheet on screen; `orient` stays in the table but is always "portrait" (used by Export PDF only).
  // Font is per note too, picked on the page (toolbar); a new note starts with the last font picked.
  type NpMeta = { paper: string; orient: string; font?: string };
  await db.execute("CREATE TABLE IF NOT EXISTS notepad_meta (id INTEGER PRIMARY KEY, paper TEXT NOT NULL, orient TEXT NOT NULL, created INTEGER NOT NULL)");
  try { await db.execute("ALTER TABLE notepad_meta ADD COLUMN font TEXT"); } catch {} // already there
  const npMeta = new Map((await db.select<(NpMeta & { id: number })[]>("SELECT id, paper, orient, font FROM notepad_meta"))
    .map((r): [number, NpMeta] => [r.id, { paper: r.paper, orient: r.orient, font: r.font ?? undefined }]));
  const npMetaOf = (n: Note): NpMeta => ({ ...npMeta.get(n.id), paper: "", orient: "portrait" }); // paper styles and A4 orientation were removed
  const npSetMeta = (id: number, m: NpMeta) => (npMeta.set(id, m), db.execute(
    "INSERT INTO notepad_meta (id, paper, orient, font, created) VALUES ($1, $2, $3, $4, $5) ON CONFLICT(id) DO UPDATE SET paper = excluded.paper, orient = excluded.orient, font = excluded.font",
    [id, m.paper, m.orient, m.font ?? null, Date.now()]).catch(npErr));
  const npFontList = $("#np-font");
  const npApply = (m: NpMeta) => {
    const f = NP_FONTS.find((x) => x[0] === m.font) ?? NP_FONTS[0];
    npText.style.setProperty("--np-font", f[2]);
    npFontList.querySelectorAll<HTMLElement>("[data-font]").forEach((b) => b.classList.toggle("on", b.dataset.font === f[0]));
  };
  npFontList.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-font]");
    if (!b || !npOpen) return;
    const m = { ...npMetaOf(npOpen), font: b.dataset.font };
    localStorage.notepadFont = m.font;
    npApply(m);
    npSetMeta(npOpen.id, m);
  };
  // New dialog: resolves to the note's name (and a plain setup), or null on cancel
  const npAskMeta = () => {
    const dlg = $<HTMLDialogElement>("#np-newdlg"), f = dlg.querySelector("form")!;
    const nameIn = f.elements.namedItem("npname") as HTMLInputElement;
    nameIn.value = stamp(Date.now());
    nameIn.onkeydown = (e) => void (e.key === "Enter" && (e.preventDefault(), dlg.close("ok"))); // Enter = Create, not the first button (Cancel)
    dlg.returnValue = "";
    dlg.showModal();
    nameIn.select();
    return new Promise<(NpMeta & { name: string }) | null>((res) => dlg.addEventListener("close", () => {
      if (dlg.returnValue !== "ok") return res(null);
      const m = { paper: "", orient: "portrait" };
      res({ ...m, name: nameIn.value.trim() || stamp(Date.now()) });
    }, { once: true }));
  };
  const npForget = (id: number) => ((npRecent = npRecent.filter((x) => x !== id)), db.execute("DELETE FROM notepad_recent WHERE id = $1", [id]));
  const npKey = (x: Note | string) => (typeof x === "string" ? `d:${x}` : `n:${x.id}`);
  const npTogglePin = (x: Note | string) => {
    const k = npKey(x);
    npPins = npPins.includes(k) ? npPins.filter((p) => p !== k) : [...npPins, k];
    npSaveSide();
    npSideDraw();
  };
  const npPinItem = (x: Note | string): MenuItem => npPins.includes(npKey(x)) ? ["Unpin", "x", () => npTogglePin(x)] : ["Pin to sidebar", "plus", () => npTogglePin(x)];
  // per note/folder look (any colour + any Lucide icon), keyed like pins ("n:<id>" | "d:<name>")
  type Look = { color?: string; icon?: string };
  let npLooks: Record<string, Look> = {};
  try { npLooks = JSON.parse(localStorage.notepadLook ?? "{}"); } catch {}
  const npLook = (x: Note | string): Look => {
    const l = npLooks[npKey(x)] ?? {};
    return { color: /^#[0-9a-f]{6}$/i.test(l.color ?? "") ? l.color : undefined, icon: l.icon }; // only a hex reaches the SVG
  };
  const npSetLook = (k: string, patch: Look) => {
    const l = { ...npLooks[k], ...patch };
    (Object.keys(l) as (keyof Look)[]).forEach((p) => l[p] || delete l[p]);
    if (Object.keys(l).length) npLooks[k] = l; else delete npLooks[k];
    localStorage.notepadLook = JSON.stringify(npLooks);
    npDraw();
  };
  const npLookItems = (x: Note | string, e: MouseEvent): MenuItem[] => {
    const k = npKey(x);
    return [
      ["Color…", "pencil", () => {
        // native picker, anchored where the right-click was
        const i = Object.assign(document.createElement("input"), { type: "color", value: npLook(x).color ?? (typeof x === "string" ? "#f5c542" : "#fbbf24") });
        i.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:1px;height:1px;opacity:0;pointer-events:none`;
        document.body.append(i);
        i.oninput = () => npSetLook(k, { color: i.value });
        i.onchange = i.onblur = () => i.remove();
        i.click();
      }],
      ["Icon…", "image", async () => {
        const v = await pickIcon();
        if (v !== null) npSetLook(k, { icon: v });
      }],
      ...(npLooks[k] ? [["Reset color & icon", "x", () => npSetLook(k, { color: "", icon: "" })] as MenuItem] : []),
    ];
  };
  const npSideDraw = () => {
    const byId = new Map(notes.map((n) => [n.id, n]));
    npPins = npPins.filter((p) => (p[0] === "d" ? npDirs.includes(p.slice(2)) : byId.has(+p.slice(2)))); // drop deleted ones
    npRecent = npRecent.filter((id) => byId.has(id));
    // same 3D icons (and picked colour/icon) as the grid, just small
    const row = (attr: string, art: string, name: string, sub: string, on: boolean) =>
      `<button ${attr} class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1 text-left ${on ? "bg-amber-500/15 text-amber-400" : "hover:bg-zinc-800"}">
        ${art}
        <span class="min-w-0 flex-1 truncate text-sm">${esc(name)}</span>${sub ? `<span class="shrink-0 font-mono text-[10px] text-zinc-500">${sub}</span>` : ""}</button>`;
    const dirArt = (d: string) => npFolderSvg(notes.filter((n) => n.folder === d).length, npLook(d), NP_SMALL);
    const noteArt = (n: Note) => npNoteSvg(npLook(n), NP_SMALL);
    const head = (t: string) => `<p class="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">${t}</p>`;
    const pins = npPins.map((p) =>
      p[0] === "d"
        ? row(`data-sdir="${esc(p.slice(2))}"`, dirArt(p.slice(2)), p.slice(2), "", npDir === p.slice(2) && !npOpen)
        : row(`data-sn="${p.slice(2)}"`, noteArt(byId.get(+p.slice(2))!), byId.get(+p.slice(2))!.name, "", npOpen?.id === +p.slice(2)));
    const recent = npRecent.map((id) => byId.get(id)!).map((n) => row(`data-sn="${n.id}"`, noteArt(n), n.name, new Date(n.t).toLocaleTimeString("sv").slice(0, 5), npOpen?.id === n.id));
    $("#np-side").innerHTML =
      head("Pinned") + (pins.join("") || `<p class="px-2.5 py-1 text-xs text-zinc-500">Right-click a note or folder → Pin</p>`) +
      `<div class="my-2 border-t border-zinc-800"></div>` +
      head("Recent") + (recent.join("") || `<p class="px-2.5 py-1 text-xs text-zinc-500">Notes you open show up here</p>`);
  };
  $("#np-side").onclick = (e) => {
    const t = e.target as Element, n = t.closest<HTMLElement>("[data-sn]"), d = t.closest<HTMLElement>("[data-sdir]");
    if (n) npShow(notes.find((x) => x.id === +n.dataset.sn!) ?? null);
    else if (d) (npDir = d.dataset.sdir!), npShow(null);
  };
  $("#np-side").oncontextmenu = (e) => {
    const t = e.target as Element, n = t.closest<HTMLElement>("[data-sn]"), d = t.closest<HTMLElement>("[data-sdir]")?.dataset.sdir;
    const note = n && notes.find((x) => x.id === +n.dataset.sn!);
    if (note) contextMenu(e, [["Open", "file", () => npShow(note)], npPinItem(note), ...(npRecent.includes(note.id) ? [["Remove from recent", "x", () => (npForget(note.id), npSideDraw())] as MenuItem] : [])]);
    else if (d) contextMenu(e, [["Open", "folder", () => ((npDir = d), npShow(null))], npPinItem(d)]);
    else e.preventDefault();
  };
  // rename the open note right in its title: Enter / leaving the box saves, Esc puts the old name back
  const npTitle = $<HTMLInputElement>("#np-title");
  npTitle.onkeydown = (e) => {
    if (e.key === "Enter") npTitle.blur();
    else if (e.key === "Escape") (npTitle.value = npOpen?.name ?? ""), npTitle.blur();
  };
  npTitle.onchange = async () => {
    const n = npOpen, name = npTitle.value.trim();
    if (n && name && name !== n.name) await npMove(n, n.folder, name).catch(() => {}), npDraw();
    npInfo();
  };
  // a note opens rendered and read-only; Edit (tools dropdown) unlocks it
  let npEditing = false;
  const npSetEdit = (on: boolean) => {
    npEditing = on;
    npEd.editable(on);
    $("#np-edit").innerHTML = on ? `${icon("check")} Done editing` : `${icon("pencil")} Edit`;
    $("#np-tools-btn").classList.toggle("text-amber-400", on);
    if (on) npEd.focus();
  };
  $("#np-edit").onclick = () => (npTools(false), npSetEdit(!npEditing));
  const npShow = (n: Note | null, edit = false) => {
    npOpen = n;
    npList.classList.toggle("hidden", !!n);
    $("#np-desk").classList.toggle("hidden", !n);
    $("#np-new").classList.toggle("hidden", !!n);
    $("#np-tools").classList.toggle("hidden", !n);
    $("#np-tools").classList.toggle("flex", !!n);
    if (n) npApply(npMetaOf(n));
    $("#np-newdir").classList.toggle("hidden", !!n || !!npDir);
    if (n) npTouch(n.id).catch(console.error);
    npSideDraw();
    if (n) (npLoading = true), npEd.set(n.text), (npLoading = false), npSetEdit(edit);
    else npDraw();
    npInfo();
  };
  // 3D-ish icons for the Notepad grid; gradient ids must be unique per instance (hidden duplicates break url(#id))
  let npSeq = 0;
  const npPaper = (x: number, r: number) =>
    `<g transform="rotate(${r} ${x + 14} 40)"><rect x="${x}" y="9" width="28" height="36" rx="2" fill="#fff" stroke="#d4d4d8" stroke-width=".6"/>
     <path d="M${x + 5} 16h18M${x + 5} 21h14M${x + 5} 26h18M${x + 5} 31h11" stroke="#a1a1aa" stroke-width="1.6" stroke-linecap="round"/></g>`;
  // stop colour: the default hex, or the picked colour mixed toward white/black
  const npStop = (o: string, def: string, c: string | undefined, to: string, pct: number) =>
    `<stop offset="${o}" style="stop-color:${c ? `color-mix(in srgb, ${c} ${pct}%, ${to})` : def}"/>`;
  // the picked Lucide icon laid over the big icon (top = vertical centre in %)
  // [svg class, overlaid icon class]: the grid's big icon, or the sidebar's small one
  const NP_BIG = ["h-20 w-20 drop-shadow-[0_6px_8px_rgb(0_0_0/0.18)]", "h-7 w-7"], NP_SMALL = ["h-6 w-6 drop-shadow-[0_1px_2px_rgb(0_0_0/0.2)]", "h-2.5 w-2.5"];
  const npBadge = (svg: string, l: Look, top: number, cls: string, color: string, sz: string[]) =>
    l.icon ? `<span class="relative shrink-0">${svg}<span class="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 ${cls}" style="top:${top}%;${color && `color:${color}`}">${lucide(l.icon, sz[1])}</span></span>` : svg;
  const npFolderSvg = (count: number, l: Look = {}, sz = NP_BIG) => {
    const k = ++npSeq, c = l.color;
    return npBadge(`<svg viewBox="0 0 64 56" class="${sz[0]} shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="npfb${k}" x1="0" y1="0" x2="0" y2="1">${npStop("0", "#f5c542", c, "black", 90)}${npStop("1", "#d99a0b", c, "black", 70)}</linearGradient>
        <linearGradient id="npff${k}" x1="0" y1="0" x2="0" y2="1">${npStop("0", "#ffe9a3", c, "white", 45)}${npStop(".55", "#fcd25a", c, "white", 80)}${npStop("1", "#f0b429", c, "white", 100)}</linearGradient>
      </defs>
      <path d="M5 6a3 3 0 0 1 3-3h15l5 5h28a3 3 0 0 1 3 3v38a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3Z" fill="url(#npfb${k})"/>
      ${count > 1 ? npPaper(26, 7) : ""}${count > 0 ? npPaper(16, -4) : ""}
      <path d="M3 22a3 3 0 0 1 3-3h52a3 3 0 0 1 3 3.3l-2.6 26.4A3 3 0 0 1 55.4 51H8.6a3 3 0 0 1-3-2.7Z" fill="url(#npff${k})"/>
      <path d="M6.5 20.5h51" stroke="#fff" stroke-opacity=".75" stroke-width="1.2" stroke-linecap="round"/>
    </svg>`, l, 64, "text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.45)]", "", sz);
  };
  const npNoteSvg = (l: Look = {}, sz = NP_BIG) => {
    const k = ++npSeq, c = l.color;
    return npBadge(`<svg viewBox="0 0 64 64" class="${sz[0]} shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="npn${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e7e5e4"/></linearGradient>
        <linearGradient id="npc${k}" x1="0" y1="0" x2="1" y2="1">${npStop("0", "#fde68a", c, "white", 50)}${npStop("1", "#f59e0b", c, "black", 90)}</linearGradient>
      </defs>
      <path d="M14 4h26l12 12v42a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" fill="url(#npn${k})" stroke="#d6d3d1" stroke-width=".8"/>
      <rect x="11.4" y="4.4" width="28" height="7" rx="2.6" fill="${c ?? "#fbbf24"}" opacity=".9"/>
      <path d="M40 4v9a3 3 0 0 0 3 3h9Z" fill="url(#npc${k})"/>
      ${l.icon ? "" : `<path d="M18 24h22M18 30h26M18 36h20M18 42h26M18 48h14" stroke="#a8a29e" stroke-width="2" stroke-linecap="round"/>`}
    </svg>`, l, 58, "", c ?? "#d97706", sz);
  };
  const npDraw = () => {
    notes.sort((a, b) => b.t - a.t);
    const dirs = npDir ? [] : npDirs;
    const here = notes.map((n, i) => [n, i] as const).filter(([n]) => (n.folder ?? null) === npDir);
    npList.innerHTML = dirs.length || here.length
      ? dirs.map((d) => {
          const k = notes.filter((n) => n.folder === d).length;
          return `<button data-dir="${esc(d)}" title="${esc(d)} · ${k} notes" class="flex flex-col items-center gap-1 rounded-xl border border-transparent p-2 text-center transition hover:border-amber-500/40 hover:bg-amber-500/10 focus-visible:border-amber-500/60 focus-visible:outline-none">
            ${npFolderSvg(k, npLook(d))}
            <span class="line-clamp-2 w-full break-words text-xs">${esc(d)}</span></button>`;
        }).join("") +
        here.map(([n, i]) => `<button data-n="${i}" class="flex flex-col items-center gap-1 rounded-xl border border-transparent p-2 text-center transition hover:border-amber-500/40 hover:bg-amber-500/10 focus-visible:border-amber-500/60 focus-visible:outline-none">
            ${npNoteSvg(npLook(n))}
            <span class="line-clamp-2 w-full break-words text-xs">${esc(n.name)}</span></button>`).join("")
      : `<p class="col-span-full grid h-60 place-items-center text-sm text-zinc-500">${npDir ? "Empty folder. Press New to add a note here." : "No notes yet. Press New or right-click → New note."}</p>`;
    npSideDraw(); // names/moves/deletes show in the sidebar too
  };
  const npNew = async () => {
    const ask = await npAskMeta();
    if (!ask) return;
    const { name, ...meta } = ask, folder = npDir ?? undefined;
    const n: Note = { id: 0, name: npUnique(name, folder), text: "", t: Date.now(), folder };
    n.id = await npWrite(n);
    await npSetMeta(n.id, { ...meta, font: localStorage.notepadFont ?? NP_FONTS[0][0] });
    notes.push(n);
    npShow(n, true); // a new note opens ready to type
  };
  const npOpenDir = (d: string | null) => ((npDir = d), npShow(null));
  const npNewDir = async () => {
    const raw = await inputBox("New folder", "Notepad", "Create", "folder", "Folder name");
    const name = raw && npClean(raw);
    if (!name || npDirs.some((x) => x.toLowerCase() === name.toLowerCase())) return;
    await np("np_mkdir", { folder: name });
    npDirs.push(name);
    npDirs.sort((a, b) => a.localeCompare(b));
    npDraw();
    npInfo();
  };
  const npRenameDir = async (d: string) => {
    const ask = inputBox("Rename folder", d, "Rename", "folder", "Folder name");
    $<HTMLInputElement>("#confirm-input").value = d;
    $<HTMLButtonElement>("#confirm-ok").disabled = false;
    const raw = await ask;
    const name = raw && npClean(raw);
    if (!name || name === d || npDirs.some((x) => x !== d && x.toLowerCase() === name.toLowerCase())) return;
    await np("np_move", { folder: d, name: null, toFolder: name, toName: null });
    npDirs = npDirs.map((x) => (x === d ? name : x));
    notes.forEach((n) => n.folder === d && (n.folder = name));
    npPins = npPins.map((p) => (p === `d:${d}` ? `d:${name}` : p));
    npSaveSide();
    if (npLooks[`d:${d}`]) (npLooks[`d:${name}`] = npLooks[`d:${d}`]), npSetLook(`d:${d}`, { color: "", icon: "" }); // look follows the rename
    npDraw();
  };
  // move and/or rename a note's file; the name gets " (2)" if the target folder already has it
  const npMove = async (n: Note, folder: string | undefined, name = n.name) => {
    const to = npUnique(name, folder, n);
    await np("np_move", { folder: n.folder ?? "", name: n.name, toFolder: folder ?? "", toName: to });
    n.folder = folder;
    n.name = to;
  };
  // one "Move to…" item (a folder list per note would run off screen with many folders): type a folder, the datalist suggests
  const npMoveTo = async (n: Note) => {
    const i = $<HTMLInputElement>("#confirm-input"), dl = Object.assign(document.createElement("datalist"), { id: "np-dirlist" });
    dl.append(...npDirs.filter((d) => d !== n.folder).map((d) => Object.assign(document.createElement("option"), { value: d })));
    document.body.append(dl);
    const ask = inputBox("Move to folder", n.name, "Move", "folder", "Folder name");
    i.setAttribute("list", dl.id);
    const raw = await ask;
    i.removeAttribute("list");
    dl.remove();
    const d = raw && npDirs.find((x) => x.toLowerCase() === raw.trim().toLowerCase());
    if (!raw) return;
    if (!d) return npErr(`No folder named "${raw}"`);
    if (d !== n.folder) await npMove(n, d), npDraw(), npInfo();
  };
  const npMoveItems = (n: Note): MenuItem[] => [
    ...(npDirs.some((d) => d !== n.folder) ? [["Move to…", "folder", () => npMoveTo(n)] as MenuItem] : []),
    ...(n.folder ? [[`Move out of ${n.folder}`, "folder", async () => (await npMove(n, undefined), npDraw(), npInfo())] as MenuItem] : []),
  ];
  const npRename = async (n: Note) => {
    const ask = inputBox("Rename note", n.name, "Rename", "file", "Note name");
    $<HTMLInputElement>("#confirm-input").value = n.name; // start from the current name
    $<HTMLButtonElement>("#confirm-ok").disabled = false;
    const name = await ask;
    if (name && name !== n.name) await npMove(n, n.folder, name), npDraw();
  };
  const npEdited = () => {
    if (!npOpen) return;
    npOpen.text = npEd.get();
    npOpen.t = Date.now();
    npInfo();
    // ponytail: a write per keystroke (small files; sync command = ordered on the main thread); debounce if notes get huge
    npWrite(npOpen).then(() => void (npSaveFailed && ((npSaveFailed = false), npInfo())), () => (npSaveFailed = true));
  };
  // hover a note → the top of its page (font and Markdown, scaled down) below-right of it;
  // shown only once its pictures have loaded, so it never pops in half-drawn
  const npPeek = $("#np-peek");
  let npPeekT = 0, npPeekSeq = 0; // seq: a newer hover (or leaving) cancels a preview still loading
  const npPeekHide = () => (clearTimeout(npPeekT), npPeekSeq++, npPeek.classList.add("hidden"), delete npPeek.dataset.n);
  npList.onmouseover = (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-n]");
    if (!b) return npPeekHide();
    if (npPeek.dataset.n === b.dataset.n) return; // already showing / loading this one
    npPeekHide();
    npPeek.dataset.n = b.dataset.n;
    const seq = npPeekSeq;
    npPeekT = setTimeout(async () => {
      const n = notes[+b.dataset.n!];
      if (!n) return;
      const m = npMetaOf(n);
      const page = Object.assign(document.createElement("div"), { className: "np-paper np-ink np-peek-page" });
      page.style.fontFamily = (NP_FONTS.find((x) => x[0] === m.font) ?? NP_FONTS[0])[2];
      // drawn like the editor (and Export PDF): a row per line, pictures loaded before it shows
      const rows = n.text.trim() ? await renderLines(n.text, npImgSrc, npPageW(m)) : [Object.assign(document.createElement("div"), { className: "mdl-row", textContent: "Empty note", style: "color:#a1a1aa" })];
      page.append(...rows);
      if (seq !== npPeekSeq) return; // moved on meanwhile
      const clip = Object.assign(document.createElement("div"), { className: "np-peek-clip" });
      clip.append(page);
      npPeek.replaceChildren(clip);
      // fit the page's width to the preview, then place it below-right of the icon, on screen
      npPeek.classList.remove("hidden");
      page.style.zoom = String(clip.clientWidth / page.offsetWidth);
      const r = b.getBoundingClientRect(), p = npPeek.getBoundingClientRect();
      npPeek.style.left = `${Math.max(8, Math.min(r.right - 16, innerWidth - p.width - 8))}px`;
      npPeek.style.top = `${r.bottom + 8 + p.height > innerHeight - 8 ? Math.max(8, r.top - p.height - 8) : r.bottom + 8}px`;
    }, 300);
  };
  npList.onmouseleave = npPeekHide;
  npList.addEventListener("scroll", npPeekHide);
  npList.addEventListener("mousedown", npPeekHide);
  npList.onclick = (e) => {
    const t = e.target as Element, b = t.closest<HTMLElement>("[data-n]"), d = t.closest<HTMLElement>("[data-dir]");
    if (b) npShow(notes[+b.dataset.n!]);
    else if (d) npOpenDir(d.dataset.dir!);
  };
  npList.oncontextmenu = (e) => {
    const t = e.target as Element, b = t.closest<HTMLElement>("[data-n]"), d = t.closest<HTMLElement>("[data-dir]")?.dataset.dir;
    const n = b && notes[+b.dataset.n!];
    const blank: MenuItem[] = [["New note", "plus", npNew], ...(npDir ? [] : [["New folder", "folder", npNewDir] as MenuItem])];
    contextMenu(e, n
      ? [
          ["Open", "file", () => npShow(n)],
          npPinItem(n),
          ["Rename…", "pencil", () => npRename(n)],
          ...npLookItems(n, e),
          ...npMoveItems(n),
          ["New note", "plus", npNew],
          ["Delete", "trash", async () => {
            if (!(await confirmBox("Delete note?", n.name, "Delete"))) return;
            await np("np_remove", { folder: n.folder ?? "", name: n.name });
            notes = notes.filter((x) => x !== n);
            npForget(n.id);
            npShow(null);
          }],
        ]
      : d
        ? [
            ["Open", "folder", () => npOpenDir(d)],
            npPinItem(d),
            ["Rename…", "pencil", () => npRenameDir(d)],
            ...npLookItems(d, e),
            ["Delete folder", "trash", async () => {
              const k = notes.filter((n) => n.folder === d).length;
              if (!(await confirmBox("Delete folder?", `${d}${k ? ` (its ${k} notes move to the top level)` : ""}`, "Delete"))) return;
              try {
                for (const n of notes.filter((n) => n.folder === d)) await npMove(n, undefined); // keep the notes, just unfile them
                await np("np_remove", { folder: d, name: null }); // only removes an empty folder
                npDirs = npDirs.filter((x) => x !== d);
                npDraw();
                npInfo();
              } catch { npDraw(); } // np() already showed the error
            }],
          ]
        : blank);
  };
  // Zoom: one level for all notes (−/+, Ctrl + wheel, click the % to reset), remembered per machine
  let npZoom = 1;
  const npSetZoom = (z: number) => {
    npZoom = Math.min(3, Math.max(0.3, Math.round(z * 10) / 10));
    npText.style.zoom = String(npZoom);
    $("#np-zoom").textContent = `${Math.round(npZoom * 100)}%`;
    localStorage.notepadZoom = npZoom;
  };
  npSetZoom(+localStorage.notepadZoom || 1);

  // Export PDF: ask where to save, lay the note out on A4 sheets exactly as the editor draws it (mdlines.ts:
  // a row per line, same font / pictures), then Rust has WebView2 render those sheets into the file (np_pdf).
  // ponytail: a row never splits across two sheets (a tall picture or code block moves whole to the next one)
  const npPageW = (_m: NpMeta) => 650; // text width inside the 72px margins of an A4 sheet
  $("#np-pdf").onclick = async () => {
    if (!npOpen) return;
    npTools(false);
    const note = npOpen, m = npMetaOf(note), font = (NP_FONTS.find((x) => x[0] === m.font) ?? NP_FONTS[0])[2];
    const path = await saveDialog({ title: "Export PDF", defaultPath: `${note.name}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (!path) return;
    const btn = $<HTMLButtonElement>("#np-pdf");
    btn.disabled = true;
    $("#np-meta").textContent = "Exporting PDF…";
    const out = Object.assign(document.createElement("div"), { id: "np-print" });
    const size = Object.assign(document.createElement("style"), { textContent: `@page { size: A4 ${m.orient}; margin: 0; }` });
    try {
      const rows = await renderLines(npEd.get(), npImgSrc, npPageW(m));
      document.body.append(out); // laid out (off screen) so heights can be measured
      paginate(rows, () => {
        const s = Object.assign(document.createElement("div"), { className: "np-paper np-ink np-sheet" });
        s.style.fontFamily = font;
        return out.appendChild(s);
      });
      document.head.append(size);
      await invoke("np_pdf", { path, landscape: m.orient === "landscape" });
      $("#np-meta").textContent = `PDF saved · ${path}`;
      revealItemInDir(path).catch(() => {}); // show it in Explorer
    } catch (e) {
      npErr(e);
    } finally {
      out.remove();
      size.remove();
      btn.disabled = false;
    }
  };
  $("#np-zin").onclick = () => npSetZoom(npZoom + 0.1);
  $("#np-zout").onclick = () => npSetZoom(npZoom - 0.1);
  $("#np-zoom").onclick = () => npSetZoom(1);
  // tools dropdown: the button opens it; a click outside or Esc closes it
  const npToolsBtn = $("#np-tools-btn"), npToolsMenu = $("#np-tools-menu");
  const npTools = (open: boolean) => (npToolsMenu.classList.toggle("hidden", !open), npToolsBtn.setAttribute("aria-expanded", String(open)));
  npToolsBtn.onclick = () => npTools(npToolsMenu.classList.contains("hidden"));
  addEventListener("mousedown", (e) => $("#np-tools").contains(e.target as Node) || npTools(false));
  addEventListener("keydown", (e) => e.key === "Escape" && npTools(false));
  // Images: pictures (default) or their ![](...) Markdown, for every note; remembered per machine
  const npImgMode = (src: boolean) => {
    npEd.imageSource(src);
    try { localStorage.notepadImgSource = src ? "1" : ""; } catch {}
    $("#np-imgmode").querySelectorAll<HTMLElement>("[data-img]").forEach((b) => {
      const on = (b.dataset.img === "src") === src;
      b.classList.toggle("bg-amber-500", on);
      b.classList.toggle("text-black", on);
    });
  };
  $("#np-imgmode").onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-img]");
    if (b) npImgMode(b.dataset.img === "src");
  };
  npImgMode(localStorage.notepadImgSource === "1");
  $("#np-desk").addEventListener("wheel", (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault(); // instead of zooming the whole window
    npSetZoom(npZoom + (e.deltaY < 0 ? 0.1 : -0.1));
  }, { passive: false });

  $("#np-new").onclick = npNew;
  $("#np-newdir").onclick = npNewDir;
  $("[data-notepad]").onclick = () => ((npDir = null), npShow(null), npPage.classList.replace("hidden", "flex"));
  // Back: note → its list, folder → top level, top level → main display
  $("#np-close").onclick = () => (npOpen ? npShow(null) : npDir ? npOpenDir(null) : npPage.classList.replace("flex", "hidden"));
  return {
    detail: () => (npOpen ? `Editing ${npOpen.name}` : `${notes.length} notes`),
    where: () => ["/notepad", npOpen?.folder ?? npDir, npOpen?.name].filter(Boolean).join("/"),
    hide: () => npPage.classList.replace("flex", "hidden"),
  };
}
