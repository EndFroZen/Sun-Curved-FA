// Machine pages opened from a server tab: Cron, Files and Deploy (plus the remote folder picker).

import { type CronLine, validSched, cdLine, CRON_READ, parseCrontab, CRON_WRITE, serializeCrontab } from "./cron";
import { esc, icon, appArt, fileColor, contextMenu, confirmBox, inputBox, type LogLevel, LOG_COLOR, dot, openManual, $ } from "./ui";
import { invoke } from "@tauri-apps/api/core";
import { explainErr, type Entry, listScript, parseListing, fmtSize, joinPath, mediaScript, MEDIA_MAX, isArchive, mimeFor, readScript, PREVIEW_BYTES, modeFor, writeScript, sudoWriteScript, parentOf, mkdirScript, newFileScript, extractScript, uploadScript, sudoUploadScript } from "./files";
import { createEditor } from "./editor";
import { SHELL_CMD, scripts, parsePm2, parseMounts, parseManifest, compile, TEMPLATE, draftName, QUEUE_SKIPPED, type Manifest, LOG_MARK, HEARTBEAT, FOLLOW_LOST } from "./deploy";
import { createEasy } from "./easy";
import { createFlow } from "./flow";
import { lucide, pickIcon } from "./iconpick";
import { listen } from "@tauri-apps/api/event";

// ---------- cron page (edit the user's crontab, written only on Save) ----------

/** Wires the Cron page of one machine; returns a function to call each time the page is shown. */
export function cronPage(sid: number, root: HTMLElement, openTerm: () => void) {
  const q = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const list = q("[data-clist]");
  const save = q<HTMLButtonElement>("[data-csave]");
  const msg = (t: string, err = false) => {
    q("[data-cmsg]").textContent = t;
    q("[data-cmsg]").classList.toggle("text-red-400", err);
  };
  type Job = Extract<CronLine, { job: true }>;
  let lines: CronLine[] = [];
  let loaded = false;
  const dirty = (d = true) => (save.disabled = !d);

  function render() {
    const jobs = lines.filter((l): l is Job => l.job);
    list.innerHTML = jobs.length
      ? jobs.map((j, i) => `
        <div data-i="${i}" class="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 p-2">
          <label title="Enabled" class="shrink-0 cursor-pointer">
            <input type="checkbox" data-on ${j.on ? "checked" : ""} class="peer sr-only" />
            <span class="relative block h-5 w-9 rounded-full bg-zinc-700 transition-colors peer-checked:bg-amber-500 peer-focus-visible:ring-2 peer-focus-visible:ring-amber-500/50 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"></span>
          </label>
          <input data-sched value="${esc(j.sched)}" list="cron-presets-${sid}" spellcheck="false" placeholder="* * * * *" aria-label="Schedule" class="w-44 shrink-0 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-sm outline-none focus:border-amber-500 [&.bad]:border-red-500" />
          <input data-cmd value="${esc(j.cmd)}" spellcheck="false" placeholder="command" aria-label="Command" class="min-w-0 flex-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-sm outline-none focus:border-amber-500" />
          <button data-run title="Open Terminal in this job's folder" class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100">${icon("terminal")}</button>
          <button data-rm title="Delete job" class="rounded p-1.5 text-zinc-500 hover:bg-red-500/10 hover:text-red-400">${icon("trash")}</button>
        </div>`).join("")
      : `<p class="px-3 py-6 text-center text-xs text-zinc-500">No cron jobs yet</p>`;
    list.querySelectorAll<HTMLElement>("[data-i]").forEach((row) => {
      const j = jobs[+row.dataset.i!];
      const s = row.querySelector<HTMLInputElement>("[data-sched]")!;
      const check = () => s.classList.toggle("bad", !validSched(s.value));
      check();
      row.querySelector<HTMLInputElement>("[data-on]")!.onchange = (e) => ((j.on = (e.target as HTMLInputElement).checked), dirty());
      s.oninput = () => ((j.sched = s.value), check(), dirty());
      row.querySelector<HTMLInputElement>("[data-cmd]")!.oninput = (e) => ((j.cmd = (e.target as HTMLInputElement).value), dirty());
      row.querySelector<HTMLElement>("[data-rm]")!.onclick = () => ((lines = lines.filter((l) => l !== j)), render(), dirty());
      row.querySelector<HTMLElement>("[data-run]")!.onclick = () => {
        openTerm();
        const cd = cdLine(j.cmd);
        if (cd) invoke("term_write", { sid, data: `${cd}\r` }).catch(() => {});
      };
    });
  }

  async function load() {
    msg("Loading…");
    try {
      const r = await invoke<ExecOut>("remote_exec", { sid, command: CRON_READ });
      if (r.code) throw r.out.trim() || `exit ${r.code}`;
      lines = parseCrontab(r.out);
      loaded = true;
      msg("");
      dirty(false);
      render();
    } catch (err) {
      msg(explainErr(err), true);
    }
  }

  q("[data-cadd]").onclick = () => {
    lines.push({ job: true, on: true, sched: "0 3 * * *", cmd: "" });
    render();
    dirty();
    list.querySelector<HTMLInputElement>("[data-i]:last-child [data-cmd]")?.focus();
  };
  q("[data-crefresh]").onclick = load;
  save.onclick = async () => {
    const jobs = lines.filter((l): l is Job => l.job);
    if (jobs.some((j) => !validSched(j.sched))) return msg("Fix the red schedules first", true);
    if (jobs.some((j) => !j.cmd.trim())) return msg("Every job needs a command", true);
    save.disabled = true;
    msg("Saving…");
    try {
      const r = await invoke<ExecOut>("remote_exec", { sid, command: CRON_WRITE, stdin: serializeCrontab(lines) });
      if (r.code) throw r.out.trim() || `exit ${r.code}`; // crontab rejects bad syntax and keeps the old one
      msg("Saved");
    } catch (err) {
      msg(`Save failed: ${explainErr(err)}`, true);
      dirty();
    }
  };
  return Object.assign(() => loaded || load(), { unsaved: () => (save.disabled ? [] : ["crontab"]) });
}

// ---------- files page (browse + edit, saved only on Save) ----------

