(function () {
  var SYMBOL = { GBP: "\u00A3", USD: "$", EUR: "\u20AC" };
  var CLOUD_MIN = 2000;
  var CLOUD_MAX = 250000;
  var AI_MIN = 0;
  var AI_MAX = 50000;

  var form = document.getElementById("calc-form");
  if (!form) return;

  var lastGood = { cloud: 25000, ai: 4000, nonprod: 50 };
  var lastNonprodShare = 50;

  var els = {
    currency: form.querySelectorAll('input[name="currency"]'),
    cloudHint: document.getElementById("cloud-hint"),
    aiHint: document.getElementById("ai-hint"),
    cloud: document.getElementById("cloud-spend"),
    cloudNum: document.getElementById("cloud-spend-num"),
    nonprod: document.getElementById("nonprod"),
    nonprodNum: document.getElementById("nonprod-num"),
    nonprodAlways: document.getElementById("nonprod-always"),
    k8s: document.getElementById("k8s-loose"),
    commit: form.querySelectorAll('input[name="commit"]'),
    ai: document.getElementById("ai-spend"),
    aiNum: document.getElementById("ai-spend-num"),
    guardrails: document.getElementById("ai-guardrails"),
    monthly: document.getElementById("out-monthly"),
    annual: document.getElementById("out-annual"),
    buckets: document.getElementById("out-buckets"),
    formula: document.getElementById("out-formula"),
    checks: document.getElementById("out-checks"),
    copy: document.getElementById("copy-summary"),
    copyStatus: document.getElementById("copy-status"),
    live: document.getElementById("calc-live")
  };

  function clamp(n, min, max) {
    if (!isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  function money(n, currency) {
    var rounded = Math.round(n);
    return SYMBOL[currency] + rounded.toLocaleString("en-GB");
  }

  function rangeText(low, high, currency) {
    return money(low, currency) + " to " + money(high, currency);
  }

  function selected(nodes) {
    for (var i = 0; i < nodes.length; i += 1) {
      if (nodes[i].checked) return nodes[i].value;
    }
    return nodes[0] ? nodes[0].value : "";
  }

  function syncSliderFill(slider) {
    slider.style.setProperty("--attr-min", slider.min || "0");
    slider.style.setProperty("--attr-max", slider.max || "100");
    slider.style.setProperty("--control-value", slider.value);
  }

  function parseTyped(raw) {
    if (raw === "" || raw === "-" || raw === "." || raw === "-.") return null;
    var n = Number(raw);
    return isFinite(n) ? n : null;
  }

  function typedOrLast(el, key, min, max) {
    var parsed = parseTyped(el.value);
    if (parsed === null) return lastGood[key];
    var value = clamp(parsed, min, max);
    lastGood[key] = value;
    return value;
  }

  function readState() {
    var cloud = typedOrLast(els.cloudNum, "cloud", 0, 1000000);
    var ai = typedOrLast(els.aiNum, "ai", 0, 1000000);
    var nonprod = typedOrLast(els.nonprodNum, "nonprod", 0, 100);
    return {
      currency: selected(els.currency) || "GBP",
      cloud: cloud,
      ai: ai,
      nonprod: nonprod,
      nonprodAlways: els.nonprodAlways.checked,
      k8s: els.k8s.checked,
      commit: selected(els.commit) || "partial",
      guardrails: els.guardrails.checked
    };
  }

  function estimate(state) {
    var C = state.cloud;
    var A = state.ai;
    var N = state.nonprod / 100;
    var K = state.k8s ? 1 : 0;
    var commit = state.commit;
    var G = state.guardrails;

    var idleLowPct = 0.025 + N * 0.06;
    var idleHighPct = 0.05 + N * 0.12;

    var rsLowPct = K ? 0.03 : 0.012;
    var rsHighPct = K ? 0.07 : 0.03;
    var cLowPct = commit === "none" ? 0.05 : commit === "partial" ? 0.025 : 0.008;
    var cHighPct = commit === "none" ? 0.09 : commit === "partial" ? 0.05 : 0.018;
    var computeLowPct = rsLowPct + cLowPct;
    var computeHighPct = rsHighPct + cHighPct;

    var netLowPct = 0.015 + K * 0.005;
    var netHighPct = 0.03 + K * 0.012;

    var aiLowPct = G ? 0.04 : 0.12;
    var aiHighPct = G ? 0.1 : 0.25;

    var buckets = [
      {
        id: "idle",
        name: "Idle and non-prod",
        low: C * idleLowPct,
        high: C * idleHighPct,
        note: "Always-on idle plus non-prod that stays up outside working hours. Heuristic: " +
          Math.round(idleLowPct * 1000) / 10 + "% to " + Math.round(idleHighPct * 1000) / 10 + "% of cloud spend."
      },
      {
        id: "compute",
        name: "Compute right-sizing and commitments",
        low: C * computeLowPct,
        high: C * computeHighPct,
        note: "Oversized CPU and memory, plus unused Savings Plans or Reserved Instance cover. Heuristic: " +
          Math.round(computeLowPct * 1000) / 10 + "% to " + Math.round(computeHighPct * 1000) / 10 + "% of cloud spend."
      },
      {
        id: "network",
        name: "Data transfer, NAT and orphaned storage",
        low: C * netLowPct,
        high: C * netHighPct,
        note: "Idle NAT gateways, unused volumes and snapshots, and avoidable egress. Heuristic: " +
          Math.round(netLowPct * 1000) / 10 + "% to " + Math.round(netHighPct * 1000) / 10 + "% of cloud spend."
      },
      {
        id: "ai",
        name: "AI and LLM token and caching waste",
        low: A * aiLowPct,
        high: A * aiHighPct,
        note: A === 0
          ? "No AI spend entered, so this bucket is zero."
          : "Retries, long prompts, missing cache and weak spend caps. Heuristic: " +
            Math.round(aiLowPct * 1000) / 10 + "% to " + Math.round(aiHighPct * 1000) / 10 + "% of AI spend."
      }
    ];

    var monthlyLow = 0;
    var monthlyHigh = 0;
    for (var i = 0; i < buckets.length; i += 1) {
      monthlyLow += buckets[i].low;
      monthlyHigh += buckets[i].high;
    }

    return {
      buckets: buckets,
      monthlyLow: monthlyLow,
      monthlyHigh: monthlyHigh,
      annualLow: monthlyLow * 12,
      annualHigh: monthlyHigh * 12
    };
  }

  function checksFor(state, result) {
    var ranked = result.buckets.slice().sort(function (a, b) {
      return (b.low + b.high) - (a.low + a.high);
    });
    var catalog = {
      idle: {
        title: "List non-prod that stays up overnight",
        body: "Export instances, node groups and databases tagged as dev, test or staging. Check which ones ran through the last weekend. A weekday schedule is often the first safe cut."
      },
      compute: {
        title: state.k8s
          ? "Compare Kubernetes requests with real usage"
          : "Check Savings Plans and Reserved Instance cover",
        body: state.k8s
          ? "Pull CPU and memory requests against usage for the last 14 days. Flag workloads with no HPA, and clusters with spare node capacity that never scales in."
          : "Compare on-demand hours with Savings Plans or Reserved Instance coverage for the last 30 days. Low cover on steady compute is usually the next read-only check."
      },
      network: {
        title: "Find idle NAT, volumes and snapshots",
        body: "List unattached disks, snapshots older than 90 days, NAT gateways with little traffic, and load balancers with no healthy targets. These are read-only inventory checks."
      },
      ai: {
        title: state.guardrails
          ? "Review token use, retries and cache hits"
          : "Check AI spend caps and prompt logs",
        body: state.guardrails
          ? "Break down tokens by team and model. Look for retries, long system prompts and calls that could have been cached."
          : "Confirm whether each team has a monthly cap, and whether prompts or logs can carry personal data. Missing caps are a common source of surprise bills."
      }
    };

    if (state.commit === "none" && state.k8s) {
      catalog.compute = {
        title: "Check cluster sizing and commitment cover together",
        body: "Compare Kubernetes requests with usage, then check Savings Plans or Reserved Instance cover on the remaining steady compute. Doing both avoids buying cover for oversized nodes."
      };
    } else if (state.commit === "none") {
      catalog.compute = {
        title: "Check Savings Plans and Reserved Instance cover",
        body: "Compare on-demand hours with Savings Plans or Reserved Instance coverage for the last 30 days. Low cover on steady compute is usually a high-value read-only check."
      };
    }

    if (state.nonprod >= 70) {
      catalog.idle = {
        title: "Schedule non-prod off outside working hours",
        body: "You marked a high share of non-prod as always on. List those environments first, then check who owns each one before any stop or start change."
      };
    }

    var picks = [];
    for (var i = 0; i < ranked.length && picks.length < 3; i += 1) {
      if (ranked[i].id === "ai" && state.ai === 0) continue;
      picks.push(catalog[ranked[i].id]);
    }
    while (picks.length < 3) {
      var fallback = ["idle", "compute", "network", "ai"];
      for (var f = 0; f < fallback.length && picks.length < 3; f += 1) {
        var item = catalog[fallback[f]];
        var seen = false;
        for (var p = 0; p < picks.length; p += 1) {
          if (picks[p].title === item.title) seen = true;
        }
        if (!seen) picks.push(item);
      }
    }
    return picks;
  }

  function commitLabel(value) {
    if (value === "none") return "None or low";
    if (value === "high") return "High";
    return "Partial";
  }

  function render() {
    var state = readState();
    var result = estimate(state);
    var checks = checksFor(state, result);
    var currency = state.currency;

    els.cloudHint.textContent = "AWS, Azure or Google Cloud. Slider covers " + money(CLOUD_MIN, currency) + " to " + money(CLOUD_MAX, currency) + ". Type a higher figure if you need to.";
    els.aiHint.textContent = "OpenAI, Anthropic, Bedrock or similar. Slider covers " + money(AI_MIN, currency) + " to " + money(AI_MAX, currency) + ".";
    els.cloud.setAttribute("aria-valuetext", money(Number(els.cloud.value), currency));
    els.ai.setAttribute("aria-valuetext", money(Number(els.ai.value), currency));
    els.nonprod.setAttribute("aria-valuetext", Math.round(state.nonprod) + "%");

    els.monthly.textContent = rangeText(result.monthlyLow, result.monthlyHigh, currency);
    els.annual.textContent = rangeText(result.annualLow, result.annualHigh, currency);

    els.buckets.innerHTML = "";
    for (var i = 0; i < result.buckets.length; i += 1) {
      var b = result.buckets[i];
      var li = document.createElement("li");
      li.innerHTML = "<strong></strong><span class=\"bucket-range\"></span><p></p>";
      li.querySelector("strong").textContent = b.name;
      li.querySelector(".bucket-range").textContent = rangeText(b.low, b.high, currency) + " a month";
      li.querySelector("p").textContent = b.note;
      els.buckets.appendChild(li);
    }

    els.formula.textContent =
      "Monthly range = idle and non-prod + compute right-sizing and commitments + data transfer, NAT and orphaned storage + AI token and caching waste. " +
      "Each cloud bucket is a percentage of the monthly cloud figure you entered. The AI bucket is a percentage of the monthly AI figure. " +
      "Annual figures are the monthly range times 12. These are indicative FinOps heuristics, not a quote.";

    els.checks.innerHTML = "";
    for (var c = 0; c < checks.length; c += 1) {
      var item = document.createElement("li");
      item.innerHTML = "<strong></strong><p></p>";
      item.querySelector("strong").textContent = checks[c].title;
      item.querySelector("p").textContent = checks[c].body;
      els.checks.appendChild(item);
    }

    els.live.textContent =
      "Indicative recoverable waste " + rangeText(result.monthlyLow, result.monthlyHigh, currency) +
      " a month, " + rangeText(result.annualLow, result.annualHigh, currency) + " a year.";

    form.dataset.summary = buildSummary(state, result, checks);
  }

  function buildSummary(state, result, checks) {
    var cur = state.currency;
    var lines = [
      "HumanLayer AI spend leak estimate (indicative)",
      "",
      "Currency: " + cur,
      "Monthly cloud spend: " + money(state.cloud, cur),
      "Non-prod running 24/7: " + Math.round(state.nonprod) + "%",
      "Kubernetes without strict right-sizing or autoscaling: " + (state.k8s ? "Yes" : "No"),
      "Savings Plans / Reserved Instances: " + commitLabel(state.commit),
      "Monthly AI / LLM spend: " + money(state.ai, cur),
      "Per-team AI caps and prompt/PII guardrails: " + (state.guardrails ? "Yes" : "No"),
      "",
      "Estimated recoverable waste (indicative range, not a guarantee):",
      "Monthly: " + rangeText(result.monthlyLow, result.monthlyHigh, cur),
      "Annual: " + rangeText(result.annualLow, result.annualHigh, cur),
      "",
      "Where the savings typically come from:"
    ];
    for (var i = 0; i < result.buckets.length; i += 1) {
      var b = result.buckets[i];
      lines.push("- " + b.name + ": " + rangeText(b.low, b.high, cur) + " a month");
    }
    lines.push("");
    lines.push("First read-only checks:");
    for (var c = 0; c < checks.length; c += 1) {
      lines.push((c + 1) + ". " + checks[c].title + ". " + checks[c].body);
    }
    lines.push("");
    lines.push("This is an indicative estimate from published FinOps heuristics. It is not a quote or a guarantee.");
    lines.push("https://humanlayer.uk/calculator.html");
    return lines.join("\n");
  }

  function bindMoney(slider, number, min, max, key) {
    function fromSlider() {
      number.value = slider.value;
      lastGood[key] = Number(slider.value);
      syncSliderFill(slider);
      render();
    }
    function fromNumberInput() {
      var parsed = parseTyped(number.value);
      if (parsed !== null) {
        var value = clamp(parsed, 0, 1000000);
        lastGood[key] = value;
        slider.value = String(clamp(value, min, max));
        syncSliderFill(slider);
      }
      render();
    }
    function fromNumberCommit() {
      var parsed = parseTyped(number.value);
      var value = clamp(parsed === null ? lastGood[key] : parsed, 0, 1000000);
      lastGood[key] = value;
      number.value = String(Math.round(value));
      slider.value = String(clamp(value, min, max));
      syncSliderFill(slider);
      render();
    }
    slider.addEventListener("input", fromSlider);
    number.addEventListener("input", fromNumberInput);
    number.addEventListener("change", fromNumberCommit);
    number.addEventListener("blur", fromNumberCommit);
    syncSliderFill(slider);
  }

  function setNonprod(value, writeNumber) {
    var next = clamp(Math.round(value), 0, 100);
    lastGood.nonprod = next;
    if (next < 100) lastNonprodShare = next;
    els.nonprod.value = String(next);
    if (writeNumber) els.nonprodNum.value = String(next);
    els.nonprodAlways.checked = next >= 100;
    syncSliderFill(els.nonprod);
  }

  function bindPercent() {
    function fromSlider() {
      setNonprod(Number(els.nonprod.value), true);
      render();
    }
    function fromNumberInput() {
      var parsed = parseTyped(els.nonprodNum.value);
      if (parsed !== null) setNonprod(parsed, false);
      render();
    }
    function fromNumberCommit() {
      var parsed = parseTyped(els.nonprodNum.value);
      setNonprod(parsed === null ? lastGood.nonprod : parsed, true);
      render();
    }
    els.nonprod.addEventListener("input", fromSlider);
    els.nonprodNum.addEventListener("input", fromNumberInput);
    els.nonprodNum.addEventListener("change", fromNumberCommit);
    els.nonprodNum.addEventListener("blur", fromNumberCommit);
    els.nonprodAlways.addEventListener("change", function () {
      if (els.nonprodAlways.checked) {
        if (lastGood.nonprod < 100) lastNonprodShare = lastGood.nonprod;
        setNonprod(100, true);
      } else {
        setNonprod(lastNonprodShare, true);
      }
      render();
    });
    syncSliderFill(els.nonprod);
  }

  bindMoney(els.cloud, els.cloudNum, CLOUD_MIN, CLOUD_MAX, "cloud");
  bindMoney(els.ai, els.aiNum, AI_MIN, AI_MAX, "ai");
  bindPercent();

  form.addEventListener("input", render);
  form.addEventListener("change", render);

  els.copy.addEventListener("click", function () {
    var text = form.dataset.summary || "";
    function done(ok) {
      els.copyStatus.textContent = ok ? "Summary copied. Paste it into Slack." : "Copy failed. Select the summary and copy it yourself.";
      els.copy.textContent = ok ? "Copied" : "Copy summary";
      window.setTimeout(function () {
        els.copy.textContent = "Copy summary";
      }, 1800);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { done(false); });
    } else {
      var area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      try { done(document.execCommand("copy")); } catch (err) { done(false); }
      document.body.removeChild(area);
    }
  });

  render();
})();
