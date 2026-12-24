// Hero product console: tabs + a replay of the real approval flow (sample data).
(function () {
  var root = document.getElementById("console");
  if (!root) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var tabs = root.querySelectorAll(".c-tab");
  var played = { plan: false, guard: false };

  function show(name) {
    tabs.forEach(function (t) { t.setAttribute("aria-selected", t.dataset.view === name ? "true" : "false"); });
    root.querySelectorAll(".c-view").forEach(function (v) { v.hidden = v.id !== "view-" + name; });
    if (name === "guard" && !played.guard) playGuard();
  }
  tabs.forEach(function (t) { t.addEventListener("click", function () { show(t.dataset.view); }); });

  function reveal(log, lines, done) {
    log.innerHTML = "";
    lines.forEach(function (l, i) {
      var d = document.createElement("div");
      d.innerHTML = l;
      log.appendChild(d);
      setTimeout(function () { d.classList.add("in"); if (i === lines.length - 1 && done) done(); }, reduce ? 0 : 500 + i * 650);
    });
  }

  var btn = document.getElementById("c-approve");
  var planLog = document.getElementById("plan-log");
  function playPlan() {
    if (played.plan) return;
    played.plan = true;
    btn.setAttribute("aria-disabled", "true");
    btn.textContent = "Approved";
    reveal(planLog, [
      '<span class="c">$ finops apply p-7f3a</span>',
      '<span class="g">✓</span> digest sha256:9c1e…a41 matches the approved plan',
      '<span class="g">✓</span> approved by <b>j.lee@team</b> · 14:02',
      '<span class="y">↷</span> snap-0d1f skipped: now backs an AMI (changed since scan)',
      '<span class="g">✓</span> 2 applied · 1 skipped · 0 touched outside the plan'
    ], function () { document.getElementById("kpi-saved").textContent = "$300.60/mo"; });
  }
  btn.addEventListener("click", playPlan);

  function playGuard() {
    played.guard = true;
    root.querySelectorAll(".budget .fill").forEach(function (f) { f.style.width = f.dataset.w; });
    reveal(document.getElementById("guard-log"), [
      '<span class="c">support-bot</span> claude call · $0.018 · reserved, settled',
      '<span class="r">✗</span> search-agent loop stopped: team budget reached',
      '<span class="y">⏸</span> refund.create £240 parked for human approval',
      '<span class="g">✓</span> PII redacted before the model saw it',
      '<span class="g">✓</span> audit chain verified · 1,284 entries'
    ]);
  }

  // Play the approval once the console scrolls into view, so visitors see the flow without clicking.
  if (reduce) { playPlan(); } else if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (e, o) {
      if (e[0].isIntersecting) { o.disconnect(); setTimeout(playPlan, 1800); }
    }, { threshold: 0.5 }).observe(root);
  }
})();
