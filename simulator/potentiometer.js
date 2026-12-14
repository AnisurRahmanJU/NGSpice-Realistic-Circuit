/* potentiometer.js — Realistic rotary potentiometer (3 terminals: A, W = wiper, B).  Load AFTER ngspice.js / realistic-com.js, BEFORE live-effects.js.

   Nothing is added to ngspice.js: this file registers the part from the outside (SYMS, PAL, CELLS, typeFor, libFor, cellDef, inspect, RC).

   The potentiometer is ONE part with three pins.  In the netlist it is a subcircuit whose NAME carries the setting, so a netlist typed by hand or
   loaded from a file turns back into a potentiometer with the knob in the right place:

        XRV1 n1 n2 n3 POT_10K_500        linear taper ("B"), 10 kohm, knob at 50.0 %
        XRV2 n1 n2 n3 POTA_4P7K_250      audio / log taper ("A"), 4.7 kohm, knob at 25.0 %

        POT[A]_<total R>_<position>     total R : 470 / 4P7K / 10K / 1MEG ...  (P = decimal point, K = kilo, MEG = mega)
                                        position: tenths of a percent, 0 (fully anticlockwise, wiper at A) ... 1000 (fully clockwise, wiper at B)

        .subckt POT_10K_500 A W B
        RLO A W 5000          resistance A - wiper  = Rtotal * f(position)
        RHI W B 5000          resistance wiper - B  = Rtotal * (1 - f(position))
        .ends

        f(x) = x for the linear taper,  f(x) = (16^x - 1) / 15 for the audio taper (20 % of the resistance at the middle of the travel).
        Each half has at least 10 mohm (wiper contact), so a knob at an end never makes a 0 ohm resistor.

   Turn the knob:   mouse WHEEL over the part (wheel up = clockwise, 2 % per notch, hold Shift for 0.2 % fine steps, Ctrl + wheel still zooms the canvas),
                    drag the knob in the Realistic view, or use the slider in the Properties panel.
   Public API:      window.POT = { parse(v), name(state), setPos(part, tenths), step(part, tenthsDelta), draw(part) } */
