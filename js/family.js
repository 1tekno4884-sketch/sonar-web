// Family mode on the web (Ripple Worker /v1/family*, docs/family/API.md in the Ripple repo).
//  · Managed accounts (Sonar Kids / Sonar Family people): a simpler app. Only the people the manager allows, no
//    discovery, channels or games. The server enforces all of it; hiding things here is only to keep the app simple.
//  · The manager (owner): a Family screen to pick accounts, turn family mode on/off and choose each member's contacts
//    and features. There is no way to read a member's messages; that's on purpose and server-side.
import { get, post, patch, del, items } from "./api.js";
import { h, icon, toast, errText, modal, confirmBox, avatar, enc, ago } from "./dom.js";
import { state, emit } from "./state.js";
import { mainEmpty, backBtn } from "./layout.js";
import { onLine } from "./line.js";
import { pickPeople } from "./chats.js";

export const FEATURES = [
  ["chat", "Messages", "Send and get messages"],
  ["calls", "Voice calls", "Call and be called"],
  ["video", "Video calls", "Video in calls"],
  ["media", "Photos and videos", "Send pictures and clips"],
  ["files", "Files", "Send documents"],
  ["stickers", "Stickers", ""],
  ["gifs", "GIFs", ""],
  ["voiceNotes", "Voice notes", ""],
  ["snaps", "Snaps", "Disappearing photos"],
  ["groups", "Groups", "Group chats (everyone in them must be allowed)"],
  ["games", "Games", "Game invites in chats"],
];
const KIND = { kid: "Kid", family: "Family" };
const JOIN_BASE = location.origin + location.pathname.replace(/[^/]*$/, "");
export const joinLink = (kind) => `${JOIN_BASE}#/family/join/${kind}`;

/** state.family: null (normal) · {managed:true, …} · {manager:true} · {invite:{…}} */
export const isManaged = () => !!state.family?.managed;
export const isManager = () => !isManaged() && !!(state.owner || state.family?.manager === true);
export const feature = (k) => !isManaged() || state.family.features?.[k] !== false;

export async function loadFamily() {
  try { state.family = await get("/v1/me/family"); }
  catch { state.family = state.family || null; }
  applyMode();
  return state.family;
}
function applyMode() {
  const f = state.family;
  const root = document.documentElement;
  root.classList.toggle("family-mode", !!f?.managed);
  root.classList.toggle("family-pending", !!(f?.managed && f.status === "pending"));
  for (const [k] of FEATURES) root.classList.toggle(`fam-no-${k}`, !!(f?.managed && f.features?.[k] === false));
}

let offLine = null;
export function initFamily() {
  offLine?.();
  offLine = onLine("family", async (ev) => {
    const was = JSON.stringify([state.family?.managed, state.family?.status, state.family?.features]);
    await loadFamily();
    emit("family", ev);
    const now = JSON.stringify([state.family?.managed, state.family?.status, state.family?.features]);
    if (was !== now) emit("family:mode");
    if (ev.invite && state.family?.invite) inviteModal();
  });
  if (state.family?.invite) setTimeout(inviteModal, 600);
}
export function stopFamily() { offLine?.(); offLine = null; state.family = null; applyMode(); }

// ------------------------------------------------------------------ invites and join links (consent on this device)
function inviteModal() {
  const inv = state.family?.invite;
  if (!inv || sessionStorage.getItem("sonar_family_invite_seen") === String(inv.created)) return;
  sessionStorage.setItem("sonar_family_invite_seen", String(inv.created));
  const who = inv.managerName || inv.manager?.displayName || "The owner";
  const close = modal(h("div", { class: "stack fam-consent" },
    h("div", { class: "fam-hero" }, avatar(inv.manager?.avatar, who, "lg")),
    h("h2", {}, `${who} invited you to their family`),
    explain(who, inv.kind),
    h("div", { class: "row end" },
      h("button", { class: "tonal", onclick: async () => { try { await post("/v1/family/decline", {}); } catch {} close(); await loadFamily(); emit("family:mode"); } }, "No thanks"),
      h("button", { onclick: async () => {
        try { state.family = await post("/v1/family/accept", {}); applyMode(); close(); emit("family:mode"); toast("You're in the family"); location.hash = "#/family"; }
        catch (e) { toast(errText(e)); }
      } }, "Join"))), { label: "Family invite" });
}
const explain = (who, kind) => h("ul", { class: "fam-explain" },
  h("li", {}, `You can message and call ${who}, and the people ${who} adds for you.`),
  h("li", {}, "Strangers can't find, message or call you."),
  h("li", {}, `${who} chooses which features you get (like ${kind === "kid" ? "photos, stickers and calls" : "snaps, groups and calls"}).`),
  h("li", {}, h("b", {}, `${who} can't read your messages.`)),
  h("li", {}, `Only ${who} can turn family mode off.`));