/** Wires the Files page of one machine; returns a function to call each time the page is shown. */
export function filesPage(sid: number, connId: number, root: HTMLElement) {
  const q = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const list = q("[data-flist]");
  const input = q<HTMLInputElement>("[data-path]");
  let cur = "~";
  let opened = false;
  let last: Entry[] = [];
  const hiddenBox = q<HTMLInputElement>("[data-fhidden]");
  hiddenBox.checked = localStorage.showHidden === "1"; // default: hide dotfiles
  hiddenBox.onchange = () => ((localStorage.showHidden = hiddenBox.checked ? "1" : "0"), render(last));
  const run = (command: string) => invoke<ExecOut>("remote_exec", { sid, command });
  const fail = (m: string) => list.insertAdjacentHTML("afterbegin", `<p class="px-3 py-2 font-mono text-xs text-red-400">${esc(m)}</p>`);
  const showPrev = (show: boolean) => {
    q("[data-fprev]").classList.toggle("hidden", !show);
    q("[data-fprev]").classList.toggle("flex", show);
  };

  async function go(path: string) {
    list.innerHTML = `<p class="px-3 py-2 text-xs text-zinc-500">Loading…</p>`;
    try {
      const r = await run(listScript(path));
      if (!r.out.startsWith("/")) throw r.out.trim() || `exit ${r.code}`; // cd failed (missing / no permission)
      const { path: abs, entries } = parseListing(r.out);
      cur = abs;
      input.value = abs;
      render(entries);
    } catch (err) {
      input.value = cur;
      list.innerHTML = `<p class="px-3 py-2 font-mono text-xs text-red-400">${esc(explainErr(err))}</p>`;
    }
  }

  function render(all: Entry[]) {
    last = all;
    const entries = hiddenBox.checked ? all : all.filter((e) => !e.name.startsWith("."));
    list.innerHTML = entries.length
      ? `<div class="grid grid-cols-[1fr_6rem_9rem] px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500"><span>Name</span><span class="text-right">Size</span><span class="text-right">Modified</span></div>` +
        entries
          .map((e, i) => `
            <button data-fi="${i}" class="grid w-full grid-cols-[1fr_6rem_9rem] items-center rounded-lg px-3 py-1.5 text-left text-sm hover:bg-zinc-800">
              <span class="flex min-w-0 items-center gap-3 ${e.name.startsWith(".") ? "opacity-60" : ""}">
                ${appArt(e.dir ? "folder" : "file", "h-7 w-7 drop-shadow-[0_2px_2px_rgb(0_0_0/0.3)]", fileColor(e.name))}
                <span class="truncate">${esc(e.name)}</span>
              </span>
              <span class="text-right font-mono text-xs text-zinc-500">${e.dir ? "" : fmtSize(e.size)}</span>
              <span class="text-right font-mono text-xs text-zinc-500">${esc(e.mtime)}</span>
            </button>`)
          .join("")
      : `<p class="px-3 py-6 text-center text-xs text-zinc-500">Empty folder</p>`;
    list.querySelectorAll<HTMLElement>("[data-fi]").forEach((b) => {
      const e = entries[+b.dataset.fi!];
      b.onclick = () => (e.dir ? go(joinPath(cur, e.name)) : preview(e));
      if (!e.dir) b.oncontextmenu = (ev) => contextMenu(ev, [["Download", "download", () => download(e)]]);
    });
  }

  // ponytail: whole file pulled as base64 into memory; stream in chunks if multi-GB downloads matter
  async function download(e: Entry) {
    list.insertAdjacentHTML("afterbegin", `<p data-fdlmsg class="px-3 py-2 text-xs text-zinc-400">Downloading ${esc(e.name)} (${fmtSize(e.size)})…</p>`);
    const r = await run(mediaScript(joinPath(cur, e.name))).catch((err) => ({ out: String(err), code: 1 }));
    list.querySelector("[data-fdlmsg]")?.remove();
    if (r.code) return void fail(`Download of ${e.name} failed: ${r.out.trim() || `exit ${r.code}`}`);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.out.trim()), (c) => c.charCodeAt(0))]));
    a.download = e.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---- editor: changes stay local until Save ----
  const body = q("[data-fbody]");
  const saveBtn = q<HTMLButtonElement>("[data-fsave]");
  let file: { path: string; saved: string; eol: string } | null = null; // null = nothing editable open
  const dirty = () => !!file && ed.get() !== file.saved;
  const stat = (text: string, cls = "text-zinc-500") => {
    const s = q("[data-fstat]");
    s.textContent = s.title = text;
    s.className = `max-w-[50%] truncate text-xs ${cls}`;
  };
  const onEdit = () => {
    saveBtn.disabled = !dirty();
    if (file) stat(dirty() ? "● Unsaved changes" : "", "text-amber-400");
  };
  const ed = createEditor(q("[data-fed]"), onEdit);
  const media = q("[data-fmedia]");
  let blobUrl = "";
  const show = (which: "body" | "ed" | "media") => {
    body.classList.toggle("hidden", which !== "body");
    q("[data-fed]").classList.toggle("hidden", which !== "ed");
    media.classList.toggle("hidden", which !== "media");
    media.classList.toggle("grid", which === "media");
    if (which !== "media") {
      media.innerHTML = "";
      if (blobUrl) URL.revokeObjectURL(blobUrl), (blobUrl = "");
    }
  };
  const showEditor = (on: boolean) => show(on ? "ed" : "body");
  /** Image / SVG (<img>, so SVG scripts never run) or PDF (webview's built-in viewer). */
  async function showMedia(path: string, e: Entry, mime: string) {
    if (e.size > MEDIA_MAX) return void (body.textContent = `Too large to preview (${fmtSize(e.size)} > ${fmtSize(MEDIA_MAX)}).`);
    const r = await run(mediaScript(path));
    if (r.code) throw r.out.trim() || `exit ${r.code}`;
    if (q("[data-fname]").textContent !== path) return; // another file was opened meanwhile
    show("media");
    blobUrl = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.out.trim()), (c) => c.charCodeAt(0))], { type: mime }));
    media.innerHTML =
      mime === "application/pdf"
        ? `<iframe src="${blobUrl}" class="h-full w-full self-stretch justify-self-stretch border-0"></iframe>`
        : `<img src="${blobUrl}" class="max-h-full max-w-full object-contain p-4" />`;
    stat(fmtSize(e.size));
  }
  /** True when it's fine to drop what's in the editor. */
  const canLeave = async () => !dirty() || confirmBox("Discard changes?", `${file!.path} has unsaved changes.`, "Discard");

  async function preview(e: Entry) {
    if (!(await canLeave())) return;
    const path = joinPath(cur, e.name);
    file = null;
    onEdit();
    stat("");
    q("[data-fname]").textContent = path;
    body.textContent = "Loading…";
    showEditor(false);
    showPrev(true);
    q("[data-fextract]").classList.toggle("hidden", !isArchive(e.name));
    try {
      if (isArchive(e.name)) return void ((body.textContent = "Archive. Extract here unpacks it into a new folder next to it."), stat(fmtSize(e.size)));
      const mime = mimeFor(e.name);
      if (mime) return await showMedia(path, e, mime);
      const r = await run(readScript(path));
      if (r.code) throw r.out.trim() || `exit ${r.code}`;
      if (/[\0�]/.test(r.out)) return void (body.textContent = "Binary file, no preview.");
      const cut = e.size > PREVIEW_BYTES; // saving a partial read would truncate the file
      ed.set(r.out, modeFor(e.name), cut);
      if (cut) stat(`Read-only: first ${fmtSize(PREVIEW_BYTES)} of ${fmtSize(e.size)}`, "text-amber-400");
      else file = { path, saved: ed.get(), eol: r.out.includes("\r\n") ? "\r\n" : "\n" };
      showEditor(true);
      ed.focus();
    } catch (err) {
      body.textContent = explainErr(err);
    }
  }

  async function save() {
    if (!file || !dirty()) return;
    const f = file;
    const text = ed.get();
    saveBtn.disabled = true;
    stat("Saving…");
    try {
      const content = text.replace(/\n/g, f.eol);
      let r = await invoke<ExecOut>("remote_exec", { sid, command: writeScript(f.path), stdin: content });
      if (r.code && /permission denied/i.test(r.out)) {
        // not ours (e.g. /etc): retry as root with the saved login password
        const pw = await invoke<string>("get_secret", { id: connId });
        if (!pw) throw "Permission denied; save the login password (edit button) to write as root via sudo";
        stat("Saving with sudo…");
        r = await invoke<ExecOut>("remote_exec", { sid, command: sudoWriteScript(f.path), stdin: `${pw}\n${content}` });
      }
      if (r.code) throw r.out.trim() || `exit ${r.code}`;
      f.saved = text;
      if (file !== f) return;
      if (dirty()) onEdit(); // typed more while saving
      else stat(`✓ Saved ${new Date().toLocaleTimeString([], { hour12: false })}`, "text-emerald-400");
      go(cur); // size / modified time
    } catch (err) {
      if (file === f) {
        saveBtn.disabled = false;
        stat(`Save failed: ${explainErr(err)}`, "text-red-400");
      }
    }
  }

  saveBtn.onclick = save;
  q("[data-fprev]").addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      save();
    }
  });
  q("[data-up]").onclick = () => go(parentOf(cur));
  q("[data-frefresh]").onclick = () => go(cur);
  root.querySelectorAll<HTMLElement>("[data-fnew]").forEach((b) => {
    const dir = b.dataset.fnew === "folder";
    b.onclick = async () => {
      const name = await inputBox(dir ? "New folder" : "New file", joinPath(cur, ""), "Create", dir ? "folder" : "file", dir ? "folder-name" : "filename.txt");
      if (!name) return;
      if (name.includes("/")) return void fail(`Name can't contain "/"`);
      const path = joinPath(cur, name);
      const r = await run(dir ? mkdirScript(path) : newFileScript(path)).catch((e) => ({ out: String(e), code: 1 }));
      await go(cur);
      if (r.code) fail(r.out.trim() || `exit ${r.code}`);
      else if (!dir) preview({ name, dir: false, size: 0, mtime: "" }); // straight into the editor
    };
  });
  q("[data-fextract]").onclick = async () => {
    const path = q("[data-fname]").textContent!;
    stat("Extracting…");
    const r = await run(extractScript(path)).catch((e) => ({ out: String(e), code: 1 }));
    if (r.code) stat(`Extract failed: ${r.out.trim() || `exit ${r.code}`}`, "text-red-400");
    else stat(`✓ Extracted to ${r.out.trim().split("/").pop()}`, "text-emerald-400");
    go(cur);
  };
  // ponytail: whole file read into memory and sent as base64; stream in chunks if multi-GB uploads matter
  q("[data-fup]").onclick = async () => {
    const inp = Object.assign(document.createElement("input"), { type: "file", multiple: true });
    const files = await new Promise<File[]>((res) => {
      inp.onchange = () => res([...(inp.files ?? [])]);
      inp.oncancel = () => res([]);
      inp.click();
    });
    const dir = cur;
    const taken = files.filter((f) => last.some((e) => e.name === f.name));
    if (taken.length && !(await confirmBox("Replace files?", `Already in ${dir}: ${taken.map((f) => f.name).join(", ")}`, "Replace"))) return;
    for (const [i, f] of files.entries()) {
      list.insertAdjacentHTML("afterbegin", `<p data-fupmsg class="px-3 py-2 text-xs text-zinc-400">Uploading ${i + 1}/${files.length}: ${esc(f.name)} (${fmtSize(f.size)})…</p>`);
      const b64 = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).replace(/^[^,]*,/, ""));
        fr.onerror = () => rej(fr.error);
        fr.readAsDataURL(f);
      });
      const path = joinPath(dir, f.name);
      let r = await invoke<ExecOut>("remote_exec", { sid, command: uploadScript(path), stdin: b64 }).catch((e) => ({ out: String(e), code: 1 }));
      if (r.code && /permission denied/i.test(r.out)) {
        // dir not ours (e.g. /): retry as root with the saved login password, same as save()
        const pw = await invoke<string>("get_secret", { id: connId }).catch(() => "");
        r = pw
          ? await invoke<ExecOut>("remote_exec", { sid, command: sudoUploadScript(path), stdin: `${pw}\n${b64}` }).catch((e) => ({ out: String(e), code: 1 }))
          : { out: "Permission denied; save the login password (edit button) to upload as root via sudo", code: 1 };
      }
      list.querySelector("[data-fupmsg]")?.remove();
      if (r.code) {
        await go(cur);
        return void fail(`Upload of ${f.name} failed: ${r.out.trim() || `exit ${r.code}`}`);
      }
    }
    if (files.length) go(cur);
  };
  q<HTMLFormElement>("[data-fbar]").onsubmit = (e) => (e.preventDefault(), go(input.value.trim() || "~"));
  q("[data-fx]").onclick = async () => {
    if (!(await canLeave())) return;
    file = null;
    onEdit();
    show("body");
    showPrev(false);
  };

  return Object.assign(() => {
    if (!opened) {
      opened = true;
      go("~");
    }
  }, { unsaved: () => (file && dirty() ? [file.path] : []) });
}

