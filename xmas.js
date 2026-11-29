/* Undertow Christmas mode (Update 5) for the web apps. Self-contained: colours, snowfall, string lights and a small switch.
   Off / On / Auto in December. Stored in localStorage "undertow_xmas". Snow is off for prefers-reduced-motion. */
(() => {
  "use strict";
  const KEY = "undertow_xmas";
  const root = document.documentElement;
  const get = () => { try { return localStorage.getItem(KEY) || "off"; } catch { return "off"; } };
  const set = (v) => { try { localStorage.setItem(KEY, v); } catch {} apply(); };
  const isOn = () => { const m = get(); return m === "on" || (m === "auto" && new Date().getMonth() === 11); };
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const L = `--bg:#fbf8f5!important;--surface:#fff!important;--surface2:#f6f2ef!important;--surface3:#ebe7e4!important;--line:#dac5c1!important;--text:#1d1b1a!important;--muted:#504443!important;--primary:#c62828!important;--vivid:#c62828!important;--deep:#7f1d1d!important;--light:#1b6b3a!important;--on-vivid:#fff!important;--danger:#ba1a1a!important;
--on-primary:#fff!important;--primary-container:#ffdad6!important;--on-primary-container:#3b0907!important;--secondary-container:#b7f2c4!important;--on-secondary-container:#00210c!important;--tertiary:#7a5c00!important;--tertiary-container:#ffe08a!important;--on-tertiary-container:#261a00!important;--on-surface:#1d1b1a!important;--on-surface-variant:#504443!important;--outline:#837370!important;--outline-variant:#dac5c1!important;--sc-lowest:#fff!important;--sc-low:#f6f2ef!important;--sc:#f1edea!important;--sc-high:#ebe7e4!important;--sc-highest:#e5e1de!important;--sea-a:#c62828!important;--sea-b:#1b6b3a!important;--sea-c:#c9a227!important;`;
  const D = `--bg:#0e1a14!important;--surface:#132019!important;--surface2:#172620!important;--surface3:#21302a!important;--line:#3b4a41!important;--text:#e2eae3!important;--muted:#bfcac1!important;--primary:#ff9a91!important;--vivid:#c62828!important;--deep:#7f1d1d!important;--light:#7dd494!important;--on-vivid:#fff!important;--danger:#ffb4ab!important;
--on-primary:#5c0a0c!important;--primary-container:#9a1b21!important;--on-primary-container:#ffdad6!important;--secondary-container:#0f5130!important;--on-secondary-container:#b7f2c4!important;--tertiary:#f2c65e!important;--tertiary-container:#5c4400!important;--on-tertiary-container:#ffe08a!important;--on-surface:#e2eae3!important;--on-surface-variant:#bfcac1!important;--outline:#89948c!important;--outline-variant:#3b4a41!important;--sc-lowest:#08120d!important;--sc-low:#132019!important;--sc:#172620!important;--sc-high:#21302a!important;--sc-highest:#2b3a34!important;--sea-a:#c62828!important;--sea-b:#7dd494!important;--sea-c:#f2c65e!important;`;
  const css = `
:root[data-xmas="1"]{${L}}
@media (prefers-color-scheme: dark){:root[data-xmas="1"]:not([data-theme="light"]){${D}}}
:root[data-xmas="1"][data-theme="dark"]{${D}}
#xmas-snow{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000}
#xmas-lights{position:fixed;left:0;right:0;top:0;height:22px;pointer-events:none;z-index:2147483000}
#xmas-lights i{position:absolute;top:4px;width:7px;height:9px;border-radius:50% 50% 50% 50%/40% 40% 60% 60%;animation:xmas-tw 2.6s ease-in-out infinite;box-shadow:0 0 8px 2px currentColor}
#xmas-lights::before{content:"";position:absolute;left:0;right:0;top:3px;height:1px;background:rgba(128,128,128,.5)}
@keyframes xmas-tw{0%,100%{opacity:.35}50%{opacity:1}}
@media (prefers-reduced-motion: reduce){#xmas-lights i{animation:none;opacity:.8}}
#xmas-btn{position:fixed;left:10px;bottom:10px;z-index:2147483001;width:34px;height:34px;border-radius:50%;border:1px solid rgba(128,128,128,.4);background:rgba(20,30,25,.6);color:#fff;display:grid;place-items:center;cursor:pointer;backdrop-filter:blur(8px);padding:0}
#xmas-menu{position:fixed;left:10px;bottom:50px;z-index:2147483001;background:#fff;color:#1d1b1a;border-radius:14px;padding:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);font:13px system-ui,sans-serif;display:none;min-width:170px}
#xmas-menu b{display:block;margin-bottom:6px}
#xmas-menu button{display:block;width:100%;text-align:left;border:0;background:transparent;padding:7px 8px;border-radius:8px;font:inherit;color:inherit;cursor:pointer}
#xmas-menu button[aria-pressed="true"]{background:#ffdad6;font-weight:600}
@media (prefers-color-scheme: dark){#xmas-menu{background:#172620;color:#e2eae3}#xmas-menu button[aria-pressed="true"]{background:#9a1b21;color:#ffdad6}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  let snow = null, raf = 0, lights = null;
  function startSnow() {
    if (snow || reduce()) return;
    snow = document.createElement("canvas"); snow.id = "xmas-snow"; document.body.appendChild(snow);
    const ctx = snow.getContext("2d"); const N = 36;
    const f = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), r: .8 + Math.random() * 1.8, s: .025 + Math.random() * .05, p: Math.random() * 6.28 }));
    let last = 0;
    const fit = () => { snow.width = innerWidth; snow.height = innerHeight; };
    fit(); addEventListener("resize", fit);
    const light = () => getComputedStyle(root).getPropertyValue("--bg").trim().replace("#", "").toLowerCase().startsWith("f");
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || t - last < 40) return;
      const dt = (t - last) / 1000; last = t;
      ctx.clearRect(0, 0, snow.width, snow.height);
      ctx.fillStyle = light() ? "rgba(150,175,205,.7)" : "rgba(255,255,255,.8)";
      for (const p of f) {
        p.y += p.s * Math.min(dt, .1); p.p += dt * .8;
        if (p.y > 1.04) { p.y = -.04; p.x = Math.random(); }
        ctx.beginPath(); ctx.arc((p.x + Math.sin(p.p) * .012) * snow.width, p.y * snow.height, p.r, 0, 6.283); ctx.fill();
      }
    };
    raf = requestAnimationFrame(tick);
  }
  function stopSnow() { cancelAnimationFrame(raf); snow?.remove(); snow = null; }
  function startLights() {
    if (lights) return;
    lights = document.createElement("div"); lights.id = "xmas-lights";
    const cols = ["#ff5a5f", "#5fd38d", "#ffd166", "#7cc8ff"]; const n = Math.max(8, Math.floor(innerWidth / 34));
    for (let i = 0; i < n; i++) { const b = document.createElement("i"); b.style.left = (i + .5) / n * 100 + "%"; b.style.background = b.style.color = cols[i % 4]; b.style.animationDelay = (i * 0.37 % 2.6) + "s"; b.style.top = (3 + Math.sin(i / n * Math.PI * 4) ** 2 * 3) + "px"; lights.appendChild(b); }
    document.body.appendChild(lights);
  }
  function stopLights() { lights?.remove(); lights = null; }
  function apply() {
    const on = isOn();
    if (on) root.setAttribute("data-xmas", "1"); else root.removeAttribute("data-xmas");
    if (on) { startSnow(); startLights(); } else { stopSnow(); stopLights(); }
    document.querySelectorAll("#xmas-menu button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === get())));
    const mc = document.querySelector('meta[name="theme-color"]'); if (mc && on && !mc.dataset.orig) { mc.dataset.orig = mc.content; }
  }
  function ui() {
    const btn = document.createElement("button"); btn.id = "xmas-btn"; btn.type = "button"; btn.setAttribute("aria-label", "Christmas mode");
    btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/></svg>';
    const menu = document.createElement("div"); menu.id = "xmas-menu";
    menu.innerHTML = '<b>Christmas</b><button data-m="off">Off</button><button data-m="on">On</button><button data-m="auto">Auto in December</button>';
    btn.onclick = () => { menu.style.display = menu.style.display === "block" ? "none" : "block"; };
    menu.addEventListener("click", (e) => { const m = e.target.closest("button")?.dataset.m; if (m) { set(m); menu.style.display = "none"; } });
    document.body.append(btn, menu);
  }
  const go = () => { ui(); apply(); };
  if (document.body) go(); else addEventListener("DOMContentLoaded", go);
  addEventListener("visibilitychange", () => { if (!document.hidden && isOn()) apply(); });
  window.UndertowXmas = { get, set, isOn };
})();
