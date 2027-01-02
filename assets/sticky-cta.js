// Homepage, small screens: show the sticky "Book a call" bar only once the hero buttons have scrolled off the top.
(function () {
  var bar = document.querySelector(".m-cta");
  var ctas = document.getElementById("hero-ctas");
  if (!bar || !ctas) return;
  if (!("IntersectionObserver" in window)) { bar.classList.add("show"); return; }
  // The huge bottom margin means "not intersecting" can only mean "above the screen", even after a jump to an anchor.
  new IntersectionObserver(function (entries) {
    bar.classList.toggle("show", !entries[entries.length - 1].isIntersecting);
  }, { rootMargin: "0px 0px 1000000px 0px" }).observe(ctas);
})();
