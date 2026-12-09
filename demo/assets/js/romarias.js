/* Romarias do Consagrado: mapa, recepção, motorista e diretoria. */

(function () {
  "use strict";

  const { ready, escapeHTML, formatBRL, $, $$, toast, params } = window.Hospede;

  const state = {
    store: null,
    tenant: null,
    view: params.get("view") || "recepcao",
    selected: params.get("group") || null,
    timer: null,
    simRunning: false,
    simBaseline: null,
    simRemaining: {},
    simDuration: {},
    simMinutesPerTick: 0.9,
    follow: false,
    focusGroupId: null,
    groupFilter: "all",
    groupSearch: "",
    guideIndex: 0,
    chargeGroupId: null,
    chargeDraft: "",
    chargeRenderedFor: null,
    paymentGroupId: null,
    billingGroupId: null,
    paymentAutoOpened: false
  };

  const origins = {
    "Taubaté": { x: 92, y: 86 },
    "Lorena": { x: 118, y: 424 },
    "Guaratinguetá": { x: 238, y: 196 },
    "Pouso Alegre": { x: 624, y: 72 }
  };
  const hotel = { x: 424, y: 302 };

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

  const groups = () => state.store.state.groups;
  const num = (value) => Number(value) || 0;

  const selectedGroup = () => groups().find((group) => group.id === state.selected) || groups()[0] || null;

  const todayISO = () => new Date().toISOString().slice(0, 10);
  const billingOf = (group) => group?.billing || null;
  const billingPending = (group) => {
    const billing = billingOf(group);
    if (!billing) return 0;
    return Math.max(0, Number(billing.total || 0) - Number(billing.paid || 0));
  };
  const billingStatus = (group) => {
    const billing = billingOf(group);
    if (!billing) return "sem-cobranca";
    if (billingPending(group) <= 0) return "quitado";
    const installments = billing.installments || [];
    if (
      installments.some(
        (item) => item.status !== "pago" && item.dueDate && item.dueDate < todayISO()
      ) ||
      installments.some((item) => item.status === "atrasado")
    ) {
      return "atrasado";
    }
    return Number(billing.paid) > 0 ? "parcial" : "pendente";
  };
  const billingStatusLabel = (group) =>
    ({ quitado: "Quitado", atrasado: "Em atraso", parcial: "Parcial", pendente: "Pendente" }[
      billingStatus(group)
    ] || "Sem cobrança");
  const billingDue = (group) => {
    const billing = billingOf(group);
    if (!billing) return "";
    const open = (billing.installments || [])
      .filter((item) => item.status !== "pago" && item.dueDate)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return open[0]?.dueDate || billing.dueDate || "";
  };
  const dateBR = (iso) => {
    const [year, month, day] = String(iso || "").split("-");
    return year && month && day ? `${day}/${month}/${year}` : iso || "a confirmar";
  };
  const waNumber = (phone) => {
    const digits = String(phone || "").replace(/\D/g, "");
    if (!digits) return "";
    return digits.startsWith("55") ? digits : `55${digits}`;
  };
  const trapDialogFocus = (dialog) => {
    if (!dialog) return;
    dialog.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const focusable = [...dialog.querySelectorAll(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]'
      )].filter((element) => element.getClientRects().length);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    });
  };

  const copyText = async (text, message) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast(message);
    } catch (_error) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
      toast(message);
    }
  };

  const paymentUrlFor = (group) => {
    const url = new URL("romarias.html", location.href);
    url.searchParams.set("tenant", state.tenant.slug);
    url.searchParams.set("view", "guia");
    url.searchParams.set("group", group.id);
    url.searchParams.set("pay", "1");
    return url.toString();
  };
  const paymentMessageFor = (group) => {
    const billing = billingOf(group);
    const pending = billingPending(group);
    const hotel = state.tenant?.brand?.name || "hotel";
    const name = String(group.contact || "guia").trim();
    const openLabels = (billing?.installments || [])
      .filter((item) => item.status !== "pago")
      .map((item) => item.label)
      .join(" + ");
    const openDetail = openLabels ? ` (${openLabels})` : "";
    const pix = state.tenant?.finance?.pix?.key;
    return `Olá, ${name}. Aqui é a recepção do ${hotel}. A ${group.name} está com ${formatBRL(
      pending
    )} em aberto${openDetail} para o check-in de ${dateBR(
      group.checkin
    )}. Pague pelo link: ${paymentUrlFor(group)}.${
      pix ? ` Pix: ${pix}.` : ""
    } Se já pagou, envie o comprovante por aqui.`;
  };

  const etaText = (group) => {
    if (group.status === "No hotel") return "Chegou";
    if (group.status === "Solicitação") return "A confirmar";
    const route = mapState.routes.get(routeKeyFor(group.origin));
    if (route) {
      const remaining = Number(route.durationMin || 0) * (1 - Number(group.progress || 0) / 100);
      return `${Math.max(1, Math.round(remaining))} min`;
    }
    return `${group.etaMinutes ?? "-"} min`;
  };

  const groupStatusClass = (group) =>
    group.status === "Solicitação" ? "is-late" : group.status === "No hotel" ? "" : "";

  const renderStats = () => {
    const list = groups().filter((group) => group.status !== "Solicitação");
    const pax = list.reduce((sum, group) => sum + Number(group.pax || 0), 0);
    const rooms = list.reduce((sum, group) => sum + Number(group.rooms || 0), 0);
    const arrived = list.filter((group) => group.status === "No hotel").length;
    const onTime = list.length ? Math.round((arrived / list.length) * 100) : 0;
    $("#romarias-stats").innerHTML = [
      ["Grupos hoje", list.length, "romarias e famílias"],
      ["Peregrinos", pax, "pessoas esperadas"],
      ["Quartos", rooms, "bloqueados para grupos"],
      ["No hotel", `${onTime}%`, `${arrived} de ${list.length} grupos`]
    ]
      .map(
        ([label, value, detail]) =>
          `<div class="romarias-stat"><strong>${value}</strong><span>${label}</span><small class="small">${detail}</small></div>`
      )
      .join("");
    $("#groups-count").textContent = `${list.length} grupos`;
    const chargeable = list.filter((group) => billingPending(group) > 0).length;
    const badge = $("#charges-count");
    if (badge) {
      badge.textContent = String(chargeable);
      badge.hidden = !chargeable;
    }
  };

  const HOTEL_POINT = [-22.8494, -45.2265];
  const MAP_TILES = {
    minZoom: 8,
    maxZoom: 16,
    maxNativeZoom: 11,
    noWrap: true,
    bounds: [
      [-23.6, -46.5],
      [-22.1, -44.95]
    ]
  };
  const MAP_ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · Esri, HERE, Garmin, and the GIS user community';
  const routeKeyFor = (origin) =>
    String(origin || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const mapState = {
    map: null,
    routesLayer: null,
    markersLayer: null,
    routes: new Map(),
    lines: new Map(),
    markers: new Map(),
    hotelMarker: null,
    loading: new Set(),
    fitted: false,
    fitDeadline: 0,
    followingId: null
  };
  const haversine = (a, b) => {
    const rad = Math.PI / 180;
    const dLat = (b[0] - a[0]) * rad;
    const dLon = (b[1] - a[1]) * rad;
    const lat1 = a[0] * rad;
    const lat2 = b[0] * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  };
  const routeMetrics = (route) => {
    if (route._metrics) return route._metrics;
    const cumulative = [0];
    let total = 0;
    for (let index = 1; index < route.coordinates.length; index += 1) {
      total += haversine(route.coordinates[index - 1], route.coordinates[index]);
      cumulative.push(total);
    }
    route._metrics = { cumulative, total };
    return route._metrics;
  };
  const pointAtProgress = (route, progress) => {
    const { cumulative, total } = routeMetrics(route);
    if (!route.coordinates.length) return HOTEL_POINT;
    const target = (Math.max(0, Math.min(100, Number(progress) || 0)) / 100) * total;
    let index = 1;
    while (index < cumulative.length && cumulative[index] < target) index += 1;
    if (index >= route.coordinates.length) return route.coordinates[route.coordinates.length - 1];
    const before = route.coordinates[index - 1];
    const after = route.coordinates[index];
    const span = cumulative[index] - cumulative[index - 1] || 1;
    const ratio = (target - cumulative[index - 1]) / span;
    return [before[0] + (after[0] - before[0]) * ratio, before[1] + (after[1] - before[1]) * ratio];
  };
  const loadRoute = (origin) => {
    const key = routeKeyFor(origin);
    if (!key || mapState.routes.has(key) || mapState.loading.has(key)) return;
    mapState.loading.add(key);
    fetch(`assets/data/routes/${key}.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.coordinates) && data.coordinates.length) {
          mapState.routes.set(key, data);
          renderMap();
          renderBusChips();
          renderGroups();
        }
      })
      .catch(() => {})
      .finally(() => mapState.loading.delete(key));
  };
  const initMap = () => {
    if (mapState.map || !window.L) return mapState.map;
    const map = L.map("romarias-map", {
      zoomControl: true,
      attributionControl: false,
      scrollWheelZoom: true,
      minZoom: 8,
      maxZoom: 16,
      zoomSnap: 0.5
    }).setView([-22.63, -45.5], 9);
    mapState.fitDeadline = Date.now() + 2500;
    window.setTimeout(() => {
      if (!mapState.fitted) renderMap();
    }, 2600);
    const overview = { ...MAP_TILES, bounds: L.latLngBounds(MAP_TILES.bounds) };
    L.tileLayer("assets/map/esri-dark/{z}/{x}/{y}.png", { ...overview, attribution: MAP_ATTRIBUTION }).addTo(map);
    L.tileLayer("assets/map/esri-labels/{z}/{x}/{y}.png", { ...overview, maxZoom: 16 }).addTo(map);
    const approachBounds = L.latLngBounds([
      [-22.94, -45.4],
      [-22.75, -45.1]
    ]);
    const approach = { minZoom: 12, maxZoom: 14, maxNativeZoom: 14, noWrap: true, bounds: approachBounds };
    L.tileLayer("assets/map/esri-dark-hires/{z}/{x}/{y}.png", approach).addTo(map);
    L.tileLayer("assets/map/esri-labels-hires/{z}/{x}/{y}.png", approach).addTo(map);
    const hotelBounds = L.latLngBounds([
      [-22.858, -45.24],
      [-22.841, -45.215]
    ]);
    const hotelDetail = { minZoom: 15, maxZoom: 16, maxNativeZoom: 16, noWrap: true, bounds: hotelBounds };
    L.tileLayer("assets/map/esri-dark-hires/{z}/{x}/{y}.png", hotelDetail).addTo(map);
    L.tileLayer("assets/map/esri-labels-hires/{z}/{x}/{y}.png", hotelDetail).addTo(map);
    L.control.attribution({ prefix: false, position: "bottomright" }).addTo(map);
    L.control.scale({ imperial: false, position: "bottomleft", maxWidth: 90 }).addTo(map);
    mapState.routesLayer = L.layerGroup().addTo(map);
    mapState.markersLayer = L.layerGroup().addTo(map);
    map.on("dragstart", () => {
      state.follow = false;
      state.focusGroupId = null;
      syncFollowButton();
      renderBusChips();
      renderMap();
    });
    mapState.map = map;
    window.Hospede.arrivalMap = map;
    return map;
  };
  const busCode = (group) =>
    String(group.short || group.name || "GRO")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/gi, "")
      .slice(0, 3)
      .toUpperCase();
  const busIcon = (group, done, focused, offset = [0, 0]) => {
    const code = busCode(group);
    return L.divIcon({
      className: `arrival-bus${done ? " is-done" : ""}${focused ? " is-focused" : ""}`,
      html: `<span>${num(group.busCount) || 1}</span><em>${code}</em>`,
      iconSize: [34, 38],
      iconAnchor: [17 + offset[0], 19 + offset[1]]
    });
  };
  const renderMap = () => {
    const map = initMap();
    if (!map) return;
    const list = groups().filter((group) => group.status !== "Solicitação");
    const points = [HOTEL_POINT];
    const ids = new Set();
    list.forEach((group) => {
      const key = routeKeyFor(group.origin);
      const route = mapState.routes.get(key);
      if (!route) {
        loadRoute(group.origin);
        return;
      }
      ids.add(group.id);
      const done = group.status === "No hotel";
      const routeOrder = ["taubate", "lorena", "guaratingueta", "pouso-alegre"];
      const routeIndex = routeOrder.indexOf(key);
      const groupIndex = routeIndex >= 0 ? routeIndex : Math.abs(key.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0)) % 4;
      const palette = ["#d8b46a", "#e0c28a", "#b98a5e", "#c9a35a"];
      const color = done ? "#7fa98a" : palette[groupIndex % palette.length];
      const markerOffsets = [
        [-32, -18],
        [32, -20],
        [-30, 20],
        [32, 22]
      ];
      const markerOffset = markerOffsets[groupIndex % markerOffsets.length];
      let line = mapState.lines.get(group.id);
      if (!line) {
        line = L.polyline(route.coordinates, { lineCap: "round", lineJoin: "round" })
          .on("click", () => {
            state.selected = group.id;
            renderAll();
          })
          .addTo(mapState.routesLayer);
        mapState.lines.set(group.id, line);
      }
      line.setStyle({
        color,
        weight: done ? 2.5 : 3,
        opacity: 0.9,
        dashArray: done ? null : "7 9"
      });
      points.push(...route.coordinates);
      const point = pointAtProgress(route, group.progress);
      const focused = state.focusGroupId === group.id;
      let marker = mapState.markers.get(group.id);
      if (!marker) {
        marker = L.marker(point, {
          icon: busIcon(group, done, focused, markerOffset),
          keyboard: true,
          zIndexOffset: 1000 - groupIndex * 10
        })
          .on("click", () => toggleBusFocus(group.id))
          .addTo(mapState.markersLayer);
        mapState.markers.set(group.id, marker);
      }
      marker.setLatLng(point);
      if (marker._done !== done || marker._focused !== focused) {
        marker.setIcon(busIcon(group, done, focused, markerOffset));
        marker._done = done;
        marker._focused = focused;
      }
      const tooltip = `<strong>${escapeHTML(group.name)}</strong><br>${escapeHTML(etaText(group))} · ${num(
        group.pax
      )} pessoas`;
      if (marker.getTooltip()) marker.setTooltipContent(tooltip);
      else marker.bindTooltip(tooltip, { direction: "top", offset: [0, -14], className: "arrival-tip" });
    });
    mapState.lines.forEach((line, id) => {
      if (ids.has(id)) return;
      mapState.routesLayer.removeLayer(line);
      mapState.lines.delete(id);
    });
    mapState.markers.forEach((marker, id) => {
      if (ids.has(id)) return;
      mapState.markersLayer.removeLayer(marker);
      mapState.markers.delete(id);
    });
    if (!mapState.hotelMarker) {
      mapState.hotelMarker = L.marker(HOTEL_POINT, {
        zIndexOffset: 400,
        icon: L.divIcon({
          className: "arrival-hotel",
          html: "<span>H</span>",
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        })
      })
        .bindTooltip("Hotel Consagrado<br>Rua Monte Carmelo, 164 A · Aparecida", {
          direction: "top",
          offset: [0, -16],
          className: "arrival-tip"
        })
        .addTo(mapState.markersLayer);
    }
    const expected = list.filter((group) => ["taubate", "lorena", "guaratingueta", "pouso-alegre"].includes(routeKeyFor(group.origin))).length;
    if (
      !mapState.fitted &&
      expected > 0 &&
      ([...mapState.routes.keys()].length >= expected ||
        ([...mapState.routes.keys()].length > 0 && Date.now() > mapState.fitDeadline))
    ) {
      map.fitBounds(L.latLngBounds(points), { padding: [16, 16], maxZoom: 10 });
      mapState.fitted = true;
    }
    window.setTimeout(() => map.invalidateSize(), 40);
  };
  const zoomForRemaining = (remaining) => {
    if (remaining > 8) return 10;
    if (remaining > 3) return 12;
    if (remaining > 1.2) return 14;
    if (remaining > 0.45) return 15;
    return 16;
  };
  const focusArrival = (force = false) => {
    if ((!state.follow && !force) || !mapState.map) return;
    const candidates = groups()
      .filter((group) => ["Em rota", "Programada"].includes(group.status))
      .map((group) => ({ group, route: mapState.routes.get(routeKeyFor(group.origin)) }))
      .filter((item) => item.route);
    let target = null;
    if (state.focusGroupId) {
      const locked = groups().find((group) => group.id === state.focusGroupId);
      if (locked?.status === "No hotel") {
        mapState.map.setView(HOTEL_POINT, 16, { animate: true });
        return;
      }
      target = candidates.find((item) => item.group.id === state.focusGroupId) || null;
      if (!target) state.focusGroupId = null;
    }
    if (!target) {
      const remainingMinutes = (item) =>
        Number(item.route.durationMin || 0) * (1 - Number(item.group.progress || 0) / 100);
      target = candidates.sort((a, b) => remainingMinutes(a) - remainingMinutes(b))[0] || null;
    }
    if (!target) {
      if (state.follow) mapState.map.setView(HOTEL_POINT, 16, { animate: true });
      return;
    }
    const progress = Number(target.group.progress) || 0;
    const remaining = Number(target.route.distanceKm || 0) * (1 - progress / 100);
    const point = pointAtProgress(target.route, progress);
    mapState.map.setView(point, zoomForRemaining(remaining), { animate: true });
    mapState.followingId = target.group.id;
  };
  const toggleBusFocus = (id) => {
    if (state.focusGroupId === id) {
      state.focusGroupId = null;
      state.follow = true;
    } else {
      state.focusGroupId = id;
      state.follow = true;
      state.selected = id;
    }
    syncFollowButton();
    renderAll();
    focusArrival(true);
    syncFollowButton();
  };

  const renderBusChips = () => {
    const host = $("#map-bus-chips");
    if (!host) return;
    const list = groups().filter(
      (group) => group.status !== "Solicitação" && mapState.routes.has(routeKeyFor(group.origin))
    );
    host.querySelectorAll("[data-bus-chip]").forEach((chip) => {
      if (!list.some((group) => group.id === chip.dataset.busChip)) chip.remove();
    });
    list.forEach((group) => {
      let chip = host.querySelector(`[data-bus-chip="${group.id}"]`);
      if (!chip) {
        chip = document.createElement("button");
        chip.type = "button";
        chip.className = "map-bus-chip";
        chip.dataset.busChip = group.id;
        chip.addEventListener("click", () => toggleBusFocus(chip.dataset.busChip));
        host.append(chip);
      }
      const locked = state.focusGroupId === group.id;
      chip.classList.toggle("is-locked", locked);
      chip.classList.toggle("is-done", group.status === "No hotel");
      chip.setAttribute("aria-pressed", String(locked));
      chip.setAttribute(
        "aria-label",
        `${locked ? "Destravar" : "Focar"} ${group.name}, ${etaText(group)}`
      );
      const name = String(group.short || group.name || "").replace(/^Romaria /, "");
      const content = `<span class="map-bus-chip__code">${escapeHTML(
        busCode(group)
      )}</span><span class="map-bus-chip__name">${escapeHTML(name)}</span><span class="map-bus-chip__eta">${escapeHTML(
        etaText(group)
      )}</span>`;
      if (chip.innerHTML !== content) chip.innerHTML = content;
    });
    host.hidden = !list.length;
  };

  const syncFollowButton = () => {
    const button = $("#follow-map");
    if (!button) return;
    const locked = state.focusGroupId
      ? groups().find((group) => group.id === state.focusGroupId)
      : null;
    button.setAttribute("aria-pressed", String(Boolean(state.follow || locked)));
    button.textContent = locked
      ? `Foco: ${String(locked.short || locked.name || "")}`
      : state.follow
        ? "Seguindo"
        : "Seguir";
  };

  const groupCard = (group) => {
    const isLead = group.status === "Solicitação";
    const isPre = group.status === "Pré-reserva";
    const paymentDue = billingPending(group);
    const fullyCheckedIn = num(group.checkedIn) >= num(group.pax);
    const canCheckIn = !isLead && !isPre && !fullyCheckedIn && paymentDue <= 0;
    return `<article class="romaria-card${state.selected === group.id ? " is-selected" : ""}" data-group-card="${escapeHTML(
      group.id
    )}">
      <div class="romaria-card__top"><strong>${escapeHTML(group.name)}</strong><span class="romaria-card__status${groupStatusClass(
        group
      )}">${escapeHTML(group.status)}</span></div>
      <div class="romaria-card__meta"><span>${escapeHTML(group.city || "—")}</span><span>${num(group.pax)} pessoas</span><span>${
        group.rooms || 0
      } quartos</span><span>${num(group.busCount) || 1} ônibus</span></div>
      <div class="romaria-card__eta"><strong>${escapeHTML(etaText(group))}</strong><span>${
        group.status === "No hotel" ? `chegou ${escapeHTML(group.eta)}` : `previsto ${escapeHTML(group.eta)}`
      }</span></div>
      <div class="romaria-card__ready">
        <span>${num(group.checkedIn)}/${num(group.pax)} check-in</span>
        <span>${num(group.roomsReady)}/${num(group.rooms)} quartos no rooming</span>
        <span>Guia: ${escapeHTML(group.contact || "a confirmar")}</span>
        ${
          billingOf(group)
            ? `<span class="romaria-pay is-${billingStatus(group)}">${
                paymentDue > 0
                  ? `${formatBRL(paymentDue)} em aberto`
                  : "Hospedagem quitada"
              }</span>`
            : ""
        }
        ${
          isLead
            ? ""
            : `<a href="romarias.html?tenant=${encodeURIComponent(state.tenant.slug)}&view=guia&group=${encodeURIComponent(
                group.id
              )}">Abrir guia</a>`
        }
      </div>
      <div class="romaria-progress"><span style="width:${Math.max(0, Math.min(100, group.progress || 0))}%"></span></div>
      <div class="romaria-card__actions">
        ${
          isLead
            ? `<button class="pms-btn pms-btn--primary" type="button" data-group-action="proposal" data-group-id="${escapeHTML(
                group.id
              )}">Registrar pré-reserva</button>`
            : isPre
              ? `<button class="pms-btn" type="button" disabled>Aguardando confirmação</button>`
              : paymentDue > 0
                ? `<button class="pms-btn pms-btn--primary" type="button" data-group-action="charge" data-group-id="${escapeHTML(
                    group.id
                  )}">Cobrar ${formatBRL(paymentDue)}</button>
                 <button class="pms-btn" type="button" data-group-action="driver" data-group-id="${escapeHTML(
                   group.id
                 )}">Motorista</button>`
                : `<button class="pms-btn pms-btn--primary" type="button" data-group-action="checkin" data-group-id="${escapeHTML(
                    group.id
                  )}"${canCheckIn ? "" : " disabled"}>${fullyCheckedIn ? "Check-in concluído" : "Check-in do grupo"}</button>
                 <button class="pms-btn" type="button" data-group-action="driver" data-group-id="${escapeHTML(
                   group.id
                 )}">Motorista</button>`
        }
        <button class="pms-btn" type="button" data-group-action="transport" data-group-id="${escapeHTML(
          group.id
        )}">Transporte</button>
        ${
          isLead
            ? ""
            : `<a class="pms-btn" href="rooming.html?tenant=${encodeURIComponent(
                state.tenant.slug
              )}&groupId=${encodeURIComponent(group.id)}">Rooming</a>`
        }
      </div>
    </article>`;
  };

  const openTransportDialog = (id) => {
    const group = groups().find((item) => item.id === id);
    const dialog = $("#transport-dialog");
    const form = $("#transport-form");
    if (!group || !dialog || !form) return;
    form.reset();
    form.dataset.groupId = id;
    $("#transport-sub").textContent = `${group.name} · ${num(group.pax)} pessoas · ${num(group.rooms)} quartos`;
    form.elements.busCount.value = num(group.busCount) || 1;
    form.elements.plate.value = group.plate || "";
    form.elements.busModel.value = group.busModel || "";
    form.elements.driver.value = group.driver || "";
    form.elements.driverPhone.value = group.driverPhone || "";
    form.elements.contact.value = group.contact || "";
    form.elements.contactPhone.value = group.contactPhone || "";
    dialog.showModal();
    form.elements.busCount.focus();
  };

  const groupFilters = [
    ["all", "Todos"],
    ["Em rota", "Em rota"],
    ["Programada", "Programada"],
    ["No hotel", "No hotel"]
  ];

  const renderGroupFilterChips = () => {
    const host = $("#romaria-filters");
    if (!host.dataset.ready) {
      host.innerHTML = groupFilters
        .map(
          ([value, label]) =>
            `<button class="room-filter" type="button" data-group-filter="${escapeHTML(value)}">${label}</button>`
        )
        .join("");
      host.dataset.ready = "1";
      host.addEventListener("click", (event) => {
        const button = event.target.closest("[data-group-filter]");
        if (!button) return;
        state.groupFilter = button.dataset.groupFilter;
        renderGroups();
      });
    }
    $$("[data-group-filter]").forEach((button) =>
      button.setAttribute("aria-pressed", String(state.groupFilter === button.dataset.groupFilter))
    );
  };

  const renderGroups = () => {
    renderGroupFilterChips();
    const term = String(state.groupSearch || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const list = groups().filter((group) => {
      if (state.groupFilter !== "all" && group.status !== state.groupFilter) return false;
      if (!term) return true;
      return [group.name, group.city, group.contact, group.guide, group.driver]
        .join(" ")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .includes(term);
    });
    const active = document.activeElement;
    const focusAction = active?.dataset?.groupAction;
    const focusGroup = active?.dataset?.groupId;
    const groupHost = $("#romarias-groups");
    const groupScroll = groupHost?.scrollTop || 0;
    groupHost.innerHTML =
      list
        .map(groupCard)
        .join("") || `<p class="romarias-empty">Nenhum grupo neste filtro.</p>`;
    groupHost.scrollTop = groupScroll;
    if (focusAction && focusGroup) {
      const restored = $(`[data-group-action="${focusAction}"][data-group-id="${focusGroup}"]`);
      restored?.focus({ preventScroll: true });
    }
    $("#groups-count").textContent = `${list.length} de ${groups().length} grupos`;
    $$("[data-group-card]").forEach((card) =>
      card.addEventListener("click", (event) => {
        if (event.target.closest("button, a")) return;
        state.selected = card.dataset.groupCard;
        renderAll();
      })
    );
    $$("[data-group-action]").forEach((button) =>
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const id = button.dataset.groupId;
        if (button.dataset.groupAction === "checkin") {
          const group = groups().find((item) => item.id === id);
          if (!group) return;
          if (billingPending(group) > 0) {
            openCharges(group.id);
            toast(`${group.name}: quite o saldo antes de concluir o check-in.`);
            return;
          }
          const result = state.store.checkInGroup(id);
          if (!result) {
            const reason = state.store.lastGroupCheckinError;
            if (reason === "billing") {
              openCharges(group.id);
              toast(`${group.name}: quite o saldo antes de concluir o check-in.`);
            } else if (reason === "rooming") {
              toast(`${group.name}: conclua o rooming e confira os quartos antes do check-in.`);
            } else if (reason === "conflict") {
              toast(`${group.name}: há quarto do grupo ocupado por outra reserva ativa.`);
            } else {
              toast(`${group.name}: não foi possível liberar os quartos do grupo.`);
            }
            return;
          }
          renderAll();
          toast(`${group.name}: check-in concluído e chaves liberadas.`);
        }
        if (button.dataset.groupAction === "charge") {
          openCharges(id);
        }
        if (button.dataset.groupAction === "proposal") {
          state.store.confirmGroupLead(id);
          renderAll();
          toast("Pré-reserva registrada na demonstração. Nada foi enviado ao hotel.");
        }
        if (button.dataset.groupAction === "driver") {
          state.selected = id;
          setView("motorista");
        }
        if (button.dataset.groupAction === "transport") {
          openTransportDialog(id);
        }
      })
    );
  };

  const renderLeads = () => {
    const leads = groups().filter((group) => group.status === "Solicitação");
    $("#romarias-leads").innerHTML = leads.length
      ? leads
          .map(
            (group) => `<div class="lead-card"><div><strong>${escapeHTML(group.name)}</strong><span>${escapeHTML(
              group.city
            )} · ${num(group.pax)} pessoas · ${num(group.rooms)} quartos · ${escapeHTML(
              group.requestedDate || "data a confirmar"
            )}</span><span>${escapeHTML(group.contact)} · ${escapeHTML(group.contactPhone)}</span></div><button class="pms-btn pms-btn--primary" type="button" data-lead="${escapeHTML(
              group.id
            )}">Registrar pré-reserva</button></div>`
          )
          .join("")
      : "";
    $$("[data-lead]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.confirmGroupLead(button.dataset.lead);
        renderAll();
        toast("Pré-reserva registrada na demonstração. Nada foi enviado ao responsável.");
      })
    );
  };

  const driverCard = (group) => {
    if (!group) return `<p class="romarias-empty">Nenhuma romaria selecionada.</p>`;
    const driverUrl = new URL("romarias.html", location.href);
    driverUrl.searchParams.set("tenant", state.tenant.slug);
    driverUrl.searchParams.set("view", "motorista");
    driverUrl.searchParams.set("group", group.id);
    const mapUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
      group.city || group.origin
    )}&destination=${encodeURIComponent("Rua Monte Carmelo, 164 A, Aparecida - SP")}`;
    const passengers = (group.passengers || [])
      .map(
        (person) =>
          `<div class="manifest__row"><span><strong>${escapeHTML(person.name)}</strong><small>Quarto ${escapeHTML(
            person.room || "—"
          )} · ${escapeHTML(person.phone || "")}</small></span><span>${escapeHTML(person.status || "")}</span></div>`
      )
      .join("");
    return `<div class="motorista-card">
      <span class="motorista-card__kicker">${escapeHTML(group.status)} · ${num(group.busCount) || 1} ônibus</span>
      <h3>${escapeHTML(group.name)}</h3>
      <div class="motorista-eta"><strong>${escapeHTML(etaText(group))}</strong><span>${
        group.status === "No hotel" ? `Chegou às ${escapeHTML(group.eta)}` : `Previsão ${escapeHTML(group.eta)}`
      }<br>${escapeHTML(group.city)} · ${
        mapState.routes.get(routeKeyFor(group.origin))?.distanceKm || group.distanceKm || 0
      } km</span></div>
      <div class="romaria-progress"><span style="width:${Math.max(0, Math.min(100, group.progress || 0))}%"></span></div>
      <div class="motorista-route"><strong>${escapeHTML(group.plate || "Placa a confirmar")}</strong> · ${escapeHTML(
        group.busModel || "Ônibus"
      )}<br>Motorista: ${escapeHTML(group.driver || "A confirmar")} · ${escapeHTML(group.driverPhone || "")}</div>
      <div class="motorista-actions">
        <button class="pms-btn pms-btn--primary" type="button" id="driver-arrived"${
          group.status === "No hotel" ? " disabled" : ""
        }>${group.status === "No hotel" ? "Chegada registrada" : "Cheguei ao hotel"}</button>
        <a class="pms-btn" href="${mapUrl}" target="_blank" rel="noopener">Abrir rota</a>
        <a class="pms-btn" href="tel:+5512991640872">Ligar para a recepção</a>
        <button class="pms-btn" type="button" id="driver-qr-button">Link do motorista</button>
      </div>
    </div>
    <div class="driver-manifest"><strong>Manifesto</strong><span>${num(group.pax)} pessoas · ${num(group.rooms)} quartos</span><small>Nomes e quartos ficam com o guia e a recepção, no Roomlist.</small></div>`;
  };

  const renderDriver = () => {
    const list = groups().filter((group) => ["Em rota", "Programada", "No hotel"].includes(group.status));
    $("#motorista-select").innerHTML = list
      .map(
        (group) =>
          `<option value="${escapeHTML(group.id)}"${group.id === state.selected ? " selected" : ""}>${escapeHTML(
            group.name
          )} · ${escapeHTML(group.status)}</option>`
      )
      .join("");
    const group = selectedGroup();
    $("#motorista-title").textContent = group ? group.name : "Selecione uma romaria";
    $("#motorista-sub").textContent = group
      ? `${group.status} · ${group.city} · ${num(group.pax)} pessoas · ${num(group.rooms)} quartos`
      : "O link do motorista abre esta tela no celular.";
    $("#motorista-grid").innerHTML = driverCard(group);
    $("#driver-arrived")?.addEventListener("click", () => {
      state.store.arriveGroup(group.id);
      renderAll();
      toast(`${group.name}: chegada registrada. A recepção já vê o ônibus no hotel.`);
    });
    $("#driver-qr-button")?.addEventListener("click", () => {
      const url = new URL("romarias.html", location.href);
      url.searchParams.set("tenant", state.tenant.slug);
      url.searchParams.set("view", "motorista");
      url.searchParams.set("group", group.id);
      $("#driver-qr").innerHTML = qrSvg(url.toString());
      $("#driver-link").href = url.toString();
      $("#driver-qr-dialog").showModal();
    });
  };

  const renderDiretoria = () => {
    const list = groups().filter((group) => group.status !== "Solicitação");
    const pax = list.reduce((sum, group) => sum + Number(group.pax || 0), 0);
    const rooms = list.reduce((sum, group) => sum + Number(group.rooms || 0), 0);
    const arrived = list.filter((group) => group.status === "No hotel").length;
    const onTime = list.length ? Math.round((arrived / list.length) * 100) : 0;
    const revenue = rooms * 318 * 2;
    $("#romarias-diretoria").innerHTML = [
      ["Romarias hoje", list.length, "grupos ativos"],
      ["Peregrinos", pax, "pessoas"],
      ["Receita de grupos", formatBRL(revenue), "2 noites · ADR médio"],
      ["No hotel", `${onTime}%`, `${arrived} de ${list.length} grupos`]
    ]
      .map(
        ([label, value, detail]) =>
          `<div class="romarias-stat"><strong>${value}</strong><span>${label}</span><small class="small">${detail}</small></div>`
      )
      .join("");
  };

  const guideUnits = (group) => {
    if (!group?.rooming?.assignments) return [];
    return [...group.rooming.assignments]
      .map((assignment) => {
        const room = state.store.state.rooms.find((item) => String(item.number) === String(assignment.room));
        return {
          ...assignment,
          accessible: /acess/i.test(room?.type || ""),
          guests: assignment.guests || []
        };
      })
      .sort(
        (a, b) =>
          Number(a.floor || 0) - Number(b.floor || 0) ||
          Number(b.accessible) - Number(a.accessible) ||
          String(a.room).localeCompare(String(b.room), "pt-BR", { numeric: true })
      );
  };

  const chargeTargets = () =>
    groups()
      .filter((group) => group.status !== "Solicitação" && billingPending(group) > 0)
      .sort((a, b) => {
        const overdue = (group) => (billingStatus(group) === "atrasado" ? 1 : 0);
        return overdue(b) - overdue(a) || billingPending(b) - billingPending(a);
      });

  const renderChargeBar = () => {
    const host = $("#romarias-chargebar");
    if (!host) return;
    const list = chargeTargets();
    if (!list.length || state.view !== "recepcao") {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }
    const total = list.reduce((sum, group) => sum + billingPending(group), 0);
    const overdue = list.filter((group) => billingStatus(group) === "atrasado").length;
    host.hidden = false;
    host.innerHTML = `<div><strong>${formatBRL(total)} em aberto</strong><span>${
      list.length
    } grupo${list.length === 1 ? "" : "s"} com hospedagem pendente${
      overdue ? ` · ${overdue} em atraso` : ""
    }. O check-in é liberado após a quitação.</span></div><button class="pms-btn pms-btn--primary" type="button" id="chargebar-open">Cobrar guias</button>`;
    $("#chargebar-open")?.addEventListener("click", () => openCharges());
  };

  const openCharges = (groupId = null) => {
    if (state.view !== "recepcao") return;
    if (groupId) {
      state.chargeGroupId = groupId;
      state.chargeDraft = "";
      state.chargeRenderedFor = null;
    }
    renderCharges();
    const dialog = $("#charges-dialog");
    if (dialog && !dialog.open) dialog.showModal();
  };

  const renderCharges = () => {
    const host = $("#charges-list");
    const summary = $("#charges-summary");
    if (!host || !summary) return;
    const activeRow = document.activeElement?.closest?.("[data-charge-row]")?.dataset.chargeRow || "";
    const scrollTop = host.scrollTop;
    const list = chargeTargets();
    const total = list.reduce((sum, group) => sum + billingPending(group), 0);
    const overdue = list.filter((group) => billingStatus(group) === "atrasado").length;
    summary.innerHTML = list.length
      ? `<div><strong>${formatBRL(total)}</strong><span>em aberto · ${list.length} grupo${
          list.length === 1 ? "" : "s"
        }</span></div><div><strong>${overdue}</strong><span>em atraso</span></div>`
      : `<div class="charges-ok"><strong>Tudo quitado</strong><span>Nenhuma hospedagem de romaria em aberto.</span></div>`;
    if (!list.length) {
      host.innerHTML = `<p class="charges-empty">Os guias não têm saldo pendente. O check-in pode seguir normalmente.</p>`;
      $("#charge-message").value = "";
      $("#charge-recipient").textContent = "o guia";
      $("#charges-meta").textContent = "";
      $("#charge-whatsapp").href = "#";
      $("#charge-whatsapp").setAttribute("aria-disabled", "true");
      $("#charge-all").disabled = true;
      return;
    }
    let selected = list.find((group) => group.id === state.chargeGroupId) || list[0];
    if (state.chargeGroupId !== selected.id) {
      state.chargeGroupId = selected.id;
      state.chargeDraft = "";
      state.chargeRenderedFor = null;
    }
    host.innerHTML = list
      .map((group) => {
        const status = billingStatus(group);
        const pending = billingPending(group);
        const wa = waNumber(group.contactPhone);
        return `<div class="charge-row${group.id === selected.id ? " is-selected" : ""}" data-charge-row="${escapeHTML(
          group.id
        )}" tabindex="0" role="group" aria-label="Cobrança de ${escapeHTML(group.name)}">
          <div class="charge-row__main"><strong>${escapeHTML(group.name)}</strong><small>${escapeHTML(
            group.contact || "Guia a confirmar"
          )} · ${escapeHTML(group.contactPhone || "sem telefone")}</small></div>
          <div class="charge-row__money"><strong>${formatBRL(pending)}</strong><small class="is-${status}">${escapeHTML(
            billingStatusLabel(group)
          )} · vence ${escapeHTML(dateBR(billingDue(group)))}</small></div>
          <div class="charge-row__actions"><a class="pms-btn" href="${
            wa
              ? `https://wa.me/${wa}?text=${encodeURIComponent(paymentMessageFor(group))}`
              : "#"
          }" target="_blank" rel="noopener" data-charge-wa="${escapeHTML(
            group.id
          )}"${wa ? "" : ' aria-disabled="true"'}>WhatsApp</a><button class="pms-btn" type="button" data-charge-paid="${escapeHTML(
            group.id
          )}">Registrar</button><button class="pms-btn" type="button" data-billing-edit="${escapeHTML(
            group.id
          )}">Editar</button></div>
        </div>`;
      })
      .join("");
    const selectChargeRow = (row) => {
      state.chargeGroupId = row.dataset.chargeRow;
      state.chargeDraft = "";
      state.chargeRenderedFor = null;
      renderCharges();
    };
    $$("[data-charge-row]").forEach((row) => {
      row.addEventListener("click", () => selectChargeRow(row));
      row.addEventListener("keydown", (event) => {
        if (!["Enter", " "].includes(event.key)) return;
        event.preventDefault();
        selectChargeRow(row);
      });
    });
    $$("[data-charge-wa]").forEach((link) =>
      link.addEventListener("click", (event) => {
        event.stopPropagation();
        const group = groups().find((item) => item.id === link.dataset.chargeWa);
        if (!group || !waNumber(group.contactPhone)) {
          event.preventDefault();
          toast("Guia sem WhatsApp cadastrado.");
          return;
        }
        window.setTimeout(() => state.store.chargeGroups([group.id], "whatsapp"), 350);
      })
    );
    $$("[data-charge-paid]").forEach((button) =>
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        openPaymentDialog(button.dataset.chargePaid);
      })
    );
    $$("[data-billing-edit]").forEach((button) =>
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        openBillingDialog(button.dataset.billingEdit);
      })
    );
    const textarea = $("#charge-message");
    if (state.chargeRenderedFor !== selected.id) {
      textarea.value = paymentMessageFor(selected);
      state.chargeDraft = textarea.value;
      state.chargeRenderedFor = selected.id;
    } else if (!textarea.value) {
      textarea.value = state.chargeDraft || paymentMessageFor(selected);
    }
    $("#charge-recipient").textContent = selected.contact || "o guia";
    $("#charges-meta").textContent = `${billingStatusLabel(selected)} · ${formatBRL(
      billingPending(selected)
    )} · vencimento ${dateBR(billingDue(selected))}`;
    const wa = waNumber(selected.contactPhone);
    const whatsapp = $("#charge-whatsapp");
    whatsapp.href = wa
      ? `https://wa.me/${wa}?text=${encodeURIComponent(textarea.value || paymentMessageFor(selected))}`
      : "#";
    whatsapp.setAttribute("aria-disabled", String(!wa));
    whatsapp.dataset.chargeWa = selected.id;
    $("#charge-all").disabled = false;
    $("#charge-all").textContent = `Enviar a ${list.length} pelo ecossistema`;
    if (activeRow && $("#charges-dialog")?.open) {
      requestAnimationFrame(() => {
        const row =
          host.querySelector(`[data-charge-row="${activeRow}"]`) ||
          host.querySelector("[data-charge-row]");
        if (row) row.focus({ preventScroll: true });
        else $("#new-billing")?.focus({ preventScroll: true });
        host.scrollTop = scrollTop;
      });
    }
  };

  const fillBillingForm = (groupId) => {
    const group = groups().find((item) => item.id === groupId);
    if (!group) return;
    const billing = billingOf(group);
    const deposit =
      billing?.installments?.find((item) => /sinal/i.test(item.label))?.amount || 0;
    const balanceInstallments = (billing?.installments || [])
      .filter((item) => !/sinal/i.test(item.label))
      .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    state.billingGroupId = group.id;
    $("#billing-group").value = group.id;
    $("#billing-total").value = billing?.total || 0;
    $("#billing-deposit").value = deposit;
    $("#billing-deposit-due").value =
      billing?.installments?.find((item) => /sinal/i.test(item.label))?.dueDate ||
      group.checkin ||
      todayISO();
    $("#billing-balance-due").value =
      balanceInstallments[0]?.dueDate || billing?.dueDate || group.checkin || todayISO();
    $("#billing-installments").value = String(
      Math.max(1, Math.min(4, balanceInstallments.length || 1))
    );
    $("#billing-notes").value = billing?.notes || "";
    $("#billing-title").textContent = billing ? "Editar cobrança" : "Cadastrar cobrança";
  };

  const openBillingDialog = (groupId = null) => {
    const fallback =
      groupId ||
      state.chargeGroupId ||
      chargeTargets()[0]?.id ||
      groups().find((group) => group.status !== "Solicitação")?.id;
    const select = $("#billing-group");
    select.innerHTML = groups()
      .filter((group) => group.status !== "Solicitação")
      .map(
        (group) =>
          `<option value="${escapeHTML(group.id)}"${
            group.id === fallback ? " selected" : ""
          }>${escapeHTML(group.name)}</option>`
      )
      .join("");
    fillBillingForm(fallback);
    const dialog = $("#billing-dialog");
    if (dialog && !dialog.open) dialog.showModal();
  };

  const openPaymentDialog = (groupId) => {
    const group = groups().find((item) => item.id === groupId);
    const billing = billingOf(group);
    if (!group || !billing) return;
    state.paymentGroupId = groupId;
    const pending = billingPending(group);
    const installments = billing.installments || [];
    const pix = state.tenant?.finance?.pix || {};
    $("#payment-title").textContent = `Pagamento · ${group.name}`;
    $("#payment-body").innerHTML = `<div class="payment-summary"><strong>${formatBRL(
      pending
    )}</strong><span>em aberto para ${formatBRL(billing.total)}</span></div><label class="field payment-amount"><span>Valor recebido</span><input class="input" id="payment-amount" type="number" inputmode="decimal" min="0.01" max="${pending}" step="0.01" value="${pending}"></label><dl class="payment-lines"><div><dt>Total da hospedagem</dt><dd>${formatBRL(
      billing.total
    )}</dd></div><div><dt>Já pago</dt><dd>${formatBRL(
      billing.paid
    )}</dd></div><div><dt>Saldo</dt><dd>${formatBRL(
      pending
    )}</dd></div><div><dt>Vencimento</dt><dd>${escapeHTML(
      dateBR(billingDue(group))
    )}</dd></div></dl><div class="payment-installments">${installments
      .map(
        (item) =>
          `<div class="payment-installment"><span>${escapeHTML(item.label)}</span><small>${escapeHTML(
            dateBR(item.dueDate)
          )}</small><strong>${formatBRL(item.amount)}</strong><em class="is-${escapeHTML(
            item.status
          )}">${item.status === "pago" ? "Pago" : item.status === "atrasado" ? "Em atraso" : "Pendente"}</em></div>`
      )
      .join("")}</div>`;
    $("#payment-pix").innerHTML = pix.key
      ? `<span class="payment-pix__label">Pix da hospedagem</span><code>${escapeHTML(
          pix.key
        )}</code><small>${escapeHTML(pix.holder || "")}${
          pix.bank ? ` · ${escapeHTML(pix.bank)}` : ""
        }</small>`
      : `<span class="payment-pix__label">Pix</span><small>Chave não cadastrada neste tenant.</small>`;
    const amountInput = $("#payment-amount");
    const syncPaymentButton = () => {
      const value = Math.max(0, Math.min(pending, Number(amountInput?.value) || 0));
      $("#confirm-payment").disabled = value <= 0 || pending <= 0;
      $("#confirm-payment").textContent =
        pending <= 0
          ? "Hospedagem quitada"
          : value >= pending
            ? `Confirmar ${formatBRL(pending)}`
            : `Receber ${formatBRL(value)}`;
    };
    amountInput?.addEventListener("input", syncPaymentButton);
    syncPaymentButton();
    const dialog = $("#payment-dialog");
    if (dialog && !dialog.open) dialog.showModal();
  };

  const currentGuideGroup = () => {
    const list = groups().filter((group) => group.status !== "Solicitação");
    return list.find((group) => group.id === state.selected) || list[0] || null;
  };

  const renderGuide = () => {
    const list = groups().filter((group) => group.status !== "Solicitação");
    const current = currentGuideGroup();
    const select = $("#guide-select");
    const signature = list.map((group) => `${group.id}:${group.status}`).join("|");
    if (select.dataset.signature !== signature) {
      select.innerHTML = list
        .map(
          (group) =>
            `<option value="${escapeHTML(group.id)}"${group.id === current?.id ? " selected" : ""}>${escapeHTML(
              group.name
            )} – ${escapeHTML(group.status)}</option>`
        )
        .join("");
      select.dataset.signature = signature;
    } else if (current) {
      select.value = current.id;
    }
    if (!current) return;
    const paymentHost = $("#guide-payment");
    if (paymentHost) {
      const billing = billingOf(current);
      const pending = billingPending(current);
      if (billing && pending > 0) {
        paymentHost.hidden = false;
        paymentHost.innerHTML = `<div><strong>Pagamento pendente</strong><span>${formatBRL(
          pending
        )} em aberto · ${escapeHTML(billingStatusLabel(current))} · vence ${escapeHTML(
          dateBR(billingDue(current))
        )}</span></div><button class="pms-btn pms-btn--primary" type="button" data-guide-pay="${escapeHTML(
          current.id
        )}">Pagar agora</button>`;
        paymentHost
          .querySelector("[data-guide-pay]")
          ?.addEventListener("click", () => openPaymentDialog(current.id));
      } else if (billing) {
        paymentHost.hidden = false;
        paymentHost.innerHTML = `<div><strong>Hospedagem quitada</strong><span>${formatBRL(
          billing.total
        )} · pagamento confirmado</span></div>`;
      } else {
        paymentHost.hidden = true;
        paymentHost.innerHTML = "";
      }
    }
    if (
      params.get("pay") === "1" &&
      billingPending(current) > 0 &&
      !state.paymentAutoOpened
    ) {
      state.paymentAutoOpened = true;
      window.setTimeout(() => openPaymentDialog(current.id), 120);
    }
    const units = guideUnits(current);
    const unassigned = (current.rooming?.unassigned || [])
      .map((id) => current.passengers?.find((person) => person.id === id)?.name)
      .filter(Boolean);
    const batchSize = 4;
    const called = Math.min(units.length, state.guideIndex);
    const next = Math.min(units.length, called + batchSize);
    const guests = units.reduce((sum, unit) => sum + unit.guests.length, 0);
    const pendingRooming = guests < Number(current.pax || 0);
    const pending = called >= units.length && (unassigned.length > 0 || pendingRooming);
    const empty = !units.length && !unassigned.length;
    $("#guide-title").textContent = current.name;
    $("#guide-sub").textContent = `${current.status} · ${units.length} quartos com rooming · ${guests} de ${
      current.pax
    } hóspedes · guia ${current.contact || "a confirmar"}`;
    $("#guide-summary").innerHTML = `<strong>${units.length} quartos</strong><span>${guests} no rooming · ${num(
      current.pax
    )} no grupo${unassigned.length ? ` · ${unassigned.length} sem quarto` : ""}</span><span>${
      empty
        ? "Sem rooming aplicado"
        : pending
          ? pendingRooming
            ? `Faltam ${Math.max(0, Number(current.pax || 0) - guests)} no rooming`
            : "Pendências sem quarto"
          : called >= units.length
            ? "Ordem concluída"
            : `Bloco ${Math.floor(called / batchSize) + 1} de ${Math.ceil(units.length / batchSize)}`
    }</span><span>${called} chamados</span>`;
    const guideOrderHost = $("#guide-order");
    const guideScroll = guideOrderHost?.scrollTop || 0;
    guideOrderHost.innerHTML =
      units
        .map((unit, index) => {
          const stateLabel = index < called ? "Chamado" : index < next ? "Próximo" : "Aguardando";
          const tone = index < called ? "is-called" : index < next ? "is-next" : "";
          return `<div class="guide-row ${tone}">
            <span class="guide-seq">${String(index + 1).padStart(2, "0")}</span>
            <div><strong>${escapeHTML(unit.family || "Grupo")}</strong><small>Quarto ${escapeHTML(
              unit.room
            )} · ${Number(unit.floor) || 1}º andar${unit.accessible ? " · acessível" : ""}</small><span>${escapeHTML(
              unit.guests.join(" · ")
            )}</span></div>
            <em>${stateLabel}</em>
          </div>`;
        })
        .join("") || `<p class="romarias-empty">Sem rooming aplicado. Abra o Roomlist para alocar as pessoas.</p>`;
    guideOrderHost.scrollTop = guideScroll;
    if (unassigned.length || pendingRooming) {
      const missing = Math.max(0, Number(current.pax || 0) - guests);
      $("#guide-order").insertAdjacentHTML(
        "beforeend",
        `<div class="guide-unassigned"><strong>Rooming pendente${
          missing ? ` (${missing})` : ""
        }</strong><span>${escapeHTML(
          unassigned.length ? unassigned.join(" · ") : `${missing} hóspedes ainda sem quarto no sistema.`
        )}</span><small>Resolva no Roomlist antes de concluir a ordem.</small></div>`
      );
    }
    const nextButton = $("#guide-next");
    nextButton.textContent = empty
      ? "Sem rooming"
      : pending
        ? pendingRooming
          ? "Rooming pendente"
          : "Pendências sem quarto"
        : called >= units.length
          ? "Ordem concluída"
          : "Chamar próximo bloco";
    nextButton.disabled = called >= units.length || !units.length || pending;
    $("#guide-rooming").href = `rooming.html?tenant=${encodeURIComponent(state.tenant.slug)}&groupId=${encodeURIComponent(
      current.id
    )}`;
  };

  const setView = (view) => {
    state.view = view;
    if (view !== "recepcao") {
      ["#charges-dialog", "#payment-dialog", "#billing-dialog"].forEach((selector) => {
        const dialog = $(selector);
        if (dialog?.open) dialog.close();
      });
    }
    $$("[data-role-view]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.roleView === view)));
    $("#view-recepcao").hidden = view !== "recepcao";
    $("#view-motorista").hidden = view !== "motorista";
    $("#view-guia").hidden = view !== "guia";
    $("#view-diretoria").hidden = view !== "diretoria";
    document.body.classList.toggle("is-driver", view === "motorista");
    document.body.classList.toggle("is-guide", view === "guia");
    const chargesButton = $("#open-charges");
    if (chargesButton) chargesButton.hidden = view !== "recepcao";
    renderChargeBar();
    const role = document.querySelector(".demo-bar__role");
    if (role)
      role.textContent =
        view === "motorista" ? "Motorista" : view === "guia" ? "Guia" : view === "diretoria" ? "Diretoria" : "Recepção";
    if (view === "motorista") renderDriver();
    if (view === "guia") renderGuide();
    if (view === "diretoria") renderDiretoria();
    if (view === "recepcao" && mapState.map) {
      window.setTimeout(() => mapState.map.invalidateSize(), 60);
    }
    if (!["motorista", "guia"].includes(view)) {
      requestAnimationFrame(() => window.Hospede.animateNumbers($$("#romarias-stats .romarias-stat strong")));
    }
  };

  const renderAll = () => {
    renderStats();
    renderChargeBar();
    renderMap();
    renderBusChips();
    renderGroups();
    renderLeads();
    if (state.view === "motorista") renderDriver();
    if (state.view === "guia") renderGuide();
    if (state.view === "diretoria") renderDiretoria();
  };

  const captureSimBaseline = () => {
    const snapshot = {};
    (state.tenant?.groups || []).forEach((group) => {
      snapshot[group.id] = {
        status: group.status,
        progress: group.progress,
        eta: group.eta,
        etaMinutes: group.etaMinutes,
        checkedIn: group.checkedIn,
        passengers: Object.fromEntries(
          (group.passengers || []).map((person) => [person.id, person.status])
        )
      };
    });
    groups().forEach((group) => {
      if (snapshot[group.id]) return;
      snapshot[group.id] = {
        status: group.status,
        progress: group.progress,
        eta: group.eta,
        etaMinutes: group.etaMinutes,
        checkedIn: group.checkedIn,
        passengers: Object.fromEntries(
          (group.passengers || []).map((person) => [person.id, person.status])
        )
      };
    });
    state.simBaseline = snapshot;
  };

  const syncSimButton = () => {
    const button = $("#simulate-movement");
    if (button) button.textContent = state.simRunning ? "Pausar simulação" : "Simular movimento";
  };

  const stopSimulation = () => {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    state.simRunning = false;
    syncSimButton();
  };

  const resetSimulation = (announce = true) => {
    stopSimulation();
    if (!state.simBaseline) captureSimBaseline();
    const inHouse = new Set(
      (state.store.state?.reservations || [])
        .filter((reservation) => reservation.groupId && reservation.status === "in-house")
        .map((reservation) => reservation.groupId)
    );
    const snapshot = Object.fromEntries(
      Object.entries(state.simBaseline || {}).filter(([id]) => !inHouse.has(id))
    );
    state.store.restoreGroupProgress(snapshot);
    state.simRemaining = {};
    state.simDuration = {};
    mapState.fitted = false;
    state.follow = false;
    state.focusGroupId = null;
    syncFollowButton();
    const active = groups().find((group) => ["Em rota", "Programada"].includes(group.status));
    if (active) state.selected = active.id;
    renderAll();
    if (announce) {
      toast(
        inHouse.size
          ? "Simulação reiniciada. Grupos com check-in concluído foram preservados."
          : "Simulação reiniciada. Os ônibus voltaram ao ponto de partida."
      );
    }
  };

  const simulationTick = () => {
    const active = groups().filter((group) => ["Em rota", "Programada"].includes(group.status));
    if (!active.length) {
      stopSimulation();
      toast("Todas as romarias chegaram. Use Reiniciar para repetir.");
      return;
    }
    const updates = [];
    active.forEach((group) => {
      const route = mapState.routes.get(routeKeyFor(group.origin));
      const duration = Math.max(
        1,
        Number(state.simDuration[group.id]) ||
          Number(route?.durationMin) ||
          Number(group.etaMinutes) ||
          30
      );
      const current = Number(group.progress || 0);
      const remaining = Number.isFinite(Number(state.simRemaining[group.id]))
        ? Number(state.simRemaining[group.id])
        : duration * (1 - current / 100);
      const nextRemaining = Math.max(0, remaining - state.simMinutesPerTick);
      const progress = Math.min(100, Math.max(0, 100 * (1 - nextRemaining / duration)));
      state.simRemaining[group.id] = nextRemaining;
      if (nextRemaining <= 0.01 || progress >= 100) {
        state.store.arriveGroup(group.id);
      } else {
        updates.push({
          id: group.id,
          patch: {
            progress,
            etaMinutes: Math.max(1, Math.ceil(nextRemaining))
          }
        });
      }
    });
    if (updates.length) state.store.advanceGroups(updates);
    renderAll();
    const remaining = groups().filter((group) => ["Em rota", "Programada"].includes(group.status));
    if (!remaining.length) {
      stopSimulation();
      state.focusGroupId = null;
      syncFollowButton();
      if (state.follow && mapState.map) {
        mapState.map.setView(HOTEL_POINT, 16, { animate: true });
      }
      toast("Todas as romarias chegaram ao hotel.");
      return;
    }
    focusArrival();
    syncFollowButton();
  };

  const setupSimulation = () => {
    $("#simulate-movement").addEventListener("click", () => {
      if (state.simRunning) {
        stopSimulation();
        return;
      }
      if (!state.simBaseline) captureSimBaseline();
      let active = groups().filter((group) => ["Em rota", "Programada"].includes(group.status));
      if (!active.length) {
        resetSimulation(false);
        active = groups().filter((group) => ["Em rota", "Programada"].includes(group.status));
      }
      if (!active.length) {
        toast("Não há romarias em rota para simular.");
        return;
      }
      state.simRunning = true;
      state.follow = true;
      state.simRemaining = {};
      active.forEach((group) => {
        const route = mapState.routes.get(routeKeyFor(group.origin));
        const duration = Math.max(
          1,
          Number(route?.durationMin) || Number(group.etaMinutes) || 30
        );
        state.simDuration[group.id] = duration;
        state.simRemaining[group.id] =
          duration * (1 - Math.max(0, Math.min(100, Number(group.progress || 0))) / 100);
      });
      syncFollowButton();
      state.timer = setInterval(simulationTick, 700);
      simulationTick();
    });
    $("#reset-simulation").addEventListener("click", () => resetSimulation(true));
    $("#follow-map").addEventListener("click", () => {
      if (state.focusGroupId) {
        state.focusGroupId = null;
        state.follow = true;
      } else {
        state.follow = !state.follow;
      }
      syncFollowButton();
      if (state.follow) focusArrival(true);
    });
    syncFollowButton();
  };

  ready.then(({ tenant }) => {
    if (window.Hospede.requireConsagrado(tenant, "Romarias")) return;
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    const demoRole = window.Hospede.role || "recepcao";
    if (demoRole !== "diretoria") {
      $$('[data-role-view="diretoria"]').forEach((button) => {
        button.hidden = true;
      });
      if (state.view === "diretoria") state.view = "recepcao";
    }
    if (!state.selected) state.selected = groups().find((group) => group.status !== "Solicitação")?.id || null;
    renderAll();
    setView(state.view);
    setupSimulation();
    $$("[data-role-view]").forEach((button) =>
      button.addEventListener("click", () => setView(button.dataset.roleView))
    );
    $("#motorista-select").addEventListener("change", (event) => {
      state.selected = event.target.value;
      renderAll();
    });
    $("#driver-exit").addEventListener("click", () => setView("recepcao"));
    $("#guide-exit").addEventListener("click", () => setView("recepcao"));
    $("#guide-next").addEventListener("click", () => {
      const group = currentGuideGroup();
      if (!group) return;
      const units = guideUnits(group);
      if (state.guideIndex < units.length) {
        state.guideIndex = Math.min(units.length, state.guideIndex + 4);
        renderGuide();
        toast(`Bloco chamado: ${Math.min(units.length, state.guideIndex)} de ${units.length} quartos.`);
      }
    });
    $("#guide-reset").addEventListener("click", () => {
      state.guideIndex = 0;
      renderGuide();
      toast("Ordem de desembarque reiniciada.");
    });
    $("#guide-select").addEventListener("change", (event) => {
      state.selected = event.target.value;
      state.guideIndex = 0;
      renderGuide();
    });
    $$("[data-close-driver-qr]").forEach((button) =>
      button.addEventListener("click", () => $("#driver-qr-dialog").close())
    );
    $$("[data-close-transport]").forEach((button) =>
      button.addEventListener("click", () => $("#transport-dialog").close())
    );
    $("#transport-dialog").addEventListener("click", (event) => {
      if (event.target === $("#transport-dialog")) $("#transport-dialog").close();
    });
    $("#transport-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const id = form.dataset.groupId;
      const data = Object.fromEntries(new FormData(form).entries());
      const group = state.store.updateGroup(id, {
        busCount: Number(data.busCount) || 1,
        plate: data.plate || "",
        busModel: data.busModel || "",
        driver: data.driver || "",
        driverPhone: data.driverPhone || "",
        contact: data.contact || "",
        contactPhone: data.contactPhone || ""
      });
      if (!group) {
        toast("Não foi possível salvar o transporte.");
        return;
      }
      $("#transport-dialog").close();
      renderAll();
      toast(`Transporte de ${group.name} atualizado.`);
    });
    $("#driver-qr-dialog").addEventListener("click", (event) => {
      if (event.target === $("#driver-qr-dialog")) $("#driver-qr-dialog").close();
    });
    $("#romaria-search").addEventListener("input", (event) => {
      state.groupSearch = event.target.value;
      renderGroups();
    });
    $("#open-charges").addEventListener("click", () => openCharges());
    $$("[data-close-charges]").forEach((button) =>
      button.addEventListener("click", () => $("#charges-dialog").close())
    );
    $("#charges-dialog").addEventListener("click", (event) => {
      if (event.target === $("#charges-dialog")) $("#charges-dialog").close();
    });
    $("#charge-message").addEventListener("input", (event) => {
      state.chargeDraft = event.target.value;
      const group = groups().find((item) => item.id === state.chargeGroupId);
      const wa = waNumber(group?.contactPhone);
      const link = $("#charge-whatsapp");
      link.href = wa
        ? `https://wa.me/${wa}?text=${encodeURIComponent(event.target.value)}`
        : "#";
    });
    trapDialogFocus($("#charges-dialog"));
    trapDialogFocus($("#payment-dialog"));
    trapDialogFocus($("#billing-dialog"));
    $("#new-billing").addEventListener("click", () => openBillingDialog());
    $("#billing-group").addEventListener("change", (event) => fillBillingForm(event.target.value));
    $$("[data-close-billing]").forEach((button) =>
      button.addEventListener("click", () => $("#billing-dialog").close())
    );
    $("#billing-dialog").addEventListener("click", (event) => {
      if (event.target === $("#billing-dialog")) $("#billing-dialog").close();
    });
    $("#billing-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const groupId = $("#billing-group").value;
      const result = state.store.saveGroupBilling(groupId, {
        total: Number($("#billing-total").value),
        deposit: Number($("#billing-deposit").value),
        depositDue: $("#billing-deposit-due").value,
        balanceDue: $("#billing-balance-due").value,
        installments: Number($("#billing-installments").value),
        notes: $("#billing-notes").value
      });
      if (!result) {
        toast("Informe um total válido para cadastrar a cobrança.");
        return;
      }
      $("#billing-dialog").close();
      renderAll();
      if ($("#charges-dialog")?.open) renderCharges();
      toast(`${result.name}: cobrança cadastrada.`);
    });
    $("#charge-copy").addEventListener("click", () =>
      copyText($("#charge-message").value, "Mensagem copiada para o WhatsApp.")
    );
    $("#charge-all").addEventListener("click", () => {
      const count = state.store.chargeGroups(
        chargeTargets().map((group) => group.id),
        "ecossistema"
      );
      if (count) toast(`Cobrança registrada para ${count} guia(s) no ecossistema.`);
    });
    $("#charge-whatsapp").addEventListener("click", (event) => {
      const link = $("#charge-whatsapp");
      const id = link.dataset.chargeWa;
      if (!id || link.getAttribute("href") === "#") {
        event.preventDefault();
        toast("Guia sem WhatsApp cadastrado. Use Copiar mensagem.");
        return;
      }
      window.setTimeout(() => state.store.chargeGroups([id], "whatsapp"), 350);
    });
    $$("[data-close-payment]").forEach((button) =>
      button.addEventListener("click", () => $("#payment-dialog").close())
    );
    $("#payment-dialog").addEventListener("click", (event) => {
      if (event.target === $("#payment-dialog")) $("#payment-dialog").close();
    });
    $("#copy-pix").addEventListener("click", () =>
      copyText(state.tenant?.finance?.pix?.key || "", "Chave Pix copiada.")
    );
    $("#confirm-payment").addEventListener("click", () => {
      const group = groups().find((item) => item.id === state.paymentGroupId);
      if (!group) return;
      const pending = billingPending(group);
      if (pending <= 0) {
        $("#payment-dialog").close();
        return;
      }
      const amount = Math.min(
        pending,
        Math.max(0, Number($("#payment-amount")?.value) || pending)
      );
      const result = state.store.payGroupBilling(group.id, "Pix", amount);
      if (!result) {
        toast("Não foi possível registrar o pagamento.");
        return;
      }
      $("#payment-dialog").close();
      renderAll();
      if ($("#charges-dialog")?.open) renderCharges();
      if (amount >= pending) {
        toast(`${group.name}: ${formatBRL(amount)} recebido. Check-in liberado.`);
      } else {
        toast(
          `${group.name}: ${formatBRL(amount)} recebido. Saldo de ${formatBRL(
            pending - amount
          )} em aberto.`
        );
      }
    });
    state.store.subscribe(() => renderAll());
    state.store.onStorage();
  });
})();
