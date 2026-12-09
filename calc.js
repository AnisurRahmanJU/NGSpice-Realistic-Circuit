/* calc.js — searchable circuit-calculator library */
(function () {
  'use strict';
  var cats = window.CALC_CATS || [], data = window.CALC_DATA || [];
  var $ = function (id) { return document.getElementById(id); };
  var state = { category: -1, search: '', sort: 'default', active: null };
  var prefix = { G:1e9, M:1e6, k:1e3, K:1e3, m:1e-3, u:1e-6, 'µ':1e-6, 'μ':1e-6, n:1e-9, N:1e-9, p:1e-12, P:1e-12, f:1e-15 };
  var constants = { PI:Math.PI, eps0:8.8541878128e-12, mu0:4*Math.PI*1e-7, Vt:0.02585 };
  var math = {
    sqrt:Math.sqrt, exp:Math.exp, ln:Math.log, log10:function(x){return Math.log(x)/Math.LN10;},
    sin:Math.sin, cos:Math.cos, tan:Math.tan, asin:Math.asin, acos:Math.acos, atan:Math.atan,
    atan2:Math.atan2, abs:Math.abs, min:Math.min, max:Math.max, deg:function(x){return x*180/Math.PI;},
    e12:function(x){return standard(x,true);}, e12dn:function(x){return standard(x,false);}
  };
  function standard(x, up) {
    var e=[1,1.2,1.5,1.8,2.2,2.7,3.3,3.9,4.7,5.6,6.8,8.2];
    if (!(x>0) || !isFinite(x)) return NaN;
    var p=Math.pow(10,Math.floor(Math.log10(x))), m=x/p;
    if(up){for(var i=0;i<e.length;i++)if(e[i]>=m*(1-1e-9))return +(e[i]*p).toPrecision(4);return +(10*p).toPrecision(4);}
    for(var j=e.length-1;j>=0;j--)if(e[j]<=m*(1+1e-9))return +(e[j]*p).toPrecision(4);
    return +(8.2*p/10).toPrecision(4);
  }
  function parseValue(v) {
    var m=/^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-zA-ZµμΩ]*)\s*$/i.exec(String(v));
    if(!m)return NaN;
    var n=Number(m[1]), u=m[2];
    if(!u)return n;
    if(/^meg/i.test(u))return n*1e6;
    var p=prefix[u.charAt(0)];
    if(p!=null){var tail=u.slice(1);if(!tail || /^(ohms?|Ω|v|a|f|h|hz|w|s|%|deg|var|m|mm|cm|cm²|mm²)$/i.test(tail))return n*p;}
    if(/^(ohms?|Ω|v|a|f|h|hz|w|s|%|deg|var|m|mm|cm|cm²|mm²)$/i.test(u))return n;
    return NaN;
  }
  function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function fmt(n, unit) {
    if(typeof n==='string')return n;
    if(n==null || !isFinite(n))return '—';
    if(n===0)return '0';
    var a=Math.abs(n), scales=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p']];
    var chosen=scales[3];
    for(var i=0;i<scales.length;i++){if(a>=scales[i][0]*0.999){chosen=scales[i];break;}}
    if(a<1e-12) return n.toExponential(4);
    var v=n/chosen[0], str=Number(v.toPrecision(5)).toString();
    return str+(chosen[1] ? ' '+chosen[1] : '');
  }
  function evaluate(expr, values) {
    var keys=Object.keys(values), vals=keys.map(function(k){return values[k];});
    var params=keys.concat(['sqrt','exp','ln','log10','sin','cos','tan','asin','acos','atan','atan2','abs','min','max','deg','e12','e12dn','PI','eps0','mu0','Vt']);
    expr=expr.replace(/\^/g,'**');
    var fn=Function.apply(null,params.concat(['"use strict"; return ('+expr+');']));
    return fn.apply(null,vals.concat([math.sqrt,math.exp,math.ln,math.log10,math.sin,math.cos,math.tan,math.asin,math.acos,math.atan,math.atan2,math.abs,math.min,math.max,math.deg,math.e12,math.e12dn,constants.PI,constants.eps0,constants.mu0,constants.Vt]));
  }
  function iconFor(cat){var c=cats[cat]||{}, map={'fa-bolt':'fa-bolt','fa-lightbulb':'fa-lightbulb','fa-battery-half':'fa-battery-half','fa-clock':'fa-clock','fa-wave-square':'fa-wave-square','fa-filter':'fa-filter','fa-plug':'fa-plug','fa-microchip':'fa-microchip','fa-sliders':'fa-sliders','fa-stopwatch':'fa-stopwatch'};return map[c.i]||'fa-calculator';}
  (function(){
    if (document.getElementById('catHeadStyle')) return;
    var st = document.createElement('style'); st.id = 'catHeadStyle';
    st.textContent = '.cat-heading{grid-column:1/-1;display:flex;align-items:center;gap:10px;margin:14px 0 0;padding-bottom:8px;border-bottom:1px solid var(--line);font-size:16px;color:var(--ink)}.cat-heading:first-child{margin-top:0}.cat-heading i{color:var(--accent);width:18px;text-align:center}.cat-heading span{margin-left:auto;color:var(--mut);font-size:12px;font-weight:600}';
    document.head.appendChild(st);
  })();
  function filtered(){
    var a=data.filter(function(x){var ok=state.category<0||x.cat===state.category;var q=state.search.toLowerCase();return ok&&(!q||(x.t+' '+x.d+' '+(cats[x.cat]||{}).n).toLowerCase().indexOf(q)>=0);});
    if(state.sort==='az')a.sort(function(x,y){return x.t.localeCompare(y.t);});
    return a;
  }
  function renderCategories(){
    var counts=cats.map(function(_,i){return data.filter(function(x){return x.cat===i;}).length;});
    $('categoryList').innerHTML=cats.map(function(c,i){return '<button type="button" class="category-item '+(state.category===i?'active':'')+'" data-cat="'+i+'" aria-pressed="'+(state.category===i)+'"><i class="fa-solid '+esc(iconFor(i))+'"></i>'+esc(c.n)+'<span class="count">'+counts[i]+'</span></button>';}).join('');
    $('categoryList').querySelectorAll('[data-cat]').forEach(function(b){b.addEventListener('click',function(){var n=Number(b.dataset.cat);state.category=(state.category===n)?-1:n;render();});});
  }
  function renderCards(){
    var items=filtered();
    $('shownCount').textContent=items.length+' found';
    $('sectionTitle').textContent=state.category<0?'All calculators':cats[state.category].n;
    $('sectionDesc').textContent=state.search?'Search results for “'+state.search+'”':(state.category<0?'Browse all '+data.length+' calculators by topic.':'Choose a calculator from this category.');
    var cardHtml=function(x){return '<button type="button" class="calculator-card" data-id="'+esc(x.id)+'"><span class="card-top"><span class="card-icon"><i class="fa-solid '+esc(iconFor(x.cat))+'"></i></span><span class="card-category">'+esc((cats[x.cat]||{}).n||'Calculator')+'</span></span><h3>'+esc(x.t)+'</h3><p>'+esc(x.d)+'</p><span class="card-open">Open calculator <i class="fa-solid fa-arrow-right"></i></span></button>';};
    if(state.category<0){   /* all categories: one heading + its calculators, for every category */
      $('calculatorGrid').innerHTML=cats.map(function(c,i){
        var g=items.filter(function(x){return x.cat===i;});
        return g.length?'<h3 class="cat-heading" id="cat_'+i+'"><i class="fa-solid '+esc(iconFor(i))+'"></i> '+esc(c.n)+'<span>'+g.length+'</span></h3>'+g.map(cardHtml).join(''):'';
      }).join('');
    }else $('calculatorGrid').innerHTML=items.map(cardHtml).join('');
    $('emptyState').hidden=items.length>0;
    $('calculatorGrid').querySelectorAll('[data-id]').forEach(function(b){b.addEventListener('click',function(){openCalculator(b.dataset.id);});});
  }
  function render(){renderCategories();renderCards();}

  /* ---------- embedded simulator (left window) ----------
     The simulator page (simulator/index.html) is loaded once in an iframe. Every time the calculator updates, calc-sim.js builds a sample
     netlist from the current values and it is sent to the simulator with its own loadText() (same method docs.html uses). */
  var sim = { frame: null, ready: false, last: '', pending: null, title: '', blocked: false, sync: true };
  function simStatus(text, kind) { var el = $('simStatus'); if (!el) return; el.textContent = text; el.className = 'sim-status' + (kind ? ' ' + kind : ''); }
  function simNote(text) { var el = $('simNote'); if (!el) return; el.hidden = !text; el.textContent = text || ''; }
  function simFit(force) { if (sim.hold && force !== true) return; try { var d = sim.frame.contentDocument, b = d && d.getElementById('tFit'); if (b) [150, 600, 1300].forEach(function (ms) { setTimeout(function () { try { b.click(); } catch (e) {} }, ms); }); } catch (e) {} }
  function simInit() {
    if (sim.frame) { if (sim.ready) simFit(); return; }
    sim.frame = $('simFrame');
    simStatus('Loading simulator…', 'busy');
    sim.frame.addEventListener('load', function () {
      var tries = 0, d, w;
      try { d = sim.frame.contentDocument; w = sim.frame.contentWindow; if (!d || !w) throw new Error('no access'); }
      catch (e) { sim.blocked = true; simStatus('Simulator not linked', ''); simNote('The calculator cannot drive the simulator when this page is opened as a local file. Open it through a web server (http / https), for example the deployed site or "python -m http.server".'); return; }
      var iv = setInterval(function () {
        tries++;
        try {
          var tp = d.getElementById('topic');
          if (typeof w.loadText === 'function' && tp && tp.options.length && d.getElementById('src')) {
            clearInterval(iv); sim.ready = true;
            try { var tm; var refit = function () { clearTimeout(tm); tm = setTimeout(simFit, 150); }; w.addEventListener('resize', refit); if (w.ResizeObserver) new w.ResizeObserver(refit).observe(d.documentElement); } catch (e) {}
            if (sim.pending) sendCircuit(); else simStatus('Simulator ready', 'ok');
          }
        } catch (e) {}
        if (tries > 120) { clearInterval(iv); simStatus('Simulator did not start', ''); simNote('The simulator window did not finish loading. Reload the page and try again.'); }
      }, 150);
    });
    sim.frame.src = 'simulator/?embed=1';
  }
  /* send the newest sample circuit to the simulator (only when the netlist really changed) */
  function sendCircuit() {
    if (!sim.pending || !sim.ready) return;
    var net = sim.pending, w = sim.frame.contentWindow;
    if (net === sim.last) { simStatus('Circuit up to date', 'ok'); return; }
    try {
      w.loadText(net, 'Sample circuit for “' + sim.title + '”. It follows the calculator values: change an input on the right and the circuit updates (turn off "Auto-update" to keep your own circuit). Each result in volts, amps or ohms has its own DMM in the circuit (DMM volts, DMM amps and DMM ohms; DMM ohms reads an unpowered copy of the resistor). AC circuits use the AC DMMs (RMS). The VirtuScope under the circuit runs the simulation of the traces named in the .control block (plot / print); the "update simulation" check box re-runs it.');
      sim.last = net; sim.hold = false; simNote(''); simStatus('Circuit updated', 'ok'); simFit();
      /* switch the simulator's "update simulation" check box on once, so the oscilloscope under the circuit shows the simulation for every calculator update (the person can untick it again) */
      try { var ck = sim.frame.contentDocument.getElementById('auto'); if (ck && !sim.autoSet) { sim.autoSet = true; if (!ck.checked) { ck.checked = true; ck.dispatchEvent(new Event('change')); } } } catch (e) {}
    } catch (e) { console.error(e); simStatus('Could not load circuit', ''); }
  }
  function updateCircuit(vals, results) {
    if (!state.active || typeof window.CALC_NET !== 'function') return;
    sim.title = state.active.t;
    sim.pending = window.CALC_NET(state.active.id, vals, results);
    if (sim.blocked) return;
    if (!sim.sync && sim.ready) { simStatus('Auto-update off — your circuit is kept', ''); return; }
    if (sim.ready) sendCircuit(); else simStatus('Waiting for simulator…', 'busy');
  }
  /* "Full simulator": open simulator/ in a new tab and load the same circuit there */
  function openFull() {
    var net = sim.pending, title = sim.title;
    var win = window.open('simulator/', '_blank'); if (!win || !net) return;
    var tries = 0, iv = setInterval(function () {
      tries++;
      try {
        var d = win.document, tp = d.getElementById('topic');
        if (d.readyState === 'complete' && typeof win.loadText === 'function' && tp && tp.options.length) { clearInterval(iv); win.loadText(net, 'Sample circuit for “' + title + '”.'); }
      } catch (e) {}
      if (tries > 80 || win.closed) clearInterval(iv);
    }, 250);
  }
  /* ---------- DMM tags: every result in volts / amps / ohms has its own DMM in the sample circuit (calc-sim.js) ----------
     window.CALC_LAST_METERS = [{kind:'V'|'A'|'O', no, name, keys:[result keys], label}] for the circuit that was just built. */
  var DMM_NAME = { V: 'DMM volts', A: 'DMM amps', O: 'DMM ohms' };
  (function(){
    if (document.getElementById('dmmChipStyle')) return;
    var st = document.createElement('style'); st.id = 'dmmChipStyle';
    st.textContent = '.dmm-chip{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:999px;background:var(--accent-t);color:var(--accent);font-size:10.5px;font-weight:700;letter-spacing:.02em;white-space:nowrap;vertical-align:middle}' +
      '.dmm-list{margin-top:6px;padding:12px;border:1px dashed var(--line);border-radius:8px;background:var(--panel)}' +
      '.dmm-list-title{font-size:12px;font-weight:700;color:var(--mut);margin-bottom:6px}' +
      '.dmm-chip.sm{margin-left:4px;padding:0 6px;font-size:10px}' +
      '.dmm-chip[data-dmm]{cursor:pointer;user-select:none;transition:background .12s,color .12s,box-shadow .12s}.dmm-chip[data-dmm]:hover,.dmm-chip[data-dmm]:focus-visible{background:var(--accent);color:#fff;box-shadow:0 0 0 3px var(--accent-t);outline:none}.dmm-chip[data-dmm]:active{transform:translateY(1px)}' +
      '.tot-box{margin-top:6px;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);display:grid;gap:10px}' +
      '.tot-row{padding-bottom:8px;border-bottom:1px dashed var(--line)}.tot-row:last-child{border-bottom:0;padding-bottom:0}' +
      '.tot-title{font-size:12px;font-weight:700;color:var(--mut)}.tot-f{font:12px ui-monospace,Menlo,Consolas,monospace;color:var(--accent);margin:2px 0}' +
      '.tot-eq{font-size:13px;line-height:1.9;overflow-wrap:anywhere}.tot-val{font-weight:700}.tot-src{color:var(--mut);font-size:12px}' +
      '.dmm-row{display:flex;gap:8px;align-items:center;font-size:12px;color:var(--mut);padding:2px 0}.dmm-row .dmm-chip{margin-left:0;min-width:84px;text-align:center}';
    document.head.appendChild(st);
  })();
  function dmmList() { return (window.CALC_METERS !== false && Array.isArray(window.CALC_LAST_METERS)) ? window.CALC_LAST_METERS : []; }
  function dmmName(m) { return DMM_NAME[m.kind] + ' ' + m.no; }
  /* one clickable DMM label: a click shows that DMM in the simulator circuit, zoomed (see focusDmm) */
  function chipHtml(m, cls) {
    return '<span class="dmm-chip' + (cls ? ' ' + cls : '') + '" data-dmm="' + esc(m.name || '') + '" role="button" tabindex="0" title="Click to show ' + esc(dmmName(m)) + ' in the circuit (zoomed)">' + esc(dmmName(m)) + '</span>';
  }
  function dmmChips(meters, key) {
    return meters.filter(function (m) { return m.keys.indexOf(key) >= 0; }).map(function (m) { return chipHtml(m); }).join('');
  }
  function dmmSummary(meters) {
    if (!meters.length) return '';
    return '<div class="dmm-list"><div class="dmm-list-title">DMMs in the circuit ('+meters.length+')</div>' +
      meters.map(function (m) { return '<div class="dmm-row">'+chipHtml(m)+'<span>'+esc(m.label)+'</span></div>'; }).join('') + '</div>';
  }
  /* ---------- TOTALS: a "total" result is shown with each of its parts (and the DMM that reads every part) ----------
     Total current = 0.5 mA (DMM amps 1) + 0.5 mA (DMM amps 2) = 1 mA      rows come from window.CALC_TOTALS(id) in calc-sim.js */
  function fv(v, u) { var s = fmt(v); if (typeof v === 'string' || s === '—') return s; return s + (/ [GMkmµnp]$/.test(s) ? '' : ' ') + (u || ''); }
  function meterOf(meters, p) {
    var f = null;
    if (p.k) f = meters.filter(function (m) { return m.keys.indexOf(p.k) >= 0; })[0];
    if (!f && p.m) f = meters.filter(function (m) { return m.label === p.m; })[0];
    return f || null;
  }
  function partHtml(meters, p, val, u, recip) {
    var m = meterOf(meters, p), s = recip ? '1/' + fv(val, u) : fv(val, u);
    if (!recip && typeof val === 'number' && val < 0) s = '(' + s + ')';
    return '<span class="tot-val">' + esc(s) + '</span>' + (m ? chipHtml(m, 'sm') : '');
  }
  function evalPart(p, env) { if (!p.e) return NaN; try { return evaluate(p.e, env); } catch (e) { return NaN; } }
  function totalsHtml(meters, vals, results) {
    if (typeof window.CALC_TOTALS !== 'function' || !state.active) return '';
    var rows = window.CALC_TOTALS(state.active.id, vals, results) || [], env = Object.assign({}, vals, results), out = [];
    rows.forEach(function (r) {
      var parts = typeof r.parts === 'function' ? r.parts(vals, results) : r.parts, u = r.u || '', tv = evalPart(r.tot, env), names, line1, line2, vs;
      if (!parts || !parts.length) return;
      vs = parts.map(function (p) { return evalPart(p, env); });
      names = parts.map(function (p) { return p.n; });
      if (r.mode === 'recip') {
        line1 = '1/' + r.tot.n + ' = ' + names.map(function (n) { return '1/' + n; }).join(' + ');
        line2 = parts.map(function (p, i) { return partHtml(meters, p, vs[i], u, true); }).join(' + ') + ' &nbsp;→&nbsp; <b>' + esc(r.tot.n) + ' = </b>' + partHtml(meters, r.tot, tv, u);
      } else if (r.mode === 'same') {
        line1 = r.tot.n + ' = ' + names.join(' = ');
        line2 = '= ' + partHtml(meters, r.tot, tv, u) + (r.src ? ' <span class="tot-src">(' + esc(r.src) + ')</span>' : '');
      } else if (r.mode === 'text') {
        line1 = r.f || (r.tot.n + ' = ' + names.join(' + '));
        line2 = parts.map(function (p, i) { return '<b>' + esc(p.n) + '</b> = ' + partHtml(meters, p, vs[i], u); }).join(' , &nbsp;') + ' &nbsp;→&nbsp; <b>' + esc(r.tot.n) + ' = </b>' + partHtml(meters, r.tot, tv, u);
      } else {
        line1 = r.tot.n + ' = ' + names.join(' + ');
        line2 = '= ' + parts.map(function (p, i) { return partHtml(meters, p, vs[i], u); }).join(' + ') + ' = ' + partHtml(meters, r.tot, tv, u) + (r.src ? ' <span class="tot-src">= ' + esc(r.src) + '</span>' : '');
      }
      out.push('<div class="tot-row"><div class="tot-title">' + esc(r.t) + '</div><div class="tot-f">' + esc(line1) + '</div><div class="tot-eq">' + line2 + '</div></div>');
    });
    return out.length ? '<div class="tot-box"><div class="dmm-list-title">Totals — each part of the total</div>' + out.join('') + '</div>' : '';
  }
  /* ---------- click a DMM label in the results -> that DMM is selected and zoomed in the simulator circuit ---------- */
  function focusDmm(name) {
    if (!name) return;
    if (sim.blocked) { simNote('The calculator cannot drive the simulator when this page is opened as a local file. Open it through a web server (http / https).'); return; }
    if (!sim.ready) { simStatus('Waiting for simulator…', 'busy'); return; }
    var w = sim.frame.contentWindow, ok = false;
    try { ok = typeof w.focusPart === 'function' && w.focusPart(name); } catch (e) { console.error(e); }
    if (ok) {
      sim.hold = true;                                   /* keep the zoom: no automatic "Fit" until the circuit is rebuilt */
      simStatus('Showing ' + name, 'ok');
      try { sim.frame.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    } else simStatus('DMM not found in the circuit' + (sim.sync ? '' : ' (Auto-update is off)'), '');
  }
  $('resultList').addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('.dmm-chip[data-dmm]'); if (c) focusDmm(c.getAttribute('data-dmm'));
  });
  $('resultList').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var c = e.target.closest && e.target.closest('.dmm-chip[data-dmm]'); if (c) { e.preventDefault(); focusDmm(c.getAttribute('data-dmm')); }
  });
  /* ---------- input form + "Add More" ----------
     Calculators with item.multi (resistor / capacitor / inductor, series or parallel) can hold 2 - 10 parts. item.setCount(N) (calc-data.js)
     rebuilds item.ins / item.outs, and calc-sim.js draws N parts in the sample circuit. */
  function renderInputs(item, keep, newKey) {
    $('inputForm').innerHTML = item.ins.map(function (x) {
      var val = (keep && keep[x.k] !== undefined) ? keep[x.k] : x.d;
      return '<div class="field' + (x.k === newKey ? ' is-new' : '') + '"><label for="v_' + esc(x.k) + '">' + esc(x.l) + '</label><div class="field-control"><input id="v_' + esc(x.k) + '" name="' + esc(x.k) + '" type="text" inputmode="decimal" value="' + esc(val) + '" spellcheck="false" required><span>' + esc(x.u || '—') + '</span></div></div>';
    }).join('');
  }
  function capWord(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
  function multiUi() {
    var bar = $('multiBar'), it = state.active; if (!bar) return;
    if (!it || !it.multi) { bar.hidden = true; return; }
    var m = it.multi;
    bar.hidden = false;
    $('multiInfo').innerHTML = '<b>' + m.n + '</b> ' + esc(m.word) + 's in ' + esc(m.mode) + '<small>You can use ' + m.min + ' to ' + m.max + ' ' + esc(m.word) + 's. Each one is added to the circuit.</small>';
    $('addMoreBtn').innerHTML = '<i class="fa-solid fa-plus"></i> Add More ' + esc(capWord(m.word));
    $('addMoreBtn').disabled = m.n >= m.max;
    $('addMoreBtn').title = m.n >= m.max ? 'Maximum of ' + m.max + ' ' + m.word + 's reached' : 'Add another ' + m.word + ' (' + m.mode + ') to the circuit';
    $('removeLastBtn').disabled = m.n <= m.min;
    $('removeLastBtn').title = m.n <= m.min ? 'At least ' + m.min + ' ' + m.word + 's are needed' : 'Remove ' + m.pre + m.n + ' from the circuit';
  }
  function changeCount(delta) {
    var it = state.active; if (!it || !it.multi || !it.setCount) return;
    var keep = {}, before = it.multi.n;
    it.ins.forEach(function (x) { var el = $('v_' + x.k); if (el) keep[x.k] = el.value; });   /* what the person typed stays */
    it.setCount(before + delta);
    if (it.multi.n === before) { multiUi(); return; }
    renderInputs(it, keep, delta > 0 ? it.multi.pre + it.multi.n : '');
    multiUi();
    calculate();                                       /* new results + the circuit in the simulator gets the extra part */
    if (delta > 0) { var el = $('v_' + it.multi.pre + it.multi.n); if (el) { try { el.focus({ preventScroll: true }); el.select(); } catch (e) {} } }
  }
  function openCalculator(id){
    var item=data.find(function(x){return x.id===id;});if(!item)return;
    state.active=item;
    $('activeCategory').textContent=(cats[item.cat]||{}).n||'Calculator';
    $('activeTitle').textContent=item.t;$('activeDesc').textContent=item.d;
    if(item.setCount)item.setCount(item.multi?item.multi.def:3);   /* every time a calculator opens it starts with its normal 3 parts */
    renderInputs(item,null);multiUi();
    $('resultList').innerHTML='<div class="result-placeholder">Change the input values and press Calculate.</div>';
    $('formulaList').innerHTML='';
    $('calculatorWorkspace').hidden=false;
    sim.last = ''; var keep = sim.sync; sim.sync = true;
    simInit();
    calculate();
    sim.sync = keep && $('simSync') ? $('simSync').checked : keep;
    $('calculatorWorkspace').scrollIntoView({behavior:'smooth',block:'start'});
  }
  function calculate(live){
    if(!state.active)return;
    var vals={},bad=[];
    state.active.ins.forEach(function(x){var el=$('v_'+x.k),v=parseValue(el.value);if(!isFinite(v)){bad.push(x.l);el.setAttribute('aria-invalid','true');}else{el.removeAttribute('aria-invalid');vals[x.k]=v;}});
    if(bad.length){if(live===true)return;$('resultList').innerHTML='<div class="result-placeholder">Please enter valid values for: '+esc(bad.join(', '))+'</div>';return;}
    var results={};
    try{
      state.active.outs.forEach(function(o){results[o.k]=evaluate(o.e,Object.assign({},vals,results));});
      updateCircuit(vals,results);           /* builds the circuit + its DMMs first, so every result can show which DMM measures it */
      var meters=dmmList();
      var rows=state.active.outs.map(function(o){
        var v=results[o.k];
        return '<div class="result-item"><div class="result-label">'+esc(o.l)+dmmChips(meters,o.k)+'</div><div class="result-value">'+esc(fmt(v,o.u))+'<span class="result-unit">'+esc(o.u||'')+'</span></div>'+(o.n?'<div class="result-note">'+esc(o.n)+'</div>':'')+'</div>';
      });
      $('resultList').innerHTML=rows.join('')+totalsHtml(meters,vals,results)+dmmSummary(meters);
    }catch(err){$('resultList').innerHTML='<div class="result-placeholder">Could not evaluate this formula. Check that all values are valid and non-zero where required.</div>';console.error(err);}
    $('formulaList').innerHTML=state.active.outs.map(function(o){return '<div class="formula-row"><code>'+esc(o.k+' = '+o.e)+'</code><span>'+esc(o.l+(o.u?' · '+o.u:''))+'</span></div>'+(o.n?'<div class="formula-row"><span>'+esc(o.n)+'</span></div>':'');}).join('');
  }
  $('calcSearch').addEventListener('input',function(){state.search=this.value;renderCards();});
  $('calcSort').addEventListener('change',function(){state.sort=this.value;renderCards();});
  $('clearFilters').addEventListener('click',function(){state.category=-1;state.search='';$('calcSearch').value='';render();});
  $('calculateBtn').addEventListener('click',function(){calculate();});
  $('simOpen').addEventListener('click',openFull);
  $('simSync').addEventListener('change',function(){sim.sync=this.checked;if(sim.sync){sim.last='';if(sim.ready)sendCircuit();}else simStatus('Auto-update off — your circuit is kept','');});
  $('simReload').addEventListener('click',function(){sim.last='';if(sim.ready)sendCircuit();});
  $('resetBtn').addEventListener('click',function(){if(!state.active)return;if(state.active.multi){state.active.setCount(state.active.multi.def);renderInputs(state.active,null);multiUi();}else state.active.ins.forEach(function(x){$('v_'+x.k).value=x.d;});calculate();});
  $('addMoreBtn').addEventListener('click',function(){changeCount(1);});
  $('removeLastBtn').addEventListener('click',function(){changeCount(-1);});
  $('closeWorkspace').addEventListener('click',function(){$('calculatorWorkspace').hidden=true;state.active=null;multiUi();});
  $('inputForm').addEventListener('submit',function(e){e.preventDefault();calculate();});
  var liveTimer;
  $('inputForm').addEventListener('input',function(e){if(e.target.matches('input')){e.target.removeAttribute('aria-invalid');clearTimeout(liveTimer);liveTimer=setTimeout(function(){calculate(true);},450);}});
  $('totalCount').textContent=data.length;$('categoryCount').textContent=cats.length;
  if(!data.length){$('calculatorGrid').innerHTML='<p>Calculator data could not be loaded. Check calc-data.js.</p>';return;}
  render();
  if(location.hash){
    var wanted=decodeURIComponent(location.hash.slice(1));
    if(wanted==='random'&&!data.some(function(x){return x.id==='random';})){   /* calc.html#random (the DMM on the home page): load one of the calculators at random */
      var pick=data[Math.floor(Math.random()*data.length)];
      wanted=pick.id;state.category=pick.cat;render();
      try{history.replaceState(null,'','#'+encodeURIComponent(wanted));}catch(e){}
    }
    if(data.some(function(x){return x.id===wanted;}))openCalculator(wanted);
  }
})();
