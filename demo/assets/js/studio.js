/* Studio white-label: lista, editor, prévia, rascunho local e publicação. */

(function () {
  "use strict";

  const { ready, formatBRL, escapeHTML, $, $$, toast } = window.Hospede;

  const remoteBase = "https://raw.githubusercontent.com/killermk/hospede-demos/main/tenants";
  const localBase = "assets/data/tenants";
  const repo = "killermk/hospede-demos";
  const heroImages = [
    ["assets/img/showcase-hero.jpg", "Resort com piscina"],
    ["assets/img/casa-mare-hero.jpg", "Hotel de praia"],
    ["assets/img/aurora-hero.jpg", "Rooftop urbano"],
    ["assets/img/serra-hero.jpg", "Serra à noite"],
    ["assets/img/beach.jpg", "Praia ao pôr do sol"]
  ];
  const roomImages = [
    ["assets/img/room-01.jpg", "Quarto twin"],
    ["assets/img/room-02.jpg", "Quarto teal"],
    ["assets/img/room-03.jpg", "Suíte moderna"],
    ["assets/img/room-04.jpg", "Quarto clássico"],
    ["assets/img/room-05.jpg", "Suíte escura"],
    ["assets/img/room-06.jpg", "Quarto executivo"],
    ["assets/img/casa-mare-pool.jpg", "Deck de piscina"],
    ["assets/img/serra-suite.jpg", "Suíte de serra"]
  ];

  let currentTenant = null;
  let currentSlug = "";
  let remoteTenants = [];

  const slugify = (value) =>
    String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);

  const getDrafts = () => {
    const drafts = [];
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key || !key.startsWith("hospede:draft:")) continue;
        try {
          const tenant = JSON.parse(localStorage.getItem(key));
          if (tenant && tenant.slug) drafts.push(tenant);
        } catch (_error) {
          /* ignora rascunho inválido */
        }
      }
    } catch (_error) {
      return drafts;
    }
    return drafts;
  };

  const saveDraft = (tenant) => {
    try {
      localStorage.setItem(`hospede:draft:${tenant.slug}`, JSON.stringify(tenant));
    } catch (_error) {
      /* modo privado: o rascunho fica só na memória */
    }
  };

  const fetchJSON = async (url, timeout = 5000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  };

  const loadTenant = async (slug) => {
    const draft = getDrafts().find((item) => item.slug === slug);
    if (draft) return draft;
    try {
      return await fetchJSON(`${remoteBase}/${slug}.json`);
    } catch (_error) {
      return await fetchJSON(`${localBase}/${slug}.json`);
    }
  };

  const summary = (tenant) => ({
    slug: tenant.slug,
    name: tenant.brand.name,
    descriptor: tenant.brand.descriptor,
    city: tenant.brand.city,
    state: tenant.brand.state,
    theme: tenant.theme,
    accent: tenant.brand.accent,
    hero: tenant.hero.image,
    status: tenant.status,
    tagline: tenant.brand.tagline
  });

  const renderClientList = (activeSlug) => {
    const all = new Map();
    remoteTenants.forEach((tenant) => all.set(tenant.slug, { ...tenant, origin: "publicado" }));
    getDrafts().forEach((tenant) => all.set(tenant.slug, { ...summary(tenant), origin: "rascunho" }));
    const list = Array.from(all.values()).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    $("#client-list").innerHTML = list.length
      ? list
          .map(
            (tenant) => `<button class="client-item${tenant.slug === activeSlug ? " is-active" : ""}" type="button" data-client="${escapeHTML(
              tenant.slug
            )}">
              <span class="client-dot" style="background:${escapeHTML(tenant.accent || "#b14a2e")}"></span>
              <span><strong>${escapeHTML(tenant.name)}</strong><span>${escapeHTML(tenant.city || "")}${tenant.state ? `, ${escapeHTML(tenant.state)}` : ""}</span></span>
              <small>${escapeHTML(tenant.origin)}</small>
            </button>`
          )
          .join("")
      : `<p class="studio-empty">Nenhum cliente. Crie o primeiro.</p>`;
    $$("[data-client]").forEach((button) =>
      button.addEventListener("click", () => selectClient(button.dataset.client))
    );
  };

  const safeImage = (value, fallback = heroImages[0][0]) => {
    const text = String(value || "");
    return /^assets\/img\/[a-z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(text) ? text : fallback;
  };

  const heroOptions = (selected) => {
    const value = heroImages.some(([image]) => image === selected) ? selected : heroImages[0][0];
    return heroImages
      .map(([image, label]) => `<option value="${escapeHTML(image)}"${image === value ? " selected" : ""}>${escapeHTML(label)}</option>`)
      .join("");
  };

  const roomOptions = (selected) => {
    const value = roomImages.some(([image]) => image === selected) ? selected : roomImages[0][0];
    return roomImages
      .map(([image, label]) => `<option value="${escapeHTML(image)}"${image === value ? " selected" : ""}>${escapeHTML(label)}</option>`)
      .join("");
  };

  const renderRoomsEditor = (rooms) => {
    const list = [0, 1, 2].map((index) => rooms[index] || {
      name: `Acomodação ${index + 1}`,
      description: "",
      price: 500 + index * 100,
      capacity: 2,
      size: 28,
      bed: "Cama queen",
      image: roomImages[index % roomImages.length][0],
      amenities: [],
      available: 2
    });
    $("#rooms-editor").innerHTML = list
      .map(
        (room, index) => `<div class="room-edit" data-room-index="${index}">
          <div class="field"><label for="room-name-${index}">Nome</label><input class="input" id="room-name-${index}" data-room-name value="${escapeHTML(room.name)}"></div>
          <div class="field"><label for="room-price-${index}">Preço/noite</label><input class="input" id="room-price-${index}" data-room-price type="number" min="0" step="10" value="${Number(room.price) || 0}"></div>
          <div class="field"><label for="room-cap-${index}">Pessoas</label><input class="input" id="room-cap-${index}" data-room-capacity type="number" min="1" max="8" value="${Number(room.capacity) || 2}"></div>
          <div class="field"><label for="room-image-${index}">Imagem</label><select class="select" id="room-image-${index}" data-room-image>${roomOptions(room.image)}</select></div>
        </div>`
      )
      .join("");
  };

  const populateForm = (tenant) => {
    $("#f-name").value = tenant.brand.name || "";
    $("#f-slug").value = tenant.slug || "";
    $("#f-descriptor").value = tenant.brand.descriptor || "";
    $("#f-tagline").value = tenant.brand.tagline || "";
    $("#f-theme").value = tenant.theme || "praia";
    $("#f-accent").value = /^#[0-9a-f]{6}$/i.test(tenant.brand.accent || "") ? tenant.brand.accent : "#b14a2e";
    $("#f-city").value = tenant.brand.city || "";
    $("#f-state").value = tenant.brand.state || "";
    $("#f-address").value = tenant.brand.address || "";
    $("#f-phone").value = tenant.brand.phone || "";
    $("#f-whatsapp").value = tenant.brand.whatsappLabel || tenant.brand.whatsapp || "";
    $("#f-email").value = tenant.brand.email || "";
    $("#f-hero-image").innerHTML = heroOptions(tenant.hero.image);
    $("#f-hero-title").value = tenant.hero.title || "";
    $("#f-hero-subtitle").value = tenant.hero.subtitle || "";
    $("#f-about-title").value = tenant.about.title || "";
    $("#f-about-text").value = tenant.about.text || "";
    $("#f-status").value = tenant.status || "draft";
    $("#f-seo").value = tenant.seo?.title || "";
    $("#f-guest-tracking").checked = Boolean(tenant.preferences?.guestTracking);
    $("#f-guest-notifications").checked = Boolean(tenant.preferences?.guestNotifications);
    renderRoomsEditor(tenant.rooms || []);
    $("#studio-msg").textContent = "";
  };

  const collect = () => {
    const base = JSON.parse(JSON.stringify(currentTenant));
    const name = $("#f-name").value.trim() || "Hotel sem nome";
    const slug = slugify($("#f-slug").value) || base.slug;
    const whatsappRaw = $("#f-whatsapp").value.trim();
    const roomRows = $$("[data-room-index]");
    base.slug = slug;
    base.status = $("#f-status").value;
    base.theme = $("#f-theme").value;
    base.brand = {
      ...base.brand,
      name,
      logo: name,
      descriptor: $("#f-descriptor").value.trim(),
      tagline: $("#f-tagline").value.trim(),
      accent: $("#f-accent").value,
      city: $("#f-city").value.trim(),
      state: $("#f-state").value.trim().toUpperCase(),
      address: $("#f-address").value.trim(),
      phone: $("#f-phone").value.trim(),
      whatsapp: whatsappRaw.replace(/\D/g, ""),
      whatsappLabel: whatsappRaw,
      email: $("#f-email").value.trim()
    };
    base.hero = {
      ...base.hero,
      image: $("#f-hero-image").value,
      title: $("#f-hero-title").value.trim(),
      subtitle: $("#f-hero-subtitle").value.trim(),
      kicker: `${base.brand.city}, ${base.brand.state}`
    };
    base.about = {
      ...base.about,
      title: $("#f-about-title").value.trim(),
      text: $("#f-about-text").value.trim()
    };
    base.seo = {
      ...base.seo,
      title: $("#f-seo").value.trim() || `${name} | Hóspede Demo`,
      description: base.hero.subtitle
    };
    const guestNotifications = $("#f-guest-notifications").checked;
    base.preferences = {
      ...(base.preferences || {}),
      guestTracking: $("#f-guest-tracking").checked || guestNotifications,
      guestNotifications
    };
    base.rooms = roomRows.map((row) => {
      const index = Number(row.dataset.roomIndex);
      const original = base.rooms[index] || {};
      return {
        ...original,
        id: original.id || slugify($("[data-room-name]", row).value) || `quarto-${index + 1}`,
        name: $("[data-room-name]", row).value.trim() || `Acomodação ${index + 1}`,
        price: Number($("[data-room-price]", row).value) || 0,
        capacity: Number($("[data-room-capacity]", row).value) || 2,
        image: $("[data-room-image]", row).value,
        description: original.description || "",
        size: original.size || 28,
        bed: original.bed || "Cama queen",
        amenities: original.amenities || [],
        available: original.available ?? 2
      };
    });
    if (base.guest) {
      const pmsRooms = base.pms?.rooms || [];
      const hasGuestRoom = pmsRooms.some((room) => String(room.number) === String(base.guest.room));
      if (!hasGuestRoom) base.guest.room = pmsRooms[0]?.number || base.guest.room || "101";
      base.guest.roomType = base.guest.roomType || base.rooms[0]?.name || "";
    }
    return base;
  };

  const updatePreview = (tenant) => {
    const card = $(".preview-card");
    card.dataset.theme = tenant.theme || "praia";
    card.style.setProperty("--accent", tenant.brand.accent);
    $("#preview-hero").style.backgroundImage = `url("${safeImage(tenant.hero.image)}")`;
    $("#preview-name").textContent = tenant.brand.name;
    $("#preview-descriptor").textContent = tenant.brand.descriptor;
    $("#preview-theme").textContent = tenant.theme;
    $("#preview-city").textContent = `${tenant.brand.city}, ${tenant.brand.state}`;
    $("#preview-rooms-count").textContent = `${tenant.rooms.length} quartos`;
    $("#preview-tagline").textContent = tenant.brand.tagline;
    $("#preview-rooms").innerHTML = tenant.rooms
      .map(
        (room) => `<div class="preview-room"><span>${escapeHTML(room.name)}</span><strong>${formatBRL(room.price)}</strong></div>`
      )
      .join("");
    const tracking = Boolean(tenant.preferences?.guestTracking);
    const notifications = Boolean(tenant.preferences?.guestNotifications);
    $("#preview-guest-prefs").textContent = `App do hóspede: ${
      tracking ? "acompanhamento ligado" : "acompanhamento desligado"
    } · ${notifications ? "avisos ligados" : "avisos desligados"}.`;
    $("#preview-link").href = `site.html?tenant=${encodeURIComponent(tenant.slug)}&preview=1`;
  };

  const selectClient = async (slug) => {
    try {
      currentTenant = await loadTenant(slug);
      currentSlug = slug;
      populateForm(currentTenant);
      updatePreview(currentTenant);
      renderClientList(slug);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (_error) {
      toast("Não foi possível abrir este cliente.");
    }
  };

  const newClient = () => {
    const stamp = Date.now().toString(36).slice(-5);
    const name = "Novo Hotel";
    const slug = `hotel-${stamp}`;
    const rooms = [
      { id: "suite", name: "Suíte", description: "Acomodação de demonstração com cama queen e varanda.", price: 690, capacity: 2, size: 28, bed: "Cama queen", image: "assets/img/room-02.jpg", amenities: ["Varanda", "Café da manhã", "Ar-condicionado"], available: 3 },
      { id: "jardim", name: "Suíte Jardim", description: "Quarto amplo com vista para o jardim.", price: 890, capacity: 2, size: 34, bed: "Cama king", image: "assets/img/room-04.jpg", amenities: ["Vista jardim", "Banheira", "Café da manhã"], available: 2 },
      { id: "familia", name: "Suíte Família", description: "Dois ambientes para até quatro pessoas.", price: 1090, capacity: 4, size: 42, bed: "Cama queen + 2 solteiro", image: "assets/img/room-01.jpg", amenities: ["2 ambientes", "Varanda", "Café da manhã"], available: 1 }
    ];
    const pmsRooms = [
      ["101", rooms[0].name, "ocupado", "Hóspede Demo", "15/12"],
      ["102", rooms[0].name, "livre"],
      ["103", rooms[1].name, "limpeza"],
      ["104", rooms[1].name, "ocupado", "Ana Souza", "14/12"],
      ["201", rooms[0].name, "livre"],
      ["202", rooms[2].name, "ocupado", "Família Lima", "16/12"],
      ["203", rooms[1].name, "manutencao"],
      ["204", rooms[1].name, "ocupado", "Hóspede Demo", "15/12"],
      ["205", rooms[0].name, "livre"],
      ["301", rooms[2].name, "ocupado", "Família Prado", "15/12"],
      ["302", rooms[0].name, "limpeza"],
      ["303", rooms[0].name, "livre"]
    ].map(([number, type, status, guest, until]) => ({ number, type, status, guest: guest || "", until: until || "" }));
    const tenant = {
      slug,
      demo: true,
      status: "draft",
      vertical: "hotel",
      theme: "praia",
      brand: {
        name,
        descriptor: "Hotel · Cidade",
        tagline: "Uma estadia para lembrar.",
        logo: name,
        accent: "#b14a2e",
        accent2: "#0e3b43",
        whatsapp: "5511999990000",
        whatsappLabel: "(11) 99999-0000",
        email: "reservas@novohotel.demo",
        phone: "(11) 3000-0000",
        instagram: "@novohotel",
        address: "Rua da Demonstração, 100",
        city: "São Paulo",
        state: "SP",
        cep: "01000-000",
        lat: -23.55,
        lng: -46.63
      },
      hero: {
        image: "assets/img/showcase-hero.jpg",
        kicker: "São Paulo, SP",
        title: "Uma estadia para lembrar.",
        subtitle: "Um hotel de demonstração pronto para receber a sua marca, as suas fotos e as suas tarifas.",
        cta: "Reservar agora"
      },
      about: {
        title: "A sua marca, a nossa base.",
        text: "Este cliente foi criado no Studio. Edite a identidade, o contato, o conteúdo e os quartos para ver a mesma base mudar de marca sem fork.",
        stats: [{ value: "3", label: "acomodações" }, { value: "24h", label: "recepção" }, { value: "4,8", label: "avaliação demo" }],
        images: ["assets/img/room-02.jpg", "assets/img/casa-mare-food.jpg"]
      },
      rooms,
      experiences: [
        { title: "Café da manhã sem pressa", text: "Uma mesa de demonstração com produtos locais.", image: "assets/img/casa-mare-food.jpg", tag: "À mesa" },
        { title: "Spa", text: "Um ritual de demonstração para desacelerar.", image: "assets/img/casa-mare-spa.jpg", tag: "Bem-estar" },
        { title: "Passeio", text: "Uma experiência de demonstração perto do hotel.", image: "assets/img/beach.jpg", tag: "Ar livre" }
      ],
      dining: [{ title: "Restaurante", text: "Cozinha de demonstração.", image: "assets/img/casa-mare-food.jpg", hours: "12h às 22h" }],
      reviews: [
        { name: "Cliente Demo", origin: "São Paulo", text: "Uma avaliação de demonstração para mostrar o layout.", rating: 5 },
        { name: "Cliente Demo 2", origin: "Rio de Janeiro", text: "A mesma base, outra marca.", rating: 5 },
        { name: "Cliente Demo 3", origin: "Belo Horizonte", text: "Pronto para receber o cliente real.", rating: 4 }
      ],
      policies: { checkin: "15h", checkout: "12h", cancel: "Cancelamento gratuito até 7 dias antes.", pets: "Pets mediante taxa.", children: "Crianças até 6 anos não pagam." },
      seo: { title: `${name} | Hóspede Demo`, description: "Hotel de demonstração criado no Studio Hóspede." },
      pms: {
        occupancy: 72,
        adr: 790,
        revpar: 569,
        arrivals: 4,
        departures: 2,
        inHouse: 8,
        rooms: pmsRooms,
        arrivalsList: [
          { name: "Hóspede Demo", room: "102", time: "14:00", pax: 2, channel: "Direto", balance: 0 },
          { name: "Ana Souza", room: "104", time: "15:30", pax: 2, channel: "Booking.com", balance: 0 },
          { name: "Família Lima", room: "201", time: "16:00", pax: 4, channel: "Direto", balance: 1090 },
          { name: "Cliente Novo", room: "205", time: "18:30", pax: 2, channel: "Expedia", balance: 0 }
        ],
        departuresList: [
          { name: "Hóspede Demo", room: "101", time: "11:00", status: "Aguardando", balance: 0 },
          { name: "Ana Souza", room: "104", time: "12:00", status: "Aguardando", balance: 0 }
        ],
        housekeeping: [
          { room: "103", task: "Limpeza completa", status: "Em andamento", priority: "média", assignee: "Equipe A" },
          { room: "203", task: "Manutenção do ar", status: "Pendente", priority: "alta", assignee: "Manutenção" },
          { room: "302", task: "Inspeção", status: "Pendente", priority: "baixa", assignee: "Equipe B" }
        ],
        channels: [
          { name: "Direto", value: 48 },
          { name: "Booking.com", value: 26 },
          { name: "Expedia", value: 12 },
          { name: "Airbnb", value: 8 },
          { name: "Outros", value: 6 }
        ],
        alerts: [
          { type: "warning", title: "FNRH pendente", text: "Um hóspede ainda sem documento." },
          { type: "info", title: "Pix a conciliar", text: "Um recebimento aguardando vínculo." }
        ],
        rates: [
          { date: "12/12", weekday: "Sex", rate: 690, occupancy: 70 },
          { date: "13/12", weekday: "Sáb", rate: 890, occupancy: 88 },
          { date: "14/12", weekday: "Dom", rate: 790, occupancy: 76 },
          { date: "15/12", weekday: "Seg", rate: 690, occupancy: 62 },
          { date: "16/12", weekday: "Ter", rate: 650, occupancy: 55 },
          { date: "17/12", weekday: "Qua", rate: 670, occupancy: 58 },
          { date: "18/12", weekday: "Qui", rate: 690, occupancy: 64 }
        ],
        fnrh: { sent: 8, pending: 1 }
      },
      guest: {
        name: "Hóspede Demo",
        firstName: "Hóspede",
        room: "101",
        roomType: rooms[0].name,
        checkin: "12 dez",
        checkout: "15 dez",
        nights: 3,
        balance: rooms[0].price * 3,
        deposit: 0,
        keyCode: "1010",
        requests: [{ label: "Toalhas extras", status: "Em rota" }],
        folio: [
          { label: "Diária · 12/12", value: rooms[0].price },
          { label: "Restaurante · 13/12", value: 120 }
        ],
        upsells: [
          { title: "Late check-out", text: "Saída às 15h.", price: 120 },
          { title: "Café na varanda", text: "Serviço no quarto.", price: 70 },
          { title: "Transfer", text: "Carro privativo.", price: 180 }
        ]
      },
      ai: {
        greeting: `Olá. Sou o concierge digital do ${name}. Posso consultar disponibilidade, preparar uma reserva ou pedir governança. O que você precisa?`,
        suggestions: ["Quais quartos estão livres?", "Quero reservar uma suíte.", "Preciso de toalhas extras.", "Qual é o saldo da minha conta?"]
      }
    };
    saveDraft(tenant);
    currentTenant = tenant;
    currentSlug = slug;
    populateForm(tenant);
    updatePreview(tenant);
    renderClientList(slug);
    $("#studio-msg").textContent = "Cliente criado como rascunho local. Edite e publique quando estiver pronto.";
    toast("Novo cliente criado.");
  };

  const duplicateClient = () => {
    if (!currentTenant) return;
    const copy = JSON.parse(JSON.stringify(currentTenant));
    copy.slug = `${slugify(copy.slug)}-copia-${Date.now().toString(36).slice(-3)}`;
    copy.brand.name = `${copy.brand.name} (cópia)`;
    copy.status = "draft";
    copy.seo.title = `${copy.brand.name} | Hóspede Demo`;
    saveDraft(copy);
    currentTenant = copy;
    currentSlug = copy.slug;
    populateForm(copy);
    updatePreview(copy);
    renderClientList(copy.slug);
    toast("Cliente duplicado como rascunho.");
  };

  const exportJSON = () => {
    const tenant = collect();
    const blob = new Blob([JSON.stringify(tenant, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tenant.slug}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast("JSON exportado.");
  };

  const base64Encode = (text) => {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
    return btoa(binary);
  };

  const base64Decode = (text) => {
    const binary = atob(text.replace(/\n/g, ""));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  };

  const githubHeaders = (token) => ({
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28"
  });

  const githubGet = async (path, token) => {
    const response = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {
      headers: githubHeaders(token)
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`GitHub ${response.status} ao ler ${path}`);
    return response.json();
  };

  const githubPut = async (path, content, message, token, sha) => {
    const body = { message, content: base64Encode(content) };
    if (sha) body.sha = sha;
    const response = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {
      method: "PUT",
      headers: githubHeaders(token),
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(`GitHub ${response.status} ao gravar ${path}`);
    return response.json();
  };

  const publish = async () => {
    const token = $("#gh-token").value.trim();
    const status = $("#publish-status");
    if (!token) {
      status.textContent = "Cole um token fine-grained com Contents: Read and write.";
      status.className = "small mt-2 studio-status studio-status--error";
      return;
    }
    const tenant = collect();
    tenant.status = "published";
    const message = `Publica ${tenant.brand.name} pelo Studio Hóspede`;
    status.textContent = "Publicando…";
    status.className = "small mt-2 studio-status";
    $("#publish-client").disabled = true;
    try {
      const tenantPath = `tenants/${tenant.slug}.json`;
      const current = await githubGet(tenantPath, token);
      await githubPut(tenantPath, `${JSON.stringify(tenant, null, 2)}\n`, message, token, current?.sha);

      const indexPath = "tenants/index.json";
      const indexRemote = await githubGet(indexPath, token);
      let index = [];
      if (indexRemote?.content) {
        try {
          index = JSON.parse(base64Decode(indexRemote.content));
        } catch (_error) {
          index = [];
        }
      }
      const nextSummary = summary(tenant);
      const merged = index.filter((item) => item.slug !== tenant.slug);
      merged.push(nextSummary);
      await githubPut(indexPath, `${JSON.stringify(merged, null, 2)}\n`, message, token, indexRemote?.sha);

      saveDraft(tenant);
      currentTenant = tenant;
      $("#f-status").value = "published";
      updatePreview(tenant);
      renderClientList(tenant.slug);
      status.textContent = "Publicado. O link já lê o JSON novo.";
      status.className = "small mt-2 studio-status";
      toast("Cliente publicado no repositório de dados.");
    } catch (error) {
      console.error(error);
      status.textContent = error.message;
      status.className = "small mt-2 studio-status studio-status--error";
    } finally {
      $("#publish-client").disabled = false;
      $("#gh-token").value = "";
    }
  };

  ready.then(({ tenant, tenants }) => {
    remoteTenants = (tenants || []).map((item) => ({ ...item, origin: "publicado" }));
    currentTenant = tenant;
    currentSlug = tenant.slug;
    populateForm(tenant);
    updatePreview(tenant);
    renderClientList(tenant.slug);


    $("#new-client").addEventListener("click", newClient);
    $("#duplicate-client").addEventListener("click", duplicateClient);
    $("#export-json").addEventListener("click", exportJSON);
    $("#publish-client").addEventListener("click", publish);
    const saveDraftFromForm = () => {
      const saved = collect();
      saveDraft(saved);
      currentTenant = saved;
      currentSlug = saved.slug;
      updatePreview(saved);
      renderClientList(saved.slug);
      $("#studio-msg").textContent = "Rascunho salvo neste navegador. Use a prévia para conferir.";
      toast("Rascunho salvo.");
    };
    $("#tenant-form").addEventListener("submit", (event) => {
      event.preventDefault();
      saveDraftFromForm();
    });
    $("#tenant-form").addEventListener("input", () => {
      const preview = collect();
      updatePreview(preview);
    });
    $("#f-slug").addEventListener("blur", () => {
      $("#f-slug").value = slugify($("#f-slug").value);
    });
    $("#f-guest-notifications").addEventListener("change", (event) => {
      if (event.target.checked) $("#f-guest-tracking").checked = true;
    });
    $("#f-guest-tracking").addEventListener("change", (event) => {
      if (!event.target.checked) $("#f-guest-notifications").checked = false;
    });
  });
})();