// ---------- deploy page (list, YAML editor, apply) ----------

export type ExecOut = { out: string; code: number };
export type DeployCtx = { sid: number; connId: number; log: (level: LogLevel, text: string) => void };

export const SHELL = SHELL_CMD;
export const remote = (ctx: DeployCtx, command: string, stdin?: string, stream = false, timeoutMs?: number) =>
  invoke<ExecOut>("remote_exec", { sid: ctx.sid, command, stdin, stream, timeoutMs });

/** Timestamped, coloured log lines appended to `box`. */
export function makeLog(box: HTMLElement) {
  return (level: LogLevel, text: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    box.insertAdjacentHTML(
      "beforeend",
      `<div class="whitespace-pre-wrap"><span class="text-zinc-500">${time}</span>  <span class="${LOG_COLOR[level]}">${esc(text)}</span></div>`,
    );
    while (box.childElementCount > 3000) box.firstElementChild!.remove(); // ponytail: cap DOM for long builds
    box.scrollTop = box.scrollHeight;
  };
}

/** Wires the Deploy page of one machine; returns a function to call each time the page is shown. */
export function deployPage(ctx: DeployCtx, root: HTMLElement) {
  const q = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  let current: string | null = null; // selected deployment, null = new
  let shYaml: string | null = null; // YAML kept aside while showing the generated sh
  let opened = false;
  // "easy" = form over the YAML (easy.ts), "yaml" = the code editor. Both edit the same text in `ed`.
  let mode: "easy" | "yaml" = localStorage.deployMode === "yaml" ? "yaml" : "easy";
  const ed = createEditor(q("[data-yaml]"), () => shYaml === null && validate());
  const easy = createEasy(q("[data-easy]"), {
    change: (yaml) => ed.set(yaml),
    pick: (kind, start) => pickRemote(ctx.sid, kind, start),
    envNames: async (file) => (await remote(ctx, scripts.envNames(file))).out.split("\n").filter(Boolean),
    // same shell + env file as a deploy, so pm2 from nvm / a PATH set in the env file is found
    pm2Apps: async (envFrom) => parsePm2((await remote(ctx, SHELL, scripts.pm2Apps(envFrom))).out),
    mounts: async (paths) => parseMounts((await remote(ctx, scripts.mounts(paths))).out),
    icon,
  });
  const flow = createFlow(q("[data-flowbox]"), (text, step) => ctx.log(step ? "step" : "info", `[sim] ${text}`));
  const flowOn = () => !q("[data-flowbox]").classList.contains("hidden");
  // The run being watched keeps its step lines, so its Flow can be redrawn (with progress) after
  // looking at another deployment; lines only light up the Flow while it shows that deployment.
  type LiveRun = { name: string; steps: [string | undefined, number][]; end?: [boolean, number] };
  let live: LiveRun | null = null;
  let flowName: string | null = null; // the deployment the Flow is drawn for
  const sink = (name: string): FlowSink => {
    const run: LiveRun = (live = { name, steps: [] });
    return {
      step: (t) => { run.steps.push([t, Date.now()]); if (flowName === name) flow.step(t); },
      end: (ok) => { run.end = [ok, Date.now()]; if (flowName === name) flow.end(ok); },
    };
  };
  /** Shows the form, the code editor or the flow, from the current mode / sh / flow state. */
  const layout = () => {
    const sh = shYaml !== null;
    const fl = flowOn();
    q("[data-easy]").classList.toggle("hidden", sh || fl || mode !== "easy");
    q("[data-yaml]").classList.toggle("hidden", fl || (!sh && mode === "easy"));
    const view = sh ? "sh" : fl ? "flow" : mode;
    root.querySelectorAll<HTMLElement>("[data-v]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === view)));
  };
  const showFlow = (on: boolean) => {
    q("[data-flowbox]").classList.toggle("hidden", !on);
    layout();
    if (!on) return;
    const m = parseManifest(ed.get());
    flow.render(compile(m, { tag: "<tag>", discard: m.targets.map((t) => t.name), sudoPassword: "********" }), `${m.gitUrl} @ ${m.branch ? `branch ${m.branch}` : m.version}`);
    flowName = current;
    if (live?.name === current) {
      live.steps.forEach(([t, at]) => flow.step(t, at));
      if (live.end) flow.end(...live.end);
    }
  };

  const validate = () => {
    let msg = "";
    try {
      parseManifest(ed.get());
    } catch (e) {
      msg = (e as Error).message;
    }
    q("[data-err]").textContent = msg;
    easy.mark(msg);
    return !msg;
  };
  const showYaml = (text = shYaml ?? ed.get()) => {
    shYaml = null;
    showFlow(false);
    ed.set(text, "manifest");
  };
  /** Switches mode; the form only opens on YAML it can read. */
  const setMode = (m: "easy" | "yaml", remember = true) => {
    if (shYaml !== null) showYaml();
    if (flowOn()) showFlow(false);
    if (m === "easy") {
      const err = easy.load(ed.get());
      if (err) {
        q("[data-err]").textContent = `Fix the YAML before the form can open - ${err}`;
        m = "yaml";
        remember = false;
      }
    }
    mode = m;
    if (remember) localStorage.deployMode = m;
    layout();
    if (m === "yaml") ed.focus();
  };
  const resetDel = () => {
    q("[data-deltext]").textContent = "Delete this deployment";
    delete q("[data-del]").dataset.armed;
  };
  const closeMore = () => (q<HTMLDetailsElement>("[data-more]").removeAttribute("open"), resetDel());
  // the ⋯ menu closes on a click elsewhere or Esc, and an armed delete un-arms
  addEventListener("mousedown", (e) => q("[data-more]").hasAttribute("open") && !q("[data-more]").contains(e.target as Node) && closeMore());
  addEventListener("keydown", (e) => e.key === "Escape" && q("[data-more]").hasAttribute("open") && closeMore());
  const setCurrent = (name: string | null) => {
    current = name;
    q("[data-title]").textContent = name ? `deployments/${name}.yaml` : "New deployment";
    q("[data-delwrap]").classList.toggle("hidden", !name);
    resetDel();
    root.querySelectorAll<HTMLElement>("[data-row]").forEach((b) => b.classList.toggle("is-current", b.dataset.row === name));
  };

  async function select(name: string | null) {
    showYaml(TEMPLATE);
    setCurrent(name);
    if (name) {
      try {
        ed.set((await remote(ctx, scripts.read(name))).out);
      } catch (err) {
        ctx.log("err", `[${name}] cannot read manifest: ${err}`);
      }
    }
    q("[data-err]").textContent = "";
    setMode(localStorage.deployMode === "yaml" ? "yaml" : "easy", false); // the form falls back to YAML if it can't read the file
    if (!q("[data-err]").textContent) validate();
    if (name && running.has(name) && !busy) watch(name);
    else if (name && busy && live?.name === name && validate()) showFlow(true); // back to the one being watched
  }

  /** Re-attaches to a deploy still running on the machine (e.g. started before the connection dropped). */
  async function watch(name: string) {
    ctx.log("info", `[${name}] still deploying on the machine, following its log…`);
    const s = sink(name);
    if (validate()) showFlow(true);
    setBusy(true);
    try {
      await followDeploy(ctx, name, s);
    } finally {
      setBusy(false);
    }
    refresh();
  }

  // ----- list look: icon per deployment + display order, kept on this computer per machine -----
  // ponytail: stale entries of deleted/renamed deployments stay in localStorage (tiny, harmless)
  type Look = { order: string[]; icons: Record<string, string> }; // icons: Lucide names
  const lookKey = `deployLook:${ctx.connId}`;
  const getLook = (): Look => {
    try { return { order: [], icons: {}, ...JSON.parse(localStorage[lookKey] ?? "{}") }; } catch { return { order: [], icons: {} }; }
  };
  const putLook = (l: Look) => (localStorage[lookKey] = JSON.stringify(l));
  const icoHtml = (k?: string) => (k && lucide(k)) || icon("plus", "h-3.5 w-3.5");
  const chooseIcon = async (b: HTMLElement) => {
    const name = b.dataset.ico!, k = await pickIcon();
    if (k === null) return;
    const l = getLook();
    if (k) l.icons[name] = k;
    else delete l.icons[name];
    putLook(l);
    b.innerHTML = icoHtml(k);
    b.classList.toggle("is-empty", !k);
  };
  const saveOrder = () => {
    const l = getLook();
    l.order = [...root.querySelectorAll<HTMLElement>("[data-row]")].map((r) => r.dataset.row!);
    names = l.order;
    putLook(l);
  };

  async function refresh() {
    const list = q("[data-list]");
    list.innerHTML = `<p class="px-3 py-2 text-xs text-zinc-500">Loading…</p>`;
    try {
      // each line: "<name> <tag> ok|failed <date> <time>" or "<name> never"
      const rows = (await remote(ctx, scripts.list)).out.trim().split("\n").filter(Boolean).map((l) => l.split(" "));
      const look = getLook();
      const rank = (n: string) => (look.order.includes(n) ? look.order.indexOf(n) : 1e9); // new ones go last
      rows.sort((a, b) => rank(a[0]) - rank(b[0]));
      names = rows.map((r) => r[0]);
      running = new Set(rows.filter((r) => r[1] === "running").map((r) => r[0]));
      picked = picked.filter((n) => names.includes(n));
      list.innerHTML = rows.length
        ? rows
            .map(([name, ...st]) => `
              <div data-row="${esc(name)}" class="dp-row" draggable="true" title="Drag to reorder (or Alt+↑/↓)">
                <button data-pick="${esc(name)}" class="dp-pick" title="Add to the Apply queue (runs in the order picked)"></button>
                <button data-ico="${esc(name)}" class="dp-ico${look.icons[name] ? "" : " is-empty"}" title="Choose icon">${icoHtml(look.icons[name])}</button>
                <button data-dep="${esc(name)}" class="flex min-w-0 flex-1 items-center gap-2.5 py-2 pr-3 text-left">
                  ${dot(st[1] === "ok" ? "live" : st[1] === "failed" ? "closed" : undefined)}
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-mono text-sm">${esc(name)}</span>
                    <span data-sub class="block truncate text-[11px] text-zinc-500">${esc(st[0] === "never" ? "never deployed" : st[0] === "running" ? "deploying… (open to watch)" : st.join(" "))}</span>
                  </span>
                </button>
              </div>`)
            .join("")
        : `<p class="px-3 py-2 text-xs text-zinc-500">None yet</p>`;
      list.querySelectorAll<HTMLElement>("[data-dep]").forEach((b) => (b.onclick = () => select(b.dataset.dep!)));
      list.querySelectorAll<HTMLElement>("[data-pick]").forEach((b) => (b.onclick = () => togglePick(b.dataset.pick!)));
      list.querySelectorAll<HTMLElement>("[data-ico]").forEach((b) => (b.onclick = () => chooseIcon(b)));
      // reorder: native drag and drop moves the row live, the order is saved when the drag ends
      let dragged: HTMLElement | null = null;
      list.querySelectorAll<HTMLElement>("[data-row]").forEach((row) => {
        row.ondragstart = (e) => {
          dragged = row;
          e.dataTransfer!.effectAllowed = "move";
          e.dataTransfer!.setData("text/plain", row.dataset.row!);
          row.classList.add("is-drag");
        };
        row.ondragover = (e) => {
          if (!dragged || dragged === row) return;
          e.preventDefault();
          const r = row.getBoundingClientRect();
          if (e.clientY > r.top + r.height / 2) row.after(dragged);
          else row.before(dragged);
        };
        row.ondrop = (e) => e.preventDefault();
        row.ondragend = () => {
          row.classList.remove("is-drag");
          dragged = null;
          saveOrder();
        };
        row.onkeydown = (e) => {
          if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
          e.preventDefault();
          const sib = e.key === "ArrowUp" ? row.previousElementSibling : row.nextElementSibling;
          if (!sib) return;
          e.key === "ArrowUp" ? sib.before(row) : sib.after(row);
          (e.target as HTMLElement).focus();
          saveOrder();
        };
      });
      setCurrent(current);
      paintQueue();
    } catch (err) {
      list.innerHTML = `<p class="px-3 py-2 text-xs text-red-400">${esc(explainErr(err))}</p>`;
    }
  }

  root.querySelectorAll<HTMLElement>("[data-v]").forEach((b) => {
    const v = b.dataset.v!;
    b.setAttribute("role", "tab");
    b.onclick = () => (v === "flow" ? openFlow() : v === "sh" ? openSh() : setMode(v as "easy" | "yaml"));
  });
  q("[data-new]").onclick = () => select(null);
  q("[data-refresh]").onclick = refresh;
  q("[data-dclear]").onclick = () => (q("[data-dlog]").innerHTML = "");
  q("[data-dmounts]").onclick = async () => {
    const r = await remote(ctx, scripts.mountList).catch((e) => ({ code: 1, out: String(e) }));
    if (r.code) return ctx.log("err", `cannot list mounts: ${r.out.trim()}`);
    ctx.log("step", "mounts (target  source)");
    r.out.trim().split("\n").forEach((l) => ctx.log("info", l));
  };
  // Full screen log: the panel covers the whole window; Esc or the button puts it back.
  const dpanel = q("[data-dpanel]"), dfull = q("[data-dfull]");
  const setFull = (on: boolean) => {
    const log = q("[data-dlog]"), atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 8;
    dpanel.classList.toggle("fixed", on);
    dpanel.classList.toggle("inset-0", on);
    dpanel.classList.toggle("z-50", on);
    dpanel.classList.toggle("h-60", !on);
    dpanel.classList.toggle("border-t", !on);
    dfull.innerHTML = on ? `${icon("minimize", "h-3 w-3")} Exit` : `${icon("maximize", "h-3 w-3")} Full`;
    if (atEnd) log.scrollTop = log.scrollHeight; // stay following the newest lines
  };
  setFull(false);
  dfull.onclick = () => setFull(!dpanel.classList.contains("fixed"));
  addEventListener("keydown", (e) => e.key === "Escape" && dpanel.isConnected && dpanel.classList.contains("fixed") && setFull(false));
  // A script file to run by hand in Terminal (gets the interactive shell's PATH, e.g. from ~/.bashrc).
  q("[data-savesh]").onclick = async () => {
    closeMore();
    if (shYaml !== null) showYaml();
    if (!validate()) return;
    const m = parseManifest(ed.get());
    const r = await remote(ctx, scripts.saveSh(m.name, compile(m, { tag: "", discard: [], standalone: true }))).catch((e) => ({ out: String(e), code: 1 }));
    if (r.code) return ctx.log("err", `[${m.name}] cannot save sh: ${r.out.trim()}`);
    const path = `~/EndFroZen/SunCurved/scripts/${m.name}.sh`;
    ctx.log("ok", `[${m.name}] saved ${path} (chmod 700, no password inside)`);
    ctx.log("info", `run it in Terminal:  ${path}${!m.branch && m.version === "tag" ? " <tag>   e.g. v1.2.0" : ""}`);
  };
  // Preview what will actually run on the machine.
  q("[data-manual]").onclick = openManual;
  const openFlow = () => {
    if (flowOn()) return;
    if (shYaml !== null) showYaml();
    if (validate()) showFlow(true);
  };
  const openSh = () => {
    if (shYaml !== null) return;
    if (!validate()) return;
    showFlow(false);
    shYaml = ed.get();
    ed.set(compile(parseManifest(shYaml), { tag: "<chosen at deploy>", discard: [], sudoPassword: "********" }), "sh", true);
    layout();
  };
  // ----- Apply: the open one, or the picked ones as a queue. One at a time per machine. -----
  let busy = false;
  let names: string[] = []; // deployments in the list
  let running = new Set<string>(); // deployments whose run is still going on the machine
  let picked: string[] = []; // queue order = the order they were picked
  const qstate = new Map<string, "wait" | "run" | "ok" | "fail" | "skip">();
  const QTEXT = { wait: "waiting", run: "deploying…", ok: "ok (this queue)", fail: "failed (this queue)", skip: "not run" };
  const setBusy = (on: boolean) => {
    busy = on;
    q<HTMLButtonElement>("[data-apply]").disabled = on;
    paintQueue();
  };
  function togglePick(name: string) {
    if (busy) return;
    picked = picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name];
    qstate.clear();
    paintQueue();
  }
  function paintQueue() {
    root.querySelectorAll<HTMLElement>("[data-row]").forEach((row) => {
      const name = row.dataset.row!;
      const k = picked.indexOf(name);
      const b = row.querySelector<HTMLElement>("[data-pick]")!;
      b.textContent = k >= 0 ? String(k + 1) : "";
      b.setAttribute("aria-pressed", String(k >= 0));
      b.toggleAttribute("disabled", busy);
      row.classList.toggle("is-picked", k >= 0);
      const st = qstate.get(name);
      row.dataset.q = st ?? "";
      const sub = row.querySelector<HTMLElement>("[data-sub]")!;
      sub.dataset.orig ??= sub.textContent!;
      sub.textContent = st ? QTEXT[st] : sub.dataset.orig;
    });
    q("[data-list]").classList.toggle("has-picks", picked.length > 0);
    q("[data-qbar]").classList.toggle("hidden", !picked.length);
    q("[data-qcount]").textContent = `${picked.length} selected`;
    q("[data-qlabel]").textContent = busy ? "Running queue…" : `Apply ${picked.length} in order`;
    q<HTMLButtonElement>("[data-qapply]").disabled = busy || !picked.length;
    q<HTMLSelectElement>("[data-qfail]").disabled = busy;
  }
  const qfail = q<HTMLSelectElement>("[data-qfail]");
  qfail.value = localStorage.deployQueueFail === "skip" ? "skip" : "stop";
  qfail.onchange = () => (localStorage.deployQueueFail = qfail.value);
  q("[data-qclear]").onclick = () => {
    if (busy) return;
    picked = [];
    qstate.clear();
    paintQueue();
  };
  q("[data-qall]").onclick = () => {
    if (busy) return;
    picked = [...picked, ...names.filter((n) => !picked.includes(n))];
    qstate.clear();
    paintQueue();
  };

  /** Save without deploying; only metadata.name has to be valid, the rest may be unfinished. */
  const saveDraft = async () => {
    if (busy) return;
    if (shYaml !== null) showYaml();
    const text = ed.get(), name = draftName(text);
    if (!name) return ctx.log("err", "cannot save: YAML must parse and metadata.name must be set (lowercase letters, digits, '-')");
    const r = await remote(ctx, scripts.save(name, text)).catch((e) => ({ out: String(e), code: 1 }));
    if (r.code) return ctx.log("err", `[${name}] cannot save manifest: ${r.out.trim()}`);
    const done = validate();
    ctx.log(done ? "ok" : "warn", `[${name}] saved${done ? "" : " (unfinished, fix before Apply)"}`);
    setCurrent(name);
    refresh();
  };
  q("[data-dsave]").onclick = saveDraft;
  root.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") (e.preventDefault(), saveDraft());
  });

  q("[data-apply]").onclick = async () => {
    if (busy) return;
    if (shYaml !== null) showYaml();
    if (!validate()) return;
    const name = parseManifest(ed.get()).name;
    setCurrent(name);
    const s = sink(name);
    showFlow(true); // watch the steps light up while it runs
    setBusy(true);
    try {
      const p = await prepareDeploy(ctx, ed.get(), true);
      if (p) await runDeploy(ctx, p, s);
    } finally {
      setBusy(false);
    }
    setCurrent(parseManifest(ed.get()).name);
    refresh();
  };

  /** Asks about every picked deployment first (tag, local changes), then runs them one after another. */
  q("[data-qapply]").onclick = async () => {
    if (busy || !picked.length) return;
    const queue = [...picked];
    const stopOnFail = qfail.value === "stop";
    qstate.clear();
    queue.forEach((n) => qstate.set(n, "wait"));
    setBusy(true);
    ctx.log("info", `queue: ${queue.join(" → ")}  (on failure: ${stopOnFail ? "stop" : "skip to next"})`);
    const ready: Prepared[] = [];
    let ok = 0, failed = 0, lost = false;
    try {
      for (const [k, name] of queue.entries()) {
        // the open one: what's in the editor (saved first, like Apply); the others: as saved on the machine
        const open = name === current && shYaml === null;
        const text = open ? ed.get() : (await remote(ctx, scripts.read(name))).out;
        const p = await prepareDeploy(ctx, text, open, `${k + 1}/${queue.length}`);
        if (p) ready.push(p);
        else qstate.set(name, "skip");
        paintQueue();
      }
      // The whole queue starts on the machine now, each one waiting for the one before, so it carries on
      // if this connection drops. Then we just watch them in order.
      const launched: string[] = [];
      for (const p of ready) {
        if (await launchDeploy(ctx, p, launched[launched.length - 1], stopOnFail)) launched.push(p.m.name);
        else {
          qstate.set(p.m.name, "fail");
          failed++;
          if (stopOnFail) break;
        }
      }
      for (const name of launched) {
        qstate.set(name, "run");
        paintQueue();
        const s = sink(name);
        if (name === current) showFlow(true);
        const code = await followDeploy(ctx, name, s);
        if (code === null) { lost = true; break; } // connection lost: the rest keeps going on the machine
        qstate.set(name, code === 0 ? "ok" : code === QUEUE_SKIPPED ? "skip" : "fail");
        if (code === 0) ok++;
        else if (code !== QUEUE_SKIPPED) failed++;
        paintQueue();
      }
    } catch (e) {
      ctx.log("err", `queue: ${e}`);
    } finally {
      const notRun = queue.length - ok - failed;
      if (lost) ctx.log("warn", "queue: still running on the machine; reconnect and open a deployment to watch it");
      else ctx.log(failed ? "err" : "ok", `queue done: ${ok} ok, ${failed} failed${notRun ? `, ${notRun} not run` : ""}`);
      if (!lost) queue.forEach((n) => qstate.get(n) === "wait" && qstate.set(n, "skip"));
      setBusy(false);
      await refresh(); // fresh states from the machine; the queue result stays on the rows until the picks change
    }
  };

  q("[data-del]").onclick = async () => {
    const b = q("[data-del]");
    if (!b.dataset.armed) {
      b.dataset.armed = "1";
      q("[data-deltext]").textContent = "Click again to confirm delete";
      return;
    }
    closeMore();
    if (!current) return;
    const r = await remote(ctx, scripts.remove(current)).catch((e) => ({ out: String(e), code: 1 }));
    ctx.log(r.code ? "err" : "ok", `[${current}] ${r.out.trim()}`);
    await select(null);
    refresh();
  };

  return () => {
    if (!opened) {
      opened = true;
      select(null);
    }
    refresh();
  };
}

