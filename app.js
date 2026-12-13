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
// icons (inline SVG, never emojis)
const ICONS = {
  mic: '<path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V22h2v-3.1A7 7 0 0 0 19 12Z"/>',
  back: '<path d="M15.4 4.6 8 12l7.4 7.4 1.4-1.4-6-6 6-6Z"/>',
  trash: '<path d="M9 3h6l1 2h4v2H4V5h4Zm-3 6h12l-1 12H7Zm4 2v8h1.5v-8Zm3.5 0v8H15v-8Z"/>',
  chat: '<path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z"/>',
  phoneOff: '<path d="M12 9c-1.6 0-3.1.3-4.6.7v3.1c0 .4-.2.7-.6.9-.9.5-1.8 1-2.5 1.7a1 1 0 0 1-1.4 0L.3 12.7a1 1 0 0 1 0-1.4C3.4 8.4 7.5 6.8 12 6.8s8.6 1.6 11.7 4.5a1 1 0 0 1 0 1.4l-2.6 2.6a1 1 0 0 1-1.4 0c-.7-.7-1.6-1.2-2.5-1.7a1 1 0 0 1-.6-.9V9.7C15.1 9.3 13.6 9 12 9Z"/>',
  phone: '<path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.2 11.4 11.4 0 0 0 3.6.6 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.2.2 2.4.6 3.6a1 1 0 0 1-.3 1Z"/>',
  micOff: '<path d="M19 11h-1.7c0 .7-.2 1.4-.4 2l1.2 1.2c.6-1 .9-2 .9-3.2Zm-4 .2V5a3 3 0 0 0-6 0v.2ZM4.3 3 3 4.3l6 6V11a3 3 0 0 0 4.2 2.8l1.6 1.6A5 5 0 0 1 7 11H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 2.9-1.1L19.7 21l1.3-1.3Z"/>',
  download: '<path d="M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4 3.3 3.3Zm-7 14h2v2h12v-2h2v4H4Z"/>',
  android: '<path d="M17.6 9.5 19.4 6.4a.4.4 0 0 0-.7-.4l-1.8 3.2a11 11 0 0 0-9.8 0L5.3 6a.4.4 0 0 0-.7.4l1.8 3.1A10.4 10.4 0 0 0 1 18h22a10.4 10.4 0 0 0-5.4-8.5ZM7 15.3a1 1 0 1 1 1-1 1 1 0 0 1-1 1Zm10 0a1 1 0 1 1 1-1 1 1 0 0 1-1 1Z"/>',
  windows: '<path d="M3 5.5 10.4 4.5v7H3Zm8.4-1.1L21 3v8.5h-9.6ZM3 12.5h7.4v7L3 18.5Zm8.4 0H21V21l-9.6-1.4Z"/>',
  apple: '<path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9a4.8 4.8 0 0 0-3.8-2c-1.6-.2-3.1.9-3.9.9s-2-.9-3.4-.9a5 5 0 0 0-4.2 2.6c-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6s1.8-.8 3.3-.8 2 .8 3.4.8 2.2-1.3 3.1-2.5a10.6 10.6 0 0 0 1.4-2.9 4.5 4.5 0 0 1-2.6-4.1ZM14 4.9A4.5 4.5 0 0 0 15 1.6a4.6 4.6 0 0 0-3 1.6 4.3 4.3 0 0 0-1.1 3.2A3.8 3.8 0 0 0 14 4.9Z"/>',
  game: '<path d="M7 6h10a5 5 0 0 1 4.9 6l-1 4.6a2.6 2.6 0 0 1-4.4 1.2L14 15h-4l-2.5 2.8a2.6 2.6 0 0 1-4.4-1.2l-1-4.6A5 5 0 0 1 7 6Zm1 3v2H6v2h2v2h2v-2h2v-2h-2V9Zm8 1a1 1 0 1 0 1 1 1 1 0 0 0-1-1Zm-2 2a1 1 0 1 0 1 1 1 1 0 0 0-1-1Z"/>',
};
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = ICONS[name];   // fixed markup from above, never user text
  return s;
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

// No slurs in community chats or usernames. The database rules (noSlurs in firestore.rules) enforce
// the same check; this one just explains why a message isn't sent.
const SLUR_ANYWHERE = /^.*(n+i+g+g+|f+a+g+g*o+t).*$/;
const SLUR_WORDS = /^.* (n+i+g+a+|f+a+g+(o+t+)?|d+y+k+e+|t+r+a+n+n+(y+|i+e+)|r+e+t+a+r+d+(e+d+)?|k+i+k+e+|s+p+i+c+k*|c+h+i+n+k+|g+o+o+k+|c+o+o+n+|w+e+t+b+a+c+k+|b+e+a+n+e+r+|p+a+k+i+|r+a+g+h+e+a+d+|t+o+w+e+l+h+e+a+d+|j+i+g+a+b+o+o+)s* .*$/;
function hasSlur(t) {
  const n = t.toLowerCase().replace(/@/g, "a").replace(/[$]/g, "s").replace(/0/g, "o").replace(/[1!|]/g, "i")
    .replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t");
  return SLUR_ANYWHERE.test(n.replace(/[^a-z]/g, "")) || SLUR_WORDS.test(" " + n.replace(/[^a-z]+/g, " ") + " ");
}

