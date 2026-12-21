/* api/stats.js — global counters (Vercel serverless function + Upstash Redis).
   This file MUST be at api/stats.js, otherwise /api/stats returns 404.

   GET  /api/stats                                   -> { logins, circuits }
   POST /api/stats {event:"login", credential:"..."} -> +1 only if Google confirms the sign-in token
   POST /api/stats {event:"circuits"}                -> +1 simulated circuit (same-site pages only)

   Needs a Redis database connected to the Vercel project (Storage -> Upstash Redis -> Connect Project);
   Vercel then sets KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN). */
const crypto = require("crypto");

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const GOOGLE_CLIENT_ID = "67521400455-0bt9eptaruohutmhnmlo4mpbm4lj6dqt.apps.googleusercontent.com";

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  if (!r.ok) throw new Error("redis " + r.status);
  return (await r.json()).result;
}

async function totals() {
  const v = await redis(["MGET", "ngspice:logins", "ngspice:circuits"]);
  return { logins: parseInt(v[0], 10) || 0, circuits: parseInt(v[1], 10) || 0 };
}

/* true only for a genuine, unexpired Google ID token issued to this site */
async function isRealGoogleLogin(credential) {
  if (typeof credential !== "string" || !credential || credential.length > 4096) return false;
  const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential));
  if (!r.ok) return false;
  const p = await r.json();
  return p.aud === GOOGLE_CLIENT_ID &&
    /^(https:\/\/)?accounts\.google\.com$/.test(p.iss || "") &&
    Number(p.exp) * 1000 > Date.now();
}

/* the request must come from a page of this same site */
function sameSite(req) {
  try { return new URL(req.headers.origin).host === req.headers.host; } catch (e) { return false; }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!URL_ || !TOKEN) { res.status(503).json({ error: "Redis is not connected to this Vercel project" }); return; }
  try {
    if (req.method === "POST") {
      if (!sameSite(req)) { res.status(403).json({ error: "forbidden" }); return; }
      let b = req.body;
      if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      const event = b && b.event;
      if (event === "login") {
        if (!(await isRealGoogleLogin(b.credential))) { res.status(401).json({ error: "invalid Google sign-in" }); return; }
        /* one token counts once; only its hash is kept, for 1 hour */
        const hash = crypto.createHash("sha256").update(b.credential).digest("hex");
        const fresh = await redis(["SET", "ngspice:token:" + hash, "1", "NX", "EX", "3600"]);
        if (fresh) await redis(["INCR", "ngspice:logins"]);
      } else if (event === "circuits" || event === "circuit") {
        await redis(["INCR", "ngspice:circuits"]);
      } else { res.status(400).json({ error: "unknown event" }); return; }
    } else if (req.method !== "GET") { res.status(405).end(); return; }
    res.status(200).json(await totals());
  } catch (e) {
    res.status(500).json({ error: "counter unavailable" });
  }
};
