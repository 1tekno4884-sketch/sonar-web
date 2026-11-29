// U4-events (Sonar web): Landfall — event invites in chats. Spec: docs/u4/events.md.
//  - "Plan something" (composer + menu) opens the sheet → POST /v1/chats/:id/messages {type: "landfall", text: "", landfall}.
//  - The card for `type: "landfall"` messages: date tile, title, time in the viewer's clock (all-day: the dates as given),
//    place (map search link), note, a ticking countdown, Going / Maybe / Can't (POST /v1/landfall/:id/rsvp, tap the chosen
//    one again to clear it), who answered what, "Add to calendar" (.ics download) and, for the sender, Edit
//    (PATCH /v1/landfall/:id) and Cancel plan / Bring it back (POST /v1/landfall/:id/cancel).
//  - Other people's changes arrive as the Line event {t: "msg_update", kind: "landfall"} → chats.js refetches the chat.
import { post, patch } from "./api.js";
import { h, icon, toast, errText, modal, closeModal, confirmBox, avatar, enc } from "./dom.js";
import { state, emit, myId } from "./state.js";
import * as C from "./landfallcore.js";

export { previewText as landfallPreview } from "./landfallcore.js";

// ------------------------------------------------------------------ composer entry
/** The composer "+" menu item (DMs and groups; channels have no RSVPs). */
export function landfallMenuItem(chat, send) {
  if (!chat || chat.type === "channel") return null;
  return { label: "Plan something", icon: "calendar", onclick: () => planSheet({ onSubmit: async (landfall) => { send({ type: "landfall", text: "", landfall }).catch(() => {}); } }) };
}

