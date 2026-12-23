(function () {
  var canvas = document.getElementById("space-architecture");
  if (!canvas) return;

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var ctx = canvas.getContext("2d");
  var stars = [];
  var packets = [];
  var nodes = [];
  var edges = [];
  var raf = 0;
  var running = false;
  var startTime = 0;
  var width = 0;
  var height = 0;

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function buildStars() {
    var count = Math.round(Math.min(160, Math.max(70, width / 10)));
    stars = [];
    for (var i = 0; i < count; i += 1) {
      var depth = Math.random();
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: depth * 1.5 + 0.3,
        a: 0.18 + depth * 0.55,
        vx: 0.02 + depth * 0.08,
        vy: 0.01 + depth * 0.04,
        tw: Math.random() * Math.PI * 2
      });
    }
  }

  function buildTopology() {
    var mobile = width < 760;
    var pts = mobile
      ? [
          [0.78, 0.12, "cloud"],
          [0.92, 0.22, "k8s"],
          [0.70, 0.28, "db"],
          [0.88, 0.40, "shield"],
          [0.62, 0.18, "cloud"],
          [0.96, 0.52, "k8s"],
          [0.74, 0.58, "db"],
          [0.90, 0.70, "shield"]
        ]
      : [
          [0.62, 0.18, "cloud"],
          [0.76, 0.12, "k8s"],
          [0.90, 0.22, "cloud"],
          [0.70, 0.34, "db"],
          [0.86, 0.40, "shield"],
          [0.58, 0.46, "k8s"],
          [0.78, 0.56, "db"],
          [0.93, 0.50, "cloud"],
          [0.68, 0.70, "shield"],
          [0.88, 0.74, "k8s"]
        ];

    nodes = pts.map(function (p, i) {
      return {
        x: p[0] * width,
        y: p[1] * height,
        kind: p[2],
        pulse: i % 2 === 0,
        hue: p[2] === "shield" ? "129, 140, 248" : p[2] === "db" ? "59, 130, 246" : "56, 189, 248"
      };
    });

    var links = mobile
      ? [[0, 1], [0, 2], [1, 3], [2, 3], [2, 4], [3, 5], [3, 6], [5, 7], [6, 7]]
      : [[0, 1], [1, 2], [0, 3], [1, 4], [2, 4], [3, 4], [3, 5], [4, 6], [4, 7], [5, 6], [6, 8], [7, 9], [6, 9], [8, 9]];

    edges = links.map(function (pair, i) {
      return { a: pair[0], b: pair[1], hue: i % 3 === 0 ? "56, 189, 248" : i % 3 === 1 ? "59, 130, 246" : "129, 140, 248" };
    });

    packets = edges.map(function (edge, i) {
      return {
        edge: i,
        t: Math.random(),
        speed: 0.0018 + (i % 4) * 0.0007,
        dir: i % 2 === 0 ? 1 : -1
      };
    });
  }

  function drawNebula(time) {
    var drift = Math.sin(time / 8000) * 30;
    var g1 = ctx.createRadialGradient(width * 0.78 + drift, height * 0.18, 20, width * 0.78, height * 0.22, width * 0.42);
    g1.addColorStop(0, "rgba(59, 130, 246, 0.22)");
    g1.addColorStop(1, "rgba(5, 9, 20, 0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, width, height);

    var g2 = ctx.createRadialGradient(width * 0.16, height * 0.72 - drift, 10, width * 0.2, height * 0.78, width * 0.38);
    g2.addColorStop(0, "rgba(129, 140, 248, 0.16)");
    g2.addColorStop(1, "rgba(5, 9, 20, 0)");
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, width, height);

    var g3 = ctx.createRadialGradient(width * 0.5, height * 0.08, 10, width * 0.55, height * 0.1, width * 0.3);
    g3.addColorStop(0, "rgba(56, 189, 248, 0.1)");
    g3.addColorStop(1, "rgba(5, 9, 20, 0)");
    ctx.fillStyle = g3;
    ctx.fillRect(0, 0, width, height);
  }

  function drawStars(time) {
    for (var i = 0; i < stars.length; i += 1) {
      var s = stars[i];
      s.x += s.vx;
      s.y += s.vy;
      if (s.x > width + 4) s.x = -4;
      if (s.y > height + 4) s.y = -4;
      var twinkle = 0.65 + Math.sin(time / 700 + s.tw) * 0.35;
      ctx.beginPath();
      ctx.fillStyle = "rgba(226, 232, 240," + (s.a * twinkle) + ")";
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawIcon(node) {
    ctx.save();
    ctx.translate(node.x, node.y);
    ctx.strokeStyle = "rgba(" + node.hue + ", 0.95)";
    ctx.fillStyle = "rgba(10, 17, 40, 0.82)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    if (node.kind === "cloud") {
      ctx.moveTo(-7, 3);
      ctx.quadraticCurveTo(-8, -4, -2, -4);
      ctx.quadraticCurveTo(0, -9, 5, -5);
      ctx.quadraticCurveTo(10, -5, 8, 2);
      ctx.quadraticCurveTo(8, 6, 2, 6);
      ctx.lineTo(-5, 6);
      ctx.quadraticCurveTo(-9, 6, -7, 3);
    } else if (node.kind === "k8s") {
      for (var i = 0; i < 6; i += 1) {
        var a = (Math.PI / 3) * i - Math.PI / 6;
        var x = Math.cos(a) * 7;
        var y = Math.sin(a) * 7;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else if (node.kind === "db") {
      ctx.ellipse(0, -4, 6, 2.4, 0, 0, Math.PI * 2);
      ctx.moveTo(-6, -4);
      ctx.lineTo(-6, 5);
      ctx.ellipse(0, 5, 6, 2.4, 0, Math.PI, 0, true);
      ctx.lineTo(6, -4);
    } else {
      ctx.moveTo(0, -8);
      ctx.lineTo(7, -4);
      ctx.lineTo(6, 4);
      ctx.quadraticCurveTo(0, 9, -6, 4);
      ctx.lineTo(-7, -4);
      ctx.closePath();
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawTopology(time) {
    for (var i = 0; i < edges.length; i += 1) {
      var edge = edges[i];
      var a = nodes[edge.a];
      var b = nodes[edge.b];
      ctx.beginPath();
      ctx.strokeStyle = "rgba(" + edge.hue + ", 0.28)";
      ctx.lineWidth = 1.2;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    for (var p = 0; p < packets.length; p += 1) {
      var packet = packets[p];
      var e = edges[packet.edge];
      var from = nodes[e.a];
      var to = nodes[e.b];
      packet.t += packet.speed * packet.dir;
      if (packet.t > 1 || packet.t < 0) packet.dir *= -1;
      packet.t = Math.max(0, Math.min(1, packet.t));
      var x = from.x + (to.x - from.x) * packet.t;
      var y = from.y + (to.y - from.y) * packet.t;
      ctx.beginPath();
      ctx.fillStyle = "rgba(" + e.hue + ", 0.95)";
      ctx.shadowColor = "rgba(" + e.hue + ", 0.9)";
      ctx.shadowBlur = 10;
      ctx.arc(x, y, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    for (var n = 0; n < nodes.length; n += 1) {
      var node = nodes[n];
      if (node.pulse) {
        var glow = 0.18 + (Math.sin(time / 700 + n) + 1) * 0.12;
        ctx.beginPath();
        ctx.fillStyle = "rgba(" + node.hue + "," + glow + ")";
        ctx.arc(node.x, node.y, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      drawIcon(node);
    }
  }

  function frame(now) {
    if (!running) return;
    if (!startTime) startTime = now;
    var time = now - startTime;
    ctx.clearRect(0, 0, width, height);
    drawNebula(time);
    drawStars(time);
    drawTopology(time);
    raf = window.requestAnimationFrame(frame);
  }

  function start() {
    if (reduce.matches) {
      running = false;
      window.cancelAnimationFrame(raf);
      return;
    }
    resize();
    buildStars();
    buildTopology();
    if (!running) {
      running = true;
      startTime = 0;
      raf = window.requestAnimationFrame(frame);
    }
  }

  function stop() {
    running = false;
    window.cancelAnimationFrame(raf);
  }

  window.addEventListener("resize", function () {
    if (reduce.matches) return;
    resize();
    buildStars();
    buildTopology();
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
