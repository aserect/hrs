// HRS Online: accounts, friends, now playing, messages and community chats for HRSLauncher.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signOut, deleteUser,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs, onSnapshot, query, orderBy, limit,
  where, writeBatch, addDoc, serverTimestamp, updateDoc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyDls5R1SUJ8oUbJmYN38uYKWVBAuMK2a-4",
  authDomain: "hrs-launcher-online.firebaseapp.com",
  projectId: "hrs-launcher-online",
  appId: "1:33854976037:web:9e46c78d4354a2e5c3cfcc",
});
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const main = $("main");
let me = null;          // { uid, username }
let stops = [];         // live listeners of the current view
const nameCache = {};   // uid -> username

// ---------- small helpers ----------
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k);
  return e;
}
const COLORS = ["#3b82f6", "#e5534b", "#34c27a", "#a371f7", "#f0a91e", "#14b8a6", "#ec4899", "#64748b"];
function colorFor(name = "?") { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; }
function avatar(name, online = null) {
  const a = el("div", { class: "avatar", text: (name || "?")[0].toUpperCase() });
  a.style.background = colorFor(name);
  if (online !== null) a.append(el("span", { class: "dot" + (online ? " on" : "") }));
  return a;
}
function hours(ms = 0) {
  const m = Math.round(ms / 60000);
  if (m < 1) return "< 1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}
function ago(ts) {
  if (!ts) return "a while ago";
  const s = (Date.now() - ts.toMillis()) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
// online = the launcher reported in during the last 3 minutes
function statusText(st) {
  if (!st) return { text: "Offline", playing: false, online: false };
  const fresh = st.lastSeen && Date.now() - st.lastSeen.toMillis() < 3 * 60 * 1000;
  // while a game is on screen the launcher can't check in, so "playing" counts for up to 12 hours
  const playingNow = st.playing && st.since && Date.now() - st.since.toMillis() < 12 * 3600 * 1000;
  if (playingNow) return { text: `Playing ${st.playing}` + (st.since ? ` · ${hours(Date.now() - st.since.toMillis())}` : ""), playing: true, online: true };
  if (fresh) return { text: "Online", playing: false, online: true };
  return { text: `Last seen ${ago(st.lastSeen)}`, playing: false, online: false };
}
async function username(uid) {
  if (nameCache[uid]) return nameCache[uid];
  const s = await getDoc(doc(db, "users", uid));
  return (nameCache[uid] = s.exists() ? s.data().username : "Unknown");
}
function clearView() { stops.forEach((f) => f()); stops = []; main.replaceChildren(); }
const chatId = (a, b) => [a, b].sort().join("_");

// ---------- sign in / create account ----------
let mode = "in";
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
  mode = t.dataset.mode;
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
  $("userRow").hidden = mode !== "up";
  $("authBtn").textContent = mode === "up" ? "Create Account" : "Sign In";
  $("password").autocomplete = mode === "up" ? "new-password" : "current-password";
  $("authMsg").textContent = "";
}));

function niceError(e) {
  const c = e.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "Wrong email or password.";
  if (c.includes("email-already-in-use")) return "That email already has an account. Sign in instead.";
  if (c.includes("weak-password")) return "Use at least 6 characters for the password.";
  if (c.includes("invalid-email")) return "That email doesn't look right.";
  if (c.includes("too-many-requests")) return "Too many tries. Wait a minute and try again.";
  return e.message || "Something went wrong.";
}

$("authForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const msg = $("authMsg"); msg.className = "msg"; msg.textContent = "";
  const email = $("email").value.trim(), pass = $("password").value;
  try {
    if (mode === "in") { await signInWithEmailAndPassword(auth, email, pass); return; }
    const name = $("username").value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) { msg.textContent = "Username: 3 to 20 letters, numbers or _."; return; }
    creating = true;
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    try {
      await setDoc(doc(db, "usernames", name.toLowerCase()), { uid: cred.user.uid });
    } catch (e) {
      await deleteUser(cred.user); creating = false;
      msg.textContent = "That username is taken. Pick another one."; return;
    }
    await setDoc(doc(db, "users", cred.user.uid), { username: name, color: colorFor(name), createdAt: serverTimestamp() });
    creating = false;
    start(cred.user);
  } catch (e) { creating = false; msg.textContent = niceError(e); }
});
$("forgot").addEventListener("click", async () => {
  const msg = $("authMsg"); const email = $("email").value.trim();
  if (!email) { msg.className = "msg"; msg.textContent = "Type your email above first."; return; }
  try { await sendPasswordResetEmail(auth, email); msg.className = "msg ok"; msg.textContent = "Check your email for a reset link."; }
  catch (e) { msg.className = "msg"; msg.textContent = niceError(e); }
});
$("signOut").addEventListener("click", () => signOut(auth));