// ------------------------------------------------------------------ the sheet
/** Opens the plan sheet. initial = C.formFrom(card) when editing; onSubmit(landfallBody) may throw to keep it open. */
export function planSheet({ initial = null, editing = false, onSubmit }) {
  injectStyles();
  const f = initial ? { ...initial } : C.defaultForm();
  let remind = f.remind, remindTouched = editing;
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })();

  const title = h("input", { class: "lf-title-in", placeholder: "What's the plan?", "aria-label": "What's the plan?", maxlength: "80", value: f.title, autocomplete: "off" });
  const ideas = h("div", { class: "lf-chips", role: "group", "aria-label": "Ideas" });
  const paintIdeas = () => ideas.replaceChildren(...C.IDEAS.map(([e, label, t]) => {
    const v = `${e} ${t}`, on = title.value.trim() === v;
    return h("button", { type: "button", class: "chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick: () => { title.value = v; paintIdeas(); title.focus(); } }, `${e} ${label}`);
  }));
  title.addEventListener("input", paintIdeas);

  const today = C.ymd(Date.now());
  const dateIn = h("input", { type: "date", class: "lf-date-in", value: f.date, min: editing ? null : today, "aria-label": "Date" });
  const dateChips = h("div", { class: "lf-chips", role: "group", "aria-label": "Quick dates" });
  const paintDates = () => dateChips.replaceChildren(...C.quickDates().map(([label, d]) => {
    const on = dateIn.value === d;
    return h("button", { type: "button", class: "chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick: () => { dateIn.value = d; paintDates(); } }, label);
  }), dateIn);
  dateIn.addEventListener("change", paintDates);

  const allDay = h("input", { type: "checkbox", role: "switch", checked: f.allDay, "aria-label": "All day" });
  const startIn = h("input", { type: "time", value: f.startTime, "aria-label": "Starts at" });
  const endIn = h("input", { type: "time", value: f.endTime, "aria-label": "Ends at (optional)" });
  const lastIn = h("input", { type: "date", value: f.lastDay, "aria-label": "Last day (optional)" });
  const times = h("div", { class: "lf-pair" },
    h("label", { class: "lf-field" }, h("span", {}, "Starts"), startIn),
    h("label", { class: "lf-field" }, h("span", {}, "Ends ", h("i", {}, "optional")), endIn));
  const lastRow = h("label", { class: "lf-field" }, h("span", {}, "Last day ", h("i", {}, "optional, for trips")), lastIn);
  const paintAllDay = () => { times.hidden = allDay.checked; lastRow.hidden = !allDay.checked; lastIn.min = dateIn.value || ""; };
  allDay.addEventListener("change", () => {
    if (!remindTouched) { remind = allDay.checked ? 1440 : 30; paintSeg(); }
    paintAllDay();
  });
  dateIn.addEventListener("change", paintAllDay);

  const place = h("input", { placeholder: "Where? (optional)", "aria-label": "Place", maxlength: "120", value: f.place, autocomplete: "off" });
  const note = h("textarea", { placeholder: "Anything to add? (optional)", "aria-label": "Note", maxlength: "500", rows: "2" }, f.note);

  const opts = [...C.REMINDS];
  if (!opts.some(([v]) => v === remind)) opts.push([remind, C.remindLabel(remind)]);
  const seg = h("div", { class: "seg lf-seg", role: "group", "aria-label": "Heads-up before it starts" });
  const paintSeg = () => seg.replaceChildren(...opts.map(([v, label]) => h("button", { type: "button", class: "small", "aria-pressed": String(v === remind),
    onclick: () => { remind = v; remindTouched = true; paintSeg(); } }, label)));

  const err = h("div", { class: "err", role: "alert" });
  const go = h("button", { type: "button" }, editing ? "Save changes" : "Send plan");
  const fields = { title, date: dateIn, startTime: startIn, lastDay: lastIn };
  go.onclick = async () => {
    const r = C.buildLandfall({ title: title.value, date: dateIn.value, allDay: allDay.checked, startTime: startIn.value, endTime: endIn.value, lastDay: lastIn.value, place: place.value, note: note.value, remind }, { editing, tz });
    if (r.error) { err.textContent = r.error; fields[r.field]?.focus(); return; }
    err.textContent = ""; go.disabled = true;
    try { await onSubmit(r.landfall); closeModal(); }
    catch (e) { err.textContent = errText(e); go.disabled = false; }
  };
  for (const x of [title, dateIn, startIn, endIn, lastIn]) x.addEventListener("input", () => { err.textContent = ""; });
  title.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); place.focus(); } });

  paintIdeas(); paintDates(); paintAllDay(); paintSeg();
  modal(h("div", { class: "lf-sheet" },
    h("div", { class: "lf-sheet-head" }, h("span", { class: "lf-sheet-ic", "aria-hidden": "true" }, icon("calendar")),
      h("div", {}, h("h2", {}, editing ? "Change plan" : "Plan something"),
        h("div", { class: "meta" }, editing ? "Everyone in the chat sees the update." : "Everyone here can answer Going, Maybe or Can't."))),
    h("section", { class: "lf-sec" }, title, ideas),
    h("section", { class: "lf-sec" }, h("div", { class: "lf-label" }, "When"), dateChips,
      h("label", { class: "lf-switchrow" }, h("span", { class: "grow" }, "All day"), h("span", { class: "switch" }, allDay, h("span"))),
      times, lastRow),
    h("section", { class: "lf-sec" }, h("div", { class: "lf-label" }, "Where & what"), place, note),
    h("section", { class: "lf-sec" }, h("div", { class: "lf-label" }, "Heads-up"), seg,
      h("div", { class: "meta small" }, "Sonar on phones reminds everyone who's going or maybe.")),
    err,
    h("div", { class: "row end" }, h("button", { type: "button", class: "tonal", onclick: () => closeModal() }, "Cancel"), go)),
  { label: editing ? "Change plan" : "Plan something" });
  setTimeout(() => { title.focus(); if (editing) title.select(); }, 0);
}