/** #/family/join/<kid|family> — a link the manager sends; joining is the person's own choice, on their device. */
export async function joinRoute(kind) {
  kind = kind === "kid" ? "kid" : "family";
  if (isManaged()) { location.hash = "#/family"; return; }
  if (isManager()) { toast("That's the family join link — send it to the person you want to add."); location.hash = "#/family"; return; }
  let owner = "Brayden";
  try { const uid = state.config?.ownerUid || (await get("/v1/config")).ownerUid; if (uid) owner = (await get(`/v1/users/${enc(uid)}`)).displayName || owner; } catch {}
  const close = modal(h("div", { class: "stack fam-consent" },
    h("h2", {}, `Join ${owner}'s family on Sonar?`),
    explain(owner, kind),
    h("p", { class: "meta" }, `${owner} will get a message and set up who you can talk to. Until then you can message ${owner}.`),
    h("div", { class: "row end" },
      h("button", { class: "tonal", onclick: () => { close(); location.hash = "#/chats"; } }, "Not now"),
      h("button", { onclick: async () => {
        try { state.family = await post("/v1/family/join", { kind }); applyMode(); close(); emit("family:mode"); location.hash = "#/family"; }
        catch (e) { toast(errText(e)); }
      } }, "Join family"))), { label: "Join family" });
}

// ------------------------------------------------------------------ the tab (Contacts for members, Family for the manager)
export const familyTab = {
  async list(el, args) {
    if (isManaged()) return memberList(el);
    if (isManager()) return managerList(el);
    el.append(h("div", { class: "pane-head" }, h("h1", {}, "Family")), h("div", { class: "empty" }, "Family mode isn't on for this account."));
  },
  async main(el, args) {
    if (args?.[0] === "join") return el.append(mainEmpty("Family", ""));
    if (isManaged()) return memberMain(el);
    if (isManager()) return args?.[0] ? managerMain(el, args[0]) : el.append(mainEmpty("Family", "Pick someone to choose who they can talk to and what they can use."));
    el.append(mainEmpty("Family", ""));
  },
  select(args) {
    for (const r of document.querySelectorAll("[data-fam]")) r.setAttribute("aria-current", String(r.dataset.fam === (args?.[0] || "")));
  },
};

// ---------------------------------------------------------------- member view
const personRow = (u, extra, href) => h(href ? "a" : "div", { class: "rowbtn", ...(href ? { href } : {}), "data-fam": u?.id || "" },
  avatar(u?.avatar, u?.displayName || u?.username, ""),
  h("div", { class: "body" }, h("div", { class: "l1" }, h("span", { class: "name" }, h("span", { class: "t" }, u?.displayName || u?.username || "Someone"))),
    h("div", { class: "l2" }, h("span", { class: "pv" }, u?.username ? "@" + u.username : ""))), extra || null);

export async function openDm(u) {
  try { const c = await post("/v1/chats/dm", { uid: u.id }); state.chats.set(c.id, c); location.hash = `#/chat/${enc(c.id)}`; }
  catch (e) { toast(errText(e)); }
}