let creating = false;
onAuthStateChanged(auth, (user) => {
  if (!user) { me = null; clearView(); $("app").hidden = true; $("auth").hidden = false; return; }
  if (!creating) start(user);
});

async function start(user) {
  const s = await getDoc(doc(db, "users", user.uid));
  if (!s.exists()) {
    // signed up in the launcher but never picked a name? ask for one
    const name = prompt("Pick a username (3 to 20 letters, numbers or _):") || "";
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) { signOut(auth); return; }
    try { await setDoc(doc(db, "usernames", name.toLowerCase()), { uid: user.uid }); }
    catch (e) { alert("That username is taken."); signOut(auth); return; }
    await setDoc(doc(db, "users", user.uid), { username: name, color: colorFor(name), createdAt: serverTimestamp() });
    me = { uid: user.uid, username: name };
  } else me = { uid: user.uid, username: s.data().username };
  nameCache[me.uid] = me.username;
  $("meName").textContent = me.username;
  $("auth").hidden = true; $("app").hidden = false;
  show("friends");
  watchCalls();
}

// ---------- navigation ----------
document.querySelectorAll(".nav").forEach((b) => b.addEventListener("click", () => show(b.dataset.view)));
function show(view, arg) {
  document.querySelectorAll(".nav").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  clearView();
  ({ friends: viewFriends, messages: viewMessages, community: viewCommunity, me: viewMe, profile: viewProfile, chat: viewChat, room: viewRoom })[view](arg);
}

// ---------- friends ----------
function viewFriends() {
  const addInput = el("input", { placeholder: "Friend's username", maxlength: "20" });
  const addMsg = el("p", { class: "msg" });
  const add = async () => {
    addMsg.className = "msg"; addMsg.textContent = "";
    const name = addInput.value.trim().toLowerCase();
    if (!name) return;
    const u = await getDoc(doc(db, "usernames", name));
    if (!u.exists()) { addMsg.textContent = "No one has that username."; return; }
    const uid = u.data().uid;
    if (uid === me.uid) { addMsg.textContent = "That's you!"; return; }
    if ((await getDoc(doc(db, "users", me.uid, "friends", uid))).exists()) { addMsg.textContent = "You're already friends."; return; }
    // they already asked you? then this accepts it
    if ((await getDoc(doc(db, "users", me.uid, "requests", uid))).exists()) { await accept(uid); addMsg.className = "msg ok"; addMsg.textContent = "You're now friends!"; return; }
    await setDoc(doc(db, "users", uid, "requests", me.uid), { fromName: me.username, at: serverTimestamp() });
    addMsg.className = "msg ok"; addMsg.textContent = "Friend request sent."; addInput.value = "";
  };
  const reqList = el("div", { class: "list" });
  const friendList = el("div", { class: "list" });
  main.append(
    el("h2", { text: "Friends" }),
    el("div", { class: "row" }, addInput, el("button", { class: "primary", text: "Add Friend", onclick: add })),
    addMsg,
    el("h3", { text: "Friend requests" }), reqList,
    el("h3", { text: "Your friends" }), friendList,
  );
  stops.push(onSnapshot(collection(db, "users", me.uid, "requests"), (snap) => {
    reqList.replaceChildren();
    if (snap.empty) reqList.append(el("div", { class: "empty", text: "No requests right now." }));
    snap.forEach((d) => {
      const from = d.id, name = d.data().fromName;
      reqList.append(el("div", { class: "item" }, avatar(name),
        el("div", { class: "grow" }, el("div", { class: "name", text: name }), el("div", { class: "sub", text: "wants to be friends" })),
        el("button", { class: "primary", text: "Accept", onclick: () => accept(from) }),
        el("button", { class: "secondary", text: "Decline", onclick: () => deleteDoc(doc(db, "users", me.uid, "requests", from)) })));
    });
  }));
  const rows = {};
  stops.push(onSnapshot(collection(db, "users", me.uid, "friends"), (snap) => {
    friendList.replaceChildren();
    if (snap.empty) friendList.append(el("div", { class: "empty", text: "No friends yet. Add one by username above." }));
    snap.forEach(async (d) => {
      const uid = d.id;
      const row = el("div", { class: "item click", onclick: () => show("profile", uid) });
      friendList.append(row);
      const name = await username(uid);
      const sub = el("div", { class: "sub", text: "…" });
      const av = avatar(name, false);
      row.append(av, el("div", { class: "grow" }, el("div", { class: "name", text: name }), sub),
        el("button", { class: "secondary", text: "Message", onclick: (e) => { e.stopPropagation(); show("chat", uid); } }));
      rows[uid]?.(); // stop an older status listener for this friend
      rows[uid] = onSnapshot(doc(db, "users", uid, "status", "now"), (s) => {
        const st = statusText(s.exists() ? s.data() : null);
        sub.textContent = st.text; sub.className = "sub" + (st.playing ? " playing" : "");
        av.querySelector(".dot").className = "dot" + (st.online ? " on" : "");
      });
      stops.push(rows[uid]);
    });
  }));
}