// ------------------------------------------------------------------ the card
function setMsg(chatId, m) {
  const b = state.msgs.get(chatId); if (!b || !m?.id) return;
  b.byId.set(m.id, m);
  emit("chat:" + chatId, { msgs: true });
}
const reloadChat = (chatId) => import("./chats.js").then((x) => x.loadMessages(chatId)).catch(() => {});
const refocus = (id, sel) => { try { document.querySelector(`#m-${CSS.escape(id)} ${sel}`)?.focus({ preventScroll: true }); } catch {} };

async function answer(m, chatId, val) {
  const lf = m.x.landfall, me = myId();
  const next = (lf.rsvp || {})[me] === val ? null : val;
  const rsvp = { ...(lf.rsvp || {}) };
  if (next) rsvp[me] = next; else delete rsvp[me];
  setMsg(chatId, { ...m, x: { ...m.x, landfall: { ...lf, rsvp } } });
  refocus(m.id, `[data-rsvp="${val}"]`);
  try { setMsg(chatId, await post(`/v1/landfall/${enc(m.id)}/rsvp`, { rsvp: next })); refocus(m.id, `[data-rsvp="${val}"]`); }
  catch (e) { setMsg(chatId, m); toast(errText(e)); if (e.status === 409 || e.status === 410 || e.status === 404) reloadChat(chatId); }
}
function editPlan(m, chatId) {
  planSheet({ initial: C.formFrom(m.x.landfall), editing: true, onSubmit: async (body) => {
    setMsg(chatId, await patch(`/v1/landfall/${enc(m.id)}`, body));
    toast("Plan updated");
  } });
}
async function setCancelled(m, chatId, on) {
  if (on && !(await confirmBox("Cancel this plan?", "Everyone in the chat sees that it's off. You can bring it back later.", "Cancel plan", true))) return;
  try { setMsg(chatId, await post(`/v1/landfall/${enc(m.id)}/cancel`, { cancelled: on })); toast(on ? "Plan cancelled" : "Plan is back on"); }
  catch (e) { toast(errText(e)); }
}
function downloadIcs(lf, id, chatId) {
  const url = location.origin + location.pathname + `#/chat/${enc(chatId || "")}`;
  const blob = new Blob([C.icsText(lf, { id, url: /^https?:/.test(url) ? url : "" })], { type: "text/calendar;charset=utf-8" });
  const a = h("a", { href: URL.createObjectURL(blob), download: C.icsFileName(lf.title) });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Calendar file downloaded — open it to add the plan");
}

