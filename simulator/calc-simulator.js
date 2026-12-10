/* calc-simulator.js: "Calculate" button + floating results window. Load after ngspice.js (uses parse, runSim, srcv, wave). */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function si(v, u) {
    if (v == null || !isFinite(v)) return '—';
    if (Math.abs(v) < 1e-15) return '0 ' + u;
    const P = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
    const p = P.find((q) => Math.abs(v) >= q[0] * 0.9999) || P[P.length - 1];
    return +(v / p[0]).toPrecision(4) + ' ' + p[1] + u;
  }
  const V = (x, i) => (i == null || i < 0 ? 0 : x[i]);
  const table = (title, head, rows) => rows.length ? '<h4>' + title + '</h4><div class="tw"><table><tr>' + head.map((h) => '<th>' + h + '</th>').join('') + '</tr>' +
    rows.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table></div>' : '';

  /* voltage, current and power of one device for one solution x (same equations as the solver) */
  function eval1(d, x, on, t) {
    let v = V(x, d.a) - V(x, d.b), i = 0, p = null, note = '';
    if (d.t === 'R') { i = v * d.g; note = 'R = ' + si(1 / d.g, 'Ω'); }
    else if (d.t === 'S') { i = v / (on ? d.ron : d.roff); note = on ? 'closed' : 'open'; }
    else if (d.t === 'L' || d.t === 'V' || d.t === 'E') i = x[d.k];
    else if (d.t === 'G') i = d.g * (V(x, d.c) - V(x, d.cb));
    else if (d.t === 'I') i = t != null && d.s.w ? wave(d.s.w, t, {}) : srcv(d, 'dc', { sc: 1 });
    else if (d.t === 'D') {
      const vt = 0.02585 * d.nf; i = d.is * (Math.exp(Math.min(v / vt, 80)) - 1);
      if (d.bv) i -= d.ibv * Math.exp(Math.min(-(v + d.bv) / vt, 80));
      note = i > 1e-5 ? 'conducting' : i < -1e-5 ? 'breakdown' : 'off';
    } else if (d.t === 'Q') {
      const s = d.sg, be = s * (V(x, d.bb) - V(x, d.e)), bc = s * (V(x, d.bb) - V(x, d.c));
      const f = d.is * (Math.exp(Math.min(be / 0.02585, 80)) - 1), r = d.is * (Math.exp(Math.min(bc / 0.02585, 80)) - 1);
      const ib = s * (f / d.bf + r / d.br); i = s * (f - r * (1 + 1 / d.br)); v = V(x, d.c) - V(x, d.e);
      p = v * i + (V(x, d.bb) - V(x, d.e)) * ib;
      note = (be < 0.4 ? 'cut-off' : bc > 0.4 ? 'saturation' : 'active') + ', Ib = ' + si(ib, 'A') + ', Vbe = ' + si(s * be, 'V');
    } else if (d.t === 'M') {
      const s = d.sg; let nd = V(x, d.d), ns = V(x, d.s), k = 1;
      if (s * (nd - ns) < 0) { [nd, ns] = [ns, nd]; k = -1; }
      const ov = s * (V(x, d.g) - ns) - d.vto, ds = s * (nd - ns);
      const id = ov <= 0 ? 0 : d.beta * (ds < ov ? ov * ds - ds * ds / 2 : ov * ov / 2) * (1 + d.lam * ds);
      v = V(x, d.d) - V(x, d.s); i = k * s * id; note = ov <= 0 ? 'cut-off' : ds < ov ? 'triode' : 'saturation';
    }
    return { v: v, i: i, p: p == null ? v * i : p, note: note };
  }

  function report() {
    const text = $('#src').value, M = parse(text);
    if (M.errs.length) return '<p>Netlist error, line ' + (M.errs[0].n + 1) + ': ' + esc(M.errs[0].m) + '</p>';
    if (!M.els.length) return '<p>The circuit is empty. Build or load a circuit first.</p>';
    /* a time-varying source without .tran: simulate 10 cycles automatically */
    const per = M.els.map((e) => {
      const m = /\b(sin|tri|saw|pulse)\s*\(([^)]*)\)/i.exec(e.val || ''); if (!m) return 0;
      const a = m[2].trim().split(/[\s,]+/).map(num); return m[1].toLowerCase() === 'pulse' ? a[6] || 0 : a[2] > 0 ? 1 / a[2] : 0;
    }).filter((p) => p > 0);
    if (per.length && !M.dirs.some((d) => /^\.tran/i.test(d))) M.dirs.push('.tran ' + Math.max(...per) / 500 + ' ' + Math.max(...per) * 10 + ' uic');
    if (!per.length && !M.dirs.some((d) => /^\.tran/i.test(d))) {
      const val = (re) => M.els.filter((e) => re.test(e.k)).map((e) => num(String(e.val).split(/\s+/)[0])).filter((v) => v > 0);
      const r = Math.max(1000, ...val(/^R$/).filter((v) => v < 1e8)), c = val(/^C$/), l = val(/^L$/);
      const tau = c.length ? r * Math.max(...c) : l.length ? Math.max(...l) / 100 : 0;
      if (tau) M.dirs.push('.tran ' + tau / 200 + ' ' + tau * 10 + ' uic');
    }
    const R = runSim(M);
    if (!R || !R.op || (R.errs && R.errs.length)) return '<p>Cannot calculate: ' + esc((R && R.errs && R.errs[0]) || 'no solution') + '</p>';
    const C = R.C, x = R.op.x, sws = C.sws || [];
    const devs = C.devs.filter((d) => d.t !== 'K' && d.t !== 'T' && !/^vdmm/i.test(d.nm));
    const op = devs.map((d) => Object.assign({ d: d }, eval1(d, x, R.op.SW && R.op.SW[sws.indexOf(d)])));
    const sup = op.reduce((a, q) => a + (q.p < 0 ? -q.p : 0), 0), used = op.reduce((a, q) => a + (q.p > 0 ? q.p : 0), 0);
    let h = table('Summary (DC operating point)', ['Quantity', 'Value'], [['Power supplied', si(sup, 'W')], ['Power consumed', si(used, 'W')], ['Difference', si(sup - used, 'W')], ['Energy per 24 h', si(sup * 24, 'Wh')]]);
    h += table('Node voltages', ['Node', 'Voltage'], Object.keys(C.idx).filter((n) => !n.endsWith('.third')).map((n) => [n, si(x[C.idx[n]], 'V')]));
    h += table('Components (DC)', ['Name', 'V', 'I', 'P', 'Details'], op.map((q) => {
      const d = q.d, note = d.t === 'C' ? 'E = ' + si(0.5 * d.c * q.v * q.v, 'J') + ', Q = ' + si(d.c * q.v, 'C') : d.t === 'L' ? 'E = ' + si(0.5 * d.l * q.i * q.i, 'J') : q.note;
      return [d.nm, si(q.v, 'V'), si(q.i, 'A'), si(q.p, 'W'), note];
    }));
    h += table('Equivalent resistance seen by each source', ['Source', 'V ÷ I'], op.filter((q) => q.d.t === 'V' && Math.abs(q.i) > 1e-12 && Math.abs(q.v) > 1e-12 && !/^vam/i.test(q.d.nm)).map((q) => [q.d.nm, si(Math.abs(q.v / q.i), 'Ω')]));
    const T = R.tran && R.tran.t, X = R.tran && R.tran.X;
    if (T && T.length > 2) {
      const from = per.length ? Math.max(T[0], T[T.length - 1] - 3 * Math.max(...per)) : T[0], k0 = Math.max(1, T.findIndex((t) => t >= from));
      const dur = T[T.length - 1] - T[k0 - 1];
      const mean = (f) => { let s = 0; for (let k = k0; k < T.length; k++) s += f(k) * (T[k] - T[k - 1]); return s / dur; };
      h += table('Node waveforms (over ' + si(dur, 's') + ')', ['Node', 'Average', 'RMS', 'Min', 'Max', 'Peak-to-peak', 'Frequency', 'Duty'], Object.keys(C.idx).filter((n) => !n.endsWith('.third')).map((n) => {
        const i = C.idx[n]; let lo = Infinity, hi = -Infinity; for (let k = k0; k < T.length; k++) { lo = Math.min(lo, X[k][i]); hi = Math.max(hi, X[k][i]); }
        const mid = (lo + hi) / 2, up = [];
        if (hi - lo > 0.05) for (let k = k0; k < T.length; k++) if (X[k - 1][i] < mid && X[k][i] >= mid) up.push(T[k]);
        const fq = up.length > 1 ? (up.length - 1) / (up[up.length - 1] - up[0]) : 0;
        let high = 0; if (fq) for (let k = k0; k < T.length; k++) if (T[k] > up[0] && T[k] <= up[up.length - 1] && X[k][i] >= mid) high += T[k] - T[k - 1];
        return [n, si(mean((k) => X[k][i]), 'V'), si(Math.sqrt(mean((k) => X[k][i] ** 2)), 'V'), si(lo, 'V'), si(hi, 'V'), si(hi - lo, 'V'), fq ? si(fq, 'Hz') : '—', fq ? (100 * high / (up[up.length - 1] - up[0])).toFixed(1) + ' %' : '—'];
      }));
      h += table('Components over time', ['Name', 'V rms', 'I rms', 'P average', 'Power factor'], devs.map((d) => {
        const s = T.map((t, k) => {
          if (k < k0) return null;
          const q = eval1(d, X[k], R.tran.SW && R.tran.SW[k] && R.tran.SW[k][sws.indexOf(d)], t);
          if (d.t === 'C') { q.i = d.c * (q.v - (V(X[k - 1], d.a) - V(X[k - 1], d.b))) / (T[k] - T[k - 1]); q.p = q.v * q.i; }
          return q;
        });
        const vr = Math.sqrt(mean((k) => s[k].v ** 2)), ir = Math.sqrt(mean((k) => s[k].i ** 2)), p = mean((k) => s[k].p);
        return [d.nm, si(vr, 'V'), si(ir, 'A'), si(p, 'W'), vr * ir > 1e-12 ? (Math.abs(p) / (vr * ir)).toFixed(3) : '—'];
      }));
    }
    const f = per.length ? 1 / per[0] : 0, Ls = devs.filter((d) => d.t === 'L'), Cs = devs.filter((d) => d.t === 'C');
    if (f) h += table('Reactance at ' + si(f, 'Hz'), ['Part', 'X'], Cs.map((d) => [d.nm, si(1 / (2 * Math.PI * f * d.c), 'Ω')]).concat(Ls.map((d) => [d.nm, si(2 * Math.PI * f * d.l, 'Ω')])));
    if (Ls.length === 1 && Cs.length === 1) h += table('Resonance', ['Quantity', 'Value'], [['f0 = 1 ÷ (2π√LC)', si(1 / (2 * Math.PI * Math.sqrt(Ls[0].l * Cs[0].c)), 'Hz')]]);
    M.els.filter((e) => e.k === 'X' && /555/.test(e.val + ' ' + e.tail) && e.pins.length === 8).forEach((u) => {
      const [gnd, trig, , , , th, dis, vcc] = u.pins.map((p) => p.toLowerCase());
      const between = (t, a, b) => { const e = M.els.find((q) => q.k === t && q.pins.map((p) => p.toLowerCase()).sort().join() === [a, b].sort().join()); const o = e && op.find((q) => q.d.nm === e.n); return o ? (t === 'R' ? 1 / o.d.g : o.d.c) : 0; };
      const c = between('C', th, gnd);
      if (th === trig) {
        const a = between('R', vcc, dis), b = between('R', dis, th);
        if (a && b && c) { const hi = 0.693 * (a + b) * c, lo = 0.693 * b * c; h += table(u.n + ': 555 astable', ['Formula', 'Result'], [['R1 = ' + si(a, 'Ω') + ', R2 = ' + si(b, 'Ω') + ', C = ' + si(c, 'F'), 'from circuit'], ['t high = 0.693 (R1 + R2) C', si(hi, 's')], ['t low = 0.693 R2 C', si(lo, 's')], ['f = 1 ÷ (t high + t low)', si(1 / (hi + lo), 'Hz')], ['Duty = t high ÷ T', (100 * hi / (hi + lo)).toFixed(1) + ' %']]); }
      } else if (th === dis) {
        const a = between('R', vcc, dis);
        if (a && c) h += table(u.n + ': 555 monostable', ['Formula', 'Result'], [['Pulse width = 1.1 R C = 1.1 × ' + si(a, 'Ω') + ' × ' + si(c, 'F'), si(1.1 * a * c, 's')]]);
      }
    });
    try { h += CALC_FORMULAS(C, op); } catch (e) { h += '<p>Formulas unavailable: ' + esc(e.message) + '</p>'; }
    window.CALC_LAST = { els: M.els, op: op };
    return h + '<p>P &gt; 0: the part consumes power. P &lt; 0: it supplies power.</p>';
  }

  let win, last = null;
  function run() {
    last = $('#src').value;
    try { window.CALC_LAST = null; const html = report(); CALC_VIEW(win.lastChild, window.CALC_LAST || { els: [], op: [] }, html); } catch (e) { win.lastChild.textContent = 'Calculation failed: ' + e.message; }
  }
  function make() {
    const st = document.createElement('style');
    st.textContent = '#calcWin{position:fixed;top:64px;right:16px;width:min(680px,94vw);height:70vh;z-index:10000;display:flex;flex-direction:column;resize:both;overflow:hidden;background:var(--panel,#fff);color:var(--ink,#111);border:1px solid var(--line,#999);border-radius:10px;box-shadow:0 10px 36px #0006;font:12.5px system-ui,sans-serif}#calcWin[hidden]{display:none}' +
      '#calcWin header{display:flex;gap:8px;padding:8px 10px;cursor:move;touch-action:none;border-bottom:1px solid var(--line,#999)}#calcWin header b{flex:1}#calcBody{flex:1;overflow:auto;padding:0 12px 12px}#calcWin .tw{overflow-x:auto}#calcWin table{border-collapse:collapse;width:100%}#calcWin td,#calcWin th{border:1px solid var(--line,#999);padding:3px 8px;text-align:left;white-space:nowrap}';
    document.head.appendChild(st);
    win = document.createElement('div'); win.id = 'calcWin'; win.hidden = true;
    win.innerHTML = '<header><b>Circuit Calculations</b><button type="button">Recalculate</button><button type="button" aria-label="Close">✕</button></header><div id="calcBody"></div>';
    document.body.appendChild(win);
    const head = win.firstChild, [re, close] = head.querySelectorAll('button'); let drag = null;
    re.onclick = run; close.onclick = () => { win.hidden = true; };
    head.onpointerdown = (e) => { if (e.target.closest('button')) return; drag = [e.clientX - win.offsetLeft, e.clientY - win.offsetTop]; head.setPointerCapture(e.pointerId); };
    head.onpointermove = (e) => { if (!drag) return; win.style.right = 'auto'; win.style.left = Math.max(0, Math.min(innerWidth - 80, e.clientX - drag[0])) + 'px'; win.style.top = Math.max(0, Math.min(innerHeight - 40, e.clientY - drag[1])) + 'px'; };
    head.onpointerup = () => { drag = null; };
    setInterval(() => { if (!win.hidden && $('#src').value !== last) run(); }, 800);
  }
  const btn = $('#bCalc');
  if (btn) btn.onclick = () => { if (!win) make(); win.hidden = false; run(); };
})();
