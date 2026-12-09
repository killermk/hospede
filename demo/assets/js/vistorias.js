/* Vistorias: checklist por rota, três respostas, foto no item reprovado e laudo imprimível. */

(function () {
  "use strict";

  const { ready, escapeHTML, $, $$, toast } = window.Hospede;
  const DATA = window.VISTORIA_DATA;
  const COARSE =
    window.matchMedia?.("(pointer: coarse)").matches || (navigator.maxTouchPoints || 0) > 0;

  const state = {
    tenant: null,
    store: null,
    room: "",
    type: "V1",
    areas: new Set(),
    answers: {},
    photos: {},
    thumbs: {},
    photoItem: null,
    extras: [],
    extraDrafts: [],
    extraDraft: { photo: "", thumb: "" },
    finished: null
  };

  /* ---------- armazenamento ---------- */

  const storeKey = () => `hospede:vistorias:v1:${state.tenant?.slug || "demo"}`;

  const loadSaved = () => {
    try {
      return JSON.parse(localStorage.getItem(storeKey()) || "[]");
    } catch (_error) {
      return [];
    }
  };

  const saveInspection = (record) => {
    const list = loadSaved();
    list.unshift(record);
    localStorage.setItem(storeKey(), JSON.stringify(list.slice(0, 60)));
  };

  const dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open("hospede-vistorias", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("photos", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  const putPhoto = async (id, dataUrl) => {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction("photos", "readwrite");
      tx.objectStore("photos").put({ id, dataUrl });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  };

  const getPhoto = async (id) => {
    const db = await dbPromise;
    return new Promise((resolve) => {
      const request = db.transaction("photos").objectStore("photos").get(id);
      request.onsuccess = () => resolve(request.result?.dataUrl || "");
      request.onerror = () => resolve("");
    });
  };

  /* ---------- itens ---------- */

  const activeZones = () => DATA.zones.map((zone) => ({ ...zone, optional: false }));

  const allItems = () => activeZones().flatMap((zone) => zone.items.map((item) => ({ ...item, zone })));

  const itemState = (id) => state.answers[id] || { answer: "", note: "" };

  const answer = (id, value) => {
    state.answers[id] = { ...itemState(id), answer: value };
    if (value !== "sim") state.answers[id].note = state.answers[id].note || "";
    $(`[data-item="${id}"]`)?.classList.remove("is-missing");
    renderChecklist();
  };

  /* ---------- render ---------- */

  const roomRecords = () => state.store?.state?.rooms || [];

  const roomRecord = () => roomRecords().find((room) => room.number === state.room) || null;

  const roomEligible = () => roomRecord()?.status === "vistoria";

  const currentStaff = () => {
    let id = "";
    try {
      id = localStorage.getItem("hospede:demo:staff") || "";
    } catch (_error) {
      id = "";
    }
    const staff = state.store?.state?.staff || [];
    return staff.find((person) => person.id === id) || staff.find((person) => person.role === "Recepção") || null;
  };

  const operatorLabel = () => {
    const staff = currentStaff();
    if (staff) return `${staff.role} · ${staff.name}`;
    return window.Hospede.role === "diretoria" ? "Diretoria · Camila" : "Recepção · Ana";
  };

  const stageFor = () => {
    const room = roomRecord();
    if (!room || room.status !== "vistoria") return "";
    return room.inspectionStage === "release" ? "V2" : "V1";
  };

  const applyGate = () => {
    const eligible = roomEligible();
    ["vst-check-card", "vst-areas-card", "vst-extra"].forEach((id) => {
      const element = document.getElementById(id);
      if (!element) return;
      element.classList.toggle("vst-locked", !eligible);
      element.setAttribute("aria-disabled", String(!eligible));
    });
    const gate = $("#vst-gate");
    if (gate) gate.hidden = eligible;
    $("#vst-finish").disabled = !eligible;
    const type = $("#vst-type");
    if (type) {
      type.value = stageFor() || "V1";
      type.disabled = true;
      type.setAttribute("aria-readonly", "true");
    }
  };

  const renderRooms = () => {
    // Só entra na lista o que já passou pelo check-out, está liberado ou voltou da manutenção.
    const rooms = roomRecords().filter((room) => ["vistoria", "livre", "manutencao"].includes(room.status));
    $("#vst-room").innerHTML =
      `<option value="">Selecione…</option>` +
      rooms
        .map((room) => {
          const label =
            room.status === "vistoria"
              ? room.inspectionStage === "release"
                ? "em vistoria · liberação"
                : "em vistoria · pós check-out"
              : room.status === "manutencao"
                ? "em manutenção"
                : "livre";
          return `<option value="${escapeHTML(room.number)}">Quarto ${escapeHTML(room.number)} · ${label}</option>`;
        })
        .join("");
    if (!rooms.length) {
      $("#vst-room").innerHTML = `<option value="">Nenhum quarto em vistoria</option>`;
    }
    $("#vst-room").value = state.room || "";
    applyGate();
  };

  const renderAreas = () => {
    $("#vst-areas").innerHTML = DATA.optionalAreas
      .map(
        (area) => `<label class="vst-area">
          <input type="checkbox" value="${escapeHTML(area.id)}" ${state.areas.has(area.id) ? "checked" : ""}>
          <span>${escapeHTML(area.name)}</span>
        </label>`
      )
      .join("");
    $$("#vst-areas input").forEach((input) =>
      input.addEventListener("change", () => {
        const id = input.value;
        if (input.checked) {
          state.areas.add(id);
        } else {
          const saved = state.extras.filter((item) => item.area === id).length;
          const drafts = state.extraDrafts.filter((item) => item.area === id).length;
          if (saved + drafts > 0) {
            const ok = window.confirm(
              `Esta área tem ${saved + drafts} avaria(s) registrada(s). Desmarcar apaga tudo. Continuar?`
            );
            if (!ok) {
              input.checked = true;
              return;
            }
            state.extras = state.extras.filter((item) => item.area !== id);
            state.extraDrafts = state.extraDrafts.filter((item) => item.area !== id);
          }
          state.areas.delete(id);
        }
        renderChecklist();
        renderExtras();
      })
    );
  };

  const renderChecklist = () => {
    const zones = activeZones();
    $("#vst-checklist").innerHTML = zones
      .map(
        (zone) => `<section class="vst-zone">
          <div class="vst-zone__head">
            <h3>${escapeHTML(zone.name)}</h3>
            <span>${zone.items.length} itens</span>
          </div>
          ${zone.items
            .map((item) => {
              const current = itemState(item.id);
              const photoId = state.photos[item.id];
              return `<article class="vst-item${current.answer === "sim" ? " is-fail" : ""}${
                current.answer === "nao" ? " is-ok" : ""
              }" data-item="${escapeHTML(item.id)}">
                <div class="vst-item__row">
                  <span class="vst-item__grade vst-item__grade--${escapeHTML(item.grade)}">${escapeHTML(
                    item.grade
                  )}</span>
                  <p class="vst-item__label">${escapeHTML(item.label)}${
                    current.answer === "nao" ? `<span class="vst-check" aria-hidden="true">✔</span>` : ""
                  }</p>
                  <div class="vst-item__answers" role="group" aria-label="${escapeHTML(item.label)}">
                    <button type="button" data-answer="sim" class="${
                      current.answer === "sim" ? "is-on" : ""
                    }">SIM</button>
                    <button type="button" data-answer="nao" class="${
                      current.answer === "nao" ? "is-on" : ""
                    }">NÃO</button>
                    <button type="button" data-answer="na" class="${
                      current.answer === "na" ? "is-on" : ""
                    }">N/A</button>
                  </div>
                </div>
                ${
                  current.answer === "sim"
                    ? `<div class="vst-item__detail">
                        <label>Descreva a avaria
                          <textarea data-note rows="2" maxlength="280" placeholder="O que foi encontrado">${escapeHTML(
                            current.note || ""
                          )}</textarea>
                        </label>
                        <div class="vst-item__photo">
                          ${
                            state.thumbs[item.id]
                              ? `<img class="vst-thumb" src="${state.thumbs[item.id]}" alt="Foto anexada ao item ${escapeHTML(
                                  item.label
                                )}">`
                              : ""
                          }
                          <button class="vst-photo-btn" type="button" data-photo-open="${escapeHTML(item.id)}">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 8h3.2L8 5.6h8L17.8 8H21v11H3z"></path><circle cx="12" cy="13.2" r="3.4"></circle></svg>
                            <span>${state.thumbs[item.id] ? "Trocar foto" : "Adicionar foto"}</span>
                          </button>
                          ${
                            state.thumbs[item.id]
                              ? `<button class="vst-photo-remove" type="button" data-photo-remove="${escapeHTML(
                                  item.id
                                )}">Remover</button>`
                              : ""
                          }
                          ${
                            state.photoItem === item.id
                              ? `<div class="vst-photo-menu">
                                  ${
                                    COARSE
                                      ? `<button class="vst-photo-option" type="button" data-photo-source="camera" data-item="${escapeHTML(
                                          item.id
                                        )}">
                                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 8h3.2L8 5.6h8L17.8 8H21v11H3z"></path><circle cx="12" cy="13.2" r="3.4"></circle></svg>
                                          <span>Tirar foto</span>
                                        </button>`
                                      : ""
                                  }
                                  <button class="vst-photo-option" type="button" data-photo-source="gallery" data-item="${escapeHTML(
                                    item.id
                                  )}">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1.5"></rect><circle cx="8.5" cy="10" r="1.6"></circle><path d="m4 18 5.5-5.5L14 17l2.5-2.5L20 18"></path></svg>
                                    <span>Escolher da galeria</span>
                                  </button>
                                  <button class="vst-photo-option vst-photo-option--ghost" type="button" data-photo-cancel>
                                    <span>Cancelar</span>
                                  </button>
                                </div>
                                <input type="file" accept="image/*" capture="environment" data-photo-camera="${escapeHTML(
                                  item.id
                                )}" hidden>
                                <input type="file" accept="image/*" data-photo-gallery="${escapeHTML(
                                  item.id
                                )}" hidden>`
                              : ""
                          }
                        </div>
                      </div>`
                    : ""
                }
              </article>`;
            })
            .join("")}
        </section>`
      )
      .join("");

    $$("#vst-checklist [data-answer]").forEach((button) => {
      const id = button.closest("[data-item]").dataset.item;
      button.addEventListener("click", () => answer(id, button.dataset.answer));
    });

    $$("#vst-checklist [data-note]").forEach((input) => {
      const id = input.closest("[data-item]").dataset.item;
      input.addEventListener("input", () => {
        state.answers[id] = { ...itemState(id), note: input.value };
        if (input.value.trim()) input.closest(".vst-item")?.classList.remove("is-missing");
      });
    });

    $$("#vst-checklist [data-photo-open]").forEach((button) => {
      button.addEventListener("click", () => openPhoto(button.dataset.photoOpen));
    });

    $$("#vst-checklist [data-photo-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        const id = button.dataset.photoRemove;
        delete state.photos[id];
        delete state.thumbs[id];
        renderChecklist();
      });
    });

    $$("#vst-checklist [data-photo-source]").forEach((button) => {
      button.addEventListener("click", () => {
        const id = button.dataset.item;
        const selector = button.dataset.photoSource === "camera" ? "data-photo-camera" : "data-photo-gallery";
        const input = $$(`#vst-checklist [${selector}]`).find(
          (element) => element.getAttribute(selector) === id
        );
        input?.click();
      });
    });

    $$("#vst-checklist [data-photo-cancel]").forEach((button) =>
      button.addEventListener("click", () => {
        state.photoItem = null;
        renderChecklist();
      })
    );

    $$("#vst-checklist [data-photo-camera], #vst-checklist [data-photo-gallery]").forEach((input) =>
      input.addEventListener("change", async () => {
        const file = input.files?.[0];
        if (!file || !state.photoItem) return;
        const dataUrl = await compress(file);
        const photoId = `${state.room}-${state.type}-${state.photoItem}-${Date.now()}`;
        await putPhoto(photoId, dataUrl);
        state.photos[state.photoItem] = photoId;
        state.thumbs[state.photoItem] = dataUrl;
        state.photoItem = null;
        renderChecklist();
      })
    );

    renderProgress();
  };

  const renderProgress = () => {
    const items = allItems();
    const done = items.filter((item) => itemState(item.id).answer).length;
    const fails = items.filter((item) => itemState(item.id).answer === "sim");
    const critical = fails.filter((item) => item.grade === "P1").length;
    $("#vst-progress").innerHTML = `<strong>${done}/${items.length}</strong> verificados · <strong>${fails.length}</strong> com falha${
      critical ? ` · <strong class="is-critical">${critical} crítica(s)</strong>` : ""
    }`;
    const count = $("#vst-check-count");
    if (count) count.textContent = `${done}/${items.length}`;
    $("#vst-finish").disabled = !roomEligible();
  };

  const compress = (file) =>
    new Promise((resolve) => {
      const image = new Image();
      const reader = new FileReader();
      reader.onload = () => {
        image.onload = () => {
          const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.7));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

  /* ---------- conclusão e laudo ---------- */

  const protocol = () => {
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 12);
    return `VST-${state.room}-${state.type}-${stamp}`;
  };

  const countMissing = () =>
    allItems().reduce((total, item) => {
      const current = itemState(item.id);
      if (!current.answer) return total + 1;
      if (current.answer === "sim" && !String(current.note || "").trim()) return total + 1;
      return total;
    }, 0);

  const findMissing = () => {
    for (const item of allItems()) {
      const current = itemState(item.id);
      if (!current.answer) return { type: "answer", item };
      if (current.answer === "sim" && !String(current.note || "").trim()) return { type: "note", item };
    }
    return null;
  };

  const blocker = () => {
    if (!roomEligible()) {
      toast(
        state.room
          ? `Quarto ${state.room} não está liberado para vistoria.`
          : "Escolha um quarto liberado para vistoria."
      );
      $("#vst-room").focus();
      return true;
    }
    if (draftsWithContent()) {
      toast("Salve ou exclua a avaria em aberto antes de concluir.");
      $("#vst-extra-list [data-draft-title]")?.focus();
      return true;
    }
    const missing = findMissing();
    if (!missing) return false;

    const row = $(`[data-item="${missing.item.id}"]`);
    row?.classList.add("is-missing");
    row?.scrollIntoView({ block: "center" });
    const rest = countMissing();
    if (missing.type === "note") {
      row?.querySelector("textarea[data-note]")?.focus();
      toast(`Descreva a avaria em "${missing.item.label}". ${rest} campo(s) pendente(s).`);
    } else {
      row?.querySelector('[data-answer="sim"]')?.focus();
      toast(`Falta responder "${missing.item.label}". ${rest} campo(s) pendente(s).`);
    }
    return true;
  };

  const finish = () => {
    if (blocker()) return;
    const items = allItems();
    const fails = items
      .filter((item) => itemState(item.id).answer === "sim")
      .map((item) => ({ ...item, note: itemState(item.id).note || "", photo: state.photos[item.id] || "" }));

    state.extras.forEach((extra) => {
      fails.push({
        id: extra.id,
        label: extra.title,
        grade: "—",
        zone: DATA.optionalAreas.find((area) => area.id === extra.area)?.name || "Checklist adicional",
        note: extra.note
          ? `${extra.note} · relatado por ${extra.reportedBy || "—"}`
          : `relatado por ${extra.reportedBy || "—"}`,
        photo: extra.photo || ""
      });
    });
    const lastV1 = state.type === "V2" ? loadSaved().find((item) => item.room === state.room && item.type === "V1") : null;
    const comparison = lastV1
      ? {
          base: lastV1.id,
          resolved: (lastV1.fails || [])
            .filter((item) => !fails.some((now) => now.id === item.id))
            .map((item) => item.label),
          stillOpen: (lastV1.fails || [])
            .filter((item) => fails.some((now) => now.id === item.id))
            .map((item) => item.label),
          added: fails
            .filter((item) => !(lastV1.fails || []).some((before) => before.id === item.id))
            .map((item) => item.label)
        }
      : null;

    const record = {
      id: protocol(),
      room: state.room,
      type: state.type,
      areas: [...state.areas],
      at: new Date().toISOString(),
      operator: operatorLabel(),
      total: items.length,
      fails: fails.map(({ id, label, grade, note, photo, zone }) => ({
        id,
        label,
        grade,
        note,
        photo,
        zone: zone.name
      })),
      notApplicable: items.filter((item) => itemState(item.id).answer === "na").length,
      comparison
    };
    state.finished = record;
    saveInspection({ ...record, fails: record.fails.map(({ photo, ...rest }) => rest) });
    renderReport(record);
    const critical = record.fails.filter((item) => item.grade === "P1").length;
    const room = roomRecord();
    if (room) {
      room.inspectionHistory = room.inspectionHistory || [];
      room.inspectionHistory.unshift({
        stage: record.type,
        result: critical ? "fail" : "pass",
        at: record.at,
        by: record.operator,
        protocol: record.id
      });
    }
    state.store.setRoomStatus(state.room, critical ? "manutencao" : "livre");
    if (fails.length) $("#vst-dialog").showModal();
    else toast("Vistoria concluída sem falhas. Quarto liberado.");
  };

  const renderReport = (record) => {
    const critical = record.fails.filter((item) => item.grade === "P1");
    $("#vst-report").innerHTML = `
      <div class="vst-report" id="vst-print">
        <header class="vst-report__head">
          <div>
            <p class="pms-top__eyebrow">Laudo de vistoria</p>
            <h2>Quarto ${escapeHTML(record.room)} · ${escapeHTML(record.type)}</h2>
          </div>
          <div class="vst-report__meta">
            <span>Protocolo <strong>${escapeHTML(record.id)}</strong></span>
            <span>${new Date(record.at).toLocaleString("pt-BR")}</span>
            <span>Vistoriado por ${escapeHTML(record.operator)}</span>
          </div>
        </header>
        <div class="vst-report__summary">
          <div><strong>${record.total}</strong><span>itens verificados</span></div>
          <div><strong>${record.total - record.fails.length - record.notApplicable}</strong><span>aprovados</span></div>
          <div><strong>${record.fails.length}</strong><span>com falha</span></div>
          <div><strong>${record.notApplicable}</strong><span>não aplicáveis</span></div>
        </div>
        ${
          record.fails.length
            ? `<table class="vst-report__table">
                <thead><tr><th>Zona</th><th>Item</th><th>Grav.</th><th>Descrição</th><th>Foto</th></tr></thead>
                <tbody>
                  ${record.fails
                    .map(
                      (item) => `<tr>
                        <td>${escapeHTML(item.zone)}</td>
                        <td>${escapeHTML(item.label)}</td>
                        <td><span class="vst-item__grade vst-item__grade--${escapeHTML(item.grade)}">${escapeHTML(
                          item.grade
                        )}</span></td>
                        <td>${escapeHTML(item.note || "—")}</td>
                        <td><span class="vst-photo" data-photo-id="${escapeHTML(item.photo || "")}">${
                          item.photo ? "carregando" : "—"
                        }</span></td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>`
            : `<p class="vst-report__clean">Nenhuma falha encontrada. Quarto apto à liberação.</p>`
        }
        ${
          record.comparison
            ? `<div class="vst-compare">
                <h3>Comparação com a V1 ${escapeHTML(record.comparison.base)}</h3>
                <p class="vst-compare__counts"><strong>${
                  record.comparison.resolved.length
                }</strong> corrigido(s) · <strong>${record.comparison.stillOpen.length}</strong> ainda aberto(s) · <strong>${
                  record.comparison.added.length
                }</strong> novo(s)</p>
                ${
                  record.comparison.stillOpen.length
                    ? `<p><strong>Ainda abertos:</strong> ${escapeHTML(record.comparison.stillOpen.join("; "))}</p>`
                    : ""
                }
                ${
                  record.comparison.added.length
                    ? `<p><strong>Novos:</strong> ${escapeHTML(record.comparison.added.join("; "))}</p>`
                    : ""
                }
                ${
                  record.comparison.resolved.length
                    ? `<p><strong>Corrigidos:</strong> ${escapeHTML(record.comparison.resolved.join("; "))}</p>`
                    : ""
                }
              </div>`
            : ""
        }
        <div class="vst-report__decision">
          <p><strong>Decisão:</strong> ${
            critical.length
              ? `manter bloqueado — ${critical.length} falha(s) crítica(s)`
              : record.fails.length
                ? "liberar após correção dos itens apontados"
                : "liberar"
          }</p>
          <p><strong>Registrado por:</strong> ${escapeHTML(record.operator)}</p>
        </div>
      </div>
      <div class="vst-report__actions">
        <button class="pms-btn pms-btn--primary" type="button" id="vst-print-btn">Imprimir ou salvar em PDF</button>
        <button class="pms-btn" type="button" id="vst-new">Nova vistoria</button>
      </div>`;

    $$("#vst-report .vst-photo").forEach(async (span) => {
      const id = span.dataset.photoId;
      if (!id) return;
      const dataUrl = await getPhoto(id);
      span.innerHTML = dataUrl ? `<img src="${dataUrl}" alt="Foto da falha">` : "—";
    });

    $("#vst-print-btn").addEventListener("click", () => window.print());
    $("#vst-new").addEventListener("click", () => {
      state.answers = {};
      state.photos = {};
      state.thumbs = {};
      state.extraDrafts = [];
      state.finished = null;
      $("#vst-report").innerHTML = "";
      renderRooms();
      renderChecklist();
      renderExtras();
    });
  };

  /* ---------- checklist adicional ---------- */

  const draftsWithContent = () =>
    state.extraDrafts.some(
      (draft) => draft.title.trim() || draft.note.trim() || draft.reporter.trim() || draft.photo
    );

  const readDrafts = () => {
    $$("#vst-extra-list [data-draft]").forEach((card) => {
      const draft = state.extraDrafts.find((item) => item.id === card.dataset.draft);
      if (!draft) return;
      draft.title = card.querySelector("[data-draft-title]").value;
      draft.note = card.querySelector("[data-draft-note]").value;
      draft.reporter = card.querySelector("[data-draft-reporter]").value;
    });
  };

  const renderExtras = () => {
    const total = state.extras.length + state.extraDrafts.length;
    $("#vst-extra-count").textContent = `${total} avaria${total === 1 ? "" : "s"}`;

    const areaName = (id) => DATA.optionalAreas.find((area) => area.id === id)?.name || id;

    const savedCard = (extra) => `<article class="vst-extra-item">
      <button class="vst-extra-remove" type="button" data-extra-remove="${extra.id}">excluir</button>
      ${extra.thumb ? `<img class="vst-thumb" src="${extra.thumb}" alt="">` : ""}
      <strong>${escapeHTML(extra.title)}</strong>
      ${extra.note ? `<p>${escapeHTML(extra.note)}</p>` : ""}
      <small>Relatado por ${escapeHTML(extra.reportedBy || "—")}</small>
    </article>`;

    const draftCard = (draft) => `<article class="vst-extra-item vst-extra-item--draft" data-draft="${draft.id}">
      <button class="vst-extra-remove" type="button" data-draft-cancel="${draft.id}">excluir</button>
      <label class="field"><span>Avaria</span><input class="input" data-draft-title maxlength="80" placeholder="Ex.: exaustor da cozinha sem funcionar" value="${escapeHTML(
        draft.title
      )}"></label>
      <label class="field"><span>Descrição</span><textarea class="input" data-draft-note rows="2" maxlength="280" placeholder="O que foi encontrado">${escapeHTML(
        draft.note
      )}</textarea></label>
      <label class="field"><span>Relatado por</span><input class="input" data-draft-reporter maxlength="60" placeholder="Nome de quem relatou" value="${escapeHTML(
        draft.reporter
      )}"></label>
      <div class="vst-item__photo">
        ${draft.thumb ? `<img class="vst-thumb" src="${draft.thumb}" alt="">` : ""}
        <button class="vst-photo-btn" type="button" data-draft-photo="${draft.id}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 8h3.2L8 5.6h8L17.8 8H21v11H3z"></path><circle cx="12" cy="13.2" r="3.4"></circle></svg>
          <span>${draft.thumb ? "Trocar foto" : "Adicionar foto"}</span>
        </button>
        ${
          draft.menuOpen
            ? `<div class="vst-photo-menu">
                ${
                  COARSE
                    ? `<button class="vst-photo-option" type="button" data-draft-source="camera" data-draft-id="${draft.id}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 8h3.2L8 5.6h8L17.8 8H21v11H3z"></path><circle cx="12" cy="13.2" r="3.4"></circle></svg>
                        <span>Tirar foto</span>
                      </button>`
                    : ""
                }
                <button class="vst-photo-option" type="button" data-draft-source="gallery" data-draft-id="${draft.id}">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1.5"></rect><circle cx="8.5" cy="10" r="1.6"></circle><path d="m4 18 5.5-5.5L14 17l2.5-2.5L20 18"></path></svg>
                  <span>Escolher da galeria</span>
                </button>
                <button class="vst-photo-option vst-photo-option--ghost" type="button" data-draft-menu-close="${
                  draft.id
                }"><span>Cancelar</span></button>
              </div>
              <input type="file" accept="image/*" capture="environment" data-draft-camera="${
                draft.id
              }" hidden>
              <input type="file" accept="image/*" data-draft-gallery="${draft.id}" hidden>`
            : ""
        }
      </div>
      <div class="vst-extra-form__actions">
        <button class="pms-btn pms-btn--primary" type="button" data-draft-save="${draft.id}">Salvar avaria</button>
      </div>
    </article>`;

    const areas = DATA.optionalAreas.filter((area) => state.areas.has(area.id));
    $("#vst-extra").hidden = areas.length === 0;

    $("#vst-extra-list").innerHTML = areas
      .map((area) => {
        const saved = state.extras.filter((item) => item.area === area.id);
        const drafts = state.extraDrafts.filter((item) => item.area === area.id);
        const total = saved.length + drafts.length;
        return `<section class="vst-zone" data-area="${area.id}">
          <div class="vst-zone__head"><h3>${escapeHTML(area.name)}</h3><span>${total} avaria${
            total === 1 ? "" : "s"
          }</span></div>
          <div class="vst-extra-list">${saved.map(savedCard).join("")}${drafts.map(draftCard).join("")}</div>
          <button class="pms-btn" type="button" data-extra-add="${area.id}">Adicionar avaria</button>
        </section>`;
      })
      .join("");

    $$("#vst-extra-list [data-extra-remove]").forEach((button) =>
      button.addEventListener("click", () => {
        state.extras = state.extras.filter((item) => item.id !== button.dataset.extraRemove);
        renderExtras();
      })
    );

    $$("#vst-extra-list [data-extra-add]").forEach((button) =>
      button.addEventListener("click", () => {
        readDrafts();
        const area = button.dataset.extraAdd;
        state.extraDrafts.push({
          id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          area,
          title: "",
          note: "",
          reporter: "",
          photo: "",
          thumb: "",
          menuOpen: false
        });
        renderExtras();
        const cards = $$(`#vst-extra-list [data-area="${area}"] [data-draft]`);
        cards[cards.length - 1]?.querySelector("[data-draft-title]")?.focus();
      })
    );

    $$("#vst-extra-list [data-draft-cancel]").forEach((button) =>
      button.addEventListener("click", () => {
        readDrafts();
        state.extraDrafts = state.extraDrafts.filter((item) => item.id !== button.dataset.draftCancel);
        renderExtras();
      })
    );

    $$("#vst-extra-list [data-draft-photo]").forEach((button) =>
      button.addEventListener("click", () => {
        readDrafts();
        const draft = state.extraDrafts.find((item) => item.id === button.dataset.draftPhoto);
        if (!draft) return;
        draft.menuOpen = !draft.menuOpen;
        renderExtras();
      })
    );

    $$("#vst-extra-list [data-draft-menu-close]").forEach((button) =>
      button.addEventListener("click", () => {
        readDrafts();
        const draft = state.extraDrafts.find((item) => item.id === button.dataset.draftMenuClose);
        if (!draft) return;
        draft.menuOpen = false;
        renderExtras();
      })
    );

    $$("#vst-extra-list [data-draft-source]").forEach((button) =>
      button.addEventListener("click", () => {
        const id = button.dataset.draftId;
        const selector = button.dataset.draftSource === "camera" ? "data-draft-camera" : "data-draft-gallery";
        const input = $$(`#vst-extra-list [${selector}]`).find(
          (element) => element.getAttribute(selector) === id
        );
        input?.click();
      })
    );

    $$("#vst-extra-list [data-draft-camera], #vst-extra-list [data-draft-gallery]").forEach((input) =>
      input.addEventListener("change", async () => {
        const id = input.dataset.draftCamera || input.dataset.draftGallery;
        const file = input.files?.[0];
        if (!file || !id) return;
        readDrafts();
        const draft = state.extraDrafts.find((item) => item.id === id);
        if (!draft) return;
        const dataUrl = await compress(file);
        const photoId = `extra-${Date.now()}`;
        await putPhoto(photoId, dataUrl);
        draft.photo = photoId;
        draft.thumb = dataUrl;
        draft.menuOpen = false;
        renderExtras();
      })
    );

    $$("#vst-extra-list [data-draft-save]").forEach((button) =>
      button.addEventListener("click", () => {
        readDrafts();
        const id = button.dataset.draftSave;
        const draft = state.extraDrafts.find((item) => item.id === id);
        if (!draft) return;
        if (!draft.title.trim()) {
          $(`[data-draft="${id}"]`)?.querySelector("[data-draft-title]")?.focus();
          toast("Informe a avaria.");
          return;
        }
        state.extras.push({
          id: `extra-${Date.now()}`,
          area: draft.area,
          title: draft.title.trim(),
          note: draft.note.trim(),
          reportedBy: draft.reporter.trim(),
          photo: draft.photo,
          thumb: draft.thumb
        });
        state.extraDrafts = state.extraDrafts.filter((item) => item.id !== id);
        renderExtras();
      })
    );
  };

  // Os botões "Adicionar avaria" são por área e nascem no renderExtras.

  /* ---------- foto ---------- */

  const openPhoto = (itemId) => {
    state.photoItem = itemId;
    renderChecklist();
  };

  /* ---------- chamado ---------- */

  const setupDialog = () => {
    $$("[data-close-dialog]").forEach((button) =>
      button.addEventListener("click", () => $("#vst-dialog").close())
    );
    $("#vst-flag").addEventListener("click", () => {
      const room = $("#vst-room").value;
      if (!room) {
        toast("Selecione um quarto primeiro.");
        return;
      }
      const record = roomRecords().find((item) => item.number === room);
      if (!record) return;
      if (record.status === "ocupado") {
        toast(`Quarto ${room} está ocupado. A vistoria só abre depois do check-out.`);
        return;
      }
      if (record.status === "vistoria") {
        toast(`Quarto ${room} já está em vistoria.`);
        return;
      }
      if (record.status === "limpeza") {
        toast(`Quarto ${room} está em limpeza. Conclua a arrumação antes da vistoria.`);
        return;
      }
      const stage = record.status === "manutencao" ? "release" : "checkout";
      state.store.setRoomStatus(room, "vistoria", stage);
      state.room = room;
      state.type = stage === "release" ? "V2" : "V1";
      renderRooms();
      renderProgress();
      applyGate();
      toast(
        stage === "release"
          ? `Quarto ${room} liberado para a vistoria de liberação (V2).`
          : `Quarto ${room} liberado para a vistoria pós check-out (V1).`
      );
    });
    $("#vst-dialog-yes").addEventListener("click", () => {
      const record = state.finished;
      const fails = record?.fails || [];
      if (fails.length && state.store?.createTicket) {
        const critical = fails.some((item) => item.grade === "P1");
        const ticket = state.store.createTicket({
          room: record.room,
          title: `Vistoria ${record.type} · ${fails.length} item(ns)`,
          description: fails
            .map((item) => `${item.grade} ${item.label}${item.note ? `: ${item.note}` : ""}`)
            .join("\n"),
          priority: critical ? "crítica" : "média",
          source: `Vistoria ${record.type}`,
          openedBy: record.operator
        });
        toast(
          ticket
            ? `Chamado ${ticket.id} aberto para a manutenção. A recepção acompanha na lista.`
            : "Chamado registrado para a recepção encaminhar."
        );
      } else {
        toast("Chamado registrado para a recepção encaminhar manualmente.");
      }
      $("#vst-dialog").close();
    });
    $("#vst-dialog-no").addEventListener("click", () => {
      $("#vst-dialog").close();
      toast("Sem chamado automático. A recepção encaminha manualmente.");
    });
  };

  /* ---------- início ---------- */

  ready.then(({ tenant }) => {
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);

    const pending = roomRecords().find((room) => room.status === "vistoria");
    if (pending) state.room = pending.number;
    renderRooms();
    renderAreas();
    renderChecklist();
    renderExtras();
    setupDialog();

    $("#vst-type").innerHTML = DATA.types
      .map((type) => `<option value="${type.id}">${escapeHTML(type.name)}</option>`)
      .join("");
    $("#vst-type").value = "V1";

    $("#vst-room").addEventListener("change", (event) => {
      state.room = event.target.value;
      state.type = stageFor() || "V1";
      renderProgress();
      applyGate();
      if (!roomEligible()) {
        const record = roomRecord();
        toast(
          !state.room
            ? "Escolha um quarto liberado para vistoria."
            : record?.status === "ocupado"
              ? `Quarto ${state.room} está ocupado. A vistoria só abre depois do check-out.`
              : record?.status === "manutencao"
                ? `Quarto ${state.room} está em manutenção. Libere para a vistoria de liberação.`
                : `Quarto ${state.room} está livre. Libere para vistoria antes de começar.`
        );
      }
    });
    $("#vst-type").addEventListener("change", (event) => {
      state.type = event.target.value;
    });
    $("#vst-finish").addEventListener("click", finish);

    // REMOVER ANTES DA APRESENTAÇÃO: preenchimento rápido para teste, com ?teste=1
    if (new URLSearchParams(location.search).get("teste") === "1") {
      const fill = $("#vst-fill-test");
      fill.hidden = false;
      fill.addEventListener("click", () => {
        if (!state.room) {
          const rooms = roomRecords();
          const pending = rooms.find((room) => room.status === "vistoria");
          const free = rooms.find((room) => room.status === "livre");
          const target = pending || free;
          if (target) {
            state.room = target.number;
            if (!pending) state.store.setRoomStatus(target.number, "vistoria", "checkout");
            state.type = stageFor() || "V1";
            renderRooms();
            renderProgress();
            applyGate();
          }
        }
        allItems().forEach((item) => {
          state.answers[item.id] = { answer: "nao", note: "" };
        });
        renderChecklist();
        toast("Checklist marcado como NÃO em todos os itens (modo teste).");
      });
    }
  });
})();
