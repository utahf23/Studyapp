// Study App billing server (Cloudflare Worker).
// KV binding: DB. Secrets: OPAY_MERCHANT_ID, OPAY_PUBLIC_KEY, OPAY_SECRET_KEY. Variable: OPAY_ENV = test | live
const PROJECT = "study-app-2a835";
const SITE = "https://utahf23.github.io/Studyapp/";
const ORIGIN = "https://utahf23.github.io";
const OWNER = "utahf23@gmail.com";
const PLANS = { // id: [name, days, naira] - must match PLAN_SUB in index.html
  "daily-1": ["1 Day", 1, 300], "daily-3": ["3 Days", 3, 600], "weekly-1": ["1 Week", 7, 1000],
  "monthly-1": ["1 Month", 30, 1500], "monthly-3": ["3 Months", 90, 3500],
  "semester-4": ["1 Semester (4 months)", 120, 4500], "yearly-12": ["12 Months", 365, 9000]
};
const enc = new TextEncoder();
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: {
  "Content-Type": "application/json", "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" } });

// Check the Firebase login token.
async function getUser(req) {
  try {
    const [h, p, s] = (req.headers.get("Authorization") || "").replace("Bearer ", "").split(".");
    const head = JSON.parse(new TextDecoder().decode(b64(h)));
    const c = JSON.parse(new TextDecoder().decode(b64(p)));
    const now = Date.now() / 1000;
    if (head.alg !== "RS256" || c.aud !== PROJECT || c.iss !== "https://securetoken.google.com/" + PROJECT || !c.sub || c.exp < now) return null;
    const { keys } = await (await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")).json();
    const jwk = keys.find(k => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64(s), enc.encode(h + "." + p));
    return ok ? { uid: c.sub, email: (c.email || "").toLowerCase(), verified: !!c.email_verified } : null;
  } catch (e) { return null; }
}

const live = env => env.OPAY_ENV === "live";
const opayUrl = (env, path) => `https://${live(env) ? "liveapi" : "testapi"}.opaycheckout.com/api/v1/international/cashier/${path}`;
const k = (env, type, id) => `${live(env) ? "live" : "test"}:${type}:${id}`; // test payments never count as live
const read = async (env, key) => JSON.parse((await env.DB.get(key)) || "null");

async function sign(text, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)))].map(b => b.toString(16).padStart(2, "0")).join("");
}

// Ask OPay whether an order was paid. Premium is only granted from this answer.
async function settle(env, reference) {
  const order = await read(env, k(env, "order", reference));
  if (!order) return;
  const ent = (await read(env, k(env, "ent", order.uid))) || { until: 0, plan: "", price: 0, refs: [] };
  if (ent.refs.includes(reference)) return;
  const body = JSON.stringify({ country: "NG", reference }); // keys in alphabetical order
  const res = await (await fetch(opayUrl(env, "status"), { method: "POST", body, headers: {
    "Content-Type": "application/json", MerchantId: env.OPAY_MERCHANT_ID,
    Authorization: "Bearer " + (await sign(body, env.OPAY_SECRET_KEY)) } })).json();
  const d = res.data || {};
  const [name, days, naira] = PLANS[order.plan];
  if (res.code !== "00000" || d.status !== "SUCCESS" || !d.amount || Number(d.amount.total) !== naira * 100 || d.amount.currency !== "NGN") return;
  ent.until = Math.max(Date.now(), ent.until) + days * 864e5; // renewing early adds days
  ent.plan = name; ent.price = naira; ent.refs = [...ent.refs, reference].slice(-50);
  await env.DB.put(k(env, "ent", order.uid), JSON.stringify(ent));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return json({});
    try {
      if (url.pathname === "/opay/callback" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const ref = (b.payload && b.payload.reference) || b.reference;
        if (ref) await settle(env, String(ref));
        return json({ ok: true });
      }
      const user = await getUser(req);
      if (!user) return json({ error: "Please log in again." }, 401);

      if (url.pathname === "/opay/create" && req.method === "POST") {
        const { plan } = await req.json();
        if (!Object.hasOwn(PLANS, plan)) return json({ error: "Unknown plan." }, 400);
        const [name, , naira] = PLANS[plan];
        const reference = "sa" + crypto.randomUUID().replace(/-/g, "").slice(0, 28);
        await env.DB.put(k(env, "order", reference), JSON.stringify({ uid: user.uid, plan }), { expirationTtl: 2592000 });
        const res = await (await fetch(opayUrl(env, "create"), { method: "POST",
          headers: { "Content-Type": "application/json", MerchantId: env.OPAY_MERCHANT_ID, Authorization: "Bearer " + env.OPAY_PUBLIC_KEY },
          body: JSON.stringify({
            country: "NG", reference, amount: { total: naira * 100, currency: "NGN" },
            returnUrl: SITE + "?pay=" + reference, cancelUrl: SITE, callbackUrl: url.origin + "/opay/callback",
            expireAt: 30, userInfo: { userId: user.uid, userEmail: user.email },
            product: { name: "Premium " + name, description: "Study App Premium, " + name }
          }) })).json();
        if (res.code !== "00000" || !res.data || !res.data.cashierUrl) {
          console.log("OPay create failed", res.code, res.message);
          return json({ error: "OPay could not start the payment. " + (res.message || "") }, 502);
        }
        const pend = (await read(env, k(env, "pend", user.uid))) || [];
        await env.DB.put(k(env, "pend", user.uid), JSON.stringify([...pend, reference].slice(-5)), { expirationTtl: 2592000 });
        return json({ url: res.data.cashierUrl, reference });
      }

      if (url.pathname === "/entitlement") {
        if (user.email === OWNER && user.verified) return json({ until: Date.now() + 3153600000000, plan: "Owner", price: 0, refs: [] });
        for (const ref of (await read(env, k(env, "pend", user.uid))) || []) await settle(env, ref);
        const ent = (await read(env, k(env, "ent", user.uid))) || { until: 0, plan: "", price: 0, refs: [] };
        return json(ent);
      }
      return json({ error: "Not found" }, 404);
    } catch (e) {
      console.log(e.stack || e);
      return json({ error: "Payment server error. Try again." }, 500);
    }
  }
};