/** The card for a `type: "landfall"` message (the message text is the older apps' fallback, so it isn't shown). */
export function landfallCard(m, ctx) {
  injectStyles(); startTicker();
  const lf = m.x.landfall;
  const me = ctx.meId, mine = m.senderId === me;
  const chatId = m.chatId || ctx.chat?.id;
  const live = !m._pending && !m._failed;
  const rsvp = lf.rsvp || (m._pending ? { [m.senderId]: "going" } : {});
  const myAns = rsvp[me] || null;
  const g = C.groupRsvps(rsvp);
  const tl = C.tile(lf);
  const cd = C.countdown(lf);
  const cdEl = h("span", { class: "lf-cd", "data-state": cd.state }, cd.text);

  const el = h("div", { class: "lf-card" + (lf.cancelled ? " cancelled" : "") + (cd.state === "ended" ? " ended" : ""), role: "group", "aria-label": `Plan: ${lf.title}` });
  el._tick = (now) => {
    const c = C.countdown(lf, now);
    if (cdEl.textContent !== c.text) cdEl.textContent = c.text;
    if (cdEl.dataset.state !== c.state) { cdEl.dataset.state = c.state; el.classList.toggle("ended", c.state === "ended"); }
  };

  const nameOf = (uid) => (uid === me ? "You" : ctx.names(uid));
  const person = (uid) => {
    const u = ctx.members.get(uid) || state.users.get(uid);
    const n = nameOf(uid), real = uid === me ? state.me?.displayName || state.me?.username || n : n;
    return h("span", { class: "lf-person", title: real }, avatar(uid === me ? state.me?.avatar ?? u?.avatar : u?.avatar, real, "xs"), h("span", {}, uid === me ? "You" : n.split(" ")[0]));
  };
  const sortMeFirst = (a) => [...a].sort((x, y) => (y === me) - (x === me));
  const waiting = (ctx.chat?.members || []).filter((u) => !rsvp[u]).length;

  el.append(
    h("div", { class: "lf-head" },
      h("div", { class: "lf-tile", "aria-hidden": "true" }, h("span", { class: "m" }, tl.mon), h("span", { class: "d" }, tl.day), h("span", { class: "w" }, tl.wk)),
      h("div", { class: "lf-main" },
        h("div", { class: "lf-title" }, lf.title),
        h("div", { class: "lf-when" }, C.whenText(lf)),
        lf.place ? h("a", { class: "lf-place", href: C.mapsHref(lf.place), target: "_blank", rel: "noopener nofollow", title: "Find on a map" }, h("span", { "aria-hidden": "true" }, "📍"), h("span", {}, lf.place)) : null,
        h("div", { class: "lf-tags" }, cdEl, lf.editedAt && !lf.cancelled ? h("span", { class: "lf-upd" }, "Updated") : null))),
    lf.note ? h("div", { class: "lf-note" }, lf.note) : null,
    h("div", { class: "lf-rsvp", role: "group", "aria-label": "Are you going?" }, C.RSVPS.map((k) => {
      const on = myAns === k, n = g[k].length;
      return h("button", { type: "button", "data-rsvp": k, "aria-pressed": String(on), disabled: lf.cancelled || !live,
        "aria-label": `${C.RSVP_LABEL[k]}, ${n} ${n === 1 ? "person" : "people"}${on ? ", your answer — press again to clear it" : ""}`,
        onclick: () => answer(m, chatId, k) },
      on ? icon("check") : null, h("span", {}, C.RSVP_LABEL[k]), n ? h("span", { class: "n" }, String(n)) : null);
    })),
    h("div", { class: "lf-people", "aria-live": "polite" },
      C.RSVPS.filter((k) => g[k].length).map((k) => h("div", { class: "lf-grp", "data-k": k },
        h("span", { class: "lf-glabel" }, C.RSVP_LABEL[k]),
        h("div", { class: "lf-faces" }, sortMeFirst(g[k]).slice(0, 12).map(person), g[k].length > 12 ? h("span", { class: "lf-more" }, `+${g[k].length - 12}`) : null))),
      waiting && !lf.cancelled && ctx.isGroup ? h("div", { class: "lf-wait" }, `${waiting} ${waiting === 1 ? "hasn't" : "haven't"} answered yet`) : null),
    live ? h("div", { class: "lf-acts" },
      !lf.cancelled ? h("button", { type: "button", class: "lf-act", onclick: () => downloadIcs(lf, m.id, chatId) }, icon("calendar"), "Add to calendar") : null,
      mine && !lf.cancelled ? h("button", { type: "button", class: "lf-act", onclick: () => editPlan(m, chatId) }, icon("edit"), "Edit") : null,
      mine ? h("button", { type: "button", class: "lf-act" + (lf.cancelled ? " lf-strong" : " lf-danger"), onclick: () => setCancelled(m, chatId, !lf.cancelled) }, lf.cancelled ? "Bring it back" : "Cancel plan") : null) : null);
  return el;
}

// ------------------------------------------------------------------ countdown ticker (one for every card on screen)
let ticker = null;
function tick() {
  if (document.hidden) return;
  const cards = document.querySelectorAll(".lf-card");
  if (!cards.length) { clearInterval(ticker); ticker = null; return; }
  const now = Date.now();
  for (const c of cards) c._tick?.(now);
}
function startTicker() { if (!ticker) ticker = setInterval(tick, 15_000); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && ticker) tick(); });

