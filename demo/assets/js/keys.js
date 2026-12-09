/* Chaves do Consagrado: quadro manual com QR, sensor UHF e chave digital. */

(function () {
  "use strict";

  const { ready, escapeHTML, $, $$, toast } = window.Hospede;

  const CROWN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M3.5 18.5h17M4.5 8.5 8 12l4-7 4 7 3.5-3.5L18 18.5H6L4.5 8.5Z"/><circle cx="12" cy="15" r="1"/></svg>';

  const finePointer = window.matchMedia("(pointer: fine)").matches;
  const touchTablet =
    navigator.maxTouchPoints > 0 && Math.min(window.screen.width, window.screen.height) <= 1024;
  const autofocusScan = finePointer && !touchTablet;

  const state = {
    store: null,
    tenant: null,
    filter: "all",
    search: "",
    floor: "all",
    selected: null,
    readerActive: false,
    buffer: "",
    bufferTimer: null,
    lastKey: null
  };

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

  const statusLabel = (status) => state.store.statusLabel(status);

  const keys = () => state.store.state.keys.items;

  const canIssueKeys = () =>
    ["recepcao", "diretoria"].includes(window.Hospede.role || document.body.dataset.role || "recepcao");

  const guestForRoom = (room) => {
    const number = String(room);
    const reservation = (state.store?.state.reservations || []).find(
      (item) =>
        String(item.room) === number &&
        ["in-house", "pre-checkin", "confirmed"].includes(item.status)
    );
    const record = (state.store?.state.rooms || []).find((item) => String(item.number) === number);
    return reservation?.guest?.name || record?.guest || "";
  };

  const renderStats = () => {
    const stats = state.store.keyStats();
    $("#chaves-stats").innerHTML = [
      ["total", stats.total, "chaves manuais"],
      ["guest", stats.guest, "com hóspedes"],
      ["reception", stats.reception, "na recepção"],
      ["overdue", stats.overdue, "em atraso"],
      ["digital", stats.digital, "digitais ativas"]
    ]
      .map(
        ([key, value, label]) =>
          `<div class="chaves-stat${key === "overdue" && value ? " is-alert" : ""}"><strong>${value}</strong><span>${label}</span></div>`
      )
      .join("");
    $("#digital-count").textContent = `${stats.digital} ativa${stats.digital === 1 ? "" : "s"}`;
    $("#sensor-count").textContent = `${stats.present} no quadro · ${stats.absent} fora`;
    $("#board-summary").textContent = `${stats.total} posições`;
  };

  const normalize = (value) =>
    String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

  const filteredKeys = () => {
    const term = normalize(state.search);
    const floor = state.floor;
    return keys().filter((key) => {
      if (state.filter !== "all" && key.status !== state.filter) return false;
      if (floor !== "all" && String(key.room).charAt(0) !== floor) return false;
      if (!term) return true;
      return normalize([key.room, key.holder, key.id, key.qr].join(" ")).includes(term);
    });
  };

  const renderKeyFilterChips = () => {
    const filters = [
      ["all", "Todas"],
      ["reception", "Na recepção"],
      ["guest", "Com hóspede"],
      ["overdue", "Atraso"],
      ["maintenance", "Manutenção"]
    ];
    const host = $("#key-filters");
    if (!host.dataset.ready) {
      host.innerHTML = filters
        .map(
          ([value, label]) =>
            `<button class="room-filter" type="button" data-key-filter="${value}">${label}</button>`
        )
        .join("");
      host.dataset.ready = "1";
    }
    $$("[data-key-filter]").forEach((button) =>
      button.setAttribute("aria-pressed", String(state.filter === button.dataset.keyFilter))
    );
  };

  const renderBoard = () => {
    renderKeyFilterChips();
    const visible = filteredKeys();
    const focusedKey = document.activeElement?.dataset?.key || null;
    const board = $("#key-board");
    const boardScroll = board?.scrollTop || 0;
    if (state.selected && !visible.some((key) => key.id === state.selected)) {
      state.selected = null;
      renderDetail();
    }
    $("#board-summary").textContent =
      visible.length === keys().length
        ? `${keys().length} chaves`
        : `${visible.length} de ${keys().length} chaves`;
    if (!visible.length) {
      $("#key-board").innerHTML = `<p class="chaves-hint">Nenhuma chave neste filtro.</p>`;
      return;
    }
    const floors = [...new Set(visible.map((key) => Number(String(key.room)[0]) || 1))].sort((a, b) => a - b);
    $("#key-board").innerHTML = floors
      .map((floor) => {
        const floorKeys = visible.filter((key) => (Number(String(key.room)[0]) || 1) === floor);
        return `<div class="key-floor"><div class="key-floor__head"><span>${floor}º andar</span><span>${
          floorKeys.length
        } chaves</span></div><div class="key-floor__grid">${floorKeys
          .map(
            (key) =>
              `<button class="key-slot${state.selected === key.id ? " is-selected" : ""}" type="button" data-key="${escapeHTML(
                key.id
              )}" data-status="${escapeHTML(key.status)}" aria-pressed="${state.selected === key.id}">
                <span class="key-slot__sensor" data-sensor="${escapeHTML(key.sensor)}" aria-hidden="true"></span>
                <span class="key-slot__room">${escapeHTML(key.room)}</span>
                <span class="key-slot__state">${escapeHTML(statusLabel(key.status))}</span>
                <span class="key-slot__holder">${escapeHTML(key.holder || "—")}</span>
              </button>`
          )
          .join("")}</div></div>`;
      })
      .join("");
    if (board) board.scrollTop = boardScroll;
    $$("[data-key]").forEach((button) =>
      button.addEventListener("click", () => {
        state.selected = button.dataset.key;
        state.lastKey = state.selected;
        renderDetail();
        renderBoard();
      })
    );
    if (focusedKey) {
      document.querySelector(`[data-key="${focusedKey}"]`)?.focus({ preventScroll: true });
    }
  };

  const selectedKey = () => keys().find((key) => key.id === state.selected) || null;

  const renderDetail = () => {
    const key = selectedKey();
    const status = $("#detail-status");
    const detail = $("#key-detail");
    if (!key) {
      status.textContent = "—";
      detail.innerHTML = `<p class="chaves-hint">Selecione uma posição do quadro.</p>`;
      return;
    }
    status.textContent = statusLabel(key.status);
    detail.innerHTML = `<div class="key-detail__grid">
      <div class="key-detail__row"><span>Quarto</span><span>${escapeHTML(key.room)}</span></div>
      <div class="key-detail__row"><span>Código</span><span>${escapeHTML(key.id)}</span></div>
      <div class="key-detail__row"><span>Hóspede</span><span>${escapeHTML(key.holder || "—")}</span></div>
      <div class="key-detail__row"><span>Sensor</span><span>${key.sensor === "present" ? "No quadro" : "Fora do quadro"}</span></div>
      <div class="key-detail__row"><span>Último evento</span><span>${escapeHTML(key.lastEvent || "—")}</span></div>
      <div class="key-detail__row"><span>Tipo</span><span>Manual · etiqueta QR</span></div>
    </div>
    <div class="key-detail__actions">
      ${
        canIssueKeys()
          ? ["guest", "overdue"].includes(key.status)
            ? `<button class="pms-btn pms-btn--primary" type="button" data-key-action="return">Receber</button>`
            : key.status === "reception"
              ? `<button class="pms-btn pms-btn--primary" type="button" data-key-action="issue">Entregar</button>`
              : ""
          : ""
      }
      <button class="pms-btn" type="button" data-key-action="sensor">Simular sensor</button>
      <button class="pms-btn" type="button" data-key-action="tag">Ver etiqueta</button>
    </div>`;
    $$("[data-key-action]").forEach((button) =>
      button.addEventListener("click", () => {
        const action = button.dataset.keyAction;
        if (action === "issue") {
          state.store.issueKey({ room: key.room, type: "manual", holder: key.holder || "Hóspede" });
          renderAll();
          feedback(`Chave ${key.room} entregue e registrada.`);
        }
        if (action === "return") {
          state.store.returnKey(key.id, "balcão");
          renderAll();
          feedback(`Chave ${key.room} devolvida e baixada no quadro.`);
        }
        if (action === "sensor") {
          state.store.setKeyPresence(key.id, key.sensor !== "present");
          renderAll();
          feedback(`Sensor do quarto ${key.room}: ${key.sensor === "present" ? "no quadro" : "fora do quadro"}.`);
        }
        if (action === "tag") openTag(key);
      })
    );
  };

  const renderDigital = () => {
    const list = state.store.state.keys.digital;
    $("#digital-list").innerHTML =
      list
        .map(
          (key) => `<div class="digital-key">
          <div><strong>Quarto ${escapeHTML(key.room)} · ${escapeHTML(key.guest)}</strong><small>Emitida ${escapeHTML(
            key.issued || "—"
          )} · expira ${escapeHTML(key.expires || "no check-out")}</small></div>
          <div class="digital-key__actions"><span class="digital-key__status${
            key.status === "revoked" ? " is-revoked" : ""
          }">${escapeHTML(statusLabel(key.status))}</span>${
            key.status === "active" && canIssueKeys()
              ? `<button class="pms-btn" type="button" data-revoke="${escapeHTML(key.id)}">Revogar</button>`
              : ""
          }</div></div>`
        )
        .join("") || `<p class="chaves-hint">Nenhuma chave digital ativa.</p>`;
    $$("[data-revoke]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.revokeDigitalKey(button.dataset.revoke);
        renderAll();
        toast("Chave digital revogada.");
      })
    );
  };

  const renderAudit = () => {
    const events = state.store.state.events.filter((event) => event.module === "chaves").slice(0, 14);
    $("#audit-count").textContent = `${events.length} eventos`;
    $("#keys-audit").innerHTML = events
      .map((event) => {
        const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(event.at));
        return `<div class="keys-audit__row"><span class="keys-audit__time">${time}</span><span class="keys-audit__module">${escapeHTML(
          event.title
        )}</span><span>${escapeHTML(event.detail)}</span><span class="keys-audit__code">${escapeHTML(event.code || "")}</span></div>`;
      })
      .join("");
    const sensorEvents = state.store.state.events.filter((event) => /sensor/i.test(event.title + event.detail));
    const last = sensorEvents[0];
    $("#sensor-last").textContent = last
      ? `Último evento: ${last.title} · ${last.detail}`
      : "Último evento: nenhuma movimentação registrada.";
  };

  const deviceStatusLabel = (status) =>
    ({ online: "Online", offline: "Offline", manutencao: "Manutenção" }[status] || status);

  const renderDevices = () => {
    const devices = state.store.keyDevices();
    const online = devices.filter((item) => item.status === "online").length;
    $("#device-summary").textContent = `${devices.length} dispositivos · ${online} online`;
    $("#device-list").innerHTML =
      devices
        .map(
          (device) => `<article class="device-card">
            <div class="device-card__top"><strong>${escapeHTML(device.name)}</strong><span class="device-state device-state--${escapeHTML(
              device.status
            )}">${escapeHTML(deviceStatusLabel(device.status))}</span></div>
            <span class="device-card__type">${escapeHTML(device.type)}</span>
            <p>${escapeHTML(device.room || "Sem área")} · ${escapeHTML(device.serial || "sem série")}</p>
            <small>${escapeHTML(device.note || "Dispositivo cadastrado na demonstração.")}</small>
            <div class="device-card__actions">
              <button class="pms-btn" type="button" data-edit-device="${escapeHTML(device.id)}">Editar</button>
              <button class="pms-btn" type="button" data-remove-device="${escapeHTML(device.id)}">Excluir</button>
            </div>
          </article>`
        )
        .join("") || `<p class="chaves-hint">Nenhum dispositivo cadastrado.</p>`;
  };

  const openDeviceDialog = (device = null) => {
    const form = $("#device-form");
    form.reset();
    form.dataset.deviceId = device?.id || "";
    $("#device-title").textContent = device ? "Editar dispositivo" : "Novo dispositivo";
    if (device) {
      form.elements.name.value = device.name || "";
      form.elements.type.value = device.type || "Fechadura digital";
      form.elements.room.value = device.room || "";
      form.elements.serial.value = device.serial || "";
      form.elements.status.value = device.status || "online";
      form.elements.note.value = device.note || "";
    }
    $("#device-dialog").showModal();
    form.elements.name.focus();
  };

  const renderAll = () => {
    renderStats();
    renderBoard();
    renderDetail();
    renderDigital();
    renderAudit();
    renderDevices();
    if (!$("#scanner-feedback").textContent.trim()) {
      $("#scanner-feedback").textContent = "Aguardando leitura. O quadro está sincronizado.";
    }
  };

  const feedback = (message, error = false) => {
    const box = $("#scanner-feedback");
    box.textContent = message;
    box.classList.toggle("is-error", error);
  };

  const handleScan = (raw, source = "leitor") => {
    const value = String(raw || "").trim();
    if (!value) return;
    let key = null;
    if (value.startsWith("GUEST|")) {
      const [, code, room] = value.split("|");
      const reservation = state.store.getReservationByCode(code);
      if (!reservation || (room && String(room) !== String(reservation.room))) {
        feedback("QR do hóspede não corresponde ao quarto da reserva.", true);
        return;
      }
      key = state.store.manualKeyFor(reservation.room);
      if (key) state.store.returnKey(key.qr, `QR do hóspede · ${source}`);
    } else if (value.startsWith("CG-KEY-") || value.startsWith("CG-")) {
      key = state.store.returnKey(value, `QR · ${source}`);
      if (!key) {
        const reservation = state.store.getReservationByCode(value);
        if (reservation) key = state.store.returnKey(state.store.manualKeyFor(reservation.room)?.qr, `QR da estadia · ${source}`);
      }
    }
    if (!key) {
      feedback(`Código não encontrado: ${value}`, true);
      return;
    }
    state.selected = key.id;
    state.lastKey = key.id;
    renderAll();
    feedback(`Chave ${key.room} recebida. Devolução registrada às ${new Date().toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit"
    })}.`);
    $("#key-scan").value = "";
  };

  let cameraStream = null;
  let cameraTimer = null;

  const stopCamera = () => {
    clearTimeout(cameraTimer);
    cameraTimer = null;
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      cameraStream = null;
    }
    const video = $("#camera-video");
    if (video) video.srcObject = null;
  };

  const startCamera = async () => {
    const video = $("#camera-video");
    const status = $("#camera-status");
    if (!video || !status) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = "Este navegador não abre a câmera. Use o campo de código ou o scanner USB.";
      return;
    }
    stopCamera();
    status.textContent = "Abrindo a câmera...";
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false
      });
      video.srcObject = cameraStream;
      await video.play().catch(() => {});
      const nativeDetector =
        "BarcodeDetector" in window ? new BarcodeDetector({ formats: ["qr_code"] }) : null;
      if (!nativeDetector && typeof window.jsQR !== "function") {
        status.textContent = "Câmera ativa. Este navegador não decodifica QR; use o campo de código.";
        return;
      }
      status.textContent = "Aponte para o QR da chave. A leitura acontece no aparelho.";
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      const scan = async () => {
        if (!cameraStream) return;
        let raw = "";
        try {
          if (nativeDetector) {
            const codes = await nativeDetector.detect(video);
            if (codes.length) raw = String(codes[0].rawValue || "");
          } else if (window.jsQR && context && video.videoWidth) {
            const scale = Math.min(1, 640 / video.videoWidth);
            canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
            canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            const image = context.getImageData(0, 0, canvas.width, canvas.height);
            const code = window.jsQR(image.data, image.width, image.height, {
              inversionAttempts: "attemptBoth"
            });
            if (code?.data) raw = code.data;
          }
        } catch (_error) {
          /* quadro sem leitura, tenta de novo */
        }
        if (raw) {
          stopCamera();
          $("#camera-dialog")?.close();
          handleScan(raw, "câmera");
          return;
        }
        cameraTimer = window.setTimeout(scan, 360);
      };
      scan();
    } catch (_error) {
      status.textContent = "Não foi possível abrir a câmera. Verifique a permissão do navegador.";
    }
  };

  const setupCamera = () => {
    const dialog = $("#camera-dialog");
    if (!dialog) return;
    $("#camera-scan")?.addEventListener("click", () => {
      if (!dialog.open) dialog.showModal();
      startCamera();
    });
    $$("[data-close-camera]").forEach((button) => button.addEventListener("click", () => dialog.close()));
    dialog.addEventListener("close", stopCamera);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  };

  const setupScanner = () => {
    $("#scanner-form").addEventListener("submit", (event) => {
      event.preventDefault();
      handleScan($("#key-scan").value);
    });
    $("#simulate-scan").addEventListener("click", () => {
      const key = keys().find((item) => item.status === "guest" || item.status === "overdue");
      if (!key) {
        feedback("Nenhuma chave com hóspede para simular.", true);
        return;
      }
      handleScan(key.qr);
    });
    $("#reader-toggle").addEventListener("click", () => {
      state.readerActive = !state.readerActive;
      $("#reader-toggle").setAttribute("aria-pressed", String(state.readerActive));
      $("#reader-toggle").textContent = state.readerActive ? "Leitor ativo" : "Ativar leitor";
      $("#reader-status").textContent = state.readerActive ? "Leitor global · aguardando" : "Scanner USB HID · pronto";
      if (state.readerActive && autofocusScan) $("#key-scan").focus();
      toast(state.readerActive ? "Leitor global ativo. O scanner pode disparar de qualquer ponto." : "Leitor global desativado.");
    });
    document.addEventListener("keydown", (event) => {
      if (!state.readerActive) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.key === "Enter") {
        if (state.buffer.length > 3) handleScan(state.buffer);
        state.buffer = "";
        return;
      }
      if (event.key.length === 1) {
        state.buffer += event.key;
        clearTimeout(state.bufferTimer);
        state.bufferTimer = setTimeout(() => (state.buffer = ""), 80);
      }
    });
  };

  const openTag = (key) => {
    const tag = $("#key-tag");
    const brand = state.tenant?.brand || {};
    tag.innerHTML = `<div class="key-tag__pair">
      <span class="key-tag__caption">Frente</span>
      <div class="key-tag__plate key-tag__plate--front">
        <div class="key-tag__side key-tag__side--room">
          <span class="key-tag__label">quarto</span>
          <strong class="key-tag__room">${escapeHTML(key.room)}</strong>
          <span class="key-tag__hint">${escapeHTML(brand.name || "Hotel")}</span>
        </div>
        <div class="key-tag__side key-tag__side--qr">
          <div class="key-tag__qr">${qrSvg(key.qr)}</div>
          <span class="key-tag__code">${escapeHTML(key.qr)}</span>
        </div>
      </div>
      <span class="key-tag__caption">Verso</span>
      <div class="key-tag__plate key-tag__plate--back">
        <div class="key-tag__brand">${CROWN}<span>${escapeHTML(brand.name || "Hotel")}</span></div>
        <p class="key-tag__note">Devolver na recepção</p>
        <span class="key-tag__micro">${escapeHTML(brand.city || "")}${brand.state ? ` · ${escapeHTML(brand.state)}` : ""}</span>
      </div>
    </div>`;
    $("#tag-dialog").showModal();
  };

  const setupDialogs = () => {
    const issue = $("#issue-dialog");
    const syncIssueHolder = () => {
      const room = $("#issue-room").value;
      $("#issue-holder").value = guestForRoom(room) || "Hóspede";
    };
    $("#issue-room").addEventListener("change", syncIssueHolder);
    $("#issue-key").addEventListener("click", () => {
      if (!canIssueKeys()) {
        toast("Emissão de chave disponível para recepção e Diretoria.");
        return;
      }
      const options = keys()
        .map(
          (key) =>
            `<option value="${escapeHTML(key.room)}">Quarto ${escapeHTML(key.room)} · ${escapeHTML(
              statusLabel(key.status)
            )}</option>`
        )
        .join("");
      $("#issue-room").innerHTML = options;
      const first = keys().find((key) => key.status === "reception") || keys()[0];
      if (first) $("#issue-room").value = first.room;
      syncIssueHolder();
      issue.showModal();
    });
    $$("[data-close-issue]").forEach((button) => button.addEventListener("click", () => issue.close()));
    $("#issue-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const room = $("#issue-room").value;
      const type = $("#issue-type").value;
      const holder = $("#issue-holder").value.trim() || "Hóspede";
      const key = state.store.issueKey({ room, type, holder });
      if (!key) {
        toast("Não foi possível emitir a chave.");
        return;
      }
      state.selected = key.id || null;
      issue.close();
      renderAll();
      toast(type === "digital" ? `Chave digital do quarto ${room} emitida.` : `Chave manual do quarto ${room} entregue.`);
    });
    $$("[data-close-tag]").forEach((button) => button.addEventListener("click", () => $("#tag-dialog").close()));
    $("#print-tag").addEventListener("click", () => window.print());
    $("#tag-dialog").addEventListener("click", (event) => {
      if (event.target === $("#tag-dialog")) $("#tag-dialog").close();
    });
  };

  const setupSensors = () => {
    $("#simulate-removal").addEventListener("click", () => {
      const key =
        selectedKey() ||
        keys().find((item) => item.status === "reception" && item.sensor === "present") ||
        keys()[0];
      if (!key) return;
      state.store.setKeyPresence(key.id, false);
      state.selected = key.id;
      renderAll();
      feedback(`Sensor: chave ${key.room} saiu do quadro.`);
    });
    $("#simulate-return").addEventListener("click", () => {
      const key =
        selectedKey() ||
        keys().find((item) => item.sensor === "absent" && item.status !== "maintenance") ||
        keys()[0];
      if (!key) return;
      state.store.setKeyPresence(key.id, true);
      state.selected = key.id;
      renderAll();
      feedback(`Sensor: chave ${key.room} voltou ao quadro.`);
    });
  };

  ready.then(async ({ tenant }) => {
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    const scanMode = $("#scan-mode");
    if (scanMode) scanMode.href = `scan.html?tenant=${encodeURIComponent(tenant.slug)}`;
    const first = keys().find((key) => key.status === "guest") || keys()[0];
    state.selected = first?.id || null;
    renderAll();
    const issueButton = $("#issue-key");
    if (issueButton) issueButton.hidden = !canIssueKeys();
    requestAnimationFrame(() => window.Hospede.animateNumbers($$("#chaves-stats .chaves-stat strong")));
    if (autofocusScan) {
      requestAnimationFrame(() => $("#key-scan")?.focus({ preventScroll: true }));
    }
    const floorSelect = $("#key-floor");
    const availableFloors = [...new Set(keys().map((key) => Number(String(key.room).charAt(0)) || 1))].sort((a, b) => a - b);
    floorSelect.innerHTML = `<option value="all">Todos os andares</option>${availableFloors
      .map((floor) => `<option value="${floor}">${floor}º andar</option>`)
      .join("")}`;
    $("#key-filters").addEventListener("click", (event) => {
      const button = event.target.closest("[data-key-filter]");
      if (!button) return;
      state.filter = button.dataset.keyFilter;
      renderBoard();
    });
    $("#key-search").addEventListener("input", (event) => {
      state.search = event.target.value;
      renderBoard();
    });
    $("#key-floor").addEventListener("change", (event) => {
      state.floor = event.target.value;
      renderBoard();
    });
    setupScanner();
    setupCamera();
    setupDialogs();
    const scanParam = new URLSearchParams(location.search).get("scan");
    if (scanParam === "1") {
      window.setTimeout(() => $("#camera-scan")?.click(), 350);
    } else if (scanParam) {
      window.setTimeout(() => handleScan(scanParam), 350);
    }
    setupSensors();
    $("#new-device").addEventListener("click", () => openDeviceDialog());
    $$("[data-close-device]").forEach((button) =>
      button.addEventListener("click", () => $("#device-dialog").close())
    );
    $("#device-dialog").addEventListener("click", (event) => {
      if (event.target === $("#device-dialog")) $("#device-dialog").close();
    });
    document.addEventListener("click", (event) => {
      const edit = event.target.closest("[data-edit-device]");
      if (edit) {
        const device = state.store.keyDevices().find((item) => item.id === edit.dataset.editDevice);
        if (device) openDeviceDialog(device);
        return;
      }
      const remove = event.target.closest("[data-remove-device]");
      if (remove) {
        const device = state.store.keyDevices().find((item) => item.id === remove.dataset.removeDevice);
        if (!device) return;
        if (!window.confirm(`Excluir ${device.name}?`)) return;
        state.store.removeKeyDevice(device.id);
        renderAll();
        toast(`${device.name} removido.`);
      }
    });
    $("#device-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      const id = form.dataset.deviceId;
      const device = id ? state.store.updateKeyDevice(id, data) : state.store.addKeyDevice(data);
      if (!device) {
        toast("Informe o nome do dispositivo.");
        return;
      }
      form.dataset.deviceId = "";
      $("#device-dialog").close();
      renderAll();
      toast(`${device.name} ${id ? "atualizado" : "cadastrado"}.`);
    });
    state.store.subscribe(() => renderAll());
    state.store.onStorage();
  });
})();
