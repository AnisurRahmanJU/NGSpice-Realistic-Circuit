/* node-code.js - load AFTER ngspice.js (best: after link.js).
   1) Select a part or wire on the canvas -> its netlist line(s) blink in the NGSpice editor.
   2) Node names are hidden by default. Tick "Visible" in a part's or wire's Properties (or "Show all nodes" with
      nothing selected) to show them at their nodal points, on screen and in SVG / PNG export.
   Changes no existing file: it only wraps drawScene() and adds one layer behind the editor text. */
(function () {
  'use strict';
  if (typeof drawScene !== 'function' || window.NODE_CODE) return;
  window.NODE_CODE = true;
  const src = document.getElementById('src');
  if (!src) return;
  const low = (s) => String(s == null ? '' : s).toLowerCase();

  let allNodes = false;   /* the toolbar "Nodes" button; stays on when another circuit or example is loaded */

  /* ---------- node names ---------- */
  const area = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  function nodeLayer(M) {
    const X = extract(M), nets = new Map(), busy = [];
    const add = (x, y) => {
      const n = X.net(K(x, y));
      if (n == null) return;
      if (!nets.has(n)) nets.set(n, new Map());
      const m = nets.get(n), k = K(x, y);
      if (!m.has(k)) m.set(k, { x: x * U, y: y * U, c: 0 });
      m.get(k).c++;
    };
    M.wires.forEach((w) => {
      w.pts.forEach((q) => add(q[0], q[1]));
      for (let i = 0; i + 1 < w.pts.length; i++) {
        const a = w.pts[i], b = w.pts[i + 1];
        if (a[0] === b[0] || a[1] === b[1]) busy.push([Math.min(a[0], b[0]) * U - 4, Math.min(a[1], b[1]) * U - 4, Math.max(a[0], b[0]) * U + 4, Math.max(a[1], b[1]) * U + 4]);
      }
    });
    M.parts.forEach((p) => {
      partPins(p).forEach((q) => add(q.x, q.y));
      const b = partBox(p);
      busy.push([b[0] * U, b[1] * U, b[2] * U, b[3] * U]);
      if (p.t === 'GND' || p.t === 'LBL') return;
      try {   /* keep clear of the part's name / value text */
        const l = labelPos(p), w = Math.min(100, Math.max(String(p.n).length, String(p.v).length) * 6);
        const x = l.a === 'middle' ? l.x - w / 2 : l.a === 'end' ? l.x - w : l.x;
        busy.push([x, l.y - 10, x + w, l.y + (l.dy || 12) + 3]);
      } catch (e) { /* ignore */ }
    });
    const want = new Set();   /* nodes of every ticked part / wire */
    M.parts.filter((p) => p.sn).forEach((p) => partPins(p).forEach((q) => want.add(X.pin[p.id + '.' + q.name])));
    M.wires.filter((w) => w.sn).forEach((w) => {
      w.pts.forEach((q) => want.add(X.net(K(q[0], q[1]))));
      X.resistors.filter((r) => r.w === w).forEach((r) => { want.add(r.a); want.add(r.b); });
    });
    let s = '';
    nets.forEach((points, name) => {
      if (!allNodes && !want.has(name)) return;
      const w = String(name).length * 5.6 + 7, h = 12;
      let best = null;
      points.forEach((pt) => {
        [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]].forEach((d, i) => {
          const cx = pt.x + d[0] * (w / 2 + 5), cy = pt.y + d[1] * 12;
          const box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
          const score = busy.reduce((sum, b) => sum + area(box, b), 0) + i * 0.1 - pt.c;
          if (!best || score < best.score) best = { score, box, cx, cy, pt };
        });
      });
      if (!best) return;
      busy.push(best.box, best.box);   /* two labels must never cover each other */
      s += `<circle cx="${best.pt.x}" cy="${best.pt.y}" r="2.2" fill="#1565c0"/>` +
        `<rect x="${best.box[0]}" y="${best.box[1]}" width="${w}" height="${h}" rx="3" fill="#fff" fill-opacity=".92" stroke="#1565c0" stroke-width=".8"/>` +
        `<text x="${best.cx}" y="${best.cy + 3.2}" text-anchor="middle" font-family="monospace" font-size="9" font-weight="700" fill="#0d47a1">${esc(String(name))}</text>`;
    });
    return `<g class="node-names" pointer-events="none">${s}</g>`;
  }
  const baseScene = drawScene;
  window.drawScene = function (M, o) {
    /* nets:false turns off the old "user names only" text, so no name is written twice.
       The new group is added LAST, so wire i is still scene child i. */
    const s = baseScene(M, Object.assign({}, o, { nets: false }));
    setTimeout(sync, 0);
    try { return s + nodeLayer(M); } catch (e) { return s; }
  };

  /* ---------- "Visible" checkbox in the Properties panel ---------- */
  const panel = document.getElementById('pProp');
  function addBox() {
    if (!panel || panel.querySelector('#nc-box')) return;
    const items = S.M.parts.filter((p) => S.sel.has(p.id)).concat(S.M.wires.filter((w) => w === S.selW || S.selWs.has(w)));
    const all = !items.length;
    const label = document.createElement('label');
    label.id = 'nc-box';
    label.style.cssText = 'display:flex;align-items:center;gap:8px;margin:0 0 12px;font-weight:600;cursor:pointer';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.style.cssText = 'width:18px;height:18px;margin:0;flex:none';
    box.checked = allNodes || (!all && items.every((x) => x.sn));
    box.disabled = !all && allNodes;
    box.addEventListener('input', (e) => e.stopPropagation());
    box.addEventListener('change', (e) => {
      e.stopPropagation();
      if (all) { setAll(box.checked); return; }
      items.forEach((x) => { x.sn = box.checked; });
      draw();
    });
    label.append(box, all ? 'Show all nodes' : box.disabled ? 'Visible (all nodes are on)' : 'Visible: show node names');
    panel.prepend(label);
  }
  if (panel) new MutationObserver(addBox).observe(panel, { childList: true });

  /* ---------- one-click "Nodes" button, right after the Electron flow button ---------- */
  const flow = document.getElementById('flowMenu');
  const btn = document.createElement('button');
  btn.id = 'tNodes';
  btn.type = 'button';
  btn.title = 'Show / hide all node names';
  btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<i class="fa-solid fa-tags" aria-hidden="true"></i><span>Nodes</span>';
  function setAll(on) {
    allNodes = on;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    draw();
    const old = panel && panel.querySelector('#nc-box');
    if (old) old.remove();
    addBox();
  }
  btn.addEventListener('click', () => setAll(!allNodes));
  if (flow) flow.after(btn);

  /* ---------- blinking code lines ---------- */
  const style = document.createElement('style');
  style.textContent = '#nc-layer{position:absolute;inset:0;overflow:hidden;pointer-events:none}' +
    '#nc-layer div{position:absolute;left:0;right:0;background:rgba(255,179,0,.4);border-left:4px solid #ff8f00;animation:ncBlink .9s ease-in-out infinite}' +
    '@keyframes ncBlink{50%{opacity:.15}}@media (prefers-reduced-motion:reduce){#nc-layer div{animation:none}}';
  document.head.appendChild(style);
  const layer = document.createElement('div');
  layer.id = 'nc-layer';
  layer.setAttribute('aria-hidden', 'true');
  src.parentNode.insertBefore(layer, src.parentNode.firstChild);

  function findLines() {
    const lines = src.value.split('\n'), els = [], hit = new Set();
    let skip = false;
    lines.forEach((text, i) => {   /* element lines only: no comments, directives, .control or .subckt bodies */
      const t = text.trim();
      if (/^\.(control|subckt)\b/i.test(t)) skip = true;
      else if (/^\.(endc|ends)\b/i.test(t)) skip = false;
      else if (!skip && i && /^[a-z]/i.test(t)) els.push({ i, tok: low(t).split(/\s+/) });
    });
    const mark = (e) => {
      hit.add(e.i);
      for (let j = e.i + 1; j < lines.length && /^\s*\+/.test(lines[j]); j++) hit.add(j);
      if (low(lines[e.i - 1]).startsWith('*' + e.tok[0] + ' rotation')) hit.add(e.i - 1);
    };
    const X = extract(S.M);
    const onNet = (n) => els.filter((e) => e.tok.slice(1).includes(low(n))).forEach(mark);
    S.M.parts.filter((p) => S.sel.has(p.id)).forEach((p) => {
      if (SYMS[p.t].pre) els.filter((e) => e.tok[0] === low(p.n)).forEach(mark);
      else partPins(p).forEach((q) => onNet(X.pin[p.id + '.' + q.name]));   /* ground / net label: every line on that node */
    });
    S.M.wires.filter((w) => w === S.selW || S.selWs.has(w)).forEach((w) => {
      const rs = X.resistors.filter((r) => r.w === w);
      if (!rs.length) { onNet(X.net(K(w.pts[0][0], w.pts[0][1]))); return; }   /* ideal wire: no RWIRE line */
      rs.forEach((r) => {
        const same = (e) => [e.tok[1], e.tok[2]].sort().join() === [low(r.a), low(r.b)].sort().join();
        const named = els.filter((e) => e.tok[0] === low(r.name) && same(e));
        (named.length ? named : els.filter(same)).forEach(mark);
      });
    });
    return [...hit].sort((a, b) => a - b);
  }

  let shown = '', scrolled = '';
  function sync() {
    try {
      const picked = [...S.sel].join() + '|' + S.M.wires.map((w, i) => (w === S.selW || S.selWs.has(w) ? i : '')).join('');
      const lines = findLines();
      const cs = getComputedStyle(src), lh = parseFloat(cs.lineHeight) || 20, top = parseFloat(cs.paddingTop) || 0;
      /* bring the first line into view once per new selection, as soon as the code tab is visible (focus is not moved) */
      if (!lines.length) scrolled = '';
      else if (picked !== scrolled && src.clientHeight) {
        scrolled = picked;
        const y = top + lines[0] * lh;
        if (y < src.scrollTop || y + lh > src.scrollTop + src.clientHeight) {
          src.scrollTop = Math.max(0, y - src.clientHeight / 3);
          src.dispatchEvent(new Event('scroll'));
        }
      }
      const key = lines.join() + '@' + src.scrollTop;
      if (key === shown) return;   /* unchanged: do not restart the blink */
      shown = key;
      layer.innerHTML = lines.map((i) => `<div style="top:${top + i * lh - src.scrollTop}px;height:${lh}px"></div>`).join('');
    } catch (e) { /* never break the simulator */ }
  }
  src.addEventListener('scroll', sync);
  src.addEventListener('input', () => setTimeout(sync, 0));
  setInterval(sync, 300);   /* catches selection changes that do not redraw, and the tab being opened */
  draw();
  addBox();
})();
