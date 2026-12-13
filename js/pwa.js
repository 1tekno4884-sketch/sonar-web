// Home-screen app support (iPhone "Add to Home Screen", Android/Chrome install), shared by Sonar web and Ripple web.
//  · registers sw.js and shows a "New version" prompt when an update is waiting (tap → reload into it)
//  · html.standalone / html.ios / html.kb-open classes, --app-h / --vv-top from visualViewport (iOS keyboard)
//  · an install sheet: on iPhone Safari the Share → Add to Home Screen steps, on Android/desktop Chrome the real prompt
// No dependencies; the sheet brings its own CSS (it uses the app's colour variables when they exist).

const ua = navigator.userAgent || "";
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/.test(ua);
const inAppBrowser = /FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Snapchat|GSA\//.test(ua);
const iosOtherBrowser = isIOS && /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
export const isStandalone = () => !!(navigator.standalone || matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches);

let opts = { app: "App", toast: null, icon: "icons/apple-touch-icon.png", sw: "sw.js" };
let deferred = null;           // beforeinstallprompt event (Android / desktop Chrome)
const DISMISS_KEY = "pwa_install_dismissed";

export function initPwa(o = {}) {
  opts = { ...opts, ...o };
  const root = document.documentElement;
  root.classList.toggle("ios", isIOS);
  root.classList.toggle("android", isAndroid);
  const setStandalone = () => root.classList.toggle("standalone", isStandalone());
  setStandalone();
  matchMedia("(display-mode: standalone)").addEventListener?.("change", setStandalone);
  injectCss();
  fitViewport();
  registerSw();
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; maybeNudge(); });
  addEventListener("appinstalled", () => { deferred = null; hideNudge(); try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 3650 * 864e5)); } catch {} });
  // ?install=1 (the Undertow Studio "Use on iPhone" link) opens the sheet straight away
  const q = new URLSearchParams(location.search);
  if (q.has("install")) {
    q.delete("install");
    history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
    if (!isStandalone()) setTimeout(showInstallSheet, 400);
  } else setTimeout(maybeNudge, 4000);
}

// ------------------------------------------------------------------ viewport + keyboard (iOS)
// iOS doesn't shrink the layout viewport for the keyboard; it scrolls the page instead, which pushes the header off
// screen. We pin the app to the visual viewport: --app-h is the visible height, --vv-top its offset.
function fitViewport() {
  const vv = window.visualViewport;
  const root = document.documentElement;
  const apply = () => {
    const hgt = vv ? vv.height : innerHeight;
    root.style.setProperty("--app-h", `${Math.round(hgt)}px`);
    root.style.setProperty("--vv-top", `${Math.round(vv ? vv.offsetTop : 0)}px`);
    const kb = !!vv && innerHeight - hgt > 120 && isEditable(document.activeElement);
    root.classList.toggle("kb-open", kb);
    if (isIOS && kb && (scrollY || document.scrollingElement?.scrollTop)) scrollTo(0, 0);
  };
  vv?.addEventListener("resize", apply);
  vv?.addEventListener("scroll", apply);
  addEventListener("resize", apply);
  addEventListener("orientationchange", () => setTimeout(apply, 300));
  document.addEventListener("focusin", () => setTimeout(apply, 50));
  document.addEventListener("focusout", () => setTimeout(apply, 50));
  apply();
}
const isEditable = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && !/^(checkbox|radio|button|submit|range|color|file)$/.test(el.type || "");

// ------------------------------------------------------------------ service worker + "new version" prompt
let reloading = false, wantReload = false;   // reload only after the person tapped Refresh (not on the first install's claim)
function registerSw() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloading || !wantReload) return; reloading = true; location.reload(); });
  addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register(opts.sw, { updateViaCache: "none" });
      const hadController = !!navigator.serviceWorker.controller;
      const watch = (w) => w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) updatePrompt(reg); });
      if (reg.waiting && hadController) updatePrompt(reg);
      watch(reg.installing);
      reg.addEventListener("updatefound", () => watch(reg.installing));
      // look for updates when the app comes back to the front (home-screen apps can stay open for days)
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
      setInterval(() => reg.update().catch(() => {}), 30 * 60e3);
    } catch {}
  });
}
function updatePrompt(reg) {
  if (document.getElementById("pwa-update")) return;
  const bar = el("div", { id: "pwa-update", class: "pwa-update", role: "status" },
    el("span", {}, `A new version of ${opts.app} is ready.`),
    el("button", { type: "button", onclick: () => { bar.remove(); wantReload = true; (reg.waiting || reg.installing)?.postMessage({ type: "SKIP_WAITING" }); setTimeout(() => location.reload(), 1500); } }, "Refresh"),
    el("button", { type: "button", class: "x", "aria-label": "Later", onclick: () => bar.remove() }, "✕"));
  document.body.append(bar);
}