(function () {
  'use strict';
  if (typeof SYMS === 'undefined' || typeof S === 'undefined' || typeof CELLS === 'undefined') return;   /* ngspice.js not loaded */

  const $id = (i) => document.getElementById(i);
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  /* ---------------------------------------------------------------- the setting <-> the subcircuit name */
  const NAME_RE = /^pot(a?)_(\d+)(?:p(\d+))?(k|meg)?_(\d{1,4})$/i;
  const R_MIN = 1, R_MAX = 100e6, R_CONTACT = 0.01, DEF_R = 1e4, DEF_POS = 500;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function parse(v) {                                            /* 'POT_10K_500' -> { audio, r, pos } or null */
    const t = String(v == null ? '' : v).trim().split(/\s+/)[0], m = NAME_RE.exec(t);
    if (!m) return null;
    const mul = !m[4] ? 1 : m[4].toLowerCase() === 'k' ? 1e3 : 1e6;
    const r = parseFloat(m[2] + '.' + (m[3] || '0')) * mul;
    return { audio: !!m[1], r: clamp(r, R_MIN, R_MAX), pos: clamp(parseInt(m[5], 10), 0, 1000) };
  }
  function rTok(r) {                                             /* 4700 -> '4P7K' */
    r = clamp(+r || DEF_R, R_MIN, R_MAX);
    let n = r, u = '';
    if (r >= 1e6) { n = r / 1e6; u = 'MEG'; } else if (r >= 1e3) { n = r / 1e3; u = 'K'; }
    return String(+n.toPrecision(6)).replace('.', 'P') + u;
  }
  const name = (s) => 'POT' + (s.audio ? 'A' : '') + '_' + rTok(s.r) + '_' + clamp(Math.round(s.pos), 0, 1000);
  const state = (p) => parse(p && p.v) || { audio: false, r: DEF_R, pos: DEF_POS };
  const frac = (s) => { const x = clamp(s.pos / 1000, 0, 1); return s.audio ? (Math.pow(16, x) - 1) / 15 : x; };
  const halves = (s) => { const f = frac(s); return [Math.max(R_CONTACT, s.r * f), Math.max(R_CONTACT, s.r * (1 - f))]; };

  /* the cell (subcircuit) is made the first time its name is met: by the knob, by a loaded netlist, by the exporter */
  function ensureCell(n) {
    const u = String(n || '').trim().toUpperCase(), s = parse(u);
    if (!s || CELLS[u]) return !!s;
    const h = halves(s);
    CELLS[u] = ['A W B', 'RLO A W ' + +h[0].toPrecision(7), 'RHI W B ' + +h[1].toPrecision(7)];
    return true;
  }

  /* ---------------------------------------------------------------- text helpers */
  function eng(v, unit) {
    if (!isFinite(v)) return '';
    const P = ['', 'k', 'M', 'G'];
    let e = v >= 1e9 ? 3 : v >= 1e6 ? 2 : v >= 1e3 ? 1 : 0;
    return +(v / Math.pow(1000, e)).toPrecision(3) + P[e] + (unit || '');
  }
  const SU = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, 'µ': 1e-6, n: 1e-9 };
  function spiceNum(s) {                                          /* '4.7k' -> 4700, '10 kΩ' -> 10000, 'abc' -> NaN */
    const m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(meg|[tgkmunµ])?/i.exec(String(s == null ? '' : s));
    return m ? +m[1] * (m[2] ? SU[m[2].toLowerCase()] : 1) : NaN;
  }
  const pct = (pos) => (+(pos / 10).toFixed(1)).toString();
  const angOf = (pos) => -135 + 270 * clamp(pos / 1000, 0, 1);    /* knob angle: 0 = up, clockwise = positive, 270 degree travel */

  /* ---------------------------------------------------------------- drawing: local coordinates, 1 grid = 10 px, pins at the bottom */
  const PIN_Y = 30, PIN_X = { a: -20, w: 0, b: 20 };
  const BODY = { cx: 0, cy: -8 };                                  /* centre of the round body / shaft */
  const mono = 'font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"';
  const txt = (x, y, s, sz, c, a, b) => `<text x="${x}" y="${y}" text-anchor="${a || 'middle'}" font-size="${sz}" ${b ? 'font-weight="700"' : ''} fill="${c}" stroke="none" ${mono}>${esc(s)}</text>`;

  /* schematic symbol: resistor with the wiper arrow under it; the arrow follows the knob */
  function drawSym(p) {
    const s = state(p), t = clamp(s.pos / 1000, 0, 1), ax = +(-14 + 28 * t).toFixed(2);
    const iec = typeof resIEC !== 'undefined' && resIEC.on;
    let body, ty;
    if (iec) {
      body = '<path d="M-20 0H-14M14 0H20" ' + STY + '/><rect x="-14" y="-7" width="28" height="14" ' + FIL + 'stroke="var(--sym)" stroke-width="2"/>';
      ty = 7;
    } else {
      const P = [[-14, 0], [-10.5, -7], [-3.5, 7], [3.5, -7], [10.5, 7], [14, 0]];   /* the zigzag: the arrow tip lands exactly on it */
      body = '<path d="M-20 0H-14L-10.5-7-3.5 7 3.5-7 10.5 7 14 0H20" ' + STY + '/>';
      ty = 0;
      for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1]; if (ax >= a[0] && ax <= b[0]) { ty = a[1] + (b[1] - a[1]) * (ax - a[0]) / (b[0] - a[0]); break; } }
      ty = +ty.toFixed(2);
    }
    const tip = ty + (ty > 0 ? 0.6 : 0.2);
    return body + `<path d="M-20 30V0M20 30V0M0 30V19H${ax}V${+(tip + 8).toFixed(2)}" ${STY}/>` +
      `<path d="M${ax} ${tip}L${ax - 3.6} ${+(tip + 8.5).toFixed(2)}H${ax + 3.6}Z" fill="var(--sym)"/>` +
      txt(-25, 25, 'A', 8, 'var(--mut)', 'end') + txt(5, 28, 'W', 8, 'var(--mut)', 'start') + txt(25, 25, 'B', 8, 'var(--mut)', 'start');
  }

  /* realistic part, like the photo: metal can, hex nut, knurled split shaft, orange phenolic terminal strip with 3 solder pins */
  function drawReal(p) {
    const s = state(p), ang = angOf(s.pos), cx = BODY.cx, cy = BODY.cy;
    let g = '';
    /* soft shadow */
    g += `<ellipse cx="${cx + 3}" cy="${cy + 6}" rx="31" ry="30" fill="#000" opacity=".16"/>`;
    /* three solder pins (silver) */
    ['a', 'w', 'b'].forEach((k) => {
      const x = PIN_X[k];
      g += `<path d="M${x} 17.5V${PIN_Y}" stroke="#6f7781" stroke-width="3.6" stroke-linecap="round" fill="none"/><path d="M${x} 17.5V${PIN_Y}" stroke="#e7ebf0" stroke-width="1.5" stroke-linecap="round" fill="none"/>`;
    });
    /* metal can: outer rim, face, inner seam */
    g += `<circle cx="${cx}" cy="${cy}" r="30" fill="url(#pot-can)" stroke="#4d545e" stroke-width="1.2"/>`;
    g += `<circle cx="${cx}" cy="${cy}" r="27.2" fill="none" stroke="#fff" stroke-width=".8" opacity=".55"/>`;
    g += `<circle cx="${cx}" cy="${cy}" r="25.3" fill="none" stroke="#5a616b" stroke-width=".7" opacity=".7"/>`;
    /* rivets of the cover */
    [[-17.5, -21.5], [17.5, -21.5]].forEach((q) => { g += `<circle cx="${q[0]}" cy="${q[1]}" r="2.1" fill="#8b929c" stroke="#4d545e" stroke-width=".6"/><circle cx="${q[0] - .5}" cy="${q[1] - .6}" r=".8" fill="#fff" opacity=".7"/>`; });
    /* printed travel scale: 11 ticks over 270 degrees + MIN / MAX */
    for (let i = 0; i <= 10; i++) {
      const a = (-135 + 27 * i) * Math.PI / 180, sn = Math.sin(a), co = -Math.cos(a), big = i % 5 === 0, r1 = big ? 19.5 : 21.2;
      g += `<line x1="${(cx + sn * r1).toFixed(2)}" y1="${(cy + co * r1).toFixed(2)}" x2="${(cx + sn * 24.2).toFixed(2)}" y2="${(cy + co * 24.2).toFixed(2)}" stroke="#2b3036" stroke-width="${big ? 1.1 : .7}" stroke-linecap="round"/>`;
    }
    /* terminal strip (orange phenolic) in front of the lower part of the can, like the photo */
    g += `<rect x="-31" y="5" width="62" height="19" rx="3" fill="url(#pot-tab)" stroke="#6b2f0b" stroke-width="1"/>`;
    g += `<rect x="-29.5" y="6" width="59" height="5" rx="2" fill="#fff" opacity=".18"/>`;
    g += txt(0, 12.6, (s.audio ? 'A' : 'B') + eng(s.r, '').toUpperCase(), 5.6, '#ffe9c2', 'middle', 1);
    ['a', 'w', 'b'].forEach((k) => {
      const x = PIN_X[k];
      g += `<circle cx="${x}" cy="17.5" r="4.1" fill="#3a1a07" stroke="#1d0d03" stroke-width=".5"/><circle cx="${x}" cy="17.5" r="3.1" fill="#b8bec6" stroke="#6f7781" stroke-width=".7"/><circle cx="${x}" cy="17.5" r="1.15" fill="#2b2f35"/><circle cx="${x - .8}" cy="16.7" r=".9" fill="#fff" opacity=".75"/>`;
    });
    /* hex nut on the bushing */
    const hex = []; for (let i = 0; i < 6; i++) { const a = (i * 60 + 30) * Math.PI / 180; hex.push((cx + Math.cos(a) * 16.2).toFixed(2) + ',' + (cy + Math.sin(a) * 16.2).toFixed(2)); }
    g += `<polygon points="${hex.join(' ')}" fill="url(#pot-nut)" stroke="#505760" stroke-width="1" stroke-linejoin="round"/>`;
    g += `<circle cx="${cx}" cy="${cy}" r="12.8" fill="none" stroke="#6b727c" stroke-width=".8"/>`;
    /* the shaft: knurled, with the slot, turns with the knob */
    g += `<circle cx="${cx}" cy="${cy}" r="11" fill="#2c3036" opacity=".35"/>`;
    g += `<g data-role="potknob" transform="rotate(${ang.toFixed(2)} ${cx} ${cy})">`;
    g += `<circle cx="${cx}" cy="${cy}" r="10.4" fill="url(#pot-shaft)" stroke="#4d545e" stroke-width=".9"/>`;
    for (let i = 0; i < 36; i++) { const a = i * 10 * Math.PI / 180; g += `<line x1="${(cx + Math.sin(a) * 8.4).toFixed(2)}" y1="${(cy - Math.cos(a) * 8.4).toFixed(2)}" x2="${(cx + Math.sin(a) * 10.4).toFixed(2)}" y2="${(cy - Math.cos(a) * 10.4).toFixed(2)}" stroke="#3b4148" stroke-width=".55" opacity=".75"/>`; }
    g += `<rect x="${cx - 1.3}" y="${cy - 10.4}" width="2.6" height="20.8" fill="#15181c"/>`;          /* the slit of the split shaft */
    g += `<rect x="${cx - .35}" y="${cy - 10.4}" width=".7" height="20.8" fill="#000"/>`;
    g += `<path d="M${cx - 6.5} ${cy - 3}A7.4 7.4 0 0 1 ${cx - 1.6} ${cy - 8}" stroke="#fff" stroke-width="1.2" stroke-linecap="round" fill="none" opacity=".55"/>`;
    g += `<line x1="${cx + 5}" y1="${cy - 10.4}" x2="${cx + 5}" y2="${cy - 6.6}" stroke="#ff8a1f" stroke-width="1.5" stroke-linecap="round"/>`;   /* pointer mark */
    g += `</g>`;
    g += `<circle cx="${cx}" cy="${cy}" r="1.1" fill="#0d0f12" opacity=".6"/>`;
    return g;
  }

  /* gradients: put into the on-screen defs AND into RC.defs() so the SVG / PNG export has them too */
  const DEFS = '<radialGradient id="pot-can" cx=".35" cy=".28" r=".9"><stop offset="0" stop-color="#f6f8fb"/><stop offset=".45" stop-color="#b9c0c9"/><stop offset="1" stop-color="#7b838e"/></radialGradient>' +
    '<linearGradient id="pot-tab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e08a2c"/><stop offset=".55" stop-color="#c26a1a"/><stop offset="1" stop-color="#9d500f"/></linearGradient>' +
    '<linearGradient id="pot-nut" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9edf2"/><stop offset=".5" stop-color="#a3abb5"/><stop offset="1" stop-color="#6d747e"/></linearGradient>' +
    '<radialGradient id="pot-shaft" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="#f3f5f8"/><stop offset=".6" stop-color="#b4bbc4"/><stop offset="1" stop-color="#868e99"/></radialGradient>';
  (function addDefs() {
    const RC = window.RC; if (!RC || typeof RC.defs !== 'function' || RC.defs.potHooked) return;
    const base = RC.defs;
    RC.defs = function () { return base.apply(this, arguments).replace(/<\/defs>\s*$/, DEFS + '</defs>'); };
    RC.defs.potHooked = true;
    const el = $id('rcDefs'); if (el) el.innerHTML = RC.defs();
  })();

  /* realistic drawing registered through RC: RC.has() / RC.draw() read the DRAW table, so wrap both */
  (function hookRC() {
    const RC = window.RC; if (!RC || RC.potHooked) return;
    const has = RC.has, draw = RC.draw;
    RC.has = function (k) { return k === 'POT' || has.apply(this, arguments); };
    RC.draw = function (p) { return p && p.t === 'POT' ? drawReal(p) : draw.apply(this, arguments); };
    RC.potHooked = true;
  })();

  /* ---------------------------------------------------------------- part registration */
  const realistic = () => !!(window.RC && window.RC.on);
  const SYM = {
    pre: 'XRV', fmt: 'X', order: ['a', 'w', 'b'], sub: 1,
    pins: [['a', -2, 3], ['w', 0, 3], ['b', 2, 3]],
    lw: 48, def: name({ audio: false, r: DEF_R, pos: DEF_POS }), name: 'Potentiometer', cat: 'Passive',
    draw: drawSym,
    lbl: (p) => { const s = state(p); return eng(s.r, 'Ω') + (s.audio ? ' log' : '') + ' · ' + pct(s.pos) + ' %'; }
  };
  /* the hit box / palette icon follow the view: the realistic body is a lot bigger than the schematic symbol */
  Object.defineProperty(SYM, 'bb', { enumerable: true, get() { return realistic() ? [-4, -5, 4, 3] : [-3, -1, 3, 3]; } });
  Object.defineProperty(SYM, 'ib', { enumerable: true, get() { return realistic() ? [-46, -50, 46, 40] : [-34, -12, 34, 36]; } });
  SYMS.POT = SYM;

  /* the netlist text of a potentiometer turns back into a potentiometer */
  if (typeof window.typeFor === 'function' && !window.typeFor.potHooked) {
    const base = window.typeFor;
    const t = function (e, mods) {
      try { if (e && e.k === 'X' && e.pins && e.pins.length === 3 && parse(String(e.tail || '').trim().split(/\s+/)[0])) return 'POT'; } catch (err) { /* fall through */ }
      return base(e, mods);
    };
    t.potHooked = true; window.typeFor = t;
  }
  /* the subcircuit is made when it is first needed: simulation (cellDef) and netlist export (libFor) */
  if (typeof window.cellDef === 'function' && !window.cellDef.potHooked) {
    const base = window.cellDef;
    const f = function (n) { try { ensureCell(n); } catch (e) { /* ignore */ } return base.apply(this, arguments); };
    f.potHooked = true; window.cellDef = f;
  }
  if (typeof window.libFor === 'function' && !window.libFor.potHooked) {
    const base = window.libFor;
    const f = function (names) { try { (names || []).forEach(ensureCell); } catch (e) { /* ignore */ } return base.apply(this, arguments); };
    f.potHooked = true; window.libFor = f;
  }

  /* palette: Passive group, right after the Resistor */
  function addPalette() {
    try {
      if (typeof PAL === 'undefined' || PAL.some((q) => q.k === 'POT')) return;
      const at = PAL.findIndex((q) => q.k === 'R');
      PAL.splice(at < 0 ? PAL.length : at + 1, 0, { k: 'POT', g: 'Passive' });
      const q = $id('psearch'); if (typeof buildPalette === 'function') buildPalette(q ? q.value : '');
    } catch (e) { /* palette is optional */ }
  }
  addPalette();
  window.addEventListener('load', addPalette);

  /* ---------------------------------------------------------------- changing the setting */
  const outputOn = () => (typeof SIMLIVE !== 'undefined' && SIMLIVE) || (typeof ANIM !== 'undefined' && ANIM.on);
  let rerunWanted = false, rerunTimer = 0;
  function scheduleRerun() {                                         /* an output that is ON is refreshed after the knob stops (same as the DMM dial / a switch) */
    if (outputOn()) rerunWanted = true;
    clearTimeout(rerunTimer);
    rerunTimer = setTimeout(() => {
      if (!rerunWanted) return; rerunWanted = false;
      if (window.CIRC) window.CIRC.rerun = true;
      try { const b = $id('bRunSim'); if (b) b.click(); } finally { if (window.CIRC) window.CIRC.rerun = false; }
    }, 70);
  }
  function prune(M) {                                                /* dirs of potentiometer settings that nothing uses any more */
    const used = new Set(M.parts.filter((q) => q.t === 'POT').map((q) => String(q.v).trim().split(/\s+/)[0].toUpperCase()));
    M.dirs = M.dirs.filter((d) => { const m = /^\.subckt\s+(POTA?_\S+)/i.exec(d); return m ? used.has(m[1].toUpperCase()) : true; });
  }
  function apply(p, st, key) {
    const n = name(st);
    if (n === String(p.v).trim()) return false;
    ensureCell(n);
    scheduleRerun();                                                 /* looks at the output state BEFORE the edit stops it */
    mutate(() => { p.v = n; prune(S.M); }, key || ('pot' + p.id), true);
    syncInspector(p);
    return true;
  }
  const setPos = (p, tenths) => { const s = state(p); s.pos = clamp(Math.round(tenths), 0, 1000); return apply(p, s); };
  const step = (p, d) => setPos(p, state(p).pos + d);

  /* ---------------------------------------------------------------- mouse wheel = turn the knob */
  const potAt = (wx, wy) => { const p = partAt(wx, wy); return p && p.t === 'POT' && !p.bn ? p : null; };
  let wheel = null;
  $id('svg').addEventListener('wheel', (e) => {
    try {
      if (e.ctrlKey || e.metaKey || S.tool === 'place' || S.drag || S.pan) return;                /* Ctrl + wheel / pinch still zoom the canvas */
      const [wx, wy] = toWorld(e), p = potAt(wx, wy);
      if (!p) return;
      e.preventDefault(); e.stopImmediatePropagation();                                           /* the canvas must not zoom */
      let dy = e.deltaY || e.deltaX || 0; if (e.deltaMode === 1) dy *= 40; else if (e.deltaMode === 2) dy *= 400;
      const now = Date.now(), cur = state(p).pos;
      if (!wheel || wheel.id !== p.id || now - wheel.t > 600 || Math.round(wheel.pos) !== cur) wheel = { id: p.id, pos: cur, t: now };
      wheel.t = now;
      wheel.pos = clamp(wheel.pos - dy / 100 * (e.shiftKey ? 2 : 20), 0, 1000);                    /* wheel up = clockwise; 20 tenths = 2 % per notch */
      if (!S.sel.has(p.id)) { S.sel = new Set([p.id]); S.selW = null; S.selNet = null; try { draw(); inspect(); } catch (err) { /* ignore */ } }
      setPos(p, wheel.pos);
    } catch (err) { /* never break the canvas */ }
  }, { passive: false, capture: true });

  /* ---------------------------------------------------------------- drag the knob (Realistic view) */
  function toLocal(p, wx, wy) {
    let x = wx - p.x * U, y = wy - p.y * U; const a = -((p.r || 0) * 90 + (p.q ? 45 : 0)) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    let lx = x * c - y * s, ly = x * s + y * c; if (p.m) lx = -lx; return [lx, ly];
  }
  const KNOB_R = 17;
  const kAng = (lx, ly) => Math.atan2(lx - BODY.cx, -(ly - BODY.cy)) * 180 / Math.PI;
  let knob = null;
  $id('svg').addEventListener('pointerdown', (e) => {
    knob = null;
    if (e.button !== 0 || e.shiftKey || e.altKey || S.tool !== 'select' || S.wire || !realistic()) return;
    const [wx, wy] = toWorld(e);
    if (pinAt(wx, wy, 7)) return;
    const p = potAt(wx, wy); if (!p) return;
    const [lx, ly] = toLocal(p, wx, wy);
    if (Math.hypot(lx - BODY.cx, ly - BODY.cy) > KNOB_R) return;                                  /* the knob only; the rest of the body still moves the part */
    knob = { id: p.id, x: e.clientX, y: e.clientY, a: kAng(lx, ly), pos: state(p).pos, moved: false, mir: p.m ? -1 : 1 };
    e.stopPropagation();
    if (!S.sel.has(p.id)) { S.sel = new Set([p.id]); S.selW = null; S.selNet = null; try { draw(); inspect(); } catch (err) { /* ignore */ } }
  }, true);
  addEventListener('pointermove', (e) => {
    const d = knob; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 3) return;
    const p = S.M.parts.find((q) => q.id === d.id); if (!p) { knob = null; return; }
    d.moved = true;
    const [wx, wy] = toWorld(e), [lx, ly] = toLocal(p, wx, wy);
    if (Math.hypot(lx - BODY.cx, ly - BODY.cy) < 3) return;
    const a = kAng(lx, ly); let da = a - d.a; da = ((da + 540) % 360) - 180; d.a = a;                 /* shortest way round: no jump through the gap at the bottom */
    d.pos = clamp(d.pos + da / 270 * 1000, 0, 1000);                                              /* the turn is limited to the real stops */
    setPos(p, d.pos);
  }, true);
  addEventListener('pointerup', () => { knob = null; }, true);
  addEventListener('pointercancel', () => { knob = null; }, true);

  /* hand cursor over the knob (Realistic view) */
  (function () {
    const svg = $id('svg'); if (!svg) return;
    if (!$id('potHandCss')) { const st = document.createElement('style'); st.id = 'potHandCss'; st.textContent = '#svg.pot-hand,#svg.pot-hand *{cursor:grab!important}#svg.pot-hand.pot-turn,#svg.pot-hand.pot-turn *{cursor:grabbing!important}'; document.head.appendChild(st); }
    let on = false;
    const set = (v) => { if (v !== on) { on = v; svg.classList.toggle('pot-hand', v); } svg.classList.toggle('pot-turn', !!knob && v); };
    svg.addEventListener('pointermove', (e) => {
      try {
        if (knob) { set(true); return; }
        if (e.buttons || e.shiftKey || e.altKey || S.tool !== 'select' || S.wire || !realistic()) { set(false); return; }
        const [wx, wy] = toWorld(e); if (pinAt(wx, wy, 7)) { set(false); return; }
        const p = potAt(wx, wy); if (!p) { set(false); return; }
        const l = toLocal(p, wx, wy); set(Math.hypot(l[0] - BODY.cx, l[1] - BODY.cy) <= KNOB_R + 2);
      } catch (err) { set(false); }
    }, true);
    svg.addEventListener('pointerleave', () => set(false));
  })();

  /* ---------------------------------------------------------------- inspector */
  const selPot = () => { const ids = [...S.sel]; if (ids.length !== 1 || S.selW) return null; const p = S.M.parts.find((q) => q.id === ids[0]); return p && p.t === 'POT' ? p : null; };
  function resText(s) { const h = halves(s); return `A – W: <b>${eng(h[0], 'Ω')}</b> &nbsp;·&nbsp; W – B: <b>${eng(h[1], 'Ω')}</b> &nbsp;·&nbsp; A – B: <b>${eng(s.r, 'Ω')}</b>`; }
  function syncInspector(p) {                                        /* keeps the fields in step with wheel / drag without redrawing (and losing focus in) the panel */
    try {
      const s = state(p), sl = $id('potPos'), pv = $id('potPv'), rs = $id('potRs'), fv = $id('fV');
      if (sl && document.activeElement !== sl) sl.value = pct(s.pos); else if (sl && +sl.value !== s.pos / 10) { /* the slider is being dragged: leave it */ }
      if (pv) pv.textContent = pct(s.pos) + ' %';
      if (rs) rs.innerHTML = resText(s);
      if (fv) fv.value = p.v;
    } catch (e) { /* ignore */ }
  }
  const baseInspect = window.inspect;
  window.inspect = function () {
    baseInspect.apply(this, arguments);
    try {
      const p = selPot(); if (!p) return;
      const P = $id('pProp'), head = P.querySelector('.ph'), s = state(p);
      const fv = $id('fV'); if (fv) { fv.readOnly = true; if (fv.parentNode) fv.parentNode.firstChild.textContent = 'Subcircuit (set by the knob)'; }
      const h = `<div class="field">Total resistance A – B<input id="potRt" value="${esc(eng(s.r, ''))}" spellcheck="false" autocomplete="off"></div>
        <div class="field">Taper<select id="potTp"><option value="B" ${s.audio ? '' : 'selected'}>B – linear</option><option value="A" ${s.audio ? 'selected' : ''}>A – audio (logarithmic)</option></select></div>
        <div class="field">Knob position: <b id="potPv">${pct(s.pos)} %</b> <small>(0 % = fully anticlockwise, wiper at A · 100 % = fully clockwise, wiper at B)</small><input id="potPos" type="range" min="0" max="100" step="0.1" value="${pct(s.pos)}" style="width:100%"></div>
        <p class="hint" id="potRs" style="margin-top:0">${resText(s)}</p>
        <p class="hint"><b>Turn the knob with the mouse wheel</b> while the pointer is over the potentiometer (wheel up = clockwise, 2 % per notch; hold <b>Shift</b> for fine 0.2 % steps; hold <b>Ctrl</b> to zoom the canvas instead). In the Realistic view you can also drag the knob round. Wiring: A and B are the two ends of the track, W is the wiper (centre pin). Netlist form: XRV1 a w b ${esc(p.v)}</p>`;
      if (head) head.insertAdjacentHTML('afterend', h);
    } catch (e) { /* inspector extras are optional */ }
  };
  const PP = $id('pProp');
  PP.addEventListener('input', (e) => {
    const p = selPot(); if (!p) return;
    if (e.target.id === 'potPos') { const v = parseFloat(e.target.value); if (isFinite(v)) setPos(p, v * 10); }
    else if (e.target.id === 'potRt') {
      const r = spiceNum(e.target.value); if (!(r >= R_MIN && r <= R_MAX)) return;
      const s = state(p); s.r = r; apply(p, s, 'potr' + p.id);
    }
  });
  PP.addEventListener('change', (e) => {
    const p = selPot(); if (!p) return;
    if (e.target.id === 'potTp') { const s = state(p); s.audio = e.target.value === 'A'; apply(p, s, 'pott' + p.id); }
    else if (e.target.id === 'potRt') { const fld = e.target; const q = state(p); fld.value = eng(q.r, ''); }      /* tidy what was typed (4.7k, 10000 ...) */
  });

  window.POT = { parse, name, state, setPos: (p, t) => setPos(p, t), step: (p, d) => step(p, d), draw: drawReal, symbol: drawSym, ensureCell };
})();
