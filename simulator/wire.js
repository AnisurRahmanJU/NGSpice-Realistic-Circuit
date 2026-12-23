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
  const DEFAULT_AWG = 20;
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
  global.wireResistance = function (wire) {
    /* No AWG selected = ideal wire. A physical resistance is enabled only
       when the user explicitly chooses a gauge in Wire Properties. */
    if (!wire || wire.awg == null) return 0;
    const raw = Number(wire.awg);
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
  /* insulation width from the conductor diameter (square root of the mm² area): AWG 10 = 8, AWG 30 = 4.2.
     Ideal wires (no gauge) are 5.6. */
  const widthFor = (awg) => {
    const a = AREA_MM2[awg];
    if (!a) return 5.6;
    const lo = Math.sqrt(AREA_MM2[30]), hi = Math.sqrt(AREA_MM2[10]);
    return Math.round((4.2 + 3.8 * (Math.sqrt(a) - lo) / (hi - lo)) * 100) / 100;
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
    /* bare copper first, the insulation (round cap at BOTH ends) is drawn over its inner part */
    if (L0 > 0) s += copper(`M${P[0][0]} ${P[0][1]}L${Q[0][0]} ${Q[0][1]}`);
    if (L1 > 0) s += copper(`M${P[n-1][0]} ${P[n-1][1]}L${Q[n-1][0]} ${Q[n-1][1]}`);
    s += `<path d="${d}" class="we" fill="none" stroke="${edge}" stroke-width="${R2(W + 1.4)}" stroke-linecap="round" stroke-linejoin="round"/>` +
         `<path d="${d}" class="wb" fill="none" stroke="${body}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"/>` +
         `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="${R2(W * 0.5)}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${R2(-.4 * k)} ${R2(-.7 * k)})"/>` +
         `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="${R2(1.1 * k)}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${R2(-.5 * k)} ${R2(-k)})"/>`;
    return s + '</g>';
  };
  global.wireSetInsulation = function (wire, key) {
    if (!wire) return;
    if (INS[key]) wire.ins = key; else delete wire.ins;
  };
  global.wirePropertiesHTML = function (wire) {
    const rawSelected = wire && wire.awg != null ? Number(wire.awg) : 0;
    const selected = rawSelected >= 10 && rawSelected <= 30 ? rawSelected : 0;
    const options = ['<option value="0" '+(selected===0?'selected':'')+'>Ideal connection (0 Ω)</option>'];
    Object.keys(AREA_MM2).map(Number).sort((a,b)=>a-b).forEach(awg => {
      const area = AREA_MM2[awg];
      options.push(`<option value="${awg}" ${selected===awg?'selected':''}>AWG ${awg} (${area.toFixed(2)} mm² - ${OHM_PER_M[awg]} Ω/m - ${MAX_A[awg].toFixed(1)} A)</option>`);
    });
    const length = global.wireLengthM(wire), resistance = global.wireResistance(wire);
    const mmNow = global.WIRE_MM_PER_GRID || 10;
    const mmOpts = [10, 25, 50, 100, 250, 500, 1000].map((v) => `<option value="${v}" ${v===mmNow?'selected':''}>${v} mm per grid unit${v===10?' (default)':''}</option>`).join('');
    const insSel = wire && INS[wire.ins] ? wire.ins : 'auto';
    const insOpts = `<option value="auto" ${insSel==='auto'?'selected':''}>${AUTO[0]}</option>` + Object.keys(INS).map((k) => `<option value="${k}" ${insSel===k?'selected':''}>${INS[k][0]}</option>`).join('');
    return `<div class="field">Wire colour (Schematic &amp; Realistic view)<select id="wireIns">${insOpts}</select></div><div class="field">Wire gauge (AWG)<select id="wireAwg">${options.join('')}</select></div>
      <div class="field"><button type="button" id="wireAwgAll">Apply this gauge to ALL wires</button></div>
      <div class="field">Wire length scale (whole circuit)<select id="wireScale">${mmOpts}</select></div>
      <p class="hint">Length: ${length.toFixed(3)} m · Resistance: <b>${resistance < 1 ? (resistance*1000).toFixed(3)+' mΩ' : resistance.toFixed(6)+' Ω'}</b><br>New wires are ideal connections by default. Select AWG 10–30 to enable physical resistance in NGSpice and DMM Ω / continuity measurements. Grid scale: ${mmNow} mm per grid unit. Use <b>Apply to ALL wires</b> so Ammeter, Voltmeter and DMM include the whole circuit's wire resistance; a larger length scale makes the effect easier to see.</p>`;
  };
  document.addEventListener('click', function (event) {
    if (event.target && event.target.id === 'wireAwgAll') {
      const api = global.WIRE_API, sel = document.getElementById('wireAwg');
      if (api && typeof api.setAllAWG === 'function') api.setAllAWG(sel ? sel.value : 0);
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
