/* convent-flow.js — Conventional current flow (positive to negative) and the flow menu.
 *
 * Load AFTER electronflow.js:   <script src="convent-flow.js"></script>
 *
 * Both flows use the same solver currents and wire geometry from electronflow.js.
 *   Electron Flow      : negative (-) to positive (+)
 *   Conventional Flow  : positive (+) to negative (-), the exact reverse
 * Both use the same yellow dots. One flow is shown at a time. The menu markup and styles are in index.html.
 */
(function () {
  "use strict";

  var NAMES = { electron: "Electron", conventional: "Conventional" };
  var mode = "electron";
  var running = true;

  var menu, toggle, list, label;

  function apply() {
    var EF = window.ElectronFlow;
    if (!EF) return;
    EF.setSense(mode === "conventional" ? -1 : 1);
    EF.enable(running);
    var layer = document.getElementById("eflow");
    if (layer) layer.classList.toggle("conventional", mode === "conventional");

    label.textContent = running ? NAMES[mode] : "Flow off";
    toggle.classList.toggle("on", running);
    list.querySelectorAll("[data-flow]").forEach(function (b) {
      var active = running && b.dataset.flow === mode;
      b.querySelector(".act").textContent = active ? "Stop" : "Start";
      b.setAttribute("aria-label", (active ? "Stop " : "Start ") + NAMES[b.dataset.flow] + " Flow");
    });
  }

  /* the #eflow layer is created by electronflow.js on its first frame */
  function tagLayer() {
    var layer = document.getElementById("eflow");
    if (!layer) { requestAnimationFrame(tagLayer); return; }
    layer.classList.toggle("conventional", mode === "conventional");
  }

  function open(show) {
    list.hidden = !show;
    toggle.setAttribute("aria-expanded", String(show));
    if (!show) return;
    /* keep the list inside the canvas on narrow screens */
    list.style.left = "0px";
    var box = (menu.closest(".canvas-wrap") || document.body).getBoundingClientRect();
    var over = list.getBoundingClientRect().right - (box.right - 6);
    if (over > 0) list.style.left = -over + "px";
  }

  function init() {
    menu = document.getElementById("flowMenu");
    if (!menu || !window.ElectronFlow) return;
    toggle = document.getElementById("tEl");
    list = document.getElementById("flowList");
    label = document.getElementById("flowNow");

    toggle.addEventListener("click", function () { open(list.hidden); });
    list.addEventListener("click", function (e) {
      var b = e.target.closest("[data-flow]");
      if (!b) return;
      var pick = b.dataset.flow;
      if (running && pick === mode) running = false;
      else { mode = pick; running = true; }
      apply();
      open(false);
      toggle.focus();
    });
    document.addEventListener("pointerdown", function (e) { if (!menu.contains(e.target)) open(false); }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !list.hidden) { open(false); toggle.focus(); }
    });

    apply();
    tagLayer();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
