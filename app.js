// app.js: Firebase login + cloud sync + Gemini AI for the study app.
// Does not touch the HTML or CSS. It replaces the app's functions at runtime.

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app-check.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, signOut
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-ai.js";

/* ====== 1. PASTE YOUR VALUES HERE ====== */
const firebaseConfig = {
  apiKey: "AIzaSyAutMSyZi3jd-rSA-gS6A49bFJl2HXbpEA",
  authDomain: "study-app-2a835.firebaseapp.com",
  projectId: "study-app-2a835",
  storageBucket: "study-app-2a835.firebasestorage.app",
  messagingSenderId: "652603344523",
  appId: "1:652603344523:web:dff685e5093b109e40f68e"
};
const RECAPTCHA_ENTERPRISE_KEY = "6Ld5Tk0uAAAAAPmeECwCOoOKcyMl58e9ck_0l-0Q";
const GEMINI_MODEL = "gemini-3.5-flash-lite"; // fast model; check firebase.google.com/docs/ai-logic/models for the current name
/* ======================================= */

const app = initializeApp(firebaseConfig);
initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_ENTERPRISE_KEY),
  isTokenAutoRefreshEnabled: true
});
const auth = getAuth(app);
const db = getFirestore(app);
const ai = getAI(app, { backend: new GoogleAIBackend() });
const model = getGenerativeModel(ai, { model: GEMINI_MODEL });

const LS_KEY = (typeof K !== "undefined" && K) ? K : "studyapp1";
const val = id => (document.getElementById(id) || { value: "" }).value.trim();
const say = m => { try { window.toast(m); } catch (e) { console.log(m); } };

/* ---------- Error messages ---------- */
function authMsg(e) {
  const c = (e && e.code) || "";
  if (c === "auth/invalid-credential" || c === "auth/wrong-password" || c === "auth/user-not-found") return "Wrong email or password.";
  if (c === "auth/email-already-in-use") return "An account with this email already exists. Log in instead.";
  if (c === "auth/weak-password") return "Password must be at least 6 characters.";
  if (c === "auth/invalid-email") return "Enter a valid email address.";
  if (c === "auth/network-request-failed") return "No internet connection.";
  if (c === "auth/too-many-requests") return "Too many attempts. Wait a moment and try again.";
  if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request") return "";
  if (c === "auth/unauthorized-domain") return "This domain is not authorised in Firebase.";
  return "Something went wrong. Try again.";
}

/* ---------- Login / signup (replaces the app's local-only versions) ---------- */
let pendingName = "";

async function googleIn() {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { const m = authMsg(e); if (m) say(m); }
}

window.signUp = async function (g) {
  if (g) return googleIn();
  const email = val("em").toLowerCase(), pw = val("pw");
  if (!email.includes("@") || email.length < 5) return say("Enter a valid email address");
  if (pw.length < 6) return say("Password must be at least 6 characters");
  pendingName = val("nm0");
  try { await createUserWithEmailAndPassword(auth, email, pw); }
  catch (e) { pendingName = ""; const m = authMsg(e); if (m) say(m); }
};

window.logIn = async function (g) {
  if (g) return googleIn();
  const email = val("em").toLowerCase(), pw = val("pw");
  if (!email) return say("Enter your email address");
  if (!pw) return say("Enter your password");
  try { await signInWithEmailAndPassword(auth, email, pw); }
  catch (e) { const m = authMsg(e); if (m) say(m); }
};

// Back up, sign out of Firebase, then remove this account's data from the device.
window.appSignOut = async function () {
  if (auth.currentUser && !(await pushNow()) && !forceOut) {
    forceOut = true;
    return say("Backup failed. Tap Sign out again to leave anyway.");
  }
  leaving = true; cloudReady = false; clearTimeout(syncTimer);
  try { await signOut(auth); }
  catch (e) { leaving = false; return say("Could not sign out. Try again."); }
  try { localStorage.removeItem(LS_KEY); sessionStorage.removeItem("counted"); } catch (e) {}
  location.reload();
};

