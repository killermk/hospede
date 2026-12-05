/* App do hóspede, experiência real no celular.
   Usa o estado compartilhado da demonstração: reserva, romaria, chaves,
   pedidos, conta e check-out. */

(function () {
  "use strict";

  const { ready, formatBRL, escapeHTML, $, $$, toast, params } = window.Hospede;

  const state = {
    tenant: null,
    store: null,
    guest: null,
    group: null,
    reservation: null,
    requests: [],
    folio: [],
    upsells: [],
    deposit: 0,
    keyTimer: null
  };

  const services = [
    { id: "towels", label: "Toalhas extras", text: "Enviar ao quarto", icon: "T", kind: "governanca", assignee: "Bia" },
    { id: "clean", label: "Limpeza", text: "Arrumar o quarto", icon: "L", kind: "limpeza", assignee: "Bia" },
    { id: "maint", label: "Manutenção", text: "Algo precisa de conserto", icon: "M", kind: "manutencao", assignee: "Tiago" },
    { id: "food", label: "Room service", text: "Pedir algo do menu", icon: "R", kind: "governanca", assignee: "Ana" },
    { id: "breakfast", label: "Café no quarto", text: "Servir às 7h", icon: "C", kind: "governanca", assignee: "Ana" },
    { id: "late", label: "Late check-out", text: "Saída às 15h", icon: "L", kind: "governanca", assignee: "Ana" }
  ];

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

  const setQr = (selector, text) => {
    const element = $(selector);
    if (element) element.innerHTML = qrSvg(text);
  };

  const digits = (value) => String(value || "").replace(/\D/g, "");

  const manualKey = () => (state.store ? state.store.manualKeyFor(state.guest?.room) : null);

  const digitalKey = () =>
    state.store?.state?.keys?.digital?.find(
      (item) => String(item.room) === String(state.guest?.room)
    ) || null;
  const keyRevoked = () => digitalKey()?.status === "revoked";

  const keyStatusLabel = () => {
    if (!state.guest) return "Indisponível";
    if (keyRevoked()) return "Revogada pela recepção";
    if (state.guest.status === "in-house") return "Ativa";
    if (state.guest.status === "checked-out") return "Expirada no check-out";
    if (state.guest.status === "pre-checkin") return "Liberada no check-in";
    return "Liberada no check-in";
  };

  const manualLabel = (key) => {
    if (!key) return "Sem chave manual";
    return (
      {
        reception: "Na recepção · retire no check-in",
        guest: "Com você · devolver na recepção",
        overdue: "Em atraso · devolver na recepção",
        maintenance: "Na manutenção"
      }[key.status] || key.status
    );
  };

  const groupStatusText = (group) => {
    if (!group) return "";
    if (group.status === "No hotel") return `No hotel · chegou às ${group.eta}`;
    if (group.status === "Em rota") return `Em rota · ${group.etaMinutes} min`;
    if (group.status === "Programada") return `Programada · ${group.eta}`;
    return group.status;
  };

  const renderGuestFields = () => {
    const guest = state.guest;
    if (!guest) return;
    $$("[data-guest-first]").forEach((el) => (el.textContent = guest.firstName || "Hóspede"));
    $$("[data-guest-room]").forEach((el) => (el.textContent = guest.room || "—"));
    $$("[data-guest-room-type]").forEach((el) => (el.textContent = guest.roomType || "Acomodação"));
    $$("[data-guest-dates]").forEach((el) => (el.textContent = `${guest.checkin || ""} a ${guest.checkout || ""}`));
    $$("[data-guest-checkout]").forEach((el) => (el.textContent = guest.checkout || "—"));
    $$("[data-guest-code]").forEach((el) => (el.textContent = guest.code || "—"));
    const room = state.store?.state?.rooms?.find(
      (item) => String(item.number) === String(guest.room)
    );
    const statusLabel =
      room?.phase === "checkout-inspection"
        ? "Vistoria de check-out"
        : room?.phase === "final-inspection"
          ? "Vistoria final"
          : room?.status === "limpeza"
            ? "Em limpeza"
            : room?.status === "manutencao"
              ? "Em manutenção"
              : room?.status === "livre"
                ? "Livre"
                : state.reservation?.status === "checked-out"
                  ? "Check-out realizado"
                  : "Hospedado";
    $$("[data-guest-room-status]").forEach((el) => (el.textContent = statusLabel));
    const hero = $("#app-hero-image");
    if (hero && state.tenant?.hero?.image) {
      hero.src = state.tenant.hero.image;
      hero.alt = `${state.tenant.brand?.name || "Hotel"} · acomodação`;
    }
  };

  const renderGroup = () => {
    const group = state.group;
    const stayCard = $("#stay-group-card");
    const empty = $("#group-empty");
    const content = $("#group-content");
    if (!group) {
      if (stayCard) stayCard.hidden = true;
      if (empty) empty.hidden = false;
      if (content) content.hidden = true;
      return;
    }
    if (stayCard) {
      stayCard.hidden = false;
      $("[data-group-name]", stayCard).textContent = group.name;
      $("[data-group-status]", stayCard).textContent = groupStatusText(group);
      $("[data-group-eta]", stayCard).textContent = group.status === "No hotel" ? "No hotel" : `${group.etaMinutes || 0} min`;
    }
    if (empty) empty.hidden = true;
    if (content) content.hidden = false;
    $$("[data-group-name]").forEach((el) => (el.textContent = group.name));
    $$("[data-group-status]").forEach((el) => (el.textContent = group.status));
    $$("[data-group-eta]").forEach((el) => {
      el.textContent = group.status === "No hotel" ? "Chegou" : `${group.etaMinutes || 0} min`;
    });
    $$("[data-group-eta-label]").forEach((el) => {
      el.textContent = group.status === "No hotel" ? `Ônibus 1 · ${group.eta}` : `Chegada prevista · ${group.eta}`;
    });
    $$("[data-group-driver]").forEach((el) => (el.textContent = group.driver || "A confirmar"));
    $$("[data-group-plate]").forEach((el) => (el.textContent = group.plate || "A confirmar"));
    $$("[data-group-origin]").forEach((el) => (el.textContent = `${group.city || group.origin} · ${group.distanceKm || 0} km`));
    $$("[data-group-pax]").forEach((el) => (el.textContent = `${group.pax || 0} pessoas · ${group.rooms || 0} quartos`));
    $$("[data-group-progress]").forEach((el) => (el.style.width = `${Math.max(0, Math.min(100, group.progress || 0))}%`));
    const driverCall = $("#driver-call");
    if (driverCall) driverCall.href = `tel:+55${digits(group.driverPhone)}`;
    const passengers = (group.passengers || []).map(
      (person) => `<div class="app-list__row"><span><strong>${escapeHTML(person.name)}</strong><small>Quarto ${escapeHTML(
        person.room || "—"
      )}</small></span><span>${escapeHTML(person.status || "")}</span></div>`
    );
    const list = $("#group-passengers");
    if (list) list.innerHTML = passengers.join("") || `<p class="app-note">Manifesto disponível na recepção.</p>`;
  };

  const renderKey = () => {
    const guest = state.guest;
    const key = manualKey();
    const revoked = keyRevoked();
    const active = guest?.status === "in-house" && !revoked;
    const button = $("#key-button");
    const status = $("[data-key-status]");
    const manual = $("[data-manual-key-status]");
    if (status) status.textContent = keyStatusLabel();
    if (manual) manual.textContent = manualLabel(key);
    if (button) {
      button.disabled = !active;
      button.textContent = revoked
        ? "Chave revogada"
        : active
          ? "Abrir porta"
          : guest?.status === "checked-out"
            ? "Chave expirada"
            : "Liberada no check-in";
      button.classList.toggle("is-disabled", !active);
    }
  };

  const renderPrecheckin = () => {
    const card = $("#precheckin-card");
    if (!card) return;
    const guest = state.guest;
    const needsDoc = guest && ["confirmed", "pre-checkin"].includes(guest.status) && !guest.reservation?.docProvided;
    card.hidden = !needsDoc;
  };

  const folioTotal = () =>
    state.folio
      .filter((item) => !/sinal|dep[oó]sito/i.test(item.label))
      .reduce((sum, item) => sum + Number(item.value || 0), 0);

  const folioBalance = () => Math.max(0, folioTotal() - Number(state.deposit || 0));

  const renderRequests = () => {
    const storeTasks = state.store
      ? state.store.state.tasks
          .filter((task) => String(task.room) === String(state.guest?.room) && task.source === "App do hóspede")
          .map((task) => ({ label: task.task, status: task.status, time: task.createdAt }))
      : [];
    const tickets = state.store
      ? state.store.state.engineering.tickets.filter(
          (ticket) =>
            String(ticket.room) === String(state.guest?.room) &&
            String(ticket.source || "").includes("App do hóspede")
        )
      : [];
    const statusLabel = {
      open: "Aberto",
      "in-progress": "Em andamento",
      "waiting-guest": "Aguardando você",
      resolved: "Resolvido",
      done: "Concluído",
      closed: "Fechado"
    };
    const ticketRows = tickets.map((ticket) => {
      const lastStaff = [...(ticket.messages || [])].reverse().find((message) => message.from !== "guest");
      return {
        label: ticket.title,
        status: statusLabel[ticket.status] || ticket.status,
        time: ticket.openedAt,
        reply: lastStaff?.text || ""
      };
    });
    const all = [...ticketRows, ...state.requests, ...storeTasks].filter(
      (item, index, list) =>
        list.findIndex((other) => other.label === item.label) === index
    );
    const list = all
      .map(
        (request) =>
          `<div class="app-list__row"><span><strong>${escapeHTML(request.label)}</strong><small>${escapeHTML(
            request.status
          )}${request.reply ? ` · ${escapeHTML(request.reply)}` : ""}</small></span><span>${escapeHTML(
            "agora"
          )}</span></div>`
      )
      .join("");
    $("#requests-list").innerHTML = list || `<p class="app-note">Nenhum pedido em andamento.</p>`;
    $("#services-list").innerHTML = list || `<p class="app-note">Nenhum pedido nesta estadia.</p>`;
    const count = all.filter(
      (request) => !["Concluída", "Concluído", "Resolvido", "Fechado"].includes(request.status)
    ).length;
    $("#requests-count").textContent = count ? `${count} em rota` : "Nenhum pedido";
    $("#services-count").textContent = String(all.length);
  };

  const renderFolio = () => {
    const items = state.folio.filter((item) => !/sinal|dep[oó]sito/i.test(item.label));
    $("#folio-list").innerHTML = items
      .map(
        (item) =>
          `<div class="app-list__row"><span>${escapeHTML(item.label)}</span><span>${formatBRL(item.value)}</span></div>`
      )
      .join("");
    const total = folioTotal();
    const balance = folioBalance();
    $("#folio-total").textContent = formatBRL(total);
    $("#folio-deposit").textContent = formatBRL(state.deposit);
    $("#folio-balance").textContent = formatBRL(balance);
    $("#checkout-balance").textContent = formatBRL(balance);
    const pay = $("#pay-button");
    if (balance <= 0) {
      pay.textContent = "Conta quitada";
      pay.disabled = true;
    } else {
      pay.textContent = "Pagar saldo com Pix";
      pay.disabled = false;
    }
  };

  const renderUpsells = () => {
    $("#upsell-list").innerHTML = state.upsells
      .map(
        (upsell, index) =>
          `<div class="upsell"><div><strong>${escapeHTML(upsell.title)}</strong><span>${escapeHTML(
            upsell.text
          )} · ${formatBRL(upsell.price)}</span></div><button type="button" data-upsell="${index}"${
            upsell.added ? " disabled" : ""
          }>${upsell.added ? "Adicionado" : "Adicionar"}</button></div>`
      )
      .join("");
    $$("[data-upsell]").forEach((button) =>
      button.addEventListener("click", () => {
        const upsell = state.upsells[Number(button.dataset.upsell)];
        if (upsell.added || state.folio.some((entry) => entry.label === upsell.title)) {
          upsell.added = true;
          refresh();
          return;
        }
        upsell.added = true;
        state.store.addFolioItem(upsell.title, upsell.price);
        refresh();
        toast(`${upsell.title} adicionado à conta.`);
      })
    );
  };

  const renderGuide = () => {
    const guest = state.guest;
    const group = state.group;
    if (!guest) return;
    const assignment = group?.rooming?.assignments?.find((item) =>
      (item.guests || []).some((name) => name === guest.name || name === guest.firstName)
    );
    const room = assignment?.room || guest.room || "—";
    const floor = assignment?.floor ? `${assignment.floor}º andar` : room && room !== "—" ? `${String(room)[0]}º andar` : "—";
    const roommates = (assignment?.guests || []).filter((name) => name !== guest.name && name !== guest.firstName);
    $$("[data-guide-room]").forEach((el) => (el.textContent = room));
    $$("[data-guide-floor]").forEach((el) => (el.textContent = floor));
    $$("[data-guide-roommates]").forEach((el) => (el.textContent = roommates.length ? roommates.join(", ") : "—"));
    $$("[data-guide-family]").forEach((el) => (el.textContent = assignment?.family || (group ? "Grupo" : "Reserva direta")));
    const schedule = group?.schedule || [
      { time: "06:30", label: "Café da manhã" },
      { time: "19:00", label: "Missa no Santuário (confirmar na recepção)" }
    ];
    const list = $("#guide-schedule");
    if (list) {
      list.innerHTML = schedule
        .map(
          (item) =>
            `<div class="app-list__row"><span><strong>${escapeHTML(item.label)}</strong></span><span>${escapeHTML(
              item.time
            )}</span></div>`
        )
        .join("");
    }
  };

  const refresh = () => {
    state.guest = state.store.getGuest();
    state.group = state.guest.group;
    state.reservation = state.guest.reservation;
    state.requests = state.guest.requests || [];
    state.folio = state.guest.folio || [];
    state.upsells = (state.guest.upsells || []).map((item) => ({
      ...item,
      added: state.folio.some((entry) => entry.label === item.title)
    }));
    state.deposit = Number(state.guest.deposit || 0);
    renderGuestFields();
    renderGroup();
    renderKey();
    renderPrecheckin();
    renderGuide();
    renderRequests();
    renderFolio();
    renderUpsells();
  };

  const switchTab = (tab) => {
    $$("[data-app-tab]").forEach((button) => {
      button.setAttribute("aria-current", button.dataset.appTab === tab ? "page" : "false");
    });
    $$("[data-app-screen]").forEach((screen) => {
      screen.classList.toggle("is-active", screen.dataset.appScreen === tab);
    });
    $(".app-body").scrollTop = 0;
  };

  const updateAppLink = () => {
    const url = new URL("app.html", location.href);
    url.searchParams.set("tenant", state.tenant.slug);
    if (state.reservation?.code) {
      url.searchParams.set("reservation", state.reservation.code);
      if (state.reservation.createdAt && state.reservation.status === "confirmed") {
        url.searchParams.set("payload", state.store.exportReservation(state.reservation));
      }
    }
    const link = $("#app-link");
    if (link) link.href = url.toString();
    setQr("#app-qr", url.toString());
    const qrDialog = $("#guest-qr");
    if (qrDialog) setQr("#guest-qr", `GUEST|${state.guest?.code || ""}|${state.guest?.room || ""}`);
  };

  ready.then(({ tenant }) => {
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    state.store.subscribe(() => refresh());
    state.store.onStorage();
    const payload = params.get("payload");
    const code = params.get("reservation");
    if (payload) state.store.importReservation(payload);
    else if (code) state.store.activateReservation(code);
    refresh();
    const brand = tenant.brand || {};
    const pageTitle = $("[data-guest-page-title]");
    if (pageTitle) pageTitle.textContent = `Minha estadia · ${brand.name || "Hotel"}`;
    const mapQuery = encodeURIComponent(`${brand.address || ""}, ${brand.city || ""}, ${brand.state || ""}`);
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;
    const hotelMap = $("#hotel-map-link");
    const groupMap = $("#group-map-link");
    if (hotelMap) hotelMap.href = mapUrl;
    if (groupMap) groupMap.href = mapUrl;
    const reception = $("#reception-whatsapp");
    if (reception) reception.href = `https://wa.me/${brand.whatsapp || ""}`;
    const groupReception = $(".app-romaria-whatsapp");
    if (groupReception) groupReception.href = `https://wa.me/${brand.whatsapp || ""}`;
    const sanctuary = $(".app-sanctuary");
    if (sanctuary && tenant.slug !== "consagrado") sanctuary.hidden = true;
    updateAppLink();

    $("#service-grid").innerHTML = services
      .map(
        (service) =>
          `<button class="service-button" type="button" data-service="${service.id}"><span class="service-icon">${service.icon}</span><strong>${service.label}</strong><span>${service.text}</span></button>`
      )
      .join("");

    $$("[data-service]").forEach((button) =>
      button.addEventListener("click", () => {
        const service = services.find((item) => item.id === button.dataset.service);
        if (!state.guest?.room) return;
        state.store.addTask({
          room: state.guest.room,
          task: service.label,
          kind: service.kind,
          priority: service.kind === "manutencao" ? "alta" : "média",
          assignee: service.assignee,
          source: "App do hóspede"
        });
        state.requests.push({ label: service.label, status: "Pendente", time: "agora" });
        refresh();
        toast(`${service.label}: pedido enviado para a governança.`);
      })
    );

    $("#key-button").addEventListener("click", () => {
      if (keyRevoked()) {
        toast("A chave digital foi revogada pela recepção.");
        return;
      }
      if (state.guest?.status !== "in-house") {
        toast("A chave digital é liberada no check-in da recepção.");
        return;
      }
      const button = $("#key-button");
      const status = $("[data-key-status]");
      if (state.keyTimer) {
        clearInterval(state.keyTimer);
        state.keyTimer = null;
        button.classList.remove("is-open");
        button.textContent = "Abrir porta";
        status.textContent = "Ativa";
        return;
      }
      state.store.useDigitalKey();
      let seconds = 5;
      button.classList.add("is-open");
      button.textContent = "Porta aberta";
      status.textContent = `Expira em ${seconds}s`;
      toast(`Chave digital emitida para o quarto ${state.guest.room}. Expira em 5 segundos.`);
      state.keyTimer = setInterval(() => {
        seconds -= 1;
        if (seconds <= 0) {
          clearInterval(state.keyTimer);
          state.keyTimer = null;
          button.classList.remove("is-open");
          button.textContent = "Abrir porta";
          status.textContent = "Ativa";
          return;
        }
        status.textContent = `Expira em ${seconds}s`;
      }, 1000);
    });

    const qrDialog = $("#guest-qr-dialog");
    $("#key-qr-button").addEventListener("click", () => {
      setQr("#guest-qr", `GUEST|${state.guest?.code || ""}|${state.guest?.room || ""}`);
      qrDialog?.showModal();
    });
    $$("[data-close-guest-qr]").forEach((button) => button.addEventListener("click", () => qrDialog?.close()));
    qrDialog?.addEventListener("click", (event) => {
      if (event.target === qrDialog) qrDialog.close();
    });

    $("#precheckin-button").addEventListener("click", () => {
      const doc = $("#precheckin-doc").value.trim();
      if (doc.length < 5) {
        toast("Informe o documento para concluir o pré-check-in.");
        return;
      }
      state.store.preCheckIn(doc);
      refresh();
      toast("Pré-check-in concluído. A recepção já recebeu seus dados.");
    });

    $("#pay-button").addEventListener("click", () => {
      if (folioBalance() <= 0) return;
      state.store.payFolio();
      refresh();
      toast("Pix simulado confirmado. Saldo quitado na demonstração.");
    });

    $("#checkout-button").addEventListener("click", () => {
      if (state.reservation?.id) state.store.checkOut(state.reservation.id, { by: "App do hóspede" });
      $("#checkout-content").classList.add("hidden");
      $("#checkout-success").classList.remove("hidden");
      if (state.keyTimer) clearInterval(state.keyTimer);
      state.keyTimer = null;
      $("#key-button").classList.remove("is-open");
      refresh();
      toast("Check-out solicitado. Devolva a chave manual na recepção.");
    });

    $$("[data-app-tab]").forEach((button) =>
      button.addEventListener("click", () => switchTab(button.dataset.appTab))
    );
    $$("[data-go-tab]").forEach((button) =>
      button.addEventListener("click", () => switchTab(button.dataset.goTab))
    );

    const installButton = $("#install-app");
    let installPrompt = null;
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      installPrompt = event;
      if (installButton) installButton.hidden = false;
    });
    installButton?.addEventListener("click", async () => {
      if (!installPrompt) return;
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      installButton.hidden = true;
    });

    if (params.get("full") === "1") document.body.classList.add("is-fullscreen");

    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {
        /* sem service worker o app segue funcionando online */
      });
    }
  });
})();
