// Full-page animated cloud architecture: labelled services, flowing packets, and an approval gate
// that turns packets green. Faded behind the content so text stays readable.
(function () {
  var canvas = document.getElementById("space-architecture");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var W = 0, H = 0, dpr = 1, nodes = [], edges = [], packets = [], stars = [], raf = 0, t0 = 0;
  var mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999 };

  // x, y as fractions of the viewport; kind sets the colour.
  var DESKTOP = [
    ["Users", .06, .16, "edge"], ["CloudFront", .16, .30, "edge"], ["ALB", .26, .14, "net"],
    ["EKS", .40, .26, "compute"], ["Argo CD", .34, .46, "ops"], ["Lambda", .52, .12, "compute"],
    ["Approval gate", .58, .40, "gate"], ["RDS", .70, .20, "data"], ["S3", .80, .36, "data"],
    ["Bedrock", .92, .14, "ai"], ["LLM gateway", .86, .56, "ai"], ["Prometheus", .70, .62, "ops"],
    ["Cost plan", .50, .66, "gate"], ["Terraform", .20, .62, "ops"], ["KEDA", .30, .80, "compute"],
    ["Grafana", .62, .86, "ops"], ["SQS", .44, .90, "net"], ["Budgets", .94, .80, "gate"]
  ];
  var LINKS = [[0,1],[1,2],[2,3],[3,5],[3,4],[3,6],[5,7],[6,7],[7,8],[8,9],[9,10],[6,10],[10,11],
               [11,15],[12,6],[13,4],[13,14],[14,16],[16,12],[12,15],[10,17],[4,12],[3,11]];
  var COLORS = { edge: "148,163,184", net: "129,140,248", compute: "56,189,248", data: "59,130,246",
                 ai: "167,139,250", ops: "94,234,212", gate: "52,211,153" };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1 : 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var mobile = W < 760;
    nodes = DESKTOP.map(function (n, i) {
      var x = n[1], y = n[2];
      if (mobile) { x = i % 2 ? .9 : .1; y = .07 + Math.floor(i / 2) * .105; }
      return { label: n[0], kind: n[3], side: mobile ? (i % 2 ? "right" : "left") : "center", x: x * W, y: y * H, r: n[3] === "gate" ? 7 : 5, glow: 0,
               ph: Math.random() * 6.28 };
    });
    edges = LINKS.filter(function (l) { return l[0] < nodes.length && l[1] < nodes.length; });
    packets = [];
    edges.forEach(function (e, i) {
      if (mobile && i % 2) return;
      packets.push({ e: i, p: Math.random(), v: .0016 + Math.random() * .0022, ok: false });
      if (i % 3 === 0) packets.push({ e: i, p: Math.random(), v: .0012 + Math.random() * .002, ok: false });
    });
    stars = [];
    for (var s = 0; s < Math.min(140, W / 9); s++) stars.push({ x: Math.random() * W, y: Math.random() * H,
      r: Math.random() * 1.2 + .2, a: Math.random() * .5 + .1, tw: Math.random() * 6.28 });
  }

  function drawGrid(time) {
    // Perspective floor grid at the bottom, drifting slowly towards the viewer.
    var horizon = H * .58, vpX = W * .5;
    ctx.save();
    var g = ctx.createLinearGradient(0, horizon, 0, H);
    g.addColorStop(0, "rgba(56,189,248,0)"); g.addColorStop(1, "rgba(56,189,248,.16)");
    ctx.strokeStyle = g; ctx.lineWidth = 1;
    for (var i = -14; i <= 14; i++) {
      ctx.beginPath(); ctx.moveTo(vpX + i * 18, horizon); ctx.lineTo(vpX + i * W * .16, H); ctx.stroke();
    }
    var off = (time * .00004) % 1;
    for (var k = 0; k < 12; k++) {
      var z = (k + off) / 12, y = horizon + (H - horizon) * z * z;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();
  }

  function drawStars(time) {
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i], a = s.a * (.6 + .4 * Math.sin(time * .001 + s.tw));
      ctx.fillStyle = "rgba(203,213,225," + a + ")";
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
    }
  }

  function pos(e, p) {
    var a = nodes[edges[e][0]], b = nodes[edges[e][1]];
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - Math.abs(a.x - b.x) * .12;
    var q = 1 - p;
    return { x: q * q * a.x + 2 * q * p * mx + p * p * b.x, y: q * q * a.y + 2 * q * p * my + p * p * b.y, a: a, b: b, mx: mx, my: my };
  }

  function drawEdges() {
    ctx.lineWidth = 1.3;
    for (var i = 0; i < edges.length; i++) {
      var a = nodes[edges[i][0]], b = nodes[edges[i][1]], c = pos(i, .5);
      var g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      g.addColorStop(0, "rgba(" + COLORS[a.kind] + ",.42)"); g.addColorStop(1, "rgba(" + COLORS[b.kind] + ",.42)");
      ctx.strokeStyle = g;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c.mx, c.my, b.x, b.y); ctx.stroke();
    }
  }

  function drawPackets(step) {
    for (var i = 0; i < packets.length; i++) {
      var k = packets[i];
      k.p += k.v * step;
      if (k.p >= 1) {
        var dst = nodes[edges[k.e][1]];
        dst.glow = 1;
        k.ok = dst.kind === "gate" ? true : k.ok;
        // continue along an outgoing edge from the destination if there is one
        var outs = [];
        for (var j = 0; j < edges.length; j++) if (edges[j][0] === edges[k.e][1]) outs.push(j);
        if (outs.length) { k.e = outs[(Math.random() * outs.length) | 0]; } else { k.e = (Math.random() * edges.length) | 0; k.ok = false; }
        k.p = 0;
      }
      var c = pos(k.e, k.p), col = k.ok ? "52,211,153" : "56,189,248";
      for (var tl = 0; tl < 6; tl++) {
        var tp = pos(k.e, Math.max(0, k.p - tl * .012));
        ctx.fillStyle = "rgba(" + col + "," + (.5 - tl * .08) + ")";
        ctx.beginPath(); ctx.arc(tp.x, tp.y, 2.2 - tl * .3, 0, 6.283); ctx.fill();
      }
      var g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, 10);
      g.addColorStop(0, "rgba(" + col + ",.55)"); g.addColorStop(1, "rgba(" + col + ",0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, 10, 0, 6.283); ctx.fill();
    }
  }

  function drawNodes(time) {
    ctx.font = "500 11px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.textAlign = "center";
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], col = COLORS[n.kind];
      var dx = n.x - mouse.x, dy = n.y - mouse.y, near = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 220);
      var pulse = .5 + .5 * Math.sin(time * .0018 + n.ph);
      var glow = Math.max(n.glow, near * .8);
      n.glow *= .94;
      var R = n.r + 10 + glow * 10;
      var g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, R);
      g.addColorStop(0, "rgba(" + col + "," + (.38 + glow * .4) + ")"); g.addColorStop(1, "rgba(" + col + ",0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, R, 0, 6.283); ctx.fill();
      ctx.fillStyle = "rgba(8,13,30,.95)"; ctx.strokeStyle = "rgba(" + col + "," + (.55 + pulse * .25 + glow * .2) + ")";
      ctx.lineWidth = 1.4; ctx.beginPath();
      if (n.kind === "gate") { ctx.rect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2); } else { ctx.arc(n.x, n.y, n.r, 0, 6.283); }
      ctx.fill(); ctx.stroke();
      if (W < 768) continue; // small screens: no labels behind the hero text
      ctx.fillStyle = "rgba(226,232,240," + (.62 + glow * .38) + ")";
      ctx.textAlign = n.side === "center" ? "center" : n.side === "right" ? "right" : "left";
      ctx.fillText(n.label, n.side === "center" ? n.x : n.side === "right" ? n.x + n.r + 4 : n.x - n.r - 4, n.y + n.r + 15);
    }
  }

  function vignette() {
    // Keep the left/top text area calm: fade the scene there.
    var g = ctx.createRadialGradient(W * .22, H * .34, 0, W * .22, H * .34, Math.max(W, H) * .42);
    g.addColorStop(0, "rgba(5,9,20,.72)"); g.addColorStop(.45, "rgba(5,9,20,.28)"); g.addColorStop(1, "rgba(5,9,20,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var s = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 360);
    s.addColorStop(0, "rgba(56,189,248,.07)"); s.addColorStop(1, "rgba(56,189,248,0)");
    ctx.fillStyle = s; ctx.fillRect(0, 0, W, H);
  }

  var last = 0;
  function frame(now) {
    var step = last ? Math.min(3, (now - last) / 16.7) : 1; last = now;
    mouse.x += (mouse.tx - mouse.x) * .08; mouse.y += (mouse.ty - mouse.y) * .08;
    ctx.clearRect(0, 0, W, H);
    drawStars(now); drawGrid(now); drawEdges(); drawPackets(step); drawNodes(now); vignette();
    raf = requestAnimationFrame(frame);
  }

  function still() {
    cancelAnimationFrame(raf); raf = 0;
    ctx.clearRect(0, 0, W, H); drawStars(0); drawGrid(0); drawEdges(); drawNodes(0); vignette();
  }

  function start() {
    resize();
    if (reduce.matches) { still(); return; }
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }

  var lastW = window.innerWidth;
  // iOS fires resize when the address bar shows/hides; only rebuild when the width really changes
  window.addEventListener("resize", function () { if (window.innerWidth === lastW) return; lastW = window.innerWidth; resize(); if (reduce.matches) still(); });
  window.addEventListener("pointermove", function (e) { mouse.tx = e.clientX; mouse.ty = e.clientY; }, { passive: true });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!reduce.matches) { start(); }
  });
  if (reduce.addEventListener) reduce.addEventListener("change", start);
  start();
})();