async function accept(from) {
  const b = writeBatch(db);
  b.set(doc(db, "users", me.uid, "friends", from), { since: serverTimestamp() });
  b.set(doc(db, "users", from, "friends", me.uid), { since: serverTimestamp() });
  b.delete(doc(db, "users", me.uid, "requests", from));
  await b.commit();
}

// ---------- a friend's profile ----------
async function viewProfile(uid) {
  const name = await username(uid);
  const status = el("div", { class: "sub" });
  const games = el("div", { class: "list" });
  const acts = el("div", { class: "list" });
  main.append(
    el("button", { class: "link back", text: "← Friends", onclick: () => show("friends") }),
    el("div", { class: "item" }, avatar(name), el("div", { class: "grow" }, el("div", { class: "name", text: name }), status),
      el("button", { class: "primary", text: "Message", onclick: () => show("chat", uid) }),
      el("button", { class: "secondary", text: "🎙 Voice Chat", onclick: () => startCall(uid, name) }),
      el("button", { class: "danger", text: "Remove", onclick: async () => {
        if (!confirm(`Remove ${name} from your friends?`)) return;
        const b = writeBatch(db);
        b.delete(doc(db, "users", me.uid, "friends", uid)); b.delete(doc(db, "users", uid, "friends", me.uid));
        await b.commit(); show("friends");
      } })),
    el("h3", { text: "Games" }), games,
    el("h3", { text: "Recent activity" }), acts,
  );
  stops.push(onSnapshot(doc(db, "users", uid, "status", "now"), (s) => {
    const st = statusText(s.exists() ? s.data() : null);
    status.textContent = st.text; status.className = "sub" + (st.playing ? " playing" : "");
  }));
  fillGames(games, await getDocs(query(collection(db, "users", uid, "games"), where("hidden", "==", false))), false);
  fillActivity(acts, await getDocs(query(collection(db, "users", uid, "activity"), orderBy("at", "desc"), limit(30))));
}

