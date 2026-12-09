/* Central de solicitações: tudo passa pela recepção antes de virar chamado.
   Manutenção é solicitada e executada sem orçamento. */

(function () {
  "use strict";

  const { ready, escapeHTML, $, $$, toast } = window.Hospede;

  const state = {
    store: null,
    tenant: null,
    staffId: "",
    selected: "",
    filter: "pending",
    knownIds: null,
    sweepTimer: null
  };

  const STATUS = {
    nova: "Nova",
    "em-triagem": "Em triagem",
    chamado: "Chamado criado",
    manutencao: "Manutenção solicitada",
    resolvida: "Resolvida",
    duplicada: "Duplicada",
    cancelada: "Cancelada"
  };

  const PRIORITY = {
    normal: "Normal",
    alta: "Alta",
    crítica: "Crítica"
  };

  const timeBR = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(
      date
    );
  };

  const currentStaff = () =>
    (state.store?.state.staff || []).find((person) => person.id === state.staffId) ||
    (state.store?.state.staff || []).find((person) => person.role === "Recepção") ||
    null;

  const requests = () => state.store?.state.requests || [];

  const pendingRequests = () => requests().filter((request) => ["nova", "em-triagem"].includes(request.status));

  const filteredRequests = () => {
    const list = requests();
    if (state.filter === "pending") return list.filter((request) => ["nova", "em-triagem"].includes(request.status));
    if (state.filter === "resolved") {
      return list.filter((request) => ["resolvida", "duplicada", "cancelada"].includes(request.status));
    }
    if (state.filter === "all") return list;
    return list.filter((request) => request.status === state.filter);
  };

  const selectedRequest = () =>
    requests().find((request) => request.id === state.selected) || filteredRequests()[0] || null;

  const menuButton = () => document.querySelector('.pms-nav button[data-panel="requests"]');

  const renderBadge = () => {
    const badge = $("#requests-menu-badge");
    if (!badge) return;
    const count = pendingRequests().length;
    badge.textContent = String(count);
    badge.hidden = count === 0;
    menuButton()?.setAttribute(
      "aria-label",
      count ? `Solicitações, ${count} aguardando triagem` : "Solicitações"
    );
  };

  const sweepMenu = () => {
    const button = menuButton();
    if (!button) return;
    button.classList.remove("is-sweep");
    void button.offsetWidth;
    button.classList.add("is-sweep");
    clearTimeout(state.sweepTimer);
    state.sweepTimer = window.setTimeout(() => button.classList.remove("is-sweep"), 3200);
  };

  const renderFilters = () => {
    const host = $("#requests-filters");
    if (!host) return;
    const filters = [
      ["pending", "Aguardando"],
      ["all", "Todas"],
      ["chamado", "Chamados"],
      ["manutencao", "Manutenção"],
      ["resolved", "Resolvidas"]
    ];
    host.innerHTML = filters
      .map(
        ([value, label]) =>
          `<button type="button" class="room-filter" data-request-filter="${value}" aria-pressed="${
            state.filter === value
          }">${label}</button>`
      )
      .join("");
    $$("[data-request-filter]", host).forEach((button) =>
      button.addEventListener("click", () => {
        state.filter = button.dataset.requestFilter;
        render();
      })
    );
  };

  const renderList = () => {
    const host = $("#requests-list");
    if (!host) return;
    const list = filteredRequests();
    $("#requests-count").textContent = `${list.length} solicitação(ões)`;
    const staff = currentStaff();
    $("#requests-profile-note").textContent = staff
      ? `Triagem como ${staff.name} · ${staff.role}`
      : "Triagem da recepção";
    host.innerHTML =
      list
        .map(
          (request) => `<button type="button" class="ticket-row request-row${
            request.id === selectedRequest()?.id ? " is-selected" : ""
          }" data-request-row="${escapeHTML(request.id)}">
            <span class="ticket-row__code">${escapeHTML(request.id)}</span>
            <span class="ticket-row__body"><strong>${escapeHTML(request.title)}</strong><small>${escapeHTML(
              request.category || "Outros"
            )} · quarto ${escapeHTML(request.room)} · ${escapeHTML(request.guest || "Hóspede")}</small></span>
            <span class="ticket-row__side"><span class="ticket-priority" data-priority="${escapeHTML(
              request.priority
            )}">${escapeHTML(PRIORITY[request.priority] || request.priority)}</span><span class="ticket-status">${escapeHTML(
              STATUS[request.status] || request.status
            )}</span></span>
          </button>`
        )
        .join("") || `<p class="pms-empty">Nenhuma solicitação nesta visão.</p>`;
    $$("[data-request-row]", host).forEach((button) =>
      button.addEventListener("click", () => {
        state.selected = button.dataset.requestRow;
        render();
      })
    );
  };

  const renderDetail = () => {
    const host = $("#request-detail");
    if (!host) return;
    const request = selectedRequest();
    if (!request) {
      $("#request-detail-title").textContent = "Solicitação";
      $("#request-detail-code").textContent = "-";
      host.innerHTML = `<p class="pms-empty">Selecione uma solicitação.</p>`;
      return;
    }
    $("#request-detail-title").textContent = request.title;
    $("#request-detail-code").textContent = request.id;
    const history = (request.history || [])
      .map(
        (entry) =>
          `<div class="request-history__item"><span>${escapeHTML(timeBR(entry.at))}</span><strong>${escapeHTML(
            entry.action
          )}</strong><small>${escapeHTML(entry.by || "")}</small></div>`
      )
      .join("");
    const learnBlock =
      request.category === "Outros"
        ? `<div class="request-learn">
            <h3>Aprender com esta solicitação</h3>
            <p class="pms-empty">A recepção aprova a nova categoria. A Camila só entra se a categoria mudar orçamento, alçada ou regra legal.</p>
            <div class="request-learn__grid">
              <label class="field"><span>Nome da categoria</span><input class="input" id="learn-category-name" maxlength="50" placeholder="Ex.: Concierge · Adaptador"></label>
              <label class="field"><span>Equipe</span><select class="select" id="learn-category-team"><option value="recepcao">Recepção</option><option value="governanca">Governança</option><option value="manutencao">Manutenção</option></select></label>
              <label class="field"><span>SLA</span><input class="input" id="learn-category-sla" value="15 min" maxlength="20"></label>
              <button class="pms-btn pms-btn--primary" type="button" id="learn-category-approve">Aprovar categoria</button>
            </div>
          </div>`
        : "";
    const linkedTicket = request.ticketId
      ? `<div class="request-linked"><span>Chamado ${escapeHTML(request.ticketId)}</span><button class="pms-btn" type="button" id="open-request-ticket">Ver chamado</button></div>`
      : "";
    const closed = ["resolvida", "duplicada", "cancelada"].includes(request.status);
    const ticketTeam = request.assignedTeam === "recepcao" ? "recepcao" : "governanca";
    const ticketTeamLabel = ticketTeam === "recepcao" ? "recepção" : "governança";
    const ticketButton =
      request.assignedTeam === "manutencao"
        ? ""
        : `<button class="pms-btn" type="button" data-request-action="ticket" data-team="${ticketTeam}">Criar chamado de ${ticketTeamLabel}</button>`;
    host.innerHTML = `<div class="ticket-detail__body">
      <div class="request-summary">
        <span class="request-summary__category">${escapeHTML(request.category || "Outros")}</span>
        <strong>${escapeHTML(request.title)}</strong>
        <small>Quarto ${escapeHTML(request.room)} · ${escapeHTML(request.guest || "Hóspede")}</small>
      </div>
      <p class="ticket-description">${escapeHTML(request.description || "")}</p>
      <div class="ticket-meta">
        <div><span>Origem</span><span>${escapeHTML(request.source || "-")}</span></div>
        <div><span>Prioridade</span><span>${escapeHTML(PRIORITY[request.priority] || request.priority)}</span></div>
        <div><span>SLA</span><span>${escapeHTML(request.sla || "Sem SLA")}</span></div>
        <div><span>Equipe sugerida</span><span>${escapeHTML(request.assignedTeam || "Recepção")}</span></div>
        <div><span>Recebida</span><span>${escapeHTML(timeBR(request.createdAt))}</span></div>
        <div><span>Status</span><span>${escapeHTML(STATUS[request.status] || request.status)}</span></div>
      </div>
      <div class="request-sla-row">
        <label class="field"><span>Prazo / SLA</span><input class="input" id="request-sla" value="${escapeHTML(
          request.sla || ""
        )}" placeholder="Ex.: 15 min, 4h ou vazio para sem SLA"></label>
        <button class="pms-btn" type="button" id="save-request-sla">Salvar prazo</button>
      </div>
      ${request.resolution ? `<p class="request-resolution">${escapeHTML(request.resolution)}</p>` : ""}
      ${learnBlock}
      ${linkedTicket}
      <div class="request-history"><h3>Trilha da solicitação</h3>${history || `<p class="pms-empty">Sem eventos.</p>`}</div>
      ${
        closed
          ? ""
          : `<label class="field request-note"><span>Nota da triagem</span><textarea class="textarea" id="request-note" rows="2" maxlength="240" placeholder="O que a recepção decidiu?"></textarea></label>
            <div class="ticket-actions request-actions">
              <button class="pms-btn pms-btn--primary" type="button" data-request-action="resolve">Resolver na recepção</button>
              ${ticketButton}
              <button class="pms-btn" type="button" data-request-action="maintenance">Solicitar manutenção</button>
              <button class="pms-btn" type="button" data-request-action="duplicate">Duplicada</button>
              <button class="pms-btn" type="button" data-request-action="cancel">Cancelar</button>
            </div>`
      }
    </div>`;
    $("#save-request-sla")?.addEventListener("click", () => {
      const value = $("#request-sla")?.value || "";
      const result = state.store.updateRequestSla(request.id, value, currentStaff()?.name || "Recepção");
      if (!result) {
        toast("Não foi possível ajustar o prazo.");
        return;
      }
      state.selected = result.id;
      render();
      toast(result.sla ? `Prazo ajustado para ${result.sla}.` : "SLA desabilitado para esta solicitação.");
    });
    $("#learn-category-approve")?.addEventListener("click", () => {
      const name = $("#learn-category-name")?.value.trim() || "";
      const team = $("#learn-category-team")?.value || "recepcao";
      const sla = $("#learn-category-sla")?.value.trim() || "15 min";
      const category = state.store.addRequestCategory({
        name,
        team,
        sla,
        approvedBy: currentStaff()?.name || "Recepção"
      });
      if (!category) {
        toast("Informe uma categoria nova e única.");
        return;
      }
      const updated = state.store.assignRequestCategory(request.id, category.name, currentStaff()?.name || "Recepção");
      if (!updated) {
        toast("Categoria aprovada, mas não foi possível classificar a solicitação.");
        render();
        return;
      }
      state.selected = updated.id;
      render();
      toast(`Categoria "${category.name}" aprovada pela recepção.`);
    });
    $$("[data-request-action]", host).forEach((button) =>
      button.addEventListener("click", () => {
        const note = $("#request-note")?.value || "";
        const action = button.dataset.requestAction;
        const result = state.store.triageRequest(request.id, action, {
          note,
          team: button.dataset.team,
          by: currentStaff()?.name || "Recepção"
        });
        if (!result) {
          toast("Não foi possível concluir a triagem.");
          return;
        }
        state.selected = result.id;
        state.filter = "all";
        render();
        if (action === "maintenance") toast(`Manutenção solicitada para o quarto ${result.room}.`);
        else if (action === "ticket") toast(`Chamado criado para a solicitação ${result.id}.`);
        else if (action === "resolve") toast("Solicitação resolvida na recepção.");
        else if (action === "duplicate") toast("Solicitação marcada como duplicada.");
        else if (action === "cancel") toast("Solicitação cancelada.");
      })
    );
    $("#open-request-ticket")?.addEventListener("click", () => {
      document.dispatchEvent(new CustomEvent("hospede:select-ticket", { detail: { id: request.ticketId } }));
      window.HospedePms?.switchPanel("tickets");
    });
  };

  const renderCategoryOptions = () => {
    const select = $("#request-category-input");
    if (!select) return;
    const categories = state.store.state.requestCategories || [];
    select.innerHTML = categories
      .map((category) => `<option value="${escapeHTML(category.name)}">${escapeHTML(category.name)}</option>`)
      .join("");
  };

  const render = () => {
    if (!state.store) return;
    const currentIds = new Set(requests().map((request) => request.id));
    if (state.knownIds) {
      const hasNew = [...currentIds].some((id) => !state.knownIds.has(id));
      if (hasNew) sweepMenu();
    }
    state.knownIds = currentIds;
    renderBadge();
    renderCategoryOptions();
    renderFilters();
    renderList();
    renderDetail();
  };

  ready.then(({ tenant }) => {
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    let stored = "";
    try {
      stored = localStorage.getItem("hospede:demo:staff") || "";
    } catch (_error) {
      stored = "";
    }
    state.staffId = new URLSearchParams(location.search).get("staff") || stored || "staff-1";
    const staff = currentStaff();
    const role = staff?.role === "Diretoria" ? "diretoria" : staff?.role === "Recepção" ? "recepcao" : "";
    if (!["recepcao", "diretoria"].includes(role)) menuButton()?.setAttribute("hidden", "");
    state.store.subscribe(render);
    state.store.onStorage();
    window.HospedeRequests = {
      select(id) {
        state.selected = id;
        state.filter = "all";
        render();
      },
      refresh: render
    };

    $("#new-request")?.addEventListener("click", () => {
      const dialog = $("#request-dialog");
      if (!dialog) return;
      dialog.showModal();
      $("#request-room")?.focus();
    });
    $("#request-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      const request = state.store.createRequest({
        ...data,
        source: "Recepção",
        createdBy: currentStaff()?.name || "Recepção"
      });
      if (!request) {
        toast("Informe quarto e título da solicitação.");
        return;
      }
      form.reset();
      $("#request-dialog")?.close();
      state.selected = request.id;
      state.filter = "all";
      render();
      toast(`Solicitação ${request.id} registrada para a recepção.`);
    });
    $$("[data-close-request]").forEach((button) =>
      button.addEventListener("click", () => $("#request-dialog")?.close())
    );
    $("#request-dialog")?.addEventListener("click", (event) => {
      if (event.target === $("#request-dialog")) $("#request-dialog").close();
    });
    render();
  });
})();
