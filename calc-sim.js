/* calc-sim.js — sample SPICE circuit for every calculator in calc-data.js.
   window.CALC_NET(id, v, r) returns the netlist text for calculator `id`,
   v = the input values (numbers, SI), r = the computed results.
   calc.js sends this text to the embedded simulator (simulator/ngspice.js loadText) every time the calculator updates. */
(function (g) {
  'use strict';
  /* number -> SPICE text with an SI suffix (4700 -> 4.7k, 1e-7 -> 100n) */
  function n(x) {
    x = Number(x);
    if (!isFinite(x)) return '1';
    if (x === 0) return '0';
    var a = Math.abs(x), s = [[1e12, 't'], [1e9, 'g'], [1e6, 'meg'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'u'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']], i, c = s[s.length - 1];
    for (i = 0; i < s.length; i++) if (a >= s[i][0] * 0.9999999) { c = s[i]; break; }
    return Number((x / c[0]).toPrecision(5)) + c[1];
  }
  /* keep a value inside a range so the sample circuit always solves and its graph is readable */
  function cl(x, lo, hi) { x = Number(x); if (!isFinite(x)) return lo; return Math.min(hi, Math.max(lo, x)); }
  function pos(x, d) { x = Number(x); return (isFinite(x) && x > 0) ? x : d; }
  var DX = '.model DX D(Is=1e-14 N=1)', LED = '.model LED D(Is=1e-18 N=2)', QN = '.model QN NPN(Is=1e-14 Bf=', QP = '.model QP PNP(Is=1e-14 Bf=100)';
  function end(a) { return a.join('\n') + '\n.end'; }
  function tr(T, step) { return '.tran ' + n(step || T / 400) + ' ' + n(T); }
  /* three-resistor + AC helper builders */
  function acLine(f) { return '.ac dec 50 ' + n(Math.max(f / 1000, 0.1)) + ' ' + n(f * 1000); }
  function rpk(f, cyc) { return n(cyc / Math.max(f, 1e-3)); }

  var B = {
    /* ---------- 1. DC circuits ---------- */
    ohm: function (v) { return end(['* Ohm\'s law', 'V1 in 0 DC ' + n(v.V), 'R1 in 0 ' + n(v.R), '.op', '.dc V1 0 ' + n(v.V) + ' ' + n(v.V / 12)]); },
    series: function (v) { return end(['* Series resistors', 'V1 1 0 DC ' + n(v.V), 'R1 1 2 ' + n(v.R1), 'R2 2 3 ' + n(v.R2), 'R3 3 0 ' + n(v.R3), '.op', '.dc V1 0 ' + n(v.V) + ' ' + n(v.V / 12)]); },
    parallel: function (v) { return end(['* Parallel resistors', 'V1 in 0 DC ' + n(v.V), 'R1 in 0 ' + n(v.R1), 'R2 in 0 ' + n(v.R2), 'R3 in 0 ' + n(v.R3), '.op', '.dc V1 0 ' + n(v.V) + ' ' + n(v.V / 12)]); },
    divider: function (v) { return end(['* Voltage divider', 'V1 in 0 DC ' + n(v.Vin), 'R1 in out ' + n(v.R1), 'R2 out 0 ' + n(v.R2), '.op', '.dc V1 0 ' + n(v.Vin) + ' ' + n(v.Vin / 12)]); },
    loadeddiv: function (v) { return end(['* Loaded voltage divider', 'V1 vcc 0 DC ' + n(v.Vin), 'R1 vcc mid ' + n(v.R1), 'R2 mid 0 ' + n(v.R2), 'RL mid 0 ' + n(v.RL), '.op', '.dc V1 0 ' + n(v.Vin) + ' ' + n(v.Vin / 12)]); },
    idiv: function (v) { return end(['* Current divider', 'I1 0 a DC ' + n(v.It), 'R1 a 0 ' + n(v.R1), 'R2 a 0 ' + n(v.R2), '.op', '.dc I1 0 ' + n(v.It) + ' ' + n(v.It / 10)]); },
    wheat: function (v) { return end(['* Wheatstone bridge', 'V1 top 0 DC ' + n(v.Vs), 'R1 top a ' + n(v.R1), 'R2 top b ' + n(v.R2), 'R3 a 0 ' + n(v.R3), 'R4 b 0 ' + n(v.R4), 'Rg a b 10k', '.op', '.dc V1 0 ' + n(v.Vs) + ' ' + n(v.Vs / 10)]); },
    thev: function (v) { return end(['* Thevenin: divider feeding a load', 'V1 in 0 DC ' + n(v.Vs), 'R1 in a ' + n(v.R1), 'R2 a 0 ' + n(v.R2), 'RL a 0 ' + n(v.RL), '.op', '.dc V1 0 ' + n(v.Vs) + ' ' + n(v.Vs / 12)]); },
    mpt: function (v, r) { var RL = pos(r.RL, v.Rth); return end(['* Maximum power transfer: Thevenin source + RL', 'Vth src 0 DC ' + n(v.Vth), 'Rth src out ' + n(v.Rth), 'RL out 0 ' + n(RL), '.op', '.dc Vth 0 ' + n(v.Vth) + ' ' + n(v.Vth / 12)]); },
    nodal: function (v) { return end(['* Two sources, node voltage', 'V1 1 0 DC ' + n(v.V1), 'V2 3 0 DC ' + n(v.V2), 'R1 1 2 ' + n(v.R1), 'R2 3 2 ' + n(v.R2), 'R3 2 0 ' + n(v.R3), '.op', '.dc V1 0 ' + n(v.V1) + ' ' + n(v.V1 / 12)]); },
    battery: function (v, r) { var ri = pos(r.r, 0.1), RL = pos(v.Vl / v.Il, 10); return end(['* Battery with internal resistance', 'Vb in 0 DC ' + n(v.Voc), 'Rint in out ' + n(ri), 'RL out 0 ' + n(RL), '.op', '.dc Vb 0 ' + n(v.Voc) + ' ' + n(v.Voc / 12)]); },
    wire: function (v, r) { var Rw = pos(r.R, 0.01), RL = pos(v.Vs / v.I - Rw, 1); return end(['* Cable voltage drop', 'V1 src 0 DC ' + n(v.Vs), 'Rcable src load ' + n(Rw), 'RL load 0 ' + n(RL), '.op', '.dc V1 0 ' + n(v.Vs) + ' ' + n(v.Vs / 12)]); },
    r2r: function (v) {
      var b = function (x) { return x >= 0.5 ? v.Vref : 0; };
      return end(['* R-2R ladder DAC, 3 bit', 'Vb2 b2 0 DC ' + n(b(v.D2)), 'Vb1 b1 0 DC ' + n(b(v.D1)), 'Vb0 b0 0 DC ' + n(b(v.D0)), 'R2b b2 n2 20k', 'R1b b1 n1 20k', 'R0b b0 n0 20k', 'Rt n0 0 20k', 'Ra n0 n1 10k', 'Rb n1 n2 10k', '.op']);
    },
    deltawye: function (v) { return end(['* Delta network driven from a source (a-b-c)', 'V1 a 0 DC 10', 'Rab a b ' + n(v.Rab), 'Rbc b c ' + n(v.Rbc), 'Rca c a ' + n(v.Rca), 'RL1 b 0 2.2k', 'RL2 c 0 2.2k', '.op', '.dc V1 0 10 1']); },
    energy: function (v) { var R = 230 * 230 / pos(v.P, 100); return end(['* Appliance of P watts on 230 V AC', 'V1 in 0 SIN(0 325.27 50)', 'RLOAD in 0 ' + n(R), '.tran 0.2m 60m']); },

    /* ---------- 2. LED, Zener, diode ---------- */
    led: function (v, r) { var R = pos(r.Rs || r.R, 330); return end(['* LED with series resistor', 'Vs 1 0 DC ' + n(v.Vs), 'R1 1 a ' + n(R), 'D1 a 0 LED', LED, '.op', '.dc Vs 0 ' + n(v.Vs) + ' ' + n(v.Vs / 25)]); },
    ledser: function (v, r) { var N = cl(Math.round(v.N), 1, 5), R = pos(r.R, 100), a = ['* LEDs in series', 'Vs 1 0 DC ' + n(v.Vs), 'R1 1 n1 ' + n(R)], i; for (i = 1; i <= N; i++) a.push('D' + i + ' n' + i + ' ' + (i === N ? '0' : 'n' + (i + 1)) + ' LED'); a.push(LED, '.op'); return end(a); },
    ledpar: function (v, r) { var N = cl(Math.round(v.N), 1, 6), R = pos(r.R, 100), a = ['* LEDs in parallel, one resistor each', 'Vs 1 0 DC ' + n(v.Vs)], i; for (i = 1; i <= N; i++) a.push('R' + i + ' 1 a' + i + ' ' + n(R), 'D' + i + ' a' + i + ' 0 LED'); a.push(LED, '.op'); return end(a); },
    zener: function (v) { return end(['* Zener shunt regulator', 'Vin in 0 DC ' + n(v.Vin), 'Rs in out ' + n(v.Rs), 'DZ1 0 out ZD', 'RL out 0 ' + n(v.RL), '.model ZD D(Is=1n N=1 Bv=' + n(v.Vz) + ' Ibv=1m)', '.op', '.dc Vin 0 ' + n(v.Vin) + ' ' + n(v.Vin / 40)]); },
    zenrs: function (v, r) { var Rs = pos(r.Rs, 220), RL = v.ILmax > 0 ? v.Vz / v.ILmax : 1000; return end(['* Zener regulator designed for ' + n(v.Vz) + 'V', 'Vin in 0 DC ' + n((v.Vmin + v.Vmax) / 2), 'Rs in out ' + n(Rs), 'DZ1 0 out ZD', 'RL out 0 ' + n(RL), '.model ZD D(Is=1n N=1 Bv=' + n(v.Vz) + ' Ibv=1m)', '.op', '.dc Vin 0 ' + n(v.Vmax) + ' ' + n(v.Vmax / 40)]); },
    drop: function (v, r) { var Rl = pos(v.Vl / v.Il, 90); return end(['* Series dropping resistor', 'Vs 1 0 DC ' + n(v.Vs), 'Rd 1 2 ' + n(pos(r.R, 30)), 'RL 2 0 ' + n(Rl), '.op', '.dc Vs 0 ' + n(v.Vs) + ' ' + n(v.Vs / 12)]); },
    pot: function (v, r) { var x = cl(v.x / 100, 0.01, 0.99), Rp = pos(v.Rp, 10000); return end(['* Potentiometer divider (' + n(x * 100) + ' % up the track)', 'V1 in 0 DC ' + n(v.Vin), 'Rup in out ' + n(Rp * (1 - x)), 'Rlow out 0 ' + n(Rp * x), 'RL out 0 ' + n(v.RL), '.op', '.dc V1 0 ' + n(v.Vin) + ' ' + n(v.Vin / 12)]); },
    diodeP: function (v) { var R = pos((5 - v.Vf) / Math.max(v.If, 1e-3), 4); return end(['* Diode carrying If', 'V1 in 0 DC 5', 'R1 in a ' + n(R), 'D1 a 0 DX', DX, '.op', '.dc V1 0 5 0.1']); },

    /* ---------- 3. Capacitors & inductors ---------- */
    capser: function (v) { return end(['* Capacitors in series (charged by a DC source)', 'V1 in 0 DC ' + n(v.V), 'Rs in a 100', 'C1 a b ' + n(v.C1) + ' IC=0', 'C2 b c ' + n(v.C2) + ' IC=0', 'C3 c 0 ' + n(v.C3) + ' IC=0', '.tran ' + n(500 * (v.C1 || 1e-6) / 100) + ' ' + n(2e-3 * 1 + 500 * (v.C1 || 1e-6)) + ' uic']); },
    cappar: function (v) { var Ct = v.C1 + v.C2 + v.C3; return end(['* Capacitors in parallel', 'V1 in 0 DC ' + n(v.V), 'Rs in a 100', 'C1 a 0 ' + n(v.C1) + ' IC=0', 'C2 a 0 ' + n(v.C2) + ' IC=0', 'C3 a 0 ' + n(v.C3) + ' IC=0', '.tran ' + n(Ct * 100 / 400) + ' ' + n(Ct * 100 * 5 / 5) + ' uic']); },
    capQ: function (v) { var T = 5 * 100 * v.C; return end(['* Capacitor charged to V', 'V1 in 0 DC ' + n(v.V), 'R1 in a 100', 'C1 a 0 ' + n(v.C) + ' IC=0', tr(T) + ' uic']); },
    capdiel: function (v, r) { var C = pos(r.C, 1e-9), T = 5 * 1000 * C; return end(['* Parallel-plate capacitor (C from geometry)', 'V1 in 0 PULSE(0 5 0 1n 1n ' + n(T) + ' ' + n(2 * T) + ')', 'R1 in a 1k', 'C1 a 0 ' + n(C), tr(2 * T)]); },
    indser: function (v) { return end(['* Inductors in series', 'V1 in 0 PULSE(0 5 0 1n 1n 20m 40m)', 'R1 in a 10', 'L1 a b ' + n(v.L1), 'L2 b c ' + n(v.L2), 'L3 c 0 ' + n(v.L3), tr(40e-3, 0.1e-3)]); },
    indpar: function (v) { return end(['* Inductors in parallel', 'V1 in 0 PULSE(0 5 0 1n 1n 20m 40m)', 'R1 in a 10', 'L1 a l1 ' + n(v.L1), 'Rl1 l1 0 0.1', 'L2 a l2 ' + n(v.L2), 'Rl2 l2 0 0.1', 'L3 a l3 ' + n(v.L3), 'Rl3 l3 0 0.1', tr(40e-3, 0.1e-3)]); },
    indE: function (v) { var R = 10, T = 5 * v.L / R; return end(['* Inductor energised through a resistor', 'V1 in 0 DC ' + n(v.I * R), 'R1 in a ' + n(R), 'L1 a 0 ' + n(v.L), tr(T) + ' uic']); },
    indcoil: function (v, r) { var L = pos(r.L, 1e-3), R = 100, T = 5 * L / R; return end(['* Solenoid (L from geometry) on a pulse', 'V1 in 0 PULSE(0 5 0 1n 1n ' + n(T) + ' ' + n(2 * T) + ')', 'R1 in a ' + n(R), 'L1 a 0 ' + n(L), tr(2 * T)]); },

    /* ---------- 4. RC & RL transient ---------- */
    rcchg: function (v) { var T = 5 * v.R * v.C; return end(['* RC charging', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R), 'C1 out 0 ' + n(v.C) + ' IC=0', tr(T) + ' uic']); },
    rcdis: function (v) { var T = 5 * v.R * v.C; return end(['* RC discharging from V0', 'R1 out 0 ' + n(v.R), 'C1 out 0 ' + n(v.C) + ' IC=' + n(v.V0), tr(T) + ' uic']); },
    rcdelay: function (v) { var T = 5 * v.R * v.C; return end(['* RC time delay', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R), 'C1 out 0 ' + n(v.C) + ' IC=0', tr(T) + ' uic']); },
    rctau: function (v) { var T = 10 * v.R * v.C; return end(['* RC square-wave response (tau = RC)', 'V1 in 0 PULSE(0 5 0 1n 1n ' + n(5 * v.R * v.C) + ' ' + n(10 * v.R * v.C) + ')', 'R1 in out ' + n(v.R), 'C1 out 0 ' + n(v.C), tr(T)]); },
    rlrise: function (v) { var T = 5 * v.L / v.R; return end(['* RL current rise', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R), 'L1 out 0 ' + n(v.L) + ' IC=0', tr(T) + ' uic']); },
    rldecay: function (v) { var T = 5 * v.L / v.R; return end(['* RL current decay from I0', 'R1 out 0 ' + n(v.R), 'L1 out 0 ' + n(v.L) + ' IC=' + n(v.I0), tr(T) + ' uic']); },
    rltime: function (v) { var T = 5 * v.L / v.R; return end(['* RL time to reach a current', 'V1 in 0 DC ' + n(v.Vs), 'R1 in out ' + n(v.R), 'L1 out 0 ' + n(v.L) + ' IC=0', tr(T) + ' uic']); },
    ccharge: function (v, r) { var T = pos(r.t, 1); return end(['* Constant-current capacitor charge', 'I1 0 a DC ' + n(v.I), 'C1 a 0 ' + n(v.C) + ' IC=0', 'Rleak a 0 1meg', tr(T * 1.2) + ' uic']); },

    /* ---------- 5. AC circuits ---------- */
    xc: function (v) { return end(['* Capacitive reactance', 'V1 in 0 SIN(0 ' + n(v.V * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.V), 'C1 in 0 ' + n(v.C), 'R1 in 0 10meg', tr(rpk(v.f, 3))]); },
    xl: function (v) { return end(['* Inductive reactance', 'V1 in 0 SIN(0 ' + n(v.V * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.V), 'L1 in l1 ' + n(v.L), 'Rdcr l1 0 0.1', tr(rpk(v.f, 3))]); },
    zrl: function (v) { return end(['* Series R-L', 'V1 in 0 SIN(0 ' + n(v.V * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.V), 'R1 in a ' + n(v.R), 'L1 a 0 ' + n(v.L), tr(rpk(v.f, 3))]); },
    zrc: function (v) { return end(['* Series R-C', 'V1 in 0 SIN(0 ' + n(v.V * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.V), 'R1 in a ' + n(v.R), 'C1 a 0 ' + n(v.C), tr(rpk(v.f, 3))]); },
    zrlc: function (v) { return end(['* Series R-L-C', 'V1 in 0 SIN(0 ' + n(v.V * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.V), 'R1 in a ' + n(v.R), 'L1 a b ' + n(v.L), 'C1 b 0 ' + n(v.C), tr(rpk(v.f, 4)), acLine(v.f)]); },
    prlc: function (v) { return end(['* Parallel R-L-C', 'V1 in 0 SIN(0 ' + n(v.V * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.V), 'R1 in 0 ' + n(v.R), 'L1 in l1 ' + n(v.L), 'Rdcr l1 0 0.1', 'C1 in 0 ' + n(v.C), tr(rpk(v.f, 3))]); },
    acpower: function (v) { var Z = v.V / pos(v.I, 1), phi = Math.acos(cl(v.pf, 0.05, 1)), R = Z * Math.cos(phi), X = Z * Math.sin(phi); return end(['* Load with power factor ' + n(v.pf), 'V1 in 0 SIN(0 ' + n(v.V * 1.4142) + ' 50)', 'R1 in a ' + n(R), 'L1 a 0 ' + n(Math.max(X, 1e-3) / (2 * Math.PI * 50)), '.tran 0.2m 60m']); },
    pfc: function (v, r) { var Z = v.V * v.V / v.P, phi = Math.acos(cl(v.pf1, 0.05, 1)), R = Z * Math.cos(phi), X = Z * Math.sin(phi), w = 2 * Math.PI * v.f; return end(['* Inductive load + correction capacitor', 'V1 in 0 SIN(0 ' + n(v.V * 1.4142) + ' ' + n(v.f) + ')', 'R1 in a ' + n(R), 'L1 a 0 ' + n(Math.max(X, 1e-3) / w), 'Ccorr in 0 ' + n(pos(r.C, 1e-5)), tr(3 / v.f)]); },
    rms: function (v) { return end(['* Sine wave, peak = ' + n(v.Vp), 'V1 in 0 SIN(0 ' + n(v.Vp) + ' 50)', 'R1 in 0 1k', '.tran 0.1m 60m']); },
    xfmr: function (v) { var a = pos(v.Np / v.Ns, 10); return end(['* Transformer ' + n(v.Np) + ':' + n(v.Ns) + ' turns', 'V1 in 0 SIN(0 ' + n(v.Vp * 1.4142) + ' 50)', 'L1 in p1 ' + n(10), 'Rp1 p1 0 0.5', 'L2 out s1 ' + n(10 / (a * a)), 'Rs1 s1 0 0.01', 'K1 L1 L2 0.999', 'RL out 0 ' + n(pos(v.Vp / a / Math.max(v.Is, 1e-3), 10)), '.tran 0.2m 60m']); },
    capdiv: function (v) { return end(['* Capacitive divider', 'V1 in 0 SIN(0 ' + n(v.Vin * 1.4142) + ' 1k)', 'C1 in out ' + n(v.C1), 'C2 out 0 ' + n(v.C2), 'Rb out 0 10meg', '.tran 20u 3m']); },
    freqper: function (v) { return end(['* Sine wave at ' + n(v.f) + ' Hz', 'V1 in 0 SIN(0 5 ' + n(v.f) + ')', 'R1 in 0 1k', tr(rpk(v.f, 3))]); },
    threeph: function (v) { var Vp = v.VL / 1.7320508 * 1.4142, R = pos(v.VL / 1.7320508 / pos(v.IL, 1), 10); return end(['* Three-phase star load, VL = ' + n(v.VL), 'Va a 0 SIN(0 ' + n(Vp) + ' 50 0 0 0)', 'Vb b 0 SIN(0 ' + n(Vp) + ' 50 0 0 -120)', 'Vc c 0 SIN(0 ' + n(Vp) + ' 50 0 0 -240)', 'Ra a n ' + n(R), 'Rb b n ' + n(R), 'Rc c n ' + n(R), 'Rn n 0 1meg', '.tran 0.2m 60m']); },

    /* ---------- 6. Filters & resonance ---------- */
    rclp: function (v) { return end(['* RC low-pass', 'V1 in 0 SIN(0 ' + n(v.Vin * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.Vin), 'R1 in out ' + n(v.R), 'C1 out 0 ' + n(v.C), tr(rpk(v.f, 4)), acLine(Math.max(v.f, 1 / (2 * Math.PI * v.R * v.C)))]); },
    rchp: function (v) { return end(['* RC high-pass', 'V1 in 0 SIN(0 ' + n(v.Vin * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.Vin), 'C1 in out ' + n(v.C), 'R1 out 0 ' + n(v.R), tr(rpk(v.f, 4)), acLine(Math.max(v.f, 1 / (2 * Math.PI * v.R * v.C)))]); },
    rllp: function (v) { return end(['* RL low-pass', 'V1 in 0 SIN(0 ' + n(v.Vin * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.Vin), 'L1 in out ' + n(v.L), 'R1 out 0 ' + n(v.R), tr(rpk(v.f, 4)), acLine(v.f)]); },
    rlhp: function (v) { return end(['* RL high-pass', 'V1 in 0 SIN(0 ' + n(v.Vin * 1.4142) + ' ' + n(v.f) + ') AC ' + n(v.Vin), 'R1 in out ' + n(v.R), 'L1 out 0 ' + n(v.L), tr(rpk(v.f, 4)), acLine(v.f)]); },
    rlcbp: function (v, r) { var f0 = pos(r.f0, 1000); return end(['* Series RLC band-pass (output across R)', 'V1 in 0 AC 1', 'L1 in a ' + n(v.L), 'C1 a out ' + n(v.C), 'R1 out 0 ' + n(v.R), '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]); },
    lclp: function (v, r) { var f0 = pos(r.f0, 1000); return end(['* Second-order LC low-pass', 'V1 in 0 AC 1', 'L1 in out ' + n(v.L), 'C1 out 0 ' + n(v.C), 'RL out 0 ' + n(v.RL), '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]); },
    actlp: function (v, r) { var fc = pos(r.fc, 1000); return end(['* Active inverting low-pass', 'Vin in 0 AC 1', 'R1 in inv ' + n(v.R1), 'Rf inv out ' + n(v.R2), 'Cf inv out ' + n(v.C), 'E1 out 0 0 inv 100000', '.ac dec 50 ' + n(fc / 20) + ' ' + n(fc * 20)]); },
    acthp: function (v, r) { var fc = pos(r.fc, 1000); return end(['* Active inverting high-pass', 'Vin in 0 AC 1', 'C1 in a ' + n(v.C), 'R1 a inv ' + n(v.R1), 'Rf inv out ' + n(v.R2), 'E1 out 0 0 inv 100000', '.ac dec 50 ' + n(fc / 20) + ' ' + n(fc * 20)]); },
    wien: function (v, r) { var f0 = pos(r.f0, 1000); return end(['* Wien bridge network', 'V1 in 0 AC 1', 'R1 in a ' + n(v.R), 'C1 a out ' + n(v.C), 'R2 out 0 ' + n(v.R), 'C2 out 0 ' + n(v.C), '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]); },
    twint: function (v, r) { var f0 = pos(r.f0, 1000), R = v.R, C = v.C; return end(['* Twin-T notch filter', 'V1 in 0 AC 1', 'R1 in a ' + n(R), 'R2 a out ' + n(R), 'C3 a 0 ' + n(2 * C), 'C1 in b ' + n(C), 'C2 b out ' + n(C), 'R3 b 0 ' + n(R / 2), 'R4 out 0 1meg', '.ac dec 100 ' + n(f0 / 20) + ' ' + n(f0 * 20)]); },
    sallen: function (v, r) { var f0 = pos(r.f0, 1000); return end(['* Sallen-Key low-pass (unity gain)', 'Vin in 0 AC 1', 'R1 in a ' + n(v.R1), 'R2 a b ' + n(v.R2), 'C1 a out ' + n(v.C1), 'C2 b 0 ' + n(v.C2), 'E1 out 0 b 0 1', '.ac dec 50 ' + n(f0 / 20) + ' ' + n(f0 * 20)]); },

    /* ---------- 7. Rectifiers & power ---------- */
    hwr: function (v) { return end(['* Half-wave rectifier', 'V1 in 0 SIN(0 ' + n(v.Vrms * 1.4142) + ' 50)', 'D1 in out DX', 'R1 out 0 ' + n(v.RL), DX, '.tran 0.1m 60m']); },
    fwr: function (v) { return end(['* Full-wave bridge rectifier', 'V1 a b SIN(0 ' + n(v.Vrms * 1.4142) + ' ' + n(v.f) + ')', 'R1 b 0 1meg', 'D1 a p DX', 'D2 b p DX', 'D3 0 a DX', 'D4 0 b DX', 'R2 p 0 ' + n(v.RL), DX, tr(3 / v.f, 0.1e-3)]); },
    fwrc: function (v) { return end(['* Bridge rectifier with reservoir capacitor', 'V1 a b SIN(0 ' + n(v.Vp) + ' ' + n(v.f) + ')', 'R1 b 0 1meg', 'D1 a p DX', 'D2 b p DX', 'D3 0 a DX', 'D4 0 b DX', 'C1 p 0 ' + n(v.C), 'R2 p 0 ' + n(v.RL), DX, tr(5 / v.f, 0.1e-3)]); },
    clip: function (v) { return end(['* Biased diode clipper', 'V1 in 0 SIN(0 ' + n(v.Vp) + ' 1k)', 'Vb ref 0 DC ' + n(v.Vb), 'R1 in out 1k', 'D1 out ref DX', DX, '.tran 5u 3m']); },
    dbl: function (v) { return end(['* Voltage doubler', 'V1 in 0 SIN(0 ' + n(v.Vrms * 1.4142) + ' 50)', 'C1 in a 100u', 'D1 0 a DX', 'D2 a out DX', 'C2 out 0 100u', 'R1 out 0 10k', DX, '.tran 0.1m 200m']); },
    linreg: function (v) { var R = pos(v.Vout / Math.max(v.Iout, 1e-3), 10); return end(['* Linear regulator as a series-pass transistor', 'Vin vin 0 DC ' + n(v.Vin), 'R1 vin b 1k', 'DZ1 0 b ZD', 'Q1 vin b out QN', 'RL out 0 ' + n(R), '.model ZD D(Is=1n N=1 Bv=' + n(v.Vout + 0.7) + ' Ibv=1m)', QN + '100)', '.op', '.dc Vin 0 ' + n(v.Vin) + ' ' + n(v.Vin / 40)]); },
    buck: function (v, r) { var D = cl(r.D, 0.05, 0.95), T = 1 / v.f, R = pos(v.Vout / Math.max(v.Iout, 1e-3), 5); return end(['* Buck converter (switch driven by PWM)', 'Vin vin 0 DC ' + n(v.Vin), 'Vg g 0 PULSE(0 5 0 5n 5n ' + n(D * T) + ' ' + n(T) + ')', 'S1 vin sw g 0 SWM', 'D1 0 sw DX', 'L1 sw out ' + n(v.L), 'C1 out 0 100u IC=0', 'RL out 0 ' + n(R), '.model SWM SW(Ron=0.05 Roff=10meg Vt=2.5 Vh=0.1)', DX, '.tran ' + n(T / 50) + ' ' + n(T * 150) + ' uic']); },
    boost: function (v, r) { var D = cl(r.D, 0.05, 0.9), T = 1 / v.f, R = pos(v.Vout / Math.max(v.Iout, 1e-3), 20); return end(['* Boost converter (switch driven by PWM)', 'Vin vin 0 DC ' + n(v.Vin), 'Vg g 0 PULSE(0 5 0 5n 5n ' + n(D * T) + ' ' + n(T) + ')', 'L1 vin sw ' + n(v.L), 'S1 sw 0 g 0 SWM', 'D1 sw out DX', 'C1 out 0 100u IC=0', 'RL out 0 ' + n(R), '.model SWM SW(Ron=0.05 Roff=10meg Vt=2.5 Vh=0.1)', DX, '.tran ' + n(T / 50) + ' ' + n(T * 200) + ' uic']); },
    battrun: function (v) { return end(['* Battery driving a load of ' + n(v.I) + ' A', 'Vb in 0 DC 3.7', 'Rint in out 0.1', 'RL out 0 ' + n(pos(3.6 / Math.max(v.I, 1e-4), 24)), '.op']); },
    thermal: function (v) { var R = pos(24 / Math.max(v.P, 0.1), 10); return end(['* Power dissipated in a heat-sinked resistor', 'V1 in 0 DC 24', 'R1 in 0 ' + n(R), '.op', '.dc V1 0 24 2']); },
    loadreg: function (v) { var Rint = pos((v.Vnl - v.Vfl) / Math.max(v.Ifl, 1e-3), 0.1), RL = pos(v.Vfl / Math.max(v.Ifl, 1e-3), 10); return end(['* Supply output resistance', 'Vs in 0 DC ' + n(v.Vnl), 'Rout in out ' + n(Rint), 'RL out 0 ' + n(RL), '.op', '.dc Vs 0 ' + n(v.Vnl) + ' ' + n(v.Vnl / 12)]); },

    /* ---------- 8. Transistors ---------- */
    bjtfix: function (v) { return end(['* BJT fixed bias', 'Vcc vcc 0 DC ' + n(v.Vcc), 'Rb vcc b ' + n(v.Rb), 'Rc vcc c ' + n(v.Rc), 'Q1 c b 0 QN', QN + n(v.beta) + ')', '.op', '.dc Vcc 0 ' + n(v.Vcc) + ' ' + n(v.Vcc / 24)]); },
    bjtvd: function (v) { return end(['* BJT voltage-divider bias', 'Vcc vcc 0 DC ' + n(v.Vcc), 'R1 vcc b ' + n(v.R1), 'R2 b 0 ' + n(v.R2), 'Rc vcc c ' + n(v.Rc), 'Re e 0 ' + n(v.Re), 'Q1 c b e QN', QN + n(v.beta) + ')', '.op', '.dc Vcc 0 ' + n(v.Vcc) + ' ' + n(v.Vcc / 24)]); },
    bjtsw: function (v, r) { var Rc = pos(5 / Math.max(v.Ic, 1e-4), 50); return end(['* BJT as a switch', 'Vcc vcc 0 DC 5', 'Vin in 0 PULSE(0 ' + n(v.Vin) + ' 0 1u 1u 1m 2m)', 'Rb in b ' + n(pos(r.Rstd || r.Rb, 4700)), 'Rc vcc c ' + n(Rc), 'Q1 c b 0 QN', QN + n(v.beta) + ')', '.tran 10u 4m']); },
    ef: function (v) { return end(['* Emitter follower', 'Vcc vcc 0 DC 12', 'Vin in 0 DC ' + n(v.Vb), 'Q1 vcc in e QN', 'Re e 0 ' + n(v.Re), QN + n(v.beta) + ')', '.op', '.dc Vin 0 ' + n(Math.max(v.Vb * 2, 1)) + ' ' + n(Math.max(v.Vb * 2, 1) / 40)]); },
    ce: function (v) { var Ic = pos(v.Ic, 1e-3), Rb = pos((12 - 0.7) / (Ic / 100), 100000); return end(['* Common-emitter amplifier', 'Vcc vcc 0 DC 12', 'Vin in 0 SIN(0 5m 1k) AC 1', 'Cin in b 10u', 'Rb vcc b ' + n(Rb), 'Rc vcc c ' + n(v.Rc), 'Q1 c b e QN', 'Re e 0 ' + n(Math.max(v.Re, 1e-3)), 'Cout c out 10u', 'RL out 0 ' + n(v.RL), QN + '100)', '.op', '.tran 10u 3m', '.ac dec 20 10 1meg']); },
    nmos: function (v) { return end(['* NMOS common-source bias', 'Vdd vdd 0 DC ' + n(v.Vdd), 'Vg g 0 DC ' + n(v.Vgs), 'Rd vdd d ' + n(v.Rd), 'M1 d g 0 0 NM W=20u L=1u', '.model NM NMOS(Vto=' + n(v.Vto) + ' Kp=' + n(Math.max(v.K, 1e-6) * 2) + ' Lambda=0.02)', '.op', '.dc Vg 0 ' + n(Math.max(v.Vgs * 1.5, 1)) + ' 0.05']); },
    mossw: function (v) { var T = 1 / v.f; return end(['* MOSFET switching (low-side switch)', 'Vbus bus 0 DC ' + n(v.Vbus), 'Vg g 0 PULSE(0 10 0 ' + n(v.tsw) + ' ' + n(v.tsw) + ' ' + n(T / 2) + ' ' + n(T) + ')', 'RL bus d ' + n(pos(v.Vbus / Math.max(v.Id, 0.1), 5)), 'M1 d g 0 0 NM W=1m L=1u', '.model NM NMOS(Vto=3 Kp=50m Lambda=0.01)', '.tran ' + n(T / 200) + ' ' + n(3 * T)]); },
    relay: function (v, r) { return end(['* Relay driver', 'Vcc vcc 0 DC ' + n(v.Vcc), 'Vin in 0 PULSE(0 ' + n(v.Vin) + ' 0 1u 1u 5m 10m)', 'Rb in b ' + n(pos(r.Rb, 4700)), 'RCOIL vcc c ' + n(v.Rcoil), 'Lcoil c c2 100m', 'Q1 c2 b 0 QN', 'D1 c2 vcc DX', QN + n(v.beta) + ')', DX, '.tran 50u 20m']); },
    gm: function (v) { return end(['* Transistor biased at Ic = ' + n(v.Ic) + ' A', 'Vcc vcc 0 DC 12', 'Ib 0 b DC ' + n(v.Ic / v.beta), 'Rc vcc c ' + n(pos(6 / Math.max(v.Ic, 1e-5), 3000)), 'Q1 c b 0 QN', QN + n(v.beta) + ')', '.op']); },
    mirror: function (v) { var m = cl(v.ratio, 1, 5); return end(['* BJT current mirror', 'Vcc vcc 0 DC ' + n(v.Vcc), 'R1 vcc c1 ' + n(v.Rref), 'Q1 c1 c1 0 QN', 'Q2 out c1 0 QN', 'R2 vcc out ' + n(pos(v.Rref / m, 1000)), QN + n(v.beta) + ')', '.op', '.dc Vcc 0 ' + n(v.Vcc) + ' ' + n(v.Vcc / 24)]); },

    /* ---------- 9. Op-amps ---------- */
    inv: function (v) { return end(['* Inverting amplifier', 'Vin in 0 DC ' + n(v.Vin), 'R1 in inv ' + n(v.Rin), 'Rf inv out ' + n(v.Rf), 'E1 out 0 0 inv 100000', '.op', '.dc Vin -1 1 0.1']); },
    noninv: function (v) { return end(['* Non-inverting amplifier', 'Vin in 0 DC ' + n(v.Vin), 'Rf out inv ' + n(v.Rf), 'Rg inv 0 ' + n(v.R1), 'E1 out 0 in inv 100000', '.op', '.dc Vin -1 1 0.1']); },
    sum: function (v) { return end(['* Summing amplifier', 'V1 a 0 DC ' + n(v.V1), 'V2 b 0 DC ' + n(v.V2), 'V3 c 0 DC ' + n(v.V3), 'R1 a inv ' + n(v.R1), 'R2 b inv ' + n(v.R2), 'R3 c inv ' + n(v.R3), 'Rf inv out ' + n(v.Rf), 'E1 out 0 0 inv 100000', '.op']); },
    diffamp: function (v) { return end(['* Difference amplifier', 'V1 a 0 DC ' + n(v.V1), 'V2 b 0 DC ' + n(v.V2), 'R1 a inv ' + n(v.R1), 'Rf inv out ' + n(v.Rf), 'R3 b np ' + n(v.R1), 'R4 np 0 ' + n(v.Rf), 'E1 out 0 np inv 100000', '.op']); },
    intg: function (v) { var tau = v.R * v.C; return end(['* Op-amp integrator', 'Vin in 0 PULSE(-' + n(v.Vin) + ' ' + n(v.Vin) + ' 0 1n 1n ' + n(2 * tau) + ' ' + n(4 * tau) + ')', 'R1 in inv ' + n(v.R), 'C1 inv out ' + n(v.C), 'Rf inv out 10meg', 'E1 out 0 0 inv 100000', tr(8 * tau)]); },
    diffr: function (v) { var tau = v.R * v.C; return end(['* Op-amp differentiator', 'Vin in 0 PWL(0 0 ' + n(10 * tau) + ' 1 ' + n(20 * tau) + ' 0 ' + n(30 * tau) + ' 1 ' + n(40 * tau) + ' 0)', 'Rs in x 100', 'C1 x inv ' + n(v.C), 'Rf inv out ' + n(v.R), 'E1 out 0 0 inv 100000', tr(40 * tau)]); },
    inamp: function (v) { return end(['* Instrumentation amplifier (3 op-amps)', 'V1 a 0 DC ' + n(v.Vd / 2), 'V2 b 0 DC -' + n(v.Vd / 2), 'Rg n1 n2 ' + n(v.Rg), 'R1a o1 n1 ' + n(v.R1), 'R1b n2 o2 ' + n(v.R1), 'E1 o1 0 a n1 100000', 'E2 o2 0 b n2 100000', 'R2a o1 m1 ' + n(v.R2), 'R3a m1 out ' + n(v.R3), 'R2b o2 m2 ' + n(v.R2), 'R3b m2 0 ' + n(v.R3), 'E3 out 0 m2 m1 100000', '.op']); },
    gbw: function (v) { var A = Math.max(v.Av, 1.01); return end(['* Non-inverting op-amp stage, closed-loop gain ' + n(A), 'Vin in 0 AC 1', 'Rf out inv ' + n(1000 * (A - 1)), 'Rg inv 0 1k', 'E1 out 0 in inv 100000', '.ac dec 50 ' + n(v.GBW / A / 100) + ' ' + n(v.GBW)]); },
    slew: function (v) { return end(['* Op-amp follower driven by a fast sine', 'Vin in 0 SIN(0 ' + n(v.Vp) + ' ' + n(v.f) + ')', 'E1 out 0 in out 100000', 'RL out 0 10k', tr(rpk(v.f, 3))]); },
    dbcalc: function (v) { var A = pos(v.Vout / Math.max(v.Vin, 1e-9), 10); return end(['* Amplifier with voltage gain ' + n(A), 'Vin in 0 DC ' + n(v.Vin), 'E1 out 0 in 0 ' + n(A), 'RL out 0 1k', '.op', '.dc Vin 0 ' + n(v.Vin * 2) + ' ' + n(v.Vin / 5)]); },

    /* ---------- 10. 555 & oscillators ---------- */
    t555a: function (v, r) { var T = pos(r.T, 1); return end(['* 555 astable', 'VCC vcc 0 DC 5', 'X1 0 trig out vcc ctrl trig disch vcc NE555', 'R1 vcc disch ' + n(v.R1), 'R2 disch trig ' + n(v.R2), 'C1 trig 0 ' + n(v.C) + ' IC=0', 'C2 ctrl 0 10n', 'R_led out led_anode 330', 'D_led led_anode 0 RED_LED', '.model RED_LED D(Is=1e-19 N=1.6 Rs=2.5 Cjo=20p)', tr(4 * T, T / 400) + ' uic']); },
    t555m: function (v, r) { var T = pos(r.T, 1e-3); return end(['* 555 monostable (one-shot)', 'VCC vcc 0 DC ' + n(v.Vcc), 'Vtrg tin 0 PULSE(' + n(v.Vcc) + ' 0 ' + n(T / 5) + ' 1u 1u ' + n(T / 20) + ' ' + n(T * 10) + ')', 'Ct tin trig 10n', 'Rp vcc trig 100k', 'X1 0 trig out vcc ctrl dis dis vcc NE555', 'Rt vcc dis ' + n(v.R), 'Ctm dis 0 ' + n(v.C) + ' IC=0', 'Cc ctrl 0 10n', 'Rl out 0 10k', tr(T * 3, T / 400) + ' uic']); },
    t555d: function (v, r) { var T = pos(r.T, 1e-3), R1 = pos(r.R1, 1000), R2 = pos(r.R2, 10000); return end(['* 555 astable (designed)', 'VCC vcc 0 DC 5', 'X1 0 trig out vcc ctrl trig disch vcc NE555', 'R1 vcc disch ' + n(R1), 'R2 disch trig ' + n(R2), 'C1 trig 0 ' + n(v.C) + ' IC=0', 'C2 ctrl 0 10n', 'R_led out led_anode 330', 'D_led led_anode 0 RED_LED', '.model RED_LED D(Is=1e-19 N=1.6 Rs=2.5 Cjo=20p)', tr(5 * T, T / 400) + ' uic']); },
    phaseosc: function (v) { return end(['* RC phase-shift network (3 sections), driven by a sine at f0', 'V1 in 0 AC 1', 'C1 in a ' + n(v.C), 'R1 a 0 ' + n(v.R), 'C2 a b ' + n(v.C), 'R2 b 0 ' + n(v.R), 'C3 b out ' + n(v.C), 'R3 out 0 ' + n(v.R), '.ac dec 100 ' + n(1 / (2 * Math.PI * 2.45 * v.R * v.C) / 20) + ' ' + n(1 / (2 * Math.PI * 2.45 * v.R * v.C) * 20)]); },
    colpitts: function (v, r) { var f = pos(r.f, 1e6); return end(['* Colpitts LC tank (series C1-C2, kicked by a current pulse)', 'I1 0 a PULSE(0 1m 0 1n 1n ' + n(0.05 / f) + ' 1)', 'L1 a 0 ' + n(v.L), 'C1 a m ' + n(v.C1), 'C2 m 0 ' + n(v.C2), 'Rp a 0 100k', tr(15 / f, 1 / f / 100)]); }
  };

  /* Schmitt trigger: build it with a real comparator-style E source and a limiter so the SPICE file solves */
  B.schmitt = function (v) {
    var k = cl(v.R2 / (v.R1 + v.R2), 0.01, 0.99);
    return end(['* Inverting Schmitt trigger, Vsat = ' + n(v.Vsat) + ' V', 'Vin in 0 SIN(0 ' + n(Math.max(v.Vsat * 0.9, 1)) + ' 1k)', 'Vsat vs 0 DC ' + n(v.Vsat), 'Vneg vn 0 DC -' + n(v.Vsat),
      'E1 x 0 np in 1000', 'D1 x vs DX', 'D2 vn x DX', 'Rx x out 10', 'R1 out np ' + n(v.R1), 'R2 np 0 ' + n(v.R2), 'Rl out 0 100k', DX, '.tran 5u 3m']);
  };

  /* generic fallback: a simple divider so the simulator always shows something */
  function fallback() { return end(['* Sample circuit', 'V1 in 0 DC 10', 'R1 in out 1k', 'R2 out 0 1k', '.op', '.dc V1 0 10 1']); }

  /* ---------- meters: Ammeter, Voltmeter and DMM (volts, amps, ohms) are added to EVERY sample circuit ----------
     Simulator names:  VAMn = Ammeter (in series)   RVMn = Voltmeter (across a part)
                       RDMMDVn / RDMMAVn = DMM volts DC / AC      VDMMDAn / VDMMAAn = DMM amps DC / AC (in series)
                       VDMMOHn = DMM ohms (0.4 V test source, the part must be unpowered)  */
  var METER = /^(VAM|RVM|RDMM|VDMM|IDMM|RMEAS)/i, OUTPREF = ['out', 'vout', 'load', 'y', 'mid', 'p', 'led_anode', 'n2'];
  function isVal(t) { return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(f|p|n|u|m|k|meg|g|t)?$/i.test(t || ''); }
  function instrument(net, id) {
    var L = net.split('\n'), endAt = -1, i, t, k;
    for (i = L.length - 1; i >= 0; i--) if (/^\s*\.end\s*$/i.test(L[i])) { endAt = i; break; }
    if (endAt < 0) endAt = L.length;
    var add = [], tok = function (l) { return l.trim().split(/\s+/); };
    var isEl = function (l, re) { var x = l.trim(); return x && x.charAt(0) !== '*' && x.charAt(0) !== '.' && re.test(x) && !METER.test(x); };
    /* the main supply: first voltage source */
    var vi = -1; for (i = 0; i < L.length; i++) if (isEl(L[i], /^V/i)) { vi = i; break; }
    var ac = vi >= 0 && /\b(SIN|AC)\b/i.test(L[vi]);
    var P = '', N = '0';
    if (vi >= 0) { t = tok(L[vi]); P = t[1]; N = t[2]; if (P === '0') { P = t[2]; N = '0'; } }
    /* node use count (not ground, not the supply node) */
    var cnt = {}, order = [];
    L.forEach(function (l) { if (!isEl(l, /^[RLCD]/i) && !isEl(l, /^[QMXEGFH]/i)) return; t = tok(l); var np = /^[QM]/i.test(l) ? 4 : (/^[RLCD]/i.test(l) ? 3 : t.length); for (k = 1; k < np && k < t.length; k++) { if (t[k] === '0' || /^[A-Z_]+$/.test(t[k]) && /^ne555|xfmr/i.test(t[k])) continue; if (!(t[k] in cnt)) { cnt[t[k]] = 0; order.push(t[k]); } cnt[t[k]]++; } });
    var O = null;
    for (i = 0; i < OUTPREF.length && !O; i++) if (OUTPREF[i] in cnt && OUTPREF[i] !== P) O = OUTPREF[i];
    if (!O) { var best = 0; order.forEach(function (nm) { if (nm !== P && cnt[nm] > best) { best = cnt[nm]; O = nm; } }); }
    if (!O) O = P || 'a';
    /* helper: put a 0 V meter in series with element line `idx` at the terminal that sits on node `nd` */
    var serial = function (idx, nd, meter, nn) {
      t = tok(L[idx]); var p = t[1] === nd ? 1 : 2; if (t[p] !== nd) return false;
      t[p] = nn; L[idx] = t.join(' '); add.push(meter + ' ' + nd + ' ' + nn + ' DC 0'); return true;
    };
    var two = function (l) { t = tok(l); return /^[RLCD]/i.test(l.trim()) ? t : null; };
    var amDone = false, dmDone = false;
    /* Ammeter: in series with the supply (total current) */
    if (vi >= 0 && P) { t = tok(L[vi]); var pi2 = t[1] === P ? 1 : 2; t[pi2] = 'sm1'; L[vi] = t.join(' '); add.push('VAM1 sm1 ' + P + ' DC 0'); amDone = true; }
    /* DMM amps: in series with the load element on the output node (a second measuring point) */
    var cand = -1, cand2 = -1;
    for (i = 0; i < L.length; i++) if (isEl(L[i], /^[RLCD]/i)) { t = tok(L[i]); if (t[1] === O || t[2] === O) { if ((t[1] === '0' || t[2] === '0') && cand < 0) cand = i; if (cand2 < 0) cand2 = i; } }
    if (cand < 0) cand = cand2;
    var dmName = ac ? 'VDMMAA1' : 'VDMMDA1';
    if (cand >= 0 && serial(cand, O, dmName, 'dm1')) dmDone = true;
    if (!amDone) {            /* only current sources: put the Ammeter in the first element too */
      for (i = 0; i < L.length && !amDone; i++) if (isEl(L[i], /^[RLCD]/i) && i !== cand) { t = tok(L[i]); var nd = t[1] !== '0' ? t[1] : t[2]; if (serial(i, nd, 'VAM1', 'sm1')) amDone = true; }
      if (!amDone && cand >= 0) { /* single element: Ammeter next to the DMM */ t = tok(L[cand]); }
    }
    if (!dmDone && vi >= 0) { /* no suitable load element: DMM amps beside the Ammeter in the supply path */
      t = tok(L[vi]); var q = 'sm1'; t[t[1] === 'sm1' ? 1 : 2] = 'dm1'; L[vi] = t.join(' ');
      add = add.map(function (m) { return m.indexOf('VAM1 sm1 ' + P) === 0 ? 'VAM1 sm1 dm1 DC 0' : m; });
      add.push(dmName + ' dm1 ' + P + ' DC 0'); dmDone = true;
    }
    /* Voltmeter on the output / load node, DMM volts across the supply */
    add.push('RVM1 ' + O + ' 0 10meg');
    if (vi >= 0 && P) add.push((ac ? 'RDMMAV1 ' : 'RDMMDV1 ') + P + ' ' + N + ' 10meg');
    else add.push((ac ? 'RDMMAV1 ' : 'RDMMDV1 ') + O + ' 0 10meg');
    /* DMM ohms: the circuit is powered, so it measures an unpowered copy of the main resistor on its own island */
    var rv = '1k'; for (i = 0; i < L.length; i++) if (isEl(L[i], /^R/i)) { t = tok(L[i]); if (t.length > 3 && isVal(t[3])) { rv = t[3]; break; } }
    add.push('* DMM ohms: reads an unpowered copy of the first resistor (a DMM cannot measure resistance in a powered circuit)', 'VDMMOH1 ohm_a 0 DC 0.4', 'RMEAS1 ohm_a 0 ' + rv);
    var at = endAt; for (i = 0; i < endAt; i++) if (/^\s*\./.test(L[i])) { at = i; break; }   /* meters go above the first .model / .op / .tran line */
    L.splice.apply(L, [at, 0].concat(add));
    return L.join('\n');
  }

  g.CALC_METERS = true;
  g.CALC_NET = function (id, v, r) {
    var net;
    try { net = (B[id] || fallback)(v || {}, r || {}); } catch (e) { net = fallback(); }
    if (g.CALC_METERS === false) return net;
    try { return instrument(net, id); } catch (e) { return net; }
  };
  g.CALC_NET_HAS = function (id) { return !!B[id]; };
})(window);
