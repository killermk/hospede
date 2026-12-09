/* Apresentação do Consagrado: operação ao vivo, módulos e prova de conexão. */

(function () {
  "use strict";

  const { ready, escapeHTML, $, $$ } = window.Hospede;

  const timeLabel = (iso) => {
    try {
      return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
    } catch (_error) {
      return "";
    }
  };

  const moduleLinks = {
    site: "site.html",
    app: "app.html",
    pms: "pms.html",
    chaves: "chaves.html",
    romarias: "romarias.html",
    manutencao: "manutencao.html",
    diretoria: "diretoria.html",
    ai: "ai.html",
    studio: "studio.html"
  };

  ready.then(({ tenant, tenants }) => {
    const active = tenant;
    const withTenant = (page) =>
      `${page}?tenant=${encodeURIComponent(active.slug)}${page === "diretoria.html" ? "&role=diretoria" : ""}`;
    const store = window.HospedeStore ? window.HospedeStore.use(active) : null;

    $$("[data-landing-hotel]").forEach((el) => (el.textContent = active.brand.name));
    $$("[data-landing-location]").forEach(
      (el) => (el.textContent = `${active.brand.city}, ${active.brand.state}`)
    );
    $$("[data-landing-rooms]").forEach((el) => (el.textContent = String((active.pms?.rooms || []).length || 0)));

    const hero = $("#hero");
    if (hero) {
      hero.style.backgroundImage = `url("${window.Hospede.safeImage(
        active.hero.landingImage || active.hero.image,
        "assets/img/showcase-hero.jpg"
      )}")`;
    }

    const rooms = store ? store.state.rooms : active.pms?.rooms || [];
    const occupied = rooms.filter((room) => room.status === "ocupado").length;
    const occupancy = rooms.length ? Math.round((occupied / rooms.length) * 100) : 0;
    const arrivals = store
      ? store.state.reservations.filter((reservation) =>
          ["confirmed", "pre-checkin", "in-house"].includes(reservation.status)
        ).length
      : active.pms?.arrivals || 0;
    const groups = store
      ? store.state.groups.filter((group) => group.status !== "Solicitação").length
      : 0;
    $$("[data-landing-occupancy]").forEach((el) => (el.textContent = `${occupancy}%`));
    $$("[data-landing-arrivals]").forEach((el) => (el.textContent = String(arrivals)));
    $$("[data-landing-groups]").forEach((el) => (el.textContent = String(groups)));

    const roomMap = $("[data-live-rooms]");
    if (roomMap) {
      roomMap.innerHTML = rooms
        .map((room) => {
          const cls =
            room.status === "ocupado"
              ? "is-busy"
              : room.status === "limpeza"
                ? "is-clean"
                : room.status === "manutencao"
                  ? "is-maint"
                  : "is-free";
          return `<span class="hero__room ${cls}" title="Quarto ${escapeHTML(room.number)} · ${escapeHTML(
            room.status
          )}"></span>`;
        })
        .join("");
    }

    $$("[data-module-link]").forEach((link) => {
      const page = moduleLinks[link.dataset.moduleLink];
      if (page) link.href = withTenant(page);
    });

    const events = $("[data-live-events], #live-events");
    if (events && store) {
      events.innerHTML = store.state.events
        .slice(0, 6)
        .map(
          (event) => `<article class="flow-event">
            <span class="flow-event__time">${timeLabel(event.at)}</span>
            <span class="flow-event__module">${escapeHTML(store.moduleLabel(event.module))}</span>
            <span class="flow-event__body"><strong>${escapeHTML(event.title)}</strong><small>${escapeHTML(
              event.detail
            )}</small></span>
            <span class="flow-event__code">${escapeHTML(event.code || "")}</span>
          </article>`
        )
        .join("");
    }

    $$("[data-pms-hotel]").forEach((el) => (el.textContent = active.brand.name));
    $$("[data-pms-occupancy]").forEach((el) => (el.textContent = `${occupancy}%`));
    $$("[data-pms-adr]").forEach((el) => (el.textContent = `R$ ${active.pms?.adr || 0}`));
    $$("[data-pms-revpar]").forEach((el) => (el.textContent = `R$ ${active.pms?.revpar || 0}`));
    $$("[data-landing-adr]").forEach((el) => (el.textContent = `R$ ${active.pms?.adr || 0}`));

    const grid = $("#hotel-grid");
    if (!grid) return;

    const published = tenants.filter((item) => item.status !== "draft" && item.slug !== active.slug);
    const others = published.length ? published : tenants.filter((item) => item.status !== "draft");
    grid.innerHTML = others
      .map(
        (hotel) => `<article class="hotel-card" data-reveal>
          <a class="photo" href="site.html?tenant=${encodeURIComponent(hotel.slug)}" aria-label="Abrir o site de ${escapeHTML(
            hotel.name
          )}">
            <img src="${escapeHTML(hotel.hero)}" alt="Vista de ${escapeHTML(hotel.name)}">
          </a>
          <div class="hotel-card__body">
            <div class="hotel-card__top"><h3>${escapeHTML(hotel.name)}</h3><span class="hotel-card__city">${escapeHTML(
              hotel.city
            )}, ${escapeHTML(hotel.state)}</span></div>
            <p>${escapeHTML(hotel.tagline || hotel.descriptor || "")}</p>
            <div class="hotel-card__actions">
              <a href="site.html?tenant=${encodeURIComponent(hotel.slug)}">Abrir site</a>
              <a href="pms.html?tenant=${encodeURIComponent(hotel.slug)}">Painel</a>
            </div>
          </div>
        </article>`
      )
      .join("");
    $$("[data-reveal]", grid).forEach((el) => el.classList.add("is-visible"));

    $$("[data-demo-start]").forEach((link) => (link.href = withTenant("site.html")));
  });
})();