function fillGames(box, snap, mine) {
  box.replaceChildren();
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.playMs || 0) - (a.playMs || 0));
  if (!list.length) box.append(el("div", { class: "empty", text: mine ? "Link HRSLauncher to your account (Settings > HRS Account) and your games show up here." : "No games to show." }));
  for (const g of list) {
    const row = el("div", { class: "item" },
      el("div", { class: "grow" }, el("div", { class: "name", text: g.name }),
        el("div", { class: "sub", text: (g.emulator ? `${g.emulator} · ` : "") + (g.lastPlayed ? `Last played ${ago(g.lastPlayed)}` : "Not played yet") })),
      el("div", { class: "hours", text: hours(g.playMs) }));
    if (mine) {
      const t = el("button", { class: "toggle" + (g.hidden ? " off" : ""), text: g.hidden ? "Hidden" : "Shown" });
      t.onclick = async () => {
        const hide = !g.hidden;
        await updateDoc(doc(db, "users", me.uid, "games", g.id), { hidden: hide });
        if (hide) { // its history goes too, so friends can't see it there
          const acts = await getDocs(query(collection(db, "users", me.uid, "activity"), where("gameId", "==", g.id)));
          const b = writeBatch(db); acts.forEach((a) => b.delete(a.ref)); await b.commit();
        }
        g.hidden = hide; t.textContent = hide ? "Hidden" : "Shown"; t.className = "toggle" + (hide ? " off" : "");
      };
      const rm = el("button", { class: "danger", text: "Remove" });
      rm.onclick = async () => {
        if (!confirm(`Remove ${g.name} and its play history from your profile? (If it's still in HRSLauncher on a device, remove it there too, or it comes back next time that device syncs.)`)) return;
        const acts = await getDocs(query(collection(db, "users", me.uid, "activity"), where("gameId", "==", g.id)));
        const b = writeBatch(db); acts.forEach((a) => b.delete(a.ref)); b.delete(doc(db, "users", me.uid, "games", g.id)); await b.commit();
        row.remove();
      };
      row.append(t, rm);
    }
    box.append(row);
  }
}
function fillActivity(box, snap) {
  box.replaceChildren();
  if (snap.empty) box.append(el("div", { class: "empty", text: "Nothing played yet." }));
  snap.forEach((d) => {
    const a = d.data();
    box.append(el("div", { class: "item" }, el("div", { class: "grow" }, el("div", { class: "name", text: a.name }),
      el("div", { class: "sub", text: `Played ${hours(a.ms)} · ${ago(a.at)}` }))));
  });
}

// ---------- my profile ----------
async function viewMe() {
  const games = el("div", { class: "list" });
  const acts = el("div", { class: "list" });
  main.append(
    el("h2", { text: me.username }),
    el("p", { class: "muted", text: "Hidden games never show to friends: not in your games, your activity, or what you're playing." }),
    el("h3", { text: "My games" }), games,
    el("h3", { text: "My activity" }), acts,
  );
  fillGames(games, await getDocs(collection(db, "users", me.uid, "games")), true);
  fillActivity(acts, await getDocs(query(collection(db, "users", me.uid, "activity"), orderBy("at", "desc"), limit(50))));
}

// ---------- messages ----------
async function viewMessages() {
  const list = el("div", { class: "list" });
  main.append(el("h2", { text: "Messages" }), list);
  const snap = await getDocs(collection(db, "users", me.uid, "friends"));
  if (snap.empty) list.append(el("div", { class: "empty", text: "Add friends to message them." }));
  for (const d of snap.docs) {
    const name = await username(d.id);
    list.append(el("div", { class: "item click", onclick: () => show("chat", d.id) }, avatar(name),
      el("div", { class: "grow" }, el("div", { class: "name", text: name }), el("div", { class: "sub", text: "Open chat" }))));
  }
}

function chatBox(path, title, back, canPost, mineCheck) {
  const log = el("div", { class: "chat-log" });
  const input = el("textarea", { rows: "1", maxlength: canPost === "room" ? "500" : "1000", placeholder: "Write a message" });
  const send = async () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    const data = { from: me.uid, text, at: serverTimestamp() };
    if (canPost === "room") data.fromName = me.username;
    try { await addDoc(collection(db, ...path), data); } catch (e) { alert("Couldn't send: " + e.message); input.value = text; }
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
  main.append(el("button", { class: "link back", text: back[0], onclick: back[1] }), el("h2", { text: title }),
    el("div", { class: "chat" }, log, el("div", { class: "chat-form" }, input, el("button", { class: "primary", text: "Send", onclick: send }))));
  stops.push(onSnapshot(query(collection(db, ...path), orderBy("at", "desc"), limit(150)), (snap) => {
    log.replaceChildren();
    snap.docs.slice().reverse().forEach((d) => {
      const m = d.data();
      const mine = m.from === me.uid;
      const b = el("div", { class: "bubble" + (mine ? " mine" : "") });
      if (m.fromName && !mine) b.append(el("div", { class: "who", text: m.fromName }));
      b.append(document.createTextNode(m.text));
      log.append(b);
    });
    log.scrollTop = log.scrollHeight;
  }));
}

async function viewChat(uid) {
  const name = await username(uid);
  chatBox(["chats", chatId(me.uid, uid), "messages"], name, ["← Messages", () => show("messages")], "chat");
  main.querySelector("h2").append(" ", el("button", { class: "secondary", text: "🎙 Voice Chat", onclick: () => startCall(uid, name) }));
}

