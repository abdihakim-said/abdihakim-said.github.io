(function () {
  var toggle = document.querySelector(".nav-toggle");
  var drawer = document.getElementById("site-drawer");
  var closeBtn = document.querySelector(".drawer-close");
  if (!toggle || !drawer) return;

  function setExpanded(open) {
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function openDrawer() {
    if (typeof drawer.showModal === "function") drawer.showModal();
    else drawer.setAttribute("open", "");
    setExpanded(true);
  }

  function closeDrawer() {
    if (typeof drawer.close === "function") drawer.close();
    else drawer.removeAttribute("open");
    setExpanded(false);
  }

  toggle.addEventListener("click", function () {
    if (drawer.open) closeDrawer();
    else openDrawer();
  });

  if (closeBtn) closeBtn.addEventListener("click", closeDrawer);

  drawer.addEventListener("click", function (event) {
    if (event.target === drawer) closeDrawer();
  });

  drawer.addEventListener("close", function () {
    setExpanded(false);
  });

  drawer.querySelectorAll("a").forEach(function (link) {
    link.addEventListener("click", closeDrawer);
  });
})();