/* ---------- Premium: owner access + OPay payments ---------- */
const BILLING_URL = ""; // paste your Cloudflare Worker URL here, no slash at the end
const OWNER = "utahf23@gmail.com";
const isOwner = u => !!u && u.emailVerified && (u.email || "").toLowerCase() === OWNER;
function grantOwner() { S.sub = { l: "Owner", p: 0, until: Date.now() + 3153600000000 }; S.needPop = 0; }

async function billing(path, body) {
  const token = await auth.currentUser.getIdToken();
  const r = await fetch(BILLING_URL + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body && JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Payment server error. Try again.");
  return j;
}

// The server decides who has Premium.
async function refreshPlan() {
  const u = auth.currentUser;
  if (!u) return null;
  if (isOwner(u)) { grantOwner(); save(); R(); return null; }
  if (!BILLING_URL) return null;
  try {
    const j = await billing("/entitlement");
    if (auth.currentUser !== u) return null;
    if (j.until) { S.sub = { l: j.plan, p: j.price, until: j.until }; if (j.until > Date.now()) S.needPop = 0; }
    else { S.sub = null; S.tier = "free"; }
    save(); R();
    return j;
  } catch (e) { console.warn("Plan check failed", e); return null; }
}

// After returning from OPay, wait for the payment to be confirmed.
async function afterPayment() {
  const ref = new URLSearchParams(location.search).get("pay");
  const first = await refreshPlan();
  if (!ref || !BILLING_URL) return;
  history.replaceState(null, "", location.pathname);
  let j = first;
  for (let i = 0; i < 6; i++) {
    if (j && j.refs.includes(ref)) return say("Payment confirmed. Premium is active.");
    await new Promise(r => setTimeout(r, 5000));
    j = await refreshPlan();
  }
  say("Payment not confirmed yet. If you were charged, reopen the app shortly.");
}

async function inPlayApp() { // Google Play does not allow OPay inside the Play Store app
  if (!("getDigitalGoodsService" in window)) return false;
  try { await window.getDigitalGoodsService("https://play.google.com/billing"); return true; }
  catch (e) { return false; }
}

let paying = false;
addEventListener("pageshow", () => { paying = false; });
window.buySub = async function () {
  const u = auth.currentUser;
  if (isOwner(u)) return say("Your account already has every plan.");
  if (!u) return say("Please log in first.");
  if (!BILLING_URL) return say("Payments are not set up yet.");
  if (paying) return;
  if (!navigator.onLine) return say("You are offline. Connect to subscribe.");
  paying = true;
  if (await inPlayApp()) { paying = false; return say("Subscriptions in the Android app are coming soon."); }
  const b = document.getElementById("pbs");
  if (b) { b.disabled = true; b.textContent = "Opening OPay..."; }
  try {
    await pushNow();
    const j = await billing("/opay/create", { plan: psub()[4] });
    location.assign(j.url);
  } catch (e) { paying = false; say(e.message); R(); }
};

if (BILLING_URL && typeof window.plans === "function") { // wording only, design unchanged
  const basePlans = window.plans;
  window.plans = () => basePlans().replace("Payments are not connected yet, so subscribing here is a preview.", "Payments are handled securely by OPay.");
}

/* ---------- Cloud sync (Firestore: users/{uid}/data/state) ---------- */
let cloudReady = false, syncTimer = null, leaving = false, forceOut = false;
const stateRef = uid => doc(db, "users", uid, "data", "state");

function snapshotJson() {
  const copy = Object.assign({}, S);
  delete copy.lib;   // large uploaded materials stay on this device for now
  delete copy.accts; // local-only account list is no longer used
  return JSON.stringify(copy);
}

async function pushNow() {
  const u = auth.currentUser;
  if (!u || !cloudReady || !navigator.onLine) return false;
  try {
    const json = snapshotJson();
    if (json.length > 900000) { console.warn("State too large for one Firestore document."); return false; }
    await setDoc(stateRef(u.uid), { json, updated: Date.now() });
    return true;
  } catch (e) { console.warn("Cloud save failed", e); return false; }
}

function queueSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushNow, 2500);
}