// ------------------------------------------------------------------ styles
let stylesDone = false;
function injectStyles() {
  if (stylesDone) return; stylesDone = true;
  document.head.append(h("style", { "data-u4": "events" }, `
.bubble.lf-bubble,.msg.mine .bubble.lf-bubble{background:var(--surface);color:var(--text);border:1px solid var(--line);padding:12px 12px 6px;width:340px;max-width:100%;box-shadow:0 1px 2px color-mix(in srgb,#000 8%,transparent)}
.msg.mine .bubble.lf-bubble{border-color:color-mix(in srgb,var(--vivid) 45%,var(--line))}
.msg.mine .bubble.lf-bubble a{color:var(--primary);text-decoration:none}
.bubble.lf-bubble .foot{color:var(--muted)}
.lf-card{display:grid;gap:10px;font-size:.9375rem;line-height:1.35}
.lf-head{display:flex;gap:12px;align-items:flex-start}
.lf-tile{flex:none;width:54px;border-radius:14px;overflow:hidden;display:grid;justify-items:center;text-align:center;background:var(--surface2);border:1px solid var(--line)}
.lf-tile .m{width:100%;background:var(--vivid);color:var(--on-vivid);font-size:.6875rem;font-weight:800;letter-spacing:.08em;padding:3px 0 2px}
.lf-tile .d{font-size:1.5rem;font-weight:800;line-height:1.1;padding-top:3px;font-variant-numeric:tabular-nums}
.lf-tile .w{font-size:.6875rem;color:var(--muted);font-weight:600;padding-bottom:4px}
.lf-main{min-width:0;flex:1;display:grid;gap:2px}
.lf-title{font-weight:750;font-size:1.0625rem;line-height:1.25;overflow-wrap:anywhere}
.lf-when{color:var(--muted);font-size:.8125rem}
.lf-place{display:inline-flex;gap:4px;align-items:baseline;font-size:.8125rem;font-weight:600;color:var(--primary);width:fit-content;max-width:100%}
.lf-place span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lf-place:hover span:last-child{text-decoration:underline}
.lf-tags{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:4px}
.lf-cd{display:inline-flex;align-items:center;gap:6px;font-size:.75rem;font-weight:700;padding:.2em .7em;border-radius:999px;background:color-mix(in srgb,var(--vivid) 14%,transparent);color:var(--primary);white-space:nowrap}
.lf-cd[data-state=soon]{background:color-mix(in srgb,var(--warn) 26%,transparent);color:var(--text)}
.lf-cd[data-state=now]{background:color-mix(in srgb,var(--ok) 22%,transparent);color:var(--text)}
.lf-cd[data-state=now]::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--ok);animation:lfpulse 1.8s ease-in-out infinite}
.lf-cd[data-state=ended],.lf-cd[data-state=cancelled]{background:var(--surface2);color:var(--muted)}
.lf-upd{font-size:.6875rem;color:var(--muted);font-weight:600}
@keyframes lfpulse{50%{opacity:.35;transform:scale(.75)}}
.lf-note{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.875rem;background:var(--surface2);border-radius:12px;padding:8px 10px}
.lf-rsvp{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.lf-rsvp button{display:flex;align-items:center;justify-content:center;gap:5px;padding:.5em .3em;border-radius:12px;background:var(--surface2);color:var(--text);font-weight:650;font-size:.8125rem;border:1px solid var(--line);transition:background .15s,border-color .15s,transform .1s}
.lf-rsvp button .ic{width:15px;height:15px}
.lf-rsvp button .n{font-size:.75rem;opacity:.7;font-variant-numeric:tabular-nums}
.lf-rsvp button:hover:not(:disabled){border-color:color-mix(in srgb,var(--vivid) 55%,var(--line))}
.lf-rsvp button:active:not(:disabled){transform:scale(.97)}
.lf-rsvp button[aria-pressed=true][data-rsvp=going]{background:var(--vivid);color:var(--on-vivid);border-color:var(--vivid)}
.lf-rsvp button[aria-pressed=true][data-rsvp=maybe]{background:color-mix(in srgb,var(--warn) 30%,var(--surface2));border-color:color-mix(in srgb,var(--warn) 75%,transparent)}
.lf-rsvp button[aria-pressed=true][data-rsvp=cant]{background:var(--surface3);border-color:var(--muted)}
.lf-people{display:grid;gap:6px}
.lf-people:empty{display:none}
.lf-grp{display:flex;gap:8px;align-items:flex-start}
.lf-glabel{flex:none;width:46px;font-size:.6875rem;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);padding-top:4px}
.lf-faces{display:flex;flex-wrap:wrap;gap:4px;min-width:0}
.lf-person{display:inline-flex;align-items:center;gap:5px;padding:2px 8px 2px 2px;border-radius:999px;background:var(--surface2);font-size:.75rem;font-weight:600;max-width:120px}
.lf-person span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lf-person .avatar.xs{width:20px;height:20px;font-size:.625rem;border-radius:var(--avatar-r,50%)}
.lf-grp[data-k=cant] .lf-person{opacity:.7}
.lf-more,.lf-wait{font-size:.75rem;color:var(--muted);align-self:center}
.lf-acts{display:flex;gap:2px 4px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:6px}
.lf-act{display:inline-flex;align-items:center;gap:6px;background:transparent;color:var(--primary);font-size:.8125rem;font-weight:650;padding:.35em .6em;border-radius:10px}
.lf-act .ic{width:16px;height:16px}
.lf-act:hover{background:color-mix(in srgb,var(--text) 7%,transparent)}
.lf-act.lf-danger{color:var(--danger);margin-left:auto}
.lf-act.lf-strong{background:var(--vivid);color:var(--on-vivid);margin-left:auto}
.lf-act.lf-strong:hover{background:color-mix(in srgb,var(--vivid) 88%,var(--text))}
.lf-card.cancelled .lf-title{text-decoration:line-through;text-decoration-thickness:2px;color:var(--muted)}
.lf-card.cancelled .lf-tile,.lf-card.cancelled .lf-note,.lf-card.cancelled .lf-place,.lf-card.cancelled .lf-people{opacity:.55;filter:grayscale(1)}
.lf-card.cancelled .lf-rsvp{opacity:.5}
.lf-card.ended .lf-tile{filter:grayscale(.8);opacity:.75}
.lf-sheet{display:grid;gap:14px}
.lf-sheet-head{display:flex;gap:12px;align-items:center}
.lf-sheet-head h2{margin:0;font-size:1.3rem}
.lf-sheet-ic{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:color-mix(in srgb,var(--vivid) 16%,transparent);color:var(--primary);flex:none}
.lf-sec{display:grid;gap:8px}
.lf-label{font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.lf-title-in{font-size:1.0625rem;font-weight:600}
.lf-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.lf-chips .chip{border-color:var(--line)}
.lf-date-in{width:auto;flex:1;min-width:150px;padding:.35em .8em;border-radius:999px}
.lf-switchrow{display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:14px;background:var(--surface2);cursor:pointer;font-weight:600}
.lf-pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.lf-field{display:grid;gap:4px;font-size:.8125rem;font-weight:600;color:var(--muted)}
.lf-field i{font-weight:400;font-style:normal;opacity:.8}
.lf-field input{color:var(--text)}
.lf-seg button{padding:.35em .85em}
:root.reduce-motion .lf-card *,:root.reduce-motion .lf-card *::before{animation:none!important;transition:none!important}
@media (prefers-reduced-motion: reduce){.lf-card *,.lf-card *::before{animation:none!important;transition:none!important}}
`));
}
