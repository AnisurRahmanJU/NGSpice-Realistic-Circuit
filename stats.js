/* Global counters for the home page (Vercel serverless function + Upstash Redis).
   GET  /api/stats               -> { logins, circuits }
   POST /api/stats {event:"login"|"circuit"|"circuits"}  -> adds 1 and returns the new totals
   Needs a Redis database connected to the Vercel project (Storage -> Upstash Redis -> Connect Project);
   Vercel then sets KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN). */
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEYS = { login: "ngspice:logins", circuit: "ngspice:circuits", circuits: "ngspice:circuits" };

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

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!URL_ || !TOKEN) { res.status(503).json({ error: "Redis is not connected to this Vercel project" }); return; }
  try {
    if (req.method === "POST") {
      let b = req.body;
      if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      const key = KEYS[b && b.event];
      if (!key) { res.status(400).json({ error: "unknown event" }); return; }
      await redis(["INCR", key]);
    } else if (req.method !== "GET") { res.status(405).end(); return; }
    res.status(200).json(await totals());
  } catch (e) {
    res.status(500).json({ error: "counter unavailable" });
  }
};
