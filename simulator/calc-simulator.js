/* calc-simulator.js : Calculate button. Reads the circuit, picks the matching calculators from ../calc-data.js
   (chosen by the components and how they are connected) and shows them like calc.html in the Circuit Calculator tab of the right panel (next to Editable NGSpice). */
(() => {
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PX = { G: 1e9, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, u: 1e-6, 'µ': 1e-6, n: 1e-9, p: 1e-12 };
const val = (s) => { const m = /^\s*([-+]?[\d.]+(?:e[-+]?\d+)?)\s*(meg|[GMkKmuµnp])?/.exec(s); return m ? +m[1] * (m[2] === 'meg' ? 1e6 : PX[m[2]] || 1) : NaN; };
const si = (v) => { if (typeof v === 'string') return v; if (!isFinite(v)) return '—'; if (Math.abs(v) < 1e-13) return '0';
  for (const [f, p] of [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']]) if (Math.abs(v) >= f * .9999) return +(v / f).toPrecision(5) + (p && ' ' + p);
  return v.toExponential(3); };
const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2, 10];
const e12 = (x, up) => { const p = 10 ** Math.floor(Math.log10(x)), l = up ? E12 : [...E12].reverse(); return +(l.find((a) => up ? a * p >= x * .999 : a * p <= x * 1.001) * p).toPrecision(3); };
const LIB = { sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, log10: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2, abs: Math.abs, min: Math.min, max: Math.max, deg: (x) => x * 180 / Math.PI, e12: (x) => e12(x, 1), e12dn: (x) => e12(x, 0), PI: Math.PI, eps0: 8.854e-12, mu0: 4e-7 * Math.PI, Vt: .02585 };
const run = (expr, v) => { const a = { ...LIB, ...v }; try { return Function(...Object.keys(a), 'return (' + expr.replace(/\^/g, '**') + ')')(...Object.values(a)); } catch (e) { return NaN; } };

/* circuit -> list of {id, vals, names, n} */
function match(net) {
  /* switches are calculated as ON */
  net = net.replace(/^(\s*R(?:SW|PB)\S*\s+\S+\s+\S+\s+)\S+/gim, '$11m');
  const P = parse(net); let S = null; try { S = runSim(P); } catch (e) {}
  const V = (n) => { const i = S && S.op && S.C.idx[n]; return i == null || i === false ? 0 : S.op.x[i] || 0; };
  const par = {}, f = (a) => par[a] && par[a] !== a ? f(par[a]) : a;
  P.els.forEach((e) => { if (/^(RSW|RPB|RWIRE|RFUSE|VAM|VDMMDA|VDMMAA)/i.test(e.n)) { const a = f(e.pins[0]), b = f(e.pins[1]); if (a !== b) a === '0' ? par[b] = a : par[a] = b; } });
  const E = P.els.filter((e) => !/^(RSW|RPB|RWIRE|RFUSE|VAM|RVM|VDMM|RDMM)/i.test(e.n)).map((e) => {
    const p = e.pins.map(f), o = { n: e.n, k: e.k, p, a: p[0], b: p[1], s: String(e.val), v: num(String(e.val).replace(/\s*\b[a-z]+\s*=\s*\S+/gi, '')) };
    if (e.k === 'V') { const m = /(sin|pulse)\s*\(([^)]*)\)/i.exec(o.s), q = m ? m[2].trim().split(/[\s,]+/).map(num) : [];
      if (m && /sin/i.test(m[1])) { o.amp = q[1]; o.f = q[2]; o.v = q[1]; } else if (m) { o.v = q[1]; o.f = q[6] ? 1 / q[6] : 0; } else o.v = num(o.s.replace(/^\s*dc\s*/i, '')); }
    return o; });
  const of = (k) => E.filter((e) => e.k === k), R = of('R'), C = of('C'), L = of('L'), D = of('D'), Q = of('Q'), Vs = of('V');
  const out = [], add = (id, vals, els, n, more) => { const key = id + els.map((e) => e.n); if (out.length < 60 && !out.some((o) => o.key === key)) {
    /* "Source voltage" always means the real source; a part that gets less shows its own voltage in the results */
    let drop, part; const k = { ohm: 'V', series: 'V', parallel: 'V', capser: 'V', cappar: 'V', divider: 'Vin', capdiv: 'Vin' }[id];
    const src = Vs.filter((s) => s.v);
    if (k && vals[k] > 0) {
      const g = vals[k], S = src.length === 1 ? Math.abs(src[0].v) : 0;
      if (S && Math.abs(g - S) > S * 1e-3) { drop = { k, g, S, lin: !E.some((e) => 'DQM'.includes(e.k)) }; vals[k] = S; }
      else if (!S && !src.some((s) => Math.abs(Math.abs(s.v) - g) <= g * 1e-3)) part = k;
    }
    out.push({ key, id, vals, n, drop, part, link: more && Object.fromEntries(Object.entries(more).filter(([, e]) => e).map(([k, e]) => [k, e.n])), names: els.map((e) => e.n).join(', ') }); } };
  const on = (n) => E.filter((e) => e.p.includes(n)), oth = (e, n) => e.a === n ? e.b : e.a;
  const across = (a, b) => { const s = Vs.find((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a)); return Math.abs(s ? s.v : V(a) - V(b)) || NaN; };
  /* Wheatstone bridge: four resistors in a diamond. Two midpoints B and D each join exactly two resistors, and both go to the same two
     supply nodes. Layout follows the resistor NAMES: R1/R2 = top/bottom left, R3/R4 = top/bottom right (left midpoint = the one with R1,
     top node = where R1 goes). Vs = V(top) - V(bottom) and may be negative; Vg = VD - VB (right midpoint - left midpoint). */
  {
    const mids = {};
    new Set(R.flatMap((r) => r.p)).forEach((n) => { const l = on(n);
      if (n === '0' || l.length !== 2 || !l.every((q) => q.k === 'R')) return;
      const ends = l.map((q) => oth(q, n)); if (ends[0] === ends[1] || ends.includes(n)) return;
      (mids[[...ends].sort()] ||= []).push({ n, l, ends }); });
    Object.values(mids).forEach((g) => { if (g.length < 2) return;
      /* Names decide the layout (R1 top left, R2 bottom left, R3 top right, R4 bottom right), not the meter or the battery side:
         the left midpoint is the one holding the lowest-numbered resistor, and "top" is the node that resistor goes to. */
      const rk = (q) => { const d = /\d+/.exec(q.n); return d ? +d[0] : 1e6 + E.indexOf(q); }, nk = (x) => Math.min(...x.l.map(rk));
      const pair = g.slice(0, 2).sort((x, y) => nk(x) - nk(y));
      const [L, Rt] = pair, first = L.l.slice().sort((x, y) => rk(x) - rk(y))[0], A = oth(first, L.n), Cn = A === L.ends[0] ? L.ends[1] : L.ends[0];
      const at = (x, node) => x.l.find((q) => oth(q, x.n) === node);
      const r1 = at(L, A), r2 = at(L, Cn), r3 = at(Rt, A), r4 = at(Rt, Cn);
      if (r1 && r2 && r3 && r4) { const vl = V(L.n), vr = V(Rt.n), dg = vr - vl, big = Math.max(Math.abs(vl), Math.abs(vr));
        add('wheat', { Vs: (V(A) - V(Cn)) || undefined, R1: r1.v, R2: r2.v, R3: r3.v, R4: r4.v, Vg: Vs.some((q) => q.f) ? undefined : Math.abs(dg) <= big * 1e-9 + 1e-15 ? 0 : dg }, [r1, r2, r3, r4], 4); }
    });
  }
  /* series and parallel groups */
  [[R, 'series', 'parallel', 'R'], [C, 'capser', 'cappar', 'C'], [L, 'indser', 'indpar', 'L']].forEach(([list, sid, pid, X]) => {
    const used = new Set(), keys = (els) => Object.fromEntries(els.map((e, i) => [X + (i + 1), e.v]));
    list.forEach((e) => { if (used.has(e)) return; const ch = [e]; used.add(e); const ends = [e.a, e.b];
      [0, 1].forEach((i) => { for (;;) { const l = on(ends[i]), nx = l.length === 2 && ends[i] !== '0' && l.find((q) => !ch.includes(q)); if (!nx || nx.k !== X) break; used.add(nx); i ? ch.push(nx) : ch.unshift(nx); ends[i] = oth(nx, ends[i]); } });
      if (ch.length < 2 || ch.length > 10) return;
      const vt = across(...ends); add(sid, { V: vt, ...keys(ch) }, ch, ch.length);
      if (ch.length === 2) { const c = ch[1].a === '0' || ch[1].b === '0' ? ch : [ch[1], ch[0]]; if (X === 'R') add('divider', { Vin: vt, R1: c[0].v, R2: c[1].v }, c); if (X === 'C') add('capdiv', { Vin: vt, C1: c[0].v, C2: c[1].v }, c); } });
    const g = {}; list.forEach((e) => (g[[e.a, e.b].sort()] ||= []).push(e));
    Object.values(g).forEach((l) => { if (l.length > 1 && l.length <= 10) add(pid, { V: across(l[0].a, l[0].b), ...keys(l) }, l, l.length); });
  });
  R.forEach((r) => { const v = across(r.a, r.b); if (v) add('ohm', { V: v, R: r.v }, [r]); });
  /* sources */
  Vs.forEach((s) => {
    const amp = Math.abs(s.v), rms = s.amp ? amp / Math.SQRT2 : amp;
    if (s.f) { add('rms', { Vp: amp }, [s]); add('freqper', { f: s.f }, [s]); C.filter((c) => [c.a, c.b].sort().join() === [s.a, s.b].sort().join()).forEach((c) => add('xc', { f: s.f, C: c.v, V: rms }, [s, c])); }
  });
  /* R with C or L: filters, charging, impedance */
  R.forEach((r) => [...C, ...L].forEach((x) => {
    const m = [r.a, r.b].find((n) => n !== '0' && (x.a === n || x.b === n)); if (!m) return;
    const s = Vs.find((s) => s.a === oth(r, m) || s.a === oth(x, m)); if (!s) return;
    const low = s.a === oth(r, m), K = x.k, base = { R: r.v, [K]: x.v }, f0 = s.f || undefined, amp = Math.abs(s.v);
    add((K === 'C' ? 'rc' : 'rl') + ((K === 'C') === low ? 'lp' : 'hp'), { ...base, f: f0, Vin: amp }, [r, x]);
    if (K === 'C' && low && !s.amp) { add('rcchg', { ...base, Vs: amp }, [r, x]); add('rcdelay', { ...base, Vs: amp }, [r, x]); }
    if (s.f) add(K === 'C' ? 'zrc' : 'zrl', { ...base, f: s.f, V: s.amp ? amp / Math.SQRT2 : amp }, [r, x]);
  }));
  L.forEach((l) => C.forEach((c) => { add('lclp', { L: l.v, C: c.v, RL: R[0] && R[0].v }, [l, c], 0, { RL: R[0] }); R.forEach((r) => { const s = Vs.find((s) => s.f), q = { R: r.v, L: l.v, C: c.v }; if (s) add('zrlc', { ...q, f: s.f, V: s.amp ? s.amp / Math.SQRT2 : s.v }, [r, l, c]); add('rlcbp', q, [r, l, c]); }); }));
  /* diodes */
  const dc = Vs[0], load = R[0];
  D.forEach((d) => {
    const zen = new RegExp('\\.model\\s+' + d.s.trim().split(/\s+/)[0] + '\\b.*\\bbv\\s*=\\s*([\\d.]+)', 'i').exec(net);
    const r = R.find((r) => [r.a, r.b].some((n) => n !== '0' && d.p.includes(n)));
    if (zen && dc) add('zener', { Vin: Math.abs(dc.v), Vz: +zen[1], Rs: r && r.v }, [d], 0, { Rs: r });
    else if (/led|red|green|blue|white|yellow/i.test(d.s) && dc) add('led', { Vs: Math.abs(dc.v), Vf: Math.abs(V(d.a) - V(d.b)) || undefined }, [d]);
  });
  const ac = Vs.find((s) => s.amp);
  if (ac && D.length && load) { const full = D.length >= 4; add(full ? 'fwr' : 'hwr', { Vrms: ac.amp / Math.SQRT2, RL: load.v, f: ac.f }, D, 0, { RL: load }); C.forEach((c) => add('fwrc', { Vp: ac.amp - (full ? 1.4 : .7), RL: load.v, C: c.v, f: ac.f }, [c, load])); }
  /* transistors */
  const rAt = (n, m) => R.find((r) => r.p.includes(n) && (m === undefined || r.p.includes(m)));
  const vcc = Vs.find((s) => !s.f && s.b === '0'), Vc = vcc && vcc.v, top = vcc && vcc.a;
  Q.forEach((q) => { const [c, b, e] = q.p, rc = rAt(c, top), re = rAt(e, '0'), r1 = rAt(b, top), r2 = rAt(b, '0');
    if (r1 && r2 && rc && re) add('bjtvd', { Vcc: Vc, R1: r1.v, R2: r2.v, Rc: rc.v, Re: re.v }, [q, r1, r2, rc, re]);
    else if (r1 && rc) add('bjtfix', { Vcc: Vc, Rb: r1.v, Rc: rc.v }, [q, r1, rc]);
    if (re && c === top) add('ef', { Vb: V(b), Re: re.v }, [q, re]);
    const ic = rc && Math.abs(Vc - V(c)) / rc.v; if (ic) { add('ce', { Ic: ic, Rc: rc.v }, [q, rc]); add('bjtsw', { Ic: ic }, [q]); } });
  of('M').forEach((m) => { const rd = rAt(m.p[0], top); if (rd) add('nmos', { Vdd: Vc, Rd: rd.v, Vgs: V(m.p[1]) - V(m.p[2]) }, [m, rd]); });
  /* op-amp, 555, transformer */
  of('E').filter((e) => Math.abs(e.v) >= 1e3).forEach((o) => { const [y, , ip, im] = o.p, rf = rAt(im, y), ri = R.find((r) => r !== rf && r.p.includes(im)); if (!rf || !ri) return;
    const x = oth(ri, im); if (x === '0') add('noninv', { Vin: V(ip), R1: ri.v, Rf: rf.v }, [ri, rf]); else add('inv', { Vin: across(x, '0'), Rin: ri.v, Rf: rf.v }, [ri, rf]); });
  of('X').forEach((x) => {
    if (/555/.test(x.s) && x.p.length === 8) { const [, , , , , th, dis, v] = x.p, r1 = rAt(dis, v), r2 = rAt(dis, th), c = C.find((c) => c.p.includes(th));
      if (r1 && r2 && c) add('t555a', { R1: r1.v, R2: r2.v, C: c.v }, [r1, r2, c]); else { const r = rAt(th, v), c2 = c; if (r && c2) add('t555m', { R: r.v, C: c2.v, Vcc: across(v, '0') }, [r, c2]); } }
    const t = /XFMR_(?:CT_)?(\d+)TO(\d+)/i.exec(x.s); if (t) add('xfmr', { Vp: ac && ac.amp / Math.SQRT2, Np: +t[1], Ns: +t[2] }, [x]); });
  const parts = E.filter((e) => 'RCLDVI'.includes(e.k));
  /* RMS values: time-domain run for AC (last 4 cycles), the steady value for DC */
  const src = Vs.find((s) => s.f), sine = !!src; let T = null;
  if (sine) try { const P3 = parse(net); P3.dirs = P3.dirs.filter((d) => !/^\.(op|dc|ac|tran)\b/i.test(d)); P3.dirs.push('.tran ' + 1 / src.f / 200 + ' ' + 12 / src.f + ' uic'); T = runSim(P3); } catch (e) {}
  const run1 = sine ? T : S;
  const col = (x, n) => { const i = run1.C.idx[n]; return i == null || i === false || i < 0 ? 0 : x[i] || 0; };
  const vOf = (e, x) => col(x, e.a) - col(x, e.b);
  /* current of a part in one solution x (xp, dt: previous solution and time step, for capacitors) */
  const curOf = (e, x, xp, dt) => {
    if (e.k === 'D') { const n = [e.a, e.b].find((n) => on(n).length === 2), q = n && on(n).find((q) => q !== e); return q && 'RLV'.includes(q.k) ? curOf(q, x, xp, dt) : NaN; }
    if (e.k === 'R') return vOf(e, x) / e.v;
    if (e.k === 'C') return xp ? e.v * (vOf(e, x) - vOf(e, xp)) / dt : 0;
    const d = run1.C.devs.find((d) => d.nm === e.n); return d && d.k != null ? x[d.k] : NaN;
  };
  /* sine: RMS voltage, RMS current and average power over the last 4 cycles */
  const acStat = (e) => {
    if (!T || !T.tran) return [NaN, NaN, NaN];
    const { t, X } = T.tran, from = t[t.length - 1] - 4 / src.f; let sv = 0, si2 = 0, sp = 0, time = 0;
    for (let j = 1; j < t.length; j++) { if (t[j] <= from) continue; const dt = t[j] - t[j - 1], v = vOf(e, X[j]), i = curOf(e, X[j], X[j - 1], dt);
      sv += v * v * dt; si2 += i * i * dt; sp += v * i * dt; time += dt; }
    return [Math.sqrt(sv / time), Math.sqrt(si2 / time), Math.abs(sp / time)];
  };
  const irms = (e) => { try { return sine ? acStat(e)[1] : !(S && S.op) ? NaN : Math.abs(curOf(e, S.op.x)); } catch (err) { return NaN; } };
  const rows = parts.map((e) => {
    if (sine) { let st = [NaN, NaN, NaN]; try { st = acStat(e); } catch (err) {}
      return [e.n, si(st[0]) + 'V', si(st[1]) + 'A', si(st[2]) + 'W']; }
    const v = V(e.a) - V(e.b), i = e.k === 'R' ? v / e.v : null, ir = irms(e);
    return [e.n, si(v) + 'V', i == null ? '—' : si(i) + 'A', isFinite(ir) ? si(ir) + 'A' : '—', i == null ? '—' : si(v * i) + 'W'];
  });
  out.filter((o) => o.id === 'rms').forEach((o) => { const v = Vs.find((s) => s.n === o.names), r = v && R.find((r) => [r.a, r.b].sort().join() === [v.a, v.b].sort().join()); if (r) o.load = r.v; else if (v) { const i = irms(v); if (isFinite(i) && i > 1e-15) o.zeq = Math.abs(v.v) / Math.SQRT2 / i; } });
  return { out, rows, sine, ok: !!(S && S.op) };
}

const DARK = '--bg:#0b121a;--panel:#131d29;--ink:#e7edf3;--mut:#98a9ba;--line:#243243;--accent:#5aaaf2';
/* same HTML classes and the same rules as calc.css (calculator workspace), scoped to the side-panel tab */
const CSS = `#cw{--accent-t:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--ink);font-size:13px}
#cw .cw-bar{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-bottom:10px}
#cw .cw-lab{display:flex;align-items:center;gap:8px;font-weight:800;font-size:14px}#cw .cw-lab i{color:var(--accent)}
#cw .cw-lab em{font-style:normal;font-weight:700;font-size:11px;color:var(--accent);background:var(--accent-t);border-radius:99px;padding:2px 8px}
#cw nav{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;max-height:200px;overflow:auto;padding:3px;margin:0 -3px 14px;scrollbar-width:thin}
#cw .cw-opt{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;min-width:0;text-align:left;padding:9px 11px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink);cursor:pointer;font-family:inherit;transition:border-color .15s,background .15s,transform .15s,box-shadow .15s}
#cw .cw-opt b{font-size:12.5px;line-height:1.3;font-weight:700;overflow-wrap:anywhere}
#cw .cw-opt small{display:block;font-size:11px;line-height:1.3;color:var(--mut);overflow-wrap:anywhere}
#cw .cw-opt:hover{border-color:var(--accent);transform:translateY(-1px)}
#cw .cw-opt:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
#cw .cw-opt.on{background:var(--accent-t);border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-t)}#cw .cw-opt.on b{color:var(--accent)}
@media(max-width:420px){#cw nav{grid-template-columns:repeat(2,minmax(0,1fr))}}
#cw .eyebrow{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--accent)}
#cw .workspace-head{margin-bottom:14px}#cw .workspace-head h2{margin:3px 0 4px;font-size:20px;overflow-wrap:anywhere}#cw .workspace-head p{margin:0;color:var(--mut);font-size:13px}
#cw .calc-pane{min-width:0;display:grid;gap:14px}
#cw .input-panel,#cw .result-panel{min-width:0;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:16px}
#cw .panel-title{display:flex;align-items:center;gap:9px;font-weight:800;font-size:15px;margin-bottom:14px}#cw .panel-title i{color:var(--accent)}
#cw .input-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}
#cw .field{min-width:0}#cw .field label{display:block;font-size:12px;color:var(--mut);font-weight:700;margin-bottom:5px}
#cw .field-control{display:flex;align-items:center;min-width:0;border:1px solid var(--line);border-radius:7px;background:var(--panel);overflow:hidden}
#cw .field-control input{width:100%;min-width:0;border:0;outline:0;background:transparent;color:var(--ink);padding:10px;font-family:inherit;font-weight:600;font-size:14px}
#cw .field-control span{padding:0 10px;color:var(--mut);font-size:12px;white-space:nowrap;border-left:1px solid var(--line)}
#cw .field-control:focus-within{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-t)}
#cw .input-tip{font-size:11.5px;line-height:1.5;color:var(--mut);margin:14px 0 0}#cw .input-tip i{color:var(--accent)}
#cw .calc-btn{border:1px solid var(--line);border-radius:7px;padding:9px 13px;font-family:inherit;font-weight:700;font-size:13px;cursor:pointer;background:var(--panel);color:var(--ink)}
#cw .result-list{display:grid;gap:9px}
#cw .result-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 14px;align-items:center;padding:12px;background:var(--panel);border:1px solid var(--line);border-radius:8px}
#cw .result-label{font-size:12px;color:var(--mut);font-weight:700}
#cw .result-value{font-size:18px;font-weight:800;font-variant-numeric:tabular-nums;text-align:right;overflow-wrap:anywhere}
#cw .result-unit{font-size:11px;color:var(--mut);font-weight:500;margin-left:5px}
#cw .result-note{grid-column:1/-1;color:var(--mut);font-size:11px;line-height:1.45}
#cw .result-placeholder{padding:24px 12px;text-align:center;color:var(--mut);font-size:13px}
#cw .formula-details{border:1px solid var(--line);border-radius:10px;background:var(--bg);padding:14px 16px}#cw .formula-details summary{cursor:pointer;font-weight:800;font-size:14px}
#cw .formula-list{display:grid;gap:10px;margin-top:14px}
#cw .formula-row{display:flex;justify-content:space-between;gap:16px;padding-bottom:9px;border-bottom:1px solid var(--line);font-size:12px}#cw .formula-row:last-child{border:0;padding-bottom:0}
#cw .formula-row code{color:var(--accent);font:600 12px ui-monospace,monospace;overflow-wrap:anywhere}#cw .formula-row span{color:var(--mut);text-align:right}
#cw .cw-link{display:flex;align-items:center;justify-content:center;gap:10px;padding:13px 18px;border-radius:12px;text-decoration:none;font-weight:800;font-size:14px;letter-spacing:.01em;color:#fff;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 55%,#7c4dff));box-shadow:0 6px 16px color-mix(in srgb,var(--accent) 35%,transparent);transition:transform .15s,box-shadow .15s,filter .15s}
#cw .cw-link:hover{transform:translateY(-2px);filter:brightness(1.07);box-shadow:0 10px 22px color-mix(in srgb,var(--accent) 45%,transparent)}
#cw .cw-link:active{transform:translateY(0)}#cw .cw-link:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
#cw .cw-link .cw-ext{font-size:12px;opacity:.85}
#cw .field.wk{cursor:pointer}#cw .field.wk input{cursor:pointer}
#cw .field.rx label{color:var(--accent)}#cw .field.rx .field-control{border-color:var(--accent);background:var(--accent-t)}#cw .field.rx input{color:var(--accent);font-weight:800;cursor:default}
#cw .calc-btn.on{border-color:var(--accent);color:var(--accent);background:var(--accent-t)}#cw .field.ch .field-control{border-color:var(--accent)}
#cw .formula-row.used{border-left:3px solid var(--accent);padding-left:8px}#cw .formula-row.used code{font-weight:800}
#cw table{width:100%;border-collapse:collapse;font-size:12px}#cw td,#cw th{padding:6px 5px;border-bottom:1px solid var(--line);text-align:left}#cw th{color:var(--mut)}`;
let win, M, cur = -1;
/* Wheatstone bridge calculator (used instead of the 'wheat' entry of calc-data.js).
   R1 top left, R2 bottom left, R3 top right, R4 bottom right; VB = left midpoint, VD = right midpoint, Vg = VD - VB (what a meter with + on D reads). */
const WHEAT = { id: 'wheat', t: 'Wheatstone Bridge',
  d: 'Click the box of R1, R2, R3 or R4 to make it the unknown Rx. Enter the other three resistors and the voltage, and Rx is calculated.',
  ins: [{ k: 'Vs', l: 'Supply voltage V (top − bottom)', u: 'V', d: '10' }, { k: 'R1', l: 'R1 (top left)', u: 'Ω', d: '1k' }, { k: 'R2', l: 'R2 (bottom left)', u: 'Ω', d: '1k' },
    { k: 'R3', l: 'R3 (top right)', u: 'Ω', d: '1k' }, { k: 'R4', l: 'R4 (bottom right)', u: 'Ω', d: '1.1k' }, { k: 'Vg', l: 'Output voltage Vg = VD − VB', u: 'V', d: '0' }],
  outs: [] };
/* Wheatstone: exactly two formulas.
   1) balance (Vg = 0):  R1 = R2×R3/R4,  R2 = R1×R4/R3,  R3 = R1×R4/R2,  R4 = R2×R3/R1
   2) output voltage:    Vg = V × ( R4/(R3+R4) − R2/(R1+R2) )  (solved for the unknown when Vg is not 0) */
const WH_BAL_TXT = { R1: 'R1 = R2 × R3 / R4', R2: 'R2 = R1 × R4 / R3', R3: 'R3 = R1 × R4 / R2', R4: 'R4 = R2 × R3 / R1' };
const WH_BAL = { R1: (v) => v.R2 * v.R3 / v.R4, R2: (v) => v.R1 * v.R4 / v.R3, R3: (v) => v.R1 * v.R4 / v.R2, R4: (v) => v.R2 * v.R3 / v.R1 };
const wheatVg = (v) => v.Vs * (v.R4 / (v.R3 + v.R4) - v.R2 / (v.R1 + v.R2));
/* A balanced value like 10 x 40 / 30 = 13.333... can never be set exactly, so Rx is always a whole number.
   If the balance formula does not give a whole number, one of the other resistors is moved to the nearest whole value that does,
   e.g. R4 40 -> 39 gives R2 = 13 Ω.  whSuggest returns these choices (smallest relative change first); keys = resistors allowed to move. */
const whole = (x) => x >= 0.5 && isFinite(x) && Math.abs(x - Math.round(x)) <= 1e-9 * x;
function whSuggest(u, v, keys) {
  const out = [];
  keys.forEach((k) => {
    const base = Math.round(v[k]);
    search: for (let j = 0; j <= 100000; j++) for (const c of j ? [base - j, base + j] : [base]) {
      if (c < 1) continue;
      const rx = WH_BAL[u]({ ...v, [k]: c }); if (whole(rx)) { out.push({ k, c, rx: Math.round(rx) }); break search; } }
  });
  return out.sort((x, y) => Math.abs(x.c / v[x.k] - 1) - Math.abs(y.c / v[y.k] - 1));
}
function spec(o) { if (o.id === 'wheat') return JSON.parse(JSON.stringify(WHEAT)); const it = window.CALC_DATA.find((d) => d.id === o.id); if (!it) return null; const dy = window.CALC_DYN && window.CALC_DYN[o.id]; return { ...it, ...(dy && o.n ? dy.build(o.n) : {}) }; }
/* adds "Voltage across ..." as the first result and makes the other formulas use it */
function adapt(o, it) {
  if (o.part) it.ins = it.ins.map((q) => q.k === o.part ? { ...q, l: 'Voltage across ' + o.names } : q);
  if (!o.drop) return it;
  const { k, g, S, lin } = o.drop, rx = new RegExp('\\b' + k + '\\b', 'g');
  const first = { k: 'Vx', l: 'Voltage across ' + o.names, u: 'V', n: '',
    e: lin ? k + '*' + g / S : 'max(0,' + k + '-(' + (S - g) + '))',
    s: lin ? k + ' × ' + +(g / S).toPrecision(5) : k + ' − ' + si(S - g) + 'V (drop in the other parts)' };
  it.outs = [first, ...it.outs.map((q) => ({ ...q, e: q.e.replace(rx, 'Vx'), s: q.s.replace(rx, 'Vx'), n: q.n.replace('source voltage', 'voltage across these parts') }))];
  return it;
}
/* every calculator that deals with current also reports the RMS current;
   with a sine source every voltage and current is an RMS value and labelled so */
function addRms(o, it, sine) {
  const row = (k, l, e) => ({ k, l, e, s: '', n: '', u: 'A' }), id = o.id, low = (t) => t[0].toLowerCase() + t.slice(1);
  const tag = (q) => { q = { ...q, l: q.l.replace(/amplitude/i, 'voltage') }; return /\b(rms|peak|average|avg)\b/i.test(q.l) ? q : { ...q, l: 'RMS ' + low(q.l) }; };
  if (id === 'hwr' || id === 'fwr') it.outs = [...it.outs, row('Irms', 'RMS load current', 'Vor/RL')];
  else if (id === 'fwrc') it.outs = [...it.outs, row('Irms', 'RMS load current (approx.)', 'Vdc/RL')];
  else if (id === 'rms') {
    /* the converter itself: peak in, RMS / peak-to-peak / average out, plus the current */
    if (o.load || o.zeq) {
      const z = o.load || +o.zeq.toPrecision(6), at = it.outs.findIndex((q) => q.k === 'Vrms') + 1;
      const irow = { ...row('Irms', 'RMS current', 'Vrms/' + z), s: 'Vrms/Z, Z = ' + si(z) + 'Ω', n: o.load ? 'through the load resistor' : 'from the source, time-domain run' };
      /* calc-data.js already has its own Irms / Ipk rows (with the long explanation) for the stand-alone calculator; here the simulator adds its own, so drop those to avoid showing each twice */
      const base = it.outs.filter((q) => q.k !== 'Irms' && q.k !== 'Ipk'), at2 = base.findIndex((q) => q.k === 'Vrms') + 1;
      it.outs = [...base.slice(0, at2), irow, ...base.slice(at2), { ...row('Ipk', 'Peak current', 'Irms*sqrt(2)'), s: 'Irms*sqrt(2)' }];
    }
  } else if (!sine) it.outs = it.outs.map((q) => q.u === 'A' ? tag(q) : q);
  else {
    /* sine: circuit voltages go in as RMS (peak / sqrt(2)) so every voltage and current out is RMS too */
    const rmsIn = /^(zrl|zrc|zrlc|prlc|xc|xfmr)$/.test(id);
    it.ins = it.ins.map((q) => {
      if (q.u !== 'V' || !/voltage|vin|source/i.test(q.l + ' ' + q.k)) return q;
      const v = o.vals[q.k]; if (!rmsIn && v != null && isFinite(v)) o.vals[q.k] = v / Math.SQRT2;
      const l = q.l.replace(/amplitude/i, 'voltage'); return /\brms\b/i.test(l) ? { ...q, l } : { ...q, l: l + ' (RMS)' };
    });
    it.outs = it.outs.map((q) => q.u === 'V' || q.u === 'A' ? tag(q) : q.u === 'W' && !/average/i.test(q.l) ? { ...q, l: 'Average ' + low(q.l) } : q);
    if (/^r[cl](lp|hp)$/.test(id)) it.outs = [...it.outs, row('Irms', 'RMS current', 'Vin/sqrt(R^2+(' + (id[1] === 'c' ? '1/(2*PI*f*C)' : '2*PI*f*L') + ')^2)')];
  }
  return it;
}
/* ---- calculator -> circuit: a value changed here is also written into the schematic (and so into the netlist; Undo works) ---- */
const spv = (x) => { const s = si(x).replace(' ', '').replace('µ', 'u').replace(/M$/, 'Meg'); return Math.abs(val(s) - x) <= 1e-9 * Math.abs(x) ? s : String(+x.toPrecision(12)); };
const near = (a, b) => Math.abs(a - b) <= 1e-4 * Math.max(Math.abs(a), Math.abs(b));
/* which part (position in the calculator's part list) holds each input; extra links (parts not in that list) come with add() */
const RC = { R: 0, C: 1 }, RL = { R: 0, L: 1 }, RN = { R1: 0, R2: 1, R3: 2, R4: 3, R5: 4, R6: 5, R7: 6, R8: 7, R9: 8, R10: 9 };
const seq = (X) => Object.fromEntries([...Array(10)].map((_, i) => [X + (i + 1), i]));
const LINK = { series: RN, parallel: RN, wheat: RN, divider: RN, capser: seq('C'), cappar: seq('C'), capdiv: seq('C'), indser: seq('L'), indpar: seq('L'),
  ohm: { R: 0 }, xc: { C: 1 }, rclp: RC, rchp: RC, rcchg: RC, rcdelay: RC, zrc: RC, rllp: RL, rlhp: RL, zrl: RL, lclp: { L: 0, C: 1 },
  zrlc: { R: 0, L: 1, C: 2 }, rlcbp: { R: 0, L: 1, C: 2 }, fwrc: { C: 0, RL: 1 }, bjtvd: { R1: 1, R2: 2, Rc: 3, Re: 4 }, bjtfix: { Rb: 1, Rc: 2 },
  ef: { Re: 1 }, ce: { Rc: 1 }, nmos: { Rd: 1 }, inv: { Rin: 0, Rf: 1 }, noninv: { R1: 0, Rf: 1 }, t555a: { R1: 0, R2: 1, C: 2 }, t555m: { R: 0, C: 1 } };
const NUM = /^(\s*(?:dc\s+)?)([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:(?:meg|[a-zµ])[a-zµΩ]*)?)/i, SIN = /(\b(?:sin|pulse)\s*\()([^)]*)(\))/i;
const args = (v) => { const m = SIN.exec(v); return m ? m[2].trim().split(/[\s,]+/) : []; };
const setArg = (v, i, x) => v.replace(SIN, (all, a, body, z) => { const q = body.trim().split(/[\s,]+/); q[i] = x; return a + q.join(' ') + z; });
/* How input k of calculator o is written into the circuit: { name, set(x) }, or null when the value is a result of the circuit (a node voltage,
   a current ...) or only exists in the calculator (beta, time ...). The part must hold the value the calculator read, so nothing else is overwritten. */
function linkFor(o, k) {
  const old = o.vals[k]; if (old == null || !isFinite(old) || typeof S === 'undefined') return null;
  const parts = S.M.parts, byName = (n) => n && parts.find((p) => String(p.n).toLowerCase() === String(n).toLowerCase());
  const only = (l) => l.length === 1 ? l[0] : null;
  if (/^(V|Vs|Vin|Vp|Vrms|Vcc|Vdd|Vgs|Vb)$/.test(k)) {
    /* a voltage source: DC value or sine / pulse amplitude. The calculator may show it as peak, RMS, or peak minus the rectifier drop. */
    const found = [];
    parts.filter((p) => p.t === 'V').forEach((p) => {
      const v = String(p.v), w = SIN.exec(v), m = !w && NUM.exec(v), amp = w ? val(args(v)[1] || '') : m ? val(m[2]) : NaN; if (!amp) return;
      const A = Math.abs(amp), drop = o.id === 'fwrc' ? [0.7, 1.4] : [];
      const map = [[A, (x) => x], ...(w ? [[A / Math.SQRT2, (x) => x * Math.SQRT2]] : []), ...drop.map((d) => [A - d, (x) => x + d])].find((c) => near(c[0], Math.abs(old)));
      if (map) found.push({ name: p.n, set: (x) => { const y = spv(map[1](Math.abs(x)) * Math.sign(amp) * (Math.sign(x * old) || 1)); p.v = w ? setArg(v, 1, y) : v.replace(NUM, '$1' + y); } });
    });
    return only(found);
  }
  if (k === 'f') return only(parts.filter((p) => p.t === 'V' && /\bsin\s*\(/i.test(p.v) && near(val(args(p.v)[2] || ''), old))
    .map((p) => ({ name: p.n, set: (x) => { if (x > 0) p.v = setArg(String(p.v), 2, spv(x)); } })));
  const names = String(o.names || '').split(', ');
  if (o.id === 'zener' && k === 'Vz') {
    const d = byName(names[0]), m = d && String(d.v).trim().split(/\s+/)[0].replace(/[^\w.-]/g, ''), dirs = S.M.dirs;
    const i = m ? dirs.findIndex((t) => new RegExp('^\\s*\\.model\\s+' + m + '\\b[^]*\\bbv\\s*=', 'i').test(t)) : -1;
    return i < 0 ? null : { name: 'model ' + m, set: (x) => { if (x > 0) dirs[i] = dirs[i].replace(/(\bbv\s*=\s*)[\d.]+[a-z]*/i, '$1' + spv(x)); } };
  }
  if (o.id === 'xfmr' && (k === 'Np' || k === 'Ns')) {
    const p = byName(names[0]), re = /(XFMR_(?:CT_)?)(\d+)TO(\d+)/i; if (!p || !re.test(p.v)) return null;
    const next = (x) => String(p.v).replace(re, (a, h, np, ns) => h + (k === 'Np' ? x : np) + 'TO' + (k === 'Ns' ? x : ns));
    return { name: p.n, ok: (x) => typeof CELLS !== 'undefined' && !!CELLS[next(x).trim().split(/\s+/)[0].toUpperCase()], set: (x) => { p.v = next(x); } };
  }
  const idx = LINK[o.id] && LINK[o.id][k], p = byName(o.link && o.link[k] ? o.link[k] : idx != null ? names[idx] : null);
  return p && near(val(String(p.v)), old) ? { name: p.n, set: (x) => { p.v = String(p.v).replace(NUM, '$1' + spv(x)); } } : null;
}
/* changes = { input key: number }; returns true when the circuit was changed */
function toCircuit(o, changes, main) {
  const done = [], skip = [], list = [];
  Object.entries(changes).forEach(([k, x]) => {
    if (!isFinite(x) || (o.vals[k] != null && Math.abs(x - o.vals[k]) <= 1e-9 * Math.abs(x))) return;
    const t = linkFor(o, k), signed = /^(V|Vs|Vin|Vp|Vrms|Vcc|Vdd|Vgs|Vb)$/.test(k);
    if (!t || (!signed && !(x > 0)) || (t.ok && !t.ok(x))) skip.push(k); else list.push({ k, x, ...t });
  });
  if (list.length) {
    mutate(() => list.forEach((c) => c.set(c.x)));
    list.forEach((c) => { o.vals[c.k] = c.x; done.push(c.name + ': ' + c.k + ' = ' + spv(c.x)); });
    /* read the changed circuit again, but keep the open calculator as it is */
    if (read() && M.out.some((q) => q.key === o.key)) { const j = M.out.findIndex((q) => q.key === o.key); o.vals = M.out[j].vals; o.link = M.out[j].link; M.out[j] = o; cur = j; }
    mark();
  }
  if (done.length || skip.length) {
    let box = main.querySelector('.cw-msg');
    if (!box) { box = document.createElement('p'); box.className = 'input-tip cw-msg'; box.setAttribute('role', 'status'); const at = main.querySelector('.input-panel'); if (at) at.appendChild(box); }
    box.textContent = (done.length ? '✓ Circuit updated: ' + done.join(', ') + '. ' : '') + (skip.length ? skip.join(', ') + ': used in the calculator only (it is not a part value in this circuit).' : '');
  }
  return !!list.length;
}
const mark = () => win.querySelectorAll('.cw-opt').forEach((b) => { const on = +b.dataset.i === cur; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
/* Wheatstone bridge workspace: click R1..R4 to make it the unknown Rx */
function showWheat(o, main, head) {
  const it = o.sp, W = o.wst || (o.wst = { unk: null, prev: null, ch: null, two: false, edit: {}, txt: {} }), K = ['R1', 'R2', 'R3', 'R4'];
  let assumed = false;
  it.ins.forEach((q) => { const v = o.vals[q.k], has = v != null && isFinite(v); if (!has) assumed = true;
    if (!(q.k in W.txt)) W.txt[q.k] = has ? si(v).replace(' ', '').replace('µ', 'u') : q.d; });
  const fields = it.ins.map((q) => { const r = K.includes(q.k);
    return `<div class="field${r ? ' wk' : ''}" ${r ? `data-r="${q.k}"` : ''}><label for="cw_${esc(q.k)}">${esc(q.l)}</label><div class="field-control"><input id="cw_${esc(q.k)}" data-k="${esc(q.k)}" type="text" inputmode="decimal" spellcheck="false" autocomplete="off" value=""><span>${esc(q.u || '—')}</span></div></div>`; }).join('');
  const F = (k, c, t) => `<div class="formula-row" data-f="${k}"><code>${c}</code><span>${t}</span></div>`;
  main.innerHTML = head(it.t, it.d + (o.names ? ' (' + o.names + ')' : '')) +
    `<div class="calc-pane"><div class="input-panel"><div class="panel-title"><i class="fa-solid fa-sliders"></i> Input values <button type="button" class="calc-btn" data-clr="1" style="margin-left:auto;padding:5px 10px;font-size:12px" title="Lock all four resistors again, no Rx">No Rx</button><button type="button" class="calc-btn" data-two="1" style="padding:5px 10px;font-size:12px" title="Change two resistors for a balanced bridge (Vg = 0)">Change 2</button></div><form class="input-grid" autocomplete="off" onsubmit="return false">${fields}</form>` +
    `<p class="input-tip"><i class="fa-solid fa-circle-info"></i> R1–R4 are <b>locked</b> (taken from the circuit) and Vg is calculated from them. Click R1, R2, R3 or R4 box: it becomes <b>Rx</b> and shows the value that makes the bridge balanced (Vg = 0). Rx is always a <b>whole number</b>; if needed, one other resistor is changed too. Double-click a box to unlock and edit its value. A typed value goes into the circuit when you leave the box; a calculated one with <b>Apply to circuit</b>. <b>Change 2</b>: Vg is set to 0, click two resistors — the first one you choose a new value for, the last one clicked is Rx.${assumed ? ' Values not found in the circuit are assumed — edit them if needed.' : ''}</p></div>` +
    `<div class="result-panel"><div class="panel-title"><i class="fa-solid fa-square-root-variable"></i> Results</div><div id="cwr" class="result-list" aria-live="polite"></div></div>` +
    `<details class="formula-details" open><summary><i class="fa-solid fa-function"></i> Formulas</summary><div class="formula-list">` +
    F('R1', 'R1 = R2 × R3 / R4', 'Balanced bridge (Vg = 0)') + F('R2', 'R2 = R1 × R4 / R3', 'Balanced bridge (Vg = 0)') +
    F('R3', 'R3 = R1 × R4 / R2', 'Balanced bridge (Vg = 0)') + F('R4', 'R4 = R2 × R3 / R1', 'Balanced bridge (Vg = 0)') +
    F('Vg', 'Vg = VD − VB = V × ( R4/(R3+R4) − R2/(R1+R2) )', 'Output voltage (used when Vg ≠ 0)') +
    `</div></details><a class="cw-link" href="../calc" target="_blank" rel="noopener"><i class="fa-solid fa-calculator"></i><span>Calculator to Circuit</span><i class="fa-solid fa-arrow-up-right-from-square cw-ext"></i></a></div>`;
  const inp = (k) => main.querySelector('input[data-k="' + k + '"]'), fmt = (x) => si(x).replace(' ', '').replace('µ', 'u');
  const num = (x) => whole(x) && Math.abs(val(fmt(x)) - x) > 1e-9 * x ? String(Math.round(x)) : fmt(x);
  const calc = () => {
    const v = {}; it.ins.forEach((q) => { v[q.k] = val(W.txt[q.k]); });
    const box = $('#cwr', main), item = (l, r, u, n) => `<div class="result-item"><div class="result-label">${esc(l)}</div><div class="result-value">${esc(si(r))}<span class="result-unit">${typeof r === 'string' ? '' : esc(u)}</span></div>${n ? `<div class="result-note">${esc(n)}</div>` : ''}</div>`;
    let use = 'Vg', use2 = '', html = '';
    W.plan = {};
    const send = () => { if (Object.keys(W.plan).some((k) => !near(W.plan[k], o.vals[k]) && linkFor(o, k))) html += '<button type="button" class="calc-btn on" data-apply="1">Apply to circuit: ' + esc(Object.keys(W.plan).filter((k) => !near(W.plan[k], o.vals[k])).map((k) => k + ' = ' + num(W.plan[k]) + ' Ω').join(', ')) + '</button>'; };
    /* undo an earlier automatic change: every other box shows its own value again */
    K.forEach((k) => { if (k === W.unk) return; const i = inp(k), f = i.closest('.field'), own = !(W.two && k === W.ch);
      if (document.activeElement !== i) i.value = W.txt[k];
      if (own) { f.classList.remove('ch'); f.querySelector('label').textContent = it.ins.find((q) => q.k === k).l + (W.edit[k] ? '' : ' 🔒'); } });
    /* show the changed resistor in its box, so the four boxes on screen are a balanced set */
    const move = (g) => { const i = inp(g.k), f = i.closest('.field'); i.value = num(g.c); f.classList.add('ch');
      f.querySelector('label').textContent = it.ins.find((q) => q.k === g.k).l + ' — changed to balance'; };
    if (W.two) {
      const u = W.unk, c = W.ch, w = { ...v, Vg: 0 };
      if (!u || !c) html += item('Change 2 (Vg = 0)', 'Click two resistors', '', 'First click the resistor you want to change by choice, then click the one that is Rx.');
      else { const fixed = K.filter((k) => k !== u && k !== c), miss = fixed.concat(c).filter((k) => !(w[k] > 0));
        let rx = NaN, cv = w[c], note = 'Vg = 0, balance formula. ' + c + ' is your chosen value, the other two resistors stay as entered.';
        if (miss.length) note = 'Enter a valid value for ' + miss.join(', ') + '.';
        else {
          const g = whSuggest(u, w, [c])[0];
          if (g) { rx = g.rx; cv = g.c;
            if (Math.abs(cv - w[c]) > 1e-9 * w[c]) { note = c + ' = ' + num(w[c]) + ' Ω does not give a whole number, so the nearest value that does is used: ' + c + ' = ' + num(cv) + ' Ω.';
              if (document.activeElement !== inp(c)) inp(c).value = num(cv); } } }
        const ok = isFinite(rx);
        if (ok) { W.plan = { [c]: cv, [u]: rx }; send(); }
        use = u; html += item(u + ' (Rx) for a balanced bridge', ok ? num(rx) + ' Ω' : 'No whole value', '', note);
        inp(u).value = ok ? num(rx) : '';
        if (ok && isFinite(v.Vs) && v.Vs !== 0) html += item('Check: Vg with ' + c + ' = ' + num(cv) + 'Ω and ' + u + ' = ' + num(rx) + 'Ω', wheatVg({ ...w, [c]: cv, [u]: rx }), 'V', 'Vg = V × ( R4/(R3+R4) − R2/(R1+R2) )'); }
    } else if (W.unk) {
      /* R1..R4 locked, the clicked one is Rx: Rx = value that balances the bridge, Vg shows the voltage with the circuit values */
      const u = W.unk, miss = K.filter((k) => k !== u && !(v[k] > 0)), cur = v[u] > 0 ? v[u] : NaN, hasV = (isFinite(v.Vs) && v.Vs !== 0);
      const vgNow = !isNaN(cur) && !miss.length && hasV ? wheatVg(v) : NaN;
      const exact = miss.length ? NaN : WH_BAL[u](v);
      let rx = NaN, moved = null, others = [];
      if (whole(exact)) rx = Math.round(exact);
      else if (isFinite(exact) && exact > 0) {
        /* a box the user unlocked and typed in is left alone */
        others = whSuggest(u, v, K.filter((k) => k !== u && !W.edit[k]));
        if (!others.length) others = whSuggest(u, v, K.filter((k) => k !== u));
        if (others.length) { moved = others[0]; rx = moved.rx; }
      }
      const okx = isFinite(rx), bal = moved ? { ...v, [moved.k]: moved.c } : v;
      if (moved) move(moved);
      if (okx) { W.plan = moved ? { [moved.k]: moved.c, [u]: rx } : { [u]: rx }; send(); }
      html += item(u + ' (Rx) for a balanced bridge', okx ? num(rx) + ' Ω' : 'No whole value', '', miss.length ? 'Enter a valid value for ' + miss.join(', ') + '.' : !okx ? WH_BAL_TXT[u] + ': no valid resistor value for these numbers.' : WH_BAL_TXT[u] + ' (Vg = 0).' + (moved ? ' With the circuit values this is ' + fmt(exact) + ' Ω, not a whole number, so ' + moved.k + ' is changed too.' : ''));
      if (moved) html += item('Set in the circuit', moved.k + ' = ' + num(moved.c) + ' Ω, ' + u + ' = ' + num(rx) + ' Ω', '', moved.k + ' changes from ' + fmt(v[moved.k]) + ' Ω' + (isNaN(cur) ? '.' : ', ' + u + ' from ' + fmt(cur) + ' Ω.'));
      inp(u).value = okx ? num(rx) : '';
      const vgBal = okx && hasV ? wheatVg({ ...bal, [u]: rx }) : NaN;
      inp('Vg').value = isFinite(vgBal) ? fmt(vgBal) : isFinite(vgNow) ? fmt(vgNow) : '';
      if (!hasV) html += item('Vg', '—', 'V', 'Enter the supply voltage V to see Vg.');
      else {
        if (isFinite(vgNow)) html += item('Vg now (' + u + ' = ' + si(cur) + 'Ω)', vgNow, 'V', 'Vg = V × ( R4/(R3+R4) − R2/(R1+R2) ) with the present circuit values.');
        if (isFinite(vgBal)) html += item('Vg after the change', vgBal, 'V', 'Balanced bridge: Vg = 0.');
      }
      others.slice(1, 3).forEach((g, n) => { html += item('Other choice ' + (n + 1), g.k + ' = ' + num(g.c) + ' Ω, ' + u + ' = ' + num(g.rx) + ' Ω', '', 'Also balanced (Vg = 0).'); });
    } else {
      const g = K.every((k) => v[k] > 0) && (isFinite(v.Vs) && v.Vs !== 0) ? wheatVg(v) : NaN, ok = isFinite(g);
      inp('Vg').value = ok ? fmt(g) : '';
      html += item('Bridge output Vg = VD − VB', ok ? g : '—', 'V', 'Click R1, R2, R3 or R4 to make it Rx and get the value for a balanced bridge.');
      if (ok) html += item('Bridge state', Math.abs(g) <= 1e-9 * Math.max(Math.abs(v.Vs), 1e-12) ? 'Balanced' : 'Unbalanced', '', 'Balanced when Vg = 0.');
    }
    box.innerHTML = html;
    main.querySelectorAll('.formula-row').forEach((r) => r.classList.toggle('used', r.dataset.f === use || r.dataset.f === use2));
  };
  const paint = () => {
    main.querySelector('[data-two]').classList.toggle('on', W.two);
    it.ins.forEach((q) => { const i = inp(q.k), rx = q.k === W.unk, ch = W.two && q.k === W.ch, vg = q.k === 'Vg', f = i.closest('.field');
      f.classList.toggle('rx', rx); f.classList.toggle('ch', ch); i.readOnly = rx || vg || (K.includes(q.k) && !ch && !W.edit[q.k]);
      const lb = f.querySelector('label'); lb.textContent = rx ? q.l + ' — Rx (balanced value)' : ch ? q.l + ' — new value (you choose)' : vg && W.two ? q.l + ' — set to 0' : vg ? q.l + ' (calculated)' : K.includes(q.k) && !W.edit[q.k] ? q.l + ' 🔒' : q.l;
      if (vg) { if (W.two) i.value = '0'; } else if (!rx) i.value = W.txt[q.k]; });
    calc();
  };
  main.oninput = (e) => { const t = e.target.closest('input[data-k]'); if (t && !t.readOnly) { W.txt[t.dataset.k] = t.value; calc(); } };
  main.onclick = (e) => {
    if (e.target.closest('[data-apply]')) {
      const plan = { ...W.plan };
      if (toCircuit(o, plan, main)) { Object.keys(plan).forEach((k) => { W.txt[k] = num(o.vals[k]); }); paint(); }
      return; }
    if (e.target.closest('[data-clr]')) { W.unk = W.prev = W.ch = null; W.edit = {}; paint(); return; }
    if (e.target.closest('[data-two]')) { W.two = !W.two; W.ch = null; W.prev = null; paint(); return; }
    const f = e.target.closest('.field[data-r]'); if (!f || W.unk === f.dataset.r || (W.two && W.ch === f.dataset.r)) return;
    if (W.two) { W.ch = W.unk; W.unk = f.dataset.r; paint(); return; }
    W.prev = W.unk; W.unk = f.dataset.r; paint();
  };
  /* a typed value goes into the circuit when you press Enter or leave the box */
  main.onchange = (e) => { const t = e.target.closest('input[data-k]'); if (t && !t.readOnly) toCircuit(o, { [t.dataset.k]: val(t.value) }, main); };
  main.ondblclick = (e) => {
    const f = e.target.closest('.field[data-r]'); if (!f) return; const k = f.dataset.r;
    if (!W.two && W.unk === k) { W.unk = W.prev === k ? null : W.prev; W.prev = null; }
    W.edit[k] = true; paint(); const i = inp(k); i.focus(); i.select();
  };
  paint();
}
function show(i) {
  cur = i; const main = $('main', win); main.onclick = main.ondblclick = main.onchange = null;
  win.querySelectorAll('.cw-opt').forEach((b) => { const on = +b.dataset.i === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); if (on) try { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {} });
  const head = (t, d) => `<div class="workspace-head"><div><div class="eyebrow">Circuit Calculator</div><h2>${esc(t)}</h2><p>${esc(d)}</p></div></div>`;
  if (i < 0) {
    const th = M.sine ? '<th>Part<th>RMS voltage<th>RMS current<th>Average power' : '<th>Part<th>Voltage<th>Current<th>RMS current<th>Power';
    main.innerHTML = head('Circuit values', 'Switches ON. ' + (M.sine ? 'AC sine source: RMS voltage, RMS current and average power from a time-domain run (last 4 cycles)' : 'Voltage, current and power are DC values; RMS current equals the DC current')) +
      `<div class="calc-pane"><div class="result-panel" style="overflow-x:auto"><table><tr>${th}</tr>${M.rows.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c)).join('')).join('')}</table></div></div>`;
    main.oninput = null; return;
  }
  const o = M.out[i], it = o.sp; let assumed = false;
  if (o.id === 'wheat') return showWheat(o, main, head);
  const fields = it.ins.map((q) => { const v = o.vals[q.k], has = v != null && isFinite(v); if (!has) assumed = true;
    return `<div class="field"><label for="cw_${esc(q.k)}">${esc(q.l)}</label><div class="field-control"><input id="cw_${esc(q.k)}" data-k="${esc(q.k)}" type="text" inputmode="decimal" spellcheck="false" title="${has ? 'from circuit' : 'assumed, edit if needed'}" value="${esc(has ? si(v).replace(' ', '').replace('µ', 'u') : q.d)}"><span>${esc(q.u || '—')}</span></div></div>`; }).join('');
  main.innerHTML = head(it.t, it.d + (o.names ? ' (' + o.names + ')' : '')) +
    `<div class="calc-pane"><div class="input-panel"><div class="panel-title"><i class="fa-solid fa-sliders"></i> Input values</div><form class="input-grid" autocomplete="off" onsubmit="return false">${fields}</form>${assumed ? '<p class="input-tip"><i class="fa-solid fa-circle-info"></i> Values not found in the circuit are assumed — edit them if needed.</p>' : ''}</div>` +
    `<div class="result-panel"><div class="panel-title"><i class="fa-solid fa-square-root-variable"></i> Results</div><div id="cwr" class="result-list" aria-live="polite"></div></div>` +
    `<details class="formula-details" open><summary><i class="fa-solid fa-function"></i> Formulas &amp; notes</summary><div class="formula-list">${it.outs.map((q) => `<div class="formula-row"><code>${esc(q.k)} = ${esc(q.s || q.e)}</code><span>${esc(q.l + (q.u && q.u !== 'text' ? ' · ' + q.u : ''))}</span></div>`).join('')}</div></details><a class="cw-link" href="../calc" target="_blank" rel="noopener"><i class="fa-solid fa-calculator"></i><span>Calculator to Circuit</span><i class="fa-solid fa-arrow-up-right-from-square cw-ext"></i></a></div>`;
  const calc = () => { const v = {}; main.querySelectorAll('input[data-k]').forEach((n) => v[n.dataset.k] = val(n.value));
    $('#cwr', main).innerHTML = it.outs.map((q) => { const r = run(q.e, v); v[q.k] = r; return `<div class="result-item"><div class="result-label">${esc(q.l)}</div><div class="result-value">${esc(si(r))}<span class="result-unit">${q.u === 'text' || typeof r === 'string' ? '' : esc(q.u)}</span></div>${q.n ? `<div class="result-note">${esc(q.n)}</div>` : ''}</div>`; }).join(''); };
  main.oninput = calc; calc();
  const marks = () => { main.querySelectorAll('input[data-k]').forEach((n) => { const lb = n.closest('.field').querySelector('label'), on = !!linkFor(o, n.dataset.k);
    lb.textContent = lb.textContent.replace(/ ⇄$/, '') + (on ? ' ⇄' : ''); n.title = on ? 'changes the circuit too' : 'calculator only'; }); };
  main.onchange = (e) => { const t = e.target.closest('input[data-k]'); if (!t) return; const before = { ...o.vals };
    if (!toCircuit(o, { [t.dataset.k]: val(t.value) }, main)) return;
    /* values the circuit worked out again (node voltages, currents ...) */
    main.querySelectorAll('input[data-k]').forEach((n) => { const x = o.vals[n.dataset.k]; if (n !== t && n !== document.activeElement && isFinite(x) && x !== before[n.dataset.k]) n.value = si(x).replace(' ', '').replace('µ', 'u'); });
    calc(); marks(); };
  marks();
}
function read() {
  try { M = match($('#src').value); } catch (e) { $('nav', win).innerHTML = ''; $('main', win).textContent = 'Could not read this circuit: ' + e.message; return false; }
  M.out = M.out.filter((o) => (o.sp = spec(o)));
  M.out.forEach((o) => { if (M.sine && o.drop) o.drop = { ...o.drop, g: o.drop.g / Math.SQRT2, S: o.drop.S / Math.SQRT2 }; o.sp = addRms(o, adapt(o, o.sp), M.sine); });
  $('nav', win).innerHTML = `<button type="button" class="cw-opt" data-i="-1"><b>Circuit values</b><small>All parts</small></button>` + M.out.map((o, i) => `<button type="button" class="cw-opt" data-i="${i}" title="${esc(o.sp.t)}"><b>${esc(o.sp.t)}</b><small>${esc(o.names)}</small></button>`).join('');
  { const c = $('#cwCount', win); if (c) c.textContent = M.out.length; }
  return true;
}
function open() {
  const host = $('#pCalc');
  if (!host) return;
  if (!win) {
    document.head.insertAdjacentHTML('beforeend', '<style>' + CSS + '</style>');
    host.innerHTML = '<div id="cw" aria-label="Circuit calculator"><div class="cw-bar"><span class="cw-lab"><i class="fa-solid fa-calculator"></i> Calculators <em id="cwCount"></em></span><button type="button" class="calc-btn" data-a="re" title="Read the circuit again">Reset</button></div><nav aria-label="Choose calculator"></nav><main></main></div>';
    win = $('#cw');
    win.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 're') open(); else if (b.classList.contains('cw-opt')) show(+b.dataset.i); };
  }
  { const tb = $('#tabCalc'); if (tb && host.hidden) tb.click(); }
  if (!read()) return;
  show(M.out.length ? 0 : -1);
}
window.CALC_SIM = { open, match };
const b = $('#bCalc'); if (b) b.onclick = open;
const tb = $('#tabCalc'); if (tb) tb.addEventListener('click', () => { if (!win) open(); });
})();
