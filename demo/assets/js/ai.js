/* Concierge com IA: conversa simulada, permissões e auditoria. */

(function () {
  "use strict";

  const { ready, formatBRL, escapeHTML, $, $$, toast } = window.Hospede;

  let tenant;
  let store;
  let writeEnabled = false;
  let audit = [];

  const time = () =>
    new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date());

  const normalize = (text) =>
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

  const chatBody = () => $("#chat-body");

  const addMessage = (text, kind = "bot", meta = "") => {
    const message = document.createElement("div");
    message.className = `msg msg--${kind}`;
    message.innerHTML = `${escapeHTML(text)}${meta ? `<span class="msg__meta">${escapeHTML(meta)}</span>` : ""}`;
    chatBody().appendChild(message);
    chatBody().scrollTop = chatBody().scrollHeight;
    return message;
  };

  const addTool = (name, scope, bodyHtml, actions = []) => {
    const tool = document.createElement("div");
    tool.className = "tool";
    tool.innerHTML = `<div class="tool__head"><span class="tool__name">${escapeHTML(name)}</span><span class="tool__scope">${escapeHTML(
      scope
    )}</span></div><div class="tool__body">${bodyHtml}</div><div class="tool__actions"></div>`;
    const actionRoot = tool.querySelector(".tool__actions");
    actions.forEach((action) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = action.label;
      if (action.primary) button.classList.add("is-primary");
      button.addEventListener("click", () => action.onClick(tool, button));
      actionRoot.appendChild(button);
    });
    chatBody().appendChild(tool);
    chatBody().scrollTop = chatBody().scrollHeight;
    return tool;
  };

  const renderAudit = () => {
    $("#audit").innerHTML = audit
      .map(
        (entry) => `<div class="audit__row"><span class="audit__time">${escapeHTML(entry.time)}</span><span>${escapeHTML(
          entry.tool
        )}</span><span class="audit__scope">${escapeHTML(entry.status)}</span></div>`
      )
      .join("");
  };

  const log = (tool, status) => {
    audit.unshift({ time: time(), tool, status });
    renderAudit();
  };

  const policyFor = (id, fallbackTool = "") =>
    store?.aiPolicies().find((item) => item.id === id) ||
    store?.aiPolicies().find((item) => item.tool === fallbackTool) ||
    null;

  const policyMode = (id, fallbackTool = "") => policyFor(id, fallbackTool)?.mode || "aprovacao";

  const policyBadge = (mode) => {
    const map = {
      permitido: ["Permitido", "allow"],
      aprovacao: ["Aprovação", "approve"],
      bloqueado: ["Bloqueado", "block"]
    };
    const [label, tone] = map[mode] || [mode, "approve"];
    return `<span class="perm-state perm-state--${tone}">${escapeHTML(label)}</span>`;
  };

  const setWriteState = (enabled) => {
    writeEnabled = enabled;
    const toggle = $("#write-toggle");
    if (toggle) toggle.checked = enabled;
    const status = $("#chat-status");
    status.textContent = enabled ? "Escrita com aprovação" : "Somente leitura";
    status.classList.toggle("is-write", enabled);
    log(enabled ? "escrita: ativada" : "escrita: desativada", enabled ? "WRITE" : "READ");
    addMessage(
      enabled
        ? "Escrita ativada. Reservas e pedidos agora aparecem como prévia e exigem sua confirmação."
        : "Escrita desativada. O concierge volta a operar somente leitura."
    );
  };

  const availability = () => {
    const rooms = tenant.rooms.slice(0, 3);
    const free = store.state.rooms.filter((room) => room.status === "livre").length;
    const dates = `${tenant.guest?.checkin || "12 dez"} a ${tenant.guest?.checkout || "14 dez"}`;
    addMessage(
      `Encontrei ${rooms.length} categorias para ${dates}. Há ${free} quartos livres no mapa agora. A mais econômica é a ${rooms[0].name}, por ${formatBRL(
        rooms[0].price
      )} a noite.`
    );
    addTool(
      "consultar_disponibilidade",
      "READ",
      rooms
        .map(
          (room) =>
            `<div class="tool__row"><span><strong>${escapeHTML(
              room.name
            )}</strong><small>${room.capacity} pessoas · ${room.size} m²</small></span><strong>${formatBRL(room.price)}</strong></div>`
        )
        .join("")
    );
    log("consultar_disponibilidade", "CONCLUÍDO");
  };

  const reservationPreview = () => {
    const mode = policyMode("policy-booking", "Criar reserva");
    if (mode === "bloqueado") {
      addMessage("A política de IA para criar reserva está bloqueada. Nada será preparado nem gravado.");
      addTool("criar_reserva", "BLOQUEADO", "<p>A ação foi recusada pela política de governança.</p>", []);
      log("criar_reserva", "BLOQUEADO POR POLÍTICA");
      return;
    }
    const guest = store.getGuest();
    const bookingName = guest.status === "in-house" ? "Hóspede do concierge" : guest.name;
    const room = tenant.rooms[0];
    const nights = guest.nights || 2;
    const dates = `${guest.checkin || "12 dez"} a ${guest.checkout || "14 dez"}`;
    const total = Math.round(room.price * nights * 1.05);
    addMessage(
      writeEnabled
        ? `Preparo a reserva da ${room.name} para ${dates}, 2 hóspedes. O total fica ${formatBRL(
            total
          )}. Preciso da sua confirmação para gravar.`
        : `A escrita está desligada. Posso preparar a prévia, mas não gravar. Ative a escrita na lateral para continuar.`
    );
    const actions = writeEnabled
      ? [
          {
            label: mode === "permitido" ? "Criar reserva" : "Aprovar reserva",
            primary: true,
            onClick: (tool, button) => {
              tool.querySelectorAll("button").forEach((item) => (item.disabled = true));
              if (policyMode("policy-booking", "Criar reserva") === "bloqueado") {
                button.textContent = "Bloqueado pela política";
                addMessage("A política de IA foi alterada para bloqueado. Nada foi gravado.");
                log("criar_reserva", "BLOQUEADO POR POLÍTICA");
                return;
              }
              button.textContent = "Reserva aprovada";
              const reservation = store.createReservation({
                name: bookingName,
                email: guest.reservation?.guest?.email || "",
                phone: guest.reservation?.guest?.phone || "",
                doc: guest.reservation?.guest?.doc || "",
                roomId: room.id,
                roomName: room.name,
                checkin: guest.checkin,
                checkout: guest.checkout,
                nights,
                pax: 2,
                total,
                deposit: 0
              });
              if (reservation) {
                addMessage(
                  `Reserva ${reservation.code} criada. A recepção já vê a chegada no PMS, o app abre a estadia e a chave fica registrada para o check-in.`
                );
                log("criar_reserva", "APROVADO");
              } else {
                addMessage("Não há quarto livre nesta categoria. Nada foi gravado.");
                log("criar_reserva", "SEM DISPONIBILIDADE");
              }
            }
          },
          {
            label: "Recusar",
            onClick: (tool, button) => {
              tool.querySelectorAll("button").forEach((item) => (item.disabled = true));
              button.textContent = "Recusada";
              addMessage("Ação recusada. Nada foi gravado.");
              log("criar_reserva", "RECUSADO");
            }
          }
        ]
      : [
          {
            label: "Ativar escrita",
            primary: true,
            onClick: () => {
              setWriteState(true);
              addMessage("Agora posso preparar a reserva com confirmação.");
            }
          }
        ];
    addTool(
      "criar_reserva",
      writeEnabled ? "WRITE · AGUARDANDO" : "WRITE · BLOQUEADO",
      `<p><strong>${escapeHTML(room.name)}</strong> · ${escapeHTML(dates)} · 2 hóspedes</p><p>${formatBRL(
        room.price
      )} x ${nights} noites + taxas = <strong>${formatBRL(total)}</strong></p><p>Prévia sujeita a revalidação de disponibilidade antes de gravar.</p>`,
      actions
    );
    if (writeEnabled) log("criar_reserva: prévia", "PENDENTE");
  };

  const taskPreview = () => {
    const mode = policyMode("policy-housekeeping", "Pedir governança");
    if (mode === "bloqueado") {
      addMessage("A política de IA para pedir governança está bloqueada. Nada será criado.");
      addTool("criar_tarefa_governanca", "BLOQUEADO", "<p>A ação foi recusada pela política de governança.</p>", []);
      log("criar_tarefa_governanca", "BLOQUEADO POR POLÍTICA");
      return;
    }
    const guest = store.getGuest();
    const room = guest.room || tenant.rooms[0].id;
    addMessage("Posso registrar o pedido na governança com prazo e responsável.");
    const actions = writeEnabled
      ? [
          {
            label: mode === "permitido" ? "Criar pedido" : "Confirmar pedido",
            primary: true,
            onClick: (tool, button) => {
              tool.querySelectorAll("button").forEach((item) => (item.disabled = true));
              if (policyMode("policy-housekeeping", "Pedir governança") === "bloqueado") {
                button.textContent = "Bloqueado pela política";
                addMessage("A política de IA foi alterada para bloqueado. Nada foi gravado.");
                log("criar_tarefa_governanca", "BLOQUEADO POR POLÍTICA");
                return;
              }
              button.textContent = "Pedido confirmado";
              store.addTask({
                room,
                task: "Toalhas extras",
                kind: "governanca",
                priority: "média",
                assignee: "Bia",
                source: "Concierge"
              });
              addMessage("Pedido criado. A governança já vê a tarefa no PMS e o hóspede acompanha no app.");
              log("criar_tarefa_governanca", "APROVADO");
            }
          },
          {
            label: "Recusar",
            onClick: (tool, button) => {
              tool.querySelectorAll("button").forEach((item) => (item.disabled = true));
              button.textContent = "Recusado";
              addMessage("Pedido recusado. Nada foi criado.");
              log("criar_tarefa_governanca", "RECUSADO");
            }
          }
        ]
      : [
          {
            label: "Ativar escrita",
            primary: true,
            onClick: () => setWriteState(true)
          }
        ];
    addTool(
      "criar_tarefa_governanca",
      writeEnabled ? "WRITE · AGUARDANDO" : "WRITE · BLOQUEADO",
      `<p>Quarto ${escapeHTML(room)} · toalhas extras · prioridade normal · prazo de 20 minutos.</p><p>A recepção e a governança veem o mesmo pedido.</p>`,
      actions
    );
    if (writeEnabled) log("criar_tarefa_governanca: prévia", "PENDENTE");
  };

  const folioSummary = () => {
    const guest = store.getGuest();
    const folio = guest.folio || [];
    const total = folio
      .filter((item) => !/sinal|dep[oó]sito/i.test(item.label))
      .reduce((sum, item) => sum + Number(item.value || 0), 0);
    const balance = Math.max(0, total - Number(guest.deposit || 0));
    addMessage(`Sua conta tem ${folio.length} lançamentos e soma ${formatBRL(total)}. O saldo é ${formatBRL(balance)}.`);
    addTool(
      "consultar_folio",
      "READ",
      folio
        .map(
          (item) =>
            `<div class="tool__row"><span>${escapeHTML(item.label)}</span><strong>${formatBRL(item.value)}</strong></div>`
        )
        .join("")
    );
    log("consultar_folio", "CONCLUÍDO");
  };

  const groupSummary = () => {
    const group = store.getGuest().group;
    if (!group) {
      addMessage("Sua reserva é direta, sem romaria vinculada. A recepção acompanha sua chegada e libera a chave no check-in.");
      log("consultar_romaria", "SEM GRUPO");
      return;
    }
    addMessage(
      `${group.name}: ${group.status.toLowerCase()}. ${
        group.status === "No hotel" ? `O ônibus chegou às ${group.eta}.` : `Previsão de chegada em ${group.etaMinutes} minutos (${group.eta}).`
      } O motorista é ${group.driver}, placa ${group.plate}.`
    );
    addTool(
      "consultar_romaria",
      "READ",
      `<p><strong>${escapeHTML(group.name)}</strong> · ${group.pax} pessoas · ${group.rooms} quartos</p><p>${escapeHTML(
        group.city
      )} · ${group.distanceKm} km · ${escapeHTML(group.driverPhone || "")}</p>`
    );
    log("consultar_romaria", "CONCLUÍDO");
  };

  const keySummary = () => {
    const guest = store.getGuest();
    const manual = store.manualKeyFor(guest.room);
    const digital = store.state.keys.digital.filter((key) => key.room === String(guest.room) && key.status === "active");
    addMessage(
      `Quarto ${guest.room}: ${digital.length ? "chave digital ativa" : "chave digital liberada no check-in"}. A chave manual está ${
        manual ? store.statusLabel(manual.status).toLowerCase() : "sem registro"
      }.`
    );
    addTool(
      "consultar_chaves",
      "READ",
      `<p><strong>Chave manual</strong> · ${escapeHTML(manual?.id || "—")}</p><p><strong>Chave digital</strong> · ${
        digital.length ? escapeHTML(digital[0].id) : "não emitida"
      }</p><p>Devolução manual é registrada pelo QR no balcão; o sensor do quadro confirma a presença.</p>`
    );
    log("consultar_chaves", "CONCLUÍDO");
  };

  const handle = (text) => {
    const normalized = normalize(text);
    if (normalized.includes("reserv") || normalized.includes("quero ficar")) {
      reservationPreview();
      return;
    }
    if (normalized.includes("disponib") || normalized.includes("livre")) {
      availability();
      return;
    }
    if (
      normalized.includes("toalha") ||
      normalized.includes("limpeza") ||
      normalized.includes("govern") ||
      normalized.includes("manuten")
    ) {
      taskPreview();
      return;
    }
    if (normalized.includes("conta") || normalized.includes("folio") || normalized.includes("saldo") || normalized.includes("fatura")) {
      folioSummary();
      return;
    }
    if (
      normalized.includes("onibus") ||
      normalized.includes("romaria") ||
      normalized.includes("grupo") ||
      normalized.includes("motorista")
    ) {
      groupSummary();
      return;
    }
    if (normalized.includes("chave") || normalized.includes("fechadura") || normalized.includes("cartao")) {
      keySummary();
      return;
    }
    if (normalized.includes("santuario") || normalized.includes("missa") || normalized.includes("basilica")) {
      addMessage("O Santuário Nacional fica a cerca de 200 metros, 3 minutos a pé. A recepção confirma os horários das missas do dia e o melhor caminho.");
      log("consultar_santuario", "CONCLUÍDO");
      return;
    }
    if (normalized.includes("estacion") || normalized.includes("carro") || normalized.includes("garagem")) {
      addMessage("O Consagrado não tem estacionamento próprio. A recepção orienta as opções próximas e o horário de chegada para evitar fila na rua.");
      log("consultar_estacionamento", "CONCLUÍDO");
      return;
    }
    if (normalized.includes("cafe") || normalized.includes("manha") || normalized.includes("horario")) {
      addMessage(`O café da manhã é servido das 6h30 às 10h. O check-in começa às ${tenant.policies.checkin} e o check-out vai até as ${tenant.policies.checkout}.`);
      log("consultar_politica", "CONCLUÍDO");
      return;
    }
    addMessage("Posso consultar disponibilidade, preparar uma reserva, pedir governança, ver sua romaria, sua conta ou suas chaves. O que você prefere?");
  };

  const send = (text) => {
    const value = text.trim();
    if (!value) return;
    addMessage(value, "user");
    window.setTimeout(() => handle(value), 240);
  };

  const welcome = () => {
    chatBody().innerHTML = "";
    addMessage(tenant.ai?.greeting || "Olá. Posso ajudar com sua estadia.");
    const brief = document.createElement("div");
    brief.className = "chat-brief";
    brief.innerHTML = `<p class="chat-brief__title">O que posso fazer nesta sessão</p>
      <div class="chat-brief__row"><span>Consultar disponibilidade e tarifas</span>${policyBadge(
        policyMode("policy-availability", "Consultar disponibilidade")
      )}</div>
      <div class="chat-brief__row"><span>Ler conta e folio</span>${policyBadge("permitido")}</div>
      <div class="chat-brief__row"><span>Criar reserva</span>${policyBadge(
        policyMode("policy-booking", "Criar reserva")
      )}</div>
      <div class="chat-brief__row"><span>Pedir governança</span>${policyBadge(
        policyMode("policy-housekeeping", "Pedir governança")
      )}</div>
      <div class="chat-brief__row"><span>Mover dinheiro</span>${policyBadge(
        policyMode("policy-money", "Mover dinheiro")
      )}</div>
      <p class="chat-brief__foot">${
        writeEnabled
          ? "Escrita ligada: cada gravação ainda depende da sua confirmação e entra na trilha de auditoria."
          : "Escrita desligada: posso pré-visualizar, mas nada é gravado até você ativar a escrita."
      }</p>`;
    chatBody().appendChild(brief);
  };

  const policyModeLabel = (mode) =>
    ({ permitido: "Permitido", aprovacao: "Aprovação", bloqueado: "Bloqueado" }[mode] || mode);

  const renderPolicies = () => {
    if (!store) return;
    const policies = store.aiPolicies();
    $("#ai-policy-list").innerHTML =
      policies
        .map(
          (policy) => `<article class="policy-card">
            <div class="policy-card__top"><strong>${escapeHTML(policy.name)}</strong><span class="policy-state policy-state--${escapeHTML(
              policy.mode
            )}">${escapeHTML(policyModeLabel(policy.mode))}</span></div>
            <span class="policy-card__tool">${escapeHTML(policy.tool)}</span>
            <p>${escapeHTML(policy.note || "Política do concierge.")}</p>
            <div class="policy-card__actions">
              <button class="pms-btn" type="button" data-edit-policy="${escapeHTML(policy.id)}">Editar</button>
              <button class="pms-btn" type="button" data-remove-policy="${escapeHTML(policy.id)}">Excluir</button>
            </div>
          </article>`
        )
        .join("") || `<p class="small">Nenhuma política cadastrada.</p>`;
  };

  const openPolicyDialog = (policy = null) => {
    const form = $("#policy-form");
    form.reset();
    form.dataset.policyId = policy?.id || "";
    $("#policy-title").textContent = policy ? "Editar política" : "Nova política";
    if (policy) {
      form.elements.name.value = policy.name || "";
      form.elements.tool.value = policy.tool || "";
      form.elements.mode.value = policy.mode || "aprovacao";
      form.elements.note.value = policy.note || "";
    }
    $("#policy-dialog").showModal();
    form.elements.name.focus();
  };

  ready.then((result) => {
    if (window.Hospede.requireConsagrado(result.tenant, "Concierge")) return;
    tenant = result.tenant;
    store = window.HospedeStore.use(tenant);
    $("#chat-status").textContent = "Somente leitura";
    log("sessão iniciada", "READ");
    welcome();
    const suggestions = tenant.ai?.suggestions || [
      "Quais quartos estão livres?",
      "Quero reservar uma suíte.",
      "Preciso de toalhas extras.",
      "Qual é o saldo da minha conta?"
    ];
    $("#prompt-chips").innerHTML = suggestions
      .map((suggestion) => `<button class="prompt-chip" type="button" data-prompt="${escapeHTML(suggestion)}">${escapeHTML(suggestion)}</button>`)
      .join("");
    $$("[data-prompt]").forEach((button) =>
      button.addEventListener("click", () => send(button.dataset.prompt))
    );

    $("#chat-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const input = $("#chat-input");
      send(input.value);
      input.value = "";
      input.focus();
    });

    $("#write-toggle").addEventListener("change", (event) => setWriteState(event.target.checked));

    $("#clear-chat").addEventListener("click", () => {
      welcome();
      log("conversa limpa", "OK");
    });

    $("[data-pms-link]").href = `pms.html?tenant=${encodeURIComponent(tenant.slug)}`;
    renderPolicies();
    $("#new-policy").addEventListener("click", () => openPolicyDialog());
    $$("[data-close-policy]").forEach((button) =>
      button.addEventListener("click", () => $("#policy-dialog").close())
    );
    $("#policy-dialog").addEventListener("click", (event) => {
      if (event.target === $("#policy-dialog")) $("#policy-dialog").close();
    });
    document.addEventListener("click", (event) => {
      const edit = event.target.closest("[data-edit-policy]");
      if (edit) {
        const policy = store.aiPolicies().find((item) => item.id === edit.dataset.editPolicy);
        if (policy) openPolicyDialog(policy);
        return;
      }
      const remove = event.target.closest("[data-remove-policy]");
      if (remove) {
        const policy = store.aiPolicies().find((item) => item.id === remove.dataset.removePolicy);
        if (!policy) return;
        if (!window.confirm(`Excluir a política "${policy.name}"?`)) return;
        store.removeAiPolicy(policy.id);
        renderPolicies();
        log("política removida", "AI");
        toast("Política removida.");
      }
    });
    $("#policy-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      const id = form.dataset.policyId;
      const policy = id ? store.updateAiPolicy(id, data) : store.addAiPolicy(data);
      if (!policy) {
        toast("Informe o nome da política.");
        return;
      }
      form.dataset.policyId = "";
      $("#policy-dialog").close();
      renderPolicies();
      log(`política: ${policy.name}`, policy.mode.toUpperCase());
      toast(`Política ${policy.name} ${id ? "atualizada" : "criada"}.`);
    });
    store.subscribe(() => renderPolicies());
  });
})();