function memberList(el) {
  const f = state.family;
  const mgr = f.manager;
  const who = f.managerName || mgr?.displayName || "your manager";
  const people = [mgr, ...(f.status === "active" ? f.allow || [] : [])].filter(Boolean);
  const btn = (u) => h("div", { class: "fam-acts" },
    h("button", { class: "icon-btn filled", "aria-label": `Message ${u.displayName || u.username}`, title: "Message", onclick: (e) => { e.preventDefault(); openDm(u); } }, icon("chat")),
    feature("calls") ? h("button", { class: "icon-btn filled", "aria-label": `Call ${u.displayName || u.username}`, title: "Call", onclick: (e) => { e.preventDefault(); import("./calls.js").then((m) => m.startCall({ to: u.id })); } }, icon("phone")) : null);
  el.append(
    h("div", { class: "pane-head" }, h("h1", {}, "Contacts")),
    h("div", { class: "pane-body" },
      h("div", { class: "fam-card" }, icon("shield"), h("div", { class: "grow" },
        h("b", {}, `This account is managed by ${who}`),
        h("div", { class: "meta" }, f.status === "pending" ? `${who} is setting up your account. You can message ${who} now.` : `You can talk to the people below. ${who} can't read your messages.`))),
      h("div", { class: "section-title" }, "Your people"),
      h("div", { class: "rows" }, people.map((u) => personRow(u, btn(u)))),
      (f.requests || []).length ? [h("div", { class: "section-title" }, "Waiting for " + who), h("div", { class: "rows" }, f.requests.map((u) => personRow(u, h("span", { class: "meta" }, "Asked"))))] : null,
      h("div", { style: "padding:14px" }, h("button", { class: "big-btn", onclick: () => askToAdd(who) }, icon("person_add"), `Ask ${who} to add someone`))));
}
async function askToAdd(who) {
  const inp = h("input", { placeholder: "Their username", "aria-label": "Username", autocomplete: "off", autocapitalize: "none" });
  const err = h("div", { class: "err" });
  const go = async () => {
    const name = inp.value.trim().replace(/^@/, "");
    if (!name) return;
    try { const r = await post("/v1/family/request", { username: name }); close(); toast(r.allowed ? "You can already talk to them" : `Sent — ${who} will look at it`); await loadFamily(); emit("family"); }
    catch (e) { err.textContent = errText(e); }
  };
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  const close = modal(h("div", { class: "stack" }, h("h2", {}, `Ask ${who} to add someone`), h("p", { class: "meta" }, `Type their Sonar username. ${who} decides.`), inp, err,
    h("div", { class: "row end" }, h("button", { class: "tonal", onclick: () => close() }, "Cancel"), h("button", { onclick: go }, "Ask"))), { label: "Ask to add someone" });
}
function memberMain(el) {
  const f = state.family;
  const on = FEATURES.filter(([k]) => f.features?.[k] !== false);
  el.append(h("div", { class: "settings-main" }, h("div", { class: "inner" },
    h("div", { class: "pane-head", style: "padding:14px 0 0" }, backBtn("#/family", "Back"), h("h1", {}, "Your family account")),
    h("p", { class: "meta" }, `Managed by ${f.managerName || "your manager"}. These are turned on for you:`),
    h("div", { class: "chips wrap" }, on.map(([, label]) => h("span", { class: "chip" }, label))))));
}

// ---------------------------------------------------------------- manager view
let cache = { list: [], invites: [], invitesOk: true, at: 0 };
async function refresh(force = false) {
  if (!force && Date.now() - cache.at < 1500) return cache;
  const [list, inv] = await Promise.all([get("/v1/family").catch((e) => { throw e; }), get("/v1/family/invites").then((x) => ({ ok: true, x })).catch((e) => ({ ok: e.status !== 404, x: [] }))]);
  cache = { list: items(list), invites: items(inv.x), invitesOk: inv.ok, at: Date.now() };
  return cache;
}
function managerList(el) {
  const body = h("div", { class: "pane-body" });
  const paint = async (force) => {
    try { await refresh(force); } catch (e) { body.replaceChildren(h("div", { class: "empty" }, errText(e))); return; }
    const pending = cache.list.filter((m) => m.status === "pending"), active = cache.list.filter((m) => m.status !== "pending");
    const row = (m) => personRow(m.user, h("span", { class: "fam-tag " + m.status }, m.status === "pending" ? "Needs you" : KIND[m.kind] || m.kind,
      m.requests?.length ? ` · ${m.requests.length} ask${m.requests.length > 1 ? "s" : ""}` : ""), `#/family/${enc(m.user?.id || "")}`);
    body.replaceChildren(
      h("div", { class: "fam-card" }, icon("shield"), h("div", { class: "grow" }, h("b", {}, "You choose who they can talk to"),
        h("div", { class: "meta" }, "Family members get a simpler Sonar and only reach the people you allow. You never see their messages."))),
      h("div", { style: "padding:4px 6px 10px" }, h("button", { class: "big-btn", onclick: () => addMember(() => paint(true)) }, icon("person_add"), "Add a family member")),
      pending.length ? [h("div", { class: "section-title" }, "Waiting for you"), h("div", { class: "rows" }, pending.map(row))] : null,
      h("div", { class: "section-title" }, "Family"),
      active.length ? h("div", { class: "rows" }, active.map(row)) : h("div", { class: "meta", style: "padding:4px 12px" }, "Nobody yet."),
      cache.invites.length ? [h("div", { class: "section-title" }, "Invited"), h("div", { class: "rows" }, cache.invites.map((i) => personRow(i.user,
        h("button", { class: "small tonal", onclick: async () => { try { await del(`/v1/family/invites/${enc(i.user.id)}`); paint(true); } catch (e) { toast(errText(e)); } } }, "Cancel"))))] : null);
    familyTab.select(location.hash.split("/").slice(2).map(decodeURIComponent));
  };
  el.append(h("div", { class: "pane-head" }, h("h1", {}, "Family")), body);
  body.append(h("div", { class: "empty" }, "Loading…"));
  paint(true);
  const offs = [onLine("family", () => paint(true)), onLine("official", () => paint(true))];
  const offE = (() => { const f = () => paint(true); addEventListener("sonar-family-changed", f); return () => removeEventListener("sonar-family-changed", f); })();
  return () => { offs.forEach((o) => o()); offE(); };
}
const changed = () => dispatchEvent(new Event("sonar-family-changed"));

