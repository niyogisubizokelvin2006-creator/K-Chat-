// K-Chat: amatsinda
let info = null, names = {}, adding = false, picked = new Map();
const el = (tag, props) => Object.assign(document.createElement(tag), props);

const panel = el("section", { hidden: true });
panel.style.display = "contents";
const head = el("div", { className: "row" });
const cancel = el("button", { className: "plain", textContent: "Subira" });
const title = el("h2", {});
head.append(cancel, title);
const gname = el("input", { placeholder: "Izina ry'itsinda", maxLength: 60 });
const find = el("input", { placeholder: "Shaka umuntu ukoresheje izina" });
const chosen = el("div", {});
const found = el("div", {});
found.style.cssText = "flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px";
const create = el("button", { textContent: "Rema itsinda" });
panel.append(head, gname, find, chosen, found, create);
document.querySelector("main").append(panel);

const newBtn = el("button", { textContent: "+ Itsinda rishya" });
$("out").before(newBtn);
const addBtn = el("button", { className: "plain", textContent: "+ Umuntu", hidden: true });
$("who").parentElement.append(addBtn);

function showPanel(isAdding){
  adding = isAdding; picked.clear(); note();
  gname.value = find.value = ""; chosen.textContent = found.textContent = "";
  gname.hidden = create.hidden = adding;
  title.textContent = adding ? "Ongera umuntu" : "Itsinda rishya";
  show("group"); panel.hidden = false;
}

newBtn.onclick = () => showPanel(false);
addBtn.onclick = () => showPanel(true);
cancel.onclick = () => {
  panel.hidden = true; note();
  if (adding) show("chat"); else home();
};

find.oninput = async () => {
  const q = find.value.trim();
  found.textContent = "";
  if (q.length < 2) return;
  const r = await db.rpc("search_profiles", { q });
  if (fail(r) || q !== find.value.trim()) return;
  found.textContent = "";
  r.data.filter(p => p.id !== me.id && !(adding && names[p.id])).forEach(p => {
    const b = el("button", { className: "item", textContent: p.display_name });
    b.onclick = () => pick(p);
    found.append(b);
  });
};

async function pick(p){
  if (!adding) {
    picked.set(p.id, p.display_name);
    chosen.textContent = "Watoranyije: " + [...picked.values()].join(", ");
    return;
  }
  const r = await db.from("conversation_members")
    .insert({ conversation_id: chat, owner_id: p.id });
  if (fail(r)) return;
  names[p.id] = p.display_name; found.textContent = "";
  note(p.display_name + " yongewemo.");
}

create.onclick = async () => {
  const group_name = gname.value.trim();
  if (!group_name || !picked.size) return note("Andika izina, utoranye nibura umuntu umwe.");
  create.disabled = true;
  const r = await db.rpc("create_group", { group_name, member_ids: [...picked.keys()] });
  create.disabled = false;
  if (fail(r)) return;
  panel.hidden = true;
  open(r.data, group_name);
};

const openChat = open;
open = async function(id, name){
  info = null; names = {}; addBtn.hidden = true;
  openChat(id, name);
  const c = await db.from("conversations").select("is_group,owner_id").eq("id", id).single();
  if (id !== chat || fail(c) || !c.data.is_group) return;
  const m = await db.rpc("chat_members", { chat: id });
  if (id !== chat || fail(m)) return;
  m.data.forEach(x => names[x.user_id] = x.name);
  info = c.data; addBtn.hidden = info.owner_id !== me.id;
  seen = ""; load();
};

load = async function(){
  const id = chat;
  const r = await db.from("messages")
    .select("id,author_id,message_text,media_url,media_kind,created_at")
    .eq("conversation_id", id).order("created_at", { ascending: false }).limit(100);
  if (id !== chat || fail(r)) return;
  const stamp = r.data.map(m => m.id).join();
  if (stamp === seen) return;
  const paths = r.data.filter(m => m.media_kind === "photo" && m.media_url).map(m => m.media_url);
  const links = {};
  if (paths.length) {
    const s = await db.storage.from("chat-media").createSignedUrls(paths, 3600);
    if (id !== chat || fail(s)) return;
    s.data.forEach(x => links[x.path] = x.signedUrl);
  }
  seen = stamp; $("msgs").textContent = "";
  r.data.reverse().forEach(m => {
    const mine = m.author_id === me.id;
    const d = el("div", { className: "msg" + (mine ? " me" : "") });
    if (info && !mine) d.append(el("small", { textContent: names[m.author_id] || "Umukoresha" }));
    if (links[m.media_url]) {
      const img = el("img", { alt: "Ifoto", src: links[m.media_url] });
      img.onload = () => $("msgs").scrollTop = $("msgs").scrollHeight;
      d.classList.add("photo"); d.append(img);
    } else d.append(m.message_text);
    d.append(el("small", { textContent: new Date(m.created_at)
      .toLocaleString([], { dateStyle: "short", timeStyle: "short" }) }));
    $("msgs").append(d);
  });
  $("msgs").scrollTop = $("msgs").scrollHeight;
};
