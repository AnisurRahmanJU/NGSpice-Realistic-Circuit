/* dmm.js — Realistic handheld Digital Multimeter (DMM).  Load AFTER ngspice.js, BEFORE live-effects.js.

   Nothing is added to ngspice.js: this file registers the part from the outside (SYMS, PAL, typeFor, inspect, dupSel).

   The DMM is ONE part with two probes (red = pin 1 = +, black = pin 2 = COM).  The rotary dial chooses what it measures:

        dial position      netlist element it becomes                 what it does
        ---------------    ----------------------------------------   ------------------------------------------
        OFF                RDMMOFF1 a b 1G                            open circuit, display blank
        V=  (DC volts)     RDMMDV1  a b 10meg                         10 Mohm across the probes, reads V(red) - V(black)
        V~  (AC volts)     RDMMAV1  a b 10meg                         same, true-RMS of the AC part
        Ω   (resistance)   VDMMOH1  a b DC 0.4                        0.4 V test source, R = 0.4 V / test current (circuit must be unpowered)
        •))) (wire test)   VDMMCO1  a b DC 0.4                        continuity: 0.4 V test source, shows R in ohm, BEEPS (sound + beep symbol on the LCD) at or below 30 ohm
        ▷|  (diode test)   IDMMDI1  a b DC -1m                        1 mA test current source pushed out of the RED probe: shows the forward voltage (0.600 V ...), OL = open / reverse
        A=  (DC amps)      VDMMDA1  a b DC 0                          0 V series source, reads the current red -> black
        A~  (AC amps)      VDMMAA1  a b DC 0                          same, true-RMS of the AC part

   The mode is stored in the element NAME (RDMMDV1 / RDMMAV1 / VDMMDA1 / VDMMAA1 / RDMMOFF1), so a netlist typed by hand
   or loaded from a file turns back into a DMM with the dial in the right position.

   DIODE TEST: red probe on the ANODE, black (COM) on the CATHODE.  Forward biased: the LCD shows the forward voltage (silicon diode about 0.5 - 0.7 V, LED about 1.6 - 3 V).
   Reversed, open or above 3 V: OL.  The diode symbol (triangle + bar) is printed on the dial and shown on the LCD.
   WIRE TEST (continuity): the beep symbol is printed on the dial and shown on the LCD; at or below DMM.beepOhm() (30 ohm) the meter BEEPS and the sound waves of the symbol light up.
   Sound: DMM.setBeep(false) mutes it.   AC SPEED: the AC digits are refreshed slowly (DMM.acMs(), default 400 ms); DMM.setAcSpeed('slow' | 'medium' | 'fast') or the Inspector drop-down changes it.

   AC POSITIONS (V~ / A~) - CONTINUOUS VALUE CHANGE: while a transient runs, the LCD follows the source wave sample by sample, so the digits swing
   through POSITIVE, zero and NEGATIVE values (sine, square = pulse, triangle, sawtooth, noise, pwl ...).  The value shown is the AC-coupled
   instantaneous value (the DC part is removed, like the AC range of a real meter).  The RMS tag is printed in the TOP row of the LCD together with the true-RMS
   number of the whole wave (e.g. "RMS 3.536V").  DMM.setAcView('rms') returns to the old behaviour (steady true-RMS reading only), 'live' is the default.
   live-effects.js calls DMM.acLive() once per frame for the AC dial positions.

   Click the dial on the canvas: a click on a dial label jumps to it, a click on the left / right half of the knob turns it
   one step anticlockwise / clockwise.  The Inspector has the same choice as a drop-down.

   Body layout = UNI-T UT33C+ (red holster, black face, LCD on top, orange HOLD + blue LIGHT buttons, round dial, 3 jacks 10A / COM / VΩ mA). Click the blue light button: the LCD lights up (click again: off). The reading (live-effects.js) is shown on the LCD with 7-segment digits (seg7.js) in 3 3/4 digits (3999 counts), digit style copied from the UT33C+ photo (seg7.js) with auto-range, REAL-LIFE limits: V= OL above 1000 V, V~ OL above 1000 V, ohm OL above 40 Mohm, A OL above 10 A and SHORT at 100 A
   (the meter burns at 100 A).  GHOST DIGITS: like the Ammeter / Voltmeter, every digit cell shows a faint "8." behind the lit segments (the unlit LCD segments), the
   first cell only the minus bar; OL and SHORT are lit on top of the ghosts.  The LCD is blank (no ghosts) only when the dial is OFF.  DMM.setRange('ext') switches to the extended simulator ranges (nA..kA, uV..MV, mohm..Mohm).  The part burns / short-circuits at 100 A (DMM.maxA()) (live-effects.js). */