function addMember(done) {
  let kind = "family";
  const kinds = h("div", { class: "seg" }, [["family", "Family", "Parents, adults"], ["kid", "Kid", "Simpler: no snaps or groups"]].map(([k, label, sub]) =>
    h("button", { class: "seg-btn" + (k === kind ? " on" : ""), "data-k": k, onclick: (e) => { kind = k; kinds.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("on", b.dataset.k === k)); } }, h("b", {}, label), h("span", { class: "meta" }, sub))));
  const close = modal(h("div", { class: "stack" },
    h("h2", {}, "Add a family member"),
    h("p", { class: "meta" }, "Pick their Sonar or Ripple account. They'll get an invite and join on their own phone, so they always know their account is in family mode."),
    kinds,
    h("button", { onclick: () => { close(); pickPeople({ title: "Choose the account", multi: false, okLabel: "Invite", then: ([u]) => sendInvite(u, kind, done) }); } }, icon("search"), " Choose an account"),
    h("div", { class: "section-title", style: "margin:8px 0 0" }, "No account yet?"),
    h("p", { class: "meta" }, "Send them this link. They sign up (or sign in), tap Join, and show up here for you to set up."),
    linkBox(joinLink("family"), () => joinLink(kind)),
    h("div", { class: "row end" }, h("button", { class: "tonal", onclick: () => close() }, "Done"))), { label: "Add a family member" });
}
function linkBox(initial, current) {
  const inp = h("input", { readonly: true, value: initial, "aria-label": "Join link", onfocus: (e) => { e.target.value = current(); e.target.select(); } });
  return h("div", { class: "row", style: "flex-wrap:nowrap" }, inp, h("button", { class: "tonal", onclick: async () => {
    inp.value = current();
    try { if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Join my family on Sonar", url: inp.value }); else { await navigator.clipboard.writeText(inp.value); toast("Link copied"); } }
    catch { inp.select(); }
  } }, "Share"));
}
async function sendInvite(u, kind, done) {
  try { await post("/v1/family/invite", { uid: u.id, kind }); toast(`Invited @${u.username} — they'll see it next time they open Sonar or Ripple`); done?.(); changed(); }
  catch (e) {
    if (e.status === 404 && /^not found$/i.test(e.message || "")) {   // the live Worker doesn't have /v1/family/invite yet
      modal(h("div", { class: "stack" }, h("h2", {}, "Send them the join link"),
        h("p", { class: "meta" }, `Invites from this screen need the newest server update. For now, send @${u.username} this link; they tap Join on their phone.`),
        linkBox(joinLink(kind), () => joinLink(kind))), { label: "Join link" });
    } else toast(errText(e));
  }
}

async function managerMain(el, uid) {
  const wrap = h("div", { class: "inner" });
  el.append(h("div", { class: "settings-main" }, wrap));
  const paint = async (force) => {
    try { await refresh(force); } catch (e) { wrap.replaceChildren(h("div", { class: "empty" }, errText(e))); return; }
    const m = cache.list.find((x) => x.user?.id === uid);
    if (!m) { wrap.replaceChildren(h("div", { class: "pane-head", style: "padding:14px 0 0" }, backBtn("#/family", "Back to family"), h("h1", {}, "Family")), h("div", { class: "empty" }, "This account isn't in your family.")); return; }
    const u = m.user || {};
    const save = async (body, msg) => {
      try { const r = await patch(`/v1/family/${enc(uid)}`, body); const i = cache.list.findIndex((x) => x.user?.id === uid); if (i >= 0) cache.list[i] = r; cache.at = Date.now(); paint(); changed(); if (msg) toast(msg); }
      catch (e) { toast(errText(e)); }
    };
    const toggle = ([k, label, sub]) => {
      const cb = h("input", { type: "checkbox", role: "switch", checked: m.features?.[k] !== false, onchange: () => save({ features: { [k]: cb.checked } }) });
      return h("label", { class: "fam-switch" }, h("div", { class: "grow" }, h("div", {}, label), sub ? h("div", { class: "meta" }, sub) : null), cb);
    };
    wrap.replaceChildren(
      h("div", { class: "pane-head", style: "padding:14px 0 0" }, backBtn("#/family", "Back to family"), h("h1", {}, u.displayName || u.username)),
      h("div", { class: "row" }, avatar(u.avatar, u.displayName || u.username, "lg"), h("div", { class: "grow" }, h("div", { class: "meta" }, "@" + (u.username || ""), ` · joined ${ago(m.created)}`),
        h("div", { class: "seg small" }, ["family", "kid"].map((k) => h("button", { class: "seg-btn" + (m.kind === k ? " on" : ""), onclick: () => m.kind !== k && save({ kind: k }) }, KIND[k]))))),
      m.status === "pending" ? h("div", { class: "fam-card warn" }, icon("bell"), h("div", { class: "grow" }, h("b", {}, "Waiting for you"), h("div", { class: "meta" }, "Until you approve, they can only message you.")),
        h("button", { onclick: () => save({ status: "active" }, "Approved") }, "Approve")) : null,
      (m.requests || []).length ? [h("h3", {}, "They asked to talk to"), h("div", { class: "rows" }, m.requests.map((r) => personRow(r, h("div", { class: "fam-acts" },
        h("button", { class: "small", onclick: () => save({ add: r.id }, `@${r.username} added`) }, "Allow"),
        h("button", { class: "small tonal", onclick: async () => { try { await post(`/v1/family/${enc(uid)}/deny`, { uid: r.id }); cache.at = 0; paint(true); } catch (e) { toast(errText(e)); } } }, "No")))))] : null,
      h("h3", {}, "Who they can talk to"),
      h("div", { class: "rows" }, personRow(state.me, h("span", { class: "meta" }, "You (always)")),
        (m.allow || []).map((a) => personRow(a, h("button", { class: "small tonal", onclick: () => save({ remove: a.id }, `@${a.username} removed`) }, "Remove")))),
      h("button", { class: "tonal", style: "margin:8px 0", onclick: () => pickPeople({ title: "Allow someone", multi: false, okLabel: "Allow", then: ([p]) => save({ add: p.id }, `@${p.username} can talk to them now`) }) }, icon("person_add"), " Allow someone"),
      h("h3", {}, "What they can use"),
      h("div", { class: "fam-switches" }, FEATURES.map(toggle)),
      h("p", { class: "meta" }, "You can't see their messages, snaps or calls — only who they can reach and what they can use."),
      h("h3", {}, "Family mode"),
      h("button", { class: "danger", onclick: async () => {
        if (!(await confirmBox(`Turn off family mode for @${u.username}?`, "Their account becomes a normal Sonar and Ripple account again: anyone can find and message them.", "Turn off", true))) return;
        try { await del(`/v1/family/${enc(uid)}`); cache.at = 0; changed(); toast("Family mode is off for them"); location.hash = "#/family"; } catch (e) { toast(errText(e)); }
      } }, "Turn off family mode"));
  };
  wrap.append(h("div", { class: "empty" }, "Loading…"));
  await paint(true);
  const off = onLine("family", (ev) => { if (!ev.uid || ev.uid === uid) paint(true); });
  return () => off();
}
