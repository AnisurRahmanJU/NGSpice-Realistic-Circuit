/* calc-data.js — 100 circuit calculators for calc.html
   G(category, icon)                         starts a category
   C(id, title, description, inputs, steps)  adds a calculator
     inputs : 'key~Label~unit~default;key~Label~unit~default'
     steps  : ['key~Label~unit~expression~note~display-override', …]   (each step may use inputs and earlier steps)
              unit "text" = the expression returns a sentence.  Expressions: + - * / ^ ( ) sqrt exp ln log10 sin cos tan asin acos atan atan2 abs min max deg PI e12 e12dn
              constants: eps0 mu0 Vt                                                                               */
(function (g) {
  var cats = [], L = [], cur = -1;
  function G(n, i) { cats.push({ n: n, i: i }); cur = cats.length - 1; }
  function parseIns(ins) { return ins.split(';').map(function (s) { var a = s.split('~'); return { k: a[0], l: a[1], u: a[2], d: a[3] }; }); }
  function parseOuts(outs) { return outs.map(function (s) { var a = s.split('~'); return { k: a[0], l: a[1], u: a[2], e: a[3], n: a[4] || '', s: a[5] || '' }; }); }
  function C(id, t, d, ins, outs) {
    var item = { id: id, t: t, d: d, cat: cur, ins: parseIns(ins), outs: parseOuts(outs) };
    L.push(item);
    if (MULTI[id]) multiInit(item, MULTI[id]);
  }

  /* ---------- "Add More" calculators ----------
     Six calculators (resistor / capacitor / inductor, in series / in parallel) let the person add more parts of the same kind.
       item.multi = { pre:'R', word:'resistor', mode:'series'|'parallel', unit, min, max, def, n }   n = parts shown now
       item.setCount(N)   rebuilds item.ins (R1 … RN + the source input) and item.outs (formulas for N parts)
     calc.js shows the "Add More" button; calc-sim.js draws N parts in the sample circuit (it counts R1, R2 … in the values). */
  var ORD = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
  function seq(N) { var a = [], i; for (i = 1; i <= N; i++) a.push(i); return a; }
  function jn(N, f, sep) { return seq(N).map(f).join(sep); }
  var MULTI = {
    series: {
      pre: 'R', word: 'resistor', mode: 'series', unit: 'Ω', tail: 'V~Source voltage~V~12', first: true,
      defs: ['1k', '2.2k', '4.7k', '10k', '22k', '47k', '100k', '3.3k', '6.8k', '1.5k'],
      lab: function (i) { return ORD[i - 1] + ' resistor'; },
      outs: function (N) {
        var o = ['Rt~Total resistance~Ω~' + jn(N, function (i) { return 'R' + i; }, '+'), 'I~Loop current~A~V/Rt'];
        seq(N).forEach(function (i) { o.push('V' + i + '~Voltage across R' + i + '~V~I*R' + i + (i === N ? '~' + jn(N, function (j) { return 'V' + j; }, ' + ') + ' must equal the source voltage.' : '')); });
        o.push('P~Total power~W~V*I'); return o;
      }
    },
    parallel: {
      pre: 'R', word: 'resistor', mode: 'parallel', unit: 'Ω', tail: 'V~Source voltage~V~12', first: true,
      defs: ['1k', '2.2k', '4.7k', '10k', '22k', '47k', '100k', '3.3k', '6.8k', '1.5k'],
      lab: function (i) { return ORD[i - 1] + ' resistor'; },
      outs: function (N) {
        var o = ['Rp~Equivalent resistance~Ω~1/(' + jn(N, function (i) { return '1/R' + i; }, '+') + ')'];
        seq(N).forEach(function (i) { o.push('I' + i + '~Current in R' + i + '~A~V/R' + i); });
        o.push('It~Total current~A~' + jn(N, function (i) { return 'I' + i; }, '+'), 'P~Total power~W~V*It'); return o;
      }
    },
    capser: {
      pre: 'C', word: 'capacitor', mode: 'series', unit: 'F', tail: 'V~Applied voltage~V~12',
      defs: ['10u', '22u', '47u', '100u', '4.7u', '3.3u', '2.2u', '1u', '6.8u', '15u'],
      lab: function (i) { return 'C' + i; },
      outs: function (N) {
        var o = ['Ct~Total capacitance~F~1/(' + jn(N, function (i) { return '1/C' + i; }, '+') + ')', 'Q~Charge on each capacitor~C~Ct*V'];
        seq(N).forEach(function (i) { o.push('V' + i + '~Voltage across C' + i + '~V~Q/C' + i); }); return o;
      }
    },
    cappar: {
      pre: 'C', word: 'capacitor', mode: 'parallel', unit: 'F', tail: 'V~Applied voltage~V~12',
      defs: ['10u', '22u', '47u', '100u', '4.7u', '3.3u', '2.2u', '1u', '6.8u', '15u'],
      lab: function (i) { return 'C' + i; },
      outs: function (N) { return ['Ct~Total capacitance~F~' + jn(N, function (i) { return 'C' + i; }, '+'), 'Q~Total charge~C~Ct*V', 'E~Stored energy~J~0.5*Ct*V^2']; }
    },
    indser: {
      pre: 'L', word: 'inductor', mode: 'series', unit: 'H', tail: 'I~Current~A~2',
      defs: ['10m', '22m', '47m', '100m', '4.7m', '33m', '15m', '68m', '5m', '3.3m'],
      lab: function (i) { return 'L' + i; },
      outs: function (N) { return ['Lt~Total inductance~H~' + jn(N, function (i) { return 'L' + i; }, '+'), 'E~Stored energy~J~0.5*Lt*I^2']; }
    },
    indpar: {
      pre: 'L', word: 'inductor', mode: 'parallel', unit: 'H', tail: 'dI~Current change rate~A/s~1000',
      defs: ['10m', '22m', '47m', '100m', '4.7m', '33m', '15m', '68m', '5m', '3.3m'],
      lab: function (i) { return 'L' + i; },
      outs: function (N) { return ['Lt~Total inductance~H~1/(' + jn(N, function (i) { return '1/L' + i; }, '+') + ')', 'V~Voltage across the group~V~Lt*dI~V = L × di/dt']; }
    }
  };
  function multiInit(item, cfg) {
    item.multi = { pre: cfg.pre, word: cfg.word, mode: cfg.mode, unit: cfg.unit, min: 2, max: 10, def: 3, n: 3 };
    item.setCount = function (N) {
      var m = item.multi; N = Math.round(Number(N)); if (!isFinite(N)) N = m.def;
      N = Math.max(m.min, Math.min(m.max, N)); m.n = N;
      var parts = seq(N).map(function (i) { return cfg.pre + i + '~' + cfg.lab(i) + '~' + cfg.unit + '~' + cfg.defs[i - 1]; });
      item.ins = parseIns((cfg.first ? [cfg.tail].concat(parts) : parts.concat(cfg.tail)).join(';'));   /* source input first (resistors) or last (C, L) - as before */
      item.outs = parseOuts(cfg.outs(N));
      return N;
    };
    item.setCount(3);
  }

  /* ============================ 1. DC CIRCUITS (15) ============================ */
  G('DC Circuits', 'fa-bolt');
  C('ohm', 'Ohm’s Law & Power', 'Current, power and conductance when a voltage is applied across one resistor.',
    'V~Source voltage~V~12;R~Resistance~Ω~470',
    ['I~Current~A~V/R', 'P~Power~W~V*I~Power turned into heat in the resistor.', 'G~Conductance~S~1/R']);
  C('series', 'Series Resistors', 'Total resistance, the single loop current and the voltage across each resistor (KVL).',
    'V~Source voltage~V~12;R1~First resistor~Ω~1k;R2~Second resistor~Ω~2.2k;R3~Third resistor~Ω~4.7k',
    ['Rt~Total resistance~Ω~R1+R2+R3', 'I~Loop current~A~V/Rt', 'V1~Voltage across R1~V~I*R1', 'V2~Voltage across R2~V~I*R2', 'V3~Voltage across R3~V~I*R3~V1 + V2 + V3 must equal the source voltage.', 'P~Total power~W~V*I']);
  C('parallel', 'Parallel Resistors', 'Equivalent resistance and the current in each branch (KCL).',
    'V~Source voltage~V~12;R1~First resistor~Ω~1k;R2~Second resistor~Ω~2.2k;R3~Third resistor~Ω~4.7k',
    ['Rp~Equivalent resistance~Ω~1/(1/R1+1/R2+1/R3)', 'I1~Current in R1~A~V/R1', 'I2~Current in R2~A~V/R2', 'I3~Current in R3~A~V/R3', 'It~Total current~A~I1+I2+I3', 'P~Total power~W~V*It']);
  C('divider', 'Voltage Divider', 'Output voltage of two resistors in series, taken across the lower one.',
    'Vin~Input voltage~V~12;R1~Upper resistor~Ω~10k;R2~Lower resistor~Ω~4.7k',
    ['Vout~Output voltage~V~Vin*R2/(R1+R2)', 'I~Divider current~A~Vin/(R1+R2)', 'P~Total power~W~Vin*I']);
  C('loadeddiv', 'Loaded Voltage Divider', 'A load resistor in parallel with R2 pulls the output down. See how big the error is.',
    'Vin~Input voltage~V~12;R1~Upper resistor~Ω~10k;R2~Lower resistor~Ω~10k;RL~Load resistance~Ω~10k',
    ['Vun~Unloaded output~V~Vin*R2/(R1+R2)', 'Rb~R2 in parallel with RL~Ω~R2*RL/(R2+RL)', 'Vout~Loaded output~V~Vin*Rb/(R1+Rb)', 'err~Loading error~%~(Vun-Vout)/Vun*100', 'IL~Load current~A~Vout/RL']);
  C('idiv', 'Current Divider', 'How a total current splits between two parallel resistors.',
    'It~Total current~A~10m;R1~First resistor~Ω~1k;R2~Second resistor~Ω~3k',
    ['I1~Current in R1~A~It*R2/(R1+R2)~The smaller resistor carries the larger share.', 'I2~Current in R2~A~It*R1/(R1+R2)', 'Vb~Voltage across both~V~I1*R1']);
  C('wheat', 'Wheatstone Bridge', 'Two dividers side by side. The bridge is balanced when both midpoints have the same voltage.',
    'Vs~Supply voltage~V~10;R1~R1 (top left)~Ω~1k;R2~R2 (bottom left)~Ω~1k;R3~R3 (top right)~Ω~1k;R4~R4 (bottom right)~Ω~1.1k',
    ['Va~Left midpoint~V~Vs*R2/(R1+R2)', 'Vb~Right midpoint~V~Vs*R4/(R3+R4)', 'Vab~Bridge output~V~Va-Vb', 'bal~Balance check R1/R2 − R3/R4~~R1/R2-R3/R4~Zero means the bridge is balanced.']);
  C('thev', 'Thevenin Equivalent', 'Replace a divider network by one source and one resistor, then find the load current.',
    'Vs~Source voltage~V~12;R1~Series resistor~Ω~1k;R2~Shunt resistor~Ω~2k;RL~Load resistance~Ω~1k',
    ['Vth~Thevenin voltage~V~Vs*R2/(R1+R2)', 'Rth~Thevenin resistance~Ω~R1*R2/(R1+R2)~Source shorted, so R1 and R2 are in parallel.', 'IL~Load current~A~Vth/(Rth+RL)', 'VL~Load voltage~V~IL*RL']);
  C('mpt', 'Maximum Power Transfer', 'A load takes the most power when its resistance equals the source resistance.',
    'Vth~Source voltage~V~12;Rth~Source resistance~Ω~50',
    ['RL~Best load resistance~Ω~Rth', 'I~Current~A~Vth/(Rth+RL)', 'Pmax~Maximum load power~W~Vth^2/(4*Rth)', 'eta~Efficiency~%~RL/(Rth+RL)*100~Only 50 % at maximum power transfer.']);
  C('nodal', 'Two Sources (Node Voltage)', 'Two batteries feeding one node through R1 and R2, with R3 to ground. One node equation solves it.',
    'V1~Source 1~V~12;V2~Source 2~V~5;R1~R1~Ω~1k;R2~R2~Ω~2.2k;R3~R3 to ground~Ω~3.3k',
    ['Vn~Node voltage~V~(V1/R1+V2/R2)/(1/R1+1/R2+1/R3)', 'I1~Current from source 1~A~(V1-Vn)/R1', 'I2~Current from source 2~A~(V2-Vn)/R2', 'I3~Current in R3~A~Vn/R3~I3 = I1 + I2 (KCL).']);
  C('battery', 'Battery Internal Resistance', 'Find the hidden resistance inside a battery from its open-circuit and loaded voltage.',
    'Voc~Open-circuit voltage~V~9.6;Vl~Voltage under load~V~9.0;Il~Load current~A~0.5',
    ['r~Internal resistance~Ω~(Voc-Vl)/Il', 'Pint~Power lost inside~W~Il^2*r', 'Pload~Power in the load~W~Vl*Il', 'eta~Efficiency~%~Vl/Voc*100']);
  C('wire', 'Cable Voltage Drop', 'Round-trip copper cable: resistance, voltage drop and heat lost in the wire.',
    'I~Load current~A~10;Len~One-way length~m~20;A~Conductor area~mm²~2.5;rho~Resistivity~Ω·m~1.68e-8;Vs~Supply voltage~V~12',
    ['R~Round-trip resistance~Ω~rho*2*Len/(A/1e6)~Copper: ρ = 1.68×10⁻⁸ Ω·m.', 'Vd~Voltage drop~V~I*R', 'pct~Drop as share of supply~%~Vd/Vs*100', 'P~Power lost in the cable~W~I^2*R']);
  C('r2r', 'R-2R Ladder DAC (3-bit)', 'Digital code to analog voltage with a 3-bit R-2R ladder.',
    'Vref~Reference voltage~V~5;D2~Bit D2 (0 or 1)~~1;D1~Bit D1 (0 or 1)~~0;D0~Bit D0 (0 or 1)~~1',
    ['N~Decimal code~~4*D2+2*D1+D0', 'Vout~Analog output~V~Vref*N/8', 'LSB~One step (1 LSB)~V~Vref/8']);
  C('deltawye', 'Delta to Wye Conversion', 'Turn a delta (Δ) resistor triangle into the equivalent star (Y).',
    'Rab~Rab (delta)~Ω~300;Rbc~Rbc (delta)~Ω~600;Rca~Rca (delta)~Ω~900',
    ['Rsum~Sum of delta resistors~Ω~Rab+Rbc+Rca', 'Ra~Star resistor at A~Ω~Rab*Rca/Rsum', 'Rb~Star resistor at B~Ω~Rab*Rbc/Rsum', 'Rc~Star resistor at C~Ω~Rbc*Rca/Rsum']);
  C('energy', 'Energy & Electricity Cost', 'Energy used by a load over a month and what it costs.',
    'P~Power~W~100;h~Hours per day~h~5;d~Days~days~30;rate~Price per kWh~$~0.12',
    ['E~Energy used~kWh~P*h*d/1000', 'cost~Cost~$~E*rate']);

  /* ======================== 2. LED, ZENER & DIODE (8) ======================== */
  G('LED, Zener & Diode', 'fa-lightbulb');
  C('led', 'LED Series Resistor', 'The resistor that sets an LED to the current you want.',
    'Vs~Supply voltage~V~5;Vf~LED forward voltage~V~2;If~LED current~A~20m',
    ['Vr~Voltage across the resistor~V~Vs-Vf', 'R~Resistor~Ω~Vr/If', 'Rs~Next standard E12 value~Ω~e12(R)~Rounded up, so the LED current stays safe.', 'Ia~Actual LED current~A~Vr/Rs', 'Pr~Resistor power~W~If^2*R']);
  C('ledser', 'LEDs in Series', 'One resistor for a string of identical LEDs.',
    'Vs~Supply voltage~V~12;Vf~Voltage of one LED~V~2;N~Number of LEDs~~4;If~LED current~A~20m',
    ['Vl~Total LED voltage~V~N*Vf~The supply must be higher than this.', 'Vr~Voltage across the resistor~V~Vs-Vl', 'R~Resistor~Ω~Vr/If', 'P~Resistor power~W~If^2*R']);
  C('ledpar', 'LEDs in Parallel', 'Each LED branch gets its own resistor.',
    'Vs~Supply voltage~V~5;Vf~LED forward voltage~V~2;N~Number of branches~~6;If~Current per LED~A~20m',
    ['R~Resistor for each LED~Ω~(Vs-Vf)/If', 'Itot~Total supply current~A~N*If', 'Ptot~Total supply power~W~Vs*Itot', 'Pr~Power in each resistor~W~If^2*R']);
  C('zener', 'Zener Shunt Regulator', 'Check the currents and power in a zener regulator with a fixed load.',
    'Vin~Input voltage~V~12;Vz~Zener voltage~V~5.1;RL~Load resistance~Ω~1k;Rs~Series resistor~Ω~220',
    ['Is~Current through Rs~A~(Vin-Vz)/Rs', 'IL~Load current~A~Vz/RL', 'Iz~Zener current~A~Is-IL~Must stay above the knee current.', 'Pz~Zener power~W~Vz*Iz', 'Prs~Power in Rs~W~Is^2*Rs']);
  C('zenrs', 'Zener Series Resistor Design', 'Choose Rs so the zener works from the lowest to the highest input voltage.',
    'Vmin~Lowest input~V~10.8;Vmax~Highest input~V~13.2;Vz~Zener voltage~V~5.1;ILmin~Smallest load current~A~0;ILmax~Largest load current~A~20m;Izmin~Minimum zener current~A~5m',
    ['Rs~Largest usable Rs~Ω~(Vmin-Vz)/(Izmin+ILmax)', 'Izmax~Worst-case zener current~A~(Vmax-Vz)/Rs-ILmin', 'Pz~Zener power needed~W~Vz*Izmax', 'Prs~Rs power needed~W~(Vmax-Vz)^2/Rs']);
  C('drop', 'Series Dropping Resistor', 'Lower a supply to the voltage a load needs.',
    'Vs~Supply voltage~V~12;Vl~Load voltage~V~9;Il~Load current~A~100m',
    ['R~Dropping resistor~Ω~(Vs-Vl)/Il', 'P~Power in the resistor~W~(Vs-Vl)*Il', 'Pl~Power in the load~W~Vl*Il', 'eta~Efficiency~%~Vl/Vs*100']);
  C('pot', 'Potentiometer Divider', 'Output of a potentiometer wiper, with and without a load.',
    'Vin~Input voltage~V~10;Rp~Potentiometer~Ω~10k;x~Wiper position~%~25;RL~Load resistance~Ω~10k',
    ['Vun~Unloaded output~V~Vin*x/100', 'Rup~Upper part~Ω~(1-x/100)*Rp', 'Rlow~Lower part~Ω~x/100*Rp', 'Rb~Lower part in parallel with RL~Ω~Rlow*RL/(Rlow+RL)', 'Vout~Loaded output~V~Vin*Rb/(Rup+Rb)']);
  C('diodeP', 'Diode Power & Junction Temperature', 'Heat in a conducting diode and the temperature it reaches.',
    'If~Forward current~A~1;Vf~Forward voltage~V~0.7;theta~Thermal resistance~°C/W~50;Ta~Ambient temperature~°C~25',
    ['P~Power in the diode~W~Vf*If', 'dT~Temperature rise~°C~P*theta', 'Tj~Junction temperature~°C~Ta+dT']);

  /* ===================== 3. CAPACITORS & INDUCTORS (8) ===================== */
  G('Capacitors & Inductors', 'fa-battery-half');
  C('capser', 'Capacitors in Series', 'Series capacitors share the charge. The smallest one takes the largest voltage.',
    'C1~C1~F~10u;C2~C2~F~22u;C3~C3~F~47u;V~Applied voltage~V~12',
    ['Ct~Total capacitance~F~1/(1/C1+1/C2+1/C3)', 'Q~Charge on each capacitor~C~Ct*V', 'V1~Voltage across C1~V~Q/C1', 'V2~Voltage across C2~V~Q/C2', 'V3~Voltage across C3~V~Q/C3']);
  C('cappar', 'Capacitors in Parallel', 'Parallel capacitors simply add.',
    'C1~C1~F~10u;C2~C2~F~22u;C3~C3~F~47u;V~Applied voltage~V~12',
    ['Ct~Total capacitance~F~C1+C2+C3', 'Q~Total charge~C~Ct*V', 'E~Stored energy~J~0.5*Ct*V^2']);
  C('capQ', 'Capacitor Charge & Energy', 'Charge, energy and electron count stored in one capacitor.',
    'C~Capacitance~F~470u;V~Voltage~V~25',
    ['Q~Charge~C~C*V', 'E~Energy~J~0.5*C*V^2', 'N~Number of electrons~~Q/1.602e-19']);
  C('capdiel', 'Parallel-Plate Capacitor', 'Capacitance from the plate size, gap and dielectric.',
    'er~Relative permittivity~~4.7;A~Plate area~cm²~10;d~Plate gap~mm~0.5',
    ['C~Capacitance~F~eps0*er*(A/1e4)/(d/1e3)~ε₀ = 8.854×10⁻¹² F/m. Area in m², gap in m.']);
  C('indser', 'Inductors in Series', 'Series inductors add (no mutual coupling).',
    'L1~L1~H~10m;L2~L2~H~22m;L3~L3~H~47m;I~Current~A~2',
    ['Lt~Total inductance~H~L1+L2+L3', 'E~Stored energy~J~0.5*Lt*I^2']);
  C('indpar', 'Inductors in Parallel', 'Parallel inductors combine like parallel resistors.',
    'L1~L1~H~10m;L2~L2~H~22m;L3~L3~H~47m;dI~Current change rate~A/s~1000',
    ['Lt~Total inductance~H~1/(1/L1+1/L2+1/L3)', 'V~Voltage across the group~V~Lt*dI~V = L × di/dt']);
  C('indE', 'Inductor Energy & Flux', 'Energy and flux linkage in an inductor carrying a current.',
    'L~Inductance~H~100m;I~Current~A~3',
    ['E~Stored energy~J~0.5*L*I^2', 'lam~Flux linkage~Wb~L*I']);
  C('indcoil', 'Air or Core Solenoid', 'Inductance of a long coil from its turns, size and core material.',
    'N~Number of turns~~200;A~Core area~cm²~2;len~Coil length~cm~5;mur~Relative permeability~~1',
    ['L~Inductance~H~mu0*mur*N^2*(A/1e4)/(len/100)~μ₀ = 4π×10⁻⁷ H/m. Area in m², length in m.']);

  /* ======================== 4. RC & RL TRANSIENT (8) ======================== */
  G('RC & RL Transient', 'fa-clock');
  C('rcchg', 'RC Charging', 'Capacitor voltage and current at time t after a step is applied.',
    'Vs~Source voltage~V~5;R~Resistance~Ω~10k;C~Capacitance~F~100u;t~Time~s~1',
    ['tau~Time constant~s~R*C', 'Vc~Capacitor voltage~V~Vs*(1-exp(-t/tau))', 'Vr~Resistor voltage~V~Vs-Vc', 'I~Current~A~Vs/R*exp(-t/tau)', 'pct~Charged~%~Vc/Vs*100']);
  C('rcdis', 'RC Discharging', 'A charged capacitor discharging through a resistor.',
    'V0~Starting voltage~V~5;R~Resistance~Ω~10k;C~Capacitance~F~100u;t~Time~s~1',
    ['tau~Time constant~s~R*C', 'Vc~Capacitor voltage~V~V0*exp(-t/tau)', 'I~Current~A~Vc/R', 'E~Energy left~J~0.5*C*Vc^2']);
  C('rcdelay', 'RC Time Delay', 'How long a capacitor takes to charge up to a chosen voltage.',
    'Vs~Source voltage~V~5;R~Resistance~Ω~100k;C~Capacitance~F~10u;Vth~Target voltage~V~3',
    ['tau~Time constant~s~R*C', 't~Time to reach target~s~-tau*ln(1-Vth/Vs)~The target must be below the source voltage.']);
  C('rctau', 'RC Time Constant & Rise Time', 'The main timing numbers of an RC network.',
    'R~Resistance~Ω~10k;C~Capacitance~F~10n',
    ['tau~Time constant~s~R*C', 't5~Time to settle (5 τ, 99.3 %)~s~5*tau', 'tr~10 % to 90 % rise time~s~2.2*R*C', 'fc~Cut-off frequency~Hz~1/(2*PI*R*C)']);
  C('rlrise', 'RL Current Rise', 'Current in an inductor after a voltage is switched on.',
    'Vs~Source voltage~V~12;R~Resistance~Ω~100;L~Inductance~H~100m;t~Time~s~1m',
    ['tau~Time constant~s~L/R', 'Imax~Final current~A~Vs/R', 'I~Current at time t~A~Imax*(1-exp(-t/tau))', 'VL~Inductor voltage~V~Vs*exp(-t/tau)']);
  C('rldecay', 'RL Current Decay', 'Inductor current falling through a resistor after the source is removed.',
    'I0~Starting current~A~0.5;R~Resistance~Ω~100;L~Inductance~H~100m;t~Time~s~1m',
    ['tau~Time constant~s~L/R', 'I~Current at time t~A~I0*exp(-t/tau)', 'VR~Resistor voltage~V~I*R', 'E0~Energy at the start~J~0.5*L*I0^2']);
  C('rltime', 'RL Time to Reach a Current', 'How long the current takes to reach a chosen value.',
    'Vs~Source voltage~V~12;R~Resistance~Ω~100;L~Inductance~H~100m;Ith~Target current~A~80m',
    ['tau~Time constant~s~L/R', 'Imax~Final current~A~Vs/R', 't~Time to reach target~s~-tau*ln(1-Ith/Imax)~The target must be below the final current.']);
  C('ccharge', 'Constant-Current Capacitor Charge', 'Time to charge a capacitor (or supercap) with a fixed current.',
    'C~Capacitance~F~1;dV~Voltage change~V~5;I~Charging current~A~100m',
    ['t~Charging time~s~C*dV/I', 'Q~Charge added~C~C*dV', 'E~Energy added~J~0.5*C*dV^2']);

  /* ============================ 5. AC CIRCUITS (13) ============================ */
  G('AC Circuits', 'fa-wave-square');
  C('xc', 'Capacitive Reactance', 'How strongly a capacitor opposes AC at one frequency.',
    'f~Frequency~Hz~1k;C~Capacitance~F~100n;V~Applied voltage (rms)~V~5',
    ['w~Angular frequency~rad/s~2*PI*f', 'Xc~Capacitive reactance~Ω~1/(w*C)', 'I~Current~A~V/Xc']);
  C('xl', 'Inductive Reactance', 'How strongly an inductor opposes AC at one frequency.',
    'f~Frequency~Hz~1k;L~Inductance~H~10m;V~Applied voltage (rms)~V~5',
    ['w~Angular frequency~rad/s~2*PI*f', 'XL~Inductive reactance~Ω~w*L', 'I~Current~A~V/XL']);
  C('zrl', 'Series RL Impedance', 'Impedance, current, phase angle and voltages of a series R–L circuit.',
    'V~Source voltage (rms)~V~10;R~Resistance~Ω~100;L~Inductance~H~50m;f~Frequency~Hz~500',
    ['w~Angular frequency~rad/s~2*PI*f', 'XL~Inductive reactance~Ω~w*L', 'Z~Impedance~Ω~sqrt(R^2+XL^2)', 'I~Current~A~V/Z', 'phi~Phase angle (voltage leads)~°~deg(atan(XL/R))', 'VR~Resistor voltage~V~I*R', 'VL~Inductor voltage~V~I*XL~VR and VL add as vectors, not directly.', 'pf~Power factor~~R/Z']);
  C('zrc', 'Series RC Impedance', 'Impedance, current, phase angle and voltages of a series R–C circuit.',
    'V~Source voltage (rms)~V~10;R~Resistance~Ω~1k;C~Capacitance~F~100n;f~Frequency~Hz~1k',
    ['w~Angular frequency~rad/s~2*PI*f', 'Xc~Capacitive reactance~Ω~1/(w*C)', 'Z~Impedance~Ω~sqrt(R^2+Xc^2)', 'I~Current~A~V/Z', 'phi~Phase angle (current leads)~°~deg(atan(Xc/R))', 'VR~Resistor voltage~V~I*R', 'VC~Capacitor voltage~V~I*Xc', 'pf~Power factor~~R/Z']);
  C('zrlc', 'Series RLC Impedance & Resonance', 'A full series R–L–C circuit with its resonant frequency and quality factor.',
    'V~Source voltage (rms)~V~10;R~Resistance~Ω~50;L~Inductance~H~10m;C~Capacitance~F~1u;f~Frequency~Hz~1k',
    ['w~Angular frequency~rad/s~2*PI*f', 'XL~Inductive reactance~Ω~w*L', 'XC~Capacitive reactance~Ω~1/(w*C)', 'X~Net reactance~Ω~XL-XC', 'Z~Impedance~Ω~sqrt(R^2+X^2)', 'I~Current~A~V/Z', 'phi~Phase angle~°~deg(atan2(X,R))~Positive = inductive, negative = capacitive.', 'f0~Resonant frequency~Hz~1/(2*PI*sqrt(L*C))', 'Q~Quality factor~~sqrt(L/C)/R']);
  C('prlc', 'Parallel RLC Currents', 'Branch currents and total current of a parallel R, L and C.',
    'V~Source voltage (rms)~V~10;R~Resistance~Ω~1k;L~Inductance~H~100m;C~Capacitance~F~1u;f~Frequency~Hz~500',
    ['w~Angular frequency~rad/s~2*PI*f', 'IR~Resistor current~A~V/R', 'IL~Inductor current~A~V/(w*L)', 'IC~Capacitor current~A~V*w*C', 'Ix~Net reactive current~A~IC-IL', 'It~Total current~A~sqrt(IR^2+Ix^2)', 'Z~Total impedance~Ω~V/It', 'phi~Phase angle~°~deg(atan2(Ix,IR))']);
  C('acpower', 'AC Power & Power Factor', 'Apparent, real and reactive power from voltage, current and power factor.',
    'V~Voltage (rms)~V~230;I~Current (rms)~A~5;pf~Power factor~~0.8',
    ['S~Apparent power~VA~V*I', 'P~Real power~W~S*pf', 'phi~Phase angle~°~deg(acos(pf))', 'Q~Reactive power~var~S*sin(acos(pf))']);
  C('pfc', 'Power-Factor Correction', 'The capacitor that lifts a poor power factor to a better one.',
    'P~Real power~W~2000;V~Voltage (rms)~V~230;f~Frequency~Hz~50;pf1~Present power factor~~0.7;pf2~Target power factor~~0.95',
    ['ph1~Present angle~°~deg(acos(pf1))', 'ph2~Target angle~°~deg(acos(pf2))', 'Qc~Reactive power to cancel~var~P*(tan(acos(pf1))-tan(acos(pf2)))', 'C~Capacitor needed~F~Qc/(2*PI*f*V^2)', 'I1~Line current before~A~P/(V*pf1)', 'I2~Line current after~A~P/(V*pf2)']);
  C('rms', 'Sine Wave: Peak, RMS & Average', 'Convert between the common values of a sine wave.',
    'Vp~Peak voltage~V~170',
    ['Vrms~RMS voltage~V~Vp/sqrt(2)', 'Vpp~Peak-to-peak voltage~V~2*Vp', 'Vavg~Average of half cycle~V~2*Vp/PI', 'ff~Form factor~~Vrms/Vavg']);
  C('xfmr', 'Transformer Turns Ratio', 'Secondary voltage and current of an ideal transformer.',
    'Vp~Primary voltage~V~230;Np~Primary turns~~1000;Ns~Secondary turns~~100;Is~Secondary current~A~2',
    ['n~Turns ratio Np / Ns~~Np/Ns', 'Vs~Secondary voltage~V~Vp/n', 'Ip~Primary current~A~Is/n', 'Ps~Power delivered~W~Vs*Is', 'Zr~Impedance seen by the primary~~n^2~Multiply the load resistance by this number.']);
  C('capdiv', 'Capacitive Voltage Divider', 'Two capacitors in series divide an AC voltage in the opposite way to resistors.',
    'Vin~Input voltage~V~10;C1~Upper capacitor~F~1u;C2~Lower capacitor~F~4.7u',
    ['Ct~Total capacitance~F~C1*C2/(C1+C2)', 'Vout~Voltage across C2~V~Vin*C1/(C1+C2)', 'V1~Voltage across C1~V~Vin*C2/(C1+C2)']);
  C('freqper', 'Frequency, Period & Wavelength', 'Convert a frequency into period, angular frequency and wavelength.',
    'f~Frequency~Hz~50;v~Wave speed~m/s~3e8',
    ['T~Period~s~1/f', 'w~Angular frequency~rad/s~2*PI*f', 'lam~Wavelength~m~v/f']);
  C('threeph', 'Three-Phase Power', 'Power in a balanced three-phase load from line values.',
    'VL~Line voltage~V~400;IL~Line current~A~10;pf~Power factor~~0.85',
    ['Vph~Phase voltage (star)~V~VL/sqrt(3)', 'S~Apparent power~VA~sqrt(3)*VL*IL', 'P~Real power~W~S*pf', 'Q~Reactive power~var~sqrt(S^2-P^2)']);

  /* ======================== 6. FILTERS & RESONANCE (11) ======================== */
  G('Filters & Resonance', 'fa-filter');
  C('rclp', 'RC Low-Pass Filter', 'Cut-off frequency and the response at one test frequency.',
    'R~Resistance~Ω~1.6k;C~Capacitance~F~100n;f~Test frequency~Hz~2k;Vin~Input amplitude~V~1',
    ['fc~Cut-off frequency~Hz~1/(2*PI*R*C)', 'H~Gain at f~~1/sqrt(1+(f/fc)^2)', 'dB~Gain at f~dB~20*log10(H)', 'phi~Phase shift~°~-deg(atan(f/fc))', 'Vo~Output amplitude~V~Vin*H']);
  C('rchp', 'RC High-Pass Filter', 'Cut-off frequency and the response at one test frequency.',
    'R~Resistance~Ω~1.6k;C~Capacitance~F~100n;f~Test frequency~Hz~200;Vin~Input amplitude~V~1',
    ['fc~Cut-off frequency~Hz~1/(2*PI*R*C)', 'H~Gain at f~~(f/fc)/sqrt(1+(f/fc)^2)', 'dB~Gain at f~dB~20*log10(H)', 'phi~Phase shift~°~deg(atan(fc/f))', 'Vo~Output amplitude~V~Vin*H']);
  C('rllp', 'RL Low-Pass Filter', 'The inductor passes low frequencies to the load.',
    'R~Resistance~Ω~1k;L~Inductance~H~100m;f~Test frequency~Hz~5k;Vin~Input amplitude~V~1',
    ['fc~Cut-off frequency~Hz~R/(2*PI*L)', 'H~Gain at f~~1/sqrt(1+(f/fc)^2)', 'dB~Gain at f~dB~20*log10(H)', 'phi~Phase shift~°~-deg(atan(f/fc))', 'Vo~Output amplitude~V~Vin*H']);
  C('rlhp', 'RL High-Pass Filter', 'The inductor blocks low frequencies from the output.',
    'R~Resistance~Ω~1k;L~Inductance~H~100m;f~Test frequency~Hz~5k;Vin~Input amplitude~V~1',
    ['fc~Cut-off frequency~Hz~R/(2*PI*L)', 'H~Gain at f~~(f/fc)/sqrt(1+(f/fc)^2)', 'dB~Gain at f~dB~20*log10(H)', 'phi~Phase shift~°~deg(atan(fc/f))', 'Vo~Output amplitude~V~Vin*H']);
  C('rlcbp', 'Series RLC Band-Pass Filter', 'Centre frequency, quality factor and the two −3 dB edges.',
    'R~Resistance~Ω~100;L~Inductance~H~10m;C~Capacitance~F~1u',
    ['f0~Centre frequency~Hz~1/(2*PI*sqrt(L*C))', 'Q~Quality factor~~sqrt(L/C)/R', 'f1~Lower −3 dB edge~Hz~f0*(sqrt(1+1/(4*Q^2))-1/(2*Q))', 'f2~Upper −3 dB edge~Hz~f0*(sqrt(1+1/(4*Q^2))+1/(2*Q))', 'BW~Bandwidth~Hz~f2-f1~Equals f0 / Q.']);
  C('lclp', 'LC Low-Pass Filter (2nd order)', 'Resonant frequency and characteristic impedance of an L–C section.',
    'L~Inductance~H~10m;C~Capacitance~F~1u;RL~Load resistance~Ω~100',
    ['f0~Resonant frequency~Hz~1/(2*PI*sqrt(L*C))', 'Z0~Characteristic impedance~Ω~sqrt(L/C)', 'Q~Damping quality factor~~RL/Z0~Near 0.707 gives a flat (Butterworth) response. Roll-off is 40 dB per decade.']);
  C('actlp', 'Active Low-Pass Filter (op-amp)', 'Inverting op-amp stage with a capacitor across the feedback resistor.',
    'R1~Input resistor~Ω~10k;R2~Feedback resistor~Ω~47k;C~Feedback capacitor~F~10n',
    ['Av~Pass-band gain~~-R2/R1', 'AdB~Gain size~dB~20*log10(abs(Av))', 'fc~Cut-off frequency~Hz~1/(2*PI*R2*C)', 'Rin~Input resistance~Ω~R1']);
  C('acthp', 'Active High-Pass Filter (op-amp)', 'Inverting op-amp stage with a capacitor in series with the input.',
    'C~Input capacitor~F~100n;R1~Input resistor~Ω~10k;R2~Feedback resistor~Ω~47k',
    ['Av~Pass-band gain~~-R2/R1', 'AdB~Gain size~dB~20*log10(abs(Av))', 'fc~Cut-off frequency~Hz~1/(2*PI*R1*C)']);
  C('wien', 'Wien Bridge Network', 'Frequency of a Wien network and the amplifier gain an oscillator needs.',
    'R~Resistance (both arms)~Ω~10k;C~Capacitance (both arms)~F~10n;Rg~Gain-setting resistor~Ω~10k',
    ['f0~Frequency~Hz~1/(2*PI*R*C)', 'B~Network gain at f0~~1/3', 'Avmin~Amplifier gain needed~~1/B', 'Rf~Feedback resistor for that gain~Ω~2*Rg~Gain = 1 + Rf / Rg = 3.']);
  C('twint', 'Twin-T Notch Filter', 'The frequency a twin-T network removes.',
    'R~Resistance~Ω~10k;C~Capacitance~F~10n',
    ['f0~Notch frequency~Hz~1/(4*PI*R*C)', 'Rm~Centre resistor (R / 2)~Ω~R/2', 'Cm~Centre capacitor (2 C)~F~2*C']);
  C('sallen', 'Sallen-Key Low-Pass (unity gain)', 'Cut-off frequency and damping of a 2nd-order active filter.',
    'R1~R1~Ω~10k;R2~R2~Ω~10k;C1~C1 (feedback)~F~22n;C2~C2 (to ground)~F~10n',
    ['f0~Cut-off frequency~Hz~1/(2*PI*sqrt(R1*R2*C1*C2))', 'Q~Quality factor~~sqrt(R1*R2*C1*C2)/(C2*(R1+R2))', 'shape~Response~text~Q>0.75?"Peaking":(Q<0.65?"Rounded (over-damped)":"Close to Butterworth (flat)")~Butterworth has Q = 0.707.']);

  /* ===================== 7. RECTIFIERS & POWER SUPPLIES (11) ===================== */
  G('Rectifiers & Power', 'fa-plug');
  C('hwr', 'Half-Wave Rectifier', 'DC output of one diode feeding a resistor.',
    'Vrms~Secondary voltage (rms)~V~12;RL~Load resistance~Ω~100;Vf~Diode drop~V~0.7',
    ['Vp~Peak output~V~Vrms*sqrt(2)-Vf', 'Vdc~Average (DC) output~V~Vp/PI', 'Idc~DC load current~A~Vdc/RL', 'Vor~RMS output~V~Vp/2', 'PIV~Diode peak inverse voltage~V~Vrms*sqrt(2)']);
  C('fwr', 'Full-Wave Bridge Rectifier', 'DC output of a four-diode bridge feeding a resistor.',
    'Vrms~Secondary voltage (rms)~V~12;RL~Load resistance~Ω~100;Vf~Drop of one diode~V~0.7;f~Mains frequency~Hz~50',
    ['Vp~Peak output~V~Vrms*sqrt(2)-2*Vf~Two diodes conduct at any time.', 'Vdc~Average (DC) output~V~2*Vp/PI', 'Idc~DC load current~A~Vdc/RL', 'Vor~RMS output~V~Vp/sqrt(2)', 'PIV~Peak inverse voltage per diode~V~Vrms*sqrt(2)-Vf', 'fr~Ripple frequency~Hz~2*f']);
  C('fwrc', 'Rectifier with Filter Capacitor', 'Ripple and DC level after a reservoir capacitor.',
    'Vp~Peak voltage after rectifier~V~15;RL~Load resistance~Ω~100;C~Filter capacitor~F~2200u;f~Mains frequency~Hz~50',
    ['Idc~Load current~A~Vp/RL', 'fr~Ripple frequency (full wave)~Hz~2*f', 'Vr~Peak-to-peak ripple~V~Idc/(fr*C)', 'Vdc~Average DC voltage~V~Vp-Vr/2', 'rip~Ripple factor~%~Vr/(2*sqrt(3))/Vdc*100']);
  C('clip', 'Biased Diode Clipper', 'Where a diode clips a signal that is above a bias voltage.',
    'Vp~Signal peak~V~10;Vb~Bias voltage~V~3;Vf~Diode drop~V~0.7',
    ['Vclip~Clipping level~V~Vb+Vf', 'Vmax~Highest output peak~V~min(Vp,Vclip)', 'cut~Peak removed~V~max(Vp-Vclip,0)', 'state~Is the signal clipped?~text~Vp>Vclip?"Yes – the peaks are clipped":"No – the signal passes unchanged"']);
  C('dbl', 'Voltage Doubler', 'DC output and diode stress of a two-diode, two-capacitor doubler.',
    'Vrms~Input voltage (rms)~V~12;Vf~Diode drop~V~0.7',
    ['Vp~Input peak~V~Vrms*sqrt(2)', 'Vdc~Output (no load)~V~2*(Vp-Vf)', 'PIV~Diode peak inverse voltage~V~2*Vp']);
  C('linreg', 'Linear Regulator Heat', 'Power lost in a linear regulator and the chip temperature.',
    'Vin~Input voltage~V~12;Vout~Output voltage~V~5;Iout~Load current~A~0.5;Iq~Quiescent current~A~5m;theta~Thermal resistance~°C/W~65;Ta~Ambient temperature~°C~25',
    ['drop~Voltage dropped~V~Vin-Vout', 'Pd~Power lost as heat~W~drop*Iout+Vin*Iq', 'Tj~Chip temperature~°C~Ta+Pd*theta', 'eta~Efficiency~%~Vout*Iout/(Vin*(Iout+Iq))*100']);
  C('buck', 'Buck Converter', 'Duty cycle, inductor ripple and inductor size of a step-down converter.',
    'Vin~Input voltage~V~12;Vout~Output voltage~V~5;Iout~Output current~A~1;f~Switching frequency~Hz~100k;L~Inductor~H~100u',
    ['D~Duty cycle~~Vout/Vin', 'Dp~Duty cycle~%~D*100', 'dI~Inductor ripple current~A~(Vin-Vout)*D/(L*f)', 'Ipk~Peak inductor current~A~Iout+dI/2', 'Lmin~L for 30 % ripple~H~(Vin-Vout)*D/(0.3*Iout*f)']);
  C('boost', 'Boost Converter', 'Duty cycle, input current and ripple of a step-up converter.',
    'Vin~Input voltage~V~5;Vout~Output voltage~V~12;Iout~Output current~A~0.5;f~Switching frequency~Hz~100k;L~Inductor~H~100u',
    ['D~Duty cycle~~1-Vin/Vout', 'Iin~Average input current~A~Iout/(1-D)', 'dI~Inductor ripple current~A~Vin*D/(L*f)', 'Ipk~Peak inductor current~A~Iin+dI/2']);
  C('battrun', 'Battery Run Time', 'How long a battery lasts at a given load.',
    'cap~Battery capacity~Ah~2;I~Load current~A~150m;eta~Usable capacity~%~85',
    ['t~Run time~h~cap*eta/100/I', 'days~Run time~days~t/24']);
  C('thermal', 'Heat Sink & Junction Temperature', 'Junction temperature from power, thermal resistance and ambient.',
    'P~Power dissipated~W~5;theta~Total thermal resistance~°C/W~12;Ta~Ambient temperature~°C~40;Tmax~Maximum junction temperature~°C~125',
    ['Tj~Junction temperature~°C~Ta+P*theta', 'margin~Margin below the limit~°C~Tmax-Tj', 'thmax~Largest allowed θ~°C/W~(Tmax-Ta)/P']);
  C('loadreg', 'Load Regulation & Output Resistance', 'How much a supply voltage sags between no load and full load.',
    'Vnl~No-load voltage~V~12.6;Vfl~Full-load voltage~V~12;Ifl~Full-load current~A~1',
    ['reg~Load regulation~%~(Vnl-Vfl)/Vfl*100', 'Rout~Output resistance~Ω~(Vnl-Vfl)/Ifl']);

  /* ============================ 8. TRANSISTORS (10) ============================ */
  G('Transistors', 'fa-microchip');
  C('bjtfix', 'BJT Fixed-Bias Q-Point', 'Operating point of an NPN transistor biased through one base resistor.',
    'Vcc~Supply voltage~V~12;Rb~Base resistor~Ω~470k;Rc~Collector resistor~Ω~2.2k;beta~Current gain β~~100;Vbe~Base-emitter drop~V~0.7',
    ['Ib~Base current~A~(Vcc-Vbe)/Rb', 'Ic~Collector current~A~beta*Ib', 'Vce~Collector-emitter voltage~V~Vcc-Ic*Rc', 'reg~Operating region~text~Vce>0.2?"Active (linear)":"Saturated – Ic is limited by Rc"~If Vce ≤ 0.2 V the transistor is saturated.', 'P~Transistor power~W~Vce*Ic']);
  C('bjtvd', 'BJT Voltage-Divider Bias', 'The stable four-resistor bias circuit, solved with Thevenin.',
    'Vcc~Supply voltage~V~12;R1~Upper bias resistor~Ω~47k;R2~Lower bias resistor~Ω~10k;Rc~Collector resistor~Ω~2.2k;Re~Emitter resistor~Ω~1k;beta~Current gain β~~100;Vbe~Base-emitter drop~V~0.7',
    ['Vth~Thevenin voltage~V~Vcc*R2/(R1+R2)', 'Rth~Thevenin resistance~Ω~R1*R2/(R1+R2)', 'Ib~Base current~A~(Vth-Vbe)/(Rth+(beta+1)*Re)', 'Ic~Collector current~A~beta*Ib', 'Ie~Emitter current~A~(beta+1)*Ib', 'Vce~Collector-emitter voltage~V~Vcc-Ic*Rc-Ie*Re']);
  C('bjtsw', 'BJT as a Switch', 'Base resistor that drives a transistor hard into saturation.',
    'Ic~Load current~A~100m;beta~Minimum β~~100;Vin~Drive voltage~V~5;Vbe~Base-emitter drop~V~0.7;od~Overdrive factor~~2',
    ['Ib~Base current needed~A~od*Ic/beta~Overdrive 2 to 10 keeps the switch saturated.', 'Rb~Base resistor~Ω~(Vin-Vbe)/Ib', 'Rstd~E12 value (not above Rb)~Ω~e12dn(Rb)', 'Ibs~Base current with that resistor~A~(Vin-Vbe)/Rstd']);
  C('ef', 'Emitter Follower', 'Output level, current and gain of a common-collector stage.',
    'Vb~Base voltage~V~5;Re~Emitter resistor~Ω~1k;Vbe~Base-emitter drop~V~0.7;beta~Current gain β~~100',
    ['Ve~Emitter voltage~V~Vb-Vbe', 'Ie~Emitter current~A~Ve/Re', 'Ic~Collector current~A~Ie*beta/(beta+1)', 're~Emitter resistance~Ω~Vt/Ie~Vt = 25.85 mV at room temperature.', 'Av~Voltage gain~~Re/(Re+re)']);
  C('ce', 'Common-Emitter Amplifier Gain', 'Small-signal gain from the collector current and the resistors.',
    'Ic~Collector current~A~1m;Rc~Collector resistor~Ω~4.7k;RL~Load resistor~Ω~10k;Re~Unbypassed emitter resistor~Ω~0',
    ['gm~Transconductance~S~Ic/Vt', 're~Emitter resistance~Ω~Vt/Ic', 'rc~Collector load (Rc ∥ RL)~Ω~Rc*RL/(Rc+RL)', 'Av~Voltage gain~~-rc/(re+Re)', 'AdB~Gain size~dB~20*log10(abs(Av))']);
  C('nmos', 'NMOS Common-Source Bias', 'Drain current and voltage of an N-channel MOSFET with a drain resistor.',
    'Vdd~Supply voltage~V~12;Rd~Drain resistor~Ω~1k;Vgs~Gate-source voltage~V~4;Vto~Threshold voltage~V~2;K~Transconductance K~A/V²~2m',
    ['Vov~Overdrive voltage~V~Vgs-Vto', 'Isat~Drain current if saturated~A~Vov>0?K*Vov^2/2:0~Square-law model.~K × Vov² / 2   (0 if Vov ≤ 0)', 'Vsat~Drain voltage if saturated~V~Vdd-Isat*Rd', 'reg~Region~text~Vov<=0?"Cut-off":(Vsat>=Vov?"Saturation":"Triode")~Saturation needs Vds ≥ Vov.', 'Vds~Drain-source voltage~V~(Vov<=0||Vsat>=Vov)?Vsat:((K*Vov+1/Rd)-sqrt((K*Vov+1/Rd)^2-2*K*Vdd/Rd))/K~Triode case solves the full drain equation.~Vsat if off or saturated, otherwise the triode solution', 'Id~Drain current~A~(Vdd-Vds)/Rd']);
  C('mossw', 'MOSFET Switching Loss', 'Conduction and switching loss of a power MOSFET.',
    'Id~Drain current~A~5;Rds~On-resistance~Ω~20m;Vbus~Bus voltage~V~24;tsw~Rise plus fall time~s~100n;f~Switching frequency~Hz~100k',
    ['Pc~Conduction loss~W~Id^2*Rds', 'Psw~Switching loss~W~0.5*Vbus*Id*tsw*f', 'Pt~Total loss~W~Pc+Psw']);
  C('relay', 'Relay Driver', 'Base resistor to switch a relay coil with a transistor.',
    'Vcc~Coil supply~V~12;Rcoil~Coil resistance~Ω~400;beta~Minimum β~~100;Vin~Drive voltage~V~5;Vbe~Base-emitter drop~V~0.7',
    ['Ic~Coil current~A~Vcc/Rcoil', 'Pcoil~Coil power~W~Vcc^2/Rcoil', 'Ib~Base current (overdrive 2)~A~2*Ic/beta', 'Rb~Base resistor~Ω~(Vin-Vbe)/Ib~Add a flyback diode across the coil.']);
  C('gm', 'Transistor Small-Signal Parameters', 'gm, re and rπ from the bias current.',
    'Ic~Collector current~A~2m;beta~Current gain β~~120',
    ['gm~Transconductance~S~Ic/Vt', 're~Emitter resistance~Ω~Vt/Ic', 'rpi~Input resistance rπ~Ω~beta/gm']);
  C('mirror', 'Current Mirror', 'Output current of a BJT current mirror, including the base-current error.',
    'Vcc~Supply voltage~V~12;Rref~Reference resistor~Ω~10k;Vbe~Base-emitter drop~V~0.7;ratio~Mirror ratio~~1;beta~Current gain β~~100',
    ['Iref~Reference current~A~(Vcc-Vbe)/Rref', 'Iideal~Ideal output current~A~ratio*Iref', 'Iout~Output with base-current error~A~ratio*Iref/(1+(1+ratio)/beta)', 'err~Error~%~(Iideal-Iout)/Iideal*100']);

  /* ============================ 9. OP-AMP CIRCUITS (11) ============================ */
  G('Op-Amp Circuits', 'fa-sliders');
  C('inv', 'Inverting Amplifier', 'Gain and output of an inverting op-amp stage.',
    'Vin~Input voltage~V~0.5;Rin~Input resistor~Ω~10k;Rf~Feedback resistor~Ω~47k',
    ['Av~Voltage gain~~-Rf/Rin', 'Vout~Output voltage~V~Av*Vin', 'AdB~Gain size~dB~20*log10(abs(Av))', 'Iin~Input current~A~Vin/Rin']);
  C('noninv', 'Non-Inverting Amplifier', 'Gain and output of a non-inverting op-amp stage.',
    'Vin~Input voltage~V~0.5;R1~Resistor to ground~Ω~10k;Rf~Feedback resistor~Ω~47k',
    ['Av~Voltage gain~~1+Rf/R1', 'Vout~Output voltage~V~Av*Vin', 'AdB~Gain~dB~20*log10(Av)']);
  C('sum', 'Summing Amplifier', 'Three inputs added with their own weights.',
    'V1~Input 1~V~1;V2~Input 2~V~2;V3~Input 3~V~0.5;R1~R1~Ω~10k;R2~R2~Ω~10k;R3~R3~Ω~20k;Rf~Feedback resistor~Ω~10k',
    ['I1~Current from input 1~A~V1/R1', 'I2~Current from input 2~A~V2/R2', 'I3~Current from input 3~A~V3/R3', 'If~Feedback current~A~I1+I2+I3', 'Vout~Output voltage~V~-Rf*If']);
  C('diffamp', 'Difference Amplifier', 'Amplifies the difference of two inputs.',
    'V1~Inverting input~V~1.0;V2~Non-inverting input~V~1.2;R1~R1~Ω~10k;Rf~Rf~Ω~100k',
    ['Av~Differential gain~~Rf/R1', 'Vd~Input difference~V~V2-V1', 'Vout~Output voltage~V~Av*Vd', 'Rid~Differential input resistance~Ω~2*R1']);
  C('intg', 'Op-Amp Integrator', 'Output ramp of an ideal integrator for a constant input.',
    'Vin~Constant input~V~1;R~Input resistor~Ω~10k;C~Feedback capacitor~F~100n;t~Time~s~1m',
    ['tau~RC~s~R*C', 'slope~Output slope~V/s~-Vin/tau', 'Vout~Output at time t~V~slope*t']);
  C('diffr', 'Op-Amp Differentiator', 'Output of an ideal differentiator for a ramp input.',
    'R~Feedback resistor~Ω~10k;C~Input capacitor~F~10n;rate~Input slope dVin/dt~V/s~1000',
    ['tau~RC~s~R*C', 'Vout~Output voltage~V~-tau*rate']);
  C('schmitt', 'Schmitt Trigger (inverting)', 'Switching thresholds and hysteresis of an op-amp Schmitt trigger.',
    'Vsat~Output saturation voltage~V~12;R1~Resistor to ground~Ω~10k;R2~Feedback resistor~Ω~47k',
    ['fb~Feedback fraction~~R1/(R1+R2)', 'Vup~Upper threshold~V~Vsat*fb', 'Vlo~Lower threshold~V~-Vsat*fb', 'Vhys~Hysteresis~V~Vup-Vlo']);
  C('inamp', 'Instrumentation Amplifier', 'Three op-amp in-amp: input stage gain, output stage gain and result.',
    'R1~Input-stage resistor~Ω~25k;Rg~Gain resistor~Ω~1k;R2~Output-stage input R~Ω~10k;R3~Output-stage feedback R~Ω~10k;Vd~Differential input~V~10m',
    ['A1~Input-stage gain~~1+2*R1/Rg', 'A2~Output-stage gain~~R3/R2', 'Av~Total gain~~A1*A2', 'Vout~Output voltage~V~Av*Vd']);
  C('gbw', 'Gain-Bandwidth Limit', 'Usable bandwidth of an op-amp at a chosen closed-loop gain.',
    'GBW~Gain-bandwidth product~Hz~1Meg;Av~Closed-loop gain~~20',
    ['BW~Bandwidth (−3 dB)~Hz~GBW/Av', 'tr~Rise time~s~0.35/BW']);
  C('slew', 'Slew Rate Limit', 'Whether an op-amp can follow a sine wave without distortion.',
    'SR~Slew rate~V/s~13Meg;Vp~Output peak voltage~V~10;f~Signal frequency~Hz~100k',
    ['fmax~Full-power bandwidth~Hz~SR/(2*PI*Vp)', 'req~Slew rate the signal needs~V/s~2*PI*f*Vp', 'ok~Verdict~text~req<=SR?"Passes – no slew distortion":"Slew-limited – lower f or Vp"']);
  C('dbcalc', 'Gain in Decibels', 'Voltage and power ratios converted to dB.',
    'Vout~Output voltage~V~5;Vin~Input voltage~V~0.5;Pout~Output power~W~2;Pin~Input power~W~0.02',
    ['Av~Voltage gain~~Vout/Vin', 'AvdB~Voltage gain~dB~20*log10(Av)', 'Ap~Power gain~~Pout/Pin', 'ApdB~Power gain~dB~10*log10(Ap)']);

  /* ======================= 10. 555 TIMER & OSCILLATORS (5) ======================= */
  G('555 Timer & Oscillators', 'fa-stopwatch');
  C('t555a', '555 Astable Oscillator', 'Frequency and duty cycle of a 555 free-running clock.',
    'R1~Resistor R1~Ω~1k;R2~Resistor R2~Ω~10k;C~Timing capacitor~F~10u',
    ['th~Output HIGH time~s~0.693*(R1+R2)*C', 'tl~Output LOW time~s~0.693*R2*C', 'T~Period~s~th+tl', 'f~Frequency~Hz~1/T', 'D~Duty cycle~%~th/T*100']);
  C('t555m', '555 Monostable (One-Shot)', 'Pulse width after one trigger.',
    'R~Timing resistor~Ω~10k;C~Timing capacitor~F~100n;Vcc~Supply voltage~V~5',
    ['T~Output pulse width~s~1.1*R*C', 'Vth~Threshold voltage (2/3 Vcc)~V~2*Vcc/3']);
  C('t555d', '555 Astable Design', 'Pick R1 and R2 for a frequency and duty cycle you want.',
    'f~Wanted frequency~Hz~1k;Dp~Wanted duty cycle~%~60;C~Timing capacitor~F~100n',
    ['T~Period~s~1/f', 'th~HIGH time~s~Dp/100*T', 'tl~LOW time~s~T-th', 'R2~Resistor R2~Ω~tl/(0.693*C)', 'R1~Resistor R1~Ω~th/(0.693*C)-R2', 'chk~Check~text~R1>0?"OK":"The basic 555 circuit needs duty cycle above 50 %"']);
  C('phaseosc', 'RC Phase-Shift Oscillator', 'Frequency and gain of a three-section RC phase-shift oscillator.',
    'R~Resistance (each section)~Ω~10k;C~Capacitance (each section)~F~10n',
    ['f~Frequency~Hz~1/(2*PI*sqrt(6)*R*C)', 'Av~Gain the amplifier must have~~29', 'Rf~Feedback resistor (inverting stage)~Ω~29*R']);
  C('colpitts', 'Colpitts LC Oscillator', 'Frequency of an LC tank with a capacitor divider.',
    'L~Inductor~H~100u;C1~C1~F~1n;C2~C2~F~10n',
    ['Ceq~Series capacitance~F~C1*C2/(C1+C2)', 'f~Oscillation frequency~Hz~1/(2*PI*sqrt(L*Ceq))', 'Av~Minimum amplifier gain~~C2/C1']);

  g.CALC_CATS = cats;
  g.CALC_DATA = L;
})(window);
