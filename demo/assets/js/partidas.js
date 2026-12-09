/* Partidas e vistorias: check-out, inspeção da recepção e liberação do quarto. */
(function () {
  "use strict";

  const { ready, escapeHTML, formatBRL, $, $$, toast } = window.Hospede;
  let store = null;
  let tenant = null;
  const state = { filter: "all", search: "", departureId: "" };

  const timeBR = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(date);
  };

  const dateBR = (value) => {
    const text = String(value || "");
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : text;
  };

  const phaseLabel = (room) => {
    if (room.phase === "checkout-inspection") return "Vistoria de check-out";
    if (room.phase === "final-inspection") return "Vistoria final";
    if (room.phase === "cleaning") return "Em limpeza";
    if (room.phase === "maintenance") return "Em manutenção";
    if (room.phase === "ready") return "Livre";
    return "Ocupado";
  };

  const taskForRoom = (roomNumber) =>
    (store?.state.tasks || []).find(
      (task) =>
        String(task.room) === String(roomNumber) &&
        task.status !== "Concluída" &&
        ["limpeza", "manutencao"].includes(task.kind)
    );

  const checkoutToday = (value) => {
    const text = String(value || "");
    return text === "12 dez" || text.startsWith("2026-12-12") || text.startsWith("12/12");
  };

  const departureReservations = () =>
    (store?.state.reservations || [])
      .filter((reservation) => ["in-house", "checkout-requested"].includes(reservation.status))
      .filter(
        (reservation) => reservation.status === "checkout-requested" || checkoutToday(reservation.checkout)
      )
      .sort((a, b) => String(a.arrivalTime || "").localeCompare(String(b.arrivalTime || "")));

  const inspectedRooms = () =>
    (store?.state.rooms || []).filter((room) => ["checkout-inspection", "final-inspection"].includes(room.phase));

  const turnoverRooms = () =>
    (store?.state.rooms || []).filter((room) => ["cleaning", "maintenance"].includes(room.phase));

  const statusChip = (reservation) =>
    reservation.status === "checkout-requested"
      ? `<span class="pms-status pms-status--warn">Solicitou pelo app</span>`
      : `<span class="pms-status pms-status--info">No hotel</span>`;

  const DEPARTURE_FILTERS = [
    ["all", "Todos"],
    ["inhouse", "No hotel"],
    ["requested", "Solicitou pelo app"],
    ["balance", "Com saldo"]
  ];

  const normalizeText = (value) =>
    String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();

  const departureMatchesFilter = (reservation, filter) => {
    if (filter === "inhouse") return reservation.status === "in-house";
    if (filter === "requested") return reservation.status === "checkout-requested";
    if (filter === "balance") return Number(reservation.balance) > 0;
    return true;
  };

  const departureMatches = (reservation) => {
    const query = normalizeText(state.search);
    if (query) {
      const haystack = normalizeText(
        `${reservation.guest.name} ${reservation.room} ${reservation.code} ${reservation.channel}`
      );
      if (!haystack.includes(query)) return false;
    }
    return departureMatchesFilter(reservation, state.filter);
  };

  const visibleDepartures = () => departureReservations().filter(departureMatches);

  const departureCounts = () =>
    DEPARTURE_FILTERS.reduce((result, [value]) => {
      result[value] =
        value === "all"
          ? departureReservations().length
          : departureReservations().filter((reservation) => departureMatchesFilter(reservation, value)).length;
      return result;
    }, {});

  const renderDepartureFilters = () => {
    const host = $("#departures-filters");
    if (!host) return;
    const counts = departureCounts();
    host.innerHTML = DEPARTURE_FILTERS.map(
      ([value, label]) =>
        `<button type="button" class="room-filter" data-departure-filter="${value}" aria-pressed="${
          state.filter === value
        }">${label}${counts[value] ? `<small>${counts[value]}</small>` : ""}</button>`
    ).join("");
    $$("[data-departure-filter]", host).forEach((button) =>
      button.addEventListener("click", () => {
        state.filter = button.dataset.departureFilter;
        renderDepartures();
      })
    );
  };

  const openCheckoutDialog = (reservation) => {
    const dialog = $("#checkout-dialog");
    if (!dialog || !reservation) return;
    state.departureId = reservation.id;
    $("#checkout-dialog-title").textContent = `Check-out · ${reservation.guest.name}`;
    const balance = Number(reservation.balance) || 0;
    $("#checkout-dialog-facts").innerHTML = `
      <div><dt>Quarto</dt><dd>${escapeHTML(reservation.room)}</dd></div>
      <div><dt>Hóspedes</dt><dd>${escapeHTML(String(reservation.pax))}</dd></div>
      <div><dt>Horário previsto</dt><dd>${escapeHTML(reservation.arrivalTime || "-")}</dd></div>
      <div><dt>Conta</dt><dd>${balance > 0 ? formatBRL(balance) : "Sem saldo"}</dd></div>`;
    const warning = $("#checkout-dialog-warning");
    warning.hidden = balance <= 0;
    warning.textContent =
      balance > 0
        ? `A conta tem ${formatBRL(balance)} em aberto. O check-out mantém o saldo no folio para cobrança posterior.`
        : "";
    $("#checkout-dialog-save").textContent = balance > 0 ? "Fazer check-out com saldo" : "Fazer check-out";
    if (!dialog.open) dialog.showModal();
  };

  const confirmCheckout = () => {
    const reservation = store?.state.reservations.find((item) => item.id === state.departureId);
    if (!reservation) return;
    const result = store.checkOut(reservation.id, { by: "Recepção" });
    if (!result) {
      toast("Não foi possível concluir o check-out.");
      return;
    }
    toast(
      reservation.balance > 0
        ? `${reservation.guest.name}: check-out registrado. Saldo de ${formatBRL(
            reservation.balance
          )} segue no folio.`
        : `${reservation.guest.name}: check-out concluído. Quarto em vistoria.`
    );
    $("#checkout-dialog")?.close();
    state.departureId = "";
    renderAll();
  };

  const renderDepartures = () => {
    const host = $("#departures-list");
    if (!host) return;
    const departures = visibleDepartures();
    $("#departures-total").textContent =
      departures.length === departureReservations().length
        ? `${departures.length} previstas`
        : `${departures.length} de ${departureReservations().length}`;
    const rows = departures
      .map(
        (reservation) => `<div class="pms-row pms-row--departure">
          <div><strong>${escapeHTML(reservation.guest.name)}</strong><small>quarto ${escapeHTML(
            reservation.room
          )} • ${reservation.pax} hóspede(s)</small></div>
          <div><strong>${escapeHTML(reservation.arrivalTime || "-")}</strong><small>horário previsto</small></div>
          <div><strong>${reservation.balance > 0 ? formatBRL(reservation.balance) : "Sem saldo"}</strong><small>${
            reservation.balance > 0 ? "em aberto" : "conta quitada"
          }</small></div>
          <div>${statusChip(reservation)}</div>
          <div class="pms-row__actions"><button class="pms-btn pms-btn--primary" type="button" data-departure="${escapeHTML(
            reservation.id
          )}">Fazer check-out</button></div>
        </div>`
      )
      .join("");
    const groups = (store.state.groups || [])
      .filter((group) => group.status === "No hotel")
      .map(
        (group) => `<div class="departure-group"><span><strong>${escapeHTML(
          group.name
        )}</strong><small>${group.rooms} quartos • ${group.pax} hóspedes • check-out ${escapeHTML(
          dateBR(group.checkout)
        )}</small></span><span class="pms-status pms-status--ok">No hotel</span></div>`
      )
      .join("");
    host.innerHTML =
      (rows || `<p class="pms-empty">Nenhuma partida para este filtro.</p>`) +
      (groups ? `<div class="departure-groups"><p class="pms-empty">Grupos no hotel</p>${groups}</div>` : "");
    renderDepartureFilters();
    $$("[data-departure]", host).forEach((button) =>
      button.addEventListener("click", () => {
        const reservation = store.state.reservations.find((item) => item.id === button.dataset.departure);
        if (reservation) openCheckoutDialog(reservation);
      })
    );
  };

  const inspectionActions = (room) =>
    room.phase === "final-inspection"
      ? `<button class="pms-btn pms-btn--primary" type="button" data-inspect="approved" data-room="${escapeHTML(
          room.number
        )}">Aprovar</button><button class="pms-btn" type="button" data-inspect="cleaning" data-room="${escapeHTML(
          room.number
        )}">Reprovar limpeza</button><button class="pms-btn" type="button" data-inspect="maintenance" data-room="${escapeHTML(
          room.number
        )}">Manutenção</button>`
      : `<button class="pms-btn pms-btn--primary" type="button" data-inspect="cleaning" data-room="${escapeHTML(
          room.number
        )}">Liberar limpeza</button><button class="pms-btn" type="button" data-inspect="maintenance" data-room="${escapeHTML(
          room.number
        )}">Manutenção</button>`;

  const renderInspections = () => {
    const host = $("#inspections-list");
    if (!host) return;
    const rooms = inspectedRooms();
    $("#inspections-count").textContent = `${rooms.length} pendentes`;
    host.innerHTML =
      rooms
        .map(
          (room) => `<div class="pms-row pms-row--inspection">
            <div><strong>${escapeHTML(room.number)}</strong><small>${escapeHTML(room.type)}</small></div>
            <div class="pms-task"><strong>${escapeHTML(phaseLabel(room))}</strong><small>${
              room.lastCheckout
                ? `saída ${escapeHTML(timeBR(room.lastCheckout.at))} · ${escapeHTML(room.lastCheckout.guest)}`
                : "aguardando vistoria"
            }</small></div>
            <div class="pms-row__actions">${inspectionActions(room)}</div>
          </div>`
        )
        .join("") || `<p class="pms-empty">Nenhuma vistoria pendente.</p>`;
    $$("[data-inspect]", host).forEach((button) =>
      button.addEventListener("click", () => {
        const room = store.state.rooms.find((item) => String(item.number) === String(button.dataset.room));
        if (!room) return;
        const result = button.dataset.inspect;
        store.inspectRoom(room.number, result, "Vistoria registrada pela recepção", "Recepção");
        toast(
          result === "approved"
            ? `Quarto ${room.number} liberado para venda.`
            : result === "cleaning"
              ? `Quarto ${room.number} enviado para limpeza.`
              : `Quarto ${room.number} enviado para manutenção.`
        );
        renderAll();
      })
    );
  };

  const renderTurnover = () => {
    const host = $("#turnover-list");
    if (!host) return;
    const rooms = turnoverRooms();
    $("#turnover-count").textContent = `${rooms.length} em andamento`;
    host.innerHTML =
      rooms
        .map((room) => {
          const task = taskForRoom(room.number);
          return `<div class="pms-row pms-row--turnover">
            <div><strong>${escapeHTML(room.number)}</strong><small>${escapeHTML(room.type)}</small></div>
            <div class="pms-task"><strong>${escapeHTML(phaseLabel(room))}</strong><small>${
              task ? `${escapeHTML(task.task)} · ${escapeHTML(task.assignee || "Equipe")}` : "aguardando designação"
            }</small></div>
            <div class="pms-row__actions"><a class="pms-btn" href="equipe.html?tenant=${encodeURIComponent(
              tenant.slug
            )}">Abrir app da equipe</a></div>
          </div>`;
        })
        .join("") || `<p class="pms-empty">Nenhum quarto em limpeza ou manutenção.</p>`;
  };

  const renderAll = () => {
    if (!store) return;
    renderDepartures();
    renderInspections();
    renderTurnover();
  };

  ready.then(({ tenant: currentTenant }) => {
    tenant = currentTenant;
    store = window.HospedeStore.use(tenant);
    $$("[data-close-checkout]").forEach((button) =>
      button.addEventListener("click", () => $("#checkout-dialog")?.close())
    );
    $("#checkout-dialog-save")?.addEventListener("click", confirmCheckout);
    $("#checkout-dialog")?.addEventListener("click", (event) => {
      if (event.target === $("#checkout-dialog")) $("#checkout-dialog").close();
    });
    $("#checkout-dialog")?.addEventListener("close", () => {
      state.departureId = "";
    });

    $("#departures-search")?.addEventListener("input", (event) => {
      state.search = event.target.value;
      renderDepartures();
    });
    store.subscribe(renderAll);
    store.onStorage();
    renderAll();
  });
})();