(function () {
  'use strict';
  if (typeof SYMS === 'undefined' || typeof S === 'undefined') return;     /* ngspice.js not loaded */

  const $id = (i) => document.getElementById(i);
  const MODES = ['off', 'dv', 'av', 'oh', 'co', 'di', 'da', 'aa'];                           /* dial order, anticlockwise -> clockwise */
  const INFO = {
    off: { pre: 'RDMMOFF', v: '1G',     name: 'OFF',                   lab: 'OFF',  ang: -125,   kind: '',  ac: false },
    dv:  { pre: 'RDMMDV',  v: '10meg',  name: 'DC volts',              lab: 'V=',   ang: -89.3,  kind: 'V', ac: false },
    av:  { pre: 'RDMMAV',  v: '10meg',  name: 'AC volts',              lab: 'V~',   ang: -53.6,  kind: 'V', ac: true  },
    oh:  { pre: 'VDMMOH',  v: 'DC 0.4', name: 'Resistance',            lab: 'Ω',    ang: -17.9,  kind: 'R', ac: false },
    co:  { pre: 'VDMMCO',  v: 'DC 0.4', name: 'Wire test (continuity)', lab: '•)))', ang: 17.9,  kind: 'R', ac: false },
    di:  { pre: 'IDMMDI',  v: 'DC -1m', name: 'Diode test',            lab: '▷|',   ang: 53.6,   kind: 'D', ac: false },
    da:  { pre: 'VDMMDA',  v: 'DC 0',   name: 'DC amps',               lab: 'A=',   ang: 89.3,   kind: 'A', ac: false },
    aa:  { pre: 'VDMMAA',  v: 'DC 0',   name: 'AC amps',               lab: 'A~',   ang: 125,    kind: 'A', ac: true  }
  };
  const NAME_RE = /^([rvi])dmm(off|dv|av|oh|co|di|da|aa)(\d|_|$)/i;
  const modeOfName = (n) => { const m = NAME_RE.exec(String(n || '')); return m ? m[2].toLowerCase() : null; };
  /* mode of a part: the model field (kept by Duplicate / Undo) first, then the element name (netlist typed by hand) */
  const modeOf = (p) => (p && INFO[p.dm] ? p.dm : modeOfName(p && p.n)) || 'dv';

  /* ---------- LCD text: 4 digits (max 9999), auto-range.  v = measured value (V, A or ohm).  Returns { t: digits, u: unit } ----------
     Every kind has a ladder of units [scale in base units, label].  The unit is the biggest one the value reaches (so the display never
     shows 1000 of a unit: it moves up to 1.000 of the next one); the decimals keep 4 significant digits (9.999 / 99.99 / 999.9 / 9999).
       Current     nA -> uA -> mA -> A -> kA     up to 9999 kA, from 10000 kA the display shows SHORT
       Resistance  mOhm -> Ohm -> kOhm -> MOhm   up to 100.0 MOhm, above that OL
       Voltage     uV -> mV -> V -> kV -> MV     up to 100.0 MV,   above that OL */
  const LADDER = {
    A: { u: [[1e-9, 'nA'], [1e-6, 'µA'], [1e-3, 'mA'], [1, 'A'], [1e3, 'kA']], base: 3, max: 9.999e6, over: 'SHORT', floor: 1e-12 },
    R: { u: [[1e-3, 'mΩ'], [1, 'Ω'], [1e3, 'kΩ'], [1e6, 'MΩ']], base: 1, max: 100e6, over: 'OL', floor: 1e-6 },
    V: { u: [[1e-6, 'µV'], [1e-3, 'mV'], [1, 'V'], [1e3, 'kV'], [1e6, 'MV']], base: 2, max: 100e6, over: 'OL', floor: 5e-10 }
  };
  const dec = (x) => (x < 10 ? 3 : x < 100 ? 2 : x < 1000 ? 1 : 0);          /* 4 significant digits */
  function formatExt(mode, v) {
    const I = INFO[mode]; if (!I || !I.kind) return { t: '', u: '' };
    const L = LADDER[I.kind], top = L.u[L.u.length - 1][1], base = L.u[L.base][1];
    if (isNaN(v)) return { t: L.over, u: I.kind === 'A' ? top : base };       /* no value */
    let a = Math.abs(v); if (a < L.floor) a = 0;
    if (!isFinite(a) || a > L.max * (I.kind === 'A' ? 1.00005 : 1.0005) || Number(a.toPrecision(4)) >= (I.kind === 'A' ? 1e7 : Infinity))
      return { t: L.over, u: I.kind === 'A' ? top : base };                   /* SHORT (>= 10000 kA) / OL */
    if (a === 0) return { t: (0).toFixed(3), u: base };                       /* zero: shown in the base unit */
    const r4 = Number(a.toPrecision(4));                                      /* the value as it will be shown (rounding can reach the next unit) */
    let k = 0; for (let i = 0; i < L.u.length; i++) if (r4 >= L.u[i][0] * (1 - 1e-9)) k = i;
    const x = a / L.u[k][0], s = x.toFixed(dec(x));
    return { t: (v < 0 ? '-' : '') + s, u: L.u[k][1] };
  }

  /* ---------- REAL-LIFE ranges (default): a handheld with the dial of the photo (200 / 2k / 20k ... positions) but in the 4-type ranges
     (400 / 4 / 40 / 400, 3999 counts) instead of the 2-type ones (200 / 2 / 20 / 200, 1999 counts).
     [full scale, divisor, decimals, unit]: the first range whose full scale holds the value is used.
       DC volts   400.0 mV / 4.000 V / 40.00 V / 400.0 V / 1000 V        above 1000 V -> OL (1001 V shows OL)
       AC volts   400.0 V / 1000 V (true RMS)                            above 1000 V -> OL
       Current    400.0 uA / 4.000 mA / 40.00 mA / 400.0 mA / 10.00 A    above 10 A   -> OL,  100 A or more -> SHORT (the meter is shorted / fuse blows)
       Resistance 400.0 mΩ / 4.000 Ω / 40.00 Ω / 400.0 Ω / 4.000 k / 40.00 k / 400.0 k / 4.000 M / 40.00 M   above 40 Mohm or open -> OL */
  const REAL = {
    V:  [[0.4, 1e-3, 1, 'mV'], [4, 1, 3, 'V'], [40, 1, 2, 'V'], [400, 1, 1, 'V'], [1000, 1, 0, 'V']],
    VA: [[400, 1, 1, 'V'], [1000, 1, 0, 'V']],
    R:  [[0.4, 1e-3, 1, 'mΩ'], [4, 1, 3, 'Ω'], [40, 1, 2, 'Ω'], [400, 1, 1, 'Ω'], [4e3, 1e3, 3, 'kΩ'], [40e3, 1e3, 2, 'kΩ'], [400e3, 1e3, 1, 'kΩ'], [4e6, 1e6, 3, 'MΩ'], [40e6, 1e6, 2, 'MΩ']],
    A:  [[400e-6, 1e-6, 1, 'µA'], [4e-3, 1e-3, 3, 'mA'], [40e-3, 1e-3, 2, 'mA'], [400e-3, 1e-3, 1, 'mA'], [10, 1, 2, 'A']]
  };
  const SHORT_A = 100;                                                         /* real DMM: 100 A through the meter = short circuit */
  /* live = true: the instantaneous value of a swinging AC wave is shown with the finer ladder of the DC volts (mV / 4 V / 40 V / 400 V / 1000 V),
     so a small AC signal still changes smoothly (the steady RMS reading keeps the 400.0 V / 1000 V ladder) */
  function formatReal(mode, v, live) {
    const I = INFO[mode]; if (!I || !I.kind) return { t: '', u: '' };
    const R = REAL[I.kind === 'V' && I.ac && !live ? 'VA' : I.kind], top = R[R.length - 1];
    if (isNaN(v)) return { t: 'OL', u: top[3] };
    let a = Math.abs(v); if (a < 1e-12) a = 0;
    if (I.kind === 'A' && a >= SHORT_A) return { t: 'SHORT', u: 'A' };
    /* tolerance on the range limit: V / A 0.05 %; ohms 0.2 % because the 0.4 V test current of a 40 MOhm resistor is only 10 nA and the
       solver (reltol 1e-3) can read an exact 40 MOhm as 40.03 MOhm.  1000 V (DC and AC RMS), 10 A and 40 MOhm are the OL limits. */
    const tol = I.kind === 'R' ? 1.002 : 1.0005;
    if (!isFinite(a) || a > top[0] * tol) return { t: 'OL', u: I.kind === 'R' ? 'Ω' : top[3] };
    const r = R.find((q) => a <= q[0] * tol) || top;
    return { t: (v < 0 && a !== 0 ? '-' : '') + (a / r[1]).toFixed(r[2]), u: r[3] };
  }
  /* DMM.range: 'real' (default, handheld limits) or 'ext' (nA..kA, uV..MV, mohm..Mohm) */
  let RANGE = 'real';
  /* ---------- DIODE TEST (1 mA test current, 3 V open-circuit limit) and WIRE TEST (continuity, beeper) ---------- */
  const DIODE_MAX = 3.0;                                                        /* above 3 V (open, reversed diode) the meter shows OL */
  let BEEP_OHM = 30, BEEP_ON = true;                                            /* the beeper sounds at or below 30 ohm */
  /* The test source of the Ω / wire-test positions has a small INTERNAL resistance, so measuring a low-ohm copper wire is stable. live-effects.js puts
     R_INT in series with VDMMOH / VDMMCO; rOhm subtracts that internal resistance and leaves the actual measured wire / circuit resistance. */
  const R_INT = 1;
  const rOhm = (vt, i) => {
    if (!(i > 1e-12)) return Infinity;                                          /* open circuit: OL, no beep */
    if (i > (vt / R_INT) * 1.01) return Infinity;                               /* more current than the meter's own test source can give = the circuit is powered: no valid reading, no beep */
    return Math.max(0, vt / i - R_INT);                                         /* never negative */
  };
  const beepOhm = () => BEEP_OHM;
  function fmtDiode(v) {
    if (isNaN(v) || !isFinite(v) || v < -0.0005 || v > DIODE_MAX) return { t: 'OL', u: 'V' };
    return { t: Math.max(0, v).toFixed(3), u: 'V' };
  }
  function fmtCont(v, p) {
    const ok = !isNaN(v) && isFinite(v) && v >= 0 && v <= BEEP_OHM * 1.002;      /* closed circuit (good wire): beep; open, OL or above 30 ohm: silent */
    if (p) { if (ok) beepSet(p.id, true); else beepOff(p.id); }
    if (isNaN(v) || !isFinite(v) || v > 400 * 1.002) return { t: 'OL', u: 'Ω' };   /* the continuity range is 400.0 ohm */
    return { t: (v < 1 ? v.toFixed(3) : v.toFixed(1)), u: 'Ω' };
  }
  const format = (mode, v, live, p) => (mode === 'di' ? fmtDiode(v) : mode === 'co' ? fmtCont(v, p) : (RANGE === 'ext' ? formatExt(mode, v) : formatReal(mode, v, live)));
  const setRange = (r) => { RANGE = r === 'ext' ? 'ext' : 'real'; try { draw(); } catch (e) { /* ignore */ } };
  const maxA = () => (RANGE === 'ext' ? 10000 : SHORT_A);                      /* current at which the DMM burns / shorts (live-effects.js) */

  /* ---------- AC positions: continuous (instantaneous) reading + RMS tag ----------
     acLive(p, mode, inst, rms) is called by live-effects.js every frame for V~ / A~:  inst = AC-coupled instantaneous value now (signed),
     rms = true RMS of the whole wave.  Returns the LCD text { t, u } and keeps the "RMS x.xxx V" text on the LCD up to date.
     The digits are refreshed slowly (default every 400 ms, see AC_SPEED) so they stay readable while the wave swings. */
  let ACVIEW = 'live';                                                         /* 'live' = swinging wave (default), 'rms' = steady true-RMS reading */
  const setAcView = (v) => { ACVIEW = v === 'rms' ? 'rms' : 'live'; try { draw(); } catch (e) { /* ignore */ } };
  /* AC_SPEED: how often the digits of V~ / A~ change.  slow = 400 ms (default), medium = 200 ms, fast = 33 ms (the old speed) */
  const AC_SPEED = { slow: 400, medium: 200, fast: 33 };
  let AC_MS = AC_SPEED.slow, AC_NAME = 'slow';
  const setAcSpeed = (k) => { if (AC_SPEED[k]) { AC_NAME = k; AC_MS = AC_SPEED[k]; live.forEach((c) => { c.at = -1e9; }); } };
  const acMs = () => AC_MS;
  const live = new Map(), RMSTXT = new Map();                                   /* part id -> { at, r } / RMS text */
  const rmsText = (mode, rms) => { const f = format(mode, Math.abs(rms), true); return f.t === 'OL' || f.t === 'SHORT' ? f.t : f.t + f.u; };
  function acLive(p, mode, inst, rms) {
    const now = performance.now(); let c = live.get(p.id);
    if (!c) { c = { at: -1e9, r: null }; live.set(p.id, c); }
    if (!c.r || now - c.at >= AC_MS) {
      c.at = now; c.r = format(mode, inst, true);
      const s = rmsText(mode, rms); RMSTXT.set(p.id, s);
      try { const el = document.querySelector('[data-role="dmmrms"][data-fx="' + p.id + '"]'); if (el && el.textContent !== s) el.textContent = s; } catch (e) { /* ignore */ }
    }
    return c.r;
  }

  /* ---------- the beeper of the wire test: a real sound (Web Audio, ~2.7 kHz) + the sound waves of the beep symbol on the LCD ----------
     beepSet(id, true) is called every frame by the reading (live-effects.js) while the resistance is at or below BEEP_OHM; when the calls stop
     (dial turned, simulation stopped, probes removed) the sound is cut after 250 ms. */
  const BEEP = new Map();                                                      /* part id -> { at: last call, on: sounding } */
  let actx = null, aosc = null, again = null;
  function audio() {
    if (actx) return actx;
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
      actx = new A(); aosc = actx.createOscillator(); again = actx.createGain();
      aosc.type = 'square'; aosc.frequency.value = 2700; again.gain.value = 0;
      const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
      aosc.connect(lp); lp.connect(again); again.connect(actx.destination); aosc.start();
    } catch (e) { actx = null; }
    return actx;
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { const c = audio(); if (c && c.state === 'suspended') c.resume(); }, true));   /* a click unlocks the browser audio */
  function beepWaves(id, on) {
    try { document.querySelectorAll('[data-role="dmmbeep"][data-fx="' + id + '"]').forEach((el) => el.setAttribute('opacity', on ? '1' : '.18')); } catch (e) { /* ignore */ }
  }
  function beepSet(id, on) {
    const c = BEEP.get(id) || { at: 0, on: false }; c.at = performance.now(); BEEP.set(id, c);
    if (c.on !== !!on) { c.on = !!on; beepWaves(id, c.on); }
    beepSound();
  }
  function beepOff(id) {                                                       /* not a good wire: switch the beep off at once (do not wait for the 250 ms time-out) */
    const c = BEEP.get(id); if (!c) return;
    c.at = performance.now(); if (c.on) { c.on = false; beepWaves(id, false); beepSound(); }
  }
  function beepSound() {
    let any = false; BEEP.forEach((c) => { if (c.on) any = true; });
    const ctx = BEEP_ON && any ? audio() : actx;
    if (ctx && again) again.gain.setTargetAtTime(BEEP_ON && any ? 0.05 : 0, ctx.currentTime, 0.01);
  }
  setInterval(() => {                                                          /* no call for 250 ms = the meter is not measuring any more */
    const now = performance.now(); let ch = false;
    BEEP.forEach((c, id) => { if (c.on && now - c.at > 250) { c.on = false; beepWaves(id, false); ch = true; } });
    if (ch) beepSound();
  }, 120);
  const setBeep = (v) => { BEEP_ON = !!v; beepSound(); };
  const beeping = (id) => { const c = BEEP.get(id); return !!(c && c.on); };

  /* ---------- drawing (local coordinates, 1 grid = 10 px, pins 2 grid units either side of the centre line) ---------- */
  const JX = { a10: -22, ma: 22, com: 0, vw: 22 }, JY = 54, DY = 16;    /* DY = dial centre; UT33C+ has 3 jacks: 10A | COM | VΩ mA */
  const PINX = { red: 20, blk: -20 }, PINY = 90;                             /* probe tips = the two pins */
  const mono = 'font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"';
  const sans = "font-family=\"system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif\"";
  const tx = (x, y, s, sz, c, o) => `<text x="${x}" y="${y}" text-anchor="${(o && o.a) || 'middle'}" font-size="${sz}" ${(o && o.b) ? 'font-weight="700"' : ''} fill="${c}" stroke="none" ${(o && o.m) ? mono : sans}>${esc(s)}</text>`;
  const fx = (p, r) => (p && p.id ? ` data-fx="${p.id}" data-role="${r}"` : '');

  /* sun / light symbol (the backlight button of the UT33C+) */
  function sun(cx, cy, c) {
    let s = `<circle cx="${cx}" cy="${cy}" r="1.5" fill="none" stroke="${c}" stroke-width=".6"/>`;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a); s += `<line x1="${(cx + ca * 2.3).toFixed(2)}" y1="${(cy + sa * 2.3).toFixed(2)}" x2="${(cx + ca * 3.3).toFixed(2)}" y2="${(cy + sa * 3.3).toFixed(2)}" stroke="${c}" stroke-width=".6" stroke-linecap="round"/>`; }
    return s;
  }

  /* symbols drawn with paths (no font needed): the diode (triangle + bar) and the beeper (speaker + sound waves), centred on (cx, cy), size s */
  function symDiode(cx, cy, s, c) {
    return `<path d="M${(cx - 2.4 * s).toFixed(2)} ${(cy - 2.4 * s).toFixed(2)}L${(cx + 1.7 * s).toFixed(2)} ${cy.toFixed(2)}L${(cx - 2.4 * s).toFixed(2)} ${(cy + 2.4 * s).toFixed(2)}Z" fill="${c}" stroke="${c}" stroke-width="${(0.35 * s).toFixed(2)}" stroke-linejoin="round"/>` +
      `<path d="M${(cx + 2.4 * s).toFixed(2)} ${(cy - 2.7 * s).toFixed(2)}V${(cy + 2.7 * s).toFixed(2)}M${(cx - 4.3 * s).toFixed(2)} ${cy}H${(cx - 2.4 * s).toFixed(2)}M${(cx + 2.4 * s).toFixed(2)} ${cy}H${(cx + 4.3 * s).toFixed(2)}" fill="none" stroke="${c}" stroke-width="${(0.6 * s).toFixed(2)}" stroke-linecap="round"/>`;
  }
  function symBeep(cx, cy, s, c, o) {                                          /* o = { fx: part, on: waves lit } */
    const X = (v) => (cx + v * s).toFixed(2), Y = (v) => (cy + v * s).toFixed(2);
    let g = `<path d="M${X(-4.2)} ${Y(-1.3)}H${X(-2.6)}L${X(-0.2)} ${Y(-3.2)}V${Y(3.2)}L${X(-2.6)} ${Y(1.3)}H${X(-4.2)}Z" fill="${c}" stroke="${c}" stroke-width="${(0.25 * s).toFixed(2)}" stroke-linejoin="round"/>`;
    const on = !o || o.on !== false, id = o && o.fx && o.fx.id ? ` data-fx="${o.fx.id}" data-role="dmmbeep"` : '';
    g += `<g${id} opacity="${on ? 1 : 0.18}" fill="none" stroke="${c}" stroke-width="${(0.55 * s).toFixed(2)}" stroke-linecap="round">` +
      `<path d="M${X(1.3)} ${Y(-1.6)}Q${X(2.6)} ${Y(0)} ${X(1.3)} ${Y(1.6)}"/><path d="M${X(2.5)} ${Y(-3)}Q${X(5)} ${Y(0)} ${X(2.5)} ${Y(3)}"/><path d="M${X(3.7)} ${Y(-4.3)}Q${X(7.4)} ${Y(0)} ${X(3.7)} ${Y(4.3)}"/></g>`;
    return g;
  }

  /* small printed legend around the dial (print only, like the photo): [text, angle] */
  const LEGEND = [['400k', -107], ['40M', -71.4], ['400m', 0], ['4000m', 71.4], ['40', 107]];   /* between the 8 working positions */

  function dial(mode) {
    const cx = 0, cy = DY, I = INFO[mode], R = 29.5;
    let g = `<circle cx="0" cy="${DY}" r="24" fill="#101215" stroke="#000" stroke-width="1"/>`;
    /* fine scale ticks around the whole dial */
    for (let i = 0; i < 30; i++) { const a = i * 12 * Math.PI / 180, s = Math.sin(a), c = -Math.cos(a); g += `<line x1="${(cx + s * 22.2).toFixed(1)}" y1="${(cy + c * 22.2).toFixed(1)}" x2="${(cx + s * 24).toFixed(1)}" y2="${(cy + c * 24).toFixed(1)}" stroke="#4b525c" stroke-width=".6"/>`; }
    LEGEND.forEach((q) => { const a = q[1] * Math.PI / 180; g += tx((cx + Math.sin(a) * R).toFixed(1), (cy - Math.cos(a) * R + 1).toFixed(1), q[0], 2.7, '#aab2bd', { b: 1 }); });
    /* the 6 working positions: tick + label */
    MODES.forEach((k) => {
      const a = INFO[k].ang * Math.PI / 180, s = Math.sin(a), c = -Math.cos(a), on = k === mode;
      g += `<line x1="${(cx + s * 20).toFixed(1)}" y1="${(cy + c * 20).toFixed(1)}" x2="${(cx + s * 24.5).toFixed(1)}" y2="${(cy + c * 24.5).toFixed(1)}" stroke="${on ? '#ffd23f' : '#d5dae1'}" stroke-width="1.4" stroke-linecap="round"/>`;
      const lc = on ? '#ffd23f' : '#e3e7ec', lx = cx + s * R, ly = cy + c * R;
      if (k === 'di') g += symDiode(lx, ly + 0.2, 0.95, lc);                    /* diode symbol on the dial */
      else if (k === 'co') g += symBeep(lx - 1, ly + 0.2, 0.8, lc);              /* beep symbol on the dial */
      else g += tx(lx.toFixed(1), (ly + 2).toFixed(1), INFO[k].lab, 6, lc, { b: 1 });
    });
    /* knob: black, knurled edge, big diagonal grip bar as pointer */
    g += `<circle cx="0" cy="${DY}" r="17.5" fill="url(#dmm-knob)" stroke="#000" stroke-width="1"/>`;
    for (let i = 0; i < 30; i++) { const a = i * 12 * Math.PI / 180; g += `<line x1="${(Math.sin(a) * 15.9).toFixed(1)}" y1="${(DY - Math.cos(a) * 15.9).toFixed(1)}" x2="${(Math.sin(a) * 17.5).toFixed(1)}" y2="${(DY - Math.cos(a) * 17.5).toFixed(1)}" stroke="#000" stroke-width="1" opacity=".6"/>`; }
    g += `<g transform="translate(0 ${DY}) rotate(${I.ang})">` +
      `<rect x="-4.6" y="-16.4" width="9.2" height="23" rx="4.6" fill="#2c3036" stroke="#000" stroke-width=".8"/>` +
      `<rect x="-3" y="-15.4" width="2.6" height="19.5" rx="1.3" fill="#fff" opacity=".13"/>` +
      `<path d="M0 -14.6V-8" stroke="#f4f6f8" stroke-width="1.3" stroke-linecap="round"/>` +
      `<circle cx="0" cy="0" r="2.6" fill="#16181c" stroke="#000" stroke-width=".6"/></g>`;
    return g;
  }

  function jacks(mode) {
    const I = INFO[mode], amps = I.kind === 'A';
    /* dark recessed panel behind the three sockets */
    let g = '<rect x="-33" y="42" width="66" height="19" rx="6" fill="#0c0d10" stroke="#000" stroke-width=".6"/>';
    const J = (x, lab, col, hot) => `<circle cx="${x}" cy="${JY}" r="5.2" fill="#08090b" stroke="${col}" stroke-width="1.5"/><circle cx="${x}" cy="${JY}" r="2.1" fill="${hot ? '#c9a15a' : '#050505'}"/>` + tx(x, JY - 7.6, lab, 4.6, col === '#9aa3ae' ? '#ff9a3c' : '#e9edf2', { b: 1 });
    g += J(JX.a10, '10A', '#e8590c', amps) + J(JX.com, 'COM', '#9aa3ae', true) + J(JX.vw, 'VΩ mA', '#e03131', !amps && I.kind !== '');
    /* fuse warning triangles + small print, like the photo */
    [-11, 11].forEach((x) => { g += `<path d="M${x} 56.4l2.2 3.8h-4.4z" fill="#ff9a3c" stroke="none" opacity=".9"/>`; });
    g += tx(-22, 60.4, '10A MAX', 2.6, '#aab2bd', { b: 1 });
    return g;
  }

  function leads(mode) {
    const amps = INFO[mode].kind === 'A', rj = amps ? JX.a10 : JX.vw;
    const cable = (jx, px, col, dk) => `<path d="M${jx} ${JY + 1}C${jx} 82 ${px} 66 ${px} 80" fill="none" stroke="#000" stroke-width="4.6" stroke-linecap="round" opacity=".55"/><path d="M${jx} ${JY + 1}C${jx} 82 ${px} 66 ${px} 80" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round"/>`;
    const probe = (px, col, hi) => `<rect x="${px - 3.4}" y="76" width="6.8" height="12" rx="2.2" fill="${col}" stroke="#000" stroke-width=".8"/><rect x="${px - 3.4}" y="76" width="2.6" height="12" rx="1.2" fill="${hi}" opacity=".55"/><path d="M${px - 1.2} 88H${px + 1.2}L${px + .5} ${PINY}H${px - .5}Z" fill="#cfd5dc" stroke="#6b7280" stroke-width=".5"/>`;
    const plug = (x, col) => `<rect x="${x - 3}" y="${JY - 3}" width="6" height="7" rx="1.5" fill="${col}" stroke="#000" stroke-width=".7"/>`;
    return cable(JX.com, PINX.blk, '#1c1f24') + cable(rj, PINX.red, '#d62828') + plug(JX.com, '#1c1f24') + plug(rj, '#d62828') + probe(PINX.blk, '#23262b', '#9aa3ae') + probe(PINX.red, '#d62828', '#ff9a9a');
  }

  /* ---------- backlight button (the blue button with the sun, top right) ----------
     BTN.light is the click area in local coordinates (pointer handler below). p.lt = true -> LCD lit.  HOLD: p.hd = true freezes the reading (p.hv / p.hu). */
  const BTN = { light: { x: 17.5, y: -26, w: 14, h: 8 }, hold: { x: -31.5, y: -26, w: 14, h: 8 } };
  const BRAND = 'UNI-T', MODEL = 'UT33C+';                                    /* printed on the front */

  /* body outline with a pinched "waist" (like the UT33C+: wide shoulders, narrower middle, wide bottom).
     w0 = half width at the ends, wm = half width at the waist, ym = waist centre y */
  function waist(w0, wm, y0, y1, rT, rB, ym) {
    const h = 40, k1 = 22, k2 = 14;
    return `M${-(w0 - rT)} ${y0}H${w0 - rT}Q${w0} ${y0} ${w0} ${y0 + rT}V${ym - h}C${w0} ${ym - k1} ${wm} ${ym - k2} ${wm} ${ym}C${wm} ${ym + k2} ${w0} ${ym + k1} ${w0} ${ym + h}V${y1 - rB}Q${w0} ${y1} ${w0 - rB} ${y1}H${-(w0 - rB)}Q${-w0} ${y1} ${-w0} ${y1 - rB}V${ym + h}C${-w0} ${ym + k1} ${-wm} ${ym + k2} ${-wm} ${ym}C${-wm} ${ym - k2} ${-w0} ${ym - k1} ${-w0} ${ym - h}V${y0 + rT}Q${-w0} ${y0} ${-(w0 - rT)} ${y0}Z`;
  }

  /* faint "ghost" colour of the unlit LCD segments (same idea as the Ammeter / Voltmeter, rgba(30,36,28,.15)): darker + a bit stronger when the backlight is on */
  const GHOST = 'rgba(30,36,28,.15)', GHOST_LIT = 'rgba(14,26,8,.19)';

  function drawDMM(p) {
    const mode = modeOf(p), I = INFO[mode], f = (window.FX && p && p.id) ? FX.get(p) : { t: '' }, off = mode === 'off';
    const held = !!(p && p.hd && !off);                                        /* HOLD: the reading is frozen (p.hv / p.hu) */
    const shown = held ? { t: p.hv || '', u: p.hu || '' } : f;
    const lcdOn = !!shown.t && !off, lit = !!(p && p.lt);
    const ink = '#10281a';
    let g = '';
    /* red rubber holster (rounded outer frame) with grip grooves, dark body inside */
    const HP = waist(43, 39, -80, 70, 14, 14, 10), FP = waist(37.5, 33.5, -74, 64, 9, 9, 10);
    g += `<path d="${HP}" fill="#d62828" stroke="#4a0808" stroke-width="1.6" stroke-linejoin="round"/>`;
    g += `<path d="${HP}" fill="url(#dmm-gloss)" stroke="none"/>`;
    g += `<path d="${FP}" fill="#17191d" stroke="#050607" stroke-width="1.2" stroke-linejoin="round"/>`;
    /* Brand, centered maker's mark, and model across the top nameplate */
    g += `<rect x="-31" y="-72.5" width="19" height="6" rx="1.2" fill="#d62828"/>` + tx(-21.5, -68, BRAND, 4.2, '#ffffff', { b: 1 });
    /* subtle recessed maker mark: dark lower edge + softly etched graphite lettering */
    g += tx(1.5, -67.55, '©ANIS', 3.7, '#080a0d');
    g += tx(1.5, -68, '©ANIS', 3.7, '#777e87');
    g += tx(28, -68, MODEL, 4.6, '#e6e9ee', { a: 'end', b: 1 });
    /* backlight glow spilling out of the window */
    if (lit) g += '<rect x="-40" y="-72" width="80" height="52" rx="12" fill="url(#dmm-glow)" stroke="none"/>';
    /* LCD window */
    g += '<rect x="-31" y="-64" width="62" height="33" rx="3" fill="#06080a" stroke="#000" stroke-width="1"/>';
    g += `<rect x="-29" y="-62" width="58" height="29" rx="2" fill="${lit ? 'url(#dmm-lcdlit)' : (lcdOn ? '#bcc4ae' : '#aeb7a2')}" stroke="${lit ? '#e8ffb8' : '#0b0d10'}" stroke-width=".8"/>`;
    g += `<rect x="-29" y="-62" width="58" height="9" rx="2" fill="#ffffff" opacity="${lit ? '.22' : '.10'}"/>`;
    /* 7-segment digits (seg7.js); the unlit segments are drawn as faint ghost digits (8.8.8.8) behind the reading, also behind OL / SHORT; blank only when OFF */
    g += window.SEG7 ? ((h) => (held ? h.replace(/ data-fx="[^"]*"/g, '') : h))(SEG7.holder(p, off ? '' : shown.t, { x: -27, y: -52, w: 55, h: 18, n: 5, bold: 0.11, slant: 5, dw: 0.76, gap: 0.12, sign: 1, on: lit ? '#0c1608' : '#15181a', off: off ? 'none' : (lit ? GHOST_LIT : GHOST) }))
      : `<text${held ? '' : fx(p, 'txt')} x="15" y="-39" text-anchor="end" font-size="13" font-weight="700" fill="${lit ? '#0c1608' : ink}" ${mono}>${esc(off ? '' : shown.t)}</text>`;
    g += `<text${held ? '' : fx(p, 'dmmu')} x="28.5" y="-56.6" text-anchor="end" font-size="5" font-weight="700" fill="${ink}" ${mono}>${esc(off ? '' : (shown.u || ''))}</text>`;
    if (!off) {
      g += tx(-27, -58, 'APO', 3.2, ink, { a: 'start', b: 1, m: 1 });
      if (mode === 'co') g += symBeep(-22.5, -54.6, 0.95, ink, { fx: p, on: beeping(p && p.id) });          /* wire test: beep symbol on the LCD (waves light up while it beeps) */
      else if (mode === 'di') g += symDiode(-22.5, -54.6, 0.95, ink);                                       /* diode test: diode symbol on the LCD */
      else g += tx(-27, -53, I.kind === 'R' ? 'Ω' : (I.ac ? 'AC' : 'DC'), 4.6, ink, { a: 'start', b: 1, m: 1 });
      g += tx(-27, -33.6, 'AUTO', 3.6, ink, { a: 'start', b: 1, m: 1 });
      if (held) g += tx(17, -57.6, 'H', 5, ink, { a: 'end', b: 1, m: 1 });                /* HOLD symbol on the LCD (moved right to leave room for the RMS tag) */
      if (I.ac) {
        /* RMS tag + true-RMS value in the TOP row of the LCD (next to APO), the big digits below swing +/- */
        g += tx(-17, -58, 'RMS', 3.6, ink, { a: 'start', b: 1, m: 1 });
        if (ACVIEW === 'live') {
          const rt = held ? (p.hr || '') : (RMSTXT.get(p && p.id) || '');
          g += `<text${held ? '' : fx(p, 'dmmrms')} x="-9.5" y="-58" text-anchor="start" font-size="3.6" font-weight="700" fill="${ink}" ${mono}>${esc(rt)}</text>`;
        }
      }
    }
    /* function buttons: orange HOLD (left), blue light (right) with the sun above it */
    const H = BTN.hold, L = BTN.light;
    g += tx(H.x + H.w / 2, -28.4, 'HOLD', 3.8, '#f4f6f8', { b: 1 });
    g += `<rect data-role="dmmhold" x="${H.x}" y="${H.y}" width="${H.w}" height="${H.h}" rx="2.6" fill="${held ? '#ffc065' : '#f08a24'}" stroke="#000" stroke-width=".7" style="cursor:pointer"/><rect x="${H.x + 1}" y="${H.y + .8}" width="${H.w - 2}" height="2.2" rx="1.1" fill="#fff" opacity="${held ? '.55' : '.28'}" pointer-events="none"/>`;
    if (held) g += `<rect x="${H.x - 1.5}" y="${H.y - 1.5}" width="${H.w + 3}" height="${H.h + 3}" rx="3.6" fill="none" stroke="#ffc065" stroke-width=".8" opacity=".7" pointer-events="none"/>`;
    g += sun(L.x + L.w / 2, -28.6, lit ? '#9fd8ff' : '#e9edf2');
    g += `<rect data-role="dmmlight" x="${L.x}" y="${L.y}" width="${L.w}" height="${L.h}" rx="2.6" fill="${lit ? '#8fd0ff' : '#3d9be6'}" stroke="#000" stroke-width=".7" style="cursor:pointer"/><rect x="${L.x + 1}" y="${L.y + .8}" width="${L.w - 2}" height="2.2" rx="1.1" fill="#fff" opacity="${lit ? '.55' : '.28'}" pointer-events="none"/>`;
    if (lit) g += `<rect x="${L.x - 1.5}" y="${L.y - 1.5}" width="${L.w + 3}" height="${L.h + 3}" rx="3.6" fill="none" stroke="#8fd0ff" stroke-width=".8" opacity=".7" pointer-events="none"/>`;
    g += dial(mode);
    g += jacks(mode);
    g += leads(mode);
    g += `<circle${fx(p, 'pwr')} cx="33" cy="-69.5" r="1.3" fill="${lcdOn ? '#46ff7a' : '#1b3a25'}"/>`;
    return g;
  }

  /* gradients used by the drawing (added once to the page) */
  function defs() {
    if ($id('dmmDefs')) return;
    const svg = $id('svg'); if (!svg) return;
    const d = document.createElementNS('http://www.w3.org/2000/svg', 'defs'); d.id = 'dmmDefs';
    d.innerHTML = '<radialGradient id="dmm-knob" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#4a505a"/><stop offset=".55" stop-color="#23272d"/><stop offset="1" stop-color="#0d0f12"/></radialGradient>' +
      '<radialGradient id="dmm-lcdlit" cx=".5" cy=".45" r=".8"><stop offset="0" stop-color="#f6ffd6"/><stop offset=".6" stop-color="#d4f59c"/><stop offset="1" stop-color="#a9d96a"/></radialGradient>' +
      '<radialGradient id="dmm-glow" cx=".5" cy=".5" r=".55"><stop offset="0" stop-color="#d8ff8a" stop-opacity=".55"/><stop offset="1" stop-color="#d8ff8a" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="dmm-gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient>';
    svg.insertBefore(d, svg.firstChild);
  }

  /* ---------- part registration (outside ngspice.js) ---------- */
  SYMS.DMM = {
    pre: 'RDMMDV', fmt: 'two', pins: [['1', 2, 9], ['2', -2, 9]], bb: [-5, -8.2, 5, 9.2], ib: [-50, -88, 50, 96],
    def: '10meg', name: 'DMM (Multimeter)', cat: 'Measurement', draw: drawDMM,
    lbl: (p) => INFO[modeOf(p)].name
  };
  /* the netlist text of a DMM turns back into a DMM part */
  if (typeof window.typeFor === 'function' && !window.typeFor.dmmHooked) {
    const base = window.typeFor;
    const t = function (e, mods) {
      try { if ((e.k === 'R' || e.k === 'V' || e.k === 'I') && NAME_RE.test(e.n) && NAME_RE.exec(e.n)[1].toUpperCase() === e.k) return 'DMM'; } catch (err) { /* fall through */ }
      return base(e, mods);
    };
    t.dmmHooked = true; window.typeFor = t;
  }
  /* palette: Measurement group, next to the Voltmeter */
  try {
    if (typeof PAL !== 'undefined' && !PAL.some((q) => q.k === 'DMM')) {
      let at = -1; PAL.forEach((q, i) => { if (q.g === 'Measurement') at = i; });
      const item = { k: 'DMM', g: 'Measurement', n: 'DMM (Multimeter)' };
      if (at >= 0) PAL.splice(at + 1, 0, item); else PAL.push(item);
      const q = $id('psearch'); buildPalette(q ? q.value : '');
    }
  } catch (e) { /* palette is optional */ }

  /* ---------- mode change: the NAME and the VALUE of the element follow the dial ---------- */
  const numOf = (n) => { const m = /(\d+)$/.exec(String(n || '')); return m ? m[1] : ''; };
  function freeName(pre, want, self) {
    let k = want ? +want : 1;
    const used = (n) => S.M.parts.some((q) => q !== self && String(q.n).toLowerCase() === (pre + n).toLowerCase());
    while (used(k)) k++;
    return pre + k;
  }
  function apply(p, mode) {                       /* inside mutate(): make name + value match the dial */
    const I = INFO[mode]; p.dm = mode;
    const want = numOf(p.n);
    if (modeOfName(p.n) !== mode || !NAME_RE.test(p.n)) p.n = freeName(I.pre, want, p);
    p.v = I.v;
  }
  const outputOn = () => (typeof SIMLIVE !== 'undefined' && SIMLIVE) || (typeof ANIM !== 'undefined' && ANIM.on);
  function setMode(p, mode) {
    if (!INFO[mode] || modeOf(p) === mode && modeOfName(p.n) === mode) return;
    const was = outputOn();
    mutate(() => { apply(p, mode); p.hd = false; });
    if (was) setTimeout(() => { if (window.CIRC) window.CIRC.rerun = true; try { const b = $id('bRunSim'); if (b) b.click(); } finally { if (window.CIRC) window.CIRC.rerun = false; } }, 40);
  }
  /* a duplicated DMM keeps the dial position: newName() only knows the prefix, so fix name + value afterwards */
  (function hookDup() {
    const base = window.dupSel; if (typeof base !== 'function' || base.dmmHooked) return;
    const d = function () {
      try { S.M.parts.forEach((q) => { if (q.t === 'DMM' && S.sel.has(q.id)) q.dm = modeOf(q); }); } catch (e) { /* ignore */ }   /* the copy keeps the dial position */
      const r = base.apply(this, arguments);
      try {
        const bad = S.M.parts.filter((q) => q.t === 'DMM' && (modeOfName(q.n) !== modeOf(q) || !NAME_RE.test(q.n)));
        if (bad.length) { S.M.parts.forEach((q) => { if (bad.indexOf(q) >= 0) apply(q, modeOf(q)); }); try { afterEdit(true); } catch (e) { /* ignore */ } }
      } catch (e) { /* ignore */ }
      return r;
    };
    d.dmmHooked = true; window.dupSel = d;
  })();

  /* ---------- click on the dial (canvas) ---------- */
  function toLocal(p, wx, wy) {
    let x = wx - p.x * U, y = wy - p.y * U; const a = -((p.r || 0) * 90 + (p.q ? 45 : 0)) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    let lx = x * c - y * s, ly = x * s + y * c; return [lx, ly];   /* the DMM is never mirrored */
  }
  let down = null;
  $id('svg').addEventListener('pointerdown', (e) => {
    down = null;
    if (e.button !== 0 || e.shiftKey || e.altKey || S.tool !== 'select' || S.wire) return;
    const [wx, wy] = toWorld(e);
    if (pinAt(wx, wy, 7)) return;
    const p = partAt(wx, wy);
    if (!p || p.t !== 'DMM') return;
    const [lx, ly] = toLocal(p, wx, wy);
    if (Math.hypot(lx, ly - DY) <= 38) down = { id: p.id, x: e.clientX, y: e.clientY, lx, ly };
  }, true);
  addEventListener('pointerup', (e) => {
    const d = down; down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;      /* a drag moves the part, it does not turn the dial */
    const p = S.M.parts.find((q) => q.id === d.id); if (!p || p.bn) return;
    let best = null, bd = 13;                                                 /* a dial label: jump straight to it */
    MODES.forEach((k) => { const a = INFO[k].ang * Math.PI / 180, x = Math.sin(a) * 32, y = DY - Math.cos(a) * 32, dd = Math.hypot(d.lx - x, d.ly - y); if (dd < bd) { bd = dd; best = k; } });
    if (!best) {                                                              /* the knob: left half = anticlockwise, right half = clockwise */
      if (Math.hypot(d.lx, d.ly - DY) > 19) return;
      const i = MODES.indexOf(modeOf(p)); best = MODES[Math.max(0, Math.min(MODES.length - 1, i + (d.lx < 0 ? -1 : 1)))];
    }
    setMode(p, best);
  });

  /* ---------- click on the buttons: light (blue) = backlight on / off (p.lt), HOLD (orange) = freeze / release the reading (p.hd) ---------- */
  let btnDown = null;
  $id('svg').addEventListener('pointerdown', (e) => {
    btnDown = null;
    if (e.button !== 0 || e.shiftKey || e.altKey || S.tool !== 'select' || S.wire) return;
    const [wx, wy] = toWorld(e);
    if (pinAt(wx, wy, 7)) return;
    const p = partAt(wx, wy);
    if (!p || p.t !== 'DMM') return;
    const [lx, ly] = toLocal(p, wx, wy), m = 2.5;                           /* a little margin: easier to hit */
    const hit = (B) => lx >= B.x - m && lx <= B.x + B.w + m && ly >= B.y - m && ly <= B.y + B.h + m;
    const which = hit(BTN.light) ? 'light' : hit(BTN.hold) ? 'hold' : '';
    if (which) {
      btnDown = { id: p.id, which, x: e.clientX, y: e.clientY };
      /* touch: the pressed element keeps the pointer captured, and inside an iframe (calc.html) the pointerup then never reaches
         this window, so the button did nothing. Releasing the capture lets pointerup arrive normally. */
      try { if (e.target && e.target.hasPointerCapture && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
  }, true);
  function pressBtn(e) {
    const d = btnDown; btnDown = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;      /* a drag moves the part, it does not press the button */
    const p = S.M.parts.find((q) => q.id === d.id); if (!p || p.bn) return;
    if (d.which === 'light') p.lt = !p.lt;                                    /* only the picture changes: the simulation keeps running */
    else if (modeOf(p) !== 'off') {                                           /* HOLD does nothing while the meter is OFF */
      if (p.hd) { p.hd = false; p.hv = ''; p.hu = ''; }
      else { const f = (window.FX && FX.get) ? FX.get(p) : { t: '', u: '' }; p.hd = true; p.hv = f.t || ''; p.hu = f.u || ''; p.hr = RMSTXT.get(p.id) || ''; }   /* freeze what is on the LCD now */
    }
    try { draw(); } catch (err) { /* ignore */ }
  }
  addEventListener('pointerup', pressBtn);
  /* backup: when no pointerup arrived (embedded simulator), the click that follows presses the button. pressBtn clears btnDown,
     so a normal press is never counted twice. */
  addEventListener('click', (e) => { if (btnDown) pressBtn(e); }, true);

  /* ---------- turn the knob by dragging ----------
     Press on the knob and move the mouse round it: the dial follows the pointer and clicks into the nearest position (OFF ... A~).
     The turn is limited to the real stops (OFF on the left, A~ on the right), it cannot jump through the gap at the bottom.
     A drag that starts anywhere else on the DMM still moves the part; a plain click on the knob still steps it left / right. */
  let knobDrag = null;
  const kAng = (lx, ly) => Math.atan2(lx, -(ly - DY)) * 180 / Math.PI;               /* 0 = up, clockwise = positive (same as INFO[].ang) */
  $id('svg').addEventListener('pointerdown', (e) => {
    knobDrag = null;
    if (e.button !== 0 || e.shiftKey || e.altKey || S.tool !== 'select' || S.wire) return;
    const [wx, wy] = toWorld(e);
    if (pinAt(wx, wy, 7)) return;
    const p = partAt(wx, wy);
    if (!p || p.t !== 'DMM' || p.bn) return;
    const [lx, ly] = toLocal(p, wx, wy);
    if (Math.hypot(lx, ly - DY) > 17.5) return;                                     /* the knob only */
    knobDrag = { id: p.id, x: e.clientX, y: e.clientY, a: kAng(lx, ly), k: INFO[modeOf(p)].ang, moved: false };
    e.stopPropagation();                                                            /* the part must not start moving */
    if (!S.sel.has(p.id)) { S.sel = new Set([p.id]); S.selW = null; S.selNet = null; try { draw(); inspect(); } catch (err) { /* ignore */ } }
  }, true);
  addEventListener('pointermove', (e) => {
    const d = knobDrag; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 4) return;      /* below 4 px it is still a click */
    const p = S.M.parts.find((q) => q.id === d.id); if (!p || p.bn) { knobDrag = null; return; }
    d.moved = true; down = null;                                                    /* a drag is not a click: no step on release */
    const [wx, wy] = toWorld(e), [lx, ly] = toLocal(p, wx, wy);
    if (Math.hypot(lx, ly - DY) < 3) return;                                        /* too close to the centre: angle is undefined */
    const a = kAng(lx, ly); let da = a - d.a; da = ((da + 540) % 360) - 180; d.a = a;
    d.k = Math.max(INFO[MODES[0]].ang, Math.min(INFO[MODES[MODES.length - 1]].ang, d.k + da));
    let best = MODES[0], bd = 1e9;
    MODES.forEach((k) => { const dd = Math.abs(INFO[k].ang - d.k); if (dd < bd) { bd = dd; best = k; } });
    if (best !== modeOf(p)) setMode(p, best);
  }, true);
  addEventListener('pointerup', () => { knobDrag = null; }, true);
  addEventListener('pointercancel', () => { knobDrag = null; }, true);

  /* ---------- hand (finger) cursor over everything that can be clicked on the DMM: dial labels, knob, HOLD and light buttons ----------
     The part body has the "move" cursor, so the hand is forced with a class on the svg while the mouse is over a hot spot.
     The hot spots are exactly the ones the click handlers above use. */
  (function () {
    const svg = $id('svg');
    if (!svg) return;
    if (!document.getElementById('dmmHandCss')) {
      const st = document.createElement('style'); st.id = 'dmmHandCss';
      st.textContent = '#svg.dmm-hand,#svg.dmm-hand *{cursor:pointer!important}';
      document.head.appendChild(st);
    }
    let on = false;
    const set = (v) => { if (v !== on) { on = v; svg.classList.toggle('dmm-hand', v); } };
    svg.addEventListener('pointermove', (e) => {
      try {
        if (knobDrag) { set(true); return; }                                             /* turning the knob: keep the hand */
        if (e.buttons || e.shiftKey || e.altKey || S.tool !== 'select' || S.wire) { set(false); return; }
        const [wx, wy] = toWorld(e);
        if (pinAt(wx, wy, 7)) { set(false); return; }
        const p = partAt(wx, wy);
        if (!p || p.t !== 'DMM' || p.bn) { set(false); return; }
        const [lx, ly] = toLocal(p, wx, wy), m = 2.5;
        const hit = (B) => lx >= B.x - m && lx <= B.x + B.w + m && ly >= B.y - m && ly <= B.y + B.h + m;
        if (hit(BTN.light) || hit(BTN.hold)) { set(true); return; }                       /* HOLD / light buttons */
        if (Math.hypot(lx, ly - DY) <= 19) { set(true); return; }                         /* the knob */
        set(MODES.some((k) => { const a = INFO[k].ang * Math.PI / 180; return Math.hypot(lx - Math.sin(a) * 32, ly - (DY - Math.cos(a) * 32)) < 13; }));   /* a dial label */
      } catch (err) { set(false); }
    }, true);
    svg.addEventListener('pointerleave', () => set(false));
  })();

  /* ---------- inspector ---------- */
  const baseInspect = window.inspect;
  window.inspect = function () {
    baseInspect.apply(this, arguments);
    try {
      const ids = [...S.sel]; if (ids.length !== 1 || S.selW) return;
      const p = S.M.parts.find((q) => q.id === ids[0]); if (!p || p.t !== 'DMM') return;
      const P = $id('pProp'), head = P.querySelector('.ph'), m = modeOf(p);
      const fv = $id('fV'); if (fv) { fv.readOnly = true; if (fv.parentNode) fv.parentNode.firstChild.textContent = 'Internal element (set by the dial)'; }
      const h = `<div class="field">Dial position<select id="dmmMode">${MODES.map((k) => `<option value="${k}" ${k === m ? 'selected' : ''}>${INFO[k].lab}  ${INFO[k].name}</option>`).join('')}</select></div>
        <p class="hint">Red probe = pin 1 (+), black probe = COM. Click the dial on the canvas to turn it; click the blue button (sun) to switch the LCD backlight on / off. <b>V</b> positions put 10 MΩ across the probes (parallel, like a voltmeter); <b>Ω</b> applies a 0.4 V test voltage and reads R = 0.4 V / current: measure a resistor with the circuit <b>unpowered</b> (other sources falsify the reading; OL = open circuit or above 40 MΩ). <b>•)))</b> (wire test) applies 0.4 V and shows the resistance; at or below 30 Ω it <b>beeps</b> and the beep symbol lights up (probe a wire, a closed switch, a fuse). <b>▷|</b> (diode test) pushes 1 mA out of the red probe: red on the anode, black on the cathode shows the forward voltage (about 0.6 V for silicon, 1.6 - 3 V for an LED), reversed or open shows OL. <b>A</b> positions are a 0 V series element (in the path, like an ammeter). AC positions (V~ / A~) show the wave sample by sample (positive, 0, negative: sine, square, triangle, sawtooth, noise) with the true RMS next to the RMS tag; choose <i>RMS value</i> below for a steady reading. OL = over-range (above 1000 V, 10 A or 40 MΩ); at 100 A the DMM shows SHORT, short-circuits and burns. The DMM short-circuits and burns at 100 A.</p>`;
      const acSel = INFO[m].ac ? `<div class="field">AC display<select id="dmmAcView"><option value="live" ${ACVIEW === 'live' ? 'selected' : ''}>Live wave (+ / -)</option><option value="rms" ${ACVIEW === 'rms' ? 'selected' : ''}>RMS value (steady)</option></select></div>` : '';
      const spSel = INFO[m].ac ? `<div class="field">AC digits speed<select id="dmmAcSpeed"><option value="slow" ${AC_NAME === 'slow' ? 'selected' : ''}>Slow (every 0.4 s)</option><option value="medium" ${AC_NAME === 'medium' ? 'selected' : ''}>Medium (every 0.2 s)</option><option value="fast" ${AC_NAME === 'fast' ? 'selected' : ''}>Fast (30 per second)</option></select></div>` : '';
      if (head) head.insertAdjacentHTML('afterend', h + acSel + spSel);
    } catch (e) { /* inspector extras are optional */ }
  };
  $id('pProp').addEventListener('change', (e) => {
    if (e.target.id === 'dmmAcView') { setAcView(e.target.value); return; }
    if (e.target.id === 'dmmAcSpeed') { setAcSpeed(e.target.value); return; }
    if (e.target.id !== 'dmmMode') return;
    const p = S.M.parts.find((q) => S.sel.has(q.id)); if (p && p.t === 'DMM') setMode(p, e.target.value);
  });

  defs();
  window.DMM = { modes: MODES, info: INFO, mode: modeOf, format, setMode, draw: drawDMM, setRange, maxA, acLive, setAcView, acView: () => ACVIEW, get range() { return RANGE; },
    setAcSpeed, acMs, setBeep, beepOhm, beeping, diode: (p, v) => format('di', v, false, p), setBeepOhm: (r) => { if (r > 0) BEEP_OHM = r; }, rInt: R_INT, rOhm, beepOff };
})();
