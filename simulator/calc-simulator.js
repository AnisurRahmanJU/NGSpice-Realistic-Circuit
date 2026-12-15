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
  const out = [], add = (id, vals, els, n) => { const key = id + els.map((e) => e.n); if (out.length < 60 && !out.some((o) => o.key === key)) {
    /* "Source voltage" always means the real source; a part that gets less shows its own voltage in the results */
    let drop, part; const k = { ohm: 'V', series: 'V', parallel: 'V', capser: 'V', cappar: 'V', divider: 'Vin', capdiv: 'Vin' }[id];
    const src = Vs.filter((s) => s.v);
    if (k && vals[k] > 0) {
      const g = vals[k], S = src.length === 1 ? Math.abs(src[0].v) : 0;
      if (S && Math.abs(g - S) > S * 1e-3) { drop = { k, g, S, lin: !E.some((e) => 'DQM'.includes(e.k)) }; vals[k] = S; }
      else if (!S && !src.some((s) => Math.abs(Math.abs(s.v) - g) <= g * 1e-3)) part = k;
    }
    out.push({ key, id, vals, n, drop, part, names: els.map((e) => e.n).join(', ') }); } };
  const on = (n) => E.filter((e) => e.p.includes(n)), oth = (e, n) => e.a === n ? e.b : e.a;
  const across = (a, b) => { const s = Vs.find((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a)); return Math.abs(s ? s.v : V(a) - V(b)) || NaN; };
  /* Wheatstone bridge: four resistors in a diamond. Two midpoints B and D each join exactly two resistors, and both go to the same two
     supply nodes A (higher voltage) and C. A meter between B and D is not needed. If there is one, its red (+) pin is the RIGHT midpoint D so
     the calculator's Vg = VD - VB is what that meter reads; without a meter the midpoint of the first-listed resistor is the left one.
     R1/R2 = top/bottom left, R3/R4 = top/bottom right. The calculator itself is WHEAT below (defined here, not in calc-data.js). */
  {
    const mids = {};
    new Set(R.flatMap((r) => r.p)).forEach((n) => { const l = on(n);
      if (n === '0' || l.length !== 2 || !l.every((q) => q.k === 'R')) return;
      const ends = l.map((q) => oth(q, n)); if (ends[0] === ends[1] || ends.includes(n)) return;
      (mids[[...ends].sort()] ||= []).push({ n, l, ends }); });
    const metersOf = P.els.filter((e) => /^(RVM|VDMM|RDMM)/i.test(e.n));
    Object.values(mids).forEach((g) => { if (g.length < 2) return;
      let pair = g.slice(0, 2);
      const m = metersOf.find((m) => { const a = f(m.pins[0]), b = f(m.pins[1]); return g.some((x) => x.n === a) && g.some((x) => x.n === b); });
      if (m) pair = [g.find((x) => x.n === f(m.pins[1])), g.find((x) => x.n === f(m.pins[0]))];
      else pair.sort((x, y) => Math.min(...x.l.map((q) => E.indexOf(q))) - Math.min(...y.l.map((q) => E.indexOf(q))));
      const [L, Rt] = pair, A = V(L.ends[0]) >= V(L.ends[1]) ? L.ends[0] : L.ends[1], Cn = A === L.ends[0] ? L.ends[1] : L.ends[0];
      const at = (x, node) => x.l.find((q) => oth(q, x.n) === node);
      const r1 = at(L, A), r2 = at(L, Cn), r3 = at(Rt, A), r4 = at(Rt, Cn);
      if (r1 && r2 && r3 && r4) { const vl = V(L.n), vr = V(Rt.n), dg = vr - vl, big = Math.max(Math.abs(vl), Math.abs(vr));
        add('wheat', { Vs: Math.abs(V(A) - V(Cn)) || undefined, R1: r1.v, R2: r2.v, R3: r3.v, R4: r4.v, Vg: Vs.some((q) => q.f) ? undefined : Math.abs(dg) <= big * 1e-9 + 1e-15 ? 0 : dg }, [r1, r2, r3, r4], 4); }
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
  L.forEach((l) => C.forEach((c) => { add('lclp', { L: l.v, C: c.v, RL: R[0] && R[0].v }, [l, c]); R.forEach((r) => { const s = Vs.find((s) => s.f), q = { R: r.v, L: l.v, C: c.v }; if (s) add('zrlc', { ...q, f: s.f, V: s.amp ? s.amp / Math.SQRT2 : s.v }, [r, l, c]); add('rlcbp', q, [r, l, c]); }); }));
  /* diodes */
  const dc = Vs[0], load = R[0];
  D.forEach((d) => {
    const zen = new RegExp('\\.model\\s+' + d.s.trim().split(/\s+/)[0] + '\\b.*\\bbv\\s*=\\s*([\\d.]+)', 'i').exec(net);
    const r = R.find((r) => [r.a, r.b].some((n) => n !== '0' && d.p.includes(n)));
    if (zen && dc) add('zener', { Vin: Math.abs(dc.v), Vz: +zen[1], Rs: r && r.v }, [d]);
    else if (/led|red|green|blue|white|yellow/i.test(d.s) && dc) add('led', { Vs: Math.abs(dc.v), Vf: Math.abs(V(d.a) - V(d.b)) || undefined }, [d]);
  });
  const ac = Vs.find((s) => s.amp);
  if (ac && D.length && load) { const full = D.length >= 4; add(full ? 'fwr' : 'hwr', { Vrms: ac.amp / Math.SQRT2, RL: load.v, f: ac.f }, D); C.forEach((c) => add('fwrc', { Vp: ac.amp - (full ? 1.4 : .7), RL: load.v, C: c.v, f: ac.f }, [c, load])); }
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
#cw table{width:100%;border-collapse:collapse;font-size:12px}#cw td,#cw th{padding:6px 5px;border-bottom:1px solid var(--line);text-align:left}#cw th{color:var(--mut)}`;
let win, M, cur = -1;
/* Wheatstone bridge calculator (used instead of the 'wheat' entry of calc-data.js).
   R1 top left, R2 bottom left, R3 top right, R4 bottom right; VB = left midpoint, VD = right midpoint, Vg = VD - VB (what a meter with + on D reads). */
const WHEAT = { id: 'wheat', t: 'Wheatstone Bridge',
  d: 'Two voltage dividers side by side. Balanced when R1×R4 = R2×R3 (Vg = 0). Enter the four resistors to get Vg, or enter the measured Vg to find an unknown / unbalanced resistor.',
  ins: [{ k: 'Vs', l: 'Supply voltage V', u: 'V', d: '10' }, { k: 'R1', l: 'R1 (top left)', u: 'Ω', d: '1k' }, { k: 'R2', l: 'R2 (bottom left)', u: 'Ω', d: '1k' },
    { k: 'R3', l: 'R3 (top right)', u: 'Ω', d: '1k' }, { k: 'R4', l: 'R4 (bottom right)', u: 'Ω', d: '1.1k' }, { k: 'Vg', l: 'Measured output voltage Vg = VD − VB', u: 'V', d: '0' }],
  outs: [
    { k: 'VB', l: 'Left midpoint VB', u: 'V', e: 'Vs*R2/(R1+R2)', s: 'V × R2/(R1+R2)', n: '' },
    { k: 'VD', l: 'Right midpoint VD', u: 'V', e: 'Vs*R4/(R3+R4)', s: 'V × R4/(R3+R4)', n: '' },
    { k: 'Vgc', l: 'Bridge output Vg = VD − VB', u: 'V', e: 'VD-VB', s: 'V × [ R4/(R3+R4) − R2/(R1+R2) ]', n: 'Positive when the right midpoint D is higher. Swap the meter probes to flip the sign.' },
    { k: 'st', l: 'Bridge state', u: '', e: "(abs(VD-VB)<=1e-9*max(abs(VD),abs(VB))+1e-15?'Bridge is balanced':'Bridge is unbalanced')", s: 'Balanced when Vg = 0, that is R1×R4 = R2×R3', n: '' },
    { k: 'bal', l: 'Balance check R1×R4 − R2×R3', u: 'Ω²', e: 'R1*R4-R2*R3', s: 'R1×R4 − R2×R3', n: 'Zero means the bridge is balanced (R1/R2 = R3/R4).' },
    { k: 'b1', l: 'To balance: R1 must be', u: 'Ω', e: "(st=='Bridge is balanced'?'Not needed':R2*R3/R4)", s: 'R1 = R2 × R3 / R4', n: 'Change only this one resistor to this value, the other three stay as entered. Shown only when the bridge is unbalanced.' },
    { k: 'b2', l: 'To balance: R2 must be', u: 'Ω', e: "(st=='Bridge is balanced'?'Not needed':R1*R4/R3)", s: 'R2 = R1 × R4 / R3', n: '' },
    { k: 'b3', l: 'To balance: R3 must be', u: 'Ω', e: "(st=='Bridge is balanced'?'Not needed':R1*R4/R2)", s: 'R3 = R1 × R4 / R2', n: '' },
    { k: 'b4', l: 'To balance: R4 must be', u: 'Ω', e: "(st=='Bridge is balanced'?'Not needed':R2*R3/R1)", s: 'R4 = R2 × R3 / R1', n: '' },
    { k: 'd1', l: 'Change needed in R1', u: 'Ω', e: "(st=='Bridge is balanced'?'Not needed':R2*R3/R4-R1)", s: 'R2×R3/R4 − R1', n: 'Plus means increase the resistor, minus means decrease it.' },
    { k: 'd2', l: 'Change needed in R2', u: 'Ω', e: "(st=='Bridge is balanced'?'Not needed':R1*R4/R3-R2)", s: 'R1×R4/R3 − R2', n: '' },
    { k: 'd3', l: 'Change needed in R3', u: 'Ω', e: "(st=='Bridge is balanced'?'Not needed':R1*R4/R2-R3)", s: 'R1×R4/R2 − R3', n: '' },
    { k: 'd4', l: 'Change needed in R4', u: 'Ω', e: "(st=='Bridge is balanced'?'Not needed':R2*R3/R1-R4)", s: 'R2×R3/R1 − R4', n: '' },
    { k: 'u4', l: 'R4 from measured Vg', u: 'Ω', e: 'R3*(R2/(R1+R2)+Vg/Vs)/(1-(R2/(R1+R2)+Vg/Vs))', s: 'k = R2/(R1+R2) + Vg/V ; R4 = R3 × k / (1 − k)', n: 'Unknown R4 from the measured Vg and the other three resistors.' },
    { k: 'u3', l: 'R3 from measured Vg', u: 'Ω', e: 'R4*(1-(R2/(R1+R2)+Vg/Vs))/(R2/(R1+R2)+Vg/Vs)', s: 'k = R2/(R1+R2) + Vg/V ; R3 = R4 × (1 − k) / k', n: 'Unknown R3 from Vg, R1, R2, R4.' },
    { k: 'u2', l: 'R2 from measured Vg', u: 'Ω', e: 'R1*(R4/(R3+R4)-Vg/Vs)/(1-(R4/(R3+R4)-Vg/Vs))', s: 'k = R4/(R3+R4) − Vg/V ; R2 = R1 × k / (1 − k)', n: 'Unknown R2 from Vg, R1, R3, R4.' },
    { k: 'u1', l: 'R1 from measured Vg', u: 'Ω', e: 'R2*(1-(R4/(R3+R4)-Vg/Vs))/(R4/(R3+R4)-Vg/Vs)', s: 'k = R4/(R3+R4) − Vg/V ; R1 = R2 × (1 − k) / k', n: 'Unknown R1 from Vg, R2, R3, R4.' }] };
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
function show(i) {
  cur = i; const main = $('main', win);
  win.querySelectorAll('.cw-opt').forEach((b) => { const on = +b.dataset.i === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); if (on) try { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {} });
  const head = (t, d) => `<div class="workspace-head"><div><div class="eyebrow">Circuit Calculator</div><h2>${esc(t)}</h2><p>${esc(d)}</p></div></div>`;
  if (i < 0) {
    const th = M.sine ? '<th>Part<th>RMS voltage<th>RMS current<th>Average power' : '<th>Part<th>Voltage<th>Current<th>RMS current<th>Power';
    main.innerHTML = head('Circuit values', 'Switches ON. ' + (M.sine ? 'AC sine source: RMS voltage, RMS current and average power from a time-domain run (last 4 cycles)' : 'Voltage, current and power are DC values; RMS current equals the DC current')) +
      `<div class="calc-pane"><div class="result-panel" style="overflow-x:auto"><table><tr>${th}</tr>${M.rows.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c)).join('')).join('')}</table></div></div>`;
    main.oninput = null; return;
  }
  const o = M.out[i], it = o.sp; let assumed = false;
  const fields = it.ins.map((q) => { const v = o.vals[q.k], has = v != null && isFinite(v); if (!has) assumed = true;
    return `<div class="field"><label for="cw_${esc(q.k)}">${esc(q.l)}</label><div class="field-control"><input id="cw_${esc(q.k)}" data-k="${esc(q.k)}" type="text" inputmode="decimal" spellcheck="false" title="${has ? 'from circuit' : 'assumed, edit if needed'}" value="${esc(has ? si(v).replace(' ', '').replace('µ', 'u') : q.d)}"><span>${esc(q.u || '—')}</span></div></div>`; }).join('');
  main.innerHTML = head(it.t, it.d + (o.names ? ' (' + o.names + ')' : '')) +
    `<div class="calc-pane"><div class="input-panel"><div class="panel-title"><i class="fa-solid fa-sliders"></i> Input values</div><form class="input-grid" autocomplete="off" onsubmit="return false">${fields}</form>${assumed ? '<p class="input-tip"><i class="fa-solid fa-circle-info"></i> Values not found in the circuit are assumed — edit them if needed.</p>' : ''}</div>` +
    `<div class="result-panel"><div class="panel-title"><i class="fa-solid fa-square-root-variable"></i> Results</div><div id="cwr" class="result-list" aria-live="polite"></div></div>` +
    `<details class="formula-details" open><summary><i class="fa-solid fa-function"></i> Formulas &amp; notes</summary><div class="formula-list">${it.outs.map((q) => `<div class="formula-row"><code>${esc(q.k)} = ${esc(q.s || q.e)}</code><span>${esc(q.l + (q.u && q.u !== 'text' ? ' · ' + q.u : ''))}</span></div>`).join('')}</div></details><a class="cw-link" href="../calc" target="_blank" rel="noopener"><i class="fa-solid fa-calculator"></i><span>Calculator to Circuit</span><i class="fa-solid fa-arrow-up-right-from-square cw-ext"></i></a></div>`;
  const calc = () => { const v = {}; main.querySelectorAll('input[data-k]').forEach((n) => v[n.dataset.k] = val(n.value));
    $('#cwr', main).innerHTML = it.outs.map((q) => { const r = run(q.e, v); v[q.k] = r; return `<div class="result-item"><div class="result-label">${esc(q.l)}</div><div class="result-value">${esc(si(r))}<span class="result-unit">${q.u === 'text' || typeof r === 'string' ? '' : esc(q.u)}</span></div>${q.n ? `<div class="result-note">${esc(q.n)}</div>` : ''}</div>`; }).join(''); };
  main.oninput = calc; calc();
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
  try { M = match($('#src').value); } catch (e) { $('nav', win).innerHTML = ''; $('main', win).textContent = 'Could not read this circuit: ' + e.message; return; }
  M.out = M.out.filter((o) => (o.sp = spec(o)));
  M.out.forEach((o) => { if (M.sine && o.drop) o.drop = { ...o.drop, g: o.drop.g / Math.SQRT2, S: o.drop.S / Math.SQRT2 }; o.sp = addRms(o, adapt(o, o.sp), M.sine); });
  $('nav', win).innerHTML = `<button type="button" class="cw-opt" data-i="-1"><b>Circuit values</b><small>All parts</small></button>` + M.out.map((o, i) => `<button type="button" class="cw-opt" data-i="${i}" title="${esc(o.sp.t)}"><b>${esc(o.sp.t)}</b><small>${esc(o.names)}</small></button>`).join('');
  { const c = $('#cwCount', win); if (c) c.textContent = M.out.length; }
  show(M.out.length ? 0 : -1);
}
window.CALC_SIM = { open, match };
const b = $('#bCalc'); if (b) b.onclick = open;
const tb = $('#tabCalc'); if (tb) tb.addEventListener('click', () => { if (!win) open(); });
})();