$("authForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const msg = $("authMsg"); msg.className = "msg"; msg.textContent = "";
  const email = $("email").value.trim(), pass = $("password").value;
  try {
    if (mode === "in") { await signInWithEmailAndPassword(auth, email, pass); return; }
    const name = $("username").value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) { msg.textContent = "Username: 3 to 20 letters, numbers or _."; return; }
    if (hasSlur(name.replace(/_/g, " "))) { msg.textContent = "That username isn't allowed. Pick another one."; return; }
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
  ({ friends: viewFriends, messages: viewMessages, community: viewCommunity, me: viewMe, downloads: viewDownloads, profile: viewProfile, chat: viewChat, room: viewRoom })[view](arg);
}

// ---------- downloads ----------
const DOWNLOADS = [
  { ic: "android", name: "HRSLauncher", sub: "For Android handhelds and phones (.apk)", url: "https://github.com/aserect/HRSLauncher/releases/latest/download/HRSLauncher.apk" },
  { ic: "windows", name: "HRS Online for Windows", sub: "Chat, community and voice chat, with call notifications", url: "https://github.com/aserect/hrs/releases/latest/download/HRS-Online-Windows.exe" },
  { ic: "apple", name: "HRS Online for Mac", sub: "Chat, community and voice chat, with call notifications", url: "https://github.com/aserect/hrs/releases/latest/download/HRS-Online-Mac.dmg" },
];
function downloadCards() {
  return el("div", { class: "downloads" }, DOWNLOADS.map((d) =>
    el("a", { class: "dl", href: d.url, rel: "noopener" },
      el("div", { class: "dl-ic" }, icon(d.ic)),
      el("div", { class: "grow" }, el("div", { class: "name", text: d.name }), el("div", { class: "sub", text: d.sub })),
      el("div", { class: "dl-go" }, icon("download")))));
}
function viewDownloads() {
  main.append(
    el("h2", { text: "Get the Apps" }),
    downloadCards(),
    el("h3", { text: "Installing" }),
    el("p", { class: "muted", text: "Android: open the .apk and allow installing from your browser or file manager. After that, HRSLauncher updates itself." }),
    el("p", { class: "muted", text: "Windows: nothing to install, just double-click the .exe (keep it somewhere easy to find, like your Desktop). If a blue \"Windows protected your PC\" box appears, click More info, then Run anyway." }),
    el("p", { class: "muted", text: "Mac: open the .dmg and drag HRS Online into Applications. The first time, right-click the app and choose Open." }),
  );
}
// the sign-in page shows the downloads too
document.getElementById("heroDownloads")?.append(downloadCards());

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
    el("button", { class: "link back", onclick: () => show("friends") }, icon("back"), "Friends"),
    el("div", { class: "item" }, avatar(name), el("div", { class: "grow" }, el("div", { class: "name", text: name }), status),
      el("button", { class: "primary", onclick: () => show("chat", uid) }, icon("chat"), "Message"),
      el("button", { class: "secondary", onclick: () => startCall(uid, name) }, icon("mic"), "Voice Chat"),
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
  fillGames(games, await getDocs(query(collection(db, "users", uid, "games"), where("hidden", "==", false))), false, uid);
  fillActivity(acts, await getDocs(query(collection(db, "users", uid, "activity"), orderBy("at", "desc"), limit(30))), uid);
}

// the icon and banner a player set up for a game in HRSLauncher (users/{uid}/gameArt/{gameId})
const artCache = {};
function gameArt(uid, gameId) {
  if (!gameId) return Promise.resolve(null);
  const k = uid + "/" + gameId;
  if (!artCache[k]) artCache[k] = getDoc(doc(db, "users", uid, "gameArt", gameId)).then((s) => (s.exists() ? s.data() : null)).catch(() => null);
  return artCache[k];
}
function safeImage(url) { return typeof url === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url) ? url : null; }
// a row for a game: its banner behind, its icon on the left
function gameRow(uid, gameId, ...kids) {
  const ic = el("div", { class: "gicon" }, icon("game"));
  const row = el("div", { class: "item game" }, el("div", { class: "gbanner" }), ic, ...kids);
  gameArt(uid, gameId).then((a) => {
    const i = safeImage(a && a.icon), b = safeImage(a && a.banner);
    if (i) { ic.replaceChildren(el("img", { src: i, alt: "" })); }
    if (b) { row.querySelector(".gbanner").style.backgroundImage = `url("${b}")`; row.classList.add("has-banner"); }
  });
  return row;
}

