/* Rojo 87 × MONOSANTO · brasas, demo del celular, calculadoras, QR y entrada animada */
(function () {
  "use strict";
  var quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var dinero = function (n) { return "$" + Math.round(n).toLocaleString("es-MX"); };

  /* ── Brasas: chispas que suben desde abajo; se pausan con la pestaña oculta */
  var cv = $("#brasas"), cx = cv.getContext("2d"), W = 0, H = 0, dpr = Math.min(2, window.devicePixelRatio || 1), chispas = [];
  function medir() { W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; }
  function nueva(y) { return { x: Math.random() * W, y: y == null ? H + Math.random() * 40 : y, r: (Math.random() * 1.8 + .6) * dpr, v: (Math.random() * .7 + .3) * dpr, f: Math.random() * 6.28, a: Math.random() * .6 + .4 }; }
  medir(); addEventListener("resize", medir);
  var cuantas = quieto ? 0 : Math.round(Math.min(90, innerWidth / 14));
  for (var i = 0; i < cuantas; i++) chispas.push(nueva(Math.random() * H));
  var scrollV = 0, ultimoY = scrollY;
  addEventListener("scroll", function () { scrollV = Math.min(12, Math.abs(scrollY - ultimoY)); ultimoY = scrollY; }, { passive: true });
  function cuadro() {
    if (!document.hidden && cuantas) {
      cx.clearRect(0, 0, W, H); cx.globalCompositeOperation = "lighter";
      chispas.forEach(function (c, k) {
        c.y -= c.v * (1 + scrollV * .25); c.f += .03; c.x += Math.sin(c.f) * .4 * dpr;
        var vida = Math.max(0, c.y / H);
        var g = cx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r * 4);
        g.addColorStop(0, "rgba(255,200,120," + (c.a * vida) + ")"); g.addColorStop(.4, "rgba(255,90,26," + (c.a * vida * .6) + ")"); g.addColorStop(1, "rgba(225,6,0,0)");
        cx.fillStyle = g; cx.beginPath(); cx.arc(c.x, c.y, c.r * 4, 0, 6.28); cx.fill();
        if (c.y < -20) chispas[k] = nueva();
      });
      scrollV *= .92;
    }
    requestAnimationFrame(cuadro);
  }
  if (cuantas) requestAnimationFrame(cuadro);

  /* ── Celular: pestañas Mesa 7 / Para llevar / Reservar */
  $$(".pestanas [role=tab]").forEach(function (b) {
    b.addEventListener("click", function () {
      $$(".pestanas [role=tab]").forEach(function (x) { x.setAttribute("aria-selected", x === b ? "true" : "false"); });
      $("#cel").src = b.getAttribute("data-src");
    });
  });

  /* ── Calculadoras: los supuestos los mueve el dueño */
  function salidas(form) {
    $$("output[data-o]", form).forEach(function (o) {
      var v = form.elements[o.getAttribute("data-o")].value;
      o.textContent = (o.getAttribute("data-p") || "") + Number(v).toLocaleString("es-MX") + (o.getAttribute("data-s") || "");
    });
  }
  var f1 = $("#calc"), f2 = $("#calc2"), PLAN = 1290;
  function calc1() {
    salidas(f1); var e = f1.elements;
    var extra = e.mesas.value * e.vueltas.value * e.noches.value * (e.pct.value / 100) * e.extra.value;
    $("#extraMes").textContent = dinero(extra);
    var x = extra / PLAN;
    $("#veces").textContent = x >= 1 ? "Paga el plan " + (x >= 10 ? Math.round(x) : x.toFixed(1)) + " veces." : "Con estos supuestos no lo paga: muévelos a tu realidad.";
  }
  function calc2() {
    salidas(f2); var e = f2.elements;
    $("#ahorro").textContent = dinero(e.pedidos.value * e.ticket.value * (e.com.value / 100) * (e.mover.value / 100));
  }
  f1.addEventListener("input", calc1); f2.addEventListener("input", calc2); calc1(); calc2();

  /* ── QR reales en las miniaturas de imprimibles */
  function svgQR(url) {
    var qr = qrcode(0, "M"); qr.addData(url); qr.make();
    var n = qr.getModuleCount(), z = 1, t = n + 2 * z, d = "";
    for (var f = 0; f < n; f++) for (var c = 0; c < n; c++) if (qr.isDark(f, c)) d += "M" + (c + z) + " " + (f + z) + "h1v1h-1z";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t + " " + t + '" shape-rendering="crispEdges" role="img" aria-label="Código QR"><path fill="#0E0C0A" d="' + d + '"/></svg>';
  }
  if (window.qrcode) $$("[data-qr]").forEach(function (el) { el.innerHTML = svgQR(el.getAttribute("data-qr")); });

  /* ── Entrada animada (GSAP + ScrollTrigger si cargaron; si no, todo queda visible) */
  if (quieto || !window.gsap || !window.ScrollTrigger) return;
  document.documentElement.classList.add("js");
  gsap.registerPlugin(ScrollTrigger);
  gsap.from(".titular .l", { yPercent: 110, opacity: 0, duration: 1.1, ease: "expo.out", stagger: .12 });
  gsap.from(".sello, .baja, .portada .acciones, .datos", { y: 24, opacity: 0, duration: .9, ease: "power3.out", stagger: .1, delay: .45 });
  $$(".datos b[data-n]").forEach(function (b) {
    var fin = parseFloat(b.getAttribute("data-n")), dec = +(b.getAttribute("data-d") || 0), suf = b.getAttribute("data-s") || "", o = { v: 0 };
    gsap.to(o, { v: fin, duration: 1.8, delay: .7, ease: "power2.out", onUpdate: function () { b.textContent = o.v.toLocaleString("es-MX", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf; } });
  });
  gsap.to(".flama", { yPercent: 30, scale: .8, ease: "none", scrollTrigger: { trigger: ".portada", start: "top top", end: "bottom top", scrub: true } });
  $$(".fuga, .luz, .impreso, .calc, .precio-caja, .siguientes li, .seccion > .h2, .seccion > .intro, .prueba-texto > *").forEach(function (el) { el.classList.add("revela"); });
  ScrollTrigger.batch(".revela", { start: "top 88%", onEnter: function (els) { gsap.to(els, { opacity: 1, y: 0, duration: .9, ease: "power3.out", stagger: .08, overwrite: true }); } });
  gsap.from(".cel-marco", { y: 120, rotate: 6, opacity: 0, duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: ".prueba", start: "top 75%" } });
})();
