/* Chamados unificados: hóspede, governança, manutenção e recepção. */
(function () {
  "use strict";

  const { ready, escapeHTML, formatBRL, $, $$, toast } = window.Hospede;
  const params = new URLSearchParams(location.search);
  const state = {
    store: null,
    tenant: null,
    staffId: "",
    filter: "all",
    selected: params.get("ticket") || "",
    showNotifications: false
  };

  const ROLE_BY_STAFF = {
    "Recepção": "recepcao",
    "Governança": "governanca",
    "Manutenção": "manutencao",
    "Diretoria": "diretoria",
    "Reservas": "reservas"
  };

  const STATUS = {
    open: "Aberto",
    "in-progress": "Em execução",
    "waiting-guest": "Aguardando hóspede",
    quote: "Em orçamento",
    "quote-received": "Orçamento recebido",
    approved: "Aprovado",
    resolved: "Resolvido",
    done: "Concluído",
    closed: "Fechado"
  };

  const TYPE = {
    hospede: "Hóspede",
    governanca: "Governança",
    manutencao: "Manutenção",
    recepcao: "Recepção"
  };

  const currentStaff = () =>
    (state.store?.state.staff || []).find((person) => person.id === state.staffId) ||
    (state.store?.state.staff || []).find((person) => person.name === "Ana") ||
    null;

  const currentRole = () => {
    const staff = currentStaff();
    return staff ? ROLE_BY_STAFF[staff.role] || "recepcao" : document.body.dataset.role || "recepcao";
  };

  const isVisible = (ticket) => {
    const role = currentRole();
    if (role === "diretoria" || role === "recepcao") return true;
    if (role === "governanca") {
      return (
        ["hospede", "governanca", "recepcao"].includes(ticket.type) &&
        (!ticket.team || ticket.team === "governanca" || ticket.assigneeId === state.staffId)
      );
    }
    if (role === "manutencao") {
      return ticket.type === "manutencao" || ticket.team === "manutencao";
    }
    return false;
  };

  const visibleTickets = () =>
    (state.store?.state.engineering.tickets || [])
      .filter(isVisible)
      .filter((ticket) => {
        if (state.filter === "mine") return ticket.assigneeId === state.staffId;
        if (state.filter === "open") return ["open", "quote"].includes(ticket.status);
        if (state.filter === "active") return ["in-progress", "quote-received", "approved", "waiting-guest"].includes(ticket.status);
        if (state.filter === "resolved") return ["resolved", "done", "closed"].includes(ticket.status);
        return true;
      })
      .sort(
        (a, b) =>
          Number(["resolved", "done", "closed"].includes(a.status)) -
            Number(["resolved", "done", "closed"].includes(b.status)) ||
          String(b.openedAt || "").localeCompare(String(a.openedAt || ""))
      );

  const selectedTicket = () =>
    visibleTickets().find((ticket) => ticket.id === state.selected) || visibleTickets()[0] || null;

  const typeLabel = (ticket) => TYPE[ticket.type] || "Manutenção";
  const statusLabel = (ticket) => STATUS[ticket.status] || ticket.status;
  const messageTime = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(date);
  };

  const renderFilters = () => {
    const host = $("#tickets-filters");
    if (!host) return;
    const filters = [
      ["all", "Todos"],
      ["mine", "Meus"],
      ["open", "Abertos"],
      ["active", "Em andamento"],
      ["resolved", "Resolvidos"]
    ];
    host.innerHTML = filters
      .map(
        ([value, label]) =>
          `<button type="button" class="room-filter" data-ticket-filter="${value}" aria-pressed="${
            state.filter === value
          }">${label}</button>`
      )
      .join("");
    $$("[data-ticket-filter]", host).forEach((button) =>
      button.addEventListener("click", () => {
        state.filter = button.dataset.ticketFilter;
        render();
      })
    );
  };

  const renderList = () => {
    const host = $("#tickets-list");
    const tickets = visibleTickets();
    const staff = currentStaff();
    $("#tickets-count").textContent = `${tickets.length} chamado(s)`;
    $("#tickets-profile-note").textContent = staff
      ? `Vendo como ${staff.name} · ${staff.role}`
      : "Vendo como equipe";
    host.innerHTML =
      tickets
        .map(
          (ticket) => `<button type="button" class="ticket-row${
            ticket.id === selectedTicket()?.id ? " is-selected" : ""
          }" data-ticket-row="${escapeHTML(ticket.id)}">
            <span class="ticket-row__code">${escapeHTML(ticket.id)}</span>
            <span class="ticket-row__body"><strong>${escapeHTML(ticket.title)}</strong><small>${escapeHTML(
              typeLabel(ticket)
            )} · ${escapeHTML(ticket.room || ticket.area || "área comum")} · ${escapeHTML(
              ticket.assigneeName || "sem responsável"
            )}</small></span>
            <span class="ticket-row__side"><span class="ticket-priority" data-priority="${escapeHTML(
              ticket.priority
            )}">${escapeHTML(ticket.priority)}</span><span class="ticket-status">${escapeHTML(
              statusLabel(ticket)
            )}</span></span>
          </button>`
        )
        .join("") || `<p class="pms-empty">Nenhum chamado nesta visão.</p>`;
    $$("[data-ticket-row]", host).forEach((button) =>
      button.addEventListener("click", () => {
        state.selected = button.dataset.ticketRow;
        render();
      })
    );
  };

  const renderDetail = () => {
    const ticket = selectedTicket();
    const host = $("#ticket-detail");
    if (!host) return;
    if (!ticket) {
      $("#ticket-detail-title").textContent = "Chamado";
      $("#ticket-detail-code").textContent = "-";
      host.innerHTML = `<p class="pms-empty">Selecione um chamado.</p>`;
      return;
    }
    $("#ticket-detail-title").textContent = ticket.title;
    $("#ticket-detail-code").textContent = ticket.id;
    const staff = (state.store.state.staff || []).filter((person) => person.status === "Ativo");
    const role = currentRole();
    const messages = (ticket.messages || [])
      .map(
        (message) => `<div class="ticket-message ticket-message--${escapeHTML(
          message.from || "staff"
        )}"><div><strong>${escapeHTML(message.author || (message.from === "guest" ? "Hóspede" : "Equipe"))}</strong><span>${escapeHTML(
          messageTime(message.at)
        )}</span></div><p>${escapeHTML(message.text)}</p></div>`
      )
      .join("");
    host.innerHTML = `<div class="ticket-detail__body">
      <div class="ticket-meta">
        <div><span>Tipo</span><span>${escapeHTML(typeLabel(ticket))}</span></div>
        <div><span>Quarto / área</span><span>${escapeHTML(ticket.room || ticket.area || "-")}</span></div>
        <div><span>Prioridade</span><span>${escapeHTML(ticket.priority || "-")}</span></div>
        <div><span>SLA</span><span>${escapeHTML(ticket.sla || "-")}</span></div>
        <div><span>Responsável</span><span>${escapeHTML(ticket.assigneeName || "sem responsável")}</span></div>
        <div><span>Status</span><span>${escapeHTML(statusLabel(ticket))}</span></div>
        <div><span>Aberto por</span><span>${escapeHTML(ticket.openedBy || "-")}</span></div>
        <div><span>Origem</span><span>${escapeHTML(ticket.source || "-")}</span></div>
      </div>
      <p class="ticket-description">${escapeHTML(ticket.description || "")}</p>
      ${
        role === "diretoria" && ticket.cost
          ? `<p class="ticket-cost">Custo aprovado: ${formatBRL(ticket.cost)}</p>`
          : ""
      }
      <div class="ticket-thread">${messages || `<p class="pms-empty">Ainda não há mensagens.</p>`}</div>
      <form class="ticket-reply" id="ticket-reply">
        <label class="field"><span>Responder ao chamado</span><textarea class="textarea" id="ticket-reply-text" rows="2" maxlength="280" placeholder="Escreva uma resposta para o hóspede ou para a equipe."></textarea></label>
        <div class="ticket-reply__actions"><button class="pms-btn pms-btn--primary" type="submit">Enviar resposta</button></div>
      </form>
      <div class="ticket-actions">
        <label class="field"><span>Responsável</span><select class="select" id="ticket-assignee">${staff
          .map(
            (person) =>
              `<option value="${escapeHTML(person.id)}"${person.id === ticket.assigneeId ? " selected" : ""}>${escapeHTML(
                person.name
              )} · ${escapeHTML(person.role)}</option>`
          )
          .join("")}</select></label>
        <button class="pms-btn" type="button" id="ticket-assign">Atribuir</button>
        <button class="pms-btn" type="button" id="ticket-as-responsible">Abrir como responsável</button>
        <button class="pms-btn pms-btn--primary" type="button" id="ticket-progress">Em execução</button>
        <button class="pms-btn" type="button" id="ticket-resolve">Resolver</button>
        <button class="pms-btn" type="button" id="ticket-close">Fechar</button>
      </div>
      ${
        ticket.type === "manutencao"
          ? `<p class="ticket-link"><a href="manutencao.html?tenant=${encodeURIComponent(
              state.tenant.slug
            )}&role=diretoria">Ver orçamentos e compras na Manutenção</a>${
              ticket.supplierId
                ? ` · <a href="manutencao.html?tenant=${encodeURIComponent(
                    state.tenant.slug
                  )}&view=fornecedor&supplier=${encodeURIComponent(ticket.supplierId)}">Abrir portal do fornecedor</a>`
                : ""
            }</p>`
          : ""
      }
    </div>`;
    $("#ticket-reply")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = $("#ticket-reply-text").value;
      const staffNow = currentStaff();
      const result = state.store.replyTicket(ticket.id, text, {
        from: currentRole() === "recepcao" ? "recepcao" : "staff",
        author: staffNow?.name || "Equipe"
      });
      if (!result) {
        toast("Escreva uma resposta antes de enviar.");
        return;
      }
      render();
      toast("Resposta registrada no chamado.");
    });
    $("#ticket-assign")?.addEventListener("click", () => {
      const person = state.store.assignTicket(ticket.id, $("#ticket-assignee").value);
      if (!person) {
        toast("Não foi possível atribuir o chamado.");
        return;
      }
      render();
      toast(`Chamado atribuído a ${person.assigneeName}.`);
    });
    $("#ticket-as-responsible")?.addEventListener("click", () => {
      const target = (state.store.state.staff || []).find((person) => person.id === ticket.assigneeId);
      if (!target) {
        toast("Este chamado ainda não tem responsável. Atribua primeiro.");
        return;
      }
      const role = ROLE_BY_STAFF[target.role] || "recepcao";
      try {
        localStorage.setItem("hospede:demo:role", role);
        localStorage.setItem("hospede:demo:staff", target.id);
      } catch (_error) {
        /* modo privado */
      }
      const url = new URL(location.href);
      url.searchParams.set("role", role);
      url.searchParams.set("staff", target.id);
      url.searchParams.set("panel", "tickets");
      url.searchParams.set("ticket", ticket.id);
      location.href = url.toString();
    });
    $("#ticket-progress")?.addEventListener("click", () => {
      state.store.setTicketStatus(ticket.id, "in-progress");
      render();
      toast("Chamado em execução.");
    });
    $("#ticket-resolve")?.addEventListener("click", () => {
      state.store.setTicketStatus(ticket.id, ticket.type === "manutencao" ? "done" : "resolved");
      render();
      toast("Chamado resolvido.");
    });
    $("#ticket-close")?.addEventListener("click", () => {
      state.store.setTicketStatus(ticket.id, "closed");
      render();
      toast("Chamado fechado.");
    });
  };

  const renderNotifications = () => {
    const button = $("#tickets-notifications");
    const staff = currentStaff();
    if (!button || !staff) return;
    const unread = state.store.notificationsFor(staff.id).filter((item) => !item.read);
    $("#tickets-unread").textContent = String(unread.length);
    const list = $("#notifications-dialog-list");
    if (!list) return;
    list.innerHTML =
      unread
        .map(
          (item) => `<button type="button" class="ticket-notification" data-notification="${escapeHTML(
            item.id
          )}" data-notification-ticket="${escapeHTML(item.ticketId || "")}" data-notification-task="${escapeHTML(
            item.taskId || ""
          )}" data-notification-room="${escapeHTML(item.room || "")}" data-notification-group="${escapeHTML(
            item.groupId || ""
          )}">
            <strong>${escapeHTML(item.title)}</strong>
            <span>${escapeHTML(item.body)}</span>
            <small>${escapeHTML(messageTime(item.createdAt))}</small>
          </button>`
        )
        .join("") ||
      `<p class="pms-empty">Nenhuma notificação nova para ${escapeHTML(staff.name)}.</p>`;
    $$("[data-notification]", list).forEach((item) =>
      item.addEventListener("click", () => {
        state.store.markNotificationRead(item.dataset.notification);
        const ticketId = item.dataset.notificationTicket;
        const taskId = item.dataset.notificationTask;
        const room = item.dataset.notificationRoom;
        const groupId = item.dataset.notificationGroup;
        $("#notifications-dialog")?.close();
        if (ticketId) {
          window.HospedePms?.switchPanel("tickets");
          state.selected = ticketId;
          state.filter = "all";
          render();
          window.setTimeout(() => {
            const detail = $("#ticket-detail");
            detail?.scrollIntoView({ behavior: "smooth", block: "center" });
            detail?.focus({ preventScroll: true });
          }, 90);
          return;
        }
        if (taskId) {
          if (window.HospedePms?.focusTask) {
            window.HospedePms.focusTask(taskId);
            render();
            return;
          }
          const url = new URL(location.href);
          url.searchParams.set("panel", "housekeeping");
          url.searchParams.set("task", taskId);
          location.href = url.toString();
          return;
        }
        if (room && window.HospedePms?.focusRoom) {
          window.HospedePms.focusRoom(room);
          render();
          return;
        }
        if (groupId) {
          const url = new URL("romarias.html", location.href);
          url.searchParams.set("tenant", state.tenant?.slug || "consagrado");
          url.searchParams.set("group", groupId);
          if (document.body.classList.contains("is-fullscreen") && window.HospedeFullscreen?.open) {
            window.HospedeFullscreen.open(url.href, "Romarias");
          } else {
            location.href = url.href;
          }
          return;
        }
        render();
      })
    );
  };

  const render = () => {
    if (!state.store) return;
    renderFilters();
    renderList();
    renderDetail();
    renderNotifications();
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
    state.staffId = params.get("staff") || stored || "staff-1";
    state.store.subscribe(render);
    state.store.onStorage();
    $("#tickets-notifications")?.addEventListener("click", () => {
      renderNotifications();
      const dialog = $("#notifications-dialog");
      if (dialog && !dialog.open) dialog.showModal();
      $("#notifications-dialog [data-close-notifications]")?.focus();
    });
    $$("[data-close-notifications]").forEach((button) =>
      button.addEventListener("click", () => $("#notifications-dialog")?.close())
    );
    $("#mark-all-notifications")?.addEventListener("click", () => {
      const staff = currentStaff();
      if (staff) state.store.markAllNotificationsRead(staff.id);
      render();
    });
    render();
  });
})();
