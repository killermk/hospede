/* Site do hotel: conteúdo do tenant, reserva e concierge. */

(function () {
  "use strict";

  const { ready, formatBRL, escapeHTML, emphasize, $, $$, toast, params } = window.Hospede;

  let store = null;
  let currentTenant = null;

  const state = {
    checkIn: "",
    checkOut: "",
    guests: 2,
    roomId: null,
    guest: {},
    payment: "pix",
    step: 1,
    code: "",
    reservation: null,
    map: null,
    mapMarker: null
  };

  const pad = (value) => String(value).padStart(2, "0");
  const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const parseISO = (value) => {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  };
  const shortDate = (value) =>
    new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(parseISO(value));
  const qrSvg = (text) => {
    if (!window.qrcode) return "";
    try {
      const qr = window.qrcode(0, "M");
      qr.addData(String(text));
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    } catch (_error) {
      return "";
    }
  };
  const nights = () => {
    if (!state.checkIn || !state.checkOut) return 0;
    return Math.round((parseISO(state.checkOut) - parseISO(state.checkIn)) / 86400000);
  };

  const setDefaultDates = () => {
    const start = new Date();
    start.setDate(start.getDate() + 14);
    const end = new Date(start);
    end.setDate(end.getDate() + 3);
    state.checkIn = iso(start);
    state.checkOut = iso(end);
    const checkin = $("#search-checkin");
    const checkout = $("#search-checkout");
    if (checkin) {
      checkin.value = state.checkIn;
      checkin.min = iso(new Date());
    }
    if (checkout) {
      checkout.value = state.checkOut;
      checkout.min = iso(new Date(Date.now() + 86400000));
    }
  };

  const initMap = (brand) => {
    const element = $("#hotel-map");
    if (!element) return;
    element.classList.add("is-ready");
    if (!window.L || state.map) return;
    const lat = Number(brand.lat) || -22.84608;
    const lng = Number(brand.lng) || -45.23023;
    const map = L.map("hotel-map", {
      zoomControl: true,
      scrollWheelZoom: false,
      minZoom: 12,
      maxZoom: 17,
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      maxBounds: L.latLngBounds([
        [-22.8612, -45.2461],
        [-22.8278, -45.2098]
      ]),
      maxBoundsViscosity: 1,
      attributionControl: false
    }).setView([lat, lng], 16.5);
    const approach = {
      minZoom: 12,
      maxZoom: 14,
      maxNativeZoom: 14,
      noWrap: true,
      bounds: L.latLngBounds([
        [-22.94, -45.4],
        [-22.75, -45.1]
      ])
    };
    const detail = {
      minZoom: 15,
      maxZoom: 17,
      maxNativeZoom: 16,
      noWrap: true,
      bounds: L.latLngBounds([
        [-22.8612, -45.2461],
        [-22.8278, -45.2098]
      ])
    };
    L.tileLayer("assets/map/esri-dark-hires/{z}/{x}/{y}.png", approach).addTo(map);
    L.tileLayer("assets/map/esri-labels-hires/{z}/{x}/{y}.png", approach).addTo(map);
    L.tileLayer("assets/map/esri-dark-hires/{z}/{x}/{y}.png", detail).addTo(map);
    L.tileLayer("assets/map/esri-labels-hires/{z}/{x}/{y}.png", detail).addTo(map);
    L.control
      .attribution({ prefix: false, position: "bottomright" })
      .addAttribution(
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Esri, HERE, Garmin'
      )
      .addTo(map);
    L.control.scale({ imperial: false, position: "bottomleft", maxWidth: 80 }).addTo(map);
    const icon = L.divIcon({
      className: "map-hotel-marker",
      html: "<span>H</span>",
      iconSize: [36, 36],
      iconAnchor: [18, 18]
    });
    state.mapMarker = L.marker([lat, lng], {
      icon,
      keyboard: true,
      title: brand.name
    })
      .addTo(map)
      .bindPopup(
        `<strong>${escapeHTML(brand.name)}</strong><br>${escapeHTML(
          brand.address || ""
        )} · ${escapeHTML(brand.city || "")}`
      );
    state.map = map;
    state.mapCentered = false;
    const fit = () => {
      map.invalidateSize({ pan: false });
      if (!state.mapCentered) {
        map.setView([lat, lng], 16.5, { animate: false });
        state.mapCentered = true;
      }
    };
    window.setTimeout(fit, 250);
    window.setTimeout(fit, 900);
    window.addEventListener("resize", fit, { passive: true });
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) fit();
        },
        { threshold: 0.08 }
      );
      observer.observe(element);
    }
  };

  const render = (tenant) => {
    const brand = tenant.brand || {};
    const pms = tenant.pms || {};
    store = window.HospedeStore.use(tenant);
    currentTenant = tenant;
    document.title = tenant.seo?.title || `${brand.name} · ${brand.city}`;
    $$("[data-brand-name]").forEach((el) => (el.textContent = brand.name));
    $$("[data-brand-tagline]").forEach((el) => (el.textContent = brand.tagline || ""));
    $$("[data-app-link]").forEach((link) => {
      const page = { app: "app.html", site: "site.html", pms: "pms.html" }[link.dataset.appLink];
      if (page) link.href = `${page}?tenant=${encodeURIComponent(tenant.slug)}`;
    });
    $("#hotel-hero").style.backgroundImage = `url("${window.Hospede.safeImage(
      tenant.hero.image,
      "assets/img/showcase-hero.jpg"
    )}")`;
    $("#hero-title").innerHTML = emphasize(tenant.hero.title);
    $("#hero-subtitle").textContent = tenant.hero.subtitle;
    $("#hero-location").textContent = `${brand.city}, ${brand.state}`;

    $("#about-title").textContent = tenant.about.title;
    $("#about-text").textContent = tenant.about.text;
    $("#about-photo-1").src = tenant.about.images[0];
    $("#about-photo-1").alt = `Área do ${brand.name}`;
    $("#about-photo-2").src = tenant.about.images[1];
    $("#about-photo-2").alt = `Detalhe do ${brand.name}`;
    $("#about-stats").innerHTML = tenant.about.stats
      .map((stat) => `<div><strong>${escapeHTML(stat.value)}</strong><span>${escapeHTML(stat.label)}</span></div>`)
      .join("");

    $("#rooms-grid").innerHTML = tenant.rooms
      .map(
        (room) => `<article class="room-card" data-reveal>
          <div class="photo"><img src="${escapeHTML(room.image)}" alt="${escapeHTML(room.name)}" loading="lazy"></div>
          <div class="room-card__body">
            <div class="room-card__meta"><span>${escapeHTML(room.size)} m²</span><span>até ${escapeHTML(String(room.capacity ?? ""))} pessoas</span><span>${escapeHTML(room.bed)}</span></div>
            <h3>${escapeHTML(room.name)}</h3>
            <p>${escapeHTML(room.description)}</p>
            <div class="room-card__amenities">${room.amenities.map((item) => `<span>${escapeHTML(item)}</span>`).join("")}</div>
            <div class="room-card__foot">
              <div class="room-card__price"><strong>${formatBRL(room.price)}</strong><span>por noite</span></div>
              <button class="btn btn--small" type="button" data-room="${escapeHTML(room.id)}">Reservar</button>
            </div>
          </div>
        </article>`
      )
      .join("");

    $("#experiences-grid").innerHTML = tenant.experiences
      .slice(0, 3)
      .map(
        (experience, index) => `<article class="experience-card" style="background-image:url('${window.Hospede.safeImage(
          experience.image,
          "assets/img/showcase-hero.jpg"
        )}')" data-reveal>
          <div class="experience-card__body">
            <span class="experience-card__tag">${escapeHTML(experience.tag)}</span>
            <h3>${escapeHTML(experience.title)}</h3>
            <p>${escapeHTML(experience.text)}</p>
          </div>
        </article>`
      )
      .join("");

    $("#location-address").textContent = `${brand.address}, ${brand.city} - ${brand.state}${brand.cep ? `, ${brand.cep}` : ""}`;
    const distance = tenant.about?.stats?.[1];
    $("#location-note").textContent = distance
      ? `${brand.city}: ${distance.value} ${distance.label}.`
      : `${brand.city}, ${brand.state}.`;
    $("#location-phone").textContent = brand.phone;
    $("#location-whatsapp").textContent = brand.whatsappLabel;
    $("#location-email").textContent = brand.email;
    $("#location-checkin").textContent = tenant.policies.checkin;
    $("#location-checkout").textContent = tenant.policies.checkout;
    const policies = tenant.policies || {};
    $("#location-policies").innerHTML = [
      `<p class="location-policies__title">Regras da casa</p>`,
      ...["cancel", "pets", "children", "parking", "accessibility", "breakfast"].filter((key) => policies[key]).map((key) => `<p>${escapeHTML(policies[key])}</p>`)
    ].join("");
    $("#location-whatsapp-link").href = `https://wa.me/${brand.whatsapp}`;
    const mapAddress = $("#map-address");
    if (mapAddress) {
      mapAddress.textContent = `${brand.address || ""} · ${brand.city || ""}`;
    }
    const mapRoute = $("#map-route");
    if (mapRoute) {
      mapRoute.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${brand.address || ""}, ${brand.city || ""}, ${brand.state || ""}`
      )}`;
    }
    initMap(brand);
    $("#footer-address").textContent = `${brand.address}, ${brand.city} - ${brand.state}${brand.cep ? `, ${brand.cep}` : ""}`;
    $("#footer-phone").textContent = brand.phone;
    $("#footer-email").textContent = brand.email;

    $("#reviews-grid").innerHTML = tenant.reviews
      .map(
        (review) => `<article class="review-card" data-reveal>
          <div class="review-stars" aria-label="${Number(review.rating) || 0} de 5 estrelas">${"★".repeat(
            Math.max(0, Math.min(5, Number(review.rating) || 0))
          )}${"☆".repeat(5 - Math.max(0, Math.min(5, Number(review.rating) || 0)))}</div>
          <blockquote>“${escapeHTML(review.text)}”</blockquote>
          <cite>${escapeHTML(review.name)}, ${escapeHTML(review.origin)}</cite>
        </article>`
      )
      .join("");

    // PMS preview no hero do site não existe; o shell já cuida do resto.
    return { tenant, pms };
  };

  const roomById = (tenant) => tenant.rooms.find((room) => room.id === state.roomId) || tenant.rooms[0];

  const totals = (tenant) => {
    const room = roomById(tenant);
    const count = Math.max(1, nights());
    const subtotal = room.price * count;
    const taxes = Math.round(subtotal * 0.05);
    return { room, count, subtotal, taxes, total: subtotal + taxes };
  };

  const setStep = (tenant, step) => {
    state.step = step;
    $$(".booking-step").forEach((bar, index) => {
      bar.classList.toggle("is-active", index + 1 === step);
      bar.classList.toggle("is-done", index + 1 < step);
    });
    ["1", "2", "3", "4", "5"].forEach((number) => {
      $(`#booking-step-${number}`).classList.toggle("hidden", Number(number) !== step);
    });
    $("#booking-sub").textContent =
      step === 5 ? "Reserva confirmada" : `${shortDate(state.checkIn)} a ${shortDate(state.checkOut)}, ${state.guests} hóspedes`;
    renderStep(tenant, step);
  };

  const renderStep = (tenant, step) => {
    if (step === 1) {
      const box = $("#booking-step-1");
      box.innerHTML = `<div class="booking-grid">
        <div class="booking-row">
          <div class="field"><label for="dialog-checkin">Check-in</label><input class="input" id="dialog-checkin" type="date" value="${state.checkIn}" min="${iso(new Date())}"></div>
          <div class="field"><label for="dialog-checkout">Check-out</label><input class="input" id="dialog-checkout" type="date" value="${state.checkOut}" min="${iso(new Date())}"></div>
        </div>
        <div class="field"><label for="dialog-guests">Hóspedes</label><select class="select" id="dialog-guests">${[1, 2, 3, 4]
          .map((n) => `<option value="${n}"${n === state.guests ? " selected" : ""}>${n} hóspede${n > 1 ? "s" : ""}</option>`)
          .join("")}</select></div>
        <div class="booking-actions"><span></span><button class="btn" type="button" data-next>Ver quartos</button></div>
      </div>`;
      box.querySelector("[data-next]").addEventListener("click", () => {
        state.checkIn = $("#dialog-checkin").value;
        state.checkOut = $("#dialog-checkout").value;
        state.guests = Number($("#dialog-guests").value);
        if (nights() <= 0) return toast("A saída precisa ser depois da chegada.");
        setStep(tenant, 2);
      });
      return;
    }

    if (step === 2) {
      const box = $("#booking-step-2");
      const options = tenant.rooms
        .map(
          (room) => `<button class="room-option${room.id === state.roomId ? " is-selected" : ""}" type="button" data-select-room="${escapeHTML(
            room.id
          )}">
            <img src="${escapeHTML(room.image)}" alt="">
            <span><strong>${escapeHTML(room.name)}</strong><span>${escapeHTML(String(room.size ?? ""))} m² · até ${escapeHTML(String(room.capacity ?? ""))} pessoas · ${escapeHTML(
            room.bed
          )}</span></span>
            <span class="room-option__price">${formatBRL(room.price)}<br><span>por noite</span></span>
          </button>`
        )
        .join("");
      box.innerHTML = `<div class="booking-grid">${options}
        <div class="booking-summary"><div><span>${nights()} noites · ${state.guests} hóspedes</span><span>${formatBRL(
        totals(tenant).subtotal
      )}</span></div><div><span>Taxas e impostos</span><span>${formatBRL(totals(tenant).taxes)}</span></div><div><span>Total</span><span>${formatBRL(
        totals(tenant).total
      )}</span></div></div>
        <div class="booking-actions"><button class="btn btn--ghost" type="button" data-prev>Voltar</button><button class="btn" type="button" data-next>Continuar</button></div>
      </div>`;
      box.querySelectorAll("[data-select-room]").forEach((button) =>
        button.addEventListener("click", () => {
          state.roomId = button.dataset.selectRoom;
          renderStep(tenant, 2);
        })
      );
      box.querySelector("[data-next]").addEventListener("click", () => {
        const room = roomById(tenant);
        if (Number(state.guests) > Number(room.capacity || 2)) {
          toast(`${room.name} acomoda até ${room.capacity} pessoas. Reduza os hóspedes ou escolha outro quarto.`);
          return;
        }
        setStep(tenant, 3);
      });
      box.querySelector("[data-prev]").addEventListener("click", () => setStep(tenant, 1));
      return;
    }

    if (step === 3) {
      const box = $("#booking-step-3");
      const guest = state.guest;
      box.innerHTML = `<form class="booking-grid" id="guest-form">
        <div class="booking-row">
          <div class="field"><label for="guest-name">Nome completo</label><input class="input" id="guest-name" name="name" required value="${escapeHTML(
            guest.name || ""
          )}"></div>
          <div class="field"><label for="guest-email">E-mail</label><input class="input" id="guest-email" name="email" type="email" required value="${escapeHTML(
            guest.email || ""
          )}"></div>
        </div>
        <div class="booking-row">
          <div class="field"><label for="guest-phone">Telefone</label><input class="input" id="guest-phone" name="phone" required value="${escapeHTML(
            guest.phone || ""
          )}"></div>
          <div class="field"><label for="guest-doc">CPF (opcional, não use dados reais)</label><input class="input" id="guest-doc" name="doc" value="${escapeHTML(
            guest.doc || ""
          )}"></div>
        </div>
        <div class="field"><label for="guest-notes">Observações</label><textarea class="textarea" id="guest-notes" name="notes">${escapeHTML(
          guest.notes || ""
        )}</textarea></div>
        <label class="small" style="display:flex;gap:.45rem;align-items:flex-start;"><input type="checkbox" required> Aceito os termos da reserva de demonstração.</label>
        <div class="booking-actions"><button class="btn btn--ghost" type="button" data-prev>Voltar</button><button class="btn" type="submit">Ir para pagamento</button></div>
      </form>`;
      box.querySelector("[data-prev]").addEventListener("click", () => setStep(tenant, 2));
      box.querySelector("#guest-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        state.guest = {
          name: String(data.get("name") || "").trim(),
          email: String(data.get("email") || "").trim(),
          phone: String(data.get("phone") || "").trim(),
          doc: String(data.get("doc") || "").trim(),
          notes: String(data.get("notes") || "").trim()
        };
        setStep(tenant, 4);
      });
      return;
    }

    if (step === 4) {
      const box = $("#booking-step-4");
      const value = totals(tenant);
      box.innerHTML = `<div class="booking-grid">
        <div class="payment-options">
          <button class="payment-option${state.payment === "pix" ? " is-selected" : ""}" type="button" data-payment="pix"><strong>Pix</strong><span>Confirmação imediata</span></button>
          <button class="payment-option${state.payment === "card" ? " is-selected" : ""}" type="button" data-payment="card"><strong>Cartão</strong><span>Crédito em até 3x</span></button>
        </div>
        <div class="booking-summary"><div><span>${escapeHTML(value.room.name)} · ${value.count} noites</span><span>${formatBRL(
        value.subtotal
      )}</span></div><div><span>Taxas e impostos</span><span>${formatBRL(value.taxes)}</span></div><div><span>Total</span><span>${formatBRL(
        value.total
      )}</span></div></div>
        <p class="small">Demonstração: não informe CPF, telefone ou e-mail reais. Nenhum pagamento real é processado; em produção, o Pix e o cartão passam por gateway tokenizado.</p>
        <div class="booking-actions"><button class="btn btn--ghost" type="button" data-prev>Voltar</button><button class="btn" type="button" data-confirm>Confirmar reserva</button></div>
      </div>`;
      box.querySelectorAll("[data-payment]").forEach((button) =>
        button.addEventListener("click", () => {
          state.payment = button.dataset.payment;
          renderStep(tenant, 4);
        })
      );
      box.querySelector("[data-prev]").addEventListener("click", () => setStep(tenant, 3));
      box.querySelector("[data-confirm]").addEventListener("click", () => {
        const value = totals(tenant);
        const reservation = store.createReservation({
          name: state.guest.name,
          email: state.guest.email,
          phone: state.guest.phone,
          doc: state.guest.doc,
          roomId: state.roomId,
          roomName: value.room.name,
          checkin: shortDate(state.checkIn),
          checkout: shortDate(state.checkOut),
          nights: value.count,
          pax: state.guests,
          total: value.total,
          deposit: 0
        });
        if (!reservation) {
          toast("Não há disponibilidade para estas datas. Tente outro período.");
          return;
        }
        state.reservation = reservation;
        state.code = reservation.code;
        setStep(tenant, 5);
      });
      return;
    }

    if (step === 5) {
      const box = $("#booking-step-5");
      const value = totals(tenant);
      const appUrl = new URL("app.html", location.href);
      appUrl.searchParams.set("tenant", tenant.slug);
      appUrl.searchParams.set("reservation", state.reservation?.code || state.code);
      if (state.reservation) appUrl.searchParams.set("payload", store.exportReservation(state.reservation));
      box.innerHTML = `<div class="confirmation">
        <div class="confirmation__mark" aria-hidden="true">✓</div>
        <h3>Reserva registrada na demonstração.</h3>
        <p>${escapeHTML(state.guest.name || "Hóspede")}, sua reserva na ${escapeHTML(tenant.brand.name)} está registrada. Este é um ambiente de demonstração: nenhum valor foi cobrado.</p>
        <span class="confirmation__code">${escapeHTML(state.code)}</span>
        <div class="booking-summary mt-4" style="text-align:left;"><div><span>${escapeHTML(
          value.room.name
        )}</span><span>${formatBRL(value.total)}</span></div><div><span>${shortDate(state.checkIn)} a ${shortDate(
        state.checkOut
      )}</span><span>${state.guests} hóspedes</span></div><div><span>Pagamento</span><span>${state.payment === "pix" ? "Pix" : "Cartão"}</span></div></div>
        <div class="booking-app">
          <div class="booking-app__qr">${qrSvg(appUrl.toString())}</div>
          <div><strong>Abra sua estadia no celular</strong><p>Aponte a câmera para o QR. O app abre esta reserva, com chave digital, romaria, pedidos e conta.</p><a class="btn btn--small" href="${appUrl.toString()}">Abrir no app</a></div>
        </div>
        <div class="booking-actions" style="justify-content:center;"><button class="btn btn--ghost" type="button" data-close-booking>Voltar ao site</button></div>
      </div>`;
      box.querySelector("[data-close-booking]").addEventListener("click", () => $("#booking-dialog").close());
    }
  };

  const openBooking = (tenant, roomId = null, step = 1) => {
    if (roomId) state.roomId = roomId;
    if (!state.roomId) state.roomId = tenant.rooms[0].id;
    const dialog = $("#booking-dialog");
    if (!dialog.open) dialog.showModal();
    setStep(tenant, step);
  };

  const setupConcierge = (tenant) => {
    const panel = $("#concierge-panel");
    const fab = $("#concierge-fab");
    const body = $("#concierge-body");
    const suggestions = $("#concierge-suggestions");
    const form = $("#concierge-form");
    const input = $("#concierge-input");
    if (!panel || !fab) return;

    const addBubble = (text, kind = "bot") => {
      const bubble = document.createElement("div");
      bubble.className = `bubble bubble--${kind}`;
      bubble.textContent = text;
      body.appendChild(bubble);
      body.scrollTop = body.scrollHeight;
    };

    const reply = (text) => {
      const normalized = text.toLowerCase();
      if (normalized.includes("café") || normalized.includes("cafe") || normalized.includes("manhã")) {
        return `${tenant.policies?.breakfast || "Café da manhã incluso."} O check-in começa às ${tenant.policies.checkin} e o check-out vai até as ${tenant.policies.checkout}.`;
      }
      if (normalized.includes("toalha") || normalized.includes("limpeza") || normalized.includes("quarto")) {
        return `Posso registrar um pedido de governança para o seu quarto. Em produção, ele apareceria no PMS com confirmação e prazo. Nesta demonstração, nenhum pedido real é criado.`;
      }
      if (normalized.includes("experi") || normalized.includes("passeio") || normalized.includes("trilha")) {
        return tenant.experiences
          .slice(0, 2)
          .map((item) => `${item.title}: ${item.text}`)
          .join(" ");
      }
      if (normalized.includes("check-in") || normalized.includes("chegada")) {
        return `O check-in é a partir das ${tenant.policies.checkin} e o check-out até as ${tenant.policies.checkout}. Posso adiantar o pré-check-in pelo app do hóspede.`;
      }
      if (normalized.includes("preço") || normalized.includes("preco") || normalized.includes("reserva")) {
        const room = tenant.rooms[0];
        return `A ${room.name} sai por ${formatBRL(room.price)} a noite, com café da manhã incluso. Para ver as datas, use o botão Reservar.`;
      }
      return `Posso ajudar com café, quarto, experiências, check-in e tarifas. Para uma reserva, use o botão Reservar ou fale com a recepção no WhatsApp.`;
    };

    fab.addEventListener("click", () => {
      const open = panel.classList.toggle("is-open");
      fab.setAttribute("aria-expanded", String(open));
      if (open && !body.childElementCount) {
        addBubble(tenant.ai?.greeting || "Olá. Como posso ajudar?");
        (tenant.ai?.suggestions || []).slice(0, 3).forEach((suggestion) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = suggestion;
          button.addEventListener("click", () => {
            addBubble(suggestion, "user");
            addBubble(reply(suggestion));
            input.focus();
          });
          suggestions.appendChild(button);
        });
        const link = document.createElement("a");
        link.className = "small";
        link.href = `https://wa.me/${tenant.brand?.whatsapp || ""}`;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "Falar com a recepção →";
        link.style.textDecoration = "none";
        link.style.fontWeight = "700";
        suggestions.appendChild(link);
      }
    });

    $("#concierge-close").addEventListener("click", () => {
      panel.classList.remove("is-open");
      fab.setAttribute("aria-expanded", "false");
      fab.focus();
    });

    const hero = $(".hotel-hero");
    if (hero && window.matchMedia("(max-width: 760px)").matches) {
      const observer = new IntersectionObserver(
        ([entry]) => {
          fab.classList.toggle("is-away", entry.isIntersecting && !panel.classList.contains("is-open"));
        },
        { threshold: 0.05 }
      );
      observer.observe(hero);
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      addBubble(text, "user");
      addBubble(reply(text));
      input.value = "";
    });
  };

  const setupGroupForm = (tenant) => {
    const form = $("#group-form");
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      const lead = store.addGroupLead({
        name: String(data.get("name") || "").trim(),
        city: String(data.get("city") || "").trim(),
        date: String(data.get("date") || "").trim(),
        pax: Number(data.get("pax") || 0),
        rooms: Number(data.get("rooms") || 0),
        buses: Number(data.get("buses") || 0),
        contact: String(data.get("contact") || "").trim(),
        phone: String(data.get("phone") || "").trim(),
        notes: String(data.get("notes") || "").trim()
      });
      const result = $("#group-result");
      if (result) {
        result.textContent = `Pedido ${lead.id.slice(-4).toUpperCase()} registrado nesta demonstração. Abra Romarias para ver o lead; nada foi enviado ao hotel.`;
      }
      form.reset();
      toast("Pedido de grupo registrado na demonstração.");
    });
  };

  ready.then(({ tenant }) => {
    setDefaultDates();
    setStep(tenant, 1);
    render(tenant);

    $("#search-form").addEventListener("submit", (event) => {
      event.preventDefault();
      state.checkIn = $("#search-checkin").value;
      state.checkOut = $("#search-checkout").value;
      state.guests = Number($("#search-guests").value);
      if (nights() <= 0) return toast("A saída precisa ser depois da chegada.");
      openBooking(tenant, state.roomId, 2);
    });

    $$("[data-open-booking]").forEach((button) =>
      button.addEventListener("click", (event) => {
        event.preventDefault();
        openBooking(tenant, null, 1);
      })
    );

    $("#rooms-grid").addEventListener("click", (event) => {
      const button = event.target.closest("[data-room]");
      if (!button) return;
      openBooking(tenant, button.dataset.room, 2);
    });

    $$("[data-close-booking]").forEach((button) =>
      button.addEventListener("click", () => $("#booking-dialog").close())
    );

    $("#booking-dialog").addEventListener("click", (event) => {
      if (event.target === $("#booking-dialog")) $("#booking-dialog").close();
    });

    const menu = $(".hotel-menu");
    const hotelMenu = $("#hotel-menu");
    menu?.addEventListener("click", () => {
      const open = hotelMenu.classList.toggle("hidden");
      menu.setAttribute("aria-expanded", String(!open));
      menu.setAttribute("aria-label", open ? "Abrir menu do hotel" : "Fechar menu do hotel");
    });
    hotelMenu?.addEventListener("click", (event) => {
      if (event.target.closest("a")) {
        hotelMenu.classList.add("hidden");
        menu?.setAttribute("aria-expanded", "false");
        menu?.setAttribute("aria-label", "Abrir menu do hotel");
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hotelMenu?.classList.contains("hidden")) return;
      hotelMenu.classList.add("hidden");
      menu?.setAttribute("aria-expanded", "false");
      menu?.setAttribute("aria-label", "Abrir menu do hotel");
      menu?.focus();
    });

    setupConcierge(tenant);
    setupGroupForm(tenant);

    // Reaplica o reveal aos cards renderizados depois do shell.
  });
})();
