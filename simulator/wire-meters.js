/* wire-meters.js — Show Voltage / Current / Power / Conductance on wires.
 * Load after live-effects.js. Flags are stored per wire: wire.meter = {v,i,p,g}.
 *   V = node voltage to ground,  I = wire current (A),
 *   P = I²R lost in the wire,    G = 1/R  (AWG 22 unless another gauge or Ideal is chosen) */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const KEYS = [['v', 'Voltage'], ['i', 'Current'], ['p', 'Power'], ['g', 'Conductance']];
  let layer = null, last = 0, html = '';

  const fmt = (n, unit) => {
    if (n === Infinity) return '∞ ' + unit;
    if (!isFinite(n)) return '—';
    const a = Math.abs(n);
    if (a < 1e-9) return '0 ' + unit;
    const s = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n']].find((q) => a >= q[0] * 0.9995);
    return Number((n / s[0]).toPrecision(4)) + ' ' + s[1] + unit;
  };

  /* Map(wire -> {v,i,p,g,drop}) for the solver frame now on screen, or null when the circuit is not live */
  function readings() {
    const R = window.CR ? window.CR() : null;
    if (!R || !R.op || !R.C || (R.errs && R.errs.length) || !window.WIRE_AMPS) return null;
    const sel = window.FXSEL || { k: 'op', i: -1 };
    const frame = (sel.k === 'tran' || sel.k === 'dc') && R[sel.k] && R[sel.k].X[sel.i];
    const x = frame || R.op.x;
    const amps = window.WIRE_AMPS(R, x, sel);
    const dz = window.CIRC && window.CIRC.deadZone ? window.CIRC.deadZone() : null;
    const segs = extract(S.M).segs, idx = R.C.idx, out = new Map();
    S.M.wires.forEach((w) => {
      const seg = segs.find((s) => s.w === w), net = seg && seg.net != null ? String(seg.net) : null;
      let v = NaN;
      if (net === '0') v = 0;
      else if (net != null) {
        const n = net in idx ? idx[net] : idx[net.toLowerCase()];
        if (n !== undefined) v = n < 0 ? 0 : x[n];
      }
      let i = amps.get(w) || 0;
      if (i < 1e-9) i = 0;
      if (dz && net != null && dz.nets.has(net)) { v = 0; i = 0; }   /* wire of a switched-off circuit */
      const r = window.wireReadResistance(w);
      out.set(w, { gnd: net === '0', v, i, p: w.fb ? 0 : i * i * r, g: w.fb ? 0 : r > 0 ? 1 / r : Infinity, drop: i * r });
    });
    return out;
  }

  const text = (k, m) => fmt(m[k], { v: 'V', i: 'A', p: 'W', g: 'S' }[k]) + (k === 'v' && m.gnd ? ' (GND)' : '');

  /* label beside the middle of the wire's longest segment */
  function label(w, m, U) {
    const lines = KEYS.filter((k) => w.meter[k[0]]).map((k) => text(k[0], m));
    let a, b, len = -1;
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const L = Math.hypot(w.pts[i + 1][0] - w.pts[i][0], w.pts[i + 1][1] - w.pts[i][1]);
      if (L > len) { len = L; a = w.pts[i]; b = w.pts[i + 1]; }
    }
    const x = (a[0] + b[0]) / 2 * U, y = (a[1] + b[1]) / 2 * U;
    const vertical = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
    const H = 12, above = Math.ceil(lines.length / 2);
    return lines.map((t, n) => {
      const tx = vertical ? x + 9 : x;
      const ty = vertical ? y + (n - (lines.length - 1) / 2) * H + 4
        : n < above ? y - 8 - (above - 1 - n) * H : y + 17 + (n - above) * H;
      return `<text x="${tx}" y="${ty}" text-anchor="${vertical ? 'start' : 'middle'}">${t}</text>`;
    }).join('');
  }

  function panel(all) {
    const box = document.getElementById('wmLive'), w = S.selW;
    if (!box || !w) return;
    const m = all && all.get(w);
    const s = !m ? 'Circuit is not running, so there are no readings.'
      : `Voltage: <b>${text('v', m)}</b><br>Current: <b>${text('i', m)}</b><br>Power: <b>${text('p', m)}</b><br>Conductance: <b>${text('g', m)}</b><br>Voltage drop along wire: <b>${fmt(m.drop, 'V')}</b>`;
    if (box.innerHTML !== s) box.innerHTML = s;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 120) return;
    last = now;
    try {
      const scene = document.getElementById('scene');
      if (!scene) return;
      if (!layer || !layer.parentNode) {
        layer = document.createElementNS(NS, 'g');
        layer.id = 'wmeters';
        layer.setAttribute('pointer-events', 'none');
        scene.parentNode.insertBefore(layer, document.getElementById('over'));
        html = '';
      }
      const shown = S.M.wires.filter((w) => w.meter && w.pts.length > 1);
      const all = shown.length || S.selW ? readings() : null;
      const next = all ? shown.map((w) => label(w, all.get(w), U)).join('') : '';
      if (next !== html) layer.innerHTML = html = next;
      panel(all);
    } catch (e) {
      if (!frame.warned) { frame.warned = true; console.warn('wire-meters:', e); }
    }
  }

  const base = window.wirePropertiesHTML;
  window.wirePropertiesHTML = function (wire) {
    const on = (wire && wire.meter) || {};
    const boxes = KEYS.map((k) => `<label class="wm-row"><input type="checkbox" data-wm="${k[0]}" ${on[k[0]] ? 'checked' : ''}> Show ${k[1]}</label>`).join('');
    return `<div class="field">Readings on wire${boxes}<button type="button" id="wmAll">Apply these to ALL wires</button></div>
      <p class="hint" id="wmLive"></p>` + base(wire);
  };

  document.addEventListener('change', (e) => {
    const k = e.target && e.target.dataset && e.target.dataset.wm, w = S.selW;
    if (!k || !w) return;
    mutate(() => {
      const m = Object.assign({}, w.meter);
      if (e.target.checked) m[k] = 1; else delete m[k];
      if (Object.keys(m).length) w.meter = m; else delete w.meter;
    }, 'wire-meter-' + k);
  });
  document.addEventListener('click', (e) => {
    if (!e.target || e.target.id !== 'wmAll' || !S.selW) return;
    const m = S.selW.meter;
    mutate(() => S.M.wires.forEach((w) => { if (m) w.meter = Object.assign({}, m); else delete w.meter; }), 'wire-meter-all');
  });

  const style = document.createElement('style');
  style.textContent = '#wmeters text{font:700 11px system-ui,sans-serif;fill:#111;stroke:#fff;stroke-width:3px;stroke-linejoin:round;paint-order:stroke}' +
    '.wm-row{display:flex;align-items:center;gap:8px;margin:5px 0;cursor:pointer}.wm-row input{width:auto;margin:0}';
  document.head.appendChild(style);
  requestAnimationFrame(frame);
})();