(function () {
  var select = document.getElementById("service");
  var contact = document.getElementById("contact");
  if (!select || !contact) return;

  var allowed = {
    audit: true,
    retainer: true,
    sprint: true,
    review: true,
    quickcheck: true,
    readiness: true,
    mlops: true,
    agents: true,
    agentsec: true,
    iam: true,
    observability: true,
    k8s: true,
    unsure: true
  };

  function optionFor(need) {
    if (!need || !allowed[need]) return null;
    return select.querySelector('option[data-need="' + need + '"]');
  }

  function applyNeed(need, shouldScroll) {
    var option = optionFor(need);
    if (!option) return false;
    select.value = option.value || option.textContent;
    option.selected = true;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    if (shouldScroll) {
      contact.scrollIntoView({ behavior: "smooth", block: "start" });
      try { select.focus({ preventScroll: true }); } catch (err) { select.focus(); }
    }
    return true;
  }

  function needFromLocation() {
    try {
      return new URLSearchParams(window.location.search).get("need");
    } catch (err) {
      return null;
    }
  }

  function isContactHref(href) {
    if (!href) return false;
    if (href.charAt(0) === "#" || href.charAt(0) === "?") return true;
    try {
      var url = new URL(href, window.location.href);
      var here = window.location.pathname.replace(/\/index\.html$/, "/");
      var there = url.pathname.replace(/\/index\.html$/, "/");
      return url.origin === window.location.origin && here === there;
    } catch (err) {
      return false;
    }
  }

  function needFromLink(link) {
    var fromData = link.getAttribute("data-need");
    if (fromData) return fromData;
    try {
      return new URL(link.getAttribute("href"), window.location.href).searchParams.get("need");
    } catch (err) {
      return null;
    }
  }

  document.addEventListener("click", function (event) {
    var node = event.target;
    if (node && node.nodeType !== 1) node = node.parentElement;
    var link = node && node.closest("a[data-need], a[href*='need=']");
    if (!link || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var href = link.getAttribute("href") || "";
    if (!isContactHref(href)) return;
    var need = needFromLink(link);
    if (!optionFor(need)) return;
    event.preventDefault();
    applyNeed(need, true);
    var next = window.location.pathname + "?need=" + encodeURIComponent(need) + "#contact";
    if (window.history && history.pushState) history.pushState({ need: need }, "", next);
    else window.location.hash = "contact";
  });

  function syncFromUrl(shouldScroll) {
    var need = needFromLocation();
    if (!need) return;
    applyNeed(need, shouldScroll || window.location.hash === "#contact");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { syncFromUrl(true); });
  } else {
    syncFromUrl(true);
  }

  window.addEventListener("popstate", function () { syncFromUrl(true); });
})();
