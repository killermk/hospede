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
    { id: "towels", label: "Toalhas extras", text: "Enviar ao quarto", icon: "T", kind: "governanca", category: "Enxoval", team: "governanca", assignee: "Bia", options: ["2 toalhas", "4 toalhas", "6 toalhas"] },
    { id: "clean", label: "Limpeza", text: "Arrumar o quarto", icon: "L", kind: "limpeza", category: "Governança", team: "governanca", assignee: "Bia", options: ["Arrumação", "Limpeza completa", "Troca de roupa"] },
    { id: "maint", label: "Manutenção", text: "Algo precisa de conserto", icon: "M", kind: "manutencao", category: "Manutenção", team: "manutencao", assignee: "Tiago", options: ["Ar-condicionado", "Água ou banheiro", "Fechadura ou porta", "TV ou energia", "Frigobar", "Vidraçaria", "Outros"] },
    { id: "food", label: "Room service", text: "Pedir algo do menu", icon: "R", kind: "governanca", category: "Alimentação", team: "recepcao", assignee: "Ana", options: ["Almoço", "Jantar", "Lanche"] },
    { id: "breakfast", label: "Café no quarto", text: "Servir pela manhã", icon: "C", kind: "governanca", category: "Alimentação", team: "recepcao", assignee: "Ana", options: ["7h", "8h", "9h"] },
    { id: "late", label: "Late check-out", text: "Saída mais tarde", icon: "L", kind: "governanca", category: "Recepção", team: "recepcao", assignee: "Ana", options: ["13h", "14h", "15h"] }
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
    if (state.guest.status === "checked-out") return "Expirada no check-out";
    if (keyRevoked()) return "Revogada pela recepção";
    if (["in-house", "checkout-requested"].includes(state.guest.status)) return "Ativa";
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
    const reservationStatus = state.reservation?.status;
    const statusLabel =
      reservationStatus === "checked-out"
        ? "Check-out realizado"
        : reservationStatus === "checkout-requested"
          ? "Check-out solicitado"
          : reservationStatus === "confirmed"
            ? "Pré-check-in pendente"
            : reservationStatus === "pre-checkin"
              ? "Pré-check-in concluído"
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
    const active = ["in-house", "checkout-requested"].includes(guest?.status) && !revoked;
    const button = $("#key-button");
    const status = $("[data-key-status]");
    const manual = $("[data-manual-key-status]");
    if (status) status.textContent = keyStatusLabel();
    if (manual) {
      manual.textContent =
        guest?.status === "confirmed" || guest?.status === "pre-checkin"
          ? "Na recepção · retire no check-in"
          : manualLabel(key);
    }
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

  const shortTime = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "agora";
    return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(date);
  };

  const guestPreferences = () => {
    const preferences = state.tenant?.preferences || {};
    const tracking = Boolean(preferences.guestTracking);
    return {
      tracking,
      notifications: tracking && Boolean(preferences.guestNotifications)
    };
  };

  const normalizeRequestLabel = (value) =>
    String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const friendlyHistoryText = (action) => {
    const text = String(action || "").trim();
    if (!text) return "";
    if (/chamado.*criad|criad[oa] para/i.test(text)) return "A recepção encaminhou seu pedido para a equipe.";
    if (/manuten/i.test(text)) return "A manutenção foi acionada.";
    if (/categoria/i.test(text)) return "Seu pedido foi classificado pela recepção.";
    if (/resolvid/i.test(text)) return "Seu pedido foi resolvido.";
    if (/cancelad/i.test(text)) return "Seu pedido foi cancelado.";
    if (/duplicad/i.test(text)) return "Seu pedido foi marcado como duplicado.";
    if (/recebid/i.test(text)) return "Pedido recebido pela recepção.";
    return text;
  };

  const renderRequestSteps = (steps) => {
    if (!steps || !steps.length) return "";
    return `<details class="app-request-steps"><summary>Ver andamento</summary><ol>${steps
      .map(
        (step) =>
          `<li><span>${escapeHTML(step.text)}</span><time>${escapeHTML(shortTime(step.at))}</time></li>`
      )
      .join("")}</ol></details>`;
  };

  const renderRequests = () => {
    const prefs = guestPreferences();
    const requestStatus = {
      nova: "Aguardando recepção",
      "em-triagem": "Em triagem",
      chamado: "Chamado criado",
      manutencao: "Manutenção solicitada",
      resolvida: "Resolvida",
      duplicada: "Duplicada",
      cancelada: "Cancelada"
    };
    const closedStatuses = ["resolvida", "duplicada", "cancelada"];
    const rawRequests = state.store
      ? state.store.state.requests.filter(
          (request) => String(request.room) === String(state.guest?.room)
        )
      : [];
    const requestIds = new Set(rawRequests.map((request) => request.id));
    const requestsByLabel = new Map();
    rawRequests.forEach((request) => {
      const key = normalizeRequestLabel(request.title);
      if (!requestsByLabel.has(key)) requestsByLabel.set(key, []);
      requestsByLabel.get(key).push(request);
    });
    const linkedRequestId = (ticket) => {
      if (ticket.requestId && requestIds.has(ticket.requestId)) return ticket.requestId;
      if (!String(ticket.source || "").includes("App do hóspede")) return "";
      const matches = requestsByLabel.get(normalizeRequestLabel(ticket.title)) || [];
      return matches.length === 1 ? matches[0].id : "";
    };
    const tickets = state.store
      ? state.store.state.engineering.tickets.filter(
          (ticket) =>
            String(ticket.room) === String(state.guest?.room) &&
            (String(ticket.source || "").includes("App do hóspede") || requestIds.has(ticket.requestId))
        )
      : [];
    const ticketsByRequestId = new Map(
      tickets.map((ticket) => [linkedRequestId(ticket), ticket]).filter(([id]) => id)
    );
    const statusLabel = {
      open: "Aberto",
      "in-progress": "Em andamento",
      "waiting-guest": "Aguardando você",
      resolved: "Resolvido",
      done: "Concluído",
      closed: "Fechado"
    };
    const ticketClosed = ["resolved", "done", "closed"];
    const stepsForRequest = (request, linked) => {
      const steps = (request.history || []).map((entry) => {
        const by = String(entry.by || "");
        const byGuest = by && (by === request.guest || by === state.guest?.name);
        return {
          at: entry.at,
          text: byGuest ? "Pedido enviado por você." : friendlyHistoryText(entry.action)
        };
      });
      (linked?.messages || []).forEach((message) => {
        if (!message.text) return;
        steps.push({
          at: message.at,
          text: message.from === "guest" ? `Você: ${message.text}` : `Recepção: ${message.text}`
        });
      });
      const unique = steps
        .filter((step) => step.at && step.text)
        .filter(
          (step, index, list) =>
            list.findIndex((other) => other.at === step.at && other.text === step.text) === index
        )
        .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
      if (!unique.length && request.createdAt) {
        unique.push({ at: request.createdAt, text: "Pedido recebido pela recepção." });
      }
      return unique;
    };
    const storeRequests = rawRequests.map((request) => {
      const linked = ticketsByRequestId.get(request.id);
      const lastStaff = [...(linked?.messages || [])].reverse().find((message) => message.from !== "guest");
      const closed = linked ? ticketClosed.includes(linked.status) : closedStatuses.includes(request.status);
      const linkedStatus =
        linked && ["in-progress", "waiting-guest", "resolved", "done", "closed"].includes(linked.status)
          ? statusLabel[linked.status]
          : requestStatus[request.status] || statusLabel[linked?.status] || linked?.status;
      return {
        label: request.title,
        status:
          prefs.tracking || closed
            ? linkedStatus || requestStatus[request.status] || request.status
            : "Recebida",
        time: request.createdAt,
        reply: prefs.tracking ? lastStaff?.text || "" : "",
        steps: prefs.tracking ? stepsForRequest(request, linked) : []
      };
    });
    const storeTasks = state.store
      ? state.store.state.tasks
          .filter((task) => String(task.room) === String(state.guest?.room) && task.source === "App do hóspede")
          .map((task) => ({
            label: task.task,
            status: prefs.tracking || task.status === "Concluída" ? task.status : "Recebida",
            time: task.createdAt,
            steps: []
          }))
      : [];
    const ticketRows = tickets
      .filter((ticket) => !linkedRequestId(ticket))
      .map((ticket) => {
        const lastStaff = [...(ticket.messages || [])].reverse().find((message) => message.from !== "guest");
        return {
          label: ticket.title,
          status:
            prefs.tracking || ticketClosed.includes(ticket.status)
              ? statusLabel[ticket.status] || ticket.status
              : "Recebida",
          time: ticket.openedAt,
          reply: prefs.tracking ? lastStaff?.text || "" : "",
          steps: prefs.tracking
            ? (ticket.messages || [])
                .filter((message) => message.text)
                .map((message) => ({
                  at: message.at,
                  text: message.from === "guest" ? `Você: ${message.text}` : `Recepção: ${message.text}`
                }))
            : []
        };
      });
    const knownLabels = new Set(
      [...storeRequests, ...ticketRows].map((item) => normalizeRequestLabel(item.label))
    );
    const legacyRequests = state.requests
      .filter((request) => !knownLabels.has(normalizeRequestLabel(request.label)))
      .map((request) => ({
        ...request,
        status: prefs.tracking ? request.status : "Recebida",
        steps: []
      }));
    const all = [...storeRequests, ...ticketRows, ...legacyRequests, ...storeTasks].filter(
      (item, index, list) =>
        list.findIndex(
          (other) =>
            normalizeRequestLabel(other.label) === normalizeRequestLabel(item.label) &&
            other.time === item.time
        ) === index
    );
    const list = all
      .map((request) => {
        const reply = prefs.tracking && request.reply ? ` · ${request.reply}` : "";
        return `<div class="app-list__row app-request-row"><div class="app-request-main"><strong>${escapeHTML(
          request.label
        )}</strong><small>${escapeHTML(request.status)}${escapeHTML(reply)}</small>${renderRequestSteps(
          request.steps
        )}</div><span class="app-request-time">${escapeHTML(shortTime(request.time))}</span></div>`;
      })
      .join("");
    $("#requests-list").innerHTML = list || `<p class="app-note">Nenhum pedido em andamento.</p>`;
    $("#services-list").innerHTML = list || `<p class="app-note">Nenhum pedido nesta estadia.</p>`;
    const count = all.filter(
      (request) =>
        !["Concluída", "Concluído", "Resolvido", "Fechado", "Resolvida", "Cancelada", "Duplicada"].includes(
          request.status
        )
    ).length;
    $("#requests-count").textContent = count
      ? prefs.tracking
        ? `${count} em rota`
        : `${count} pedido${count === 1 ? "" : "s"}`
      : "Nenhum pedido";
    $("#services-count").textContent = String(all.length);

    const prefNote = prefs.tracking
      ? prefs.notifications
        ? "O hotel mantém o acompanhamento e os avisos no app ligados."
        : "O hotel mantém o acompanhamento ligado. Os avisos no app estão desligados."
      : "O hotel mantém o acompanhamento no app desligado. Fale com a recepção para saber o andamento.";
    [$("#requests-pref-note"), $("#services-pref-note")].forEach((host) => {
      if (host) host.textContent = prefNote;
    });

    const alerts = [];
    if (prefs.notifications) {
      rawRequests.forEach((request) => {
        (request.history || []).forEach((entry) => {
          const by = String(entry.by || "");
          if (!by || by === request.guest || by === state.guest?.name) return;
          const text = friendlyHistoryText(entry.action);
          if (!text) return;
          alerts.push({ label: request.title, text, time: entry.at });
        });
      });
      tickets.forEach((ticket) => {
        (ticket.messages || []).forEach((message) => {
          if (message.from === "guest" || !message.text) return;
          alerts.push({ label: ticket.title, text: message.text, time: message.at });
        });
      });
    }
    const recentAlerts = alerts
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .filter(
        (item, index, list) =>
          list.findIndex((other) => other.label === item.label && other.text === item.text) === index
      )
      .slice(0, 4);
    const alertsCard = $("#guest-alerts-card");
    if (alertsCard) alertsCard.hidden = !prefs.notifications;
    const alertsCount = $("#guest-alerts-count");
    if (alertsCount) {
      alertsCount.textContent = recentAlerts.length
        ? `${recentAlerts.length} aviso${recentAlerts.length === 1 ? "" : "s"}`
        : "0";
    }
    const alertsHost = $("#guest-alerts");
    if (alertsHost) {
      alertsHost.innerHTML = recentAlerts.length
        ? recentAlerts
            .map(
              (item) =>
                `<div class="app-list__row"><span><strong>${escapeHTML(item.label)}</strong><small>${escapeHTML(
                  item.text
                )}</small></span><span>${escapeHTML(shortTime(item.time))}</span></div>`
            )
            .join("")
        : `<p class="app-note">Nenhum aviso novo. A recepção avisa por aqui quando atualizar um pedido.</p>`;
    }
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

  const renderCheckoutState = () => {
    const status = state.reservation?.status;
    const requested = ["checkout-requested", "checked-out"].includes(status);
    $("#checkout-content")?.classList.toggle("hidden", requested);
    $("#checkout-success")?.classList.toggle("hidden", !requested);
    if (!requested) return;
    const title = $("#checkout-success h2");
    const copy = $("#checkout-success p");
    if (status === "checked-out") {
      if (title) title.textContent = "Check-out concluído.";
      if (copy) {
        copy.textContent =
          "A recepção concluiu o check-out e fez a vistoria. A chave digital expirou e a conta simulada fica disponível nesta demonstração.";
      }
    } else {
      if (title) title.textContent = "Check-out solicitado.";
      if (copy) {
        copy.textContent =
          "Sua solicitação foi enviada à recepção. A chave digital continua ativa até a confirmação. A recepção faz a vistoria e o quarto só é liberado após a aprovação final.";
      }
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
    renderCheckoutState();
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
        if (!service || !state.guest?.room) return;
        const dialog = $("#service-dialog");
        const select = $("#service-detail");
        if (!dialog || !select) return;
        dialog.dataset.service = service.id;
        $("#service-dialog-title").textContent = service.label;
        select.innerHTML = (service.options || ["Outros"])
          .map((option) => `<option value="${escapeHTML(option)}">${escapeHTML(option)}</option>`)
          .join("");
        const notes = $("#service-notes");
        if (notes) notes.value = "";
        dialog.showModal();
        select.focus();
      })
    );

    $("#custom-request-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = $("#custom-request-text");
      const text = String(input?.value || "").trim();
      if (!text) {
        input?.setAttribute("aria-invalid", "true");
        input?.focus();
        toast("Escreva o que você precisa antes de enviar.");
        return;
      }
      if (!state.guest?.room) {
        toast("Abra uma reserva para enviar uma solicitação.");
        return;
      }
      input?.removeAttribute("aria-invalid");
      state.store.createRequest({
        room: state.guest.room,
        guest: state.guest.name,
        reservationId: state.guest.reservationId,
        category: "Outros",
        subcategory: "Outros",
        title: text.slice(0, 60),
        description: text,
        source: "App do hóspede",
        priority: "normal",
        sla: "15 min",
        assignedTeam: "recepcao",
        createdBy: state.guest.name
      });
      if (input) input.value = "";
      refresh();
      toast("Solicitação enviada para a recepção.");
    });

    $("#service-dialog-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const dialog = $("#service-dialog");
      const service = services.find((item) => item.id === dialog?.dataset.service);
      if (!service || !state.guest?.room) return;
      const detail = $("#service-detail")?.value || "Outros";
      const notes = String($("#service-notes")?.value || "").trim();
      state.store.createRequest({
        room: state.guest.room,
        guest: state.guest.name,
        reservationId: state.guest.reservationId,
        category: service.category,
        subcategory: detail,
        title: `${service.label} · ${detail}`,
        description: notes || `${service.label}: ${detail}`,
        source: "App do hóspede",
        priority: service.kind === "manutencao" ? "alta" : "normal",
        sla: service.kind === "manutencao" ? "4h" : "15 min",
        assignedTeam: service.team,
        createdBy: state.guest.name
      });
      dialog.close();
      refresh();
      toast(`${service.label}: solicitação enviada para a recepção.`);
    });
    $$("[data-close-service]").forEach((button) =>
      button.addEventListener("click", () => $("#service-dialog")?.close())
    );
    $("#service-dialog")?.addEventListener("click", (event) => {
      if (event.target === $("#service-dialog")) $("#service-dialog").close();
    });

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
      const input = $("#precheckin-doc");
      const doc = input.value.trim();
      const digits = doc.replace(/\D/g, "");
      const valid = digits.length === 11 || /^[A-Za-z0-9]{6,20}$/.test(doc);
      if (!valid) {
        input.setAttribute("aria-invalid", "true");
        input.focus();
        toast("Informe um CPF de 11 dígitos ou um documento de 6 a 20 caracteres.");
        return;
      }
      input.removeAttribute("aria-invalid");
      state.store.preCheckIn(doc);
      refresh();
      toast("Pré-check-in concluído. A recepção já recebeu seus dados.");
    });
    $("#precheckin-doc").addEventListener("input", (event) => {
      event.target.removeAttribute("aria-invalid");
    });

    $("#pay-button").addEventListener("click", () => {
      if (folioBalance() <= 0) return;
      state.store.payFolio();
      refresh();
      toast("Pix simulado confirmado. Saldo quitado na demonstração.");
    });

    $("#checkout-button").addEventListener("click", () => {
      if (!state.reservation?.id || state.reservation.status !== "in-house") return;
      const balance = folioBalance();
      const warning = $("#checkout-confirm-warning");
      if (warning) {
        warning.hidden = balance <= 0;
        warning.textContent =
          balance > 0
            ? `Sua conta tem ${formatBRL(balance)} em aberto. A recepção pode manter o saldo no folio.`
            : "";
      }
      const confirm = $("#checkout-confirm");
      if (confirm) {
        confirm.textContent = balance > 0 ? "Solicitar com saldo em aberto" : "Solicitar check-out";
      }
      $("#checkout-confirm-dialog")?.showModal();
    });
    $("#checkout-confirm")?.addEventListener("click", () => {
      if (!state.reservation?.id) return;
      const requested = state.store.requestCheckout(state.reservation.id);
      if (!requested) {
        toast("Não foi possível solicitar o check-out.");
        return;
      }
      $("#checkout-confirm-dialog")?.close();
      refresh();
      toast("Check-out solicitado. A recepção vai confirmar.");
    });
    $$("[data-close-checkout]").forEach((button) =>
      button.addEventListener("click", () => $("#checkout-confirm-dialog")?.close())
    );
    $("#checkout-confirm-dialog")?.addEventListener("click", (event) => {
      if (event.target === $("#checkout-confirm-dialog")) $("#checkout-confirm-dialog").close();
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