// ----- the "are you sure" step: pick a tag, confirm discarding local changes -----

export type RunChoice = { tag: string; discard: string[] };
export let runResolve: ((c: RunChoice | null) => void) | null = null;

export function askRun(m: Manifest, tags: string[], dirty: Map<string, string[]>, label = ""): Promise<RunChoice | null> {
  $("#run-title").textContent = `${label ? `[${label}] ` : ""}Deploy ${m.name}${m.branch ? ` (git pull ${m.branch})` : ""}`;
  const pickTag = !m.branch && m.version === "tag";
  $("#run-tag-wrap").classList.toggle("hidden", !pickTag);
  $<HTMLSelectElement>("#run-tag").innerHTML = (pickTag ? tags : [m.branch ?? m.version])
    .map((t, i) => `<option value="${esc(t)}">${esc(t)}${i === 0 && pickTag ? "  (latest)" : ""}</option>`)
    .join("");
  $("#run-dirty").innerHTML = m.targets
    .filter((t) => dirty.has(t.name))
    .map((t) => {
      const files = `<pre class="mt-2 max-h-32 overflow-auto font-mono text-[11px] text-zinc-400">${esc(dirty.get(t.name)!.join("\n"))}</pre>`;
      const head = `<p class="font-medium">${esc(t.name)}: working tree has local changes</p>`;
      if (t.dirty === "ask")
        return `<div class="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-400">${head}${files}
          <label class="mt-2 flex items-center gap-2 text-zinc-200"><input type="checkbox" data-discard="${esc(t.name)}" class="accent-amber-500" />
          Discard these changes (git reset --hard + git clean -fd)</label></div>`;
      const note = t.dirty === "discard" ? "will be discarded (dirty: discard)" : "deploy will stop here (dirty: fail)";
      return `<div class="rounded-lg border border-zinc-800 p-3 text-sm text-zinc-400">${head}${files}<p class="mt-2 text-xs">${note}</p></div>`;
    })
    .join("");
  const boxes = [...document.querySelectorAll<HTMLInputElement>("#run-dirty [data-discard]")];
  const sync = () => $<HTMLButtonElement>("#run-go").toggleAttribute("disabled", boxes.some((b) => !b.checked));
  boxes.forEach((b) => (b.onchange = sync));
  sync();
  $<HTMLDialogElement>("#run").showModal();
  return new Promise((res) => (runResolve = res));
}

