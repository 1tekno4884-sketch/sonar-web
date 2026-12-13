// App shell: navigation rail (bottom bar on phones) · list pane · main pane. Two panes on desktop, one on mobile.
import { h, icon, mark, avatar } from "./dom.js";
import { state } from "./state.js";
import { flairAvatar } from "./identity.js";   // U2-identity

export const ui = { app: null, list: null, main: null, rail: null, tabs: {} };
export const TABS = [["chats", "Chats", "chat"], ["calls", "Calls", "phone"], ["people", "People", "people"], ["family", "Family", "shield"], ["contacts", "Contacts", "people"], ["settings", "Settings", "settings"]];
/** Family mode: managed accounts get a simpler bar (Chats · Calls · Contacts · Settings); the manager gets a Family tab. */
export function navTabs() {
  const f = state.family;
  if (f?.managed) return TABS.filter(([id]) => id === "chats" || id === "settings" || id === "contacts" || (id === "calls" && f.features?.calls !== false));
  return TABS.filter(([id]) => id !== "contacts" && (id !== "family" || state.owner || f?.manager === true));
}

export function buildShell() {
  ui.tabs = {};
  const managed = !!state.family?.managed;
  const nav = h("nav", { "aria-label": "Main" }, navTabs().map(([id, label, ic]) => {
    const a = h("a", { class: "tab", href: `#/${id === "contacts" ? "family" : id}`, "data-tab": id }, h("span", { class: "pill" }, icon(ic)), h("span", {}, label), h("span", { class: "count", hidden: true }));
    ui.tabs[id] = a;
    return a;
  }));
  if (!managed) nav.append(h("a", { class: "tab", href: "games.html", "data-tab": "games", title: "Games" }, h("span", { class: "pill" }, icon("game")), h("span", {}, "Games")));   // U3-games: games.html (built-in games)
  const me = state.me;
  ui.rail = h("aside", { class: "rail" },
    h("a", { class: "brand-btn", href: "#/chats", "aria-label": "Sonar — chats" }, mark()),
    nav,
    h("a", { class: "me", href: me ? `#/u/${encodeURIComponent(me.username)}` : "#/settings", title: "Your profile", "aria-label": "Your profile" }, flairAvatar(me, "sm", avatar(me?.avatar, me?.displayName, "sm"))));   // U2-identity
  ui.list = h("section", { class: "list-pane", "aria-label": "List" });
  ui.main = h("main", { class: "main-pane", id: "main-pane", tabindex: "-1" });
  ui.app = h("div", { class: "app" }, ui.rail, ui.list, ui.main);
  document.getElementById("app").replaceChildren(ui.app);
  return ui;
}
export function setTab(tab) {
  if (tab === "family" && state.family?.managed) tab = "contacts";
  for (const [id, a] of Object.entries(ui.tabs)) { if (id === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
}
/** Mobile: show the main pane instead of the list. */
export function setDetail(on) { ui.app?.classList.toggle("detail", !!on); }
export function setBadge(tab, n) {
  const c = ui.tabs[tab]?.querySelector(".count"); if (!c) return;
  c.hidden = !n; c.textContent = n > 99 ? "99+" : String(n || "");
  ui.tabs[tab].setAttribute("aria-label", `${TABS.find((t) => t[0] === tab)?.[1] || tab}${n ? `, ${n} unread` : ""}`);
}
export function mainEmpty(title, text, extra) {
  return h("div", { class: "main-empty" }, mark("mark"), h("h2", {}, title), text ? h("p", {}, text) : null, extra || null);
}
/** A back button for the mobile single-pane layout. */
export const backBtn = (href, label = "Back") => h("a", { class: "icon-btn only-mobile", href, "aria-label": label, title: label }, icon("back"));