// ------------------------------------------------------------------ install nudge + sheet
export const canInstall = () => !isStandalone() && (isIOS || !!deferred);
function nudgeAllowed() {
  if (isStandalone() || !(isIOS || deferred)) return false;
  if (!matchMedia("(max-width: 900px)").matches && !deferred) return false;
  try { if (Number(localStorage.getItem(DISMISS_KEY) || 0) > Date.now()) return false; } catch {}
  return true;
}
function maybeNudge() {
  if (!nudgeAllowed() || document.getElementById("pwa-nudge")) return;
  const n = el("div", { id: "pwa-nudge", class: "pwa-nudge", role: "region", "aria-label": `Get the ${opts.app} app` },
    el("img", { src: opts.icon, alt: "", width: 40, height: 40 }),
    el("div", { class: "t" }, el("b", {}, `Get ${opts.app} on your home screen`), el("span", {}, "Opens full screen, like a real app")),
    el("button", { type: "button", onclick: () => { hideNudge(); showInstallSheet(); } }, isIOS ? "How" : "Install"),
    el("button", { type: "button", class: "x", "aria-label": "Not now", onclick: () => { hideNudge(); try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 14 * 864e5)); } catch {} } }, "✕"));
  document.body.append(n);
}
function hideNudge() { document.getElementById("pwa-nudge")?.remove(); }

export async function showInstallSheet() {
  if (isStandalone()) { opts.toast?.(`${opts.app} is already on your home screen`); return; }
  if (deferred) {
    const e = deferred; deferred = null;
    try { e.prompt(); const r = await e.userChoice; if (r?.outcome === "accepted") opts.toast?.(`${opts.app} installed`); } catch {}
    return;
  }
  document.getElementById("pwa-sheet")?.remove();
  const close = () => { wrap.classList.remove("in"); setTimeout(() => wrap.remove(), 220); };
  let steps;
  if (isIOS && inAppBrowser) {
    steps = [stepEl("1", "Open this page in Safari first", "This app's browser can't add apps. Tap ··· or the compass, then Open in Safari."),
      stepEl("2", "Then tap Share and Add to Home Screen", "")];
  } else if (isIOS) {
    steps = [
      stepEl(SHARE_SVG, "Tap the Share button", iosOtherBrowser ? "In Chrome it's at the top right, next to the address bar." : "It's in Safari's toolbar: at the bottom of the screen (on iPad, at the top)."),
      stepEl(ADD_SVG, "Tap “Add to Home Screen”", "Scroll down the list if you don't see it. Leave “Open as Web App” on."),
      stepEl(CHECK_SVG, "Tap “Add”", `Then open ${opts.app} from your Home Screen. It runs full screen, with its own icon.`),
    ];
  } else if (isAndroid) {
    steps = [stepEl("⋮", "Open the browser menu", "The three dots at the top right."), stepEl(ADD_SVG, "Tap “Install app” or “Add to Home screen”", ""), stepEl(CHECK_SVG, `Open ${opts.app} from your home screen`, "")];
  } else {
    steps = [stepEl(ADD_SVG, "Use your browser's Install button", "In Chrome or Edge it's in the address bar. On an iPhone, open this page in Safari and tap Share → Add to Home Screen.")];
  }
  const wrap = el("div", { id: "pwa-sheet", class: "pwa-sheet-wrap", onclick: (e) => { if (e.target === wrap) close(); } },
    el("div", { class: "pwa-sheet", role: "dialog", "aria-modal": "true", "aria-label": `Add ${opts.app} to your Home Screen` },
      el("div", { class: "grab", "aria-hidden": "true" }),
      el("div", { class: "head" }, el("img", { src: opts.icon, alt: "", width: 64, height: 64 }),
        el("div", {}, el("h2", {}, `Add ${opts.app} to your Home Screen`), el("p", {}, "Free · no App Store needed · Made by Brayden"))),
      el("ol", { class: "steps" }, steps),
      el("button", { type: "button", class: "done", onclick: close }, "Got it")));
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("in"));
}
function stepEl(ic, title, sub) {
  const i = el("span", { class: "ic" }); if (typeof ic === "string" && ic.startsWith("<svg")) i.innerHTML = ic; else i.textContent = ic;   // icons below are constants
  return el("li", {}, i, el("div", {}, el("b", {}, title), sub ? el("span", {}, sub) : null));
}
const SHARE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
const ADD_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "class") e.className = v; else e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}

