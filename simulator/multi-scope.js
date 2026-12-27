/* multi-scope.js — one scope view per circuit, with its own analyses. Load AFTER switch-ui.js.
   Several independent circuits (joined only through ground, or not at all) each get a button above the graph.
   Only a circuit that is switched ON can be viewed; its own nodes are graphed.

   Netlist format (standard ngspice): analyses are dot cards OUTSIDE .control; the block holds only run / plot / print.
     .dc V1 0 9 0.5
     .tran 10u 5m
     * circuit V2: .tran 1u 300u      <- only needed to say which circuit a card is for
     .tran 1u 300u
     .control
     run
     plot v(c)
     plot v(q)
     .endc
   .dc belongs to the circuit that contains the swept source.  A single .tran / .ac is shared by all circuits.
   With several: the "* circuit NAME:" comment (or "; NAME" after the card) decides, otherwise 1st card -> 1st circuit, 2nd -> 2nd.
   Deleting a whole circuit (or its supply) on the canvas also deletes its analyses, plot / print vectors and .ic values.
   Deleting every component leaves only .title / .op / .end.
   Otherwise the netlist is changed only when the user ticks a trace, probes a node, adds an analysis, or runs a netlist that
   still has op / dc / ac / tran commands inside .control (they are moved out). */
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
  const norm = (c) => c.toLowerCase().replace(/\s+uic\b/, '').replace(/\s+/g, ' ').trim();
  const VEC = /\b(vdb|vm|vp|vr|vi|v|i)\(\s*([^()]+?)\s*\)/gi;
  const owns = (g, w) => [...w.matchAll(VEC)].some((m) => m[2].split(',').some((n) => belongs(g, 'v(' + n.trim() + ')')));

  /* every analysis dot card outside .control / .subckt, with the circuit names written next to it */
  function analyses(text) {
    const items = [], tags = new Map(); let ctl = 0, sub = 0;
    const tag = (card, name) => { const k = norm(card); if (!tags.has(k)) tags.set(k, new Set()); tags.get(k).add(name.toLowerCase()); };
    String(text).split('\n').forEach((line) => {
      const s = line.trim(), note = /^\*\s*circuit\s+(\S+?)\s*:\s*(\.(?:dc|ac|tran)\b.*)$/i.exec(s);
      if (note) { tag(note[2], note[1]); return; }
      if (/^\.control\b/i.test(s)) ctl = 1; else if (/^\.endc\b/i.test(s)) ctl = 0;
      else if (/^\.subckt\b/i.test(s)) sub++; else if (/^\.ends\b/i.test(s)) sub--;
      const m = !ctl && sub <= 0 && /^\.(op|dc|ac|tran)\b[^;$]*/i.exec(s);
      if (!m) return;
      items.push({ k: m[1].toLowerCase(), card: m[0].trim() });
      const after = /[;$]\s*(\S+)/.exec(s); if (after) tag(m[0], after[1]);
    });
    /* a kind written only as a control command (scripts that are not moved out) keeps working as before */
    ((S.P && S.P.dirs) || []).forEach((d) => {
      const m = /^\.(op|dc|ac|tran)\b/i.exec(d);
      if (m && !items.some((a) => a.k === m[1].toLowerCase())) items.push({ k: m[1].toLowerCase(), card: d });
    });
    return { items, tags };
  }

  const taggedFor = (A, a, n) => [...(A.tags.get(norm(a.card)) || [])].some((x) => list[n].names.has(x));

  /* the analysis of kind k that circuit n observes (null = none) */
  function pick(A, n, k) {
    const all = A.items.filter((a) => a.k === k), last = (a) => a[a.length - 1] || null;
    if (k === 'dc') return last(all.filter((a) => list[n].names.has(String(a.card.split(/\s+/)[1]).toLowerCase())));
    const mine = last(all.filter((a) => taggedFor(A, a, n)));
    if (mine) return mine;
    if (new Set(all.map((a) => norm(a.card))).size === 1) return all[0];
    const free = all.filter((a) => !list.some((g, i) => taggedFor(A, a, i)));
    const waiting = list.map((g, i) => i).filter((i) => !all.some((a) => taggedFor(A, a, i)));
    return free[waiting.indexOf(n)] || free[0] || null;
  }

  /* the netlist solved for the circuit on view: the whole matrix, with only that circuit's analyses */
  function netFor(text, n) {
    const A = analyses(text);
    const dirs = S.P.dirs.filter((d) => !/^\.(op|dc|ac|tran)\b/i.test(d)).concat(KINDS.map((k) => pick(A, n, k)).filter(Boolean).map((a) => a.card));
    return Object.assign(Object.create(Object.getPrototypeOf(S.P)), S.P, { dirs });
  }

  /* op / dc / ac / tran typed inside .control -> dot cards above it.  Real scripts (loops, alter, let ...) are left alone. */
  function hoist(text) {
    const ls = String(text).split('\n');
    const ci = ls.findIndex((l) => /^\s*\.control\b/i.test(l)), ei = ls.findIndex((l, i) => i > ci && /^\s*\.endc\b/i.test(l));
    if (ci < 0 || ei < 0) return text;
    const body = ls.slice(ci + 1, ei), isCmd = (l) => /^\s*(op|dc|ac|tran)(\s|$)/i.test(l);
    if (!body.some(isCmd) || body.some((l) => !isCmd(l) && !/^\s*($|\*|;|(run|plot|print)\b)/i.test(l))) return text;
    const have = new Set(ls.filter((l) => /^\s*\./.test(l)).map(norm)), cards = [];
    body.filter(isCmd).forEach((l) => { const c = '.' + l.trim().replace(/\s*[;$].*$/, ''); if (!have.has(norm(c))) { have.add(norm(c)); cards.push(c); } });
    const seen = new Set();                        /* the same plot line after two analyses is written once */
    const rest = body.filter((l) => { if (isCmd(l)) return false; if (!/^\s*(plot|print)\b/i.test(l)) return true; const k = norm(l); return !seen.has(k) && !!seen.add(k); });
    if (!rest.some((l) => /^\s*run\b/i.test(l))) rest.unshift('run');
    ls.splice(ci + 1, ei - ci - 1, ...rest);
    ls.splice(ci, 0, ...cards);
    return ls.join('\n');
  }

  const run0 = window.runSimUI;
  window.runSimUI = function () {
    const el = document.getElementById('src'), moved = hoist(el.value);
    if (moved !== el.value) { el.value = moved; S_P_refresh(); }
    const src = el.value;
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

  /* for switch-ui.js: is the circuit on view cut by switch p?  null = only one circuit, false = p belongs to another one */
  window.MSCOPE = {
    cut(p) {
      if (list.length < 2) return null;
      const name = String(p.n).toLowerCase(), g = findCircuits(document.getElementById('src').value).find((c) => c.names.has(name));
      if (!g || !list[cur].names.has(name)) return false;
      if (window.CIRC && window.CIRC.deadZone().parts.has(p.id)) return true;
      return !isOn(g, runSim(S.P));
    }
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
    else if (TAB !== 'op' && !ctlTraces(RES.tr.filter((t) => belongs(g, t.name))).length)
      note += '<span>No plot line in the code.</span><button type="button" data-add ' + btn + '>Add to code</button>';
    bar.innerHTML = list.map((c, i) => '<button type="button" data-c="' + i + '"' + (c.on ? '' : ' aria-disabled="true" title="Switch is OFF"') +
      ' style="padding:4px 10px;border-radius:6px;border:1px solid #2e7368;cursor:pointer;' + (i === cur ? 'background:#1f6f5f;color:#fff' : '') + (c.on ? '' : ';opacity:.5') + '">Circuit ' +
      (i + 1) + ' (' + esc(c.srcs[0].name) + ')' + (c.on ? ' · ' + uses(i).map((a) => a.k).join(' ') : ' · OFF') + '</button>').join('') + note;
  };

  /* add an analysis for the circuit on view: a dot card outside .control, plus a plot line if the circuit has none */
  function addAnalysis(k) {
    const el = document.getElementById('src');
    if (el.readOnly) { toast('Sign in with Google to edit NGSpice code.'); return; }
    list = findCircuits(el.value);
    if (!list[cur]) cur = 0;
    const g = list[cur], A = analyses(el.value), have = pick(A, cur, k);
    if (have && (k === 'dc' || taggedFor(A, have, cur))) { toast('Circuit ' + (cur + 1) + ' already has ' + have.card + ' (edit it in the code)', 'info'); return; }
    const src = g.srcs.find((e) => /^v/i.test(e.name)) || g.srcs[0];
    const sine = /sin\s*\(\s*[^\s,)]+[\s,]+[^\s,)]+[\s,]+([^\s,)]+)/i.exec(src.val), f = sine ? num(sine[1]) : 0;
    const dcv = /^\S+\s+\S+\s+\S+\s+(?:dc\s+)?([-+]?[\d.]+[a-z]*)/i.exec(src.val), stop = (dcv && num(dcv[1])) || 5;
    const eng3 = (v) => { const u = [[1, ''], [1e-3, 'm'], [1e-6, 'u'], [1e-9, 'n']].find((x) => v >= x[0] * 0.999) || [1e-12, 'p']; return +(v / u[0]).toPrecision(3) + u[1]; };
    const card = k === 'dc' ? '.dc ' + src.name + ' 0 ' + stop + ' ' + +(stop / 50).toPrecision(2)
      : k === 'ac' ? '.ac dec 20 10 100k'
      : f > 0 ? '.tran ' + eng3(0.01 / f) + ' ' + eng3(5 / f) : '.tran 10u 5m';
    if (A.items.some((a) => a.k === k && norm(a.card) === norm(card))) { toast('Circuit ' + (cur + 1) + ' already uses ' + card, 'info'); return; }
    const fed = new Set(src.nodes), nodes = [...g.nodes].filter((n) => !fed.has(n));
    const vec = (nodes.length ? nodes : [...g.nodes]).slice(0, 2).map((n) => (k === 'ac' ? 'vdb(' : 'v(') + n + ')').join(' ');
    const ls = el.value.replace(/\s+$/, '').split('\n');
    if (k === 'ac' && !sine && !/\sac\s/i.test(src.val)) {
      const i = ls.findIndex((l) => l.trim().split(/\s+/)[0] === src.name); if (i >= 0) ls[i] += ' AC 1';
    }
    const at = (re) => ls.findIndex((l) => re.test(l));
    const spot = at(/^\s*\.control\b/i) >= 0 ? at(/^\s*\.control\b/i) : at(/^\s*\.end\s*$/i) >= 0 ? at(/^\s*\.end\s*$/i) : ls.length;
    /* .dc names its source; .tran / .ac are marked with the circuit they were added for */
    ls.splice(spot, 0, ...(k === 'dc' ? [card] : ['* circuit ' + src.name + ': ' + card, card]));
    if (!ctlLines(ls.join('\n')).some((L) => owns(g, L.rest))) {
      const ci = at(/^\s*\.control\b/i), ei = at(/^\s*\.endc\b/i), line = 'plot ' + vec;
      if (ci >= 0 && ei > ci) ls.splice(ei, 0, line);
      else { const end = at(/^\s*\.end\s*$/i); ls.splice(end >= 0 ? end : ls.length, 0, '.control', 'run', line, '.endc'); }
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

  /* a circuit that is switched OFF cannot be viewed: say why (toast + line under the buttons), keep the current view */
  function offMsg(i) {
    const msg = 'Circuit ' + (i + 1) + ' (' + list[i].srcs[0].name + ') switch is OFF or not connected. Turn the switch ON to view it.';
    let n = bar.querySelector('[data-off]');
    if (!n) {
      n = document.createElement('span'); n.setAttribute('data-off', ''); n.setAttribute('role', 'alert');
      n.style.cssText = 'flex-basis:100%;font-weight:600;color:var(--err,#c62828)';
      bar.appendChild(n);
    }
    n.textContent = msg;
    toast(msg, 'info');
  }

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !RES) return;
    if (b.dataset.c && !list[+b.dataset.c].on) { offMsg(+b.dataset.c); return; }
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
      if (i >= 0 && i !== cur) { if (!list[i].on) { offMsg(i); return; } cur = i; rerun(); }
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

  /* ---------- circuit deleted on the canvas -> delete its analyses from the code ---------- */
  const low = (x) => String(x).trim().toLowerCase();

  /* text without the analyses, plot / print vectors and .ic values of the circuits in "gone" (indexes into "before") */
  function strip(text, before, gone) {
    list = before;                                            /* pick() reads the circuits as they were */
    const A = analyses(text), kept = new Set(), dead = new Set(), alive = new Set(), lost = new Set(), drop = new Set();
    before.forEach((g, i) => {
      const off = gone.includes(i);
      [...g.names, ...g.nodes, ...g.gnd].forEach((x) => (off ? dead : alive).add(x));
      if (off) g.srcs.forEach((e) => lost.add(low(e.name)));
    });
    alive.forEach((x) => dead.delete(x));
    /* a card marked "* circuit X:" for deleted circuits only is theirs; a circuit left with nothing else keeps it */
    const marked = (a) => { const to = [...(A.tags.get(norm(a.card)) || [])]; return to.length > 0 && to.every((x) => dead.has(x)); };
    before.forEach((g, i) => {
      if (gone.includes(i)) return;
      const use = KINDS.map((k) => pick(A, i, k)).filter(Boolean), own = use.filter((a) => a.k !== 'op' && !marked(a));
      use.forEach((a) => { if (!marked(a) || !own.length) kept.add(norm(a.card)); });
    });
    A.items.forEach((a) => {
      const k = norm(a.card);
      const theirs = marked(a) || gone.some((i) => KINDS.some((kind) => { const p = pick(A, i, kind); return p && norm(p.card) === k; }));
      if (a.k === 'dc' ? lost.has(low(a.card.split(/\s+/)[1])) : theirs && !kept.has(k)) drop.add(k);
    });
    const refs = (w) => [...w.matchAll(VEC)].some((m) => m[2].split(',').some((n) => dead.has(low(n))));
    let ctl = 0;
    const out = [];
    String(text).split('\n').forEach((line) => {
      const s = line.trim(), note = /^\*\s*circuit\s+(\S+?)\s*:\s*(\..*)$/i.exec(s);
      if (/^\.control\b/i.test(s)) ctl = 1; else if (/^\.endc\b/i.test(s)) ctl = 0;
      if (note && (dead.has(low(note[1])) || drop.has(norm(note[2])))) return;
      const card = s.replace(/\s*[;$].*$/, '');
      if (ctl) {
        const cmd = /^(op|dc|ac|tran)\b/i.test(card), plot = /^(\s*(?:plot|print)\s+)(.*)$/i.exec(line);
        if (cmd && (drop.has(norm('.' + card)) || (/^dc\b/i.test(card) && lost.has(low(card.split(/\s+/)[1]))))) return;
        if (plot && refs(plot[2])) {
          const body = plot[2].split(CTL_OPT)[0], tail = plot[2].slice(body.length);
          const words = (body.match(/(?:[^\s()]|\((?:[^()]|\([^()]*\))*\))+/g) || []).filter((w) => !refs(w));
          if (words.length) out.push(plot[1] + words.join(' ') + tail);
          return;
        }
      } else if (/^\.(op|dc|ac|tran)\b/i.test(card)) {
        if (drop.has(norm(card))) return;
      } else if (/^\.(ic|nodeset)\b/i.test(card) && refs(card)) {
        const rest = card.split(/\s+(?=v\()/i).filter((w, i) => !i || !refs(w));
        if (rest.length > 1) out.push(rest.join(' '));
        return;
      } else if (/^\.(print|plot|meas\w*|four)\b/i.test(card) && refs(card)) return;
      out.push(line);
    });
    /* a .control block left with nothing but "run" and comments goes too */
    return out.join('\n').replace(/^[ \t]*\.control\b[^\n]*\n(?:[ \t]*(?:run\b[^\n]*|[*;][^\n]*)?\n)*[ \t]*\.endc[^\n]*(?:\n|$)/im, '');
  }

  /* Undo brings the drawing and its dot cards back; the plot / print lines are restored from the saved copy */
  function restorePlots(el, saved) {
    const have = new Set(ctlLines(el.value).map((L) => norm(L.cmd + L.rest)));
    const add = saved.filter((l) => !have.has(norm(l)));
    if (!add.length) return;
    const ls = el.value.replace(/\s+$/, '').split('\n'), at = (re) => ls.findIndex((l) => re.test(l));
    const ci = at(/^\s*\.control\b/i), ei = at(/^\s*\.endc\b/i);
    if (ci >= 0 && ei > ci) ls.splice(ei, 0, ...add);
    else { const end = at(/^\s*\.end\s*$/i); ls.splice(end >= 0 ? end : ls.length, 0, '.control', 'run', ...add, '.endc'); }
    el.value = ls.join('\n');
  }

  /* keep the old plot lines with the Undo step */
  function keepPlots(el) {
    const last = S.hist.length - 1;
    if (last >= 0) S.hist[last] = JSON.stringify(Object.assign(JSON.parse(S.hist[last]), { msPlots: ctlLines(el.value).map((L) => L.ind + L.cmd + L.rest) }));
  }

  /* every canvas edit (Delete, Cut, Undo, Redo ...) passes through afterEdit, which then rewrites the code */
  const edit0 = window.afterEdit;
  window.afterEdit = function () {
    const el = document.getElementById('src');
    if (S.M.msPlots) { restorePlots(el, S.M.msPlots); delete S.M.msPlots; }
    /* the last component was deleted: the code is reset to .title / .op / .end */
    if (!S.M.parts.some((p) => SYMS[p.t].pre) && parse(el.value).els.some((e) => !/^rwire/i.test(e.n))) {
      keepPlots(el);
      S.M.dirs = ['.op']; S.M.notes = [];
      el.value = ''; list = []; cur = 0; bar.style.display = 'none';
      const done = edit0.apply(this, arguments);
      el.value = ['.title ' + (String(S.M.title || '').replace(/\s+/g, ' ').trim() || 'Circuit'), '.op', '.end'].join('\n');
      S_P_refresh(); S.sig = sigOf(S.P);                      /* leftover wires add no RWIRE lines */
      return done;
    }
    const before = findCircuits(el.value), have = new Set(S.M.parts.map((p) => low(p.n)));
    const gone = before.map((g, i) => i).filter((i) => {
      const g = before[i];
      if (g.srcs.some((e) => have.has(low(e.name)))) return false;              /* its supply is still there */
      return before.length > 1 || ![...g.names].some((n) => !/^rwire/.test(n) && have.has(n));
    });
    if (gone.length) {
      const view = list[cur] ? list[cur].srcs.map((e) => e.name) : [];
      const text = strip(el.value, before, gone);
      if (text !== el.value) {
        keepPlots(el);
        const P = parse(text), cards = new Set(P.dirs.map(norm)), keys = new Set(P.dirs.map((d) => 'd:' + nk(d.split('\n')[0])));
        S.M.dirs = S.M.dirs.map((d) => (/^\.(op|dc|ac|tran|ic|nodeset|print|plot|meas\w*|four)\b/i.test(d) && !cards.has(norm(d))
          ? P.dirs.find((x) => /^\.(ic|nodeset)\b/i.test(x) && nk(x.split(/\s+/)[0]) === nk(d.split(/\s+/)[0])) : d)).filter(Boolean);
        S.M.notes = P.notes.filter((n) => !/^d:/.test(n.at) || keys.has(n.at));
        el.value = text;
      }
      list = before.filter((g, i) => !gone.includes(i));
      cur = Math.max(0, list.findIndex((g) => g.srcs.some((e) => view.includes(e.name))));
      bar.style.display = 'none';                             /* the next run draws the buttons again */
    }
    return edit0.apply(this, arguments);
  };

  /* ---------- Run / ON / Calculator with nothing on the canvas and no parts in the code -> danger message ---------- */
  const NO_CIRC = 'No circuit found, please create a circuit first for simulating';
  const noCircuit = () => !S.M.parts.some((p) => SYMS[p.t].pre) &&
    !parse(document.getElementById('src').value).els.some((e) => !/^rwire/i.test(e.n)) &&
    !parse(document.getElementById('src').value).errs.length;
  const NO_CALC = 'No circuit found, please create a circuit first for calculating';
  window.addEventListener('click', (ev) => {
    const calc = ev.target.closest && ev.target.closest('#bCalc, #tabCalc');     /* Circuit to Calculator */
    if (calc && ev.isTrusted && noCircuit()) { ev.stopImmediatePropagation(); ev.preventDefault(); toast(NO_CALC); return; }
    const b = ev.target.closest && ev.target.closest('#bRunSim, #bRunNet, #bRun, #tabs button');
    if (!ev.isTrusted || !b || !noCircuit()) return;          /* automatic re-runs stay silent */
    ev.stopImmediatePropagation(); ev.preventDefault();
    stopAnim(true); SIMLIVE = false; RES = null; animBtns(); showTab();
    document.getElementById('simst').innerHTML = '<span class="er">' + esc(NO_CIRC) + '</span>';
    document.getElementById('out').innerHTML = '<p class="empty" role="alert" style="color:var(--err,#c62828);font-weight:600">' + esc(NO_CIRC) + '</p>';
    toast(NO_CIRC);                                           /* red toast */
  }, true);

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
    const ls = el.value.split('\n'), done = new Set();       /* plot and print each keep one line per circuit */
    ctlLines(el.value).forEach((L) => {
      const body = L.rest.split(CTL_OPT)[0], tail = L.rest.slice(body.length), all = words(body);
      const others = all.filter((w) => !own(w));
      if (others.length === all.length) return;
      const out = [];
      if (others.length) out.push(L.ind + L.cmd + ' ' + others.join(' ') + tail);
      const c = L.cmd.toLowerCase();
      if (!done.has(c)) { out.push(L.ind + L.cmd + ' ' + vec + (others.length ? '' : tail)); done.add(c); }
      ls[L.i] = out.length ? out.join('\n') : null;
    });
    if (!done.size) {
      const at = (re) => ls.findIndex((l) => l !== null && re.test(l));
      const ci = at(/^\s*\.control\b/i), ei = at(/^\s*\.endc\b/i);
      if (ci >= 0 && ei > ci) ls.splice(ei, 0, 'plot ' + vec);
      else { const end = at(/^\s*\.end\s*$/i); ls.splice(end >= 0 ? end : ls.length, 0, '.control', 'run', 'plot ' + vec, '.endc'); }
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
