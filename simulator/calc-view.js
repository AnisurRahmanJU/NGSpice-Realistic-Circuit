/* calc-view.js: calc.html inside the simulator. All calculators of calc-data.js, filled from the circuit. */
(function () {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const PRE = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
  const parseVal = (s) => { const m = /^\s*([-+]?[\d.]+(?:e[-+]?\d+)?)\s*(meg|[pnuµmkKMG])?/i.exec(s); return m ? +m[1] * (m[2] ? (/^meg$/i.test(m[2]) ? 1e6 : PRE[m[2]] || 1) : 1) : NaN; };
  const fmt = (v, u) => {
    if (typeof v !== 'number') return String(v);
    if (!isFinite(v)) return '—';
    const p = u && !/^(%|°|dB)$/.test(u) && [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']].find((q) => Math.abs(v) >= q[0] * 0.999);
    return p ? +(v / p[0]).toPrecision(5) + ' ' + p[1] : String(+v.toPrecision(5));
  };
  const lg = Math.log10, E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2, 10];
  const e12 = (x, down) => { const p = Math.pow(10, Math.floor(lg(x))), m = x / p; return p * (down ? E12.slice().reverse().find((e) => e <= m * 1.001) : E12.find((e) => e >= m * 0.999)); };
  const FN = { sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, log10: lg, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2, abs: Math.abs, min: Math.min, max: Math.max,
    deg: (r) => r * 180 / Math.PI, e12: (x) => e12(x), e12dn: (x) => e12(x, true), PI: Math.PI, eps0: 8.8541878128e-12, mu0: 4e-7 * Math.PI, Vt: 0.02585 };

  function codeOf(e) {
    const n = e.n.toLowerCase(), v = String(e.val || '') + ' ' + String(e.tail || '');
    if (e.k === 'R') return /^rbulb/.test(n) ? 'BULB' : /^(rsw|rpb)/.test(n) ? 'SW' : /^rvm/.test(n) ? 'VM' : /pot/.test(n) ? 'POT' : /^rwire/.test(n) ? '' : 'R';
    if (e.k === 'D') return /led|red|green|blue|yellow|white/i.test(v) ? 'LED' : /^dz|bzx|zener/i.test(n + v) ? 'ZEN' : 'D';
    if (e.k === 'V') return /^(vam|vdmm)/.test(n) ? '' : 'V';
    if (e.k === 'X') return /^xt/.test(n) ? 'XFMR' : /^xk/.test(n) ? 'RLY' : /555/.test(v) ? 'NE555' : /opamp|741|358/i.test(v) ? 'OA' : '';
    if (e.k === 'E') return Math.abs(parseVal(v)) >= 1000 ? 'OA' : '';
    return { C: 'C', L: 'L', I: 'I', Q: 'QN', M: 'MN', S: 'SVC' }[e.k] || '';
  }

  /* values taken from the circuit, handed out to calculator inputs in order */
  function pool(ck) {
    const vs = ck.op.filter((q) => q.d.t === 'V' && !/^(vam|vdmm)/i.test(q.d.nm) && !q.d.nm.includes('.'));
    const hot = vs[0] ? vs[0].d.a : null;
    const R = ck.op.filter((q) => q.d.t === 'R' && !q.d.nm.includes('.') && !/^(rsw|rpb|rwire|rvm)/i.test(q.d.nm))
      .sort((a, b) => (b.d.a === hot || b.d.b === hot) - (a.d.a === hot || a.d.b === hot)).map((q) => 1 / q.d.g);
    const sv = vs.map((q) => { const w = q.d.s.w, sine = w && w.t === 'sin'; return { v: sine ? w.a[1] : q.d.s.dc, f: sine ? w.a[2] : 0, sine: sine }; });
    return { R: R, C: ck.op.filter((q) => q.d.t === 'C').map((q) => q.d.c), L: ck.op.filter((q) => q.d.t === 'L').map((q) => q.d.l), V: sv, D: ck.op.find((q) => q.d.t === 'D') };
  }
  function fill(c, ck) {
    const P = pool(ck); let r = 0, cc = 0, l = 0, s = 0;
    return c.ins.map((i) => {
      let x;
      if (i.u === 'Ω') x = P.R[r++];
      else if (i.u === 'F') x = P.C[cc++];
      else if (i.u === 'H') x = P.L[l++];
      else if (i.u === 'V' && i.k === 'Vf' && P.D) x = P.D.v;
      else if (i.u === 'V' && /^(V|Vs|Vin|Vcc|Vdd|V\d)$/.test(i.k) && P.V[s]) { const q = P.V[s++]; x = q.sine && /rms/i.test(i.l) ? q.v / Math.SQRT2 : q.v; }
      else if (i.u === 'A' && i.k === 'If' && P.D) x = Math.abs(P.D.i);
      else if (i.u === 'Hz' && i.k === 'f' && P.V[0] && P.V[0].f) x = P.V[0].f;
      return x === undefined || !isFinite(x) ? { text: i.d, from: false } : { text: fmt(x, i.u).replace(' ', '').replace('µ', 'u'), from: true };
    });
  }
  function solve(c, texts) {
    const env = {}; c.ins.forEach((i, k) => { env[i.k] = parseVal(texts[k]); });
    return c.outs.map((o) => {
      try {
        const v = Function(...Object.keys(FN), ...Object.keys(env), 'return (' + o.e.replace(/\^/g, '**') + ')')(...Object.values(FN), ...Object.values(env));
        const sub = o.e.replace(/"[^"]*"|\b[A-Za-z_]\w*/g, (k) => k in env ? +(+env[k]).toPrecision(4) : k);
        env[o.k] = v;
        return '<div class="result-item"><div class="result-label">' + esc(o.l) + '</div><div class="result-value">' + esc(fmt(v, o.u)) + '<span class="result-unit">' + esc(o.u === 'text' ? '' : o.u) + '</span></div><div class="result-note"><code>' + esc(o.k + ' = ' + o.e + ' = ' + sub) + '</code>' + (o.n ? '<br>' + esc(o.n) : '') + '</div></div>';
      } catch (e) { return '<div class="result-item"><div class="result-label">' + esc(o.l) + '</div><div class="result-note">cannot be calculated</div></div>'; }
    }).join('');
  }

  /* same markup and stylesheets as calc.html; an iframe keeps those styles away from the simulator */
  let chosen = null;
  window.CALC_VIEW = function (host, ck, html) {
    const old = host.querySelector('iframe');
    if (old) { old.next = [ck, html]; if (old.update) old.update(ck, html); return; }
    const all = window.CALC_DATA || [], cats = window.CALC_CATS || [];
    if (!all.length || !window.CALC_PARTS) { host.insertAdjacentHTML('afterbegin', '<p>calc-data.js / calc-sim.js not loaded.</p>'); return; }
    let match = [];
    const rematch = () => { const have = {}; ck.els.forEach((e) => { const k = codeOf(e); if (k) have[k] = (have[k] || 0) + 1; });
    const total = Object.values(have).reduce((a, b) => a + b, 0);
    match = all.map((c) => ({ c: c, p: window.CALC_PARTS(c.id) || [] })).filter((m) => m.p.length && m.p.every((p) => have[p.t] >= p.n))
      .map((m) => ({ c: m.c, extra: total - m.p.reduce((a, p) => a + p.n, 0) })).sort((a, b) => a.extra - b.extra).map((m) => m.c); };
    rematch();
    const icon = (k) => '<i class="fa-solid ' + esc((cats[k] || {}).i || 'fa-calculator') + '"></i>';
    const card = (c) => '<button type="button" class="calculator-card" data-id="' + c.id + '"><span class="card-top"><span class="card-icon">' + icon(c.cat) + '</span><span class="card-category">' + esc((cats[c.cat] || {}).n || '') + '</span></span><h3>' + esc(c.t) + '</h3><p>' + esc(c.d) + '</p><span class="card-open">Open calculator <i class="fa-solid fa-arrow-right"></i></span></button>';
    const theme = document.documentElement.getAttribute('data-theme');
    const fr = document.createElement('iframe'); fr.title = 'Circuit calculators'; fr.style.cssText = 'width:100%;height:100%;min-height:420px;border:0';
    fr.onload = () => {
      const D = fr.contentDocument, $ = (q) => D.querySelector(q);
      let cat = -3;   /* -3 = live results, -2 = matches the circuit, -1 = all */
      const live = () => {
        $('#live').innerHTML = html.split('<h4>').map((p, k) => k ? '<div class="result-panel"><div class="panel-title">' + p.replace('</h4>', '</div>') + '</div>' : p).join('');
      };
      const list = () => {
        $('#live').hidden = cat !== -3; $('.calculator-grid').hidden = cat === -3;
        const s = $('#q').value.toLowerCase();
        const items = (cat === -2 ? match : all.filter((c) => cat < 0 || c.cat === cat)).filter((c) => (c.t + ' ' + c.d).toLowerCase().includes(s));
        const item = (k, label, ic, num) => '<button type="button" class="category-item' + (cat === k ? ' active' : '') + '" data-cat="' + k + '">' + ic + esc(label) + '<span class="count">' + num + '</span></button>';
        $('#cats').innerHTML = item(-3, 'Live results', '<i class="fa-solid fa-bolt"></i>', '●') + item(-2, 'My circuit', '<i class="fa-solid fa-microchip"></i>', match.length) + item(-1, 'All', '<i class="fa-solid fa-calculator"></i>', all.length) + cats.map((g, k) => item(k, g.n, icon(k), all.filter((c) => c.cat === k).length)).join('');
        $('#title').textContent = cat === -3 ? 'Live results from your circuit' : cat === -2 ? 'Matches your circuit' : cat === -1 ? 'All calculators' : cats[cat].n;
        $('.calculator-grid').innerHTML = items.map(card).join('') || '<p>No calculators found.</p>';
      };
      const view = (open) => { $('.calc-layout').hidden = open; $('#work').hidden = !open; };
      const show = (id) => {
        const c = all.find((q) => q.id === id); if (!c) return;
        chosen = id; view(true);
        const v = fill(c, ck);
        $('#work').innerHTML = '<div class="workspace-head"><div><div class="eyebrow">' + esc((cats[c.cat] || {}).n || '') + '</div><h2>' + esc(c.t) + '</h2><p>' + esc(c.d) + (match.includes(c) ? '' : ' <b>Your circuit does not have all the parts for this one.</b>') + '</p></div><button type="button" class="close-workspace" data-back>← Back</button></div>' +
          '<div class="calc-pane"><div class="input-panel"><div class="panel-title"><i class="fa-solid fa-sliders"></i> Input values</div><form class="input-grid">' +
          c.ins.map((i, k) => '<div class="field"><label>' + esc(i.l) + (v[k].from ? ' (from circuit)' : ' (example)') + '</label><div class="field-control"><input type="text" value="' + esc(v[k].text) + '"><span>' + esc(i.u || '—') + '</span></div></div>').join('') +
          '</form></div><div class="result-panel"><div class="panel-title"><i class="fa-solid fa-square-root-variable"></i> Results &amp; formulas</div><div class="result-list"></div></div></div>';
        const inputs = D.querySelectorAll('#work input'), run = () => { $('.result-list').innerHTML = solve(c, Array.from(inputs, (e) => e.value)); };
        inputs.forEach((e) => { e.oninput = run; }); $('#work form').onsubmit = (e) => e.preventDefault(); run();
      };
      D.body.onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.cat) { cat = +b.dataset.cat; list(); } else if (b.dataset.id) show(b.dataset.id); else if (b.hasAttribute('data-back')) { chosen = null; view(false); }
      };
      $('#q').oninput = list;
      fr.update = (a, b) => { ck = a; html = b; rematch(); live(); list(); if (chosen) show(chosen); };
      fr.update(...(fr.next || [ck, html]));
    };
    fr.srcdoc = '<!doctype html><html' + (theme ? ' data-theme="' + esc(theme) + '"' : '') + '><head><meta charset="utf-8"><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"><link rel="stylesheet" href="../site.css"><link rel="stylesheet" href="../calc.css"><style>[hidden]{display:none!important}#work{padding:12px}#live .result-panel{margin-bottom:12px;overflow-x:auto}#live table{border-collapse:collapse;width:100%}#live td,#live th{border:1px solid var(--line);padding:4px 8px;text-align:left}.calc-content{min-width:0}.calc-layout{padding-top:12px}</style></head><body data-page="calc"><main class="calc-page"><div class="calc-shell calc-layout"><aside class="calc-sidebar"><div class="search-wrap"><i class="fa-solid fa-magnifying-glass"></i><input id="q" type="search" placeholder="Search calculators…"></div><div class="side-heading">Categories</div><nav id="cats" class="category-list"></nav></aside><section class="calc-content"><div class="calc-toolbar"><div><div class="eyebrow">Calculator library</div><h2 id="title"></h2></div></div><div id="live"></div><div class="calculator-grid"></div></section></div><section id="work" hidden></section></main></body></html>';
    host.prepend(fr);
  };
  const st = document.createElement('style');
  st.textContent = '#calcWin{width:min(1100px,96vw)!important;height:84vh!important}';
  document.head.appendChild(st);
})();