function injectCss() {
  if (document.getElementById("pwa-css")) return;
  const s = document.createElement("style"); s.id = "pwa-css";
  s.textContent = `
.pwa-nudge,.pwa-update{position:fixed;z-index:90;left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right));display:flex;align-items:center;gap:10px;padding:10px 10px 10px 12px;border-radius:20px;background:var(--surface3,#1b2c44);color:var(--text,#fff);box-shadow:0 10px 30px rgba(0,0,0,.35);font:14px/1.35 Inter,system-ui,sans-serif;-webkit-user-select:none;user-select:none;animation:pwa-up .25s ease-out}
.pwa-nudge{bottom:calc(84px + env(safe-area-inset-bottom))}
.pwa-update{top:calc(10px + env(safe-area-inset-top));max-width:520px;margin:0 auto}
.pwa-nudge img{border-radius:10px;flex:none}
.pwa-nudge .t{flex:1;min-width:0;display:grid}.pwa-nudge .t span{color:var(--muted,#a9b8cf);font-size:12.5px}
.pwa-update span{flex:1}
.pwa-nudge button,.pwa-update button{border:0;border-radius:999px;padding:.5em 1em;background:var(--vivid,#1e88a8);color:#fff;font:600 14px Inter,system-ui,sans-serif;cursor:pointer}
.pwa-nudge button.x,.pwa-update button.x{background:transparent;color:var(--muted,#a9b8cf);padding:.4em .6em}
.pwa-sheet-wrap{position:fixed;inset:0;z-index:95;background:rgba(0,0,0,0);display:flex;align-items:flex-end;justify-content:center;transition:background .2s}
.pwa-sheet-wrap.in{background:rgba(0,0,0,.5)}
.pwa-sheet{width:min(520px,100%);background:var(--surface,#0f1d33);color:var(--text,#fff);border-radius:28px 28px 0 0;padding:10px 22px calc(22px + env(safe-area-inset-bottom));transform:translateY(100%);transition:transform .22s cubic-bezier(.2,.8,.2,1);font:15px/1.45 Inter,system-ui,sans-serif;-webkit-user-select:none;user-select:none;max-height:90vh;overflow:auto}
.pwa-sheet-wrap.in .pwa-sheet{transform:none}
@media (min-width:700px){.pwa-sheet-wrap{align-items:center}.pwa-sheet{border-radius:28px}}
.pwa-sheet .grab{width:40px;height:5px;border-radius:3px;background:var(--line,#33445f);margin:0 auto 14px}
.pwa-sheet .head{display:flex;gap:14px;align-items:center;margin-bottom:8px}.pwa-sheet .head img{border-radius:15px;flex:none}
.pwa-sheet h2{margin:0;font-size:19px;line-height:1.25}.pwa-sheet .head p{margin:2px 0 0;color:var(--muted,#a9b8cf);font-size:13px}
.pwa-sheet .steps{list-style:none;margin:14px 0;padding:0;display:grid;gap:10px}
.pwa-sheet .steps li{display:flex;gap:14px;align-items:center;background:var(--surface2,#16263f);border-radius:18px;padding:12px 14px}
.pwa-sheet .steps .ic{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--surface3,#1f3352);color:var(--primary,#4fd1e8);font-weight:800;font-size:18px}
.pwa-sheet .steps b{display:block}.pwa-sheet .steps span{color:var(--muted,#a9b8cf);font-size:13.5px}
.pwa-sheet .done{width:100%;border:0;border-radius:999px;padding:.8em;background:var(--vivid,#1e88a8);color:#fff;font:700 16px Inter,system-ui,sans-serif;cursor:pointer}
@keyframes pwa-up{from{transform:translateY(16px);opacity:0}}
@media (prefers-reduced-motion:reduce){.pwa-nudge,.pwa-update{animation:none}.pwa-sheet,.pwa-sheet-wrap{transition:none}}`;
  document.head.append(s);
}
