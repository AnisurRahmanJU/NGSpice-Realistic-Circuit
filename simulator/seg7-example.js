/* seg7-example.js — "7-Segment Display Circuits" topic: 10 examples that use the 7-segment display parts (seg7-display.js).
   Load AFTER ngspice.js and seg7-display.js (index.html does it).  Nothing in ngspice.js has to change: this file adds the topic to TOPICS,
   gives the examples the same header / .control block / OFF power switch / auto .ic as every other example, and adds the topic to the
   Topic drop-down.  Numbers continue after the last existing example (191 ... 200).

   Parts used (all from seg7-display.js):
        XDISP1 a b c d e f g dp com1 com2 SEG7CA | SEG7CC           common ANODE / common CATHODE display (COM = +  /  COM = -)
        XU1 clk rst vdd vss q0 ... q9 CD4017                        decade counter (one of ten outputs high, next one on every clock)
        XDEC1 i1 ... in a b c d e f g DEC7_<characters>            diode-matrix decoder:  input k high = character k on segment lines a ... g
        XDEC1 c0 c1 c2 c3 c4 r0 r1 r2 r3 a b c d e f g DEC7M_<chars>   matrix decoder for two counters: character m is written while column (m mod 5) AND row (m div 5) are high
                                                                    DEC7_123456789 = digits 1-9, DEC7_ABCDEFGHI = letters A b C d E F G H I, DEC7_ABCDEFGHIJLNOPQRSTUV = letters A b C d E F G H I J L n O p q r S t U u ...

   Examples:
        191  Common anode display            8 switches, one per segment (a segment lights when its pin is pulled LOW)
        192  Common cathode display           8 switches, one per segment (a segment lights when its pin is driven HIGH)
        193  Resistors and switches: numbers 1-9      nine switches -> decoder -> 7 resistors -> display
        194  555 timer: numbers 1-9 change by themselves      555 clock -> CD4017 -> decoder -> display
        195  Resistors and switches: letters A-U      twenty switches -> decoder -> 7 resistors -> display
        196  555 timer: letters A-U change by themselves      555 clock -> two CD4017 -> matrix decoder (5 columns x 4 rows, plain wires) -> display
        197  Common cathode: number + letter on two displays   one counter drives a number decoder AND a letter decoder (1 A, 2 b, 3 C ...)
        198  Real life: lift (elevator) floor indicator        G 1 2 3 4 5 and a floor-pass lamp
        199  Real life: pedestrian crossing countdown          9 ... 0 with a green WALK and a red STOP lamp
        200  Real life: washing machine programme display      F H b r S d E, the drum motor runs during wash (b) and spin (S)   */
