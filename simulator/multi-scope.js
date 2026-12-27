/* multi-scope.js — one scope view per circuit. Load AFTER switch-ui.js.
   Several independent circuits (joined only through ground, or not at all) each get a button above the graph.
   Only a circuit that is switched ON can be viewed; its own nodes are graphed and a .dc sweep uses its own source.
   The netlist in the editor is never changed, except when "Add to code" is pressed. */
(function () {
  'use strict';
  const NN = { q: 3, j: 3, m: 4, e: 4, g: 4, s: 4 };          /* node count by element letter (default 2) */
  const GND = /^(0|gnd)$/i;
  let list = [], cur = 0;

  function findCircuits(text) {
    const par = new Map(), find = (a) => { if (!par.has(a)) par.set(a, a); while (par.get(a) !== a) a = par.get(a); return a; };
    const els = []; let skip = 0;
    const head = parse(String(text)).els.some((e) => e.line === 0);   /* first line is a part, not the title */
    String(text).split('\n').forEach((line, i) => {
      const s = line.trim();
      if (/^\.(control|subckt)\b/i.test(s)) skip++;
      else if (/^\.(endc|ends)\b/i.test(s)) skip--;
      else if (!skip && (i > 0 || head) && /^[a-z]/i.test(s)) {
        const t = s.split(/\s+/), k = t[0][0].toLowerCase();
        let nodes = t.slice(1, 1 + (NN[k] || 2));
        if (k === 'x') { const a = t.slice(1).filter((w) => !w.includes('=')); nodes = a.slice(0, -1); }
        els.push({ name: t[0], nodes: nodes.map((n) => n.toLowerCase()), val: s });
      }
    });
    els.forEach((e) => { const n = e.nodes.filter((x) => !GND.test(x)); n.forEach((x) => par.set(find(x), find(n[0]))); });
    const groups = new Map();
    els.forEach((e) => {
      const n = e.nodes.find((x) => !GND.test(x)); if (!n) return;
      const key = find(n);
      if (!groups.has(key)) groups.set(key, { els: [], nodes: new Set(), names: new Set(), srcs: [] });
      const g = groups.get(key);
      g.els.push(e); g.names.add(e.name.toLowerCase());
      e.nodes.forEach((x) => { if (!GND.test(x)) g.nodes.add(x); });
      if (/^[vi]/i.test(e.name) && !/^(vam|vdmm)/i.test(e.name)) g.srcs.push(e);
    });
    return [...groups.values()].filter((g) => g.srcs.length);
  }

  /* ON = its power switches are closed and its own supply drives some current */
  function isOn(g, R) {
    if (g.els.some((e) => /^rswm/i.test(e.name) && /\s1g\b/i.test(e.val))) return false;
    if (!R || !R.op) return true;
    const names = new Set(g.srcs.map((e) => e.name.toLowerCase()));
    const vs = R.C.devs.filter((d) => d.t === 'V' && d.k != null && names.has(String(d.nm).toLowerCase()));
    if (!vs.length || R.ac) return true;
    const rows = [R.op.x].concat(R.tran ? R.tran.X : [], R.dc ? R.dc.X : []);
    return vs.some((d) => rows.some((x) => Math.abs(x[d.k]) > 1e-7));
  }

  const belongs = (g, trace) => {
    const m = /^[a-z]+\(([^).]+)/i.exec(trace); if (!m) return false;
    const x = m[1].toLowerCase(); return g.nodes.has(x) || g.names.has(x);
  };

  /* a .dc sweep of another circuit's source is moved to this circuit's own source (same number of steps) */
  function ownSweep(text, g) {
    return text.replace(/^(\s*\.dc\s+)(\S+)\s+(\S+)\s+(\S+)\s+(\S+)/im, (all, dc, src, a, b, step) => {
      if (g.names.has(src.toLowerCase())) return all;
      const s = g.srcs[0], v = /\s(?:dc\s+)?(-?[\d.]+[a-z]*)\s*$/i.exec(s.val);
      const num = (t) => { const m = /^(-?[\d.]+)(meg|[munpk])?/i.exec(t); return m ? +m[1] * ({ meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12 }[(m[2] || '').toLowerCase()] || 1) : NaN; };
      const stop = v ? num(v[1]) : NaN, frac = num(step) / (num(b) - num(a));
      return isFinite(stop) && stop && isFinite(frac) ? dc + s.name + ' 0 ' + stop + ' ' + +(stop * frac).toPrecision(3) : dc + s.name + ' ' + a + ' ' + b + ' ' + step;
    });
  }

  /* while the graph is solved, the solver is handed the netlist that sweeps the viewed circuit's source */
  let sweepNet = null;
  const solve0 = window.runSim;
  window.runSim = function (M) {
    if (sweepNet && M === S.P) { M = sweepNet; sweepNet = null; }
    return solve0.call(this, M);
  };

  const run0 = window.runSimUI;
  window.runSimUI = function () {
    const src = document.getElementById('src').value;
    list = findCircuits(src);
    if (list.length < 2) return run0.apply(this, arguments);
    let full = null;
    try { full = runSim(S.P); } catch (e) { /* the normal run reports the error */ }
    list.forEach((g) => { g.on = isOn(g, full); });
    if (!list[cur] || !list[cur].on) cur = Math.max(0, list.findIndex((g) => g.on));
    const t = ownSweep(src, list[cur]);
    if (t !== src) sweepNet = parse(t);
    try { return run0.apply(this, arguments); } finally { sweepNet = null; }
  };

  const bar = document.createElement('div');
  bar.id = 'circBar';
  bar.style.cssText = 'display:none;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;flex:none;font-size:13px';
  const out = document.getElementById('out');
  out.parentNode.insertBefore(bar, out);

  const isMulti = () => list.length > 1 && !!RES && !!RES.tr;
  function onView(fn) {
    const R = RES, all = R.tr;
    R.tr = all.filter((t) => belongs(list[cur], t.name));
    try { return fn(); } finally { R.tr = all; }
  }

  const show0 = window.showTab;
  window.showTab = function () {
    const multi = isMulti();
    if (multi) onView(() => show0.apply(this, arguments)); else show0.apply(this, arguments);
    bar.style.display = multi ? 'flex' : 'none';
    if (!multi) return;
    const g = list[cur], inCode = ctlTraces(RES.tr.filter((t) => belongs(g, t.name))).length > 0;
    bar.innerHTML = list.map((c, i) => '<button type="button" data-c="' + i + '"' + (c.on ? '' : ' disabled') +
      ' style="padding:4px 10px;border-radius:6px;border:1px solid #2e7368;cursor:pointer;' + (i === cur ? 'background:#1f6f5f;color:#fff' : '') + (c.on ? '' : ';opacity:.5') + '">Circuit ' +
      (i + 1) + ' (' + c.srcs[0].name + ')' + (c.on ? '' : ' · OFF') + '</button>').join('') +
      (inCode || TAB === 'op' ? '' : '<span>No plot line for circuit ' + (cur + 1) + ' (' + g.srcs[0].name + ') in the code.</span><button type="button" data-add style="padding:4px 10px;border-radius:6px;cursor:pointer">Add to code</button>');
  };

  /* solve again for the circuit now on view; a plain .op circuit (no plot line) runs like it does automatically */
  function rerun() {
    const tab = TAB;
    OPFORCE = !hasCtl(document.getElementById('src').value);
    try { window.runSimUI(); } finally { OPFORCE = false; }
    SIMLIVE = !!(RES && RES.op && !(RES.errs && RES.errs.length)); animBtns();
    if (SIMLIVE) startAnim(tab === 'op' ? 'op' : animPick());
  }

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !RES) return;
    if (b.hasAttribute('data-add')) {
      const el = document.getElementById('src');
      if (el.readOnly) { toast('Sign in with Google to edit NGSpice code.'); return; }
      const picked = RES.tr.filter((t) => belongs(list[cur], t.name) && SEL[TAB] && SEL[TAB].has(t.name)).map((t) => t.name);
      if (!picked.length) return;
      el.value = el.value.replace(/^([ \t]*\.endc\b)/im, '  plot ' + picked.join(' ') + '\n$1');
      onText(false);
    } else cur = +b.dataset.c;
    rerun();
  });

  /* probing a node of another circuit (switched ON) moves the view to that circuit first */
  const probe0 = window.probe;
  window.probe = function (net) {
    if (!isMulti()) return probe0(net);
    const i = list.findIndex((c) => c.nodes.has(String(net).toLowerCase()));
    if (i >= 0 && i !== cur) { if (!list[i].on) return; cur = i; rerun(); }
    if (isMulti()) onView(() => probe0(net));
  };

  /* Operating point table: only the circuit on view */
  const op0 = window.opHTML;
  window.opHTML = function (R) {
    if (list.length < 2) return op0(R);
    const g = list[cur], idx = {};
    Object.keys(R.C.idx).forEach((n) => { if (g.nodes.has(n.toLowerCase())) idx[n] = R.C.idx[n]; });
    return op0({ C: { idx }, op: R.op, rows: R.rows.filter((r) => g.names.has(String(r[0]).toLowerCase())) });
  };

  /* ticking a trace must not overwrite the other circuits' plot lines */
  const sync0 = window.syncPlotCode;
  window.syncPlotCode = function () { if (list.length < 2) return sync0.apply(this, arguments); };
})();