// ---------- voice chat (WebRTC; HRS Online only passes the call setup, voices go device to device) ----------
const ICE = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] };
let call = null; // { uid, name, pc, stream, stops, started }
const callBar = el("div", { id: "callBar" }); callBar.hidden = true;
document.body.append(callBar);
function drawCallBar(text, buttons = []) {
  callBar.replaceChildren();
  if (!text) { callBar.hidden = true; return; }
  callBar.hidden = false;
  callBar.append(el("span", { text }), ...buttons);
}
function callDoc(uid) { return doc(db, "calls", chatId(me.uid, uid)); }

async function micStream() {
  try { return await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { alert("Voice chat needs your microphone."); return null; }
}
function newPeer(uid, mySide, theirSide, stream) {
  const pc = new RTCPeerConnection(ICE);
  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  const audio = new Audio(); audio.autoplay = true;
  pc.ontrack = (e) => { audio.srcObject = e.streams[0]; };
  pc.onicecandidate = (e) => { if (e.candidate) addDoc(collection(db, "calls", chatId(me.uid, uid), mySide), { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex }); };
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") hangUp(); };
  const stops = [onSnapshot(collection(db, "calls", chatId(me.uid, uid), theirSide), (snap) => {
    snap.docChanges().forEach((c) => { if (c.type === "added") { const d = c.doc.data(); pc.addIceCandidate({ candidate: d.candidate, sdpMid: d.sdpMid, sdpMLineIndex: d.sdpMLineIndex }).catch(() => {}); } });
  })];
  return { pc, stops, audio };
}
function connectedBar() {
  const mute = el("button", { class: "secondary", text: "Mute" });
  mute.onclick = () => { const t = call.stream.getAudioTracks()[0]; t.enabled = !t.enabled; mute.textContent = t.enabled ? "Mute" : "Unmute"; };
  drawCallBar(`🎙 Voice chat with ${call.name}`, [mute, el("button", { class: "danger", text: "Hang Up", onclick: () => hangUp() })]);
}
async function startCall(uid, name) {
  if (call) return;
  const stream = await micStream(); if (!stream) return;
  for (const side of ["callerCandidates", "calleeCandidates"]) {
    const old = await getDocs(collection(db, "calls", chatId(me.uid, uid), side));
    const b = writeBatch(db); old.forEach((d) => b.delete(d.ref)); await b.commit();
  }
  const { pc, stops, audio } = newPeer(uid, "callerCandidates", "calleeCandidates", stream);
  call = { uid, name, pc, stream, stops, audio };
  const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
  await setDoc(callDoc(uid), { from: me.uid, to: uid, state: "ringing", offer: offer.sdp, answer: null, at: serverTimestamp() });
  drawCallBar(`Calling ${name}…`, [el("button", { class: "danger", text: "Cancel", onclick: () => hangUp() })]);
  let answered = false;
  const timeout = setTimeout(() => { if (!answered) hangUp(); }, 60000);
  stops.push(onSnapshot(callDoc(uid), async (s) => {
    const d = s.data();
    if (!d || d.state === "ended") { clearTimeout(timeout); return hangUp(true); }
    if (!answered && d.answer) { answered = true; clearTimeout(timeout); await pc.setRemoteDescription({ type: "answer", sdp: d.answer }); connectedBar(); }
  }));
}
async function answerCall(uid, name, offerSdp) {
  stopRinging();
  const stream = await micStream(); if (!stream) return declineCall(uid);
  const { pc, stops, audio } = newPeer(uid, "calleeCandidates", "callerCandidates", stream);
  call = { uid, name, pc, stream, stops, audio };
  await pc.setRemoteDescription({ type: "offer", sdp: offerSdp });
  const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
  await updateDoc(callDoc(uid), { answer: ans.sdp, state: "active" });
  connectedBar();
  stops.push(onSnapshot(callDoc(uid), (s) => { const d = s.data(); if (!d || d.state === "ended") hangUp(true); }));
}
function declineCall(uid) { stopRinging(); updateDoc(callDoc(uid), { state: "ended" }).catch(() => {}); drawCallBar(null); }
function hangUp(remote = false) {
  if (!call) { drawCallBar(null); return; }
  const c = call; call = null;
  if (!remote) updateDoc(callDoc(c.uid), { state: "ended" }).catch(() => {});
  c.stops.forEach((f) => f()); c.pc.close(); c.stream.getTracks().forEach((t) => t.stop()); c.audio.srcObject = null;
  drawCallBar(null);
}
// ---------- ringing: a ringtone, plus a notification (desktop app: a system notification) ----------
let ringing = null; // { uid, timer, ctx, note }
function startRinging(uid, name) {
  if (ringing && ringing.uid === uid) return;
  stopRinging();
  const r = { uid };
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    r.ctx = new AC();
    const beep = () => {
      const t = r.ctx.currentTime;
      [0, 0.25].forEach((o) => {
        const os = r.ctx.createOscillator(), g = r.ctx.createGain();
        os.type = "sine"; os.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, t + o);
        g.gain.exponentialRampToValueAtTime(0.25, t + o + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + o + 0.2);
        os.connect(g).connect(r.ctx.destination); os.start(t + o); os.stop(t + o + 0.22);
      });
    };
    beep(); r.timer = setInterval(beep, 2000);
  } catch (e) { /* no sound available */ }
  if (window.hrsDesktop) window.hrsDesktop.incomingCall(name);
  else if ("Notification" in window && Notification.permission === "granted") {
    try {
      r.note = new Notification(`${name} is calling`, { body: "Voice chat on HRS Online", tag: "hrs-call-" + uid, requireInteraction: true });
      r.note.onclick = () => { window.focus(); r.note.close(); };
    } catch (e) { /* notifications not allowed here */ }
  }
  ringing = r;
}
function stopRinging() {
  if (!ringing) return;
  clearInterval(ringing.timer);
  if (ringing.ctx) ringing.ctx.close().catch(() => {});
  if (ringing.note) ringing.note.close();
  if (window.hrsDesktop) window.hrsDesktop.callOver();
  ringing = null;
}
// In a browser, ask once (on the first click) so calls can show a notification.
if (!window.hrsDesktop && "Notification" in window && Notification.permission === "default") {
  document.addEventListener("click", () => { Notification.requestPermission().catch(() => {}); }, { once: true });
}