export function wireRunDialog() {
  const dlg = $<HTMLDialogElement>("#run");
  const done = (c: RunChoice | null) => {
    dlg.close();
    runResolve?.(c);
    runResolve = null;
  };
  $("#run-cancel").onclick = () => done(null);
  dlg.addEventListener("cancel", (e) => (e.preventDefault(), done(null)));
  $<HTMLFormElement>("#run-form").onsubmit = (e) => {
    e.preventDefault();
    const discard = [...document.querySelectorAll<HTMLInputElement>("#run-dirty [data-discard]")].map((b) => b.dataset.discard!);
    done({ tag: $<HTMLSelectElement>("#run-tag").value, discard });
  };
}

export type FlowSink = { step(title?: string): void; end(ok: boolean): void };
/** A deployment ready to run: what was answered in the "are you sure" dialog. */
export type Prepared = { m: Manifest; choice: RunChoice };

/** Apply, part 1: save manifest (`save`) -> precheck -> ask. null = cancelled or a problem (already logged).
 *  `label` (e.g. "2/3") shows in the dialog when several deployments are applied in a row. */
export async function prepareDeploy(ctx: DeployCtx, text: string, save: boolean, label = ""): Promise<Prepared | null> {
  let m: Manifest;
  try {
    m = parseManifest(text);
  } catch (e) {
    ctx.log("err", `${(e as Error).message}`);
    return null;
  }
  const tag = `[${m.name}]`;
  try {
    if (save) {
      const saved = await remote(ctx, scripts.save(m.name, text));
      if (saved.code) return (ctx.log("err", `${tag} cannot save manifest: ${saved.out.trim()}`), null);
      ctx.log("info", `${tag} manifest saved`);
    }
    ctx.log("info", `${tag} checking ${m.version === "tag" && !m.branch ? "tags and " : ""}working trees…`);
    const pre = await remote(ctx, SHELL, scripts.precheck(m));
    const tags: string[] = [];
    const dirty = new Map<string, string[]>();
    let cur: string[] | null = null;
    for (const line of pre.out.split("\n")) {
      if (line.startsWith("tag ")) tags.push(line.slice(4).trim());
      else if (line.startsWith("dirty ")) dirty.set(line.slice(6).trim(), (cur = []));
      else if (line.startsWith("  ") && cur) cur.push(line.slice(2));
    }
    tags.reverse(); // newest first
    if (m.version === "tag" && !m.branch && !tags.length) return (ctx.log("err", `${tag} no tags found\n${pre.out.trim()}`), null);

    const choice = await askRun(m, tags, dirty, label);
    if (!choice) return (ctx.log("warn", `${tag} cancelled`), null);
    return { m, choice };
  } catch (e) {
    ctx.log("err", `${tag} ${e}`);
    return null;
  }
}

