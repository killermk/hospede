/* App da equipe: lista simples de tarefas para celular e tablet. */
(function () {
  "use strict";

  const { ready, escapeHTML, $, $$, toast } = window.Hospede;
  const params = new URLSearchParams(location.search);
  const state = {
    store: null,
    tenant: null,
    mode: params.get("mode") === "tablet" ? "tablet" : "phone",
    tabletUnlocked: false,
    staffId: params.get("staff") || "",
    selected: new Set()
  };

  const activeTeam = () =>
    (state.store?.state.staff || []).filter(
      (person) => person.status === "Ativo" && ["Governança", "Manutenção"].includes(person.role)
    );

  const currentStaff = () =>
    activeTeam().find((person) => person.id === state.staffId) ||
    activeTeam().find((person) => person.name === "Bia") ||
    activeTeam()[0] ||
    null;

  const tasksFor = () => {
    if (state.mode === "tablet" && !state.tabletUnlocked) return [];
    const tasks = (state.store?.state.tasks || []).filter(
      (task) => task.status !== "Concluída" && ["limpeza", "manutencao", "governanca"].includes(task.kind)
    );
    if (state.mode === "tablet") {
      return tasks.filter((task) => task.kind === "limpeza");
    }
    const staff = currentStaff();
    return tasks.filter((task) => task.assigneeId === staff?.id);
  };

  const doneToday = () => {
    const today = new Date().toDateString();
    return (state.store?.state.tasks || [])
      .filter(
        (task) =>
          task.status === "Concluída" &&
          task.completedAt &&
          new Date(task.completedAt).toDateString() === today
      )
      .slice(0, 8);
  };

  const taskLabel = (task) => {
    const room = state.store.state.rooms.find((item) => String(item.number) === String(task.room));
    const phase =
      room?.phase === "final-inspection"
        ? "Aguardando vistoria final"
        : room?.phase === "cleaning"
          ? "Em limpeza"
          : room?.phase === "maintenance"
            ? "Em manutenção"
            : "Pendente";
    return `${task.task} · ${task.priority} · ${phase}`;
  };

  const renderProfiles = () => {
    const select = $("#equipe-staff");
    if (!select) return;
    const staff = activeTeam();
    if (!staff.some((person) => person.id === state.staffId)) state.staffId = staff[0]?.id || "";
    select.innerHTML = staff
      .map(
        (person) =>
          `<option value="${escapeHTML(person.id)}"${person.id === state.staffId ? " selected" : ""}>${escapeHTML(
            person.name
          )} · ${escapeHTML(person.role)}</option>`
      )
      .join("");
    const note = $("#equipe-profile-note");
    if (note) note.textContent = "Você vê apenas as tarefas designadas para este perfil.";
  };

  const renderList = () => {
    const host = $("#equipe-list");
    if (state.mode === "tablet" && !state.tabletUnlocked) {
      $("#equipe-count").textContent = "Bloqueado";
      $("#equipe-list-title").textContent = "Tablet bloqueado";
      host.innerHTML = `<p class="equipe-empty">Digite o código do tablet para ver os quartos.</p>`;
      return;
    }
    const tasks = tasksFor();
    const staff = currentStaff();
    $("#equipe-count").textContent = `${tasks.length} pendente(s)`;
    $("#equipe-list-title").textContent =
      state.mode === "tablet" ? "Quartos para limpar" : `Tarefas de ${staff?.name || "equipe"}`;
    $("#equipe-mode-label").textContent = state.mode === "tablet" ? "Tablet" : "Celular";
    host.innerHTML =
      tasks
        .map(
          (task) => `<div class="equipe-task" data-task-row="${escapeHTML(task.id)}">
            ${
              state.mode === "tablet"
                ? `<label class="equipe-check"><input type="checkbox" data-select-task="${escapeHTML(
                    task.id
                  )}"${state.selected.has(task.id) ? " checked" : ""}><span class="sr-only">Selecionar quarto ${escapeHTML(
                    task.room
                  )}</span></label>`
                : `<span class="equipe-task__room">${escapeHTML(task.room)}</span>`
            }
            <div class="equipe-task__body"><strong>Quarto ${escapeHTML(task.room)} · ${escapeHTML(
              task.task
            )}</strong><span>${escapeHTML(taskLabel(task))} · ${escapeHTML(task.assignee || "Equipe")}</span></div>
            <div class="equipe-task__actions"><button class="pms-btn pms-btn--primary" type="button" data-complete-task="${escapeHTML(
              task.id
            )}">Concluir</button></div>
          </div>`
        )
        .join("") || `<p class="equipe-empty">Nenhuma tarefa pendente para este perfil. Tudo em dia.</p>`;
    const bulk = state.mode === "tablet" && tasks.length
      ? `<div class="equipe-bulk"><button class="pms-btn pms-btn--primary" type="button" id="equipe-complete-selected">Concluir selecionados</button></div>`
      : "";
    host.insertAdjacentHTML("beforeend", bulk);
    $$("[data-complete-task]", host).forEach((button) =>
      button.addEventListener("click", () => completeTask(button.dataset.completeTask))
    );
    $$("[data-select-task]", host).forEach((input) =>
      input.addEventListener("change", () => {
        if (input.checked) state.selected.add(input.dataset.selectTask);
        else state.selected.delete(input.dataset.selectTask);
      })
    );
    $("#equipe-complete-selected")?.addEventListener("click", () => {
      if (!state.selected.size) {
        toast("Marque pelo menos um quarto.");
        return;
      }
      [...state.selected].forEach((id) => state.store.completeTask(id));
      state.selected.clear();
      render();
      toast("Quartos concluídos. A recepção foi avisada para a vistoria final.");
    });
  };

  const renderDone = () => {
    const host = $("#equipe-done-list");
    const tasks = doneToday();
    const card = $("#equipe-done-card");
    if (!host || !card) return;
    card.hidden = !tasks.length;
    $("#equipe-done-count").textContent = `${tasks.length} hoje`;
    host.innerHTML = tasks
      .map(
        (task) => `<div class="equipe-task is-done"><span class="equipe-task__room">${escapeHTML(
          task.room
        )}</span><div class="equipe-task__body"><strong>${escapeHTML(task.task)}</strong><span>Concluída por ${escapeHTML(
          task.assignee || "Equipe"
        )}</span></div></div>`
      )
      .join("");
  };

  const renderMode = () => {
    $$("[data-equipe-mode]").forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.equipeMode === state.mode))
    );
    $("#equipe-phone").hidden = state.mode !== "phone";
    $("#equipe-tablet").hidden = state.mode !== "tablet" || state.tabletUnlocked;
    if (state.mode === "tablet" && state.tabletUnlocked) {
      $("#equipe-tablet").hidden = true;
    }
    $("#equipe-list-title").textContent =
      state.mode === "tablet" ? "Quartos para limpar" : "Minhas tarefas";
  };

  const completeTask = (id) => {
    const task = state.store.state.tasks.find((item) => item.id === id);
    if (!task) return;
    const roomBefore = state.store.state.rooms.find((item) => String(item.number) === String(task.room));
    const willNotify =
      roomBefore &&
      ((roomBefore.phase === "cleaning" && task.kind === "limpeza") ||
        (roomBefore.phase === "maintenance" && task.kind === "manutencao"));
    state.store.completeTask(id);
    render();
    const done =
      task.kind === "limpeza"
        ? `Quarto ${task.room}: limpeza concluída.`
        : task.kind === "manutencao"
          ? `Quarto ${task.room}: manutenção concluída.`
          : `Quarto ${task.room}: ${task.task} concluída.`;
    toast(willNotify ? `${done} Recepção avisada para a vistoria final.` : `${done} Sem vistoria pendente para este quarto.`);
  };

  const render = () => {
    if (!state.store) return;
    renderMode();
    renderProfiles();
    renderList();
    renderDone();
  };

  ready.then(({ tenant }) => {
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    const back = $("#equipe-back");
    if (back) back.href = `pms.html?tenant=${encodeURIComponent(tenant.slug)}&panel=housekeeping`;
    try {
      const stored = localStorage.getItem("hospede:demo:staff");
      if (!state.staffId && stored) state.staffId = stored;
    } catch (_error) {
      /* modo privado */
    }
    storeEvents();
    render();
  });

  const storeEvents = () => {
    state.store.subscribe(render);
    state.store.onStorage();
    $$("[data-equipe-mode]").forEach((button) =>
      button.addEventListener("click", () => {
        state.mode = button.dataset.equipeMode;
        if (state.mode === "phone") state.tabletUnlocked = false;
        renderMode();
        render();
      })
    );
    $("#equipe-staff")?.addEventListener("change", (event) => {
      state.staffId = event.target.value;
      try {
        localStorage.setItem("hospede:demo:staff", state.staffId);
      } catch (_error) {
        /* modo privado */
      }
      state.selected.clear();
      render();
    });
    const unlockTablet = () => {
      if (String($("#equipe-code").value).trim() !== "1234") {
        toast("Código inválido. Na demonstração, use 1234.");
        $("#equipe-code").focus();
        return;
      }
      state.tabletUnlocked = true;
      renderMode();
      render();
      toast("Tablet liberado. Marque os quartos concluídos.");
    };
    $("#equipe-enter")?.addEventListener("click", unlockTablet);
    $("#equipe-code")?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      unlockTablet();
    });
  };
})();
