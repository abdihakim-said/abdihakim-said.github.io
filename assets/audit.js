(function () {
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Video: custom play button, then native controls
  var box = document.getElementById("vsl");
  if (box) {
    var v = box.querySelector("video"), play = box.querySelector(".lp-play");
    v.controls = false;
    play.addEventListener("click", function () { box.classList.add("playing"); v.play(); });
    v.addEventListener("play", function () { box.classList.add("playing"); v.controls = true; });
  }

  // Bill scan: one reveal when the bill comes into view
  var bill = document.getElementById("bill");
  if (bill) {
    var lines = bill.querySelectorAll(".bill-line");
    var mark = function () {
      bill.classList.add("run");
      lines.forEach(function (l, i) {
        setTimeout(function () { l.classList.add("hit"); }, reduce ? 0 : 300 + i * 320);
      });
    };
    if (reduce || !("IntersectionObserver" in window)) mark();
    else {
      var io = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { mark(); io.disconnect(); }
      }, { threshold: 0.45 });
      io.observe(bill);
    }
  }

  // Form: one question at a time with a progress bar
  var form = document.getElementById("apply-form");
  if (!form) return;
  var qs = Array.prototype.slice.call(form.querySelectorAll(".q"));
  var back = form.querySelector("[data-back]"), next = form.querySelector("[data-next]"), send = form.querySelector("[data-send]");
  var err = form.querySelector(".form-err"), bar = form.querySelector(".progress-bar i"), n = form.querySelector(".progress-n");
  var cur = 0;
  form.classList.add("stepped");

  function valid(q) {
    var inputs = q.querySelectorAll("input");
    if (inputs[0].type === "radio") return !!q.querySelector("input:checked");
    var i = inputs[0];
    if (!i.value.trim()) return false;
    if (i.type === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.value.trim());
    return true;
  }
  function show(k) {
    qs.forEach(function (q, i) { q.classList.toggle("on", i === k); });
    cur = k;
    n.textContent = (k + 1) + " / " + qs.length;
    bar.style.width = ((k + 1) / qs.length * 100) + "%";
    back.hidden = k === 0;
    var last = k === qs.length - 1;
    next.hidden = last; send.hidden = !last;
    err.textContent = "";
  }
  function focusQ() { var f = qs[cur].querySelector("input"); if (f) f.focus(); }
  function go() {
    if (!valid(qs[cur])) { err.textContent = qs[cur].querySelector("[type=email]") ? "Please add a work email, like name@company.co.uk." : "Please answer this one to go on."; return; }
    show(cur + 1); focusQ();
  }
  next.addEventListener("click", go);
  back.addEventListener("click", function () { show(cur - 1); focusQ(); });
  form.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.tagName === "INPUT" && cur < qs.length - 1) { e.preventDefault(); go(); }
  });
  form.addEventListener("change", function (e) {
    if (e.target.type === "radio" && cur < qs.length - 1) setTimeout(go, reduce ? 0 : 260);
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    for (var i = 0; i < qs.length; i++) if (!valid(qs[i])) { show(i); focusQ(); err.textContent = "Please answer this one first."; return; }
    send.disabled = true; send.textContent = "Sending...";
    fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); })
      .then(function () {
        var t = document.getElementById("thanks");
        var bill = form.querySelector("input[name=monthly_aws_bill]:checked");
        if (bill && bill.value === "Under £3k") t.querySelector(".small-bill").hidden = false;
        form.hidden = true; t.hidden = false; t.focus();
      })
      .catch(function () {
        send.disabled = false; send.textContent = "Send my answers";
        err.innerHTML = 'That did not send. Please try again, or email <a href="mailto:abdihakim@humanlayer.uk">abdihakim@humanlayer.uk</a>.';
      });
  });

  show(0);
})();

// Section reveals on scroll
(function () {
  var els = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    els.forEach(function (e) { e.classList.add("in"); }); return;
  }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  els.forEach(function (e) { io.observe(e); });
})();