/** Apply, part 2: start on the machine, then watch it. true = deployed. */
export async function runDeploy(ctx: DeployCtx, p: Prepared, flow?: FlowSink): Promise<boolean> {
  if (!(await launchDeploy(ctx, p))) return (flow?.end(false), false);
  return (await followDeploy(ctx, p.m.name, flow)) === 0;
}

/** Compiles and starts a deploy on the machine, detached from this connection (`after`: queued behind
 *  that deployment's run). true = started. */
export async function launchDeploy(ctx: DeployCtx, { m, choice }: Prepared, after?: string, stopOnFail = true): Promise<boolean> {
  const tag = `[${m.name}]`;
  try {
    let sudoPassword: string | undefined;
    if (m.sudo === "login-password") {
      sudoPassword = await invoke<string>("get_secret", { id: ctx.connId });
      if (!sudoPassword) return (ctx.log("err", `${tag} sudo needs the saved login password; set it with the edit button`), false);
    }
    const script = compile(m, { ...choice, sudoPassword });

    ctx.log("info", `${tag} ${after ? `queued after ${after}` : "deploying"} ${choice.tag}…`);
    // runs on the machine on its own: a dropped connection doesn't stop it, and followDeploy can re-attach
    const r = await remote(ctx, scripts.launch(m.name, after, stopOnFail), script);
    if (r.code) return (ctx.log("err", `${tag} cannot start: ${r.out.trim()}`), false);
    return true;
  } catch (e) {
    ctx.log("err", `${tag} ${e}`);
    return false;
  }
}

