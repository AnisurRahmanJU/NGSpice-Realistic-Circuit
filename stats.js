/* Global counters for the home page: the SAME real number for everybody, in every browser.
   GET  /api/stats                                  -> { logins, circuits }
   POST /api/stats  {event:"login"|"circuit"}       -> adds 1 and returns the new totals

   Storage (chosen automatically):
   1) Redis, if a database is connected to the Vercel project (Storage -> Upstash Redis -> Connect Project;
      Vercel then sets KV_REST_API_URL + KV_REST_API_TOKEN, or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
   2) Otherwise a free online counter (counterapi.dev), called from this server function, so no setup and no CORS problem.
   Both numbers only ever go up. */
const R_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const R_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const NS = "ngspice-realistic-circuit-simulator";
const EVENTS = { login: "logins", circuit: "circuits", circuits: "circuits" };

async function redis(cmd) {
  const r = await fetch(R_URL, {
    method: "POST",
    headers: { Authorization: "Bearer " + R_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  if (!r.ok) throw new Error("redis " + r.status);
  return (await r.json()).result;
}

async function ext(key, up) {
  const r = await fetch("https://api.counterapi.dev/v1/" + NS + "/" + key + (up ? "/up" : "/"), { headers: { Accept: "application/json" } });
  if (!r.ok) { if (!up) return 0; throw new Error("counter " + r.status); }   /* a counter that does not exist yet is 0 */
  const j = await r.json();
  return parseInt(j.count, 10) || 0;
}

async function add(name) {
  if (R_URL && R_TOKEN) await redis(["INCR", "ngspice:" + name]);
  else await ext(name, true);
}

async function totals() {
  if (R_URL && R_TOKEN) {
    const v = await redis(["MGET", "ngspice:logins", "ngspice:circuits"]);
    return { logins: parseInt(v[0], 10) || 0, circuits: parseInt(v[1], 10) || 0 };
  }
  const v = await Promise.all([ext("logins", false), ext("circuits", false)]);
  return { logins: v[0], circuits: v[1] };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "POST") {
      let b = req.body;
      if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      const name = EVENTS[b && b.event];
      if (!name) { res.status(400).json({ error: "unknown event" }); return; }
      await add(name);
    } else if (req.method !== "GET") { res.status(405).end(); return; }
    res.status(200).json(await totals());
  } catch (e) {
    res.status(502).json({ error: "counter unavailable", detail: String(e && e.message || e) });
  }
};
