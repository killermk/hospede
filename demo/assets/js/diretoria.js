/* Diretoria do Grupo Consagrado. */

(function () {
  "use strict";

  const { ready, escapeHTML, formatBRL, $, $$, toast } = window.Hospede;

  const state = {
    store: null,
    tenant: null
  };

  const allowed = window.Hospede.role === "diretoria";
  const gate = $("#dir-gate");
  const dashboard = $("#dir-dashboard");
  if (gate) gate.hidden = allowed;
  if (dashboard) dashboard.hidden = !allowed;
  if (!allowed) return;

  const occupancy = () => {
    const rooms = state.store.state.rooms;
    const occupied = rooms.filter((room) => room.status === "ocupado").length;
    return rooms.length ? Math.round((occupied / rooms.length) * 100) : 0;
  };

  const renderStats = () => {
    const rooms = state.store.state.rooms;
    const occupied = rooms.filter((room) => room.status === "ocupado").length;
    const adr = state.tenant.pms?.adr || 318;
    const revenue = occupied * adr * 30;
    const groups = state.store.state.groups.filter((group) => group.status !== "Solicitação");
    const pax = groups.reduce((sum, group) => sum + Number(group.pax || 0), 0);
    const keys = state.store.keyStats();
    const eng = state.store.state.engineering;
    $("#dir-stats").innerHTML = [
      ["Ocupação", `${occupancy()}%`, `${occupied} de ${rooms.length} quartos`],
      ["Receita do mês", formatBRL(revenue), `ADR ${formatBRL(adr)}`],
      ["Romarias hoje", `${groups.length}`, `${pax} peregrinos`],
      ["Manutenção aprovada", formatBRL(eng.committed), "FC Engenharia"],
      ["Chaves em atraso", `${keys.overdue}`, keys.overdue ? "recepção precisa agir" : "quadro em dia"]
    ]
      .map(
        ([label, value, detail], index) =>
          `<div class="dir-stat${index === 4 && keys.overdue ? " is-alert" : ""}"><strong>${value}</strong><span>${label}</span><small>${detail}</small></div>`
      )
      .join("");
  };

  const renderApprovals = () => {
    const quotes = state.store.state.engineering.quotes.filter((quote) => quote.status === "received");
    const leads = state.store.state.groups.filter((group) => group.status === "Solicitação");
    const cards = [
      ...quotes.map((quote) => {
        const ticket = state.store.state.engineering.tickets.find((item) => item.id === quote.ticketId);
        return `<div class="approval"><div><strong>${escapeHTML(quote.supplier)} · ${escapeHTML(
          ticket?.title || quote.ticketId
        )}</strong><span>${escapeHTML(ticket?.area || "")} · ${escapeHTML(quote.leadTime || "prazo a confirmar")}</span><span class="approval__amount">${formatBRL(
          quote.total
        )}</span></div><div class="approval__actions"><button class="pms-btn pms-btn--primary" type="button" data-approve-quote="${escapeHTML(
          quote.id
        )}">Aprovar</button><a class="pms-btn" href="manutencao.html?tenant=consagrado">Ver</a></div></div>`;
      }),
      ...leads.map(
        (group) => `<div class="approval"><div><strong>${escapeHTML(group.name)}</strong><span>${escapeHTML(
          group.city
        )} · ${Number(group.pax) || 0} pessoas · ${Number(group.rooms) || 0} quartos</span><span class="approval__amount">${escapeHTML(
          group.requestedDate || "data a confirmar"
        )}</span></div><div class="approval__actions"><button class="pms-btn pms-btn--primary" type="button" data-approve-lead="${escapeHTML(
          group.id
        )}">Registrar pré-reserva</button><a class="pms-btn" href="romarias.html?tenant=consagrado">Ver</a></div></div>`
      )
    ];
    $("#approvals-count").textContent = `${cards.length} pendentes`;
    $("#approvals").innerHTML =
      cards.join("") || `<p class="eng-hint">Nada pendente. As compras e propostas do dia estão em dia.</p>`;
    $$("[data-approve-quote]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.approveQuote(button.dataset.approveQuote);
        renderAll();
        toast("Compra aprovada. A ordem foi criada para a FC Engenharia.");
      })
    );
    $$("[data-approve-lead]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.confirmGroupLead(button.dataset.approveLead);
        renderAll();
        toast("Pré-reserva registrada na demonstração. Nada foi enviado.");
      })
    );
  };

  const renderDay = () => {
    const events = [...state.store.state.events]
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 8);
    $("#day-count").textContent = `${events.length} movimentos`;
    $("#day-events").innerHTML = events
      .map((event) => {
        const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(event.at));
        return `<div class="dir-event"><span class="dir-event__time">${time}</span><span class="dir-event__module">${escapeHTML(
          state.store.moduleLabel(event.module)
        )}</span><span class="dir-event__body"><strong>${escapeHTML(event.title)}</strong><small>${escapeHTML(
          event.detail
        )}</small></span></div>`;
      })
      .join("");
  };

  const renderOccupancy = () => {
    const rates = state.tenant.pms?.rates || [];
    $("#occupancy-chart").innerHTML = rates
      .map(
        (rate) =>
          `<div class="occupancy-bar${rate.occupancy >= 90 ? " is-hot" : ""}"><div class="occupancy-bar__track"><div class="occupancy-bar__fill" style="height:${rate.occupancy}%"></div></div><strong>${rate.occupancy}%</strong><span>${escapeHTML(
            rate.weekday
          )}<br>${escapeHTML(rate.date)}</span></div>`
      )
      .join("");
  };

  const renderGroupSummary = () => {
    const rooms = state.store.state.rooms;
    const occupied = rooms.filter((room) => room.status === "ocupado").length;
    const adr = state.tenant.pms?.adr || 318;
    const revenue = occupied * adr * 30;
    const eng = state.store.state.engineering;
    const groups = state.store.state.groups.filter((group) => group.status !== "Solicitação");
    const groupRooms = groups.reduce((sum, group) => sum + Number(group.rooms || 0), 0);
    $("#group-summary").innerHTML = `<div class="group-line"><span><strong>Hotel Consagrado</strong><br>receita do mês</span><b>${formatBRL(
      revenue
    )}</b></div><div class="group-line"><span><strong>FC Engenharia</strong><br>manutenção aprovada</span><b>${formatBRL(
      eng.committed
    )}</b></div><div class="group-line"><span><strong>Romarias</strong><br>quartos bloqueados</span><b>${groupRooms}</b></div><div class="group-line"><span><strong>Chaves</strong><br>digitais ativas</span><b>${
      state.store.keyStats().digital
    }</b></div><div class="group-note">A diretoria vê o mesmo dado da recepção, da governança e da FC Engenharia. Aprovar uma compra aqui já cria a ordem de serviço e libera o quarto quando o reparo termina.</div>`;
  };

  const renderLimits = () => {
    const limits = state.store.approvalLimits();
    $("#approval-limits").innerHTML =
      limits
        .map(
          (limit) => `<div class="limit-row">
            <div><strong>${escapeHTML(limit.label)}</strong><span>${escapeHTML(limit.approver)}</span><small>${escapeHTML(
              limit.note || ""
            )}</small></div>
            <div class="limit-row__value"><b>${limit.limit > 0 ? formatBRL(limit.limit) : "Sem limite"}</b><span>por compra</span></div>
            <div class="limit-row__actions">
              <button class="pms-btn" type="button" data-edit-limit="${escapeHTML(limit.id)}">Editar</button>
              <button class="pms-btn" type="button" data-remove-limit="${escapeHTML(limit.id)}">Excluir</button>
            </div>
          </div>`
        )
        .join("") || `<p class="small">Nenhuma alçada cadastrada.</p>`;
  };

  const openLimitDialog = (limit = null) => {
    const form = $("#limit-form");
    form.reset();
    form.dataset.limitId = limit?.id || "";
    $("#limit-title").textContent = limit ? "Editar alçada" : "Nova alçada";
    if (limit) {
      form.elements.label.value = limit.label || "";
      form.elements.limit.value = limit.limit || 0;
      form.elements.approver.value = limit.approver || "";
      form.elements.note.value = limit.note || "";
    }
    $("#limit-dialog").showModal();
    form.elements.label.focus();
  };

  const renderAll = () => {
    renderStats();
    renderApprovals();
    renderDay();
    renderOccupancy();
    renderGroupSummary();
    renderLimits();
  };

  ready.then(({ tenant }) => {
    if (window.Hospede.requireConsagrado(tenant, "Diretoria")) return;
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    renderAll();
    requestAnimationFrame(() => {
      window.Hospede.animateNumbers($$("#dir-stats .dir-stat strong, #group-summary .group-line b"));
      window.Hospede.animateBars($$("#occupancy-chart .occupancy-bar__fill"), "height", 700, 45);
    });
    $("#new-limit").addEventListener("click", () => openLimitDialog());
    $$("[data-close-limit]").forEach((button) =>
      button.addEventListener("click", () => $("#limit-dialog").close())
    );
    $("#limit-dialog").addEventListener("click", (event) => {
      if (event.target === $("#limit-dialog")) $("#limit-dialog").close();
    });
    document.addEventListener("click", (event) => {
      const edit = event.target.closest("[data-edit-limit]");
      if (edit) {
        const limit = state.store.approvalLimits().find((item) => item.id === edit.dataset.editLimit);
        if (limit) openLimitDialog(limit);
        return;
      }
      const remove = event.target.closest("[data-remove-limit]");
      if (remove) {
        const limit = state.store.approvalLimits().find((item) => item.id === remove.dataset.removeLimit);
        if (!limit) return;
        if (!window.confirm(`Excluir a alçada "${limit.label}"?`)) return;
        state.store.removeApprovalLimit(limit.id);
        renderAll();
        toast("Alçada removida.");
      }
    });
    $("#limit-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      const id = form.dataset.limitId;
      const limit = id ? state.store.updateApprovalLimit(id, data) : state.store.addApprovalLimit(data);
      if (!limit) {
        toast("Informe o nome da alçada.");
        return;
      }
      form.dataset.limitId = "";
      $("#limit-dialog").close();
      renderAll();
      toast(`Alçada ${limit.label} ${id ? "atualizada" : "criada"}.`);
    });
    state.store.subscribe(() => renderAll());
    state.store.onStorage();
  });
})();
