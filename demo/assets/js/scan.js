/* Modo leitor de chaves: lê o QR da plaqueta, identifica a chave no store
   e registra a devolução na hora. Também aceita código digitado e o QR do
   app do hóspede. A imagem não sai do aparelho. */

(function () {
  "use strict";

  const { ready, escapeHTML, $, toast } = window.Hospede;
  const params = new URLSearchParams(location.search);

  const state = {
    store: null,
    tenant: null,
    stream: null,
    detector: null,
    canvas: null,
    context: null,
    timer: null,
    busy: false
  };

  const clock = (value = new Date()) =>
    new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(value);

  const setState = (message, error = false) => {
    const element = $("#scan-state");
    if (!element) return;
    element.textContent = message;
    element.classList.toggle("is-error", Boolean(error));
  };

  const stopCamera = () => {
    clearTimeout(state.timer);
    state.timer = null;
    if (state.stream) {
      state.stream.getTracks().forEach((track) => track.stop());
      state.stream = null;
    }
    const video = $("#scan-video");
    if (video) video.srcObject = null;
    $("#scan-camera")?.classList.remove("is-live");
  };

  const showResult = ({ tone = "ok", kicker, room, title, body, code, time }) => {
    const result = $("#scan-result");
    if (!result) return;
    result.className = `scan-result${tone === "error" ? " is-error" : ""}${tone === "warn" ? " is-warn" : ""}`;
    result.innerHTML = `<div class="scan-result__top"><span class="scan-result__kicker">${escapeHTML(
      kicker || "Leitura"
    )}</span><span class="scan-result__time">${escapeHTML(time || clock())}</span></div>${
      room ? `<strong class="scan-result__room">${escapeHTML(room)}</strong>` : ""
    }<p class="scan-result__title">${escapeHTML(title)}</p><p class="scan-result__body">${escapeHTML(
      body
    )}</p>${code ? `<span class="scan-result__code">${escapeHTML(code)}</span>` : ""}`;
    result.hidden = false;
    const camera = $("#scan-camera");
    if (camera) camera.hidden = true;
    const start = $("#scan-start");
    if (start) start.hidden = true;
    const simulate = $("#scan-simulate");
    if (simulate) simulate.hidden = true;
    const again = $("#scan-again");
    if (again) again.hidden = false;
  };

  const reset = () => {
    const result = $("#scan-result");
    if (result) result.hidden = true;
    const camera = $("#scan-camera");
    if (camera) camera.hidden = false;
    const start = $("#scan-start");
    if (start) start.hidden = false;
    const simulate = $("#scan-simulate");
    if (simulate) simulate.hidden = false;
    const again = $("#scan-again");
    if (again) again.hidden = true;
    const input = $("#scan-code");
    if (input) input.value = "";
    setState("Aponte para o QR da chave.");
    startCamera();
  };

  const fail = (message, code = "") => {
    showResult({
      tone: "error",
      kicker: "Não reconhecida",
      title: message,
      body: "Confira se é uma chave do Hotel Consagrado ou use o código impresso na plaqueta.",
      code
    });
    state.busy = false;
  };

  const processCode = (raw) => {
    if (state.busy) return;
    const value = String(raw || "").trim();
    if (!value) return;
    state.busy = true;
    stopCamera();

    let key = null;
    let reservation = null;
    if (value.startsWith("GUEST|")) {
      const [, code, room] = value.split("|");
      reservation = state.store.getReservationByCode(code);
      if (!reservation) {
        fail("QR do hóspede não corresponde a uma reserva.", value);
        return;
      }
      if (room && String(room) !== String(reservation.room)) {
        fail("O QR do hóspede não corresponde ao quarto da reserva.", value);
        return;
      }
      key = state.store.manualKeyFor(reservation.room);
    } else {
      key = state.store.state.keys.items.find((item) => item.qr === value || item.id === value) || null;
      if (!key) {
        reservation = state.store.getReservationByCode(value);
        if (reservation) key = state.store.manualKeyFor(reservation.room);
      }
    }

    if (!key) {
      fail(`Chave não encontrada: ${value}`, value);
      return;
    }

    const previous = key.status;
    if (["guest", "overdue"].includes(previous)) {
      state.store.returnKey(key.id, "câmera");
    }
    const returned = ["guest", "overdue"].includes(previous);
    const tone = returned ? "ok" : previous === "reception" ? "warn" : previous === "maintenance" ? "warn" : "ok";
    const title = returned
      ? "Chave devolvida"
      : previous === "reception"
        ? "Chave já está na recepção"
        : previous === "maintenance"
          ? "Chave em manutenção"
          : "Chave identificada";
    const body = returned
      ? `Devolução registrada às ${clock()}. O quadro da recepção já foi atualizado.`
      : previous === "reception"
        ? "Nenhuma devolução nova foi necessária."
        : previous === "maintenance"
          ? "A chave está em manutenção; confira antes de liberar para um hóspede."
          : "A chave foi identificada, mas não mudou de status.";

    showResult({
      tone,
      kicker: returned ? "Devolução registrada" : "Chave identificada",
      room: key.room,
      title,
      body,
      code: key.qr,
      time: clock()
    });
    navigator.vibrate?.(80);
    state.busy = false;
  };

  const scanLoop = async () => {
    if (!state.stream || state.busy) return;
    const video = $("#scan-video");
    if (!video) return;
    let raw = "";
    try {
      if (state.detector) {
        const codes = await state.detector.detect(video);
        if (codes.length) raw = String(codes[0].rawValue || "").trim();
      } else if (window.jsQR && state.context && video.videoWidth) {
        const scale = Math.min(1, 640 / video.videoWidth);
        state.canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        state.canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        state.context.drawImage(video, 0, 0, state.canvas.width, state.canvas.height);
        const image = state.context.getImageData(0, 0, state.canvas.width, state.canvas.height);
        const code = window.jsQR(image.data, image.width, image.height, {
          inversionAttempts: "attemptBoth"
        });
        if (code?.data) raw = code.data.trim();
      }
    } catch (_error) {
      /* quadro sem leitura, tenta de novo */
    }
    if (raw) {
      processCode(raw);
      return;
    }
    state.timer = window.setTimeout(scanLoop, 340);
  };

  const startCamera = async () => {
    if (state.stream || state.busy) return;
    const nativeDetector = "BarcodeDetector" in window;
    if (!nativeDetector && typeof window.jsQR !== "function") {
      setState("Este navegador não lê QR pela câmera. Use o campo abaixo ou o scanner USB.", true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setState("Este navegador não abre a câmera. Use o campo abaixo ou o scanner USB.", true);
      return;
    }
    setState("Abrindo a câmera...");
    try {
      state.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false
      });
      const video = $("#scan-video");
      video.srcObject = state.stream;
      await video.play().catch(() => {});
      $("#scan-camera")?.classList.add("is-live");
      setState("Aponte para o QR da chave.");
      if (nativeDetector) {
        state.detector = new BarcodeDetector({ formats: ["qr_code"] });
      } else {
        state.canvas = state.canvas || document.createElement("canvas");
        state.context = state.context || state.canvas.getContext("2d", { willReadFrequently: true });
        setState("Aponte para o QR da chave. Leitura em modo compatível.");
      }
      scanLoop();
    } catch (_error) {
      state.stream = null;
      setState("Não foi possível abrir a câmera. Toque em Ativar câmera ou use o código.", true);
    }
  };

  ready.then(({ tenant }) => {
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    const slug = encodeURIComponent(tenant.slug);
    ["#scan-board-link", "#scan-board"].forEach((selector) => {
      const link = $(selector);
      if (link) link.href = `chaves.html?tenant=${slug}`;
    });

    $("#scan-start")?.addEventListener("click", startCamera);
    $("#scan-again")?.addEventListener("click", reset);
    $("#scan-simulate")?.addEventListener("click", () => {
      const key = state.store.state.keys.items.find((item) => ["guest", "overdue"].includes(item.status));
      if (!key) {
        toast("Nenhuma chave com hóspede para simular.");
        return;
      }
      processCode(key.qr);
    });
    $("#scan-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = $("#scan-code")?.value || "";
      if (!value.trim()) return;
      processCode(value);
    });

    const code = params.get("code") || params.get("scan") || params.get("key");
    if (code) {
      processCode(code);
      return;
    }
    window.setTimeout(() => {
      if (!state.stream && !state.busy) startCamera();
    }, 500);
  });
})();