// a friend calling you: watched for every friend while you're signed in
let ringStops = [];
function watchCalls() {
  ringStops.forEach((f) => f()); ringStops = [];
  ringStops.push(onSnapshot(collection(db, "users", me.uid, "friends"), (snap) => {
    ringStops.slice(1).forEach((f) => f()); ringStops = ringStops.slice(0, 1);
    snap.forEach((f) => {
      const uid = f.id;
      ringStops.push(onSnapshot(callDoc(uid), async (s) => {
        const d = s.data();
        if (!d || call) return;
        const fresh = d.at && Date.now() - d.at.toMillis() < 45000;
        if (d.state === "ringing" && d.to === me.uid && fresh) {
          const name = await username(uid);
          drawCallBar(`${name} wants to voice chat`, [
            el("button", { class: "primary", text: "Answer", onclick: () => answerCall(uid, name, d.offer) }),
            el("button", { class: "danger", text: "Decline", onclick: () => declineCall(uid) }),
          ]);
          startRinging(uid, name);
        } else {
          if (ringing && ringing.uid === uid) stopRinging();
          if (!call && callBar.textContent.includes("wants to voice chat")) drawCallBar(null);
        }
      }));
    });
  }));
}

// ---------- community ----------
async function viewCommunity() {
  const list = el("div", { class: "list" });
  main.append(el("h2", { text: "Community" }), el("p", { class: "muted", text: "Public chat rooms for everyone on HRSLauncher. You can read them in the launcher too." }), list);
  const snap = await getDocs(query(collection(db, "rooms"), orderBy("order")));
  snap.forEach((d) => list.append(el("div", { class: "item click", onclick: () => show("room", d.id) },
    el("div", { class: "grow" }, el("div", { class: "name", text: "# " + d.data().name }), el("div", { class: "sub", text: d.data().description })))));
}
async function viewRoom(id) {
  const r = await getDoc(doc(db, "rooms", id));
  chatBox(["rooms", id, "messages"], "# " + (r.exists() ? r.data().name : id), ["← Community", () => show("community")], "room");
}
