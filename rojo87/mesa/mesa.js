/* Rojo 87 · fase 0: carta por mesa, pedido, Luz Roja y reservas.
   Sin servidor: cada aviso se arma como mensaje y se envía al WhatsApp del local.
   ?r=<local>  (locales/<local>.json) · &m=<mesa> · &v=reservar */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var q = new URLSearchParams(location.search);
  var slug = (q.get("r") || "demo").replace(/[^a-z0-9-]/gi, "").toLowerCase() || "demo";
  var mesa = (q.get("m") || "").replace(/[^0-9a-z-]/gi, "").slice(0, 6);
  var vista = q.get("v") === "reservar" ? "reservar" : "carta";
  var L = null, pedido = {}, lang = (navigator.language || "es").slice(0, 2) === "en" ? "en" : "es";

  var T = {
    es: { carta: "Carta", agregar: "Agregar", quitar: "Quitar", agotado: "Agotado", verPedido: "Ver pedido · {n} · {t}", tuPedido: "Tu pedido",
      nota: "Nota (opcional)", notaPh: "Sin cebolla, término medio…", enviar: "Enviar a cocina por WhatsApp", enviarRes: "Enviar por WhatsApp",
      llamar: "Llamar", cuenta: "La cuenta", ronda: "Otra ronda", cerrar: "Cerrar", pagas: "¿Cómo vas a pagar?",
      efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia", sinRonda: "Todavía no has pedido nada desde aquí: el mesero te pregunta qué quieres.",
      confirma: "Revisa y envía", demo: "Ejemplo: este local no tiene WhatsApp configurado, así que el mensaje solo se muestra aquí.",
      demoAviso: "Local de ejemplo: los mensajes se muestran en pantalla y no se envían.", paraLlevar: "Para llevar", tuNombre: "Tu nombre",
      reservaT: "Reserva tu mesa", nombre: "Nombre", personas: "Personas", fecha: "Fecha", hora: "Hora", reservar: "Pedir mi reserva por WhatsApp",
      reservaNota: "El restaurante te confirma por WhatsApp.", pie: "Los avisos llegan al WhatsApp del restaurante. Rojo 87 no guarda tus datos.",
      mesa: "Mesa", noLocal: "No encontramos este restaurante. Revisa el QR o pregunta al mesero.", enviado: "Abriendo WhatsApp…", total: "Total",
      mLlamar: "LLAMAR AL MESERO", mCuenta: "LA CUENTA", mRonda: "OTRA RONDA", mPedido: "PEDIDO", mReserva: "RESERVA", pago: "Pago" },
    en: { carta: "Menu", agregar: "Add", quitar: "Remove", agotado: "Sold out", verPedido: "View order · {n} · {t}", tuPedido: "Your order",
      nota: "Note (optional)", notaPh: "No onions, medium rare…", enviar: "Send to kitchen via WhatsApp", enviarRes: "Send via WhatsApp",
      llamar: "Call", cuenta: "The bill", ronda: "Another round", cerrar: "Close", pagas: "How will you pay?",
      efectivo: "Cash", tarjeta: "Card", transferencia: "Bank transfer", sinRonda: "You haven't ordered from here yet: your waiter will ask what you'd like.",
      confirma: "Check and send", demo: "Example: this venue has no WhatsApp set up, so the message is only shown here.",
      demoAviso: "Example venue: messages are shown on screen and not sent.", paraLlevar: "To go", tuNombre: "Your name",
      reservaT: "Book a table", nombre: "Name", personas: "Guests", fecha: "Date", hora: "Time", reservar: "Request my booking via WhatsApp",
      reservaNota: "The restaurant confirms via WhatsApp.", pie: "Requests go to the restaurant's WhatsApp. Rojo 87 doesn't store your data.",
      mesa: "Table", noLocal: "We couldn't find this restaurant. Check the QR or ask your waiter.", enviado: "Opening WhatsApp…", total: "Total",
      mLlamar: "CALL THE WAITER", mCuenta: "THE BILL", mRonda: "ANOTHER ROUND", mPedido: "ORDER", mReserva: "BOOKING", pago: "Payment" }
  };
  var t = function (k, v) { var s = (T[lang][k] || T.es[k] || k); if (v) Object.keys(v).forEach(function (x) { s = s.replace("{" + x + "}", v[x]); }); return s; };
  /* Los mensajes al local van siempre en español: los lee el personal, no el cliente. */
  var ts = function (k) { return T.es[k] || k; };
  var dinero = function (n) { return "$" + Number(n).toLocaleString("es-MX", { maximumFractionDigits: 2 }); };
  var esc = function (s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var platos = function () { var a = []; (L.carta || []).forEach(function (c) { (c.platillos || []).forEach(function (p) { a.push(p); }); }); return a; };
  var porId = function (id) { return platos().filter(function (p) { return p.id === id; })[0]; };
  var claveRonda = "r87-ronda-" + slug + "-" + mesa;

  function textos() {
    document.documentElement.lang = lang === "en" ? "en" : "es-MX";
    document.querySelectorAll("[data-t]").forEach(function (el) { el.textContent = t(el.getAttribute("data-t")); });
    $("idioma").textContent = lang === "en" ? "ES" : "EN";
    $("idioma").setAttribute("aria-label", lang === "en" ? "Español" : "English");
    $("mesa").textContent = mesa ? t("mesa") + " " + mesa : (vista === "carta" ? t("paraLlevar") : "");
    if (L && L.ejemplo) { $("ejemplo").hidden = false; $("ejemplo").textContent = (L.aviso && (L.aviso[lang] || L.aviso.es)) || t("demoAviso"); }
  }

  function pintarCarta() {
    var cats = L.carta || [], h = "";
    $("cats").innerHTML = cats.map(function (c, i) { return '<a href="#cat-' + i + '">' + esc(c.categoria) + "</a>"; }).join("");
    cats.forEach(function (c, i) {
      h += '<h3 class="m-cat" id="cat-' + i + '">' + esc(c.categoria) + "</h3>";
      (c.platillos || []).forEach(function (p) {
        var n = pedido[p.id] || 0;
        h += '<article class="m-plato' + (p.agotado ? " m-agotado" : "") + '">' +
          (p.foto ? '<img src="' + esc(p.foto) + '" alt="" width="76" height="76" loading="lazy">' : "") +
          '<div class="m-plato-t"><h4>' + esc(p.nombre) + "</h4>" + (p.desc ? "<p>" + esc(p.desc) + "</p>" : "") +
          '<p class="m-precio" data-agotado="' + esc(t("agotado")) + '">' + dinero(p.precio) + "</p></div>" +
          (p.agotado ? "" : '<div class="m-cant">' + (n ? '<button type="button" data-menos="' + esc(p.id) + '" aria-label="' + esc(t("quitar") + " " + p.nombre) + '">−</button><output aria-live="polite">' + n + "</output>" : "") +
            '<button type="button" class="m-mas" data-mas="' + esc(p.id) + '" aria-label="' + esc(t("agregar") + " " + p.nombre) + '">+</button></div>') +
          "</article>";
      });
    });
    $("carta").innerHTML = h;
    var n = 0, tot = 0;
    Object.keys(pedido).forEach(function (id) { var p = porId(id); if (p) { n += pedido[id]; tot += pedido[id] * p.precio; } });
    $("abrir-pedido").hidden = !n;
    $("abrir-pedido").textContent = t("verPedido", { n: n, t: dinero(tot) });
  }

  function numero(reserva) { return String((reserva && L.whatsappReservas) || L.whatsapp || "").replace(/\D/g, ""); }
  function encabezado(tipo) { return "🔴 " + (mesa ? ts("mesa").toUpperCase() + " " + mesa + " · " : "") + ts(tipo) + " · " + L.nombre; }

  function hoja(titulo, cuerpo) { $("hoja-t").textContent = titulo; $("hoja-cuerpo").innerHTML = cuerpo; $("hoja").hidden = false; var f = $("hoja").querySelector("button,a,input"); if (f) f.focus(); }
  function cerrar() { $("hoja").hidden = true; }

  /* Muestra el mensaje y un enlace real a WhatsApp (el toque del usuario abre la app, sin ventanas bloqueadas). */
  function confirmar(mensaje, reserva, alEnviar) {
    var num = numero(reserva);
    var cuerpo = '<p class="m-msg">' + esc(mensaje) + "</p>";
    if (!num) cuerpo += '<p class="m-chica">' + esc(t("demo")) + "</p>";
    else cuerpo += '<a class="m-boton" id="wa" href="https://wa.me/' + num + "?text=" + encodeURIComponent(mensaje) + '" target="_blank" rel="noopener">' + esc(t("enviarRes")) + "</a>";
    hoja(t("confirma"), cuerpo);
    var a = $("wa");
    if (a) a.addEventListener("click", function () { if (alEnviar) alEnviar(); cerrar(); avisar(t("enviado")); });
    else if (alEnviar) alEnviar();
  }

  function avisar(m) { $("estado").textContent = m; clearTimeout(avisar.t); avisar.t = setTimeout(function () { $("estado").textContent = ""; }, 3500); }

  function lineasPedido(ped) {
    var tot = 0, ls = Object.keys(ped).map(function (id) { var p = porId(id); if (!p) return ""; tot += ped[id] * p.precio; return ped[id] + "× " + p.nombre + " (" + dinero(p.precio) + ")"; }).filter(Boolean);
    return { lineas: ls, total: tot };
  }

  function verPedido() {
    var r = lineasPedido(pedido);
    var h = Object.keys(pedido).map(function (id) { var p = porId(id); return '<div class="m-linea"><span>' + pedido[id] + "× " + esc(p.nombre) + "</span><b>" + dinero(pedido[id] * p.precio) + "</b></div>"; }).join("") +
      '<div class="m-total"><span>' + t("total") + "</span><span>" + dinero(r.total) + "</span></div>" +
      (mesa ? "" : '<label>' + t("tuNombre") + '<input id="p-nombre" autocomplete="name"></label>') +
      '<label>' + t("nota") + '<input id="p-nota" placeholder="' + esc(t("notaPh")) + '"></label>' +
      '<button type="button" class="m-boton" id="p-enviar">' + esc(t("enviar")) + "</button>";
    hoja(t("tuPedido"), h);
    $("p-enviar").addEventListener("click", function () {
      var nota = $("p-nota").value.trim(), nom = $("p-nombre") ? $("p-nombre").value.trim() : "";
      var msg = encabezado("mPedido") + "\n" + (nom ? ts("nombre") + ": " + nom + "\n" : "") + r.lineas.join("\n") + "\n" + ts("total") + ": " + dinero(r.total) + (nota ? "\nNota: " + nota : "");
      var copia = JSON.parse(JSON.stringify(pedido));
      confirmar(msg, false, function () {
        try { localStorage.setItem(claveRonda, JSON.stringify(copia)); } catch (e) { /* modo privado */ }
        pedido = {}; pintarCarta();
      });
    });
  }

  function luz(tipo) {
    if (tipo === "llamar") return confirmar(encabezado("mLlamar"), false);
    if (tipo === "cuenta") {
      var pagos = L.pagos && L.pagos.length ? L.pagos : ["efectivo", "tarjeta"];
      hoja(t("pagas"), '<div class="m-opciones">' + pagos.map(function (p) { return '<button type="button" class="m-boton m-boton-2" data-pago="' + p + '">' + esc(t(p)) + "</button>"; }).join("") + "</div>");
      $("hoja-cuerpo").querySelectorAll("[data-pago]").forEach(function (b) {
        b.addEventListener("click", function () { confirmar(encabezado("mCuenta") + "\n" + ts("pago") + ": " + ts(b.getAttribute("data-pago")), false); });
      });
      return;
    }
    var ult = null; try { ult = JSON.parse(localStorage.getItem(claveRonda)); } catch (e) { ult = null; }
    if (!ult) return confirmar(encabezado("mRonda") + "\nLo mismo de la vez pasada (no se pidió desde el celular: pregunten en la mesa).", false);
    var r = lineasPedido(ult);
    confirmar(encabezado("mRonda") + "\n" + r.lineas.join("\n") + "\n" + ts("total") + ": " + dinero(r.total), false);
  }

  function iniciar() {
    textos();
    if (vista === "reservar") {
      $("vista-carta").hidden = true; $("vista-reserva").hidden = false;
      var f = $("f-reserva"), hoy = new Date(); hoy.setMinutes(hoy.getMinutes() - hoy.getTimezoneOffset());
      f.fecha.min = f.fecha.value = hoy.toISOString().slice(0, 10);
      f.addEventListener("submit", function () {
        if (!f.reportValidity()) return;
        confirmar(encabezado("mReserva") + "\n" + ts("nombre") + ": " + f.nombre.value.trim() + "\n" + ts("personas") + ": " + f.personas.value + "\n" + ts("fecha") + ": " + f.fecha.value.split("-").reverse().join("/") + "\n" + ts("hora") + ": " + f.hora.value + (f.nota.value.trim() ? "\n" + f.nota.value.trim() : ""), true);
      });
      return;
    }
    if (mesa) $("luz").hidden = false; else document.body.classList.add("sin-mesa");
    pintarCarta();
  }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-mas],[data-menos],[data-luz]");
    if (!b) return;
    if (b.hasAttribute("data-mas")) { var id = b.getAttribute("data-mas"); pedido[id] = (pedido[id] || 0) + 1; pintarCarta(); var x = document.querySelector('[data-mas="' + id + '"]'); if (x) x.focus(); }
    else if (b.hasAttribute("data-menos")) { var i2 = b.getAttribute("data-menos"); pedido[i2] = Math.max(0, (pedido[i2] || 0) - 1); if (!pedido[i2]) delete pedido[i2]; pintarCarta(); var y = document.querySelector('[data-mas="' + i2 + '"]'); if (y) y.focus(); }
    else luz(b.getAttribute("data-luz"));
  });
  $("abrir-pedido").addEventListener("click", verPedido);
  $("cerrar").addEventListener("click", cerrar);
  $("hoja").addEventListener("click", function (ev) { if (ev.target === $("hoja")) cerrar(); });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !$("hoja").hidden) cerrar(); });
  $("idioma").addEventListener("click", function () { lang = lang === "en" ? "es" : "en"; textos(); if (L && vista === "carta") pintarCarta(); });

  fetch("locales/" + slug + ".json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
    /* tema opcional del local: solo colores de las variables conocidas */
    if (d.tema) ["rojo", "rojo-2", "ink", "ink-2", "hueso", "hueso-2", "gris"].forEach(function (k) {
      var v = d.tema[k]; if (/^#[0-9a-f]{3,8}$/i.test(v || "")) document.documentElement.style.setProperty("--" + k, v);
    });
    L = d; document.title = d.nombre + " · Rojo 87"; $("local").textContent = d.nombre; iniciar();
  }).catch(function () { $("local").textContent = "Rojo 87"; $("carta").innerHTML = '<p class="m-reserva">' + esc(t("noLocal")) + "</p>"; textos(); });
})();
