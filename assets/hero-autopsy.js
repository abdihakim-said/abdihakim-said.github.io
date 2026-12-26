// Homepage hero: run the real Bill Autopsy engine (assets/autopsy.js) on the made-up sample bills.
(function () {
  var body = document.getElementById("hau-body");
  if (!body || !window.BillAutopsy) return;
  var B = window.BillAutopsy;
  var tabs = document.querySelectorAll("[data-hau]");
  var open = document.getElementById("hau-open");
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function range(lo, hi) { return Math.round(lo) === Math.round(hi) ? money(hi) : money(lo) + "–" + money(hi).slice(1); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function show(key) {
    var s = B.SAMPLES[key]; if (!s) return;
    var r = B.analyse({ lines: s.lines, months: 1, format: "sample", hasTags: s.hasTags, hasAmount: true });
    var count = { safe: 0, check: 0, info: 0 };
    r.findings.forEach(function (f) { count[f.kind] = (count[f.kind] || 0) + 1; });
    var rows = r.findings.filter(function (f) { return f.hi > 0; }).slice(0, 5).map(function (f) {
      return '<div class="hau-row"><span class="hau-pill ' + f.kind + '">' + f.kind.toUpperCase() + '</span><span class="t">' + esc(f.title) + '</span><span class="v">' + range(f.lo, f.hi) + "/mo</span></div>";
    }).join("");
    body.innerHTML = '<div class="hau-sum"><div class="hau-grade g-' + r.grade + '" aria-label="Grade ' + r.grade + '">' + r.grade + "</div>"
      + '<div><div class="hau-total">About ' + money(r.total) + " a month</div>"
      + '<div class="hau-save">Possible saving: ' + money(r.safeLo + r.chkLo) + " to " + money(r.safeHi + r.chkHi) + " a month</div>"
      + '<div class="hau-meta">' + r.findings.length + " findings · " + count.safe + " safe now · " + count.check + " to check · " + (count.info || 0) + " notes</div></div></div>"
      + rows;
    tabs.forEach(function (t) { t.setAttribute("aria-selected", t.getAttribute("data-hau") === key ? "true" : "false"); });
    if (open) open.href = "autopsy.html#sample=" + key;
  }
  tabs.forEach(function (t) { t.addEventListener("click", function () { show(t.getAttribute("data-hau")); }); });
  show("saas");
})();
