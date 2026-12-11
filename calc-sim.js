/* calc-sim.js — sample SPICE circuit for every calculator in calc-data.js.
   window.CALC_NET(id, v, r)   returns the netlist text for calculator `id`
                               v = the input values (numbers, SI), r = the computed results.
   window.CALC_PARTS(id)       returns the parts that circuit MUST contain, e.g. [{t:'LED',n:1},{t:'R',n:1}]
   window.CALC_PART_LABEL      readable names of the part codes (R, C, L, LED, ZEN, QN, OA, NE555 ...)

   Rules every sample circuit follows (so it never burns or "short circuits" in the simulator):
     - the part the calculator is about is always in the circuit (LED calculator -> real LED, potentiometer calculator -> real
       potentiometer, transformer -> transformer, relay -> relay ...), with values taken from the calculator inputs / results;
     - every loop has a resistance or load (no source across a wire, no two sources in a loop, no inductor straight across a DC source);
     - ratings are written on the parts: LED imax=, bulb Vmax= / Pmax=, capacitor Vmax= / fmax=, inductor fmin=;
     - electrolytic capacitors (>= 4.7 uF) are drawn with the + pin (first node) on the higher voltage;
     - no source has to deliver 20 A or more; no inductor carries > 1 A at DC or at a reactance <= 2 ohm.
   calc.js sends the text to the embedded simulator (simulator/ngspice.js loadText) every time the calculator updates. */