/** Streams a deploy's log on the machine from its first line until it ends (works for one started
 *  earlier, e.g. before the connection dropped). Returns its exit code (0 = deployed,
 *  QUEUE_SKIPPED = not run), or null when the connection was lost while watching. */
export async function followDeploy(ctx: DeployCtx, name: string, flow?: FlowSink): Promise<number | null> {
  const tag = `[${name}]`;
  const decoder = new TextDecoder();
  let partial = "";
  const emit = (line: string) => {
    if (line.startsWith("==> ")) flow?.step(line.slice(4));
    ctx.log(line.startsWith("==> ") ? "step" : line.startsWith("!! ") ? "err" : line.startsWith(LOG_MARK) ? "note" : "info", line);
  };
  const un = await listen<number[]>(`exec-data-${ctx.sid}`, (e) => {
    const text = decoder.decode(new Uint8Array(e.payload), { stream: true }).split(HEARTBEAT).join("");
    const lines = (partial + text).split(/\r?\n/);
    partial = lines.pop()!;
    lines.filter((l) => l.trim()).forEach(emit);
  });
  try {
    // heartbeat every 10s, so 45s of silence = the link is gone
    const r = await remote(ctx, scripts.follow(name), undefined, true, 45_000);
    if (partial.trim()) emit(partial);
    flow?.end(!r.code);
    const why = r.code === FOLLOW_LOST ? "stopped without finishing (killed or the machine restarted)" : `exit ${r.code}`;
    if (r.code === QUEUE_SKIPPED) ctx.log("warn", `${tag} not run (the one before it in the queue failed)`);
    else ctx.log(r.code ? "err" : "ok", r.code ? `${tag} deploy failed (${why})` : `${tag} deployed`);
    return r.code;
  } catch (e) {
    ctx.log("warn", `${tag} lost the connection while watching (${e}). It keeps running on the machine (and so does the rest of its queue): reconnect and open ${name} to watch it again.`);
    return null;
  } finally {
    un();
  }
}