function fillGames(box, snap, mine, uid) {
  box.replaceChildren();
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.playMs || 0) - (a.playMs || 0));
  if (!list.length) box.append(el("div", { class: "empty", text: mine ? "Link HRSLauncher to your account (Settings > HRS Account) and your games show up here." : "No games to show." }));
  for (const g of list) {
    const row = gameRow(uid, g.id,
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
function fillActivity(box, snap, uid) {
  box.replaceChildren();
  if (snap.empty) box.append(el("div", { class: "empty", text: "Nothing played yet." }));
  snap.forEach((d) => {
    const a = d.data();
    box.append(gameRow(uid, a.gameId, el("div", { class: "grow" }, el("div", { class: "name", text: a.name }),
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
  fillGames(games, await getDocs(collection(db, "users", me.uid, "games")), true, me.uid);
  fillActivity(acts, await getDocs(query(collection(db, "users", me.uid, "activity"), orderBy("at", "desc"), limit(50))), me.uid);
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
    if (canPost === "room" && hasSlur(text)) {
      alert("That message has a word that isn't allowed in community chats. Change it and try again.");
      return;
    }
    input.value = "";
    const data = { from: me.uid, text, at: serverTimestamp() };
    if (canPost === "room") data.fromName = me.username;
    try { await addDoc(collection(db, ...path), data); } catch (e) { alert("Couldn't send: " + e.message); input.value = text; }
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
  main.append(el("button", { class: "link back", onclick: back[1] }, icon("back"), back[0]), el("h2", { text: title }),
    el("div", { class: "chat" }, log, el("div", { class: "chat-form" }, input, el("button", { class: "primary", text: "Send", onclick: send }))));
  stops.push(onSnapshot(query(collection(db, ...path), orderBy("at", "desc"), limit(150)), (snap) => {
    log.replaceChildren();
    snap.docs.slice().reverse().forEach((d) => {
      const m = d.data();
      const mine = m.from === me.uid;
      const b = el("div", { class: "bubble" + (mine ? " mine" : "") });
      if (m.fromName && !mine) b.append(el("div", { class: "who", text: m.fromName }));
      b.append(document.createTextNode(m.text));
      if (mine) {
        // your own messages can be deleted (for everyone)
        b.append(el("button", { class: "del", title: "Delete message", "aria-label": "Delete message", onclick: async () => {
          if (!confirm("Delete this message? It's deleted for everyone.")) return;
          try { await deleteDoc(d.ref); } catch (e) { alert("Couldn't delete: " + e.message); }
        } }, icon("trash")));
      }
      log.append(b);
    });
    log.scrollTop = log.scrollHeight;
  }));
}

async function viewChat(uid) {
  const name = await username(uid);
  chatBox(["chats", chatId(me.uid, uid), "messages"], name, ["Messages", () => show("messages")], "chat");
  main.querySelector("h2").append(" ", el("button", { class: "secondary", onclick: () => startCall(uid, name) }, icon("mic"), "Voice Chat"));
}

// ---------- voice chat (WebRTC; HRS Online only passes the call setup, voices go device to device) ----------
const ICE = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] };
let call = null; // { uid, name, pc, stream, stops, started }
const callBar = el("div", { id: "callBar" }); callBar.hidden = true;
document.body.append(callBar);
function drawCallBar(text, buttons = [], ic = "mic") {
  callBar.replaceChildren();
  if (!text) { callBar.hidden = true; return; }
  callBar.hidden = false;
  callBar.append(icon(ic), el("span", { text }), ...buttons);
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
  const mute = el("button", { class: "secondary" }, icon("micOff"), "Mute");
  mute.onclick = () => {
    const t = call.stream.getAudioTracks()[0]; t.enabled = !t.enabled;
    mute.replaceChildren(icon(t.enabled ? "micOff" : "mic"), t.enabled ? "Mute" : "Unmute");
  };
  drawCallBar(`Voice chat with ${call.name}`, [mute, el("button", { class: "danger", onclick: () => hangUp() }, icon("phoneOff"), "Hang Up")]);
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
  drawCallBar(`Calling ${name}…`, [el("button", { class: "danger", onclick: () => hangUp() }, icon("phoneOff"), "Cancel")], "phone");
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
            el("button", { class: "primary", onclick: () => answerCall(uid, name, d.offer) }, icon("phone"), "Answer"),
            el("button", { class: "danger", onclick: () => declineCall(uid) }, icon("phoneOff"), "Decline"),
          ], "phone");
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
  chatBox(["rooms", id, "messages"], "# " + (r.exists() ? r.data().name : id), ["Community", () => show("community")], "room");
}
