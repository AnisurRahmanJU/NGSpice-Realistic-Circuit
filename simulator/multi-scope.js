/* multi-scope.js — one scope view per circuit, with its own analyses. Load AFTER switch-ui.js.
   Several independent circuits (joined only through ground, or not at all) each get a button above the graph.
   Only a circuit that is switched ON can be viewed; its own nodes are graphed.

   Which analysis belongs to which circuit (ngspice syntax, nothing invented):
     .control
       run
       dc V2 0 5 0.1          <- a command ...
       plot v(q)              <- ... and the plot / print lines after it belong to the circuit whose vectors they name
       tran 1u 200u
       plot v(q)
     .endc
   .dc belongs to the circuit that contains the swept source.  A single .tran / .ac is shared by all circuits.
   The netlist is changed only when the user ticks a trace, probes a node or adds an analysis. */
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
    /* canvas wires are small RWIRE resistors: whatever they tie to node 0 is ground too, not a link between circuits */
    const wires = els.filter((e) => /^rwire/i.test(e.name)), earth = new Set(['0', 'gnd']);
    for (let more = true; more;) {
      more = false;
      wires.forEach((w) => { if (w.nodes.some((n) => earth.has(n))) w.nodes.forEach((n) => { if (!earth.has(n)) { earth.add(n); more = true; } }); });
    }
    const GND = { test: (n) => earth.has(n) };
    els.forEach((e) => { const n = e.nodes.filter((x) => !GND.test(x)); n.forEach((x) => par.set(find(x), find(n[0]))); });
    const groups = new Map();
    els.forEach((e) => {
      const n = e.nodes.find((x) => !GND.test(x)); if (!n) return;
      const key = find(n);
      if (!groups.has(key)) groups.set(key, { els: [], nodes: new Set(), names: new Set(), srcs: [], gnd: new Set() });
      const g = groups.get(key);
      if (!/^rwire/i.test(e.name)) e.nodes.forEach((x) => { if (GND.test(x) && x !== '0' && x !== 'gnd') g.gnd.add(x); });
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
    const x = m[1].toLowerCase(); return g.nodes.has(x) || g.names.has(x) || g.gnd.has(x);
  };

  const KINDS = ['op', 'dc', 'ac', 'tran'];
  const same = (c) => c.toLowerCase().replace(/\s+/g, ' ');
  const VEC = /\b(vdb|vm|vp|vr|vi|v|i)\(\s*([^()]+?)\s*\)/gi;
  const owns = (g, w) => [...w.matchAll(VEC)].some((m) => m[2].split(',').some((n) => belongs(g, 'v(' + n.trim() + ')')));

  /* every analysis (dot card or .control command) and every plot line with the command it follows (null = run / dot cards) */
  function analyses(text) {
    const items = [], plots = []; let ctl = 0, sub = 0, cmd = null;
    String(text).split('\n').forEach((line, i) => {
      const s = line.trim().replace(/\s*[;$].*$/, '');
      if (/^\.control\b/i.test(s)) { ctl = 1; cmd = null; return; }
      if (/^\.endc\b/i.test(s)) { ctl = 0; return; }
      if (/^\.subckt\b/i.test(s)) sub++; else if (/^\.ends\b/i.test(s)) sub--;
      if (sub > 0) return;
      const m = (ctl ? /^(op|dc|ac|tran)\b/i : /^\.(op|dc|ac|tran)\b/i).exec(s);
      if (m) {
        const it = { k: m[1].toLowerCase(), card: ctl ? '.' + s : s, line: i, ctl: !!ctl, claim: new Set() };
        items.push(it); if (ctl) cmd = it;
      } else if (ctl && /^run\b/i.test(s)) cmd = null;
      else if (ctl && /^(plot|print)\b/i.test(s)) {
        plots.push({ i, cmd });
        if (cmd) list.forEach((g, n) => { if (owns(g, s)) cmd.claim.add(n); });
      }
    });
    return { items, plots };
  }

  /* the analysis of kind k that circuit n observes (null = none) */
  function pick(A, n, k) {
    const all = A.items.filter((a) => a.k === k), last = (a) => a[a.length - 1] || null;
    const mine = last(all.filter((a) => a.claim.has(n)));
    if (mine) return mine;
    if (k === 'dc') return last(all.filter((a) => list[n].names.has(String(a.card.split(/\s+/)[1]).toLowerCase())));
    if (new Set(all.map((a) => same(a.card))).size === 1) return all[0];
    const taken = new Set(all.filter((a) => a.claim.size).map((a) => same(a.card)));
    return last(all.filter((a) => !taken.has(same(a.card))));
  }

  /* the netlist solved for the circuit on view: the whole matrix, with only that circuit's analyses */
  function netFor(text, n) {
    const A = analyses(text);
    const dirs = S.P.dirs.filter((d) => !/^\.(op|dc|ac|tran)\b/i.test(d)).concat(KINDS.map((k) => pick(A, n, k)).filter(Boolean).map((a) => a.card));
    return Object.assign(Object.create(Object.getPrototypeOf(S.P)), S.P, { dirs });
  }

  /* the plot lines that go with analysis k of the circuit on view */
  function scope(k) {
    const A = analyses(document.getElementById('src').value), a = pick(A, cur, k);
    const cmd = a && a.ctl ? a : null;
    return { A, cmd, lines: new Set(A.plots.filter((p) => (p.cmd && p.cmd.line) === (cmd && cmd.line)).map((p) => p.i)) };
  }

  const run0 = window.runSimUI;
  window.runSimUI = function () {
    const src = document.getElementById('src').value;
    list = findCircuits(src);
    if (list.length < 2) return run0.apply(this, arguments);
    let full = null;
    try { full = runSim(S.P); } catch (e) { /* the normal run reports the error */ }
    list.forEach((g) => { g.on = isOn(g, full); });
    if (!list[cur] || !list[cur].on) cur = Math.max(0, list.findIndex((g) => g.on));
    const P0 = S.P;
    S.P = netFor(src, cur);
    try { return run0.apply(this, arguments); } finally { S.P = P0; }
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
    const text = document.getElementById('src').value, A = analyses(text);
    const uses = (n) => KINDS.map((k) => pick(A, n, k)).filter(Boolean);
    const g = list[cur], btn = 'style="padding:4px 10px;border-radius:6px;cursor:pointer"';
    let note = uses(cur).length ? '<span>Uses: <code>' + uses(cur).map((a) => esc(a.card)).join('</code> · <code>') + '</code></span>' : '';
    if (TAB !== 'op' && !pick(A, cur, TAB))
      note += '<span>No .' + TAB + ' for circuit ' + (cur + 1) + '.</span><button type="button" data-an="' + TAB + '" ' + btn + '>Add .' + TAB + ' for ' + esc(g.srcs[0].name) + '</button>';
    else if (TAB !== 'op' && !ownTraces(RES.tr.filter((t) => belongs(g, t.name)), TAB).length)
      note += '<span>No plot line in the code.</span><button type="button" data-add ' + btn + '>Add to code</button>';
    bar.innerHTML = list.map((c, i) => '<button type="button" data-c="' + i + '"' + (c.on ? '' : ' disabled') +
      ' style="padding:4px 10px;border-radius:6px;border:1px solid #2e7368;cursor:pointer;' + (i === cur ? 'background:#1f6f5f;color:#fff' : '') + (c.on ? '' : ';opacity:.5') + '">Circuit ' +
      (i + 1) + ' (' + esc(c.srcs[0].name) + ')' + (c.on ? ' · ' + uses(i).map((a) => a.k).join(' ') : ' · OFF') + '</button>').join('') + note;
  };

  /* traces named by the plot lines of analysis k (circuit on view) */
  const traces0 = window.ctlTraces;
  function ownTraces(trs, k) {
    const sc = scope(k), out = new Set();
    ctlLines(document.getElementById('src').value).filter((L) => sc.lines.has(L.i)).forEach((L) => {
      for (const m of L.rest.split(CTL_OPT)[0].matchAll(VEC)) {
        const name = (m[1].toLowerCase() === 'i' ? 'i' : 'v') + '(' + m[2].toLowerCase() + ')';
        const t = trs.find((x) => x.name.toLowerCase() === name); if (t) out.add(t);
      }
    });
    return [...out];
  }
  window.ctlTraces = function (trs) {
    if (!isMulti() || TAB === 'op') return traces0(trs);
    const own = ownTraces(trs, TAB);
    return own.length ? own : traces0(trs);
  };

  /* add an analysis for the circuit on view: a .control command followed by its own plot line */
  function addAnalysis(k) {
    const el = document.getElementById('src');
    if (el.readOnly) { toast('Sign in with Google to edit NGSpice code.'); return; }
    list = findCircuits(el.value);
    if (!list[cur]) cur = 0;
    const g = list[cur], A = analyses(el.value), have = pick(A, cur, k);
    if (have && (have.claim.has(cur) || k === 'dc')) { toast('Circuit ' + (cur + 1) + ' already has ' + have.card + ' (edit it in the code)', 'info'); return; }
    const src = g.srcs.find((e) => /^v/i.test(e.name)) || g.srcs[0];
    const sine = /sin\s*\(\s*[^\s,)]+[\s,]+[^\s,)]+[\s,]+([^\s,)]+)/i.exec(src.val), f = sine ? num(sine[1]) : 0;
    const dcv = /^\S+\s+\S+\s+\S+\s+(?:dc\s+)?([-+]?[\d.]+[a-z]*)/i.exec(src.val), stop = (dcv && num(dcv[1])) || 5;
    const eng3 = (v) => { const u = [[1, ''], [1e-3, 'm'], [1e-6, 'u'], [1e-9, 'n']].find((x) => v >= x[0] * 0.999) || [1e-12, 'p']; return +(v / u[0]).toPrecision(3) + u[1]; };
    const card = k === 'dc' ? 'dc ' + src.name + ' 0 ' + stop + ' ' + +(stop / 50).toPrecision(2)
      : k === 'ac' ? 'ac dec 20 10 100k'
      : f > 0 ? 'tran ' + eng3(0.01 / f) + ' ' + eng3(5 / f) : 'tran 10u 5m';
    const fed = new Set(src.nodes), nodes = [...g.nodes].filter((n) => !fed.has(n));
    const vec = (nodes.length ? nodes : [...g.nodes]).slice(0, 2).map((n) => (k === 'ac' ? 'vdb(' : 'v(') + n + ')').join(' ');
    const ls = el.value.replace(/\s+$/, '').split('\n');
    if (k === 'ac' && !sine && !/\sac\s/i.test(src.val)) {
      const i = ls.findIndex((l) => l.trim().split(/\s+/)[0] === src.name); if (i >= 0) ls[i] += ' AC 1';
    }
    const ci = ls.findIndex((l) => /^\s*\.control\b/i.test(l)), ei = ls.findIndex((l) => /^\s*\.endc\b/i.test(l));
    if (ci >= 0 && ei > ci) ls.splice(ei, 0, '  ' + card, '  plot ' + vec);
    else {
      const end = ls.findIndex((l) => /^\s*\.end\s*$/i.test(l));
      ls.splice(end >= 0 ? end : ls.length, 0, '.control', '  run', '  ' + card, '  plot ' + vec, '.endc');
    }
    el.value = ls.join('\n'); PLOTSIG = null;
    onText(false); clearTimeout(simT);
    TAB = k; rerun();
  }

  /* "+ Analysis" adds to the circuit on view when there are several circuits */
  const menu = document.getElementById('addan'), add0 = menu.onchange;
  menu.onchange = function (ev) {
    const k = ev.target.value;
    if (!/^(dc|ac|tran)$/.test(k) || findCircuits(document.getElementById('src').value).length < 2) return add0.apply(this, arguments);
    ev.target.value = ''; addAnalysis(k);
  };

  /* solve again for the circuit now on view; a plain .op circuit (no plot line) runs like it does automatically */
  function rerun() {
    const tab = TAB;
    OPFORCE = !hasCtl(document.getElementById('src').value);
    try { window.runSimUI(); } finally { OPFORCE = false; }
    SIMLIVE = !!(RES && RES.op && !(RES.errs && RES.errs.length)); animBtns();
    if (RES && RES.op && tab !== 'op' && !RES[tab]) { stopAnim(true); TAB = tab; showTab(); }   /* stay on the tab: the bar offers to add it */
    else if (SIMLIVE) startAnim(tab === 'op' ? 'op' : animPick());
  }

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !RES) return;
    if (b.dataset.an) { addAnalysis(b.dataset.an); return; }
    if (b.hasAttribute('data-add')) {
      const el = document.getElementById('src');
      if (el.readOnly) { toast('Sign in with Google to edit NGSpice code.'); return; }
      window.syncPlotCode(TAB);                 /* writes the plot line and runs */
      return;
    } else cur = +b.dataset.c;
    rerun();
  });

  /* probing a node (click on a wire / Probe button): tick its trace, write it in the code and run.
     A node of another circuit (switched ON) moves the view to that circuit first. */
  const probe0 = window.probe;
  window.probe = function (net) {
    if (isMulti()) {
      const i = list.findIndex((c) => belongs(c, 'v(' + net + ')'));
      if (i >= 0 && i !== cur) { if (!list[i].on) return; cur = i; rerun(); }
    }
    const name = 'v(' + net + ')';
    if (!net || !RES || !RES.tr || !RES.tr.some((t) => t.name === name) || !['tran', 'ac', 'dc'].some((k) => RES[k])) return;
    if (isMulti()) onView(() => probe0(net)); else probe0(net);
    if (SEL[TAB] && SEL[TAB].has(name)) window.syncPlotCode(TAB);
  };

  /* Operating point table: only the circuit on view */
  const op0 = window.opHTML;
  window.opHTML = function (R) {
    if (list.length < 2) return op0(R);
    const g = list[cur], idx = {};
    Object.keys(R.C.idx).forEach((n) => { if (g.nodes.has(n.toLowerCase())) idx[n] = R.C.idx[n]; });
    return op0({ C: { idx }, op: R.op, rows: R.rows.filter((r) => g.names.has(String(r[0]).toLowerCase())) });
  };

  /* ---------- ticked traces -> plot line in the NGSpice code -> run ---------- */
  /* several circuits: only the vectors of the circuit on view are rewritten, the other circuits keep their plot lines */
  function writeOwnPlot(kind) {
    const g = list[cur], el = document.getElementById('src');
    const sel = RES.tr.filter((t) => belongs(g, t.name) && SEL[kind].has(t.name));
    if (!sel.length) return;
    const vec = sel.map((t) => (kind !== 'ac' ? t.name : t.k === 'i' ? 'db(' + t.name + ')' : 'vdb(' + t.name.slice(2, -1) + ')')).join(' ');
    /* split a plot body at spaces outside brackets */
    const words = (body) => {
      const o = []; let w = '', d = 0;
      for (const ch of body) {
        if (ch === '(') d++; else if (ch === ')') d--;
        if (/\s/.test(ch) && d <= 0) { if (w) o.push(w); w = ''; } else w += ch;
      }
      if (w) o.push(w); return o;
    };
    const own = (w) => [...w.matchAll(/\b(?:vdb|vm|vp|vr|vi|v|i)\(\s*([^()]+?)\s*\)/gi)]
      .some((m) => m[1].split(',').some((n) => belongs(g, 'v(' + n.trim() + ')')));
    const ls = el.value.split('\n'), sc = scope(kind); let done = false;
    ctlLines(el.value).filter((L) => sc.lines.has(L.i)).forEach((L) => {
      const body = L.rest.split(CTL_OPT)[0], tail = L.rest.slice(body.length), all = words(body);
      const others = all.filter((w) => !own(w));
      if (others.length === all.length) return;
      const out = [];
      if (others.length) out.push(L.ind + L.cmd + ' ' + others.join(' ') + tail);
      if (!done) { out.push(L.ind + L.cmd + ' ' + vec + (others.length ? '' : tail)); done = true; }
      ls[L.i] = out.length ? out.join('\n') : null;
    });
    if (!done) {
      const at = (re) => ls.findIndex((l) => l !== null && re.test(l));
      const ci = at(/^\s*\.control\b/i), ei = at(/^\s*\.endc\b/i);
      if (sc.cmd) ls.splice(sc.cmd.line + 1, 0, '  plot ' + vec);           /* right after its own command */
      else if (ci >= 0 && ei > ci) {                                        /* with "run", before the first command */
        const first = sc.A.items.find((a) => a.ctl), pos = first ? first.line : ei;
        const ran = ls.slice(ci, pos).some((l) => /^\s*run\b/i.test(l || ''));
        ls.splice(pos, 0, ...(ran ? [] : ['  run']), '  plot ' + vec);
      } else {
        const end = at(/^\s*\.end\s*$/i);
        ls.splice(end >= 0 ? end : ls.length, 0, '.control', '  run', '  plot ' + vec, '.endc');
      }
    }
    const text = ls.filter((l) => l !== null).join('\n');
    if (text === el.value) return;
    const top = el.scrollTop, left = el.scrollLeft;
    el.value = text; el.scrollTop = top; el.scrollLeft = left;
    PLOTSIG = ctlLines(text).map((x) => x.cmd + x.rest).join('\n');   /* keep the ticks as they are */
    S_P_refresh();
  }

  let runT;
  const sync0 = window.syncPlotCode;
  window.syncPlotCode = function (kind) {
    const el = document.getElementById('src'), before = el.value;
    if (isMulti()) writeOwnPlot(kind); else sync0.apply(this, arguments);
    if (el.value === before) return;
    clearTimeout(runT);
    runT = setTimeout(() => { if (RES) rerun(); }, 0);
  };
})();
