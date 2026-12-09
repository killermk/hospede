/* Ficha do hóspede: busca, primeira estadia, histórico, preferências, consentimentos e auditoria. */

(function () {
  "use strict";

  const { ready, escapeHTML, formatBRL, $, $$, toast } = window.Hospede;
  const params = new URLSearchParams(location.search);

  const state = {
    store: null,
    tenant: null,
    selectedId: params.get("guest") || "",
    filter: "all",
    query: "",
    tab: "overview",
    role: window.Hospede.role || document.body.dataset.role || "recepcao",
    pendingMerge: null
  };

  const canFull = ["recepcao", "diretoria", "reservas"].includes(state.role);
  const limited = state.role === "governanca";
  const canManage = state.role === "diretoria";
  const canEdit = ["recepcao", "diretoria", "reservas"].includes(state.role);
  // Recepção vê o essencial da ficha. Histórico completo, consentimentos,
  // auditoria e ações de gestão ficam com a Diretoria.
  const essential = state.role === "recepcao";
  const essentialTabs = ["stays", "timeline", "consents", "audit"];
  const applyEssentialScope = () => {
    if (!essential) return;
    $("#gh-stats").hidden = true;
    $("#gh-first").hidden = true;
    essentialTabs.forEach((tab) => {
      const button = $(`[data-guest-tab="${tab}"]`);
      if (button) button.hidden = true;
      const panel = $(`[data-guest-panel="${tab}"]`);
      if (panel) panel.hidden = true;
    });
    if (essentialTabs.includes(state.tab)) state.tab = "overview";
  };

  const demoToday = () => state.tenant?.pms?.today || "2026-12-12";

  const dateBR = (value) => {
    const text = String(value || "");
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
      const [year, month, day] = text.slice(0, 10).split("-");
      return `${day}/${month}/${year}`;
    }
    return text || "-";
  };

  const dateTimeBR = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return dateBR(value);
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  };

  const yearBR = (value) => {
    const text = String(value || "");
    const match = /^(\d{4})/.exec(text);
    return match ? match[1] : "-";
  };

  const initials = (name) =>
    String(name || "H")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "H";

  const stayStatus = (status) =>
    ({
      completed: "Concluída",
      "in-house": "No hotel",
      confirmed: "Confirmada",
      "pre-checkin": "Pré-check-in",
      cancelled: "Cancelada",
      "no-show": "No-show"
    })[status] || status;

  const visibilityLabel = (value) =>
    ({ recepcao: "Recepção", governanca: "Governança", diretoria: "Diretoria" })[value] || value;

  const staySort = (a, b) => String(b.checkin || "").localeCompare(String(a.checkin || ""));

  const profileStays = (id) =>
    (state.store?.state.guestStays || [])
      .filter((stay) => stay.guestId === id)
      .sort(staySort);

  const currentStay = (id) =>
    profileStays(id).find((stay) => stay.status === "in-house") ||
    profileStays(id).find((stay) => stay.status === "confirmed") ||
    null;

  const profileMetrics = (id) => state.store.guestMetrics(id);

  const profileTags = (profile) => {
    const metrics = profileMetrics(profile.id);
    const tags = [...(profile.tags || [])];
    if (metrics.stays > 1 && !tags.includes("Recorrente")) tags.push("Recorrente");
    if ((profile.alerts || []).some((alert) => alert.active)) tags.push("Alerta");
    if (profile.anonymized) tags.push("Anonimizado");
    return tags;
  };

  const tagHTML = (tags) =>
    tags
      .map((tag) => {
        const className = /alerta/i.test(tag) ? " gh-tag--alert" : /vip/i.test(tag) ? " gh-tag--vip" : "";
        return `<span class="gh-tag${className}">${escapeHTML(tag)}</span>`;
      })
      .join("");

  const preferenceHTML = (pref) => `
    <article class="gh-pref">
      <div class="gh-pref__top"><strong>${escapeHTML(pref.label)}</strong><span>${escapeHTML(
        pref.source || "Equipe"
      )} · ${escapeHTML(pref.confidence || "média")}</span></div>
      <p>${escapeHTML(pref.value || "")}</p>
    </article>`;

  const alertHTML = (alert) => `
    <article class="gh-alert gh-alert--${escapeHTML(alert.severity || "info")}">
      <div class="gh-alert__top"><strong>${escapeHTML(alert.type || "Alerta")}</strong><span class="gh-severity">${escapeHTML(
        alert.severity || "info"
      )}</span></div>
      <p>${escapeHTML(alert.text || "")}</p>
      <span>${escapeHTML(visibilityLabel(alert.visibility || "recepcao"))}${
        alert.sensitive ? " · dado sensível" : ""
      } · desde ${escapeHTML(dateBR(alert.since))}</span>
    </article>`;

  const summaryFor = (profile) => {
    const metrics = profileMetrics(profile.id);
    if (profile.anonymized) {
      return "Ficha anonimizada. O histórico de estadias permanece para estatística, sem nome, documento, contato ou preferências.";
    }
    const parts = [`Cliente desde ${yearBR(profile.createdAt)}.`];
    if (metrics.stays) {
      parts.push(`${metrics.stays} estadia${metrics.stays === 1 ? "" : "s"} e ${metrics.nights} noites.`);
    } else {
      parts.push("Ainda sem estadia concluída.");
    }
    if (metrics.first) {
      parts.push(`Primeira estadia no quarto ${metrics.first.room} em ${dateBR(metrics.first.checkin)}.`);
    }
    const prefs = (profile.preferences || []).slice(0, 2).map((pref) => pref.label.toLowerCase());
    if (prefs.length) parts.push(`Prefere ${prefs.join(" e ")}.`);
    if (metrics.last) {
      parts.push(`Última estadia no quarto ${metrics.last.room} em ${dateBR(metrics.last.checkin)}.`);
    }
    const activeAlerts = (profile.alerts || []).filter((alert) => alert.active);
    if (activeAlerts.length) parts.push(`${activeAlerts.length} alerta operacional ativo.`);
    return parts.join(" ");
  };

  const summarySources = (profile) => {
    const metrics = profileMetrics(profile.id);
    const sources = [];
    if (metrics.first) sources.push(`Estadia ${yearBR(metrics.first.checkin)}`);
    if ((profile.preferences || []).length) sources.push("Preferências");
    if ((profile.alerts || []).length) sources.push("Alertas");
    if ((profile.consents || []).length) sources.push("Consentimentos");
    return sources.map((source) => `<span class="gh-source">${escapeHTML(source)}</span>`).join("");
  };

  const eventLabel = (type) =>
    ({
      stay: "Estadia",
      note: "Nota",
      consent: "Consentimento",
      request: "Solicitação",
      ticket: "Chamado",
      profile: "Cadastro",
      feedback: "Avaliação",
      merge: "Merge"
    })[type] || type;

  const eventHTML = (event) => {
    const when = /^\d{4}-\d{2}-\d{2}$/.test(String(event.at || "")) ? dateBR(event.at) : dateTimeBR(event.at);
    return `
    <article class="gh-event">
      <div class="gh-event__top"><strong>${escapeHTML(event.title)}</strong><time>${escapeHTML(
        when
      )}</time></div>
      <span>${escapeHTML(eventLabel(event.type))}${event.ref ? ` · ${escapeHTML(event.ref)}` : ""}</span>
      <p>${escapeHTML(event.detail || "")}</p>
    </article>`;
  };

  const stayHTML = (stay, firstId) => `
    <article class="gh-stay${stay.id === firstId ? " gh-stay--first" : ""}">
      <div>
        <div class="gh-stay__top"><strong>Quarto ${escapeHTML(stay.room)}</strong>${
          stay.id === firstId ? '<span class="gh-stay__badge">1ª estadia</span>' : ""
        }</div>
        <p>${escapeHTML(stay.roomType || "Acomodação")} · ${escapeHTML(String(stay.nights || 0))} noite${
          Number(stay.nights) === 1 ? "" : "s"
        } · ${escapeHTML(stay.channel || "Direto")}</p>
        <div class="gh-stay__meta"><span>${escapeHTML(dateBR(stay.checkin))} a ${escapeHTML(
          dateBR(stay.checkout)
        )} · ${escapeHTML(stay.reservationCode || "sem código")}</span></div>
      </div>
      <div class="gh-stay__meta"><span>${escapeHTML(stayStatus(stay.status))}</span><span>${formatBRL(
        Number(stay.total) || 0
      )}</span></div>
      <div class="gh-stay__meta"><span>${escapeHTML(stay.purpose || "Lazer")}</span><span>${escapeHTML(
        (stay.companions || []).join(" · ") || "sem acompanhante"
      )}</span></div>
    </article>`;

  const renderContext = () => {
    const mode = { recepcao: "Recepção", diretoria: "Diretoria", governanca: "Governança", reservas: "Reservas", manutencao: "Manutenção" }[
      state.role
    ] || state.role;
    $("#gh-mode").textContent = mode;
    $("#gh-context-copy").textContent = canManage
      ? "Acesso completo, exportação, merge e anonimização."
      : canFull
        ? "Acesso completo à ficha operacional. Exportação, merge e anonimização ficam com a Diretoria."
        : limited
          ? "Acesso operacional: apenas alertas e preferências para preparar o quarto."
          : "Acesso restrito.";
  };

  const renderList = () => {
    const all = state.store.guestProfiles();
    let profiles = state.store.searchGuests(state.query);
    const today = new Date(`${demoToday()}T12:00:00`);
    profiles = profiles.filter((profile) => {
      const metrics = profileMetrics(profile.id);
      if (state.filter === "repeat") return metrics.stays > 1;
      if (state.filter === "vip") return (profile.tags || []).includes("VIP");
      if (state.filter === "alert") return (profile.alerts || []).some((alert) => alert.active);
      if (state.filter === "inactive") {
        if (!metrics.last?.checkin) return true;
        const last = new Date(`${metrics.last.checkin}T12:00:00`);
        return (today - last) / 86400000 > 365;
      }
      return true;
    });
    $("#gh-list-count").textContent = `${profiles.length} de ${all.length}`;
    $("#gh-list-total").textContent = `${all.length} ficha${all.length === 1 ? "" : "s"}`;
    $("#gh-list").innerHTML =
      profiles
        .map((profile) => {
          const metrics = profileMetrics(profile.id);
          const current = currentStay(profile.id);
          const tags = profileTags(profile);
          const meta = limited
            ? `${current ? `Quarto ${current.room}` : "Sem quarto atual"}`
            : `${metrics.stays} estadia${metrics.stays === 1 ? "" : "s"} · ${
                metrics.last ? `última ${dateBR(metrics.last.checkin)}` : "sem estadia"
              }`;
          return `<button class="gh-guest-card" type="button" data-guest-id="${escapeHTML(
            profile.id
          )}" aria-pressed="${profile.id === state.selectedId}">
            <span class="gh-guest-card__avatar" aria-hidden="true">${escapeHTML(initials(profile.name))}</span>
            <span class="gh-guest-card__body"><strong>${escapeHTML(profile.name)}</strong><small>${escapeHTML(
              limited ? meta : `${profile.city || "—"}${profile.state ? `, ${profile.state}` : ""} · ${meta}`
            )}</small><small>${escapeHTML(limited ? "Acesso operacional" : profile.documentMasked || "sem documento")}</small></span>
            <span class="gh-guest-card__meta">${metrics.first ? `1ª Q${escapeHTML(metrics.first.room)}` : "sem 1ª"}${tagHTML(
              tags.slice(0, 2)
            )}</span>
          </button>`;
        })
        .join("") || `<p class="gh-note">Nenhuma ficha para esta busca.</p>`;
    $$("[data-guest-id]", $("#gh-list")).forEach((button) =>
      button.addEventListener("click", () => selectGuest(button.dataset.guestId, true))
    );
    renderDuplicates();
  };

  const renderDuplicates = () => {
    const matches = state.store.guestDuplicates();
    const host = $("#gh-duplicates");
    if (!matches.length) {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }
    host.hidden = false;
    host.innerHTML = `<strong>${matches.length} possível${matches.length === 1 ? "" : "eis"} duplicata${
      matches.length === 1 ? "" : "s"
    }</strong>${matches
      .slice(0, 2)
      .map((match) => {
        const from = state.store.guestProfile(match.from);
        const to = state.store.guestProfile(match.to);
        return `<p>${escapeHTML(from?.name || "Ficha")} × ${escapeHTML(to?.name || "Ficha")} · ${Math.round(
          match.score * 100
        )}% · ${escapeHTML((match.reasons || []).join(", "))}</p>`;
      })
      .join("")}<button class="pms-btn" type="button" id="gh-review-duplicate">Revisar sugestão</button>`;
    $("#gh-review-duplicate")?.addEventListener("click", () => {
      const match = matches[0];
      const primary = state.store.guestProfile(match.to);
      selectGuest(primary?.id || match.to, false);
      openMergeDialog();
    });
  };

  const selectGuest = (id, scroll = false) => {
    const profile = state.store.guestProfile(id);
    if (!profile) return;
    state.selectedId = id;
    state.tab = "overview";
    try {
      const url = new URL(location.href);
      url.searchParams.set("guest", id);
      history.replaceState({}, "", url);
    } catch (_error) {
      /* modo privado */
    }
    renderList();
    renderDetail();
    if (scroll && window.matchMedia("(max-width: 780px)").matches) {
      $("#gh-detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const renderLimited = (profile, metrics) => {
    const current = currentStay(profile.id);
    const alerts = (profile.alerts || []).filter(
      (alert) => alert.active && ["recepcao", "governanca"].includes(alert.visibility || "recepcao")
    );
    const preferences = (profile.preferences || []).filter((pref) =>
      ["recepcao", "governanca"].includes(pref.visibility || "recepcao")
    );
    $("#gh-limited").hidden = false;
    $("#gh-stats").hidden = true;
    $("#gh-first").hidden = true;
    $("#gh-tabs").hidden = true;
    $(".gh-panels").hidden = true;
    $("#gh-merge-open").hidden = true;
    $("#gh-anonymize-open").hidden = true;
    $("#gh-export").hidden = true;
    $("#gh-limited").innerHTML = `<h3>Preparação do quarto</h3><p>${escapeHTML(
      current ? `Quarto ${current.room} · ${current.roomType} · ${dateBR(current.checkin)} a ${dateBR(current.checkout)}` : "Sem estadia em andamento."
    )}</p><div class="gh-limited__grid"><div><div class="gh-block__head"><h3>Alertas</h3><span>${
      alerts.length
    }</span></div><div class="gh-alert-list">${
      alerts.map(alertHTML).join("") || '<p class="gh-note">Nenhum alerta operacional.</p>'
    }</div></div><div><div class="gh-block__head"><h3>Preferências</h3><span>${
      preferences.length
    }</span></div><div class="gh-pref-list">${
      preferences.map(preferenceHTML).join("") || '<p class="gh-note">Nenhuma preferência registrada.</p>'
    }</div></div></div><p class="gh-note">Histórico financeiro, documentos, notas e consentimentos não aparecem neste acesso.</p>`;
  };

  const renderDetail = () => {
    const profile = state.store.guestProfile(state.selectedId);
    if (!profile) {
      $("#gh-empty").hidden = false;
      $("#gh-detail").hidden = true;
      return;
    }
    const metrics = profileMetrics(profile.id);
    const stays = profileStays(profile.id);
    const timeline = state.store.guestTimeline(profile.id);
    const tags = profileTags(profile);
    const first = metrics.first;
    const last = metrics.last;
    const next = metrics.next;

    $("#gh-empty").hidden = true;
    $("#gh-detail").hidden = false;
    $("#gh-avatar").textContent = initials(profile.name);
    $("#gh-detail-title").textContent = profile.name;
    $("#gh-profile-tags").innerHTML = tagHTML(tags);
    $("#gh-profile-sub").textContent = profile.anonymized
      ? "Dados pessoais removidos · histórico de estadias preservado"
      : `${profile.city || "—"}${profile.state ? `, ${profile.state}` : ""} · ${
          profile.documentMasked || "sem documento"
        } · cliente desde ${yearBR(profile.createdAt)}`;
    const hasDuplicate = state.store
      .guestDuplicates()
      .some((match) => match.from === profile.id || match.to === profile.id);
    const hasActiveMerge = (state.store.state.guestMerges || []).some(
      (merge) => merge.to === profile.id && !merge.undoneAt
    );
    $("#gh-merge-open").hidden = !(canManage && (hasDuplicate || hasActiveMerge));
    $("#gh-anonymize-open").hidden = !(canManage && !profile.anonymized);
    $("#gh-export").hidden = !canManage;
    $("#gh-limited").hidden = true;
    $("#gh-stats").hidden = false;
    $("#gh-first").hidden = false;
    $("#gh-tabs").hidden = false;
    $(".gh-panels").hidden = false;
    applyEssentialScope();

    if (limited) {
      renderLimited(profile, metrics);
      return;
    }

    $("#gh-stats").innerHTML = [
      ["Cliente desde", yearBR(profile.createdAt), "primeiro registro"],
      ["1ª estadia", first ? `Q${first.room} · ${dateBR(first.checkin)}` : "—", first ? first.roomType : "sem estadia"],
      ["Última estadia", last ? `Q${last.room} · ${dateBR(last.checkin)}` : "—", last ? last.channel : "sem estadia"],
      ["Estadias", `${metrics.stays} · ${metrics.nights} noites`, "concluídas e em casa"],
      ["Gasto total", formatBRL(metrics.total), `média ${formatBRL(metrics.avgNight)}/noite`]
    ]
      .map(
        ([label, value, detail]) =>
          `<div class="gh-stat"><strong>${escapeHTML(value)}</strong><span>${escapeHTML(
            label
          )}</span><small>${escapeHTML(detail)}</small></div>`
      )
      .join("");

    $("#gh-first").innerHTML = first
      ? `<p class="gh-first__eyebrow"><span>Primeira estadia</span><span>Resposta do histórico</span></p><h3>Quarto ${escapeHTML(
          first.room
        )} · ${escapeHTML(first.roomType)}</h3><p>${escapeHTML(dateBR(first.checkin))} a ${escapeHTML(
          dateBR(first.checkout)
        )} · ${escapeHTML(String(first.nights))} noites · ${escapeHTML(first.channel)}</p><div class="gh-first__meta"><span>Reserva <strong>${escapeHTML(
          first.reservationCode || "—"
        )}</strong></span><span>Total <strong>${formatBRL(Number(first.total) || 0)}</strong></span><span>Motivo <strong>${escapeHTML(
          first.purpose || "Lazer"
        )}</strong></span></div>`
      : `<p class="gh-first__eyebrow"><span>Primeira estadia</span><span>Sem estadia concluída</span></p><h3>Ainda não há uma primeira estadia.</h3><p>O primeiro registro existe, mas nenhuma hospedagem foi concluída.</p>`;

    $("#gh-summary").textContent = summaryFor(profile);
    $("#gh-summary-sources").innerHTML = summarySources(profile);

    $("#gh-next-label").textContent = next ? "Reserva futura" : "Última estadia";
    $("#gh-next-stay").innerHTML = next
      ? `<article class="gh-pref"><div class="gh-pref__top"><strong>${escapeHTML(
          next.reservationCode || "Reserva"
        )}</strong><span>${escapeHTML(stayStatus(next.status))}</span></div><p>${escapeHTML(
          dateBR(next.checkin)
        )} a ${escapeHTML(dateBR(next.checkout))} · quarto ${escapeHTML(next.room)} · ${escapeHTML(
          next.roomType
        )}</p><span>${escapeHTML(next.channel || "Direto")} · ${formatBRL(Number(next.total) || 0)}</span></article>`
      : last
        ? `<article class="gh-pref"><div class="gh-pref__top"><strong>Quarto ${escapeHTML(
            last.room
          )}</strong><span>${escapeHTML(stayStatus(last.status))}</span></div><p>${escapeHTML(
            dateBR(last.checkin)
          )} a ${escapeHTML(dateBR(last.checkout))} · ${escapeHTML(last.roomType)}</p><span>Sem próxima reserva registrada.</span></article>`
        : `<p class="gh-note">Sem estadia registrada.</p>`;

    $("#gh-pref-count").textContent = `${(profile.preferences || []).length} itens`;
    $("#gh-pref-preview").innerHTML =
      (profile.preferences || []).slice(0, 3).map(preferenceHTML).join("") ||
      `<p class="gh-note">Nenhuma preferência registrada.</p>`;
    $("#gh-alert-count").textContent = `${(profile.alerts || []).filter((alert) => alert.active).length} ativos`;
    $("#gh-alert-preview").innerHTML =
      (profile.alerts || []).filter((alert) => alert.active).slice(0, 3).map(alertHTML).join("") ||
      `<p class="gh-note">Nenhum alerta ativo.</p>`;
    $("#gh-movement-count").textContent = `${timeline.length} eventos`;
    $("#gh-timeline-preview").innerHTML =
      timeline.slice(0, 4).map(eventHTML).join("") || `<p class="gh-note">Sem movimentos.</p>`;

    $("#gh-stays-count").textContent = `${stays.length} estadias`;
    $("#gh-stays").innerHTML =
      stays.map((stay) => stayHTML(stay, first?.id)).join("") ||
      `<p class="gh-note">Nenhuma estadia registrada.</p>`;

    $("#gh-timeline-count").textContent = `${timeline.length} eventos`;
    $("#gh-timeline").innerHTML =
      timeline.map(eventHTML).join("") || `<p class="gh-note">Nenhum evento registrado.</p>`;

    $("#gh-preferences-count").textContent = `${(profile.preferences || []).length} itens`;
    $("#gh-preferences").innerHTML =
      (profile.preferences || []).map(preferenceHTML).join("") ||
      `<p class="gh-note">Nenhuma preferência registrada.</p>`;
    $("#gh-alerts-count").textContent = `${(profile.alerts || []).length} itens`;
    $("#gh-alerts").innerHTML =
      (profile.alerts || []).map(alertHTML).join("") || `<p class="gh-note">Nenhum alerta registrado.</p>`;

    $("#gh-notes").innerHTML =
      (profile.notes || [])
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map(
          (note) =>
            `<article class="gh-note gh-note--${escapeHTML(note.visibility || "recepcao")}"><p>${escapeHTML(
              note.text
            )}</p><div class="gh-note__meta"><small>${escapeHTML(note.author || "Equipe")}</small><small>${escapeHTML(
              dateTimeBR(note.createdAt)
            )}</small><small>${escapeHTML(visibilityLabel(note.visibility || "recepcao"))}</small></div></article>`
        )
        .join("") || `<p class="gh-note">Nenhuma nota registrada.</p>`;
    $("#gh-note-form").hidden = !canEdit;

    $("#gh-consents").innerHTML = (profile.consents || [])
      .map(
        (consent) => `<article class="gh-consent"><div><div class="gh-consent__top"><strong>${escapeHTML(
          consent.purpose
        )}</strong><span class="gh-consent__status ${
          consent.granted ? "gh-consent__status--on" : "gh-consent__status--off"
        }">${consent.granted ? "Concedido" : "Negado ou revogado"}</span></div><p>${escapeHTML(
          consent.legalBasis || "Consentimento"
        )} · ${escapeHTML(consent.channel || "Recepção")}${
          consent.granted ? ` · desde ${escapeHTML(dateBR(consent.grantedAt))}` : ""
        }</p></div>${
          canEdit && consent.purpose !== "Hospedagem"
            ? `<button class="pms-btn" type="button" data-consent-purpose="${escapeHTML(
                consent.purpose
              )}" data-consent-granted="${consent.granted}">${consent.granted ? "Revogar" : "Conceder"}</button>`
            : `<span class="gh-chip">${consent.purpose === "Hospedagem" ? "Base legal" : "Somente Diretoria"}</span>`
        }</article>`
      )
      .join("") || `<p class="gh-note">Nenhum consentimento registrado.</p>`;
    $$("[data-consent-purpose]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.setGuestConsent(
          profile.id,
          button.dataset.consentPurpose,
          button.dataset.consentGranted !== "true",
          state.role === "diretoria" ? "Camila · Diretoria" : "Recepção"
        );
        renderDetail();
        toast("Consentimento atualizado na demonstração.");
      })
    );

    $("#gh-audit").innerHTML =
      (profile.audit || [])
        .slice()
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
        .map(
          (entry) => `<article class="gh-audit__row"><div><strong>${escapeHTML(
            entry.action
          )}</strong><p>${escapeHTML(entry.detail || "")}</p></div><span>${escapeHTML(
            dateTimeBR(entry.at)
          )}<br>${escapeHTML(entry.actor || "Sistema")}</span></article>`
        )
        .join("") || `<p class="gh-note">Sem eventos de auditoria.</p>`;

    setTab(state.tab, false);
  };

  const setTab = (tab, updateState = true) => {
    if (essential && essentialTabs.includes(tab)) tab = "overview";
    if (updateState) state.tab = tab;
    $$("[data-guest-tab]").forEach((button) =>
      button.setAttribute("aria-selected", String(button.dataset.guestTab === tab))
    );
    $$("[data-guest-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.guestPanel !== tab;
    });
  };

  const openMergeDialog = () => {
    const profile = state.store.guestProfile(state.selectedId);
    if (!profile) return;
    const matches = state.store.guestDuplicates().filter(
      (match) => match.from === profile.id || match.to === profile.id
    );
    const body = $("#gh-merge-body");
    const confirm = $("#gh-merge-confirm");
    const merges = (state.store.state.guestMerges || []).filter(
      (item) => item.to === profile.id && !item.undoneAt
    );
    if (!matches.length) {
      state.pendingMerge = null;
      body.innerHTML = `${
        merges.length
          ? `<div class="gh-block"><div class="gh-block__head"><h3>Merges ativos</h3><span>${merges.length}</span></div>${merges
              .map(
                (merge) =>
                  `<div class="gh-merge-option"><span><strong>${escapeHTML(
                    merge.fromName
                  )}</strong><small>${dateTimeBR(merge.at)} · ${merge.stayIds.length} estadia(s)</small></span>${
                    canManage
                      ? `<button class="pms-btn" type="button" data-unmerge="${escapeHTML(merge.from)}">Desfazer</button>`
                      : ""
                  }</div>`
              )
              .join("")}</div>`
          : `<p>Nenhuma duplicata sugerida para esta ficha.</p>`
      }`;
      confirm.disabled = true;
      $$("[data-unmerge]", body).forEach((button) =>
        button.addEventListener("click", () => {
          state.store.unmergeGuest(button.dataset.unmerge, "Camila · Diretoria");
          $("#gh-merge-dialog").close();
          renderList();
          renderDetail();
          toast("Merge desfeito. A ficha voltou a existir separadamente.");
        })
      );
      $("#gh-merge-dialog").showModal();
      return;
    }
    const match = matches[0];
    const from = state.store.guestProfile(match.from);
    const to = state.store.guestProfile(match.to);
    const primary = profile.id === match.from ? to : profile;
    const duplicate = profile.id === match.from ? profile : from;
    state.pendingMerge = { from: duplicate.id, to: primary.id, score: match.score, reasons: match.reasons };
    const primaryMerges = (state.store.state.guestMerges || []).filter(
      (item) => item.to === primary.id && !item.undoneAt
    );
    body.innerHTML = `<p>Manter <strong>${escapeHTML(primary.name)}</strong> como ficha principal e incorporar <strong>${escapeHTML(
      duplicate.name
    )}</strong>.</p>
      <div class="gh-merge-list">
        <label class="gh-merge-option"><input type="radio" checked disabled><span><strong>${escapeHTML(
          primary.name
        )}</strong><span>${escapeHTML(primary.documentMasked || "sem documento")} · ${
          profileMetrics(primary.id).stays
        } estadias · ${formatBRL(profileMetrics(primary.id).total)}</span></span></label>
        <label class="gh-merge-option"><input type="radio" disabled><span><strong>${escapeHTML(
          duplicate.name
        )}</strong><span>${escapeHTML(duplicate.documentMasked || "sem documento")} · ${
          profileMetrics(duplicate.id).stays
        } estadias · ${formatBRL(profileMetrics(duplicate.id).total)}</span><small>${Math.round(
          match.score * 100
        )}% · ${escapeHTML((match.reasons || []).join(", "))}</small></span></label>
      </div>
      ${
        canManage
          ? `<label class="gh-merge-option"><input type="checkbox" id="gh-merge-confirm-check"><span><strong>Confirmo que os dois registros são da mesma pessoa.</strong><small>O merge move as estadias e fica na auditoria. A Diretoria pode desfazer.</small></span></label>`
          : `<p class="gh-note">Somente a Diretoria pode confirmar o merge.</p>`
      }
      ${
        primaryMerges.length
          ? `<div class="gh-block"><div class="gh-block__head"><h3>Merges ativos</h3><span>${primaryMerges.length}</span></div>${primaryMerges
              .map(
                (merge) =>
                  `<div class="gh-merge-option"><span><strong>${escapeHTML(
                    merge.fromName
                  )}</strong><small>${dateTimeBR(merge.at)} · ${merge.stayIds.length} estadia(s)</small></span>${
                    canManage
                      ? `<button class="pms-btn" type="button" data-unmerge="${escapeHTML(merge.from)}">Desfazer</button>`
                      : ""
                  }</div>`
              )
              .join("")}</div>`
          : ""
      }`;
    confirm.disabled = true;
    $("#gh-merge-confirm-check")?.addEventListener("change", (event) => {
      confirm.disabled = !canManage || !event.target.checked;
    });
    $$("[data-unmerge]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.unmergeGuest(button.dataset.unmerge, "Camila · Diretoria");
        $("#gh-merge-dialog").close();
        renderList();
        renderDetail();
        toast("Merge desfeito. A ficha voltou a existir separadamente.");
      })
    );
    $("#gh-merge-dialog").showModal();
  };

  const bind = () => {
    $("#gh-search-input").addEventListener("input", (event) => {
      state.query = event.target.value;
      renderList();
    });
    $$("[data-guest-filter]").forEach((button) =>
      button.addEventListener("click", () => {
        state.filter = button.dataset.guestFilter;
        $$("[data-guest-filter]").forEach((other) =>
          other.setAttribute("aria-pressed", String(other === button))
        );
        renderList();
      })
    );
    $$("[data-guest-tab]").forEach((button) =>
      button.addEventListener("click", () => setTab(button.dataset.guestTab))
    );
    $(".gh-tabs")?.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const tabs = $$("[data-guest-tab]").filter((tab) => !tab.hidden);
      const index = tabs.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      tabs[next].focus();
      setTab(tabs[next].dataset.guestTab);
    });
    $("#gh-back").addEventListener("click", () => {
      $(".gh-list-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
      $("#gh-search-input")?.focus();
    });
    $("#gh-note-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const text = $("#gh-note-text").value.trim();
      if (!text) {
        $("#gh-note-text").focus();
        toast("Escreva a nota antes de registrar.");
        return;
      }
      state.store.addGuestNote(state.selectedId, {
        text,
        visibility: $("#gh-note-visibility").value,
        author: state.role === "diretoria" ? "Camila · Diretoria" : "Recepção"
      });
      $("#gh-note-text").value = "";
      renderDetail();
      toast("Nota registrada na ficha.");
    });
    $("#gh-merge-open").addEventListener("click", openMergeDialog);
    $("#gh-merge-confirm").addEventListener("click", () => {
      if (!state.pendingMerge || !canManage) return;
      const check = $("#gh-merge-confirm-check");
      if (!check?.checked) return;
      state.store.mergeGuests(state.pendingMerge.from, state.pendingMerge.to, {
        score: state.pendingMerge.score,
        by: "Camila · Diretoria"
      });
      const target = state.pendingMerge.to;
      $("#gh-merge-dialog").close();
      state.pendingMerge = null;
      selectGuest(target, false);
      toast("Fichas mescladas. As estadias foram incorporadas e a ação está na auditoria.");
    });
    $$("[data-close-merge]").forEach((button) =>
      button.addEventListener("click", () => $("#gh-merge-dialog").close())
    );
    $("#gh-merge-dialog").addEventListener("click", (event) => {
      if (event.target === $("#gh-merge-dialog")) $("#gh-merge-dialog").close();
    });
    $("#gh-anonymize-open").addEventListener("click", () => $("#gh-anonymize-dialog").showModal());
    $$("[data-close-anonymize]").forEach((button) =>
      button.addEventListener("click", () => $("#gh-anonymize-dialog").close())
    );
    $("#gh-anonymize-dialog").addEventListener("click", (event) => {
      if (event.target === $("#gh-anonymize-dialog")) $("#gh-anonymize-dialog").close();
    });
    $("#gh-anonymize-confirm").addEventListener("click", () => {
      if (!canManage) return;
      state.store.anonymizeGuest(state.selectedId, "Camila · Diretoria");
      $("#gh-anonymize-dialog").close();
      renderList();
      renderDetail();
      toast("Ficha anonimizada. As estadias permanecem sem vínculo pessoal.");
    });
    $("#gh-export").addEventListener("click", () => {
      if (!canManage) return;
      const profile = state.store.guestProfile(state.selectedId);
      if (!profile) return;
      const payload = {
        exportedAt: new Date().toISOString(),
        tenant: state.tenant.slug,
        profile,
        stays: profileStays(profile.id),
        timeline: state.store.guestTimeline(profile.id),
        consents: profile.consents || [],
        audit: profile.audit || []
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `hospede-${profile.id}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast("Ficha exportada em JSON para atendimento ao titular.");
    });
  };

  ready.then(({ tenant }) => {
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    state.role = window.Hospede.role || document.body.dataset.role || "recepcao";
    renderContext();
    if (!canFull && !limited) {
      $("#gh-layout").hidden = true;
      $("#gh-gate").hidden = false;
      return;
    }
    $("#gh-gate").hidden = true;
    $("#gh-layout").hidden = false;
    bind();
    const initial = state.store.guestProfile(state.selectedId) || state.store.guestProfiles()[0];
    state.selectedId = initial?.id || "";
    renderList();
    renderDetail();
    state.store.subscribe(() => {
      renderList();
      renderDetail();
    });
    state.store.onStorage();
  });
})();
