// K-Chat: guhamagara (amajwi)
const ICE = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
const lines = new Map();
let call = null;

const box = el("div", { hidden: true });
box.style.cssText = "position:fixed;inset:0;background:var(--bg);z-index:9;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;padding:24px;text-align:center";
const callName = el("h2", {}), callState = el("div", {});
const accept = el("button", { textContent: "Itaba" });
const hangBtn = el("button", { textContent: "Kupa" });
hangBtn.style.cssText = "background:#ff6b6b";
const speaker = el("audio", { autoplay: true });
box.append(callName, callState, accept, hangBtn, speaker);
document.body.append(box);
const callBtn = el("button", { className: "plain", textContent: "📞", hidden: true });
$("who").parentElement.append(callBtn);

function ui(state, incoming){
  callName.textContent = call.name; callState.textContent = state;
  accept.hidden = !incoming; hangBtn.textContent = incoming ? "Anga" : "Kupa";
  box.hidden = false;
}

function listen(id){
  if (lines.has(id)) return lines.get(id).ready;
  const ch = db.channel("call:" + id, { config: { private: true, broadcast: { self: false } } })
    .on("broadcast", { event: "signal" }, m => handle(id, m.payload));
  const line = { ch };
  lines.set(id, line);
  line.ready = new Promise(ok => ch.subscribe(s => {
    if (s === "SUBSCRIBED") ok(true);
    if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
      ok(false); lines.delete(id); db.removeChannel(ch);
    }
  }));
  return line.ready;
}

const signal = (id, payload) =>
  lines.get(id)?.ch.send({ type: "broadcast", event: "signal", payload });

async function watch(){
  const s = (await db.auth.getSession()).data.session;
  if (!s) return;
  await db.realtime.setAuth(s.access_token);
  const r = await db.from("conversations").select("id").eq("is_group", false);
  if (!r.error) r.data.forEach(c => listen(c.id));
}

function finish(msg){
  if (!call) return;
  clearTimeout(call.timer);
  call.pc?.close();
  call.stream?.getTracks().forEach(t => t.stop());
  call = null; speaker.srcObject = null; box.hidden = true;
  navigator.vibrate?.(0); note(msg);
}

function hang(msg){
  if (!call) return;
  signal(call.id, { type: "end", cid: call.cid });
  finish(msg || "Wakupye.");
}

async function setup(c){
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { if (call === c) hang("Emerera K-Chat gukoresha microphone."); return false; }
  if (call !== c) { stream.getTracks().forEach(t => t.stop()); return false; }
  c.stream = stream;
  const pc = c.pc = new RTCPeerConnection(ICE);
  stream.getTracks().forEach(t => pc.addTrack(t, stream));
  pc.ontrack = e => { speaker.srcObject = e.streams[0]; speaker.play().catch(() => {}); };
  pc.onconnectionstatechange = () => {
    if (call !== c) return;
    if (pc.connectionState === "connected") { clearTimeout(c.timer); callState.textContent = "Muravugana 🔊"; }
    if (pc.connectionState === "failed") hang("Guhuza byanze. Hashobora gukenerwa server ya TURN.");
  };
  return true;
}

const gathered = pc => new Promise(ok => {
  if (pc.iceGatheringState === "complete") return ok();
  pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && ok();
  setTimeout(ok, 3000);
});

async function start(){
  if (call || !chat) return;
  stopRec(false);
  const c = call = { id: chat, cid: crypto.randomUUID(), name: $("who").textContent };
  ui("Uhamagara...", false);
  c.timer = setTimeout(() => call === c && hang("Ntiyitabye."), 45000);
  if (!await listen(c.id)) return finish("Ntibyashoboye guhuza. Gerageza nanone.");
  if (call !== c || !await setup(c)) return;
  await c.pc.setLocalDescription(await c.pc.createOffer());
  await gathered(c.pc);
  if (call !== c) return;
  signal(c.id, { type: "offer", cid: c.cid, sdp: c.pc.localDescription.sdp,
    name: me.user_metadata.display_name || "Umukoresha" });
}

async function handle(id, p){
  if (p.type === "offer") {
    if (call) return signal(id, { type: "busy", cid: p.cid });
    const c = call = { id, cid: p.cid, name: p.name, offer: p.sdp };
    stopRec(false);
    ui("Araguhamagara...", true);
    c.timer = setTimeout(() => call === c && finish("Wahamagawe ntiwitaba."), 45000);
    navigator.vibrate?.([500, 300, 500, 300, 500]);
    return;
  }
  if (!call || p.cid !== call.cid) return;
  if (p.type === "answer" && !call.offer && call.pc) {
    callState.textContent = "Guhuza...";
    await call.pc.setRemoteDescription({ type: "answer", sdp: p.sdp });
  }
  if (p.type === "end") finish("Guhamagara kwarangiye.");
  if (p.type === "busy") finish("Ari ku wundi muhamagaro.");
}

accept.onclick = async () => {
  const c = call;
  accept.hidden = true; hangBtn.textContent = "Kupa";
  callState.textContent = "Guhuza..."; navigator.vibrate?.(0);
  if (!await setup(c)) return;
  await c.pc.setRemoteDescription({ type: "offer", sdp: c.offer });
  await c.pc.setLocalDescription(await c.pc.createAnswer());
  await gathered(c.pc);
  if (call === c) signal(c.id, { type: "answer", cid: c.cid, sdp: c.pc.localDescription.sdp });
};
hangBtn.onclick = () => hang();
callBtn.onclick = start;

const prevOpen = open;
open = async function(id, name){
  callBtn.hidden = true;
  prevOpen(id, name);
  const r = await db.from("conversations").select("is_group").eq("id", id).single();
  if (id !== chat || r.error || r.data.is_group) return;
  callBtn.hidden = false;
  listen(id);
};

db.auth.onAuthStateChange((event, session) => setTimeout(() => {
  if (event === "SIGNED_OUT") {
    hang();
    lines.forEach(l => db.removeChannel(l.ch)); lines.clear();
  } else if (session) watch();
}, 500));
setInterval(watch, 20000);
addEventListener("pagehide", () => hang());