// Hook the app's own save() without editing it: it writes to localStorage.
const _setItem = Storage.prototype.setItem;
Storage.prototype.setItem = function (k, v) {
  _setItem.call(this, k, v);
  if (this === window.localStorage && k === LS_KEY) queueSync();
};
addEventListener("visibilitychange", () => { if (document.hidden) pushNow(); });

onAuthStateChanged(auth, async user => {
  cloudReady = false;
  if (leaving) return;
  // Never show or upload one account's data under another account.
  if (user && S.acct && S.acct.toLowerCase() !== (user.email || user.uid).toLowerCase()) {
    leaving = true;
    localStorage.removeItem(LS_KEY);
    location.reload();
    return;
  }
  let loaded = false;
  if (!user) {
    if (S.user) { S.user = 0; save(); R(); }
    return;
  }
  const keepLib = S.lib;
  try {
    const snap = await getDoc(stateRef(user.uid));
    if (snap.exists()) {
      S = JSON.parse(snap.data().json);
      if (keepLib) S.lib = keepLib;
    } else {
      S.needOnb = 1; S.needPop = 0; // brand-new account: show onboarding
    }
    loaded = true;
  } catch (e) {
    console.warn("Cloud load failed", e);
    say("Could not load your cloud data. Check your internet.");
  }
  const em = user.email || "";
  const nice = em ? em.split("@")[0] : "Student";
  S.name = user.displayName || pendingName || S.name || (nice[0].toUpperCase() + nice.slice(1));
  S.user = 1; S.acct = em || user.uid;
  pendingName = "";
  if (isOwner(user)) grantOwner();
  if (loaded) window.countReturn();
  cloudReady = loaded; // a failed load must never overwrite the cloud copy
  save(); R();
  pushNow();
  afterPayment();
});

/* ---------- Gemini (replaces window.claude used by the app) ---------- */
function fileToPart(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res({ inlineData: { data: String(r.result).split(",")[1], mimeType: file.type || "image/jpeg" } });
    r.onerror = () => rej(new Error("read failed"));
    r.readAsDataURL(file);
  });
}

async function buildContents(input, images) {
  const msgs = typeof input === "string" ? [{ role: "user", content: input }] : input;
  const contents = msgs.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: String(m.content) }]
  }));
  if (Array.isArray(input)) { // tutor chat only: keep replies short
    contents[contents.length - 1].parts.push({ text: "\n\nReply style: answer directly in under 120 words, in plain text with no Markdown symbols. Go longer only if I ask for detail." });
  }
  if (images && images.length) {
    const parts = await Promise.all(images.map(fileToPart));
    contents[contents.length - 1].parts.push(...parts);
  }
  return contents;
}

async function sample(input, opts) {
  opts = opts || {};
  if (!auth.currentUser) throw { code: "auth", text: "Please log in to use AI." };
  try {
    const contents = await buildContents(input, opts.images);
    const result = await model.generateContentStream(
      opts.json ? { contents, generationConfig: { responseMimeType: "application/json" } } : { contents }
    );
    let text = "";
    for await (const chunk of result.stream) {
      text += chunk.text();
      if (opts.onText) opts.onText({ text });
    }
    return { text };
  } catch (e) {
    if (e && e.code === "auth") throw e;
    const msg = String((e && e.message) || e);
    console.warn("Gemini error", e);
    if (/429|quota|rate/i.test(msg)) throw { code: "rate_limited", text: "Too many requests. Wait a moment." };
    throw { code: "error", text: "Something went wrong. Try again." };
  }
}
// Flashcards, quizzes and the assignment solver need parsed JSON back.
sample.json = async (input, opts) => {
  const { text } = await sample(input, Object.assign({}, opts, { json: true }));
  try { return JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, "")); }
  catch (e) { throw { code: "error", text: "The AI reply was incomplete. Try again." }; }
};
sample.limits = async () => ({ images: { maxCount: 5 } });

window.claude = { use: async () => sample };
