/* wire.js — AWG wire properties and resistance helpers.
   The schematic grid is treated as 10 mm per grid unit by default.
   Change WIRE_MM_PER_GRID if your drawing scale uses another physical length. */
(function (global) {
  'use strict';
  const AREA_MM2 = {
    10:5.26,11:4.17,12:3.31,13:2.62,14:2.08,15:1.65,16:1.31,
    17:1.04,18:0.82,19:0.65,20:0.52,21:0.41,22:0.33,23:0.26,
    24:0.21,25:0.16,26:0.13,27:0.10,28:0.08,29:0.06,30:0.05
  };
  /* Reference Ω/m values supplied for the simulator. Keep this table shared by
     the properties panel and NGSpice netlist so the DMM measures the same R. */
  const OHM_PER_M = {
    10:0.00328,11:0.00413,12:0.00521,13:0.00657,14:0.00829,15:0.01045,
    16:0.01317,17:0.01661,18:0.02095,19:0.02642,20:0.03331,21:0.04200,
    22:0.05296,23:0.06679,24:0.08422,25:0.10620,26:0.13390,27:0.16890,
    28:0.21290,29:0.26850,30:0.33860
  };
  const DEFAULT_AWG = 22;
  /* current (A) above which a wire of this gauge overheats; at 2x this current it catches fire (live-effects.js) */
  const MAX_A = {
    10:22.6,11:20.2,12:18.0,13:16.0,14:14.2,15:12.7,16:11.4,
    17:10.1,18:8.9,19:8.0,20:7.1,21:6.3,22:5.6,23:5.0,
    24:4.5,25:4.0,26:3.6,27:3.2,28:2.8,29:2.5,30:2.2
  };
  global.WIRE_MAX_A = MAX_A;
  global.WIRE_AWG = AREA_MM2;
  global.WIRE_OHM_PER_M = OHM_PER_M;
  global.WIRE_DEFAULT_AWG = DEFAULT_AWG;
  global.WIRE_MM_PER_GRID = 10;
  global.wireLengthM = function (wire) {
    if (!wire || !Array.isArray(wire.pts) || wire.pts.length < 2) return 0;
    let mm = 0;
    for (let i=0;i+1<wire.pts.length;i++) mm += Math.hypot(wire.pts[i+1][0]-wire.pts[i][0], wire.pts[i+1][1]-wire.pts[i][1]) * global.WIRE_MM_PER_GRID;
    return mm / 1000;
  };
  /* Gauge a wire really has: none chosen (awg undefined) = AWG 22, awg 0 = ideal. The netlist, the
     on-wire readings, the overload limits and the electron flow all use this one rule. */
  global.wireAwg = function (wire, model) {
    return !wire || wire.awg == null ? global.circuitAwg(model) : Number(wire.awg);
  };
  /* A netlist comment "* Wire gauge: AWG 14" sets the default gauge of that whole circuit (high-current circuits). */
  global.circuitAwg = function (model) {
    const M = model || (typeof S !== 'undefined' && S.M);
    for (const note of (M && M.notes) || []) {
      const m = /^\*\s*wire gauge\s*:\s*AWG\s*(\d+)/i.exec(note.t || '');
      if (m && OHM_PER_M[m[1]]) return Number(m[1]);
    }
    return DEFAULT_AWG;
  };
  global.wireReadResistance = function (wire) { return global.wireResistance(wire); };
  global.wireResistance = function (wire) {
    if (!wire) return 0;
    const raw = global.wireAwg(wire);
    const awg = raw >= 10 && raw <= 30 ? raw : null;
    const perM = awg == null ? 0 : OHM_PER_M[awg];
    return perM ? perM * global.wireLengthM(wire) : 0;
  };

  /* ---------- Realistic jumper wire (Realistic view) ----------
     Blue insulated jumper with bare silver ends, the same wire the DMM wire-test picture shows.
     Colour is a per-wire property (wire.ins). Geometry follows wire.pts exactly, so pins, nets,
     the netlist, the DMM continuity test and the electron flow are NOT affected by the view. */
  const INS = {
    blue:   ['Blue',   '#2f6fdf', '#173a7a'],
    red:    ['Red',    '#e23b3b', '#7a1717'],
    black:  ['Black',  '#2b2f36', '#0a0b0d'],
    green:  ['Green',  '#2fae5f', '#14582e'],
    yellow: ['Yellow', '#f2c230', '#8a6a06'],
    orange: ['Orange', '#f08a24', '#8a4608'],
    white:  ['White',  '#eceff3', '#8b939d']
  };
  global.WIRE_INSULATION = INS;
  global.WIRE_DEFAULT_INS = 'auto';   /* auto = + wire red, - wire green (live-effects.js paints it) */
  const AUTO = ['Auto', '#2e9e46', '#14582e'];
  global.wireShade = function (hex, f) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#14582e';
    const n = parseInt(m[1], 16), k = f == null ? 0.5 : f;
    const h = (v) => ('0' + Math.round(v * k).toString(16)).slice(-2);
    return '#' + h(n >> 16 & 255) + h(n >> 8 & 255) + h(n & 255);
  };
  const R2 = (n) => Math.round(n * 100) / 100;
  /* insulation width from the conductor diameter (square root of the mm² area): AWG 10 = 10, AWG 30 = 2.
     Ideal wires (no gauge) keep the standard 4.6. */
  const widthFor = (awg) => {
    const a = AREA_MM2[awg];
    if (!a) return 4.6;
    const lo = Math.sqrt(AREA_MM2[30]), hi = Math.sqrt(AREA_MM2[10]);
    return Math.round((2 + 8 * (Math.sqrt(a) - lo) / (hi - lo)) * 100) / 100;
  };
  global.wireWidth = widthFor;   /* used by the overheat glow (live-effects.js) */
  /* Where a burned-out wire breaks: the middle of its longest segment (pixel units). */
  const breakAt = (P) => {
    let best = 0, len = 0;
    for (let i = 0; i + 1 < P.length; i++) {
      const L = Math.hypot(P[i+1][0] - P[i][0], P[i+1][1] - P[i][1]);
      if (L > len) { len = L; best = i; }
    }
    const a = P[best], b = P[best+1];
    return { i: best, len, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, deg: Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI };
  };
  const drawnBreak = new WeakMap();   /* where the copper of each burned wire was actually drawn */
  global.wireBreakPoint = (wire) => drawnBreak.get(wire);
  /* burned-out wire: two melted insulation ends with glowing copper strands between them */
  const burnedSVG = (Q, W, body) => {
    const m = breakAt(Q), B = Math.max(W, 6), h = Math.min(B * 2.2, m.len * 0.3), a = Q[m.i], b = Q[m.i+1];
    const ux = (b[0] - a[0]) / m.len, uy = (b[1] - a[1]) / m.len;
    const c0 = [R2(m.x - ux * h), R2(m.y - uy * h)], c1 = [R2(m.x + ux * h), R2(m.y + uy * h)];
    const d = (A) => 'M' + A.map((q) => q[0] + ' ' + q[1]).join('L');
    const path = (p, c, w, extra) => `<path d="${p}" fill="none" stroke="${c}" stroke-width="${R2(w)}" stroke-linecap="round" stroke-linejoin="round"${extra || ''}/>`;
    let s = '';
    [d(Q.slice(0, m.i + 1).concat([c0])), d([c1].concat(Q.slice(m.i + 1)))].forEach((p) => {
      s += path(p, '#0b0c0e', W + 1.4) + path(p, body, W, ' class="wb"') + path(p, '#fff', W * 0.22, ' stroke-opacity=".3"');
    });
    /* everything below is drawn along the x axis, then turned onto the segment */
    let g = `<ellipse rx="${R2(h * 1.15)}" ry="${R2(B * 0.95)}" fill="#ff5a00" opacity=".35"><animate attributeName="opacity" values=".2;.5;.28;.45;.2" dur="1.3s" repeatCount="indefinite"/></ellipse>`;
    const strand = (off, c, w) => path(`M${R2(-h)} ${R2(off * 0.25)}C${R2(-h * 0.45)} ${R2(off * 1.5)} ${R2(h * 0.35)} ${R2(off * 0.6)} ${R2(h)} ${R2(off * 0.3)}`, c, w);
    [-0.5, -0.3, -0.1, 0.12, 0.32, 0.5].forEach((f, i) => {
      g += strand(f * B, '#7a2606', B * 0.24) + strand(f * B, ['#c2521a', '#ff7a12', '#ffb52e'][i % 3], B * 0.15);
    });
    g += path(`M${R2(-h * 0.5)} 0Q0 ${R2(B * 0.18)} ${R2(h * 0.45)} ${R2(-B * 0.05)}`, '#fff0a8', B * 0.14);
    /* melted, dripping insulation lips */
    [-1, 1].forEach((e) => {
      [[0, -0.42, 0.24], [0.14, -0.12, 0.2], [-0.04, 0.16, 0.25], [0.1, 0.44, 0.21], [-0.05, 0.62, 0.12]].forEach((q) => {
        g += `<circle cx="${R2(e * (h - q[0] * B))}" cy="${R2(q[1] * W)}" r="${R2(Math.max(q[2] * W, 0.8))}" fill="#141112"/>`;
      });
    });
    return s + `<g transform="translate(${R2(m.x)} ${R2(m.y)}) rotate(${R2(m.deg)})">${g}</g>`;
  };
  /* o = { U, halo: css colour of a selection / net / short-circuit halo or '' } */
  global.wireRealisticSVG = function (wire, o) {
    if (!wire || !Array.isArray(wire.pts) || wire.pts.length < 2) return '';
    o = o || {};
    const U = o.U || 10;
    const P = wire.pts.map((q) => [q[0] * U, q[1] * U]);
    const auto = !INS[wire.ins], c = INS[wire.ins] || AUTO;
    const burnt = !!wire.ch;
    const W = widthFor(wire.awg), k = W / 4.6;
    const body = burnt ? '#3a2d25' : c[1], edge = burnt ? '#120d0a' : c[2];
    /* bare copper only where the wire meets a component pin or has a free end; where two wires meet (junction)
       the insulation simply continues with a round cap, so joints look continuous */
    const bare = typeof o.bare === 'function' ? o.bare : () => true;
    const n = P.length;
    const bare0 = !!bare(wire.pts[0][0], wire.pts[0][1]), bare1 = !!bare(wire.pts[n-1][0], wire.pts[n-1][1]);
    const toward = (a, b, L) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return len ? [R2(a[0] + (b[0] - a[0]) / len * L), R2(a[1] + (b[1] - a[1]) / len * L)] : a;
    };
    const dPts = (A) => 'M' + A.map((q) => q[0] + ' ' + q[1]).join('L');
    const copper = (d) => `<path d="${d}" fill="none" stroke="#8f4f1d" stroke-width="${R2(3.4 * k)}" stroke-linecap="butt" stroke-linejoin="round"/>` +
                          `<path d="${d}" fill="none" stroke="#f2b56b" stroke-width="${R2(1.4 * k)}" stroke-linecap="butt" stroke-linejoin="round"/>`;
    let total = 0;
    for (let i = 0; i + 1 < n; i++) total += Math.hypot(P[i+1][0] - P[i][0], P[i+1][1] - P[i][1]);
    let s = '<g class="rwire" pointer-events="none"' + (auto ? ' data-auto="1"' : '') + (burnt ? ' data-burnt="1"' : '') + '>';
    if (o.halo) s += `<path d="${dPts(P)}" fill="none" stroke="${o.halo}" stroke-opacity=".45" stroke-width="${R2(W + 5.4)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    /* very short wire (auto-routed stub, under 2.5 grid units): plain bare copper between pin and junction */
    if (total < 25 && (bare0 || bare1)) return s + copper(dPts(P)) + '</g>';
    const first = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]);
    const last = Math.hypot(P[n-1][0] - P[n-2][0], P[n-1][1] - P[n-2][1]);
    const L0 = bare0 ? Math.min(9, first * 0.45) : 0, L1 = bare1 ? Math.min(9, last * 0.45) : 0;
    const Q = P.slice();
    Q[0] = toward(P[0], P[1], L0);
    Q[n-1] = toward(P[n-1], P[n-2], L1);
    const d = dPts(Q);
    if (wire.fb && breakAt(Q).len >= 24) {
      if (L0 > 0) s += copper(`M${P[0][0]} ${P[0][1]}L${Q[0][0]} ${Q[0][1]}`);
      if (L1 > 0) s += copper(`M${P[n-1][0]} ${P[n-1][1]}L${Q[n-1][0]} ${Q[n-1][1]}`);
      drawnBreak.set(wire, breakAt(Q));
      return s + burnedSVG(Q, W, auto ? '#2b2f36' : c[1]) + '</g>';
    }
    /* bare copper first, the insulation (round cap at BOTH ends) is drawn over its inner part */
    if (L0 > 0) s += copper(`M${P[0][0]} ${P[0][1]}L${Q[0][0]} ${Q[0][1]}`);
    if (L1 > 0) s += copper(`M${P[n-1][0]} ${P[n-1][1]}L${Q[n-1][0]} ${Q[n-1][1]}`);
    s += `<path d="${d}" class="we" fill="none" stroke="${edge}" stroke-width="${R2(W + 1.4)}" stroke-linecap="round" stroke-linejoin="round"/>` +
         `<path d="${d}" class="wb" fill="none" stroke="${body}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"/>` +
         `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="${R2(1.1 * k)}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${R2(-.5 * k)} ${R2(-k)})"/>`;
    return s + '</g>';
  };
  global.wireSetInsulation = function (wire, key) {
    if (!wire) return;
    if (INS[key]) wire.ins = key; else delete wire.ins;
  };
  global.wirePropertiesHTML = function (wire) {
    const rawSelected = wire && wire.awg != null ? Number(wire.awg) : 0;
    const selected = rawSelected >= 10 && rawSelected <= 30 ? rawSelected : 0;
    const isDefault = !wire || wire.awg == null;
    const options = [`<option value="" ${isDefault?'selected':''}>Default: AWG ${global.circuitAwg()} (${OHM_PER_M[global.circuitAwg()]} Ω/m)</option>`, `<option value="0" ${!isDefault&&selected===0?'selected':''}>Ideal connection (0 Ω)</option>`];
    Object.keys(AREA_MM2).map(Number).sort((a,b)=>a-b).forEach(awg => {
      const area = AREA_MM2[awg];
      options.push(`<option value="${awg}" ${selected===awg?'selected':''}>AWG ${awg} (${area.toFixed(2)} mm² - ${OHM_PER_M[awg]} Ω/m - ${MAX_A[awg].toFixed(1)} A)</option>`);
    });
    const length = global.wireLengthM(wire), resistance = global.wireReadResistance(wire);
    const mmNow = global.WIRE_MM_PER_GRID || 10;
    const mmOpts = [10, 25, 50, 100, 250, 500, 1000].map((v) => `<option value="${v}" ${v===mmNow?'selected':''}>${v} mm per grid unit${v===10?' (default)':''}</option>`).join('');
    const insSel = wire && INS[wire.ins] ? wire.ins : 'auto';
    const insOpts = `<option value="auto" ${insSel==='auto'?'selected':''}>${AUTO[0]}</option>` + Object.keys(INS).map((k) => `<option value="${k}" ${insSel===k?'selected':''}>${INS[k][0]}</option>`).join('');
    return `<div class="field">Wire colour (Schematic &amp; Realistic view)<select id="wireIns">${insOpts}</select></div><div class="field">Wire gauge (AWG)<select id="wireAwg">${options.join('')}</select></div>
      <div class="field"><button type="button" id="wireAwgAll">Apply this gauge to ALL wires</button></div>
      <div class="field">Wire length scale (whole circuit)<select id="wireScale">${mmOpts}</select></div>
      <p class="hint">Length: ${length.toFixed(3)} m · Resistance: <b>${resistance < 1 ? (resistance*1000).toFixed(3)+' mΩ' : resistance.toFixed(6)+' Ω'}</b><br>Wires are AWG ${global.circuitAwg()} copper by default, and that resistance is used in the netlist, the meters and the DMM. Choose another gauge (AWG 10–30) or Ideal here. Grid scale: ${mmNow} mm per grid unit. Use <b>Apply to ALL wires</b> so Ammeter, Voltmeter and DMM include the whole circuit's wire resistance; a larger length scale makes the effect easier to see.</p>`;
  };
  document.addEventListener('click', function (event) {
    if (event.target && event.target.id === 'wireAwgAll') {
      const api = global.WIRE_API, sel = document.getElementById('wireAwg');
      if (api && typeof api.setAllAWG === 'function') api.setAllAWG(sel ? sel.value : '');
    }
  });
  document.addEventListener('change', function (event) {
    if (event.target && event.target.id === 'wireIns') {
      const api = global.WIRE_API;
      if (api && typeof api.setInsulation === 'function') api.setInsulation(event.target.value);
      return;
    }
    if (event.target && event.target.id === 'wireScale') {
      const api = global.WIRE_API;
      if (api && typeof api.setScale === 'function') api.setScale(event.target.value);
      return;
    }
    if (event.target && event.target.id === 'wireAwg') {
      const api = global.WIRE_API;
      if (api && typeof api.setAWG === 'function') api.setAWG(event.target.value);
    }
  });
})(window);
