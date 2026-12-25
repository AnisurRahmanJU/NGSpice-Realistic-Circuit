/* text.js - load AFTER ngspice.js and node-code.js.
   "Text" toolbar button: add notes to the circuit. Each note is one comment line right after .title:
       *Text1: RC wave form creation
       *Text2: RC Charging /Discharging
   Add / edit / delete on the canvas or directly in the code. Tap a note to edit or delete it, drag it to move it
   (a moved note gets " (position x,y)" at the end of its line). */
(function () {
  'use strict';
  if (window.TEXT_NOTES || typeof drawScene !== 'function') return;
  window.TEXT_NOTES = true;

  const RE = /^\*\s*Text\s*\d*\s*:\s*(.*?)(?:\s*\(position\s+(-?\d+)\s*,\s*(-?\d+)\))?\s*$/i;

  /* one note = one code line; a line break inside the note is written as the two characters \n */
  const rows = (s) => String(s).split('\\n');
  const tall = (s) => Math.ceil((rows(s).length * 16 + 4) / U);   /* height in grid units */

  /* the netlist comments kept by the simulator (M.notes) are the only storage, so code and canvas always agree */
  function texts(M) {
    const out = [];
    (M.notes || []).forEach((n, i) => {
      const m = RE.exec(n.t);
      if (m) out.push({ i, text: m[1], x: m[2] == null ? null : +m[2], y: m[3] == null ? null : +m[3] });
    });
    let x0 = Infinity, y0 = Infinity;
    M.parts.forEach((p) => { const b = partBox(p); x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); });
    M.wires.forEach((w) => w.pts.forEach((q) => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); }));
    if (x0 === Infinity) { x0 = 0; y0 = 0; }
    /* notes without a position are stacked above the circuit, first one on top */
    const free = out.filter((t) => t.x == null);
    let bottom = Math.round(y0) - 4;
    for (let k = free.length - 1; k >= 0; k--) {
      bottom -= tall(free[k].text);
      free[k].px = Math.round(x0);
      free[k].py = bottom;
    }
    out.forEach((t) => { if (t.x != null) { t.px = t.x; t.py = t.y; } });
    return out;
  }
  const width = (s) => Math.max(20, ...rows(s).map((r) => r.length * 7.4));

  /* ---------- canvas, SVG / PNG export and Fit ---------- */
  const baseScene = drawScene;
  window.drawScene = function (M, o) {
    let s = baseScene(M, o);
    texts(M).forEach((t) => {
      const x = t.px * U, y = t.py * U, w = width(t.text) + 10;
      s += `<g class="note-text" data-text="${t.i}" pointer-events="all" style="cursor:move">` +
        `<rect x="${x - 5}" y="${y - 13}" width="${w}" height="${19 + (rows(t.text).length - 1) * 16}" rx="4" fill="#fff" fill-opacity=".9" stroke="#90a4ae" stroke-width=".7"/>` +
        `<text x="${x}" y="${y + 1}" font-family="sans-serif" font-size="13" font-weight="600" fill="#102a43">${rows(t.text).map((r, k) => `<tspan x="${x}" dy="${k ? 16 : 0}">${esc(r) || ' '}</tspan>`).join('')}</text></g>`;
    });
    return s;
  };
  if (typeof bounds === 'function') {
    const baseBounds = bounds;
    window.bounds = function () {
      const b = baseBounds();
      const list = texts(S.M);
      if (!list.length) return b;
      const r = b || { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      list.forEach((t) => {
        r.x0 = Math.min(r.x0, t.px - 1); r.y0 = Math.min(r.y0, t.py - 2);
        r.x1 = Math.max(r.x1, t.px + width(t.text) / U + 1); r.y1 = Math.max(r.y1, t.py + tall(t.text));
      });
      return r;
    };
  }

  /* ---------- changes (go through mutate(), so Undo / Redo work and the code is rewritten) ---------- */
  function change(fn) {
    mutate(() => {
      const placed = texts(S.M);   /* where each note is now */
      const notes = (S.M.notes || []).map((n) => Object.assign({}, n));
      const list = placed.map((t) => ({ text: t.text, pos: ` (position ${t.px},${t.py})` }));
      fn(list);
      list.forEach((t, k) => {   /* a new note goes under the previous one; the first goes above the circuit */
        if (t.pos) return;
        const prev = k && /(-?\d+),(-?\d+)/.exec(list[k - 1].pos);
        let x = prev ? +prev[1] : 0, y = prev ? +prev[2] + tall(list[k - 1].text) : 0;
        if (!prev) {
          const tmp = texts(Object.assign({}, S.M, { notes: [{ t: '*Text1: a' }] }))[0];
          x = tmp.px; y = tmp.py - (tall(t.text) - tall('a'));
        }
        t.pos = ` (position ${x},${y})`;
      });
      /* text lines always come first after .title, numbered 1, 2, 3 ... */
      S.M.notes = list.map((t, k) => ({ t: `*Text${k + 1}: ${t.text}${t.pos}`, at: 'head' }))
        .concat(notes.filter((n) => !RE.test(n.t)));
    });
    draw();
  }
  const orderOf = (noteIndex) => texts(S.M).findIndex((t) => t.i === noteIndex);

  /* ---------- text box ---------- */
  const css = document.createElement('style');
  css.textContent = '#txtBox{position:fixed;inset:0;z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:18vh 16px 0;background:rgba(0,0,0,.4)}' +
    '#txtBox .card{width:100%;max-width:360px;box-sizing:border-box;padding:16px;border-radius:12px;background:var(--panel,#fff);color:var(--ink,#102a43);box-shadow:0 8px 30px rgba(0,0,0,.3)}' +
    '#txtBox textarea{display:block;resize:vertical;font-family:inherit;line-height:1.4;width:100%;box-sizing:border-box;margin:10px 0 14px;padding:10px;font-size:16px;border:1px solid var(--line,#ccd);border-radius:8px;background:transparent;color:inherit}' +
    '#txtBox .row{display:flex;gap:8px;justify-content:flex-end}#txtBox button{padding:9px 16px;border-radius:8px;border:1px solid var(--line,#ccd);background:transparent;color:inherit;font-weight:600;cursor:pointer}' +
    '#txtBox button.ok{background:#1e90e0;border-color:#1e90e0;color:#fff}#txtBox button.del{margin-right:auto;color:#d32f2f}';
  document.head.appendChild(css);

  function openBox(order) {   /* order = -1: new note */
    if (document.getElementById('txtBox')) return;
    const editing = order >= 0;
    const box = document.createElement('div');
    box.id = 'txtBox';
    box.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="Circuit text"><b>${editing ? 'Edit text' : 'Add text'}</b>` +
      '<textarea rows="4" maxlength="500" placeholder="Type your text"></textarea><div class="row">' +
      (editing ? '<button type="button" class="del">Delete</button>' : '') +
      '<button type="button" class="no">Cancel</button><button type="button" class="ok">OK</button></div></div>';
    document.body.appendChild(box);
    const input = box.querySelector('textarea');
    if (editing) input.value = rows(texts(S.M)[order].text).join('\n');
    const close = () => box.remove();
    const ok = () => {
      const value = input.value.trim().split(/\r?\n/).map((r) => r.trimEnd()).join('\\n');
      close();
      if (!value) return;
      change((list) => { if (editing) list[order].text = value; else list.push({ text: value, pos: '' }); });
      if (editing) return;
      const last = texts(S.M).pop(), r = document.getElementById('svg').getBoundingClientRect();
      /* bring the new note into view if it landed above the visible area / under the toolbar */
      if (last && r.width && last.py * U - 13 < S.vb.y + 90 * (S.vb.w / r.width)) fit();
    };
    box.querySelector('.ok').onclick = ok;
    box.querySelector('.no').onclick = close;
    if (editing) box.querySelector('.del').onclick = () => { close(); change((list) => list.splice(order, 1)); };
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();   /* keep Delete, R, Ctrl+Z ... away from the circuit */
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ok();   /* plain Enter = new line */
      if (e.key === 'Escape') close();
    });
    input.focus();
  }

  /* ---------- tap = edit, drag = move ---------- */
  window.addEventListener('pointerdown', (e) => {
    const g = e.target.closest && e.target.closest('#svg .note-text');
    if (!g || e.button > 0) return;
    e.stopPropagation();
    e.preventDefault();
    const svgEl = document.getElementById('svg');
    const at = (ev) => new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svgEl.getScreenCTM().inverse());
    const start = at(e), order = orderOf(+g.dataset.text);
    let moved = false, dx = 0, dy = 0;
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 6) moved = true;
      if (!moved) return;
      const p = at(ev);
      dx = p.x - start.x; dy = p.y - start.y;
      g.setAttribute('transform', `translate(${dx} ${dy})`);
    };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      if (order < 0 || ev.type === 'pointercancel') { draw(); return; }
      if (!moved) { setTimeout(() => openBox(order), 60); return; }
      const t = texts(S.M)[order];
      change((list) => { list[order].pos = ` (position ${Math.round(t.px + dx / U)},${Math.round(t.py + dy / U)})`; });
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
  }, true);

  /* ---------- toolbar button ---------- */
  const btn = document.createElement('button');
  btn.id = 'tText';
  btn.type = 'button';
  btn.title = 'Add text to the circuit';
  btn.innerHTML = '<i class="fa-solid fa-font" aria-hidden="true"></i><span>Text</span>';
  btn.addEventListener('click', () => openBox(-1));
  /* place: Electron, speed (Normal), Nodes, Text, Schematic/Realistic switch */
  const view = document.querySelector('.viewsw');
  if (view) {
    view.before(btn);
    /* the speed box (#tElSpd) is added later by electronflow.js: step behind it when it appears */
    const place = () => {
      const speed = document.getElementById('tElSpd');
      if (!speed) return false;
      speed.after(...[document.getElementById('nodeMenu'), btn].filter(Boolean));   /* Normal, Nodes, Text */
      return true;
    };
    if (!place()) {
      const watch = new MutationObserver(() => { if (place()) watch.disconnect(); });
      watch.observe(view.parentNode, { childList: true, subtree: true });
    }
  }
  draw();
})();
