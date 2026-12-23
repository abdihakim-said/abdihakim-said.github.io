(function () {
  var canvas = document.getElementById("aurora-particles");
  if (!canvas) return;

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var ctx = canvas.getContext("2d");
  var particles = [];
  var raf = 0;
  var running = false;

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawn() {
    var count = Math.round(Math.min(70, Math.max(28, window.innerWidth / 22)));
    particles = [];
    for (var i = 0; i < count; i += 1) {
      particles.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: Math.random() * 1.6 + 0.4,
        vx: (Math.random() - 0.5) * 0.18,
        vy: (Math.random() - 0.5) * 0.14,
        a: Math.random() * 0.45 + 0.15,
        hue: Math.random() > 0.55 ? "56, 189, 248" : Math.random() > 0.5 ? "59, 130, 246" : "129, 140, 248"
      });
    }
  }

  function tick() {
    if (!running) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (var i = 0; i < particles.length; i += 1) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < -8) p.x = window.innerWidth + 8;
      if (p.x > window.innerWidth + 8) p.x = -8;
      if (p.y < -8) p.y = window.innerHeight + 8;
      if (p.y > window.innerHeight + 8) p.y = -8;
      ctx.beginPath();
      ctx.fillStyle = "rgba(" + p.hue + "," + p.a + ")";
      ctx.shadowColor = "rgba(" + p.hue + ",0.8)";
      ctx.shadowBlur = 8;
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    raf = window.requestAnimationFrame(tick);
  }

  function start() {
    if (reduce.matches) {
      running = false;
      window.cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      return;
    }
    resize();
    spawn();
    if (!running) {
      running = true;
      tick();
    }
  }

  function stop() {
    running = false;
    window.cancelAnimationFrame(raf);
  }

  window.addEventListener("resize", function () {
    if (reduce.matches) return;
    resize();
    spawn();
  });

  if (typeof reduce.addEventListener === "function") {
    reduce.addEventListener("change", start);
  } else if (typeof reduce.addListener === "function") {
    reduce.addListener(start);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop();
    else start();
  });

  start();
})();
