/* Shared site counters (Vercel function + Upstash Redis).
   GET                                   -> {users, circuits}
   POST {type:"run"}                     -> one simulation run on /simulator
   POST {type:"login", credential:"..."} -> Google ID token; each account counts once */
const crypto = require('crypto');
const CLIENT_ID = '67521400455-0bt9eptaruohutmhnmlo4mpbm4lj6dqt.apps.googleusercontent.com';
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

async function redis(...cmd) {
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || 'Redis error');
  return j.result;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'Database not configured' });
  try {
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      if (body.type === 'run') {
        /* at most one counted run per IP every 10 seconds */
        const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0];
        if (await redis('SET', 'rl:' + hash(ip), '1', 'EX', '10', 'NX')) await redis('INCR', 'circuits');
      } else if (body.type === 'login') {
        const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(body.credential || ''));
        const t = await r.json();
        if (!r.ok || t.aud !== CLIENT_ID || !t.sub) return res.status(401).json({ error: 'Invalid token' });
        await redis('SADD', 'users', hash(t.sub));
      } else return res.status(400).json({ error: 'Unknown type' });
    } else if (req.method !== 'GET') return res.status(405).end();
    const [users, circuits] = await Promise.all([redis('SCARD', 'users'), redis('GET', 'circuits')]);
    res.status(200).json({ users: Number(users) || 0, circuits: Number(circuits) || 0 });
  } catch (e) {
    res.status(500).json({ error: 'Counter unavailable' });
  }
};
