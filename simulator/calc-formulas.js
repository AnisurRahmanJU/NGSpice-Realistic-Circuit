/* calc-formulas.js: circuit -> formulas. Reuses the calculators of ../calc-data.js (window.CALC_DATA). */
(function () {
  'use strict';
  const n = (v) => String(+(+v).toPrecision(4));
  function si(v, u) {
    if (!isFinite(v)) return '—';
    if (!u || /^(%|°|dB|text)$/.test(u)) return n(v) + (u && u !== 'text' ? ' ' + u : '');
    const p = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']].find((q) => Math.abs(v) >= q[0]) || [1, ''];
    return n(v / p[0]) + ' ' + p[1] + u;
  }
  const box = (title, lines) => lines.length ? '<h4>' + title + '</h4><pre style="white-space:pre-wrap;margin:0">' + lines.join('\n').replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</pre>' : '';
  window.CALC_FORMULAS = function (C, op) {
    const name = {}; Object.keys(C.idx).forEach((k) => { name[C.idx[k]] = k; });
    const node = (i) => i < 0 ? '0' : name[i];
    /* 1. every component */
    let h = box('Component formulas', op.map((q) => {
      const d = q.d, v = si(q.v, 'V'), i = si(q.i, 'A'), p = '   P = V × I = ' + v + ' × ' + i + ' = ' + si(q.p, 'W');
      if (d.t === 'R') return d.nm + ':  I = V ÷ R = ' + v + ' ÷ ' + si(1 / d.g, 'Ω') + ' = ' + i + p;
      if (d.t === 'C') return d.nm + ':  E = ½CV² = ½ × ' + si(d.c, 'F') + ' × (' + v + ')² = ' + si(0.5 * d.c * q.v * q.v, 'J') + '   Q = CV = ' + si(d.c * q.v, 'C');
      if (d.t === 'L') return d.nm + ':  E = ½LI² = ½ × ' + si(d.l, 'H') + ' × (' + i + ')² = ' + si(0.5 * d.l * q.i * q.i, 'J');
      return d.nm + ':' + p;
    }));
    /* 2. KCL at every node (nodes without transistors) */
    const at = {}, skip = new Set();
    op.forEach((q) => {
      const d = q.d;
      if (d.t === 'Q' || d.t === 'M') { [d.c, d.bb, d.e, d.d, d.g, d.s].forEach((k) => skip.add(k)); return; }
      [[d.a, q.i], [d.b, -q.i]].forEach(([k, i]) => { (at[k] = at[k] || []).push((i < 0 ? '− ' : '+ ') + si(Math.abs(i), 'A') + ' (' + d.nm + ')'); });
    });
    h += box('KCL: currents leaving each node add up to 0', Object.keys(at).filter((k) => !skip.has(+k)).map((k) => 'Node ' + node(+k) + ':  ' + at[k].join('  ') + ' = 0'));

    /* simplify: join nodes through closed switches / ammeters, drop open switches */
    const up = {}, find = (a) => (up[a] === undefined ? a : find(up[a]));
    const short = (q) => (q.d.t === 'R' && q.d.g >= 100) || (q.d.t === 'S' && q.note === 'closed') || /^vam/i.test(q.d.nm);
    op.filter(short).forEach((q) => { const a = find(q.d.a), b = find(q.d.b); if (a !== b) up[a] = b; });
    const els = op.filter((q) => !short(q) && !(q.d.t === 'R' && q.d.g < 1e-8) && q.d.t !== 'S' && !/^rvm/i.test(q.d.nm))
      .map((q) => ({ q: q, t: q.d.t, nm: q.d.nm, a: find(q.d.a), b: find(q.d.b) }));

    /* 3. series / parallel reduction of resistors */
    const rs = els.filter((e) => e.t === 'R').map((e) => ({ nm: e.nm, a: e.a, b: e.b, r: 1 / e.q.d.g })), busy = new Set(), steps = [];
    els.filter((e) => e.t !== 'R').forEach((e) => { busy.add(e.a); busy.add(e.b); });
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < rs.length && !again; i++) for (let j = i + 1; j < rs.length && !again; j++) {
        const x = rs[i], y = rs[j];
        let m = null;
        if ((x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a)) {
          m = { nm: '(' + x.nm + '∥' + y.nm + ')', a: x.a, b: x.b, r: x.r * y.r / (x.r + y.r) };
          steps.push(m.nm + ' = R1·R2 ÷ (R1+R2) = ' + si(x.r, 'Ω') + ' × ' + si(y.r, 'Ω') + ' ÷ (' + si(x.r, 'Ω') + ' + ' + si(y.r, 'Ω') + ') = ' + si(m.r, 'Ω'));
        } else {
          const s = [x.a, x.b].find((k) => (k === y.a || k === y.b) && !busy.has(k) && rs.filter((z) => z.a === k || z.b === k).length === 2);
          if (s !== undefined) {
            m = { nm: '(' + x.nm + '+' + y.nm + ')', a: x.a === s ? x.b : x.a, b: y.a === s ? y.b : y.a, r: x.r + y.r };
            steps.push(m.nm + ' = R1 + R2 = ' + si(x.r, 'Ω') + ' + ' + si(y.r, 'Ω') + ' = ' + si(m.r, 'Ω'));
          }
        }
        if (m) { rs.splice(j, 1); rs.splice(i, 1, m); again = true; }
      }
    }
    h += box('Equivalent resistance, step by step', steps);

    return h;
  };
})();
