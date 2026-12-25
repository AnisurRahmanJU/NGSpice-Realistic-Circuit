/* node-code.js - load AFTER ngspice.js (best: after link.js).
   1) Select a part or wire on the canvas -> its netlist line(s) blink in the NGSpice editor.
   2) Node names are hidden by default; show them from the toolbar "Nodes" menu ("Visible" is ticked for every part and wire).
      RWIRE code lines are hidden; a wire's line appears only while that wire is selected.
   Changes no existing file: it only wraps drawScene() and adds one layer behind the editor text. */
(function () {
  'use strict';
  if (typeof drawScene !== 'function' || window.NODE_CODE) return;
  window.NODE_CODE = true;
  const src = document.getElementById('src');
  if (!src) return;
  const low = (s) => String(s == null ? '' : s).toLowerCase();

  const show = { comp: false, wire: false };   /* the toolbar "Nodes" menu; kept when another circuit is loaded */
  const allOn = () => show.comp && show.wire;

  /* ---------- RWIRE lines: hidden in the editor unless their wire is selected ----------
     The textarea holds only the visible lines. Reading src.value still gives the FULL netlist,
     so simulation, Copy and Save keep working. */
  const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  const RW = /^\s*(RWIRE\d+)\s/i;
  let full = '', shown0 = '', hidden = [];
  const visible = () => native.get.call(src);
  let openKey = '';
  function selectedWireLines() {
    try { return new Set(extract(S.M).resistors.filter((r) => r.w === S.selW || S.selWs.has(r.w)).map((r) => low(r.name))); }
    catch (e) { return new Set(); }   /* model not ready */
  }
  function put(text) {   /* app -> editor */
    full = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    const open = selectedWireLines();
    openKey = [...open].join();
    hidden = [];
    shown0 = full.split('\n').filter((l) => {
      const m = RW.exec(l);
      if (!m || open.has(low(m[1]))) return true;
      hidden.push(l);
      return false;
    }).join('\n');
    native.set.call(src, shown0);
  }
  function get() {   /* editor -> app */
    const now = visible();
    if (now === shown0) return full;
    const lines = now.split('\n');
    const names = (t) => t.split('\n').slice(1).filter((l) => /^[a-z]/i.test(l) && !RW.test(l)).map((l) => low(l.split(/\s+/)[0]));
    const mine = new Set(names(now)), before = names(shown0);
    /* a different netlist was pasted over the old one: do not carry the old wires into it */
    if (before.length && !before.some((n) => mine.has(n))) hidden = [];
    const have = new Set(lines.map((l) => low((RW.exec(l) || [])[1])));
    const add = hidden.filter((l) => !have.has(low(RW.exec(l)[1])));
    let at = lines.findIndex((l) => /^\s*(\.(ic|op|dc|ac|tran|control|end)\b|\* Initial conditions)/i.test(l));
    if (at < 0) at = lines.length;
    full = lines.slice(0, at).concat(add, lines.slice(at)).join('\n');
    shown0 = now;
    return full;
  }
  Object.defineProperty(src, 'value', { configurable: true, get, set: put });
  const rerender = () => { put(get()); gutter(); };

  /* line numbers and colours must follow the visible text */
  window.highlight = function () {
    const lines = visible().split('\n'), all = get().split('\n');
    const bad = new Set(((S.P && S.P.errs) || []).map((x) => lines.indexOf(all[x.n])));
    document.getElementById('hl').innerHTML = lines.map((l, i) => (bad.has(i) ? `<span class="lerr">${hlLine(l) || ' '}</span>` : hlLine(l))).join('\n') + '\n';
    syncScroll();
  };
  window.gutter = function () {
    document.getElementById('gut').textContent = visible().split('\n').map((l, i) => i + 1).join('\n');
    highlight();
  };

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
    const off = new Set();   /* nodes of every UNticked part / wire */
    M.parts.filter((p) => p.sn === false).forEach((p) => partPins(p).forEach((q) => off.add(X.pin[p.id + '.' + q.name])));
    M.wires.filter((w) => w.sn === false).forEach((w) => {
      w.pts.forEach((q) => off.add(X.net(K(q[0], q[1]))));
    });
    /* component node = a node that touches a part pin; wire node = any other node (wire corner / junction) */
    const atPin = new Set();
    M.parts.filter((p) => p.t !== 'LBL').forEach((p) => partPins(p).forEach((q) => atPin.add(X.pin[p.id + '.' + q.name])));
    let s = '';
    nets.forEach((points, name) => {
      if (!(atPin.has(name) ? show.comp : show.wire) || off.has(name)) return;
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
    box.checked = all ? allOn() && S.M.parts.concat(S.M.wires).every((x) => x.sn !== false) : items.every((x) => x.sn !== false);
    box.addEventListener('input', (e) => e.stopPropagation());
    box.addEventListener('change', (e) => {
      e.stopPropagation();
      if (all) {
        S.M.parts.concat(S.M.wires).forEach((x) => { delete x.sn; });
        show.comp = show.wire = box.checked;
        refresh();
        return;
      }
      items.forEach((x) => { x.sn = box.checked; });
      draw();
    });
    const off = !all && !show.comp && !show.wire;
    label.append(box, all ? 'Show all nodes' : off ? 'Visible: show node names (turn on in Nodes menu)' : 'Visible: show node names');
    panel.prepend(label);
  }
  if (panel) new MutationObserver(addBox).observe(panel, { childList: true });

  /* ---------- "Nodes" menu after the Electron flow menu: Component nodes / Wire nodes ---------- */
  const item = (kind, title, note) => `<button type="button" data-node="${kind}" aria-pressed="false"><em class="dot"></em>` +
    `<span class="nm">${title}<small>${note}</small></span><span class="act">Show</span></button>`;
  const menu = document.createElement('div');
  menu.id = 'nodeMenu';
  menu.innerHTML = '<button id="tNodes" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="nodeList" title="Choose which node names to show">' +
    '<i class="fa-solid fa-tags" aria-hidden="true"></i><span>Nodes ▾</span></button>' +
    '<div id="nodeList" role="group" aria-label="Node names" hidden>' +
    item('comp', 'Component nodes', 'At component terminals') +
    item('wire', 'Wire nodes', 'Wire corners and junctions') + '</div>';
  const toggle = menu.firstChild, list = menu.lastChild;
  const css = document.createElement('style');
  css.textContent = '#nodeMenu{position:relative;display:flex}#nodeList{position:absolute;top:calc(100% + 8px);left:0;width:230px;max-width:calc(100vw - 32px);box-sizing:border-box;padding:4px;background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow)}' +
    '#nodeList[hidden]{display:none}#nodeMenu #nodeList button{display:flex;align-items:center;width:100%;height:auto;flex-direction:row;gap:9px;padding:7px 8px;text-align:left;line-height:1.3}' +
    '#nodeList .dot{flex:none;width:9px;height:9px;border-radius:50%;border:1px solid var(--mut)}#nodeList [aria-pressed=true] .dot{background:#1565c0;border-color:#1565c0}' +
    '#nodeMenu #nodeList span.nm{flex:1;font-size:12px;color:var(--ink)}#nodeList small{display:block;font-size:10px;font-weight:500;color:var(--mut)}' +
    '#nodeMenu #nodeList span.act{min-width:34px;text-align:center;font-size:11px;padding:2px 6px;border:1px solid var(--line);border-radius:6px;color:var(--ink)}';
  document.head.appendChild(css);
  function open(on) {
    list.hidden = !on;
    toggle.setAttribute('aria-expanded', String(on));
    if (!on) return;
    list.style.left = '0px';   /* keep the list inside the canvas on narrow screens */
    const area = (menu.closest('.canvas-wrap') || document.body).getBoundingClientRect();
    const over = list.getBoundingClientRect().right - (area.right - 6);
    if (over > 0) list.style.left = -over + 'px';
  }
  function refresh() {
    list.querySelectorAll('[data-node]').forEach((b) => {
      b.setAttribute('aria-pressed', String(show[b.dataset.node]));
      b.querySelector('.act').textContent = show[b.dataset.node] ? 'Hide' : 'Show';
    });
    toggle.classList.toggle('on', show.comp || show.wire);
    draw();
    const old = panel && panel.querySelector('#nc-box');
    if (old) old.remove();
    addBox();
  }
  toggle.addEventListener('click', () => open(list.hidden));
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-node]');
    if (!b) return;
    show[b.dataset.node] = !show[b.dataset.node];
    refresh();   /* the list stays open, so both can be picked */
  });
  document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) open(false); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !list.hidden) open(false); });
  const flow = document.getElementById('flowMenu');
  if (flow) flow.after(menu);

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
    const lines = visible().split('\n'), els = [], hit = new Set();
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
      if ([...selectedWireLines()].join() !== openKey) rerender();   /* reveal / hide RWIRE lines */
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
  put(native.get.call(src));
  gutter();
  refresh();
  addBox();
})();