// ----- folder / file picker on the machine (used by the easy deploy form) -----

export const homes = new Map<number, string>(); // sid -> $HOME, to give paths back as ~/...

export function pickRemote(sid: number, kind: "dir" | "file", start: string): Promise<string | null> {
  const dlg = $<HTMLDialogElement>("#picker");
  const list = $("#pick-list");
  const input = $<HTMLInputElement>("#pick-path");
  const run = (path: string) => invoke<ExecOut>("remote_exec", { sid, command: listScript(path) }).catch((e) => ({ out: String(e), code: 1 }));
  const tilde = (abs: string) => {
    const h = homes.get(sid);
    return h && (abs === h || abs.startsWith(h + "/")) ? "~" + abs.slice(h.length) : abs;
  };
  let cur = "/";
  let gen = 0;

  return new Promise((resolve) => {
    const done = (v: string | null) => {
      gen++;
      dlg.close();
      resolve(v);
    };
    async function go(path: string, fallback = true) {
      const me = ++gen;
      list.innerHTML = `<p class="px-3 py-2 text-xs text-zinc-500">Loading…</p>`;
      const r = await run(path);
      if (me !== gen) return;
      if (!r.out.startsWith("/")) {
        if (fallback) return go("~", false); // start path missing: begin at home
        list.innerHTML = `<p class="px-3 py-2 font-mono text-xs text-red-400">${esc(r.out.trim() || `exit ${r.code}`)}</p>`;
        return;
      }
      const { path: abs, entries } = parseListing(r.out);
      cur = abs;
      input.value = tilde(abs);
      list.innerHTML = entries.length
        ? entries
            .map((e, i) => {
              const off = kind === "dir" && !e.dir;
              return `<button data-pi="${i}" ${off ? "disabled" : ""} class="flex w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left text-sm enabled:hover:bg-zinc-800 disabled:opacity-35 ${e.name.startsWith(".") ? "opacity-60" : ""}">
                ${appArt(e.dir ? "folder" : "file", "h-6 w-6", fileColor(e.name))}<span class="truncate">${esc(e.name)}</span></button>`;
            })
            .join("")
        : `<p class="px-3 py-6 text-center text-xs text-zinc-500">Empty folder</p>`;
      list.querySelectorAll<HTMLElement>("[data-pi]").forEach((b) => {
        const e = entries[+b.dataset.pi!];
        b.onclick = () => (e.dir ? go(joinPath(cur, e.name)) : done(tilde(joinPath(cur, e.name))));
      });
    }

    $("#pick-title").textContent = kind === "dir" ? "Choose a folder" : "Choose a file";
    $("#pick-ok").classList.toggle("hidden", kind !== "dir");
    $("#pick-ok").onclick = () => done(tilde(cur));
    $("#pick-cancel").onclick = () => done(null);
    $("#pick-up").onclick = () => go(parentOf(cur));
    $<HTMLFormElement>("#pick-bar").onsubmit = (e) => (e.preventDefault(), go(input.value.trim() || "~"));
    dlg.oncancel = (e) => (e.preventDefault(), done(null));
    dlg.showModal();
    const home = homes.has(sid) ? Promise.resolve() : run("~").then((r) => void (r.out.startsWith("/") && homes.set(sid, r.out.split("\n")[0])));
    home.then(() => go(start || "~"));
  });
}

/** Our own yes/no dialog (no native confirm). Resolves true on the OK button. */