(function (g) {
  'use strict';
  var VT = 0.025865, SQ2 = Math.SQRT2;

  /* number -> SPICE text with an SI suffix (4700 -> 4.7k, 1e-7 -> 100n) */
  function n(x) {
    x = Number(x);
    if (!isFinite(x)) return '1';
    if (x === 0) return '0';
    var a = Math.abs(x), s = [[1e12, 't'], [1e9, 'g'], [1e6, 'meg'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'u'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']], i, c = s[s.length - 1];
    for (i = 0; i < s.length; i++) if (a >= s[i][0] * 0.9999999) { c = s[i]; break; }
    return Number((x / c[0]).toPrecision(5)) + c[1];
  }
  function cl(x, lo, hi) { x = Number(x); if (!isFinite(x)) return lo; return Math.min(hi, Math.max(lo, x)); }
  function pos(x, d) { x = Number(x); return (isFinite(x) && x > 0) ? x : d; }
  function end(a) { return a.filter(function (x) { return x !== null && x !== undefined && x !== false; }).join('\n') + '\n.end'; }
  /* "value at time t" calculators (RC / RL charge and decay ...): the line  * @at <seconds>  tells the simulator's DMMs to show the
     transient at that moment (simulator/live-effects.js), so a DMM reads the same number as the calculator, like a meter read at time t.
     The .tran window is stretched when t is later than the default 5 time constants. */
  function at(t) { if (t === null || t === undefined || t === '') return null; t = Number(t); return (isFinite(t) && t >= 0) ? '* @at ' + n(t) : null; }
  function span(tau, t) { var T = 5 * tau; t = Number(t); if (isFinite(t) && t > 0 && tau > 0) T = Math.max(T, Math.min(1.1 * t, 20 * tau)); return T; }
  function tr(T, step) { if (typeof T === 'string') T = sv(T); if (typeof step === 'string') step = sv(step); return '.tran ' + n(step || T / 400) + ' ' + n(T); }
  function dc(src, top, steps) { top = Math.abs(Number(top)); if (!(top > 0)) top = 1; return '.dc ' + src + ' 0 ' + n(top) + ' ' + n(top / (steps || 12)); }
  function acRange(f1, f2) { f1 = pos(f1, 1000); f2 = pos(f2, f1 * 10); return '.ac dec 50 ' + n(f1) + ' ' + n(f2); }
  function acAround(f0, f) { var a = pos(f0, 1000), b = pos(f, a), lo = Math.min(a, b), hi = Math.max(a, b); return acRange(Math.max(lo / 100, 0.01), hi * 100); }
  /* AC / switching circuits: run until the start-up transient has died away, then a whole number of cycles. The line  * @from t0
     tells the simulator's DMMs (simulator/live-effects.js) to read only that steady part (DC average / AC RMS), like a meter that has
     settled, so they show the same number as the calculator.  settle = slowest time constant of the circuit (s), cyc = cycles to read. */
  function steady(f, settle, cyc, ppc) {
    f = pos(f, 50); var P = 1 / f, K = Math.max(1, Math.min(200, Math.ceil(8 * Math.max(0, Number(settle) || 0) / P))), N = K + (cyc || 4);
    return ['.tran ' + n(P / (ppc || 200)) + ' ' + n(N * P), '* @from ' + n(K * P)];
  }
  /* near-ideal rectifier diode (a few mV forward drop, 1 uA leakage): the calculator's diode drop is then written as a resistor */
  var DI = '.model DI D(Is=1u N=0.02)';
  function per(f, cyc) { return n(cyc / Math.max(f, 1e-3)); }
  function sin(vpk, f, off) { return 'SIN(' + n(off || 0) + ' ' + n(vpk) + ' ' + n(f) + ')'; }

  /* ---------- semiconductor models that reproduce the calculator numbers ---------- */
  function dmod(name, Vf, If, N) { N = N || 1; Vf = pos(Vf, 0.7); If = pos(If, 1e-3); return '.model ' + name + ' D(Is=' + (If * Math.exp(-Vf / (N * VT))).toExponential(3) + ' N=' + N + ')'; }
  function ledname(Vf) { return Vf >= 2.7 ? 'WHITE_LED' : Vf >= 2.2 ? 'GREEN_LED' : Vf >= 1.9 ? 'YELLOW_LED' : 'RED_LED'; }
  function ledmod(Vf, If) { return dmod(ledname(Vf), Vf, If, 2); }
  function qmod(name, beta, Vbe, Ic) { Vbe = pos(Vbe, 0.7); Ic = pos(Ic, 1e-3); return '.model ' + name + ' NPN(Is=' + (Ic * Math.exp(-Vbe / VT)).toExponential(3) + ' Bf=' + n(pos(beta, 100)) + ')'; }
  var DX = '.model DX D(Is=1e-14 N=1)';

  /* ---------- parts written with their ratings ---------- */
  var VSTD = [16, 25, 35, 50, 63, 100, 160, 250, 400, 450, 630, 1000];
  function vrate(vpk) { vpk = Math.abs(vpk) * 1.25; for (var i = 0; i < VSTD.length; i++) if (VSTD[i] >= vpk) return VSTD[i]; return Math.ceil(vpk); }
  /* capacitor: o.vpk = highest voltage on it, o.f = fastest source frequency, o.ic = initial voltage */
  function CAP(name, a, b, C, o) {
    o = o || {}; var s = name + ' ' + a + ' ' + b + ' ' + n(C);
    if (o.ic !== undefined) s += ' IC=' + n(o.ic);
    if (o.vpk && vrate(o.vpk) > 50) s += ' Vmax=' + vrate(o.vpk);
    if (o.f && o.f > 9e4) s += ' fmax=' + n(o.f * 3);
    return s;
  }
  /* inductor: fmin lowers the "too slow AC source" limit so slow pulses never burn it */
  function IND(name, a, b, L, o) { o = o || {}; return name + ' ' + a + ' ' + b + ' ' + n(L) + (o.ic !== undefined ? ' IC=' + n(o.ic) : '') + ' fmin=1m'; }
  /* lamp: rated above the peak voltage / power it really sees */
  function BULB(name, a, b, R, vpk) { R = pos(R, 10); vpk = pos(vpk, 12); return name + ' ' + a + ' ' + b + ' ' + n(R) + ' Vmax=' + n(Math.ceil(vpk * 106) / 100) + ' Pmax=' + n(Math.ceil(vpk * vpk / R * 115) / 100); }
  /* LED: the current limit follows the calculator current (15 - 30 mA is what the simulator allows) */
  function LEDP(name, a, b, Vf, If) { return name + ' ' + a + ' ' + b + ' ' + ledname(Vf) + ' imax=' + n(cl(If * 1.15, 0.02, 0.03)); }
  /* an electrolytic capacitor (>= 4.7 uF) must keep its + pin positive: AC circuits give it a DC bias */
  function polBias(C, vpk) { return C >= 4.7e-6 ? vpk + 1 : 0; }
  /* potentiometer subcircuit name: POT_10K_250 = 10 kohm, knob at 25.0 % */
  function potName(R, tenths) {
    var m, u; R = pos(R, 1e4);
    if (R >= 1e6) { m = R / 1e6; u = 'MEG'; } else if (R >= 1e3) { m = R / 1e3; u = 'K'; } else { m = R; u = ''; }
    return 'POT_' + String(Number(m.toPrecision(3))).replace('.', 'P') + u + '_' + Math.round(cl(tenths, 0, 1000));
  }
  /* transformer: the simulator has these ratios (primary:secondary) */
  var XR = [[1, 1], [1, 2], [2, 1], [5, 1], [10, 1], [20, 1]];
  function xratio(r) { var best = XR[0], bd = 1e9; XR.forEach(function (q) { var d = Math.abs(Math.log(q[0] / q[1]) - Math.log(pos(r, 1))); if (d < bd) { bd = d; best = q; } }); return best; }

  var B = {};

  /* ---------- "Add more" calculators (series / parallel resistors, capacitors, inductors) ----------
     The calculator can hold 2 … 10 parts: the values arrive as R1 … Rn (or C1 … Cn, L1 … Ln). */
  var LET = 'abcdefghijklmnopqrstuvwxyz';
  function comps(v, P) { var a = [], i = 1; v = v || {}; while (v[P + i] !== undefined && i <= 10) { a.push(v[P + i]); i++; } return a; }
  function cnt(v, P) { v = v || {}; var i = 0; while (v[P + (i + 1)] !== undefined && i < 10) i++; return i >= 2 ? i : 3; }
  /* chain of nodes: first, a, b, c ... ground (n parts need n + 1 nodes) */
  function chain(n, first) { var a = first ? [first] : [], i; for (i = 0; a.length < n; i++) a.push(LET.charAt(i)); a.push('0'); return a; }
  function seq(P, N) { var a = [], i; for (i = 1; i <= N; i++) a.push(P + i); return a; }
  function minOf(a) { return Math.min.apply(null, a); }

  /* ======================================================= 1. DC circuits ======================================================= */
  B.ohm = function (v) { return end(['* Ohm\'s law: one resistor across a DC source', 'V1 in 0 DC ' + n(v.V), 'R1 in 0 ' + n(v.R), '.op', dc('V1', v.V)]); };
  B.series = function (v) {
    var R = comps(v, 'R'), N = R.length, nd = chain(N, 'in'), a = ['* ' + N + ' resistors in series: one loop current', 'V1 in 0 DC ' + n(v.V)], i;
    for (i = 1; i <= N; i++) a.push('R' + i + ' ' + nd[i - 1] + ' ' + nd[i] + ' ' + n(R[i - 1]));
    a.push('* @out ' + nd[N - 1], '.op', dc('V1', v.V)); return end(a);
  };
  B.parallel = function (v) {
    var R = comps(v, 'R'), N = R.length, a = ['* ' + N + ' resistors in parallel: same voltage, currents add', 'V1 in 0 DC ' + n(v.V)], i;
    for (i = 1; i <= N; i++) a.push('R' + i + ' in 0 ' + n(R[i - 1]));
    a.push('* @out in', '* @load R1', '.op', dc('V1', v.V)); return end(a);
  };
  B.divider = function (v) { return end(['* Voltage divider', 'V1 in 0 DC ' + n(v.Vin), 'R1 in out ' + n(v.R1), 'R2 out 0 ' + n(v.R2), '* @out out', '.op', dc('V1', v.Vin)]); };
  B.loadeddiv = function (v) { return end(['* Divider with a load resistor RL on the output', 'V1 in 0 DC ' + n(v.Vin), 'R1 in out ' + n(v.R1), 'R2 out 0 ' + n(v.R2), 'RL out 0 ' + n(v.RL), '* @out out', '* @load RL', '.op', dc('V1', v.Vin)]); };
  B.idiv = function (v) { return end(['* Current divider: a current source feeds two resistors', 'I1 0 a DC ' + n(v.It), 'R1 a 0 ' + n(v.R1), 'R2 a 0 ' + n(v.R2), '* @out a', '* @load R1', '.op', dc('I1', v.It, 10)]); };
  B.wheat = function (v) { return end(['* Wheatstone bridge: R1 over R2 on the left, R3 over R4 on the right', 'V1 top 0 DC ' + n(v.Vs), 'R1 top a ' + n(v.R1), 'R2 a 0 ' + n(v.R2), 'R3 top b ' + n(v.R3), 'R4 b 0 ' + n(v.R4), '* @out a', '* @load R2', '.op', dc('V1', v.Vs, 10)]); };
  B.thev = function (v, r) {
    var Rth = pos(r.Rth, 500), Vth = pos(r.Vth, 1);
    return end(['* Thevenin: source + R1, R2 network feeding the load RL (measure the open-circuit and load voltage)', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R1), 'R2 out 0 ' + n(v.R2), 'RL out 0 ' + n(v.RL), '* @out out', '* @load RL', '.op', dc('V1', v.Vs)]);
  };
  B.mpt = function (v, r) { var RL = pos(r.RL, v.Rth); return end(['* Maximum power transfer: load RL = source resistance Rth', 'Vth src 0 DC ' + n(v.Vth), 'Rth src out ' + n(v.Rth), 'RL out 0 ' + n(RL), '* @out out', '* @load RL', '.op', dc('Vth', v.Vth)]); };
  B.nodal = function (v) { return end(['* Two sources feeding node n through R1 and R2, R3 to ground', 'V1 a 0 DC ' + n(v.V1), 'V2 b 0 DC ' + n(v.V2), 'R1 a n ' + n(v.R1), 'R2 b n ' + n(v.R2), 'R3 n 0 ' + n(v.R3), '* @out n', '* @load R3', '.op', dc('V1', v.V1)]); };
  B.battery = function (v, r) { var ri = pos(r.r, 0.1), RL = pos(v.Vl / v.Il, 10); return end(['* Battery = ideal source Voc + internal resistance, feeding a load', 'Vb in 0 DC ' + n(v.Voc), 'Rint in out ' + n(ri), 'RL out 0 ' + n(RL), '* @out out', '* @load RL', '.op', dc('Vb', v.Voc)]); };
  B.wire = function (v, r) { var Rw = pos(r.R, 0.01), RL = Math.max(v.Vs / pos(v.I, 1) - Rw, 0.05 * v.Vs / pos(v.I, 1)); return end(['* Cable (round-trip resistance Rcable) feeding a load', 'V1 in 0 DC ' + n(v.Vs), 'Rcable in load ' + n(Rw), 'RL load 0 ' + n(RL), '* @out load', '* @load RL', '.op', dc('V1', v.Vs)]); };
  B.r2r = function (v) {
    var b = function (x) { return x >= 0.5 ? v.Vref : 0; };
    return end(['* R-2R ladder DAC, 3 bit (bit sources: Vb2 = MSB)', 'Vb2 b2 0 DC ' + n(b(v.D2)), 'Vb1 b1 0 DC ' + n(b(v.D1)), 'Vb0 b0 0 DC ' + n(b(v.D0)), 'R2b b2 n2 2k', 'R1b b1 n1 2k', 'R0b b0 n0 2k', 'Rt n0 0 2k', 'Ra n0 n1 1k', 'Rb n1 n2 1k', 'RLd n2 0 100meg', '* @out n2', '* @load RLd', '.op']);
  };
  B.deltawye = function (v, r) {
    return end(['* Delta network feeding two load resistors (compare with the Wye values from the calculator)', 'V1 a 0 DC 10', 'Rab a b ' + n(v.Rab), 'Rbc b c ' + n(v.Rbc), 'Rca c a ' + n(v.Rca), 'RL1 b 0 2.2k', 'RL2 c 0 2.2k', '* @out b', '* @load RL1', '.op', dc('V1', 10, 10)]);
  };
  B.energy = function (v) { var P = pos(v.P, 100), R = 230 * 230 / P; return end(['* Appliance of ' + n(P) + ' W (a lamp) on 230 V / 50 Hz mains', 'V1 in 0 ' + sin(230 * SQ2, 50) + ' AC 230', BULB('RBULB1', 'in', '0', R, 230 * SQ2), '* @out in', '* @load RBULB1', '.tran 0.2m 60m']); };

  /* ======================================================= 2. LED, Zener, diode ======================================================= */
  B.led = function (v, r) { var R = pos(r.Rs || r.R, 330); return end(['* LED with its series resistor (standard E12 value)', 'Vs in 0 DC ' + n(v.Vs), 'R1 in a ' + n(R), LEDP('D1', 'a', '0', v.Vf, v.If), ledmod(v.Vf, v.If), '* @out a', '* @load R1', '.op', dc('Vs', v.Vs, 25)]); };
  B.ledser = function (v, r) {
    var N = cl(Math.round(v.N), 1, 5), R = pos(r.R, 100), a = ['* ' + N + ' LEDs in series share one resistor', 'Vs in 0 DC ' + n(v.Vs), 'R1 in n1 ' + n(R)], i;
    for (i = 1; i <= N; i++) a.push(LEDP('D' + i, 'n' + i, i === N ? '0' : 'n' + (i + 1), v.Vf, v.If));
    a.push(ledmod(v.Vf, v.If), '* @out n1', '* @load R1', '.op'); return end(a);
  };
  B.ledpar = function (v, r) {
    var N = cl(Math.round(v.N), 1, 6), R = pos(r.R, 100), a = ['* ' + N + ' LEDs in parallel, one resistor for each LED', 'Vs in 0 DC ' + n(v.Vs)], i;
    for (i = 1; i <= N; i++) a.push('R' + i + ' in a' + i + ' ' + n(R), LEDP('D' + i, 'a' + i, '0', v.Vf, v.If));
    a.push(ledmod(v.Vf, v.If), '* @out a1', '* @load R1', '.op'); return end(a);
  };
  B.zener = function (v) { var Iz = Math.max((v.Vin - v.Vz) / pos(v.Rs, 220) - v.Vz / pos(v.RL, 1000), 1e-6); return end(['* Zener shunt regulator (zener model: exactly Vz at the working current)', 'Vin in 0 DC ' + n(v.Vin), 'Rs in out ' + n(v.Rs), 'DZ1 0 out ZD', 'RL out 0 ' + n(v.RL), '.model ZD D(Is=1n N=1 Bv=' + n(v.Vz) + ' Ibv=' + n(Iz) + ')', '* @out out', '* @load RL', '.op', dc('Vin', v.Vin, 40)]); };
  B.zenrs = function (v, r) {
    var Rs = pos(r.Rs, 220), RL = v.ILmin > 0 ? v.Vz / v.ILmin : 100e6, Iz = Math.max(pos(r.Izmax, 1e-3), 1e-6);
    return end(['* Zener regulator with the designed Rs, worst case for the zener: highest input, smallest load (RL draws ILmin; no load = 100 Mohm)', 'Vin in 0 DC ' + n(v.Vmax), 'Rs in out ' + n(Rs), 'DZ1 0 out ZD', 'RL out 0 ' + n(RL), '.model ZD D(Is=1n N=1 Bv=' + n(v.Vz) + ' Ibv=' + n(Iz) + ')', '* @out out', '* @load RL', '.op', dc('Vin', v.Vmax, 40)]);
  };
  B.drop = function (v, r) { var Rl = pos(v.Vl / v.Il, 90); return end(['* Series dropping resistor Rd for a ' + n(v.Vl) + ' V lamp', 'Vs in 0 DC ' + n(v.Vs), 'Rd in lamp ' + n(pos(r.R, 30)), BULB('RBULB1', 'lamp', '0', Rl, v.Vl), '* @out lamp', '* @load RBULB1', '.op', dc('Vs', v.Vs)]); };
  B.pot = function (v) {
    var x = cl(v.x / 100, 0, 1);
    return end(['* Potentiometer divider (knob at ' + n(x * 100) + ' %: wiper voltage = Vin x knob, less loading by RL). Turn the knob with the mouse wheel.', 'V1 in 0 DC ' + n(v.Vin), 'XRV1 0 out in ' + potName(v.Rp, x * 1000), 'RL out 0 ' + n(v.RL), '* @out out', '* @load RL', '.op', dc('V1', v.Vin)]);
  };
  B.diodeP = function (v) { var Vf = pos(v.Vf, 0.7), If = pos(v.If, 1), Vs = Math.max(5, 3 * Vf); return end(['* Power diode carrying If = ' + n(If) + ' A at Vf = ' + n(Vf) + ' V', 'V1 in 0 DC ' + n(Vs), 'R1 in a ' + n((Vs - Vf) / If), 'D1 a 0 DPWR', dmod('DPWR', Vf, If, 1), '* @out a', '* @load R1', '.op', dc('V1', Vs, 25)]); };

  /* ======================================================= 3. Capacitors & inductors ======================================================= */
  B.capser = function (v, r) {
    var C = comps(v, 'C'), N = C.length, nd = chain(N), Ct = pos(r.Ct, 6e-6), T = 10 * 100 * Ct, o = { ic: 0, vpk: v.V }, k = 1e6 * minOf(C), i;
    /* balancing resistors Rb = k / C (the same time constant on every capacitor): they keep every node defined and share the voltage exactly like
       the capacitors (Q / C), so the DMMs read the calculator split; they read at the end of the charge (t = 10 time constants) */
    var a = ['* ' + N + ' capacitors in series charged from a DC source (balancing resistors Rb = k / C share the voltage like the capacitors)', 'V1 in 0 DC ' + n(v.V), 'Rs in a 100'];
    for (i = 1; i <= N; i++) a.push(CAP('C' + i, nd[i - 1], nd[i], C[i - 1], o));
    for (i = 1; i <= N; i++) a.push('Rb' + i + ' ' + nd[i - 1] + ' ' + nd[i] + ' ' + n(k / C[i - 1]));
    a.push('* @out ' + nd[N - 1], '* @load Rs', at(T), tr(T) + ' uic'); return end(a);
  };
  B.cappar = function (v, r) {
    var C = comps(v, 'C'), N = C.length, Ct = pos(r.Ct, 8e-5), T = 5 * 100 * Ct, o = { ic: 0, vpk: v.V }, i;
    var a = ['* ' + N + ' capacitors in parallel charged from a DC source', 'V1 in 0 DC ' + n(v.V), 'Rs in a 100'];
    for (i = 1; i <= N; i++) a.push(CAP('C' + i, 'a', '0', C[i - 1], o));
    a.push('* @out a', '* @load Rs', tr(T) + ' uic'); return end(a);
  };
  B.capQ = function (v) { var T = 5 * 100 * v.C; return end(['* Capacitor charged to V through 100 ohm', 'V1 in 0 DC ' + n(v.V), 'R1 in a 100', CAP('C1', 'a', '0', v.C, { ic: 0, vpk: v.V }), '* @out a', '* @load R1', tr(T) + ' uic']); };
  B.capdiel = function (v, r) {
    var C = pos(r.C, 1e-9), R = 1000, T = 5 * R * C;
    return end(['* Parallel-plate capacitor (C from the plate geometry) charged by a pulse', 'V1 in 0 PULSE(0 5 0 1n 1n ' + n(T) + ' ' + n(2 * T) + ')', 'R1 in a ' + n(R), CAP('C1', 'a', '0', C, { vpk: 5, f: 1 / (2 * T) }), '* @out a', '* @load R1', tr(2 * T)]);
  };
  B.indser = function (v, r) {
    var L = comps(v, 'L'), N = L.length, nd = chain(N), Lt = pos(r.Lt, 0.079), R = 10, I = Math.min(pos(v.I, 0.5), 0.9), T = 5 * Lt / R, i;
    var a = ['* ' + N + ' inductors in series, current ' + n(I) + ' A (kept below 1 A so no inductor is overloaded)', 'V1 in 0 PULSE(0 ' + n(I * R) + ' 0 1n 1n ' + n(T) + ' ' + n(2 * T) + ')', 'R1 in a ' + n(R)];
    for (i = 1; i <= N; i++) a.push(IND('L' + i, nd[i - 1], nd[i], L[i - 1]));
    a.push('* @out a', '* @load R1', tr(2 * T)); return end(a);
  };
  B.indpar = function (v, r) {
    var L = comps(v, 'L'), N = L.length, Leq = pos(r.Lt, 6e-3), dI = pos(v.dI, 1000), Ipk = 0.9, T = Ipk / dI, i;
    var a = ['* ' + N + ' inductors in parallel fed by a current ramp of ' + n(dI) + ' A/s: voltage = Leq x dI/dt (coil resistance 0.1 ohm each)', 'I1 0 a PWL(0 0 ' + n(T) + ' ' + n(Ipk) + ' ' + n(T * 1.5) + ' ' + n(Ipk) + ')'];
    for (i = 1; i <= N; i++) a.push(IND('L' + i, 'a', 'l' + i, L[i - 1]), 'Rl' + i + ' l' + i + ' 0 0.1');
    a.push('* @out a', '* @load Rl1', '* the DMMs read while the current is still rising (t = ' + n(T / 10) + ' s): V = Leq x dI/dt', at(T / 10), tr(T * 1.5)); return end(a);
  };
  B.indE = function (v) {
    var R = 10, L = pos(v.L, 0.1), T = 5 * L / R;
    return end(['* Inductor energised to ' + n(v.I) + ' A through a resistor (pulse source, so the inductor is never a DC short)', 'V1 in 0 PULSE(0 ' + n(v.I * R) + ' 0 1n 1n ' + n(T) + ' ' + n(2 * T) + ')', 'R1 in a ' + n(R), IND('L1', 'a', '0', L), '* @out a', '* @load R1', tr(2 * T)]);
  };
  B.indcoil = function (v, r) {
    var L = pos(r.L, 1e-3), R = 100, T = 5 * L / R;
    return end(['* Solenoid (L from its geometry) with 100 ohm winding / series resistance on a pulse', 'V1 in 0 PULSE(0 5 0 1n 1n ' + n(T) + ' ' + n(2 * T) + ')', 'R1 in a ' + n(R), IND('L1', 'a', '0', L), '* @out a', '* @load R1', tr(2 * T)]);
  };

  /* ======================================================= 4. RC & RL transient ======================================================= */
  B.rcchg = function (v) { var T = span(v.R * v.C, v.t); return end(['* RC charging (the DMMs read the circuit at t = ' + n(v.t) + ' s, like the calculator)', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R), CAP('C1', 'out', '0', v.C, { ic: 0, vpk: v.Vs }), '* @out out', '* @load R1', at(v.t), tr(T) + ' uic']); };
  B.rcdis = function (v) { var T = span(v.R * v.C, v.t); return end(['* RC discharging from V0 (the DMMs read the circuit at t = ' + n(v.t) + ' s, like the calculator)', 'R1 out 0 ' + n(v.R), CAP('C1', 'out', '0', v.C, { ic: v.V0, vpk: v.V0 }), '* @out out', '* @load R1', at(v.t), tr(T) + ' uic']); };
  B.rcdelay = function (v, r) {
    var tau = v.R * v.C, Vth = cl(v.Vth, 0.05, Math.max(v.Vs * 0.95, 0.06)), tw = -tau * Math.log(1 - Vth / v.Vs), T = span(tau, tw);   /* tw = the calculator's delay: the DMM reads the capacitor at that moment (= Vth) */
    return end(['* RC time delay: when the capacitor reaches Vth the switch S1 turns the LED on', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R), CAP('C1', 'out', '0', v.C, { ic: 0, vpk: v.Vs }), 'Vref ref 0 DC ' + n(Vth),
      'S1 in la out ref SWD', 'Rled la d ' + n(Math.max(100, (v.Vs - 2) / 0.01)), LEDP('D1', 'd', '0', 2, 0.01), ledmod(2, 0.01), '.model SWD SW(Vt=0 Vh=0.01 Ron=1 Roff=10meg)', '* @out out', '* @load R1', at(tw), tr(T) + ' uic']);
  };
  B.rctau = function (v) { var T = 10 * v.R * v.C; return end(['* RC square-wave response (tau = RC)', 'V1 in 0 PULSE(0 5 0 1n 1n ' + n(5 * v.R * v.C) + ' ' + n(10 * v.R * v.C) + ')', 'R1 in out ' + n(v.R), CAP('C1', 'out', '0', v.C, { vpk: 5, f: 1 / T }), '* @out out', '* @load R1', tr(T)]); };
  B.rlrise = function (v) { var I = v.Vs / v.R, T = span(v.L / v.R, v.t); return end(['* RL current rise' + (I > 1 ? ' (note: more than 1 A at DC overloads an inductor)' : '') + ' (the DMMs read the circuit at t = ' + n(v.t) + ' s, like the calculator)', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R), IND('L1', 'out', '0', v.L, { ic: 0 }), '* @out out', '* @load R1', at(v.t), tr(T) + ' uic']); };
  B.rldecay = function (v) { var T = span(v.L / v.R, v.t); return end(['* RL current decay from I0 (the inductor discharges through R; the DMMs read the circuit at t = ' + n(v.t) + ' s, like the calculator)', 'R1 out 0 ' + n(v.R), IND('L1', 'out', '0', v.L, { ic: v.I0 }), '* @out out', '* @load R1', at(v.t), tr(T) + ' uic']); };
  B.rltime = function (v) { var T = 5 * v.L / v.R; return end(['* RL: time to reach a current (plot i(L1))', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R), IND('L1', 'out', '0', v.L, { ic: 0 }), '* @out out', '* @load R1', tr(T) + ' uic']); };
  B.ccharge = function (v, r) {
    var T = pos(r.t, 1), RK = Math.min(1e6, 40 / Math.max(Math.abs(v.I), 1e-9)), tp = -RK * v.C * Math.log(1 - v.dV / (Math.abs(v.I) * RK)), ta = (isFinite(tp) && tp > 0) ? tp : null;
    /* the leak resistor makes the capacitor a little slower than the ideal C*dV/I, so the DMMs read it at the moment this circuit really reaches dV */
    return end(['* Constant-current capacitor charge (leak resistor keeps the DC operating point below the 50 V capacitor limit; the DMMs read when the capacitor reaches dV)', 'I1 0 a DC ' + n(v.I), CAP('C1', 'a', '0', v.C, { ic: 0, vpk: v.dV * 1.3 }), 'Rleak a 0 ' + n(RK), '* @out a', '* @load Rleak', at(ta), tr(Math.max(T * 1.2, ta ? 1.1 * ta : 0)) + ' uic']);
  };

  /* ======================================================= 5. AC circuits ======================================================= */
  B.xc = function (v, r) {
    var X = pos(r.Xc, 1000), vpk = v.V * SQ2, off = polBias(v.C, vpk);
    return end(['* Capacitive reactance: a capacitor on an AC source (small sense resistor)', 'V1 in 0 ' + sin(vpk, v.f, off) + ' AC ' + n(v.V), 'Rs in a ' + n(X / 1000), CAP('C1', 'a', '0', v.C, { vpk: vpk + off, f: v.f }), '* @out a', '* @load Rs', tr(per(v.f, 3))]);
  };
  B.xl = function (v, r) {
    var X = pos(r.XL, 100), vpk = v.V * SQ2;
    return end(['* Inductive reactance: an inductor on an AC source (small sense resistor)', 'V1 in 0 ' + sin(vpk, v.f) + ' AC ' + n(v.V), 'Rs in a ' + n(X / 1000), IND('L1', 'a', '0', v.L), '* @out a', '* @load Rs', tr(per(v.f, 3))]);
  };
  B.zrl = function (v) { var vpk = v.V * SQ2; return end(['* Series R-L', 'V1 in 0 ' + sin(vpk, v.f) + ' AC ' + n(v.V), 'R1 in a ' + n(v.R), IND('L1', 'a', '0', v.L), '* @out a', '* @load R1'].concat(steady(v.f, v.L / v.R, 4))); };
  B.zrc = function (v) { var vpk = v.V * SQ2, off = polBias(v.C, vpk); return end(['* Series R-C', 'V1 in 0 ' + sin(vpk, v.f, off) + ' AC ' + n(v.V), 'R1 in a ' + n(v.R), CAP('C1', 'a', '0', v.C, { vpk: vpk + off, f: v.f }), '* @out a', '* @load R1'].concat(steady(v.f, v.R * v.C, 4))); };
  B.zrlc = function (v, r) {
    var vpk = v.V * SQ2, off = polBias(v.C, vpk), Q = Math.max(2, pos(r.Q, 1));
    return end(['* Series R-L-C', 'V1 in 0 ' + sin(vpk, v.f, off) + ' AC ' + n(v.V), 'R1 in a ' + n(v.R), IND('L1', 'a', 'b', v.L), CAP('C1', 'b', '0', v.C, { vpk: (vpk + off) * Q, f: v.f }), '* @out b', '* @load R1', acAround(pos(r.f0, v.f), v.f)].concat(steady(v.f, Math.max(2 * v.L / v.R, v.R * v.C), 4)));
  };
  B.prlc = function (v, r) {
    var vpk = v.V * SQ2, XL = pos(2 * Math.PI * v.f * v.L, 10), Rc = XL * 0.0001, i0 = -vpk * XL / (Rc * Rc + XL * XL);   /* i0 = steady-state coil current at t = 0 */
    var tr0 = steady(v.f, 0, 4); tr0[0] += ' uic';
    return end(['* Parallel R-L-C (coil resistance 0.01 % of its reactance; the coil starts at its steady-state current, so there is no slow start-up offset)', 'V1 in 0 ' + sin(vpk, v.f) + ' AC ' + n(v.V), 'R1 in 0 ' + n(v.R), IND('L1', 'in', 'l1', v.L, { ic: i0 }), 'Rcoil l1 0 ' + n(Rc), CAP('C1', 'in', '0', v.C, { ic: 0, vpk: vpk, f: v.f }), '* @out in', '* @load R1'].concat(tr0));
  };
  B.acpower = function (v) {
    var Z = v.V / pos(v.I, 1), pf = cl(v.pf, 0.05, 1), phi = Math.acos(pf), R = Z * Math.cos(phi), X = Z * Math.sin(phi);
    return end(['* Load with power factor ' + n(pf) + ' (resistor + inductor in series) on 50 Hz', 'V1 in 0 ' + sin(v.V * SQ2, 50) + ' AC ' + n(v.V), 'R1 in a ' + n(R), IND('L1', 'a', '0', Math.max(X, 1e-3) / (2 * Math.PI * 50)), '* @out a', '* @load R1', '.tran 0.2m 60m']);
  };
  B.pfc = function (v, r) {
    /* a scaled-down copy keeps the correction capacitor below 4.7 uF (a film capacitor) - the power factors are identical */
    /* the real load and the real capacitor: CNPcorr is a non-polarised (motor-run / PFC film) capacitor, so it may be large on AC */
    var C = pos(r.C, 8e-5), P = pos(v.P, 1), Z = v.V * v.V * cl(v.pf1, 0.05, 1) / P, pf1 = cl(v.pf1, 0.05, 1), phi = Math.acos(pf1), R = Z * Math.cos(phi), X = Z * Math.sin(phi), w = 2 * Math.PI * v.f, Vp = v.V * SQ2, Lx = Math.max(X, 1e-3) / w;
    return end(['* Inductive load (' + n(P) + ' W, pf ' + n(pf1) + ') + non-polarised correction capacitor CNPcorr, switched by RSW1 (a real 10 A DMM shows OL above 10 A: use the extended range)', 'V1 in 0 ' + sin(Vp, v.f) + ' AC ' + n(v.V), 'R1 in a ' + n(R), IND('L1', 'a', '0', Lx), 'RSW1 in cc 1m', CAP('CNPcorr', 'cc', '0', C, { vpk: Vp, f: v.f }), '* @out in', '* @load R1'].concat(steady(v.f, Lx / R, 4)));
  };
  B.rms = function (v) { var R = pos(v.R, 1000); return end(['* Sine wave, peak ' + n(v.Vp) + ' across a ' + n(R) + ' ohm load (never a short circuit)', 'V1 in 0 ' + sin(v.Vp, 50) + ' AC ' + n(v.Vp / SQ2), 'R1 in 0 ' + n(R), '* @out in', '* @load R1', '.tran 0.1m 60m']); };
  B.xfmr = function (v) {
    var q = xratio(v.Np / pos(v.Ns, 1)), Vsec = v.Vp * q[1] / q[0], RL = pos(0.991 * Vsec / pos(v.Is, 1), 10), Lp = q[0] / q[1] >= 5 ? 20 : 2, Cm = 1 / (Math.pow(2 * Math.PI * 50, 2) * Lp);
    return end(['* Transformer ' + q[0] + ':' + q[1] + ' (the nearest ratio the simulator has to ' + n(v.Np) + ':' + n(v.Ns) + ' turns) with a load drawing ' + n(v.Is) + ' A (RL allows for the 0.9 % the real windings lose)', 'V1 in 0 ' + sin(v.Vp * SQ2, 50) + ' AC ' + n(v.Vp), 'XT1 in 0 out 0 XFMR_' + q[0] + 'TO' + q[1],
      '* Cm resonates with the primary inductance at 50 Hz: it supplies the magnetising current, so the primary DMM reads Is / n like an ideal transformer', CAP('Cm', 'in', '0', Cm, { vpk: v.Vp * SQ2, f: 50 }), 'RL out 0 ' + n(RL), '* @out out', '* @load RL'].concat(steady(50, 0, 4)));
  };
  B.capdiv = function (v) {
    var m = Math.max(v.C1, v.C2), s = m < 4.69e-6 ? 1 : Math.pow(10, -Math.ceil(Math.log(m / 4.69e-6) / Math.LN10)), vpk = v.Vin * SQ2;
    return end(['* Capacitive divider' + (s < 1 ? ' (both capacitors scaled by ' + n(s) + ' so they are film capacitors: the ratio is identical)' : ''), 'V1 in 0 ' + sin(vpk, 1000) + ' AC ' + n(v.Vin), CAP('C1', 'in', 'out', v.C1 * s, { vpk: vpk, f: 1000 }), CAP('C2', 'out', '0', v.C2 * s, { vpk: vpk, f: 1000 }), 'Rb out 0 10meg', '* @out out', '* @load Rb', '.tran 20u 3m']);
  };
  B.freqper = function (v) { return end(['* Sine wave at ' + n(v.f) + ' Hz across a resistor', 'V1 in 0 ' + sin(5, v.f) + ' AC 3.5355', 'R1 in 0 1k', '* @out in', '* @load R1', tr(per(v.f, 3))]); };
  B.threeph = function (v) {
    var Vph = v.VL / Math.sqrt(3), Vp = Vph * SQ2, Z = pos(Vph / pos(v.IL, 1), 10), pf = cl(v.pf, 0.05, 1), phi = Math.acos(pf), R = Z * pf, X = Z * Math.sin(phi), L = Math.max(X, 1e-3) / (2 * Math.PI * 50);
    return end(['* Three-phase star load, VL = ' + n(v.VL) + ' V, each phase R + L (pf ' + n(pf) + ')', 'Va a 0 SIN(0 ' + n(Vp) + ' 50 0 0 0)', 'Vb b 0 SIN(0 ' + n(Vp) + ' 50 0 0 -120)', 'Vc c 0 SIN(0 ' + n(Vp) + ' 50 0 0 -240)',
      'Ra a ax ' + n(R), IND('La', 'ax', 'nn', L), 'Rb b bx ' + n(R), IND('Lb', 'bx', 'nn', L), 'Rc c cx ' + n(R), IND('Lc', 'cx', 'nn', L), 'Rn nn 0 1meg', '* @out nn', '* @load Ra', '.tran 0.2m 60m']);
  };

  /* ======================================================= 6. Filters & resonance ======================================================= */
  B.rclp = function (v, r) {
    var fc = pos(r.fc, 1000), vpk = v.Vin * SQ2, off = polBias(v.C, vpk);
    return end(['* RC low-pass', 'V1 in 0 ' + sin(vpk, v.f, off) + ' AC ' + n(v.Vin), 'R1 in out ' + n(v.R), CAP('C1', 'out', '0', v.C, { vpk: vpk + off, f: v.f }), '* @out out', '* @load R1', acAround(fc, v.f)].concat(steady(v.f, v.R * v.C, 4)));
  };
  B.rchp = function (v, r) {
    var fc = pos(r.fc, 1000), vpk = v.Vin * SQ2, off = polBias(v.C, vpk);
    return end(['* RC high-pass', 'V1 in 0 ' + sin(vpk, v.f, off) + ' AC ' + n(v.Vin), CAP('C1', 'in', 'out', v.C, { vpk: vpk + off, f: v.f }), 'R1 out 0 ' + n(v.R), '* @out out', '* @load R1', acAround(fc, v.f)].concat(steady(v.f, v.R * v.C, 4)));
  };
  B.rllp = function (v, r) { var fc = pos(r.fc, 1000), vpk = v.Vin * SQ2; return end(['* RL low-pass', 'V1 in 0 ' + sin(vpk, v.f) + ' AC ' + n(v.Vin), IND('L1', 'in', 'out', v.L), 'R1 out 0 ' + n(v.R), '* @out out', '* @load R1', acAround(fc, v.f)].concat(steady(v.f, v.L / v.R, 4))); };
  B.rlhp = function (v, r) { var fc = pos(r.fc, 1000), vpk = v.Vin * SQ2; return end(['* RL high-pass', 'V1 in 0 ' + sin(vpk, v.f) + ' AC ' + n(v.Vin), 'R1 in out ' + n(v.R), IND('L1', 'out', '0', v.L), '* @out out', '* @load R1', acAround(fc, v.f)].concat(steady(v.f, v.L / v.R, 4))); };
  B.rlcbp = function (v, r) { var f0 = pos(r.f0, 1000); return end(['* Series RLC band-pass (output across R)', 'V1 in 0 AC 1', IND('L1', 'in', 'a', v.L), CAP('C1', 'a', 'out', v.C, {}), 'R1 out 0 ' + n(v.R), '* @out out', '* @load R1', '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]); };
  B.lclp = function (v, r) { var f0 = pos(r.f0, 1000); return end(['* Second-order LC low-pass with load RL', 'V1 in 0 AC 1', IND('L1', 'in', 'out', v.L), CAP('C1', 'out', '0', v.C, {}), 'RL out 0 ' + n(v.RL), '* @out out', '* @load RL', '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]); };
  B.actlp = function (v, r) { var fc = pos(r.fc, 1000); return end(['* Active inverting low-pass (op-amp)', 'Vin in 0 AC 1', 'R1 in inv ' + n(v.R1), 'Rf inv out ' + n(v.R2), CAP('Cf', 'inv', 'out', v.C, {}), 'E1 out 0 0 inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.ac dec 50 ' + n(fc / 100) + ' ' + n(fc * 100)]); };
  B.acthp = function (v, r) { var fc = pos(r.fc, 1000); return end(['* Active inverting high-pass (op-amp)', 'Vin in 0 AC 1', CAP('C1', 'in', 'a', v.C, {}), 'R1 a inv ' + n(v.R1), 'Rf inv out ' + n(v.R2), 'E1 out 0 0 inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.ac dec 50 ' + n(fc / 100) + ' ' + n(fc * 100)]); };
  B.wien = function (v, r) {
    var f0 = pos(r.f0, 1000);
    return end(['* Wien bridge: the R-C network (gain 1/3 at f0) and a non-inverting op-amp stage with Rf = 2 x Rg (gain 3): loop gain = 1 at f0', 'V1 in 0 AC 1', 'R1 in a ' + n(v.R), CAP('C1', 'a', 'out', v.C, {}), 'R2 out 0 ' + n(v.R), CAP('C2', 'out', '0', v.C, {}),
      'E1 amp 0 out inv 100000', 'Rf amp inv ' + n(2 * v.Rg), 'Rg inv 0 ' + n(v.Rg), 'RL amp 0 10k', '* @out out', '* @load R1', '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]);
  };
  B.twint = function (v, r) {
    var R = v.R, C = v.C, f0 = 1 / (2 * Math.PI * R * C);
    return end(['* Twin-T notch filter (series R-R-2C and C-C-R/2)', 'V1 in 0 AC 1', 'R1 in a ' + n(R), 'R2 a out ' + n(R), CAP('C3', 'a', '0', 2 * C, {}), CAP('C1', 'in', 'b', C, {}), CAP('C2', 'b', 'out', C, {}), 'R3 b 0 ' + n(R / 2), 'R4 out 0 1meg', '* @out out', '* @load R4', '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]);
  };
  B.sallen = function (v, r) { var f0 = pos(r.f0, 1000); return end(['* Sallen-Key low-pass, op-amp as a unity-gain follower', 'Vin in 0 AC 1', 'R1 in a ' + n(v.R1), 'R2 a b ' + n(v.R2), CAP('C1', 'a', 'out', v.C1, {}), CAP('C2', 'b', '0', v.C2, {}), 'E1 out 0 b out 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.ac dec 50 ' + n(f0 / 20) + ' ' + n(f0 * 20)]); };

  /* ======================================================= 7. Rectifiers & power ======================================================= */
  B.hwr = function (v) {
    var vpk = v.Vrms * SQ2, Vf = cl(v.Vf, 0, vpk * 0.9), Rd = pos(v.RL, 100) * Vf / (vpk - Vf);
    /* diode = near-ideal switch + bulk resistance Rd: the drop is Vf at the peak current, so the output is the calculator's (Vp - Vf) half-sine */
    return end(['* Half-wave rectifier (diode D1 + its bulk resistance Rd1: drop ' + n(Vf) + ' V at the peak current)', 'V1 in 0 ' + sin(vpk, 50) + ' AC ' + n(v.Vrms), 'D1 in d1 DI', 'Rd1 d1 out ' + n(Rd), 'R1 out 0 ' + n(v.RL), DI, '* @out out', '* @load R1'].concat(steady(50, 0, 4)));
  };
  B.fwr = function (v) {
    var vpk = v.Vrms * SQ2, f = pos(v.f, 50), Vf = cl(v.Vf, 0, vpk * 0.45), Rd = pos(v.RL, 100) * 2 * Vf / (vpk - 2 * Vf);
    /* diodes = near-ideal switches + Rd (bulk resistance of the two diodes that conduct): the drop is 2 Vf at the peak current */
    return end(['* Full-wave bridge rectifier (4 diodes; Rd = bulk resistance of the two conducting diodes: drop 2 x ' + n(Vf) + ' V at the peak current)', 'V1 s b ' + sin(vpk, f) + ' AC ' + n(v.Vrms), 'Rd s a ' + n(Rd), 'R1 b 0 1meg', 'D1 a p DI', 'D2 b p DI', 'D3 0 a DI', 'D4 0 b DI', 'R2 p 0 ' + n(v.RL), DI, '* @out p', '* @load R2'].concat(steady(f, 0, 4)));
  };
  B.fwrc = function (v) {
    var f = pos(v.f, 50), Rsrc = 0.05;
    /* Vp is the peak AFTER the rectifier (calculator input): near-ideal diodes and a small winding resistance, so the capacitor charges to Vp */
    return end(['* Bridge rectifier + reservoir capacitor (Vp = peak after the rectifier: near-ideal diodes, Rsrc = small winding resistance)', 'V1 s b ' + sin(v.Vp, f), 'Rsrc s a ' + n(Rsrc), 'R1 b 0 1meg', 'D1 a p DI', 'D2 b p DI', 'D3 0 a DI', 'D4 0 b DI', CAP('C1', 'p', '0', v.C, { vpk: v.Vp, f: 2 * f }), 'R2 p 0 ' + n(v.RL), DI, '* @out p', '* @load R2'].concat(steady(f, 1 / f, 4, 400)));
  };
  B.clip = function (v) {
    var Vp = v.Vp, Ic = Math.max((Vp - v.Vb - v.Vf) / 1000, 1e-4);
    return end(['* Biased diode clipper', 'V1 in 0 ' + sin(Vp, 1000) + ' AC ' + n(Vp / SQ2), 'Vb ref 0 DC ' + n(v.Vb), 'R1 in out 1k', 'D1 out ref DC1', dmod('DC1', v.Vf, Ic, 1), '* @out out', '* @load R1', '.tran 5u 3m']);
  };
  B.dbl = function (v) {
    var vpk = v.Vrms * SQ2, Rsrc = Math.max(1, vpk / 8), Vf = pos(v.Vf, 0.7), N = Vf / (60 * VT);
    /* no load (R1 = 1 Gohm bleeder): the diodes carry only tiny top-up pulses, so their model gives Vf at the top-up pulse current, about 3 mA (steep curve: nearly a constant drop) */
    return end(['* Voltage doubler, no load (R1 = 1 Gohm bleeder; Rsrc = transformer winding resistance)', 'V1 s 0 ' + sin(vpk, 50) + ' AC ' + n(v.Vrms), 'Rsrc s in ' + n(Rsrc), CAP('C1', 'a', 'in', 100e-6, { vpk: vpk, f: 50 }), 'D1 0 a DD', 'D2 a out DD', CAP('C2', 'out', '0', 100e-6, { vpk: 2 * vpk, f: 50 }), 'R1 out 0 1g', dmod('DD', Vf, 3e-3, N), '* @out out', '* @load R1'].concat(steady(50, 0.04, 4)));
  };
  B.linreg = function (v) {
    var Vz = v.Vout + 0.7, R = pos(v.Vout / Math.max(v.Iout, 1e-3), 10), Ib = v.Iout / 100, R1 = Math.max((v.Vin - Vz) / (Ib + 3e-3), 10);
    return end(['* Linear regulator built from a Zener + series-pass NPN transistor', 'Vin vin 0 DC ' + n(v.Vin), 'R1 vin b ' + n(R1), 'DZ1 0 b ZD', 'Q1 vin b out QN', 'RL out 0 ' + n(R), '.model ZD D(Is=1n N=1 Bv=' + n(Vz) + ' Ibv=1m)', qmod('QN', 100, 0.7, v.Iout), '* @out out', '* @load RL', '.op', dc('Vin', v.Vin, 40)]);
  };
  B.buck = function (v, r) {
    var D = cl(r.D, 0.05, 0.95), T = 1 / v.f, R = pos(v.Vout / Math.max(v.Iout, 1e-3), 5);
    return end(['* Buck converter (switch driven by PWM, duty ' + n(D * 100) + ' %)', 'Vin vin 0 DC ' + n(v.Vin), 'Vg g 0 PULSE(0 5 0 5n 5n ' + n(D * T) + ' ' + n(T) + ')', 'S1 vin sw g 0 SWM', 'D1 0 sw DX', IND('L1', 'sw', 'out', v.L), CAP('C1', 'out', '0', 100e-6, { ic: 0, vpk: v.Vin, f: v.f }), 'RL out 0 ' + n(R), '.model SWM SW(Ron=0.05 Roff=10meg Vt=2.5 Vh=0.1)', DX, '* @out out', '* @load RL', '.tran ' + n(T / 50) + ' ' + n(T * 150) + ' uic']);
  };
  B.boost = function (v, r) {
    var D = cl(r.D, 0.05, 0.9), T = 1 / v.f, R = pos(v.Vout / Math.max(v.Iout, 1e-3), 20), Iin = pos(r.Iin, 1), dI = pos(r.dI, 0), I0 = Math.max(0, Iin - dI / 2);
    /* the converter starts at its steady state (inductor at the valley current Iin - dI/2, capacitor at Vout), low-loss switch and diode;
       fine time step (1/1200 of a cycle) so the duty cycle is exact; the DMMs read the average of the last 8 switching cycles */
    return end(['* Boost converter (switch driven by PWM, duty ' + n(D * 100) + ' %; starts at its steady state)', 'Vin vin 0 DC ' + n(v.Vin), 'Vg g 0 PULSE(0 5 0 5n 5n ' + n(D * T) + ' ' + n(T) + ')', IND('L1', 'vin', 'sw', v.L, { ic: I0 }), 'S1 sw 0 g 0 SWM', 'D1 sw out DI', CAP('C1', 'out', '0', 100e-6, { ic: v.Vout, vpk: v.Vout, f: v.f }), 'RL out 0 ' + n(R), '.model SWM SW(Ron=5m Roff=10meg Vt=2.5 Vh=0.1)', DI, '* @out out', '* @load RL', '.tran ' + n(T / 1200) + ' ' + n(T * 16) + ' uic', '* @from ' + n(T * 8)]);
  };
  B.battrun = function (v) { var Rl = pos(3.6 / Math.max(v.I, 1e-4), 24); return end(['* Battery (3.7 V cell with 0.1 ohm internal resistance) driving a load of ' + n(v.I) + ' A', 'Vb in 0 DC 3.7', 'Rint in out 0.1', 'RL out 0 ' + n(Rl), '* @out out', '* @load RL', '.op']); };
  B.thermal = function (v) { var R = pos(24 * 24 / Math.max(v.P, 0.1), 10); return end(['* ' + n(v.P) + ' W dissipated in a power resistor on a heat sink', 'V1 in 0 DC 24', 'R1 in 0 ' + n(R), '* @out in', '* @load R1', '.op', dc('V1', 24)]); };
  B.loadreg = function (v) { var Rint = pos((v.Vnl - v.Vfl) / Math.max(v.Ifl, 1e-3), 0.1), RL = pos(v.Vfl / Math.max(v.Ifl, 1e-3), 10); return end(['* Supply = no-load voltage + output resistance, feeding a load', 'Vs in 0 DC ' + n(v.Vnl), 'Rout in out ' + n(Rint), 'RL out 0 ' + n(RL), '* @out out', '* @load RL', '.op', dc('Vs', v.Vnl)]); };

  /* ======================================================= 8. Transistors ======================================================= */
  B.bjtfix = function (v, r) { return end(['* BJT fixed bias', 'Vcc vcc 0 DC ' + n(v.Vcc), 'Rb vcc b ' + n(v.Rb), 'Rc vcc c ' + n(v.Rc), 'Q1 c b 0 QN', qmod('QN', v.beta, v.Vbe, pos(r.Ic, 1e-3)), '* @out c', '* @load Rc', '.op', dc('Vcc', v.Vcc, 24)]); };
  B.bjtvd = function (v, r) { return end(['* BJT voltage-divider bias', 'Vcc vcc 0 DC ' + n(v.Vcc), 'R1 vcc b ' + n(v.R1), 'R2 b 0 ' + n(v.R2), 'Rc vcc c ' + n(v.Rc), 'Re e 0 ' + n(v.Re), 'Q1 c b e QN', qmod('QN', v.beta, v.Vbe, pos(r.Ic, 1e-3)), '* @out c', '* @load Rc', '.op', dc('Vcc', v.Vcc, 24)]); };
  B.bjtsw = function (v, r) {
    var Vcc = 5, Rc = pos(Vcc / Math.max(v.Ic, 1e-4), 50);
    return end(['* BJT as a switch driving a ' + n(v.Ic) + ' A lamp', 'Vcc vcc 0 DC ' + n(Vcc), 'Vin in 0 PULSE(0 ' + n(v.Vin) + ' 0 1u 1u 1m 2m)', 'Rb in b ' + n(pos(r.Rstd || r.Rb, 4700)), BULB('RBULB1', 'vcc', 'c', Rc, Vcc), 'Q1 c b 0 QN', qmod('QN', v.beta, v.Vbe, v.Ic), '* @out c', '* @load RBULB1', '* the DMMs read while the drive is high (switch ON, t = 0.5 ms)', at(0.5e-3), '.tran 10u 4m']);
  };
  B.ef = function (v, r) {
    var top = Math.max(v.Vb * 2, 1);
    return end(['* Emitter follower', 'Vcc vcc 0 DC 12', 'Vin in 0 DC ' + n(v.Vb), 'Q1 vcc in e QN', 'Re e 0 ' + n(v.Re), qmod('QN', v.beta, v.Vbe, pos(r.Ie, 1e-3)), '* @out e', '* @load Re', '.op', dc('Vin', top, 40)]);
  };
  B.ce = function (v) {
    var Ic = pos(v.Ic, 1e-3), Vcc = 12, beta = 100, Ve = 1, Reb = Math.max(Ve / Ic, v.Re), Vb = Ve + 0.7, Id = 10 * Ic / beta, R2 = Vb / Id, R1 = (Vcc - Vb) / (Id + Ic / beta), a;
    a = ['* Common-emitter amplifier: divider bias, emitter resistor Re not bypassed, the rest bypassed by Ce', 'Vcc vcc 0 DC ' + n(Vcc), 'Vin in 0 SIN(0 5m 1k) AC 1', CAP('Cin', 'b', 'in', 10e-6, {}), 'R1 vcc b ' + n(R1), 'R2 b 0 ' + n(R2), 'Rc vcc c ' + n(v.Rc), 'Q1 c b e QN'];
    if (v.Re > 1e-3) a.push('Re e x ' + n(v.Re), 'Re2 x 0 ' + n(Math.max(Reb - v.Re, 10)), CAP('Ce', 'x', '0', 100e-6, {})); else a.push('Re2 e 0 ' + n(Reb), CAP('Ce', 'e', '0', 100e-6, {}));
    a.push(CAP('Cout', 'c', 'out', 10e-6, {}), 'RL out 0 ' + n(v.RL), qmod('QN', beta, 0.7, Ic), '* @out out', '* @load RL', '.op', '.tran 10u 3m', '.ac dec 20 10 1meg');
    return end(a);
  };
  B.nmos = function (v) { var K = Math.max(v.K, 1e-6); return end(['* NMOS common-source bias (Id = K/2 x (Vgs - Vto)^2)', 'Vdd vdd 0 DC ' + n(v.Vdd), 'Vg g 0 DC ' + n(v.Vgs), 'Rd vdd d ' + n(v.Rd), 'M1 d g 0 0 NM W=10u L=1u', '.model NM NMOS(Vto=' + n(v.Vto) + ' Kp=' + n(K / 10) + ' Lambda=0)', '* @out d', '* @load Rd', '.op', '.dc Vg 0 ' + n(Math.max(v.Vgs * 1.5, 1)) + ' 0.05']); };
  B.mossw = function (v) {
    var T = 1 / v.f, Ron = pos(v.Rds, 0.02), Kp = 1 / (Ron * 1000 * 7), RL = pos(v.Vbus / Math.max(v.Id, 0.1), 5);
    return end(['* MOSFET low-side switch (Rds(on) about ' + n(Ron) + ' ohm at Vgs = 10 V)', 'Vbus bus 0 DC ' + n(v.Vbus), 'Vg g 0 PULSE(0 10 0 ' + n(v.tsw) + ' ' + n(v.tsw) + ' ' + n(T / 2) + ' ' + n(T) + ')', 'RL bus d ' + n(RL), 'M1 d g 0 0 NM W=1m L=1u', '.model NM NMOS(Vto=3 Kp=' + n(Kp) + ' Lambda=0)', '* @out d', '* @load RL', '.tran ' + n(T / 200) + ' ' + n(3 * T)]);
  };
  B.relay = function (v, r) {
    var vs = [5, 6, 9, 12, 24], rate = vs.reduce(function (a, b) { return Math.abs(b - v.Vcc) < Math.abs(a - v.Vcc) ? b : a; }), Rl = Math.max(v.Vcc * v.Vcc / 6, 5), Ic = v.Vcc / ({ 5: 70, 6: 100, 9: 225, 12: 400, 24: 1600 })[rate];
    return end(['* Transistor relay driver: NPN + relay K1 (coil) + flyback diode D1 switching a lamp', 'V1 vcc 0 DC ' + n(v.Vcc), 'VIN in 0 PULSE(0 ' + n(v.Vin) + ' 5m 10u 10u 30m 60m)', 'RB1 in b ' + n(pos(r.Rb, 4700)), 'Q1 c b 0 QN', 'XK1 vcc c vcc lamp nc RELAY_' + rate + 'V', 'D1 c vcc 1N4148', BULB('RBULB1', 'lamp', '0', Rl, v.Vcc), qmod('QN', v.beta, v.Vbe, Ic), '.model 1N4148 D(Is=2.52n N=1.75)', '* @out c', '* @load RBULB1', '* the DMMs read while the drive is high and the coil current has settled (t = 30 ms)', at(30e-3), '.tran 0.1m 120m uic']);
  };
  B.gm = function (v) {
    var Ic = pos(v.Ic, 1e-3), Rb = (12 - 0.7) / (Ic / pos(v.beta, 100));
    return end(['* Transistor biased at Ic = ' + n(Ic) + ' A (base resistor from 12 V)', 'Vcc vcc 0 DC 12', 'Rb vcc b ' + n(Rb), 'Rc vcc c ' + n(pos(6 / Ic, 3000)), 'Q1 c b 0 QN', qmod('QN', v.beta, 0.7, Ic), '* @out c', '* @load Rc', '.op']);
  };
  B.mirror = function (v, r) {
    var m = cl(Math.round(v.ratio), 1, 4), Iref = pos(r.Iref, 1e-3), Rl = Math.max(v.Vcc / 2 / (m * Iref), 10), a = ['* BJT current mirror, output = ' + m + ' x reference', 'Vcc vcc 0 DC ' + n(v.Vcc), 'R1 vcc c1 ' + n(v.Rref), 'Q1 c1 c1 0 QN'], i;
    for (i = 0; i < m; i++) a.push('Q' + (i + 2) + ' out c1 0 QN');
    a.push('RL vcc out ' + n(Rl), qmod('QN', v.beta, v.Vbe, Iref), '* @out out', '* @load RL', '.op', dc('Vcc', v.Vcc, 24)); return end(a);
  };

  /* ======================================================= 9. Op-amps ======================================================= */
  B.inv = function (v) { return end(['* Inverting amplifier', 'Vin in 0 DC ' + n(v.Vin), 'R1 in inv ' + n(v.Rin), 'Rf inv out ' + n(v.Rf), 'E1 out 0 0 inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.op', '.dc Vin -1 1 0.1']); };
  B.noninv = function (v) { return end(['* Non-inverting amplifier', 'Vin in 0 DC ' + n(v.Vin), 'Rf out inv ' + n(v.Rf), 'Rg inv 0 ' + n(v.R1), 'E1 out 0 in inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.op', '.dc Vin -1 1 0.1']); };
  B.sum = function (v) { return end(['* Summing amplifier', 'V1 a 0 DC ' + n(v.V1), 'V2 b 0 DC ' + n(v.V2), 'V3 c 0 DC ' + n(v.V3), 'R1 a inv ' + n(v.R1), 'R2 b inv ' + n(v.R2), 'R3 c inv ' + n(v.R3), 'Rf inv out ' + n(v.Rf), 'E1 out 0 0 inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.op']); };
  B.diffamp = function (v) { return end(['* Difference amplifier', 'V1 a 0 DC ' + n(v.V1), 'V2 b 0 DC ' + n(v.V2), 'R1 a inv ' + n(v.R1), 'Rf inv out ' + n(v.Rf), 'R3 b np ' + n(v.R1), 'R4 np 0 ' + n(v.Rf), 'E1 out 0 np inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.op']); };
  B.intg = function (v) {
    /* constant input Vin from t = 0, capacitor empty: the output ramps at -Vin / RC. Rf (leak resistor across C) keeps the DC operating point at
       45 V at most; it slows the ramp a little, so the DMMs read at the moment this circuit reaches the ideal value -Vin * t / RC */
    var tau = pos(v.R * v.C, 1e-3), Vin = Number(v.Vin) || 0, t = Math.max(0, Number(v.t) || 0), RF = Math.min(1e9, 45 * v.R / Math.max(Math.abs(Vin), 1e-6)), Tf = RF * v.C,
      x = t / Tf, ta = x < 0.95 ? -Tf * Math.log(1 - x) : t, T = Math.max(1.25 * ta, 2 * tau);
    var cap = Vin >= 0 ? CAP('C1', 'inv', 'out', v.C, { ic: 0, vpk: Math.abs(Vin) * T / tau }) : CAP('C1', 'out', 'inv', v.C, { ic: 0, vpk: Math.abs(Vin) * T / tau });
    return end(['* Op-amp integrator: constant input ' + n(Vin) + ' V from t = 0 (the DMMs read the output at t = ' + n(t) + ' s, like the calculator)', 'Vin in 0 DC ' + n(Vin), 'R1 in inv ' + n(v.R), cap, 'Rf inv out ' + n(RF), 'E1 out 0 0 inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', at(ta), tr(T) + ' uic']);
  };
  B.diffr = function (v) {
    /* triangle input whose slope is exactly the calculator rate (up for 10 RC, down for 10 RC): the output settles at -RC x rate on the rising ramp;
       the DMMs read it at t = 8 RC */
    var tau = pos(v.R * v.C, 1e-4), rate = Number(v.rate) || 0, Tr = 10 * tau, Vt = rate * Tr;
    return end(['* Op-amp differentiator (100 ohm in series with C for stability; input slope ' + n(rate) + ' V/s, the DMMs read on the rising ramp)', 'Vin in 0 PWL(0 0 ' + n(Tr) + ' ' + n(Vt) + ' ' + n(2 * Tr) + ' 0 ' + n(3 * Tr) + ' ' + n(Vt) + ' ' + n(4 * Tr) + ' 0)', 'Rs in x 100', CAP('C1', 'x', 'inv', v.C, {}), 'Rf inv out ' + n(v.R), 'E1 out 0 0 inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', at(0.8 * Tr), tr(4 * Tr)]);
  };
  B.schmitt = function (v, r) {
    var Vup = pos(r.Vup, 1), Vpk = Math.max(2 * Vup + 0.5, 1);
    return end(['* Inverting Schmitt trigger: op-amp + positive feedback R1/R2 (clamp diodes limit the output to about +/-' + n(v.Vsat) + ' V)', 'Vin in 0 ' + sin(Vpk, 1000) + ' AC 1', 'E1 x 0 np in 500', 'Rx x y 5k', 'Vcp vp 0 DC ' + n(v.Vsat - 0.6), 'Vcn vn 0 DC -' + n(v.Vsat - 0.6), 'D1 y vp DX', 'D2 vn y DX', 'Ro y out 10', 'R1 out np ' + n(v.R1), 'R2 np 0 ' + n(v.R2), 'RL out 0 100k', DX, '* @out out', '* @load RL', '.tran 5u 3m']);
  };
  B.inamp = function (v) {
    return end(['* Instrumentation amplifier (3 op-amps)', 'V1 a 0 DC ' + n(v.Vd / 2), 'V2 b 0 DC -' + n(v.Vd / 2), 'Rg n1 n2 ' + n(v.Rg), 'R1a o1 n1 ' + n(v.R1), 'R1b n2 o2 ' + n(v.R1), 'E1 o1 0 a n1 100000', 'E2 o2 0 b n2 100000',
      'R2a o2 m1 ' + n(v.R2), 'R3a m1 out ' + n(v.R3), 'R2b o1 m2 ' + n(v.R2), 'R3b m2 0 ' + n(v.R3), 'E3 out 0 m2 m1 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.op']);
  };
  B.gbw = function (v) {
    var A = Math.max(v.Av, 1.01), Cp = 10e-9, Rp = 1e5 / (2 * Math.PI * Cp * v.GBW);
    return end(['* Non-inverting stage, closed-loop gain ' + n(A) + '; the op-amp has one pole so its gain-bandwidth product is ' + n(v.GBW) + ' Hz', 'Vin in 0 AC 1', 'Rf out inv ' + n(1000 * (A - 1)), 'Rg inv 0 1k', 'E1 e 0 in inv 100000', 'Rp e x ' + n(Rp), CAP('Cp', 'x', '0', Cp, {}), 'E2 out 0 x 0 1', 'RL out 0 10k', '* @out out', '* @load RL', '.ac dec 50 ' + n(v.GBW / A / 100) + ' ' + n(v.GBW)]);
  };
  B.slew = function (v) { return end(['* Op-amp voltage follower driven by a fast sine (check the slew rate with the calculator)', 'Vin in 0 ' + sin(v.Vp, v.f) + ' AC 1', 'E1 out 0 in out 100000', 'RL out 0 10k', '* @out out', '* @load RL', tr(per(v.f, 3))]); };
  B.dbcalc = function (v) {
    var A = pos(v.Vout / Math.max(v.Vin, 1e-9), 10);
    if (A >= 1.01) return end(['* Non-inverting amplifier with voltage gain ' + n(A), 'Vin in 0 DC ' + n(v.Vin), 'Rf out inv ' + n(1000 * (A - 1)), 'Rg inv 0 1k', 'E1 out 0 in inv 100000', 'RL out 0 1k', '* @out out', '* @load RL', '.op', '.dc Vin 0 ' + n(v.Vin * 2) + ' ' + n(v.Vin / 5)]);
    return end(['* Attenuator with voltage gain ' + n(A), 'Vin in 0 DC ' + n(v.Vin), 'R1 in out ' + n(1000 * (1 - A)), 'R2 out 0 ' + n(1000 * A), '* @out out', '* @load R2', '.op', '.dc Vin 0 ' + n(v.Vin * 2) + ' ' + n(v.Vin / 5)]);
  };

  /* ======================================================= 10. 555 & oscillators ======================================================= */
  B.t555a = function (v, r) { var T = pos(r.T, 1); return end(['* 555 astable with LED indicator', 'VCC vcc 0 DC 5', 'X1 0 trig out vcc ctrl trig disch vcc NE555', 'R1 vcc disch ' + n(v.R1), 'R2 disch trig ' + n(v.R2), CAP('C1', 'trig', '0', v.C, { ic: 0 }), CAP('C2', 'ctrl', '0', 10e-9, {}), 'R_led out led_anode 330', LEDP('D_led', 'led_anode', '0', 2, 0.01), '.model RED_LED D(Is=1e-19 N=1.6 Rs=2.5 Cjo=20p)', '* @out out', '* @load R_led', tr(4 * T, T / 400) + ' uic']); };
  B.t555m = function (v, r) {
    var T = pos(r.T, 1e-3);
    return end(['* 555 monostable (one-shot)', 'VCC vcc 0 DC ' + n(v.Vcc), 'Vtrg tin 0 PULSE(' + n(v.Vcc) + ' 0 ' + n(T / 5) + ' 1u 1u ' + n(T / 20) + ' ' + n(T * 10) + ')', CAP('Ct', 'tin', 'trig', 10e-9, {}), 'Rp vcc trig 100k', 'X1 0 trig out vcc ctrl dis dis vcc NE555', 'Rt vcc dis ' + n(v.R), CAP('Ctm', 'dis', '0', v.C, { ic: 0 }), CAP('Cc', 'ctrl', '0', 10e-9, {}), 'Rl out 0 10k', '* @out out', '* @load Rl', tr(T * 3, T / 400) + ' uic']);
  };
  B.t555d = function (v, r) {
    var T = pos(r.T, 1e-3), R1 = pos(r.R1, 1000), R2 = pos(r.R2, 10000);
    return end(['* 555 astable (designed R1, R2) with LED indicator', 'VCC vcc 0 DC 5', 'X1 0 trig out vcc ctrl trig disch vcc NE555', 'R1 vcc disch ' + n(R1), 'R2 disch trig ' + n(R2), CAP('C1', 'trig', '0', v.C, { ic: 0 }), CAP('C2', 'ctrl', '0', 10e-9, {}), 'R_led out led_anode 330', LEDP('D_led', 'led_anode', '0', 2, 0.01), '.model RED_LED D(Is=1e-19 N=1.6 Rs=2.5 Cjo=20p)', '* @out out', '* @load R_led', tr(5 * T, T / 400) + ' uic']);
  };
  B.phaseosc = function (v, r) {
    var f0 = pos(r.f, 1000);
    return end(['* RC phase-shift oscillator, loop opened for an AC test: 3 RC sections (-180 deg, gain 1/29) + inverting op-amp (gain -29) = loop gain 1 at f0', 'V1 in 0 AC 1', CAP('C1', 'in', 'a', v.C, {}), 'R1 a 0 ' + n(v.R), CAP('C2', 'a', 'b', v.C, {}), 'R2 b 0 ' + n(v.R), CAP('C3', 'b', 'c', v.C, {}), 'R3 c inv ' + n(v.R), 'Rf inv out ' + n(29 * v.R), 'E1 out 0 0 inv 100000', 'RL out 0 10k', '* @out out', '* @load RL', '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]);
  };
  B.colpitts = function (v, r) {
    var f = pos(r.f, 1e6);
    return end(['* Colpitts LC tank (L with the series pair C1-C2), kicked by a current pulse', 'I1 0 a PULSE(0 1m 0 1n 1n ' + n(0.05 / f) + ' 1)', IND('L1', 'a', '0', v.L), CAP('C1', 'a', 'm', v.C1, {}), CAP('C2', 'm', '0', v.C2, {}), 'Rp a 0 100k', '* @out a', '* @load Rp', tr(15 / f, 1 / f / 100)]);
  };

  /* ======================================================= which parts each calculator MUST contain ======================================================= */
  var P = {
    ohm: 'V R', series: 'V R:3', parallel: 'V R:3', divider: 'V R:2', loadeddiv: 'V R:3', idiv: 'I R:2', wheat: 'V R:4 VM', thev: 'V R:3', mpt: 'V R:2', nodal: 'V:2 R:3', battery: 'V R:2', wire: 'V R:2', r2r: 'V:3 R', deltawye: 'V R:5', energy: 'V BULB',
    led: 'V R LED', ledser: 'V R LED:2', ledpar: 'V R:2 LED:2', zener: 'V R:2 ZEN', zenrs: 'V R:2 ZEN', drop: 'V R BULB', pot: 'V POT R', diodeP: 'V R D',
    capser: 'V R C:3', cappar: 'V R C:3', capQ: 'V R C', capdiel: 'V R C', indser: 'V R L:3', indpar: 'I L:3 R:3', indE: 'V R L', indcoil: 'V R L',
    rcchg: 'V R C', rcdis: 'R C', rcdelay: 'V R C SVC LED', rctau: 'V R C', rlrise: 'V R L', rldecay: 'R L', rltime: 'V R L', ccharge: 'I R C',
    xc: 'V R C', xl: 'V R L', zrl: 'V R L', zrc: 'V R C', zrlc: 'V R L C', prlc: 'V R:2 L C', acpower: 'V R L', pfc: 'V R L C SW', rms: 'V R', xfmr: 'V XFMR R', capdiv: 'V R C:2', freqper: 'V R', threeph: 'V:3 R:4 L:3',
    rclp: 'V R C', rchp: 'V R C', rllp: 'V R L', rlhp: 'V R L', rlcbp: 'V R L C', lclp: 'V R L C', actlp: 'V R:3 C OA', acthp: 'V R:3 C OA', wien: 'V R:4 C:2 OA', twint: 'V R:4 C:3', sallen: 'V R:3 C:2 OA',
    hwr: 'V D R', fwr: 'V D:4 R:2', fwrc: 'V D:4 R:3 C', clip: 'V D R', dbl: 'V D:2 C:2 R:2', linreg: 'V R:2 ZEN QN', buck: 'V SVC D L C R', boost: 'V SVC D L C R', battrun: 'V R:2', thermal: 'V R', loadreg: 'V R:2',
    bjtfix: 'V R:2 QN', bjtvd: 'V R:4 QN', bjtsw: 'V R QN BULB', ef: 'V R QN', ce: 'V R:4 C:3 QN', nmos: 'V R MN', mossw: 'V R MN', relay: 'V R QN RLY D BULB', gm: 'V R:2 QN', mirror: 'V R:2 QN:2',
    inv: 'V R:2 OA', noninv: 'V R:3 OA', sum: 'V:3 R:5 OA', diffamp: 'V:2 R:5 OA', intg: 'V R:3 C OA', diffr: 'V R:3 C OA', schmitt: 'V R:4 OA D:2', inamp: 'V:2 R:7 OA:3', gbw: 'V R:4 C OA:2', slew: 'V R OA', dbcalc: 'V R OA',
    t555a: 'V R:3 C:2 NE555 LED', t555m: 'V R:3 C:3 NE555', t555d: 'V R:3 C:2 NE555 LED', phaseosc: 'V R:4 C:3 OA', colpitts: 'I L C:2 R'
  };
  var PARTS = {};
  Object.keys(P).forEach(function (id) { PARTS[id] = P[id].split(' ').map(function (s) { var a = s.split(':'); return { t: a[0], n: a[1] ? Number(a[1]) : 1 }; }); });
  g.CALC_PART_LABEL = { V: 'Voltage source', I: 'Current source', R: 'Resistor', C: 'Capacitor', L: 'Inductor', D: 'Diode', LED: 'LED', ZEN: 'Zener diode', QN: 'NPN transistor', MN: 'NMOS transistor', OA: 'Op-amp', NE555: '555 timer', XFMR: 'Transformer', RLY: 'Relay', POT: 'Potentiometer', BULB: 'Lamp', SVC: 'Voltage-controlled switch', SW: 'Switch', VM: 'Voltmeter' };
  g.CALC_PARTS = function (id, v) {
    var list = (PARTS[id] || []).map(function (p) { return { t: p.t, n: p.n }; }), kind = ({ series: 'R', parallel: 'R', capser: 'C', cappar: 'C', indser: 'L', indpar: 'L' })[id];
    if (kind && v) list.forEach(function (p) { if (p.t === kind) p.n = cnt(v, kind); });      /* "Add more": one part for every R / C / L */
    return list;
  };

  /* generic fallback: a simple divider so the simulator always shows something */
  function fallback() { return end(['* Sample circuit', 'V1 in 0 DC 10', 'R1 in out 1k', 'R2 out 0 1k', '.op', '.dc V1 0 10 1']); }

  /* ---------- DMMs: every calculator RESULT in volts / amps / ohms is shown on its own DMM inside the circuit ----------
     One DMM for every result you can really measure:  N currents -> N DMM amps (one in series with each part + one for the total),
     N voltages -> N DMM volts (across each part + the total),  every resistance result -> its own DMM ohms.
     Simulator names:  RDMMDVn / RDMMAVn = DMM volts DC / AC (across a part)      VDMMDAn / VDMMAAn = DMM amps DC / AC (in series)
                       VDMMOHn = DMM ohms (0.4 V test source: it reads an UNPOWERED copy of the resistor(s), on its own island)
     No separate Ammeter / Voltmeter is added. Results a DMM cannot read (power, power factor, frequency, time, reactance, impedance,
     peak values, gains ...) get no DMM.
     MS[id] describes the meters.  Every entry may end with  | KEY  (the key of the calculator result it measures, e.g. | I2, or a few
     keys  | I,Imax)  or  | free text  (an extra meter that is not a result). calc.js shows the tag next to the result.
       V: 'p n [ac|dc] | KEY'              DMM volts between nodes p and n (a list for more than one)
       A: 'ELEMENT[@node] [ac|dc] | KEY'   DMM amps in series with ELEMENT (for a voltage source: in series with its + pin; @node = the pin to open)
       O: function (v, r)                  list of resistor groups for DMM ohms: T(S(a, b, c), 'KEY') = in series, T(PA(a, b), 'KEY') = in parallel
       X: function (v, r)                  extra netlist lines (an unloaded / open-circuit copy of a part, so a DMM can read a "no load" result)
     AC / DC follows the first voltage source (SIN or AC = AC meters, RMS) unless the entry says ac or dc.
     After every CALC_NET() call, window.CALC_LAST_METERS lists the meters that were placed: [{kind:'V'|'A'|'O', no, name, keys, label}] */
  function S() { return { s: [].slice.call(arguments) }; }
  function PA() { return { p: [].slice.call(arguments) }; }
  function T(grp, tag) { grp.tag = tag; return grp; }
  var MS = {
    ohm: { V: 'in 0 | Source voltage', A: 'R1 | I' },
    series: {
      V: function (v) { var N = cnt(v, 'R'), nd = chain(N, 'in'), a = [], i; for (i = 1; i <= N; i++) a.push(nd[i - 1] + ' ' + nd[i] + ' | V' + i); a.push('in 0 | Total voltage (source)'); return a; },
      A: 'V1 | I', O: function (v) { return [T(S.apply(null, comps(v, 'R')), 'Rt')]; } },
    parallel: {
      V: function (v) { var N = cnt(v, 'R'); return 'in 0 | Voltage across ' + seq('R', N).join(', ') + ' (the same for all)'; },
      A: function (v) { var N = cnt(v, 'R'), a = [], i; for (i = 1; i <= N; i++) a.push('R' + i + ' | I' + i); a.push('V1 | It'); return a; },
      O: function (v) { return [T(PA.apply(null, comps(v, 'R')), 'Rp')]; } },
    divider: { V: ['out 0 | Vout', 'in out | Voltage across R1', 'in 0 | Total voltage (source)'], A: 'R1 | I' },
    loadeddiv: {
      V: ['outu 0 | Vun', 'out 0 | Vout', 'in out | Voltage across R1'], A: 'RL | IL', O: function (v) { return [T(PA(v.R2, v.RL), 'Rb')]; },
      X: function (v) { return ['* Unloaded copy of the divider (no RL) so a DMM can read the unloaded output', 'R1U in outu ' + n(v.R1), 'R2U outu 0 ' + n(v.R2)]; }
    },
    idiv: { V: 'a 0 | Vb', A: ['R1 | I1', 'R2 | I2'] },
    wheat: { V: ['a 0 | Va', 'b 0 | Vb', 'a b | Vab'] },
    thev: {
      V: ['outt 0 | Vth', 'out 0 | VL'], A: 'RL | IL', O: function (v) { return [T(PA(v.R1, v.R2), 'Rth')]; },
      X: function (v) { return ['* Open-circuit copy of the network (RL removed) so a DMM can read the Thevenin voltage', 'R1T in outt ' + n(v.R1), 'R2T outt 0 ' + n(v.R2)]; }
    },
    mpt: { V: 'out 0 | Load voltage', A: ['RL | I'], O: function (v, r) { return [T(S(pos(r.RL, v.Rth)), 'RL')]; } },
    nodal: { V: 'n 0 | Vn', A: ['V1 | I1', 'V2 | I2', 'R3 | I3'] },
    battery: { V: 'out 0 | Load voltage', A: 'RL | Load current', O: function (v, r) { return [T(S(pos(r.r, 0.1)), 'r')]; } },
    wire: { V: 'in load | Vd', A: 'Rcable | Cable current', O: function (v, r) { return [T(S(pos(r.R, 0.01)), 'R')]; } },
    r2r: { V: 'n2 0 | Vout' },
    deltawye: { O: function (v, r) { return [T(S(v.Rab, v.Rbc, v.Rca), 'Rsum'), T(S(pos(r.Ra, 1)), 'Ra'), T(S(pos(r.Rb, 1)), 'Rb'), T(S(pos(r.Rc, 1)), 'Rc')]; } },
    energy: { V: 'in 0 | Mains voltage', A: 'RBULB1 | Lamp current' },
    led: { V: 'in a | Vr', A: 'R1 | Ia', O: function (v, r) { return [T(S(pos(r.R, 330)), 'R'), T(S(pos(r.Rs, 330)), 'Rs')]; } },
    ledser: {
      V: function (v) { var N = cl(Math.round(v.N), 1, 5), a = [], i; for (i = 1; i <= N; i++) a.push('n' + i + ' ' + (i === N ? '0' : 'n' + (i + 1)) + ' | LED ' + i + ' voltage'); a.push('n1 0 | Vl', 'in n1 | Vr', 'in 0 | Source voltage'); return a; },
      A: 'R1 | LED current', O: function (v, r) { return [T(S(pos(r.R, 100)), 'R')]; } },
    ledpar: {
      V: 'in a1 | Voltage across R1',
      A: function (v) { var N = cl(Math.round(v.N), 1, 6), a = [], i; for (i = 1; i <= N; i++) a.push('R' + i + ' | LED ' + i + ' current'); a.push('Vs | Itot'); return a; }, O: function (v, r) { return [T(S(pos(r.R, 100)), 'R')]; } },
    zener: { V: 'out 0 | Zener / load voltage', A: ['Rs | Is', 'RL | IL', 'DZ1 | Iz'] },
    zenrs: { V: 'out 0 | Zener voltage', A: 'DZ1 | Izmax', O: function (v, r) { return [T(S(pos(r.Rs, 220)), 'Rs')]; } },
    drop: { V: ['lamp 0 | Lamp voltage', 'in lamp | Voltage across Rd'], A: 'Rd | Lamp current', O: function (v, r) { return [T(S(pos(r.R, 30)), 'R')]; } },
    pot: {
      V: ['outu 0 | Vun', 'out 0 | Vout'],
      O: function (v, r) { return [T(S(pos(r.Rup, 1)), 'Rup'), T(S(pos(r.Rlow, 1)), 'Rlow'), T(PA(pos(r.Rlow, 1), v.RL), 'Rb')]; },
      X: function (v, r) { return ['* Unloaded copy of the potentiometer (RL removed) so a DMM can read the unloaded output', 'RUP1 in outu ' + n(pos(r.Rup, 1)), 'RLOW1 outu 0 ' + n(pos(r.Rlow, 1))]; }
    },
    diodeP: { V: 'a 0 dc | Diode voltage Vf', A: 'D1 | Diode current If' },
    capser: { V: function (v) { var N = cnt(v, 'C'), nd = chain(N), a = [], i; for (i = 1; i <= N; i++) a.push(nd[i - 1] + ' ' + nd[i] + ' | V' + i); a.push('in 0 | Total voltage (source)', 'in a | Voltage across Rs'); return a; } },
    cappar: { V: function (v) { return 'a 0 | Voltage across ' + seq('C', cnt(v, 'C')).join(', '); } }, capQ: { V: 'a 0 | Capacitor voltage' }, capdiel: { V: 'a 0 | Capacitor voltage' },
    indser: { A: 'R1 | Coil current' }, indpar: { V: 'a 0 | V' }, indE: { A: 'R1 | Coil current' }, indcoil: { A: 'R1 | Coil current' },
    rcchg: { V: ['out 0 | Vc', 'in out | Vr'], A: 'R1 | I' },
    rcdis: { V: 'out 0 | Vc', A: 'R1 | I' },
    rcdelay: { V: 'out 0 | Capacitor voltage' }, rctau: { V: 'out 0 | Capacitor voltage' },
    rlrise: { V: ['out 0 | VL', 'in out | Voltage across R1'], A: 'R1 | I' },
    rldecay: { V: '0 out | VR', A: 'R1@0 | I' },   /* probes and meter turned so the decaying current reads positive, like the calculator */
    rltime: { A: 'R1 | Imax' }, ccharge: { V: 'a 0 | Capacitor voltage' },
    xc: { V: 'a 0 | Voltage across C1', A: 'C1 | I' }, xl: { V: 'a 0 | Voltage across L1', A: 'L1 | I' },
    zrl: { V: ['in a | VR', 'a 0 | VL', 'in 0 | Source voltage'], A: 'R1 | I' },
    zrc: { V: ['in a | VR', 'a 0 | VC', 'in 0 | Source voltage'], A: 'R1 | I' },
    zrlc: { V: ['in a | Voltage across R1', 'a b | Voltage across L1', 'b 0 | Voltage across C1', 'in 0 | Source voltage'], A: 'R1 | I' },
    prlc: { V: 'in 0 | Voltage across R, L, C (the same for all)', A: ['R1 | IR', 'L1 | IL', 'C1 | IC', 'V1 | It'] },
    acpower: { V: 'in 0 | Source voltage', A: 'R1 | Load current' },
    pfc: { V: 'in 0 | Mains voltage', A: ['R1 | I1', 'V1 | I2'] },
    rms: { V: 'in 0 | Vrms', A: ['R1 | Irms', 'R1 | Ipk'] },   /* two DMM amps (A~) in series with the load: RMS current, and peak current = the top of the live swing */
    xfmr: { V: 'out 0 | Vs', A: 'V1 | Ip' },
    capdiv: { V: ['out 0 | Vout', 'in out | V1', 'in 0 | Total voltage (source)'] }, freqper: { V: 'in 0 | Source voltage' }, threeph: { V: 'a nn | Vph', A: 'Ra | Line current' },
    rclp: { V: 'out 0 | Vo' }, rchp: { V: 'out 0 | Vo' }, rllp: { V: 'out 0 | Vo' }, rlhp: { V: 'out 0 | Vo' },
    actlp: { O: function (v) { return [T(S(v.R1), 'Rin')]; } },
    wien: { O: function (v, r) { return [T(S(pos(r.Rf, 2 * v.Rg)), 'Rf')]; } },
    twint: { O: function (v, r) { return [T(S(pos(r.Rm, v.R / 2)), 'Rm')]; } },
    hwr: { V: 'out 0 dc | Vdc', A: 'R1 dc | Idc' }, fwr: { V: 'p 0 dc | Vdc', A: 'R2 dc | Idc' }, fwrc: { V: 'p 0 dc | Vdc', A: 'R2 dc | Idc' },
    clip: { V: 'out 0 ac | Output voltage' }, dbl: { V: 'out 0 dc | Vdc' },
    linreg: { V: ['out 0 | Output voltage', 'vin out | drop'], A: 'RL | Output current' },
    buck: { V: 'out 0 | Output voltage', A: 'RL | Output current' }, boost: { V: 'out 0 | Output voltage', A: 'Vin | Iin' },
    battrun: { V: 'out 0 | Load voltage', A: 'RL | Load current' }, thermal: { V: 'in 0 | Supply voltage', A: 'R1 | Resistor current' },
    loadreg: { V: 'out 0 | Load voltage', A: 'RL | Load current', O: function (v, r) { return [T(S(pos(r.Rout, 0.1)), 'Rout')]; } },
    bjtfix: { V: 'c 0 | Vce', A: ['Q1@c | Ic', 'Q1@b | Ib'] },
    bjtvd: {
      V: ['bt 0 | Vth', 'c e | Vce'], A: ['Q1@b | Ib', 'Q1@c | Ic', 'Re@e | Ie'], O: function (v) { return [T(PA(v.R1, v.R2), 'Rth')]; },
      X: function (v) { return ['* Open-circuit copy of the base divider (transistor removed) so a DMM can read the Thevenin voltage', 'R1T vcc bt ' + n(v.R1), 'R2T bt 0 ' + n(v.R2)]; }
    },
    bjtsw: { V: 'c 0 | Collector voltage', A: 'Q1@b | Ibs', O: function (v, r) { return [T(S(pos(r.Rb, 4700)), 'Rb'), T(S(pos(r.Rstd, 4700)), 'Rstd')]; } },
    ef: { V: 'e 0 | Ve', A: ['Re | Ie', 'Q1@vcc | Ic'] },
    ce: { V: 'out 0 ac | Output voltage', O: function (v) { return [T(PA(v.Rc, v.RL), 'rc')]; } },
    nmos: { V: 'd 0 | Vds', A: 'M1@d | Id' }, mossw: { V: 'd 0 | Drain voltage' },
    relay: { A: ['Q1@c | Ic', 'Q1@b | Ib'], O: function (v, r) { return [T(S(pos(r.Rb, 4700)), 'Rb')]; } },
    gm: { V: 'c 0 | Collector voltage', A: 'Q1@c | Collector current' },
    mirror: { A: ['R1 | Iref', 'RL | Iout'] },
    inv: { V: 'out 0 | Vout', A: 'R1 | Iin' }, noninv: { V: 'out 0 | Vout' },
    sum: { V: 'out 0 | Vout', A: ['R1 | I1', 'R2 | I2', 'R3 | I3', 'Rf | If'] },
    diffamp: { V: ['out 0 | Vout', 'b a | Vd'], O: function (v) { return [T(S(v.R1, v.R1), 'Rid')]; } },
    intg: { V: 'out 0 | Vout' }, diffr: { V: 'out 0 | Vout' }, inamp: { V: 'out 0 | Vout' }, dbcalc: { V: 'out 0 | Output voltage' },
    t555m: { V: 'ctrl 0 dc | Vth' },
    t555d: { O: function (v, r) { return [T(S(pos(r.R2, 10000)), 'R2'), T(S(pos(r.R1, 1000)), 'R1')]; } },
    phaseosc: { O: function (v, r) { return [T(S(pos(r.Rf, 290000)), 'Rf')]; } }
  };
  g.CALC_LAST_METERS = [];
  /* result key(s) of the calculator `id` -> readable text, e.g. 'I2' -> 'Current in R2 (A)' */
  function tagInfo(id, tag, v) {
    var item = null, d = g.CALC_DATA || [], i, keys = [], labs = [], ok = true;
    for (i = 0; i < d.length; i++) if (d[i].id === id) { item = d[i]; break; }
    if (g.CALC_DYN && g.CALC_DYN[id] && v) item = { outs: g.CALC_DYN[id].build(cnt(v, g.CALC_DYN[id].kind)).outs };   /* "Add more": the results of the current part count */
    tag = String(tag || '').trim(); if (!tag) return { keys: [], label: '' };
    tag.split(',').forEach(function (k) {
      k = k.trim(); var o = null;
      if (item) item.outs.forEach(function (q) { if (q.k === k) o = q; });
      if (o) { keys.push(k); labs.push(o.l + (o.u ? ' (' + o.u + ')' : '')); } else ok = false;
    });
    return ok ? { keys: keys, label: labs.join(' / ') } : { keys: [], label: tag };
  }
  function instrument(net, id, v, r) {
    var sp = MS[id] || {}, L = net.split('\n'), i, t, endAt = -1, add = [], cnt = {}, kn = { V: 0, A: 0, O: 0 }, meters = [];
    L = L.filter(function (l) { return !/^\*\s*@(\w+)\s+(\S+)/.test(l) || /^\*\s*@(at|from)\s/i.test(l); });   /* @out / @load are hints for this file only; @at / @from stay: the simulator's DMMs read them */
    for (i = L.length - 1; i >= 0; i--) if (/^\s*\.end\s*$/i.test(L[i])) { endAt = i; break; }
    if (endAt < 0) endAt = L.length;
    var tok = function (l) { return l.trim().split(/\s+/); };
    var vi = -1; for (i = 0; i < L.length; i++) { var x = L[i].trim(); if (/^V/i.test(x) && x.charAt(0) !== '*') { vi = i; break; } }
    var srcAc = vi >= 0 && /\b(SIN|AC)\b/i.test(L[vi]);
    var list = function (q) { return q == null ? [] : (Array.isArray(q) ? q : [q]); };
    var next = function (pre) { cnt[pre] = (cnt[pre] || 0) + 1; return pre + cnt[pre]; };
    var isAc = function (mode) { return mode === 'ac' ? true : mode === 'dc' ? false : srcAc; };
    var findEl = function (name) { for (var k = 0; k < L.length; k++) { var x2 = L[k].trim(); if (x2 && x2.charAt(0) !== '*' && x2.charAt(0) !== '.' && tok(x2)[0].toLowerCase() === name.toLowerCase()) return k; } return -1; };
    var KIND = { V: 'DMM volts', A: 'DMM amps', O: 'DMM ohms' };
    /* remember the meter + write a comment line above it, e.g. "* DMM amps 2: Current in R2 (A)" */
    var note = function (kind, name, tag, dflt) {
      var inf = tagInfo(id, tag, v), no = ++kn[kind], label = inf.label || dflt;
      meters.push({ kind: kind, no: no, name: name, keys: inf.keys, label: label });
      add.push('* ' + KIND[kind] + ' ' + no + ': ' + label);
    };
    var split = function (q) { var p = String(q).split('|'); return { main: p[0].trim(), tag: p.slice(1).join('|').trim() }; };
    /* extra parts (unloaded / open-circuit copies) */
    if (sp.X) { var xl = sp.X(v || {}, r || {}); if (xl && xl.length) xl.forEach(function (l) { add.push(l); }); }
    /* DMM amps (in series) */
    list(typeof sp.A === 'function' ? sp.A(v || {}, r || {}) : sp.A).forEach(function (q) {
      var sq = split(q), w = sq.main.split(/\s+/), mode = w[1], nm = w[0].split('@'), idx = findEl(nm[0]), nd = nm[1], n2, name, p2, num, kind;
      if (idx < 0) return;
      t = tok(L[idx]); kind = isAc(mode) ? 'VDMMAA' : 'VDMMDA';
      if (/^V/i.test(t[0])) {        /* voltage source: open its + pin, current flows source -> meter -> circuit */
        name = next(kind); num = name.slice(kind.length);
        n2 = 'sm' + kind.slice(-2).toLowerCase() + num; note('A', name, sq.tag, 'Current from ' + nm[0]);
        add.push(name + ' ' + n2 + ' ' + t[1] + ' DC 0'); t[1] = n2; L[idx] = t.join(' ');
        return;
      }
      if (!nd) nd = t[1] !== '0' ? t[1] : t[2];
      for (p2 = 1; p2 < t.length && p2 < 5; p2++) if (t[p2] === nd) break;
      if (p2 >= t.length || p2 >= 5) return;
      name = next(kind); num = name.slice(kind.length);
      n2 = 'dm' + kind.slice(-2).toLowerCase() + num; t[p2] = n2; L[idx] = t.join(' ');
      note('A', name, sq.tag, 'Current in ' + nm[0]); add.push(name + ' ' + nd + ' ' + n2 + ' DC 0');
    });
    /* DMM volts (across) */
    list(typeof sp.V === 'function' ? sp.V(v || {}, r || {}) : sp.V).forEach(function (q) {
      var sq = split(q), w = sq.main.split(/\s+/), name = next(isAc(w[2]) ? 'RDMMAV' : 'RDMMDV');
      note('V', name, sq.tag, 'Voltage ' + w[0] + ' to ' + w[1]);
      add.push(name + ' ' + w[0] + ' ' + w[1] + ' 10meg');
    });
    /* DMM ohms: reads an unpowered copy of the resistor(s) on its own island */
    var groups = sp.O ? sp.O(v || {}, r || {}) : [], rn = 0, hasOhm = false;
    groups.forEach(function (g2, gi) {
      var k = gi + 1, top = 'ohm' + (k > 1 ? k : '') + '_a', vals = g2.s || g2.p || [];
      if (!vals.length) return; hasOhm = true;
      note('O', 'VDMMOH' + k, g2.tag || '', 'Resistance');
      add.push('* (reads an unpowered copy of the resistor' + (vals.length > 1 ? 's (' + (g2.s ? 'in series' : 'in parallel') + ')' : '') + ' - a DMM cannot measure resistance in a powered circuit)', 'VDMMOH' + k + ' ' + top + ' 0 DC 0.4');
      vals.forEach(function (val, j) {
        rn++;
        if (g2.s) add.push('RMEAS' + rn + ' ' + (j === 0 ? top : 'ohm' + k + '_' + j) + ' ' + (j === vals.length - 1 ? '0' : 'ohm' + k + '_' + (j + 1)) + ' ' + n(val));
        else add.push('RMEAS' + rn + ' ' + top + ' 0 ' + n(val));
      });
    });
    g.CALC_LAST_METERS = meters;
    if (hasOhm && !L.some(function (l) { return /^\s*\.(op|tran|dc)\b/i.test(l); })) add.push('.op');
    if (!add.length) return L.join('\n');
    var at = endAt; for (i = 0; i < endAt; i++) if (/^\s*\./.test(L[i])) { at = i; break; }   /* meters go above the first .model / .op / .tran line */
    L.splice.apply(L, [at, 0].concat(add));
    return L.join('\n');
  }

  /* ---------- simulation: analyses + .control block (plot / print) so the oscilloscope under the circuit shows the simulation ----------
     DC circuits  -> .op and .dc          AC circuits -> .tran (time) and .ac (frequency)
     The simulator runs only when the netlist has a .control block with a plot / print line; the check box
     "update simulation" in the simulator re-runs it. */
  function sv(t) {
    var m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|[tgkmunpf])?/i.exec(String(t || '')); if (!m) return NaN;
    var k = { t: 1e12, g: 1e9, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
    return Number(m[1]) * (m[2] ? (/^meg/i.test(m[2]) ? 1e6 : k[m[2].toLowerCase()]) : 1);
  }
  var LIN_ID = '', LIN_AC = { xc: 1, xl: 1, zrl: 1, zrc: 1, prlc: 1, acpower: 1, capdiv: 1 };
  function srcLine(L) {
    var i, x, first = -1;
    for (i = 0; i < L.length; i++) { x = L[i].trim(); if (/^[VI]\S*\s/i.test(x) && x.charAt(0) !== '*') { if (first < 0) first = i; if (/\b(SIN|AC|PULSE|PWL)\b/i.test(x)) return i; } }
    return first;
  }
  function ensureAnalyses(net) {
    var L = net.split('\n'), i, has = function (re) { return L.some(function (l) { return re.test(l.trim()); }); };
    var vi = srcLine(L); if (vi < 0) return net;
    var src = L[vi], tk = src.trim().split(/\s+/), isAc = /\b(SIN|AC)\b/i.test(src), hasSin = /SIN\(/i.test(src), add = [], f, m, endAt = -1;
    for (i = L.length - 1; i >= 0; i--) if (/^\s*\.end\s*$/i.test(L[i])) { endAt = i; break; }
    if (endAt < 0) endAt = L.length;
    if (isAc && !hasSin) {                 /* AC-only source: give it a sine as well so the time-domain scope has something to draw */
      var al = L.filter(function (l) { return /^\s*\.ac\b/i.test(l); })[0], f1, f2;
      m = al && /^\s*\.ac\s+\w+\s+\d+\s+(\S+)\s+(\S+)/i.exec(al);
      f1 = m ? sv(m[1]) : 100; f2 = m ? sv(m[2]) : 10000; f = Math.sqrt(f1 * f2); if (!(f > 0) || !isFinite(f)) f = 1000;
      L[vi] = src.replace(/\bAC\s+([+-]?[\d.]+(?:e[+-]?\d+)?)/i, function (_, a) { return 'SIN(0 ' + n(Number(a)) + ' ' + n(f) + ') AC ' + a; });
      add.push('.tran ' + n(1 / (f * 60)) + ' ' + n(6 / f));
    } else if (isAc && hasSin && !has(/^\.ac\b/i) && LIN_AC[LIN_ID] ) {
      m = /SIN\(\s*\S+\s+\S+\s+(\S+)/i.exec(src); f = m ? sv(m[1]) : 1000;
      if (f > 0) add.push('.ac dec 50 ' + n(Math.max(f / 100, 0.01)) + ' ' + n(f * 100));
    }
    if (!isAc && !has(/^\.dc\b/i) && !has(/^\.tran\b/i) && /\bDC\b/i.test(src)) {   /* DC circuit: .op + .dc sweep of the first source */
      var di = tk.map(function (x) { return x.toUpperCase(); }).indexOf('DC'), top = Math.abs(sv(tk[di + 1]));
      if (!(top > 0) || !isFinite(top)) top = 1;
      add.push(dc(tk[0], top, 10));
    }
    if (!isAc && !has(/^\.tran\b/i) && !has(/^\.op\b/i)) add.push('.op');
    if (!add.length) return L.join('\n');
    L.splice.apply(L, [endAt, 0].concat(add));
    return L.join('\n');
  }
  /* traces for the plot / print lines: the input, the output (* @out hint) and the nodes the DMM volts look at */
  var PLOT = {
    t555a: 'v(out) v(trig)', t555d: 'v(out) v(trig)', t555m: 'v(out) v(trig) v(dis)', colpitts: 'v(a) v(m)', threeph: 'v(a) v(b) v(c)',
    sallen: 'v(in) v(a) v(out)', gbw: 'v(in) v(out)', slew: 'v(in) v(out)', phaseosc: 'v(in) v(c) v(out)', wien: 'v(in) v(out) v(amp)',
    ce: 'v(in) v(b) v(c) v(out)', relay: 'v(in) v(c) v(lamp)', mirror: 'v(c1) v(out)', r2r: 'v(n0) v(n1) v(n2)', schmitt: 'v(in) v(out)', fwr: 'v(a) v(p)'
  };
  function plotVecs(net, id) {
    if (PLOT[id]) return PLOT[id];
    var L = net.split('\n'), out = null, nodes = [], vi = srcLine(L), t, sp = MS[id] || {};
    L.forEach(function (l) { var m = /^\*\s*@out\s+(\S+)/.exec(l); if (m) out = m[1]; });
    if (vi >= 0) { t = L[vi].trim().split(/\s+/); nodes.push(/^I/i.test(t[0]) ? (t[2] !== '0' ? t[2] : t[1]) : (t[1] !== '0' ? t[1] : t[2])); }
    if (out) nodes.push(out);
    [].concat(typeof sp.V === 'function' ? sp.V({}, {}) : (sp.V || [])).forEach(function (q) { q.split(/\s+/).slice(0, 2).forEach(function (x) { nodes.push(x); }); });
    var seen = {}, vec = [];
    nodes.forEach(function (x) { if (x && x !== '0' && !seen[x] && vec.length < 4) { seen[x] = 1; vec.push('v(' + x + ')'); } });
    return vec.join(' ') || 'v(in)';
  }
  function addControl(net, vec) {
    var L = net.split('\n'), i, endAt = -1;
    if (L.some(function (l) { return /^\s*\.control\b/i.test(l); })) return net;
    for (i = L.length - 1; i >= 0; i--) if (/^\s*\.end\s*$/i.test(L[i])) { endAt = i; break; }
    if (endAt < 0) endAt = L.length;
    L.splice.apply(L, [endAt, 0, '.control', 'run', '  plot ' + vec, '  print ' + vec, '  * You can update simulation using checkbox', '.endc']);
    return L.join('\n');
  }

  /* ---------- TOTALS: every "total" result is shown together with its parts (each part with its own DMM) ----------
     window.CALC_TOTALS(id) -> rows for calc.js:
       { t: title, mode: 'sum' | 'recip' | 'same' | 'text', u: unit, parts: [pt] | function (v, r) -> [pt], tot: pt, src: 'note', f: 'formula' }
       pt = { n: name, e: expression (inputs + results), k: result key of the DMM that reads it, m: label of a free DMM }
     sum    Total = part + part + part = total          recip  1/Total = 1/part + 1/part ...          same  every part carries the same value
     text   parts are listed one by one, then the total (used where the parts do not simply add, e.g. phasors) */
  function pt(n, e, k, m) { return { n: n, e: e, k: k || '', m: m || '' }; }
  function row(t, mode, u, parts, tot, extra) { var o = { t: t, mode: mode, u: u, parts: parts, tot: tot }; if (extra) for (var q in extra) o[q] = extra[q]; return o; }
  function ledParts(nMax, fn) { return function (v) { var N = cl(Math.round(v.N), 1, nMax), a = [], i; for (i = 1; i <= N; i++) a.push(fn(i)); return a; }; }
  var TOT = {
    divider: [
      row('Total voltage', 'sum', 'V', [pt('V(R1)', 'Vin-Vout', '', 'Voltage across R1'), pt('V(R2)', 'Vout', 'Vout')], pt('Vin', 'Vin', '', 'Total voltage (source)'), { src: 'source voltage' }),
      row('Total current', 'same', 'A', [pt('I(R1)'), pt('I(R2)')], pt('I', 'I', 'I')),
      row('Total power', 'sum', 'W', [pt('P(R1)', '(Vin-Vout)*I'), pt('P(R2)', 'Vout*I')], pt('P', 'P'))
    ],
    idiv: [row('Total current', 'sum', 'A', [pt('I1', 'I1', 'I1'), pt('I2', 'I2', 'I2')], pt('It', 'It'))],
    nodal: [row('Current in R3 (KCL at the node)', 'sum', 'A', [pt('I1', 'I1', 'I1'), pt('I2', 'I2', 'I2')], pt('I3', 'I3', 'I3'))],
    battery: [
      row('Source voltage', 'sum', 'V', [pt('V(r)', 'Il*r'), pt('V(load)', 'Vl', '', 'Load voltage')], pt('Voc', 'Voc')),
      row('Total power', 'sum', 'W', [pt('P(r)', 'Pint', 'Pint'), pt('P(load)', 'Pload', 'Pload')], pt('P', 'Voc*Il'))
    ],
    ledser: [
      row('Total LED voltage', 'sum', 'V', ledParts(5, function (i) { return pt('V(LED' + i + ')', 'Vf', '', 'LED ' + i + ' voltage'); }), pt('Vl', 'Vl', 'Vl')),
      row('Source voltage', 'sum', 'V', [pt('V(LEDs)', 'Vl', 'Vl'), pt('V(R1)', 'Vr', 'Vr')], pt('Vs', 'Vs', '', 'Source voltage'), { src: 'source voltage' })
    ],
    ledpar: [
      row('Total supply current', 'sum', 'A', ledParts(6, function (i) { return pt('I(LED' + i + ')', 'If', '', 'LED ' + i + ' current'); }), pt('Itot', 'Itot', 'Itot')),
      row('Total supply power', 'sum', 'W', ledParts(6, function (i) { return pt('P(branch ' + i + ')', 'Vs*If'); }), pt('Ptot', 'Ptot'))
    ],
    zener: [row('Current through Rs', 'sum', 'A', [pt('IL', 'IL', 'IL'), pt('Iz', 'Iz', 'Iz')], pt('Is', 'Is', 'Is'))],
    capdiv: [
      row('Total capacitance', 'recip', 'F', [pt('C1', 'C1'), pt('C2', 'C2')], pt('Ct', 'Ct')),
      row('Total voltage', 'sum', 'V', [pt('V(C1)', 'V1', 'V1'), pt('V(C2)', 'Vout', 'Vout')], pt('Vin', 'Vin', '', 'Total voltage (source)'), { src: 'source voltage' })
    ],
    prlc: [row('Total current (the branch currents are 90° apart, so they add as vectors)', 'text', 'A', [pt('IR', 'IR', 'IR'), pt('IL', 'IL', 'IL'), pt('IC', 'IC', 'IC'), pt('Ix = IC − IL', 'Ix')], pt('It', 'It', 'It'), { f: 'It = √(IR² + (IC − IL)²)' })],
    sum: [row('Feedback current (KCL at the inverting input)', 'sum', 'A', [pt('I1', 'I1', 'I1'), pt('I2', 'I2', 'I2'), pt('I3', 'I3', 'I3')], pt('If', 'If', 'If'))],
    bjtvd: [row('Emitter current', 'sum', 'A', [pt('Ic', 'Ic', 'Ic'), pt('Ib', 'Ib', 'Ib')], pt('Ie', 'Ie', 'Ie'))],
    mossw: [row('Total loss', 'sum', 'W', [pt('Pc', 'Pc'), pt('Psw', 'Psw')], pt('Pt', 'Pt'))]
  };
/* the \"Add more\" calculators: one part for every R / C / L the person added */
  function names(P, N, f) { var a = [], i; for (i = 1; i <= N; i++) a.push(f(i, P + i)); return a; }
  var DYN_TOT = {
    series: function (N) { return [
      row('Total resistance', 'sum', 'Ω', names('R', N, function (i, k) { return pt(k, k); }), pt('Rt', 'Rt', 'Rt')),
      row('Total current', 'same', 'A', names('R', N, function (i, k) { return pt('I(' + k + ')'); }), pt('I', 'I', 'I')),
      row('Total voltage', 'sum', 'V', names('V', N, function (i, k) { return pt(k, k, k); }), pt('V', 'V', '', 'Total voltage (source)'), { src: 'source voltage' }),
      row('Total power', 'sum', 'W', names('R', N, function (i, k) { return pt('P(' + k + ')', 'V' + i + '*I'); }), pt('P', 'P'))]; },
    parallel: function (N) { return [
      row('Equivalent resistance', 'recip', 'Ω', names('R', N, function (i, k) { return pt(k, k); }), pt('Rp', 'Rp', 'Rp')),
      row('Total current', 'sum', 'A', names('I', N, function (i, k) { return pt(k, k, k); }), pt('It', 'It', 'It')),
      row('Total voltage', 'same', 'V', names('R', N, function (i, k) { return pt('V(' + k + ')'); }), pt('V', 'V', '', 'Voltage across ' + names('R', N, function (i, k) { return k; }).join(', ') + ' (the same for all)'), { src: 'source voltage' }),
      row('Total power', 'sum', 'W', names('R', N, function (i, k) { return pt('P(' + k + ')', 'V*I' + i); }), pt('P', 'P'))]; },
    capser: function (N) { return [
      row('Total capacitance', 'recip', 'F', names('C', N, function (i, k) { return pt(k, k); }), pt('Ct', 'Ct')),
      row('Total voltage', 'sum', 'V', names('C', N, function (i, k) { return pt('V(' + k + ')', 'V' + i, 'V' + i); }), pt('V', 'V', '', 'Total voltage (source)'), { src: 'source voltage' })]; },
    cappar: function (N) { return [
      row('Total capacitance', 'sum', 'F', names('C', N, function (i, k) { return pt(k, k); }), pt('Ct', 'Ct')),
      row('Total charge', 'sum', 'C', names('C', N, function (i, k) { return pt('Q' + i, k + '*V'); }), pt('Q', 'Q')),
      row('Total stored energy', 'sum', 'J', names('C', N, function (i, k) { return pt('E' + i, '0.5*' + k + '*V^2'); }), pt('E', 'E'))]; },
    indser: function (N) { return [row('Total inductance', 'sum', 'H', names('L', N, function (i, k) { return pt(k, k); }), pt('Lt', 'Lt'))]; },
    indpar: function (N) { return [row('Total inductance', 'recip', 'H', names('L', N, function (i, k) { return pt(k, k); }), pt('Lt', 'Lt'))]; }
  };
  var DYN_KIND = { series: 'R', parallel: 'R', capser: 'C', cappar: 'C', indser: 'L', indpar: 'L' };
  g.CALC_TOTALS = function (id, v) { return DYN_TOT[id] ? DYN_TOT[id](cnt(v || {}, DYN_KIND[id])) : (TOT[id] || []); };

  g.CALC_METERS = true;
  g.CALC_NET = function (id, v, r) {
    var net, raw, vec, out;
    g.CALC_LAST_METERS = [];
    try { net = (B[id] || fallback)(v || {}, r || {}); } catch (e) { net = fallback(); }
    try { LIN_ID = id; net = ensureAnalyses(net); } catch (e) {}
    raw = net;
    try { vec = plotVecs(raw, id); } catch (e) { vec = 'v(in)'; }
    if (g.CALC_METERS === false) out = net.split('\n').filter(function (l) { return !/^\*\s*@/.test(l); }).join('\n');
    else { try { out = instrument(net, id, v || {}, r || {}); } catch (e) { out = net; } }
    return addControl(out, vec);
  };
  g.CALC_NET_HAS = function (id) { return !!B[id]; };
})(window);