(function () {
  'use strict';
  if (typeof TOPICS === 'undefined' || typeof exNet !== 'function' || !window.SEG7D) return;     /* ngspice.js / seg7-display.js not loaded */

  var TOPIC_NAME = '7-Segment Display Circuits';
  if (TOPICS.some(function (t) { return t.topic === TOPIC_NAME; })) return;                          /* already added */

  var SEG7D = window.SEG7D;
  var E = function (title, desc, lines, plot) { return { title: title, desc: desc, net: exNet(lines), plot: plot }; };
  var SEG = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  var QN = ['q0', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9'];
  var QM = '.model 2N2222 NPN(Is=1e-14 Bf=200)';
  var led = function (c, vf) { return '.model ' + c + '_LED D(Is=' + (0.01 * Math.exp(-vf / (2 * 0.02585))).toExponential(2) + ' N=2)'; };
  var DM = '.model 1N4148 D(Is=2.52n N=1.75)';
  var POWER = ['V1 vsw 0 DC 5', 'RSWM1 vsw vcc 1m'];

  /* 555 astable clock: f = 1.44 / ((R1 + 2 R2) C1);  T = 0.693 (R1 + 2 R2) C1 */
  var clock = function (r1, r2) {
    return ['X1 0 trig clk vcc ctrl trig disch vcc NE555', 'R1 vcc disch ' + r1, 'R2 disch trig ' + r2, 'C1 trig 0 10u IC=0', 'C2 ctrl 0 10n'];
  };
  /* CD4017: rstNode = the output that is wired back to RST ('0' = free running, ten steps) */
  var counter = function (rstNode) { return ['XU1 clk ' + rstNode + ' vcc 0 ' + QN.join(' ') + ' CD4017']; };
  /* decoder + its 7 series resistors; first = number of the first resistor, pfx = segment-line prefix, pins = the display pin nodes */
  var decoder = function (name, ins, pfx, first, pins) {
    (/^DEC7M_/.test(name) ? SEG7D.matrixDecoder : SEG7D.decoder)(name);
    var L = ['XDEC' + (pfx === 's' ? 1 : 2) + ' ' + ins.join(' ') + ' ' + SEG.map(function (s) { return pfx + s; }).join(' ') + ' ' + name];
    SEG.forEach(function (s, i) { L.push('R' + (first + i) + ' ' + pfx + s + ' ' + pins[i] + ' 220'); });
    return L;
  };
  /* the 20-letter decoder  A b C d E F G H I J L n O p q r S t U u  (V in the name = small u) */
  var ALPHA = 'DEC7_ABCDEFGHIJLNOPQRSTUV';
  var RN = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9'];                               /* outputs of counter 2 */
  /* The 555 gives one extra edge at the very start, so the display begins one step later: letter n (0 ... 19) is shown at step s = (n + 1) mod 20, with
     column q = s mod 5 (counter 1) and row r = ((s + 1) div 5) mod 4 (counter 2, clocked by q4, so it moves on once in every 5 steps).  The matrix decoder lists
     its characters row by row (character m = row m div 5, column m mod 5), so the 20 letters are put in their (row, column) cells here:
     V A B C U / E F G H D / J L N O I / Q R S T P   (V = small u, U = capital U)  ->  DEC7M_VABCUEFGHDJLNOIQRSTP.  The 20 AND gates are inside the decoder, so only 9 wires leave the counters. */
  var MALPHA = 'DEC7M_VABCUEFGHDJLNOIQRSTP';
  var MIN = ['q0', 'q1', 'q2', 'q3', 'q4', 'r0', 'r1', 'r2', 'r3'];                                     /* 5 columns (counter 1) + 4 rows (counter 2) */
  var PINS = SEG.slice();                                                                              /* a b c d e f g */
  var PINS2 = SEG.map(function (s) { return s + '2'; });                                              /* a2 b2 ... g2  (second display) */
  var keys = function (n, on) {                                                                        /* n switches from +V to line k1 ... kn; 'on' = the switch that starts ON */
    var L = []; for (var i = 1; i <= n; i++) L.push('RSW' + i + ' vcc k' + i + ' ' + (i === on ? '1m' : '1G')); return L;
  };
  var kn = function (n) { var a = []; for (var i = 1; i <= n; i++) a.push('k' + i); return a; };

  var items = [

    /* ---------------------------------------------------------------- 191 */
    E('Common anode display: segment lights when its pin is pulled LOW',
      'A COMMON ANODE display has all eight segment LEDs joined at the COM pins, and COM goes to +5 V. A segment lights when its own pin is pulled LOW (to ground), because then current can ' +
      'flow from COM through the LED and out of the pin. Each segment has its own 330 ohm series resistor (the display has none inside: (5 V - 2.2 V) / 330 = 8.5 mA) and its own switch to ground: ' +
      'RSW1 = a, RSW2 = b, RSW3 = c, RSW4 = d, RSW5 = e, RSW6 = f, RSW7 = g, RSW8 = dp (decimal point). Turn the power switch ON: a, b, c, d, e, f are closed and the display shows 0. ' +
      'Click RSW7 and the middle bar g lights: 0 becomes 8. Open RSW2 and RSW3 and the 8 changes shape. Click RSW8 for the decimal point. Plot v(a), v(g).',
      ['* Common anode 7-segment display (COM = +5 V)'].concat(POWER, ['XDISP1 a b c d e f g dp vcc vcc SEG7CA'],
        [].concat.apply([], SEG.concat(['dp']).map(function (s, i) {
          return ['R' + (i + 1) + ' ' + s + ' ' + s + '1 330', 'RSW' + (i + 1) + ' ' + s + '1 0 ' + (i < 6 ? '1m' : '1G')];
        })), ['.op']),
      'v(a) v(g)'),

    /* ---------------------------------------------------------------- 192 */
    E('Common cathode display: segment lights when its pin is driven HIGH',
      'A COMMON CATHODE display has all eight segment LEDs joined at the COM pins, and COM goes to ground. A segment lights when its own pin is driven HIGH (+5 V through a resistor), ' +
      'the opposite of the common anode display. Each segment has its own 330 ohm resistor and its own switch from +5 V: RSW1 = a, RSW2 = b, RSW3 = c, RSW4 = d, RSW5 = e, RSW6 = f, RSW7 = g, RSW8 = dp. ' +
      'Turn the power switch ON: a, c, d, f and g are closed and the display shows 5. Click RSW2 (segment b) and the 5 becomes 9; click RSW5 (segment e) instead and it becomes 6; ' +
      'close all of a to g and it is 8. Each lit segment carries about 8.5 mA. Plot v(a), v(b).',
      ['* Common cathode 7-segment display (COM = ground)'].concat(POWER, ['XDISP1 a b c d e f g dp 0 0 SEG7CC'],
        [].concat.apply([], SEG.concat(['dp']).map(function (s, i) {
          return ['RSW' + (i + 1) + ' vcc ' + s + '1 ' + ([0, 2, 3, 5, 6].indexOf(i) >= 0 ? '1m' : '1G'), 'R' + (i + 1) + ' ' + s + '1 ' + s + ' 330'];
        })), ['.op']),
      'v(a) v(b)'),

    /* ---------------------------------------------------------------- 193 */
    E('Numbers 1-9 with resistors and switches',
      'Nine switches select the number. RSW1 ... RSW9 each connect +5 V to one input of a diode-matrix decoder (DEC 1-9); the decoder passes the voltage on to the segment lines a to g that the number ' +
      'needs, and 7 series resistors (220 ohm) feed a common cathode display. The diodes are needed: without them the segment lines of different numbers would be joined together and the wrong segments would glow. ' +
      'Turn the power switch ON: RSW5 is closed and the display shows 5 (about 9 mA per segment: (5 V - 0.7 V diode - 2.2 V LED) / 220). ' +
      'Open RSW5 and close another switch to get another number: RSW1 = 1, RSW2 = 2 ... RSW9 = 9. Close two switches together and the display shows the segments of both numbers merged (the diodes keep the two lines from short-circuiting each other). Plot v(sa), v(sg).',
      ['* Numbers 1-9 with resistors and switches'].concat(POWER, keys(9, 5),
        decoder('DEC7_123456789', kn(9), 's', 1, PINS), ['XDISP1 a b c d e f g 0 0 0 SEG7CC', '.op']),
      'v(sa) v(sg)'),

    /* ---------------------------------------------------------------- 194 */
    E('555 timer: numbers 1-9 change automatically',
      'A 555 astable makes the clock (f = 1.44 / ((R1 + 2 R2) C1) = 1.4 Hz, one clock about every 0.72 s). The CD4017 decade counter moves its single high output one step on every rising edge: ' +
      'Q0, Q1, ... Q8. Output Q9 is wired back to RST, so after Q8 the counter returns to Q0 and counts 9 steps. A diode-matrix decoder (DEC 1-9) turns Q0 ... Q8 into the segments of the numbers 1 ... 9, ' +
      'and 7 resistors (220 ohm) drive a common cathode display. Turn the power switch ON: the display shows 1, 2, 3 ... 9 and starts again at 1, each number for about 0.7 s (the 6.7 s simulation is played in real time and repeated). ' +
      'Change R2 or C1 to count faster or slower. Plot v(clk), v(q0), v(q8).',
      ['* 555 timer: numbers 1-9 change automatically'].concat(POWER, clock('10k', '47k'), counter('q9'),
        decoder('DEC7_123456789', QN.slice(0, 9), 's', 3, PINS), ['XDISP1 a b c d e f g 0 0 0 SEG7CC', '.tran 5m 6.66 uic']),
      'v(clk) v(q0) v(q8)'),

    /* ---------------------------------------------------------------- 195 */
    E('Letters A-U with resistors and switches',
      'The same circuit as the number selector, with a 20-letter decoder (DEC A-U) in the middle. The twenty switches RSW1 ... RSW20 write: A, b, C, d, E, F, G, H, I, J, L, n, O, p, q, r, S, t, U, u ' +
      '(RSW1 = A, RSW2 = b, RSW3 = C, RSW4 = d, RSW5 = E, RSW6 = F, RSW7 = G, RSW8 = H, RSW9 = I, RSW10 = J, RSW11 = L, RSW12 = n, RSW13 = O, RSW14 = p, RSW15 = q, RSW16 = r, RSW17 = S, RSW18 = t, RSW19 = U (capital, like a cup) and RSW20 = u (small, like a low cup)). ' +
      'A 7-segment display cannot draw every letter, so some are written in small letters (b, d, n, p, q, r, t, u) as on real equipment. Turn the power switch ON: RSW1 is closed and the display shows A (segments a, b, c, e, f, g). ' +
      'Open RSW1 and close RSW5 for E, RSW10 for J or RSW19 for U. The decoder inside is a diode matrix: each switch line has one diode to every segment line its letter needs, and the series resistors (220 ohm) set the segment current to about 9 mA. Plot v(sa), v(sg).',
      ['* Letters A-U with resistors and switches'].concat(POWER, keys(20, 1),
        decoder(ALPHA, kn(20), 's', 1, PINS), ['XDISP1 a b c d e f g 0 0 0 SEG7CC', '.op']),
      'v(sa) v(sg)'),

    /* ---------------------------------------------------------------- 196 */
    E('555 timer: letters A-U change automatically',
      'One CD4017 has only ten outputs, so two of them make the 20 steps of the alphabet A b C d E F G H I J L n O p q r S t U u (5 steps x 4 steps = 20). The 555 clocks counter 1 (XU1, outputs q0 ... q4; q5 is wired to RST, so it counts 5 steps). ' +
      'Counter 2 (XU2, outputs r0 ... r3; r4 is wired to RST, so it counts 4 steps) is clocked by q4 of counter 1 and so moves on once in every five steps. ' +
      'The five q lines are the COLUMNS and the four r lines are the ROWS of a matrix decoder (DEC A-U, matrix type): letter number n is written while its column q AND its row r are both high. ' +
      'Inside the decoder every letter has one voltage-controlled switch that passes its row line only while its column line is high (an AND gate), followed by a diode matrix that sets the segments; ' +
      'because that wiring is inside the part, the counters connect to it with just nine plain wires. 7 resistors (220 ohm) feed a common cathode display. ' +
      'Turn the power switch ON: the display writes A, b, C, d, E, F, G, H, I, J, L, n, O, p, q, r, S, t, U, u ' +
      '(slow speed, about 1.5 s per letter, so one full A-U round takes about 29 s) and begins again after the 20th letter. The clock time is T = 0.693 x (R1 + 2 R2) x C1 = 0.693 x 210k x 10u = 1.45 s: make R2 or C1 smaller to speed it up. Plot v(clk), v(q4), v(r1).',
      ['* 555 timer: letters A-U change automatically'].concat(POWER, clock('10k', '100k'), counter('q5'),
        ['XU2 q4 r4 vcc 0 ' + RN.join(' ') + ' CD4017'],
        decoder(MALPHA, MIN, 's', 3, PINS), ['XDISP1 a b c d e f g 0 0 0 SEG7CC', '.tran 10m 32 uic']),
      'v(clk) v(q4) v(r1)'),

    /* ---------------------------------------------------------------- 197 */
    E('Common cathode: number and letter together (1A 2b 3C ...)',
      'One 555 clock and one CD4017 drive TWO common cathode displays. Each counter output goes to two decoders at the same time: the number decoder (DEC 1-9) lights the left display, the letter decoder (DEC A-I) lights the right one. ' +
      'Turn the power switch ON: the pair 1 A, 2 b, 3 C, 4 d, 5 E, 6 F, 7 G, 8 H, 9 I appears, one pair about every 0.7 s, and the sequence repeats (Q9 -> RST gives nine steps). ' +
      'This shows how one counter can drive several decoders: numbers and alphabet are two different "codes" of the same count. Plot v(clk), v(q2).',
      ['* Common cathode: number and letter together'].concat(POWER, clock('10k', '47k'), counter('q9'),
        decoder('DEC7_123456789', QN.slice(0, 9), 's', 3, PINS), decoder('DEC7_ABCDEFGHI', QN.slice(0, 9), 't', 10, PINS2),
        ['XDISP1 a b c d e f g 0 0 0 SEG7CC', 'XDISP2 a2 b2 c2 d2 e2 f2 g2 0 0 0 SEG7CC', '.tran 5m 6.66 uic']),
      'v(clk) v(q2)'),

    /* ---------------------------------------------------------------- 198 */
    E('Real life: lift (elevator) floor indicator  G 1 2 3 4 5',
      'The floor display above a lift door. The 555 gives one pulse every second (the lift takes one second per floor), the CD4017 counts the floors, and the output Q6 is wired back to RST so the counter has six steps: ' +
      'Ground (G), 1, 2, 3, 4, 5, then back to G (the lift returns). The decoder (DEC G 1 2 3 4 5) turns the six outputs into G and the numbers, and 7 resistors drive a common cathode display. ' +
      'The green LED on the 555 output is the floor-pass lamp: it flashes at every floor. Turn the power switch ON and watch the lamp and the display. Change R2 (67 k) to make the lift faster or slower: T = 0.693 x (R1 + 2 R2) x C1 = 1.0 s. Plot v(clk), v(q0), v(q5).',
      ['* Real life: lift floor indicator G 1 2 3 4 5'].concat(POWER, clock('10k', '67k'), counter('q6'),
        decoder('DEC7_G12345', QN.slice(0, 6), 's', 3, PINS),
        ['XDISP1 a b c d e f g 0 0 0 SEG7CC', 'RL1 clk l1 330', 'D1 l1 0 GREEN_LED', led('GREEN', 2.2), '.tran 5m 6 uic']),
      'v(clk) v(q0) v(q5)'),

    /* ---------------------------------------------------------------- 199 */
    E('Real life: pedestrian crossing countdown  9 ... 0  with WALK and STOP lamps',
      'A pedestrian signal shows how many seconds are left. The 555 gives one pulse about every 0.8 s, the CD4017 runs free through all ten outputs Q0 ... Q9 and the decoder (DEC 9 8 7 6 5 4 3 2 1 0) ' +
      'shows 9, 8, 7 ... 1, 0. The green WALK lamp is on all the time except when the counter reaches the last output Q9: there NPN Q1 (switched on by Q9 through RB1) short-circuits the LED branch and the lamp goes off ' +
      'while the red STOP lamp, fed from Q9, lights. Turn the power switch ON: green WALK with 9 ... 1, then red STOP at 0, and again. ' +
      'In a real crossing the red phase lasts much longer (more counter stages or a second timer); here it lasts one count. Plot v(clk), v(q9), v(g1).',
      ['* Real life: pedestrian crossing countdown 9 to 0'].concat(POWER, clock('10k', '52k'), counter('0'),
        decoder('DEC7_9876543210', QN, 's', 3, PINS),
        ['XDISP1 a b c d e f g 0 0 0 SEG7CC',
          'RG1 vcc g1 330', 'D1 g1 0 GREEN_LED', 'RB1 q9 b1 4.7k', 'Q1 g1 b1 0 2N2222',
          'RR1 q9 r1 330', 'D2 r1 0 RED_LED', led('GREEN', 2.2), led('RED', 1.9), QM, '.tran 5m 7.9 uic']),
      'v(clk) v(q9) v(g1)'),

    /* ---------------------------------------------------------------- 200 */
    E('Real life: washing machine programme display  F H b r S d E',
      'The little display on a washing machine shows the programme step as a letter: F = Fill, H = Heat, b = wash (bubbles), r = Rinse, S = Spin, d = Dry, E = End. The 555 gives a step every second, ' +
      'the CD4017 counts seven steps (Q7 -> RST) and the decoder (DEC F H b r S d E) writes the letters on a common cathode display. The drum motor (fan RFAN1) is switched by NPN Q1 and runs only during the wash b (Q2) and ' +
      'the spin S (Q4): two diodes D1 and D2 join those two outputs (an OR), RB2 keeps the base low at all other steps. Turn the power switch ON: the display writes F, H, b, r, S, d, E, and the blades turn at b and S only. ' +
      'Plot v(clk), v(q2), v(q4), v(m).',
      ['* Real life: washing machine programme display F H b r S d E'].concat(POWER, clock('10k', '67k'), counter('q7'),
        decoder('DEC7_FHBRSDE', QN.slice(0, 7), 's', 3, PINS),
        ['XDISP1 a b c d e f g 0 0 0 SEG7CC',
          'D1 q2 m 1N4148', 'D2 q4 m 1N4148', 'RB1 m b1 2.2k', 'RB2 m 0 10k', 'Q1 fn b1 0 2N2222', 'RFAN1 vcc fn 60', DM, QM, '.tran 5m 7 uic']),
      'v(clk) v(q2) v(q4) v(m)')
  ];

  /* ---- the same steps ngspice.js gives every other example ---- */
  var EXA = typeof EX_AUTHOR === 'string' ? EX_AUTHOR : '* Author Md. Anisur Rahman';
  var last = 0; TOPICS.forEach(function (t) { t.items.forEach(function (it) { if (it.n > last) last = it.n; }); });

  items.forEach(function (it, i) {
    it.n = last + 1 + i;                                                         /* continuous numbering */
    if (typeof EX_PLOT === 'object') EX_PLOT[it.title] = it.plot;                /* default plot traces */
    delete it.plot;
    var ls = String(it.net).split('\n'), fi = ls.findIndex(function (l) { return l.trim(); });
    var title = (ls[fi] || '').replace(/^\*+\s*/, '').trim() || it.title;
    ls.splice(fi + 1, 0, EXA, '.title ' + title);                                /* title + author lines */
    it.net = ls.join('\n');
    try {                                                                        /* .control / run / plot / print block */
      var c = typeof ctlInsert === 'function' ? ctlInsert(String(it.net).replace(/\s+$/, '').split('\n'), typeof exVec === 'function' ? exVec(it) : EX_PLOT[it.title]) : null;
      if (c) it.net = c.join('\n') + '\n';
    } catch (e) { /* keep the plain netlist */ }
    it.net = String(it.net).split('\n').map(function (l) {                      /* the power switch starts OFF (1G) */
      return /^\s*RSWM\w*\s/i.test(l) ? l.replace(/(\S+)(\s*)$/, function (m, v, sp) { return /^1m$/i.test(v) ? '1G' + sp : m; }) : l;
    }).join('\n');
    try { if (typeof autoIC === 'function') it.net = autoIC(it.net); } catch (e) { /* keep */ }
  });

  TOPICS.push({ topic: TOPIC_NAME, items: items });

  /* ---- Topic drop-down ---- */
  try {
    var sel = document.getElementById('topic');
    if (sel) sel.add(new Option((TOPICS.length) + '. ' + TOPIC_NAME + ' (' + items.length + ')', TOPICS.length - 1));
  } catch (e) { /* ignore */ }
})();
