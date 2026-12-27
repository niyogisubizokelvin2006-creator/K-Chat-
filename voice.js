// K-Chat: ubutumwa bw'amajwi
const mic = el("button", { type: "button", className: "plain", textContent: "🎤" });
const drop = el("button", { type: "button", className: "plain", textContent: "✖", hidden: true });
mic.style.padding = drop.style.padding = "13px 6px";
$("text").before(mic, drop);
let rec = null, stopper = null, starting = false;

function stopRec(send){
  if (!rec) return;
  clearTimeout(stopper);
  rec.send = send;
  rec.stop();
}

async function startRec(){
  const id = chat;
  if (!id || rec || starting) return;
  starting = true;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { note("Emerera K-Chat gukoresha microphone."); return; }
  finally { starting = false; }
  if (id !== chat) return stream.getTracks().forEach(t => t.stop());
  const type = ["audio/webm", "audio/mp4", "audio/ogg"]
    .find(t => MediaRecorder.isTypeSupported(t));
  const chunks = [];
  const r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 });
  r.ondataavailable = e => chunks.push(e.data);
  r.onstop = async () => {
    stream.getTracks().forEach(t => t.stop());
    rec = null; mic.textContent = "🎤"; drop.hidden = true; note();
    if (!r.send || id !== chat) return;
    mic.disabled = true; note("Ijwi ririherezwa...");
    const ext = type === "audio/mp4" ? "m4a" : type.split("/")[1];
    const path = id + "/" + crypto.randomUUID() + "." + ext;
    const up = await db.storage.from("chat-media")
      .upload(path, new Blob(chunks, { type }), { contentType: type });
    if (!fail(up)) {
      const s = await db.from("messages").insert({ conversation_id: id, author_id: me.id,
        message_text: "🎤 Ijwi", media_url: path, media_kind: "voice" });
      if (!fail(s)) { note(); load(); }
    }
    mic.disabled = false;
  };
  rec = r; r.start();
  mic.textContent = "⏹"; drop.hidden = false;
  note("Urimo gufata ijwi... kanda ⏹ uryohereze, ✖ urireke.");
  stopper = setTimeout(() => stopRec(true), 120000);
}

mic.onclick = () => rec ? stopRec(true) : startRec();
drop.onclick = () => stopRec(false);
$("back").addEventListener("click", () => stopRec(false));

load = async function(){
  const id = chat;
  const r = await db.from("messages")
    .select("id,author_id,message_text,media_url,media_kind,created_at")
    .eq("conversation_id", id).order("created_at", { ascending: false }).limit(100);
  if (id !== chat || fail(r)) return;
  const stamp = r.data.map(m => m.id).join();
  if (stamp === seen) return;
  const paths = r.data.filter(m => m.media_url).map(m => m.media_url);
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
    const src = links[m.media_url];
    if (info && !mine) d.append(el("small", { textContent: names[m.author_id] || "Umukoresha" }));
    if (src && m.media_kind === "photo") {
      const img = el("img", { alt: "Ifoto", src });
      img.onload = () => $("msgs").scrollTop = $("msgs").scrollHeight;
      d.classList.add("photo"); d.append(img);
    } else if (src && m.media_kind === "voice") {
      const a = el("audio", { controls: true, preload: "metadata", src });
      a.style.width = "100%";
      d.style.cssText = "width:80%;flex:none";
      d.append(a);
    } else d.append(m.message_text);
    d.append(el("small", { textContent: new Date(m.created_at)
      .toLocaleString([], { dateStyle: "short", timeStyle: "short" }) }));
    $("msgs").append(d);
  });
  $("msgs").scrollTop = $("msgs").scrollHeight;
};
