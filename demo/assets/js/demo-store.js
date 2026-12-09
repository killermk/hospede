/* Consagrado demo store.
   Estado compartilhado entre site, PMS, app, romarias, engenharia, chaves e IA.
   Sem backend: localStorage por tenant, com eventos e APIs idempotentes. */

(function () {
  "use strict";

  const VERSION = 20;
  const keyFor = (slug) => `hospede:demo:v${VERSION}:${slug}`;

  let state = null;
  let slug = null;
  let tenantRef = null;
  const listeners = new Set();

  const storage = {
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch (_error) {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch (_error) {
        /* modo privado: mantém em memória */
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(key);
      } catch (_error) {
        /* ignore */
      }
    }
  };

  const now = () => new Date().toISOString();
  const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const timeLabel = (iso) => {
    try {
      return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
    } catch (_error) {
      return "";
    }
  };
  const dateLabel = (value) => {
    if (!value) return "";
    const text = String(value);
    if (/^\d{2}\/\d{2}$/.test(text) || /^\d{1,2}\s/.test(text)) return text;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return text;
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(date);
  };

  const notify = () => {
    listeners.forEach((listener) => {
      try {
        listener(state);
      } catch (error) {
        console.error(error);
      }
    });
  };

  const save = () => {
    if (!slug || !state) return;
    try {
      storage.set(keyFor(slug), JSON.stringify(state));
    } catch (_error) {
      /* modo privado: a sessão segue em memória */
    }
  };

  const commit = () => {
    save();
    notify();
  };

  const addEvent = (module, title, detail, code = "", tone = "info") => {
    state.events.unshift({
      id: uid("ev"),
      at: now(),
      module,
      title,
      detail,
      code,
      tone
    });
    state.events = state.events.slice(0, 80);
  };

  const ensureRequests = () => {
    if (!Array.isArray(state.requests)) state.requests = [];
    if (!Array.isArray(state.requestCategories)) {
      state.requestCategories = [
        { id: "cat-enxoval", name: "Enxoval", team: "governanca", sla: "20 min", approvedBy: "Recepção", createdAt: now() },
        { id: "cat-climatizacao", name: "Climatização", team: "manutencao", sla: "4h", approvedBy: "Recepção", createdAt: now() },
        { id: "cat-manutencao", name: "Manutenção", team: "manutencao", sla: "4h", approvedBy: "Recepção", createdAt: now() },
        { id: "cat-alimentacao", name: "Alimentação", team: "recepcao", sla: "30 min", approvedBy: "Recepção", createdAt: now() },
        { id: "cat-recepcao", name: "Recepção", team: "recepcao", sla: "15 min", approvedBy: "Recepção", createdAt: now() },
        { id: "cat-outros", name: "Outros", team: "recepcao", sla: "15 min", approvedBy: "Recepção", createdAt: now() }
      ];
    }
  };

  const ensureGuestProfiles = () => {
    if (!Array.isArray(state.guestProfiles)) state.guestProfiles = [];
    if (!Array.isArray(state.guestStays)) state.guestStays = [];
    if (!Array.isArray(state.guestDuplicates)) state.guestDuplicates = [];
    if (!Array.isArray(state.guestMerges)) state.guestMerges = [];
    if (state.guestProfiles.length) return;
    const groups = new Map();
    (state.reservations || []).forEach((reservation) => {
      const name = reservation.guest?.name || "Hóspede";
      const key = String(name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (!groups.has(key)) {
        groups.set(key, {
          id: `guest-auto-${groups.size + 1}`,
          name,
          socialName: "",
          document: reservation.guest?.doc || "",
          documentMasked: reservation.guest?.doc ? "***.***.***-**" : "",
          birthDate: "",
          nationality: "Brasileira",
          language: "Português",
          email: reservation.guest?.email || "",
          phone: reservation.guest?.phone || "",
          city: "",
          state: "",
          status: "active",
          createdAt: reservation.createdAt || now(),
          tags: [],
          mergedInto: null,
          anonymized: false,
          preferences: [],
          alerts: [],
          notes: [],
          consents: [],
          documents: [],
          events: [],
          audit: []
        });
      }
      const profile = groups.get(key);
      state.guestStays.push({
        id: `stay-auto-${state.guestStays.length + 1}`,
        guestId: profile.id,
        reservationId: reservation.id,
        reservationCode: reservation.code || "",
        room: String(reservation.room || ""),
        roomType: reservation.roomType || "",
        floor: Number(String(reservation.room || "").charAt(0)) || 1,
        checkin: reservation.checkin || "",
        checkout: reservation.checkout || "",
        nights: Number(reservation.nights) || 0,
        rate: Number(reservation.nights) ? Math.round((Number(reservation.total) || 0) / Number(reservation.nights)) : 0,
        total: Number(reservation.total) || 0,
        channel: reservation.channel || "",
        status:
          reservation.status === "checked-out"
            ? "completed"
            : reservation.status === "pre-checkin"
              ? "pre-checkin"
              : reservation.status === "cancelled"
                ? "cancelled"
                : reservation.status === "no-show"
                  ? "no-show"
                  : reservation.status,
        pax: Number(reservation.pax) || 1,
        companions: [],
        purpose: reservation.groupId ? "Romaria" : "Lazer",
        createdAt: reservation.createdAt || now()
      });
    });
    state.guestProfiles = [...groups.values()];
    state.guestProfiles.forEach((profile) => {
      const stays = state.guestStays.filter((stay) => stay.guestId === profile.id);
      profile.tags = stays.length > 1 ? ["Recorrente"] : [];
      profile.createdAt = stays
        .map((stay) => stay.checkin)
        .filter(Boolean)
        .sort()[0] || profile.createdAt;
    });
  };

  const addNotification = (staffId, title, body, meta = {}) => {
    if (!staffId) return null;
    if (!Array.isArray(state.notifications)) state.notifications = [];
    const notification = {
      id: uid("ntf"),
      staffId,
      title,
      body,
      read: false,
      createdAt: now(),
      ...meta
    };
    state.notifications.unshift(notification);
    state.notifications = state.notifications.slice(0, 80);
    return notification;
  };

  const buildReservations = (tenant) => {
    const pms = tenant.pms || {};
    const guest = tenant.guest || {};
    const rooms = new Map((pms.rooms || []).map((room) => [room.number, room]));
    const list = (pms.arrivalsList || []).map((arrival, index) => ({
      id: `res-${tenant.slug}-${index + 1}`,
      code: `CG-${String(2401 + index).slice(-4)}`,
      guest: {
        name: arrival.name,
        firstName: String(arrival.name || "").split(" ")[0],
        email: "",
        phone: "",
        doc: ""
      },
      room: arrival.room,
      roomType: rooms.get(arrival.room)?.type || "Standard",
      checkin: "12 dez",
      checkout: "14 dez",
      arrivalTime: arrival.time || "agora",
      nights: 2,
      pax: Number(arrival.pax) || 1,
      total: 0,
      deposit: 0,
      balance: Number(arrival.balance) || 0,
      channel: arrival.channel || "Direto",
      status: "confirmed",
      groupId: arrival.groupId || null,
      fnrhSent: index < 12,
      createdAt: now()
    }));
    (pms.departuresList || []).forEach((departure, index) => {
      const room = rooms.get(departure.room);
      list.push({
        id: `res-${tenant.slug}-dep-${index + 1}`,
        code: `CG-${String(2501 + index).slice(-4)}`,
        guest: {
          name: departure.name,
          firstName: String(departure.name || "").split(" ")[0],
          email: "",
          phone: "",
          doc: ""
        },
        room: departure.room,
        roomType: room?.type || "Standard",
        checkin: "10 dez",
        checkout: "12 dez",
        arrivalTime: departure.time || "11:00",
        nights: 2,
        pax: Number(departure.pax) || 1,
        total: 0,
        deposit: 0,
        balance: Number(departure.balance) || 0,
        channel: departure.channel || "Direto",
        status: "in-house",
        groupId: null,
        arrivalListed: false,
        fnrhSent: true,
        createdAt: now()
      });
    });

    let guestReservation = list.find((reservation) => reservation.guest.name === guest.name);
    if (!guestReservation && guest.name) {
      guestReservation = {
        id: `res-${tenant.slug}-guest`,
        code: `CG-${guest.room || "000"}`,
        guest: {
          name: guest.name,
          firstName: guest.firstName || String(guest.name).split(" ")[0],
          email: "",
          phone: "",
          doc: ""
        },
        room: guest.room,
        roomType: guest.roomType || "Acomodação",
        checkin: guest.checkin || "12 dez",
        checkout: guest.checkout || "14 dez",
        arrivalTime: "14:20",
        nights: Number(guest.nights) || 2,
        pax: 2,
        total: 0,
        deposit: Number(guest.deposit) || 0,
        balance: Number(guest.balance) || 0,
        channel: "Direto",
        status: "in-house",
        groupId: guest.groupId || null,
        fnrhSent: true,
        createdAt: now()
      };
      list.push(guestReservation);
    } else if (guestReservation) {
      guestReservation.status = "in-house";
      guestReservation.checkin = guest.checkin || guestReservation.checkin;
      guestReservation.checkout = guest.checkout || guestReservation.checkout;
    }

    if (guestReservation) {
      const room = rooms.get(guestReservation.room);
      if (room) {
        room.status = "ocupado";
        room.guest = guestReservation.guest.name;
        room.until = guestReservation.checkout;
      }
    }
    return { list, guestReservation };
  };

  const buildKeys = (tenant, rooms) => {
    const config = tenant.keys || {};
    const suffix = (number) => String(number).slice(-2);
    const items = rooms.map((room) => {
      const status =
        room.status === "ocupado" ? "guest" : room.status === "manutencao" ? "maintenance" : "reception";
      const id = `CG-${room.number}-${suffix(room.number)}`;
      return {
        id,
        qr: `CG-KEY-${room.number}-${suffix(room.number)}`,
        room: room.number,
        type: "manual",
        status,
        holder: status === "guest" ? room.guest || "" : "",
        due: status === "guest" ? room.until || "" : "",
        sensor: status === "guest" || status === "maintenance" ? "absent" : "present",
        lastEvent:
          status === "guest" ? "Entregue no check-in" : status === "maintenance" ? "Na manutenção" : "No quadro",
        updatedAt: now()
      };
    });
    const overdue = items.find((item) => item.room === "104");
    if (overdue) {
      overdue.status = "overdue";
      overdue.sensor = "absent";
      overdue.lastEvent = "Check-out vencido · chave não devolvida";
    }
    const digital = (config.digital || []).map((item) => ({ ...item, type: "digital" }));
    return {
      cabinet: config.cabinet || "Quadro da recepção",
      reader: config.reader || "Leitor UHF RFID",
      scanner: config.scanner || "Scanner USB HID",
      items,
      digital,
      events: clone(config.events || [])
    };
  };

  const passengerId = (group, index) => `pax-${group.id}-${index + 1}`;
  const normalizePassenger = (group, person, index) => ({
    id: person.id || passengerId(group, index),
    name: String(person.name || "").trim(),
    family: person.family || String(person.name || "").split(" ").slice(-1)[0] || "Sem família",
    type: person.type || "adulto",
    age: person.age || "",
    doc: person.doc || "",
    phone: person.phone || "",
    need: person.need || "",
    notes: person.notes || "",
    room: person.room ? String(person.room) : "",
    status: person.status || group.status || "Pendente"
  });
  const demoFirstNames = [
    "Ana", "Bruno", "Carla", "Daniel", "Elisa", "Felipe", "Gabriela",
    "Henrique", "Isabela", "João", "Karina", "Lucas", "Mariana", "Nicolas"
  ];
  const demoLastNames = [
    "Almeida", "Barbosa", "Castro", "Duarte", "Esteves", "Ferreira",
    "Gomes", "Henriques", "Ibrahim", "Jardim", "Krüger", "Lopes"
  ];
  const expandGroupPassengers = (group) => {
    const pax = Number(group.pax) || 0;
    const passengers = group.passengers || (group.passengers = []);
    if (!pax || passengers.length >= pax) return group;
    const used = new Set(passengers.map((person) => String(person.name || "").toLowerCase()));
    let first = 0;
    let last = 0;
    while (passengers.length < pax) {
      let name = "";
      for (let guard = 0; guard < demoFirstNames.length * demoLastNames.length; guard += 1) {
        name = `${demoFirstNames[first % demoFirstNames.length]} ${
          demoLastNames[last % demoLastNames.length]
        }`;
        first += 1;
        if (first % demoFirstNames.length === 0) last += 1;
        if (!used.has(name.toLowerCase())) break;
      }
      if (!name || used.has(name.toLowerCase())) break;
      used.add(name.toLowerCase());
      passengers.push({
        name,
        family: name.split(" ").slice(-1)[0],
        type: "adulto",
        status: group.status || "Pendente"
      });
    }
    return group;
  };

  const seedRooming = (group, passengers, rooms = []) => {
    const usable = new Set((rooms || []).filter((room) => room.status !== "manutencao").map((room) => String(room.number)));
    const allowed = [...new Set((group.roomNumbers || []).map(String))].filter((number) => !usable.size || usable.has(number));
    if (!allowed.length || !passengers.length) return null;
    const roomByNumber = new Map((rooms || []).map((room) => [String(room.number), room]));
    const capacities = allowed.map(
      (roomNumber) => roomCapacity(roomByNumber.get(roomNumber)) || 2
    );
    const counts = allowed.map(() => 0);
    const base = Math.floor(passengers.length / allowed.length);
    allowed.forEach((roomNumber, index) => {
      counts[index] = Math.min(capacities[index], base);
    });
    let remaining = passengers.length - counts.reduce((sum, count) => sum + count, 0);
    while (remaining > 0) {
      let placed = false;
      for (let index = 0; index < counts.length && remaining > 0; index += 1) {
        if (counts[index] >= capacities[index]) continue;
        counts[index] += 1;
        remaining -= 1;
        placed = true;
      }
      if (!placed) break;
    }
    const assignments = [];
    let cursor = 0;
    allowed.forEach((roomNumber, index) => {
      if (cursor >= passengers.length) return;
      const count = counts[index];
      if (count <= 0) return;
      const people = passengers.slice(cursor, cursor + count);
      people.forEach((person) => {
        person.room = roomNumber;
      });
      assignments.push({
        room: roomNumber,
        floor: Number(String(roomNumber)[0]) || 1,
        family: people[0].family || "Grupo",
        guestIds: people.map((person) => person.id),
        guests: people.map((person) => person.name),
        reason: "Lista inicial do grupo",
        split: false
      });
      cursor += people.length;
    });
    if (!assignments.length) return null;
    return {
      version: 1,
      assignments,
      unassigned: passengers.filter((person) => !person.room).map((person) => person.id),
      lockedRooms: [],
      updatedAt: now(),
      appliedAt: now(),
      audit: [{ at: now(), action: "seed", detail: "Rooming inicial do grupo" }]
    };
  };
  const normalizeGroup = (group, rooms = []) => {
    const passengers = (group.passengers || []).map((person, index) => normalizePassenger(group, person, index));
    const rooming = group.rooming || seedRooming(group, passengers, rooms);
    return {
      ...group,
      checkin: group.checkin || "2026-12-12",
      checkout: group.checkout || "2026-12-14",
      passengers,
      rooming,
      roomingHistory: group.roomingHistory || [],
      roomsReady: rooming?.assignments?.length || 0
    };
  };
  const roomCapacity = (room) => (/triplo/i.test(room?.type || "") ? 3 : 2);
  const personKey = (person) =>
    String(person?.name || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const passengerById = (group, id) => group?.passengers?.find((person) => person.id === id) || null;
  const ensureRooming = (group) => {
    if (!group.rooming) {
      group.rooming = {
        version: 0,
        assignments: [],
        unassigned: group.passengers.map((person) => person.id),
        lockedRooms: [],
        updatedAt: now(),
        appliedAt: null,
        audit: []
      };
    }
    return group.rooming;
  };
  const syncRooming = (group) => {
    const rooming = ensureRooming(group);
    group.passengers.forEach((person) => {
      person.room = "";
    });
    rooming.assignments = rooming.assignments
      .map((assignment) => {
        const guestIds = (assignment.guestIds || []).filter((id) => passengerById(group, id));
        const guests = guestIds.map((id) => passengerById(group, id).name);
        guestIds.forEach((id) => {
          const person = passengerById(group, id);
          if (person) person.room = String(assignment.room);
        });
        return { ...assignment, guestIds, guests };
      })
      .filter((assignment) => assignment.guestIds.length);
    const assigned = new Set(rooming.assignments.flatMap((assignment) => assignment.guestIds));
    rooming.unassigned = group.passengers.filter((person) => !assigned.has(person.id)).map((person) => person.id);
    group.roomsReady = rooming.assignments.length;
    return rooming;
  };
  const findAssignment = (rooming, room) => rooming.assignments.find((assignment) => String(assignment.room) === String(room));

  const seed = (tenant) => {
    const pms = tenant.pms || {};
    const engineering = clone(tenant.engineering || {});
    const financeSeed = clone(tenant.finance || {});
    const rooms = (pms.rooms || []).map((room) => ({
      ...room,
      floor: Number(String(room.number)[0]) || 1,
      reservationId: null
    }));
    const firstNames = ["Ana", "Bruno", "Carla", "Daniel", "Elisa", "Felipe", "Gabriela", "Henrique"];
    const lastNames = ["Almeida", "Barbosa", "Castro", "Duarte", "Esteves", "Ferreira"];
    let occupantIndex = 0;
    rooms.forEach((room) => {
      if (room.status !== "ocupado" || room.guest) return;
      room.guest = `${firstNames[occupantIndex % firstNames.length]} ${
        lastNames[Math.floor(occupantIndex / firstNames.length) % lastNames.length]
      }`;
      occupantIndex += 1;
    });
    const staffList = (tenant.staff || []).map((person, index) => ({
      id: person.id || `staff-${index + 1}`,
      name: person.name || "",
      role: person.role || "Equipe",
      shift: person.shift || "Manhã",
      phone: person.phone || "",
      email: person.email || "",
      status: person.status || "Ativo",
      notes: person.notes || ""
    }));
    const { list, guestReservation } = buildReservations(tenant);
    const guest = tenant.guest || {};
    const groups = clone(tenant.groups || []).map((group) => {
      expandGroupPassengers(group);
      return normalizeGroup(group, rooms);
    });
    const groupRoomOwner = new Map();
    list.forEach((reservation) => {
      if (!reservation.groupId) return;
      const group = groups.find((item) => item.id === reservation.groupId);
      if (group?.status === "No hotel") reservation.status = "in-house";
    });
    groups.forEach((group) => {
      const arrived = group.status === "No hotel";
      (group.roomNumbers || []).forEach((number) => {
        const key = String(number);
        const room = rooms.find((item) => String(item.number) === key);
        if (!room) return;
        groupRoomOwner.set(key, group);
        if (arrived) {
          const stay = list.find(
            (item) =>
              item.groupId === group.id &&
              String(item.room) === key &&
              item.status !== "checked-out"
          );
          room.status = "ocupado";
          room.guest = stay?.guest.name || group.name;
          room.until = stay?.checkout || group.checkout || "";
          room.reservationId = stay?.id || null;
        } else {
          room.status = ["manutencao", "vistoria", "limpeza"].includes(room.status) ? room.status : "livre";
          room.guest = "";
          room.until = "";
          room.reservationId = null;
        }
      });
    });
    groups
      .filter((group) => group.status === "No hotel")
      .forEach((group) => {
        const assignments = group.rooming?.assignments || [];
        const total = Number(group.billing?.total) || 0;
        const roomTotal = assignments.length ? Math.round(total / assignments.length) : 0;
        assignments.forEach((assignment, index) => {
          const key = String(assignment.room);
          const room = rooms.find((item) => String(item.number) === key);
          if (!room || room.status !== "ocupado") return;
          const amount =
            index === assignments.length - 1
              ? total - roomTotal * (assignments.length - 1)
              : roomTotal;
          const existing = list.find(
            (item) =>
              item.groupId === group.id &&
              String(item.room) === key &&
              item.status !== "checked-out"
          );
          if (existing) {
            existing.total = amount;
            existing.deposit = 0;
            existing.balance = 0;
            existing.checkin = group.checkin;
            existing.checkout = group.checkout;
            existing.status = "in-house";
            room.guest = existing.guest.name;
            room.until = existing.checkout;
            room.reservationId = existing.id;
            return;
          }
          const person =
            group.passengers.find((item) => item.id === assignment.guestIds?.[0]) ||
            group.passengers[index];
          if (!person) return;
          const reservation = {
            id: `res-${group.id}-${key}`,
            code: `GRP-${String(group.short || group.id).replace(/\W+/g, "").slice(0, 3).toUpperCase()}-${key}`,
            guest: {
              name: person.name,
              firstName: String(person.name || "").split(" ")[0],
              email: "",
              phone: person.phone || group.contactPhone || "",
              doc: person.doc || ""
            },
            room: key,
            roomType: room.type || "Standard",
            checkin: group.checkin,
            checkout: group.checkout,
            arrivalTime: group.eta || "agora",
            nights: 2,
            pax: Math.max(1, assignment.guestIds?.length || 1),
            total: amount,
            deposit: 0,
            balance: 0,
            channel: "Grupo",
            status: "in-house",
            groupId: group.id,
            fnrhSent: true,
            arrivalListed: false,
            createdAt: now()
          };
          list.push(reservation);
          room.guest = person.name;
          room.until = group.checkout;
          room.reservationId = reservation.id;
        });
      });
    rooms.forEach((room) => {
      if (groupRoomOwner.has(String(room.number))) return;
      const inHouse = list.find(
        (item) =>
          String(item.room) === String(room.number) && item.status === "in-house"
      );
      const confirmed = list.find(
        (item) =>
          String(item.room) === String(room.number) &&
          ["confirmed", "pre-checkin"].includes(item.status)
      );
      if (inHouse) {
        room.status = "ocupado";
        room.guest = inHouse.guest.name;
        room.until = inHouse.checkout;
        room.reservationId = inHouse.id;
      } else if (confirmed) {
        room.status = "livre";
        room.guest = "";
        room.until = "";
        room.reservationId = null;
      } else {
        room.status = ["manutencao", "vistoria", "limpeza"].includes(room.status) ? room.status : "livre";
        room.guest = "";
        room.until = "";
        room.reservationId = null;
      }
    });
    rooms.forEach((room) => {
      room.phase =
        room.status === "ocupado"
          ? "occupied"
          : room.status === "manutencao"
            ? "maintenance"
            : room.status === "limpeza"
              ? "cleaning"
              : room.status === "vistoria"
                ? "checkout-inspection"
                : "ready";
      room.inspectionHistory = room.inspectionHistory || [];
      if (room.phase === "ready" && !room.readyAt) room.readyAt = now();
    });
    const keys = buildKeys(tenant, rooms);
    const events = [];
    const at = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();

    events.push(
      {
        id: uid("ev"),
        at: at(4),
        module: "site",
        title: "Reserva direta confirmada",
        detail: `${guest.name || "Hóspede"} · ${guest.room || "quarto"} · ${guest.nights || 2} noites`,
        code: guestReservation?.code || "CG-0000",
        tone: "ok"
      },
      {
        id: uid("ev"),
        at: at(16),
        module: "romarias",
        title: "Ônibus da Romaria de Taubaté chegou",
        detail: "2 ônibus · 86 peregrinos · 42 quartos",
        code: "ROM-01",
        tone: "ok"
      },
      {
        id: uid("ev"),
        at: at(14),
        module: "pms",
        title: "Check-in de grupo concluído",
        detail: "42 quartos liberados para a Romaria de Taubaté",
        code: "ROM-01",
        tone: "info"
      },
      {
        id: uid("ev"),
        at: at(9),
        module: "chaves",
        title: "Chave 109 devolvida",
        detail: "QR conferido pela recepção",
        code: "CG-109-09",
        tone: "ok"
      },
      {
        id: uid("ev"),
        at: at(7),
        module: "chaves",
        title: "Chave 104 em atraso",
        detail: "Check-out às 11h · sensor indica fora do quadro",
        code: "CG-104-04",
        tone: "warn"
      },
      {
        id: uid("ev"),
        at: at(5),
        module: "governança",
        title: "Pedido do app",
        detail: "Toalhas extras · quarto 304",
        code: "304",
        tone: "info"
      },
      {
        id: uid("ev"),
        at: at(3),
        module: "manutencao",
        title: "Orçamento recebido",
        detail: "Casa Brasil · R$ 400 · ar do 304",
        code: "FC-1042",
        tone: "warn"
      }
    );
    (keys.events || []).forEach((item) => {
      events.push({
        id: uid("ev"),
        at: at(30),
        module: "chaves",
        title: item.label,
        detail: item.detail,
        code: "",
        tone: item.tone || "info"
      });
    });

    const businessDay = String(financeSeed.today || new Date().toISOString().slice(0, 10));
    groups.forEach((group) => {
      const pending = groupBillingPending(group);
      if (pending <= 0) return;
      let forecast =
        financeSeed.incomes.find(
          (item) => item.id === group.billing?.forecastId && item.status !== "recebido"
        ) ||
        financeSeed.incomes.find(
          (item) =>
            item.source === "Romaria" &&
            item.status !== "recebido" &&
            (item.reference === group.short || item.description.includes(group.name))
        ) ||
        null;
      if (!forecast) {
        forecast = {
          id: uid("EN"),
          date: businessDay,
          due: group.billing?.dueDate || businessDay,
          source: "Romaria",
          reference: group.short || group.id,
          description: `Saldo da ${group.name}`,
          amount: pending,
          status: "previsto",
          method: "Pix",
          receivedAt: null,
          entryId: null
        };
        financeSeed.incomes.unshift(forecast);
      } else {
        forecast.amount = pending;
        forecast.due = group.billing?.dueDate || forecast.due;
        if (forecast.due && forecast.due < businessDay && forecast.status !== "recebido") {
          forecast.status = "atrasado";
        }
      }
      group.billing.forecastId = forecast.id;
    });
    return {
      version: VERSION,
      tenant: tenant.slug,
      seededAt: now(),
      rooms,
      reservations: list,
      guestProfiles: (tenant.guestHistory?.profiles || []).map((profile) => ({
        ...profile,
        preferences: [...(profile.preferences || [])],
        alerts: [...(profile.alerts || [])],
        notes: [...(profile.notes || [])],
        consents: [...(profile.consents || [])],
        documents: [...(profile.documents || [])],
        events: [...(profile.events || [])],
        audit: [...(profile.audit || [])]
      })),
      guestStays: (tenant.guestHistory?.stays || []).map((stay) => ({
        ...stay,
        companions: [...(stay.companions || [])]
      })),
      guestDuplicates: [...(tenant.guestHistory?.duplicates || [])],
      guestMerges: [],
      guest: {
        ...guest,
        reservationId: guestReservation?.id || null,
        keyStatus: "active"
      },
      groups,
      tasks: (pms.housekeeping || []).map((task, index) => ({
        ...task,
        id: `task-${index + 1}`,
        kind: /manuten|reparo|l[âa]mpada|fechadura|ar-condicionado|el[ée]tric|hidr[áa]ul/i.test(task.task)
          ? "manutencao"
          : /limpeza/i.test(task.task)
            ? "limpeza"
            : "governanca",
        assigneeId: staffList.find((person) => person.name === task.assignee)?.id || null,
        assignedBy: "auto",
        createdAt: now(),
        assignedAt: now()
      })),
      notifications: [
        {
          id: uid("ntf"),
          staffId: "staff-2",
          title: "Nova tarefa designada",
          body: "Limpeza de saída — quarto 305 · prioridade alta",
          taskId: "task-1",
          read: false,
          createdAt: now()
        },
        {
          id: uid("ntf"),
          staffId: "staff-1",
          title: "Vistoria final pendente",
          body: "Quarto 312 aguardando conferência da recepção",
          room: "312",
          read: false,
          createdAt: now()
        },
        {
          id: uid("ntf"),
          staffId: "staff-1",
          title: "Chamado da recepção",
          body: "Late check-out - quarto 512 - aguardando resposta",
          ticketId: "CH-2003",
          room: "512",
          read: false,
          createdAt: now()
        },
        {
          id: uid("ntf"),
          staffId: "staff-6",
          title: "Nova tarefa designada",
          body: "Troca de roupa — quarto 509",
          taskId: "task-3",
          read: false,
          createdAt: now()
        },
        {
          id: uid("ntf"),
          staffId: "staff-3",
          title: "Chamado atribuído",
          body: "Ar-condicionado — quarto 304 · SLA 4h",
          ticketId: "FC-1042",
          read: false,
          createdAt: now()
        },
        {
          id: uid("ntf"),
          staffId: "staff-1",
          title: "Chegada de grupo",
          body: "Romaria Santa Rita prevista para 15:40",
          groupId: "romaria-santa-rita",
          read: false,
          createdAt: now()
        }
      ],
      requests: [
        {
          id: "SOL-1001",
          room: "304",
          guest: "Marina Duarte",
          reservationId: null,
          category: "Enxoval",
          subcategory: "Toalhas",
          title: "Toalhas extras",
          description: "Hóspede pediu duas toalhas de banho pelo app.",
          source: "App do hóspede",
          status: "nova",
          priority: "normal",
          sla: "20 min",
          assignedTeam: "governanca",
          triagedBy: "",
          triagedAt: null,
          ticketId: null,
          resolution: "",
          createdAt: at(8),
          history: [{ at: at(8), action: "Solicitação recebida pelo app", by: "Marina Duarte" }]
        },
        {
          id: "SOL-1002",
          room: "208",
          guest: "Karina Castro",
          reservationId: null,
          category: "Climatização",
          subcategory: "Ar-condicionado",
          title: "Ar-condicionado não gela",
          description: "O split liga, mas não refrigera. Hóspede relata calor no quarto.",
          source: "App do hóspede",
          status: "nova",
          priority: "alta",
          sla: "4h",
          assignedTeam: "manutencao",
          triagedBy: "",
          triagedAt: null,
          ticketId: null,
          resolution: "",
          createdAt: at(11),
          history: [{ at: at(11), action: "Solicitação recebida pelo app", by: "Karina Castro" }]
        },
        {
          id: "SOL-1003",
          room: "304",
          guest: "Marina Duarte",
          reservationId: null,
          category: "Outros",
          subcategory: "Outros",
          title: "Adaptador de tomada",
          description: "Preciso de um adaptador para o carregador do celular.",
          source: "App do hóspede",
          status: "nova",
          priority: "normal",
          sla: "15 min",
          assignedTeam: "recepcao",
          triagedBy: "",
          triagedAt: null,
          ticketId: null,
          resolution: "",
          createdAt: at(14),
          history: [{ at: at(14), action: "Solicitação recebida pelo app", by: "Marina Duarte" }]
        }
      ],
      requestCategories: [
        { id: "cat-enxoval", name: "Enxoval", team: "governanca", sla: "20 min", approvedBy: "Recepção", createdAt: at(30) },
        { id: "cat-climatizacao", name: "Climatização", team: "manutencao", sla: "4h", approvedBy: "Recepção", createdAt: at(30) },
        { id: "cat-manutencao", name: "Manutenção", team: "manutencao", sla: "4h", approvedBy: "Recepção", createdAt: at(30) },
        { id: "cat-alimentacao", name: "Alimentação", team: "recepcao", sla: "30 min", approvedBy: "Recepção", createdAt: at(30) },
        { id: "cat-recepcao", name: "Recepção", team: "recepcao", sla: "15 min", approvedBy: "Recepção", createdAt: at(30) },
        { id: "cat-outros", name: "Outros", team: "recepcao", sla: "15 min", approvedBy: "Recepção", createdAt: at(30) }
      ],
      engineering: {
        budget: Number(engineering.budget) || 0,
        committed: Number(engineering.committed) || 0,
        pending: Number(engineering.pending) || 0,
        suppliers: engineering.suppliers || [],
        tickets: [
          ...(engineering.tickets || []).map((ticket) => ({
            ...ticket,
            type: ticket.type || "manutencao",
            team: ticket.team || "manutencao",
            assigneeId: ticket.assigneeId || "staff-3",
            assigneeName: ticket.assigneeName || "Tiago",
            messages: ticket.messages || []
          })),
          {
            id: "CH-2001",
            type: "hospede",
            room: "304",
            area: "Quarto 304",
            title: "Toalhas extras",
            description: "Hóspede pediu duas toalhas de banho pelo app.",
            priority: "média",
            status: "in-progress",
            source: "App do hóspede",
            openedBy: "Marina Duarte",
            openedAt: "2026-12-12T09:05:00-03:00",
            supplierId: null,
            cost: 0,
            sla: "30 min",
            taskId: null,
            team: "governanca",
            assigneeId: "staff-2",
            assigneeName: "Bia",
            messages: [
              {
                id: uid("msg"),
                from: "guest",
                author: "Marina Duarte",
                text: "Pode enviar duas toalhas de banho?",
                at: "2026-12-12T09:05:00-03:00"
              },
              {
                id: uid("msg"),
                from: "staff",
                author: "Bia",
                text: "Já estou levando ao quarto 304.",
                at: "2026-12-12T09:12:00-03:00"
              }
            ]
          },
          {
            id: "CH-2002",
            type: "governanca",
            room: "416",
            area: "Quarto 416",
            title: "Preparar quarto para chegada",
            description: "Quarto com saída hoje; preparar enxoval e amenities para a chegada das 15h.",
            priority: "alta",
            status: "open",
            source: "PMS · recepção",
            openedBy: "Ana",
            openedAt: "2026-12-12T09:20:00-03:00",
            supplierId: null,
            cost: 0,
            sla: "2h",
            taskId: null,
            team: "governanca",
            assigneeId: "staff-2",
            assigneeName: "Bia",
            messages: []
          },
          {
            id: "CH-2003",
            type: "recepcao",
            room: "512",
            area: "Quarto 512",
            title: "Solicitação de late check-out",
            description: "Hóspede perguntou se pode sair às 15h; aguardando confirmação da recepção.",
            priority: "baixa",
            status: "waiting-guest",
            source: "App do hóspede",
            openedBy: "Rafael Nunes",
            openedAt: "2026-12-12T08:55:00-03:00",
            supplierId: null,
            cost: 0,
            sla: "4h",
            taskId: null,
            team: "recepcao",
            assigneeId: "staff-1",
            assigneeName: "Ana",
            messages: [
              {
                id: uid("msg"),
                from: "guest",
                author: "Rafael Nunes",
                text: "Consigo ficar até as 15h?",
                at: "2026-12-12T08:55:00-03:00"
              }
            ]
          }
        ],
        quotes: engineering.quotes || [],
        purchaseOrders: engineering.purchaseOrders || []
      },
      finance: {
        period: financeSeed.period || "Mês corrente",
        today: financeSeed.today || new Date().toISOString().slice(0, 10),
        budget: Number(financeSeed.budget) || 0,
        openingBalance: Number(financeSeed.openingBalance) || 0,
        costCenters: financeSeed.costCenters || [],
        budgets: financeSeed.budgets || [],
        suppliers: financeSeed.suppliers || [],
        purchaseOrders: financeSeed.purchaseOrders || [],
        expenses: financeSeed.expenses || [],
        invoices: financeSeed.invoices || [],
        incomes: financeSeed.incomes || [],
        ledger: financeSeed.ledger || []
      },
      keys,
      events,
      owner: tenant.owner || null,
      staff: staffList
    };
  };

  const applyBlockFilter = (group, numbers, previousBlock) => {
    if (!group.rooming) return;
    const kept = group.rooming.assignments.filter((assignment) => numbers.includes(String(assignment.room)));
    const changedBlock = JSON.stringify([...(previousBlock || [])]) !== JSON.stringify([...numbers]);
    if (kept.length !== group.rooming.assignments.length || changedBlock) {
      const before = clone(group.rooming);
      before.block = [...(previousBlock || [])];
      group.roomingHistory = [before, ...(group.roomingHistory || [])].filter(Boolean).slice(0, 5);
      group.rooming = {
        ...group.rooming,
        version: (group.rooming.version || 0) + 1,
        assignments: kept,
        block: [...numbers],
        updatedAt: now(),
        audit: [
          ...(group.rooming.audit || []),
          { at: now(), action: "block", detail: `Bloco reduzido para ${numbers.length} quartos` }
        ]
      };
      syncRooming(group);
    } else {
      group.rooming.block = [...numbers];
    }
  };
  const findReservation = (id) => state.reservations.find((item) => item.id === id);
  const findRoom = (number) => state.rooms.find((item) => item.number === String(number));
  const findGroup = (id) => state.groups.find((item) => item.id === id);
  const findTicket = (id) => state.engineering.tickets.find((item) => item.id === id);
  const findRequest = (id) => (state.requests || []).find((item) => item.id === id);
  const findQuote = (id) => state.engineering.quotes.find((item) => item.id === id);
  const findKey = (value) =>
    state.keys.items.find((item) => item.id === value || item.qr === value || item.room === String(value));
  const ensureAiPolicies = () => {
    if (!Array.isArray(state.aiPolicies)) {
      state.aiPolicies = [
        { id: "policy-availability", name: "Consultar disponibilidade", tool: "Consultar disponibilidade", mode: "permitido", note: "Leitura de quartos, tarifas e reservas." },
        { id: "policy-booking", name: "Criar reserva", tool: "Criar reserva", mode: "aprovacao", note: "Sempre em prévia, com confirmação humana." },
        { id: "policy-housekeeping", name: "Pedir governança", tool: "Pedir governança", mode: "aprovacao", note: "Cria pedido após confirmação." },
        { id: "policy-money", name: "Mover dinheiro", tool: "Mover dinheiro", mode: "bloqueado", note: "Fora do escopo do concierge." }
      ];
    }
    return state.aiPolicies;
  };
  const ensureApprovalLimits = () => {
    if (!state.owner) state.owner = {};
    if (!Array.isArray(state.owner.approvalLimits)) {
      state.owner.approvalLimits = [
        { id: "limit-recepcao", label: "Compras operacionais", limit: 1000, approver: "Ana · Recepção", note: "Até este valor, a recepção resolve com o fornecedor." },
        { id: "limit-diretoria", label: "Diretoria", limit: 0, approver: "Camila · Diretoria", note: "Camila decide qualquer valor; a alçada da recepção fica até R$ 1.000." }
      ];
    }
    return state.owner.approvalLimits;
  };
  const ensureKeyDevices = () => {
    if (!Array.isArray(state.keys.devices)) {
      state.keys.devices = [
        { id: "dev-uhf-01", name: "Sensor UHF do quadro", type: "Sensor UHF", room: "Recepção", serial: "UHF-Q01", status: "online", note: "Leitura do quadro multiplexado.", updatedAt: now() },
        { id: "dev-hid-01", name: "Leitor HID da recepção", type: "Leitor HID", room: "Recepção", serial: "HID-R01", status: "online", note: "Scanner USB sem driver.", updatedAt: now() },
        { id: "dev-lock-101", name: "Fechadura do 101", type: "Fechadura digital", room: "101", serial: "LK-101", status: "online", note: "UHF + teclado.", updatedAt: now() },
        { id: "dev-lock-202", name: "Fechadura do 202", type: "Fechadura digital", room: "202", serial: "LK-202", status: "online", note: "UHF + teclado.", updatedAt: now() },
        { id: "dev-lock-304", name: "Fechadura do 304", type: "Fechadura digital", room: "304", serial: "LK-304", status: "offline", note: "Sem heartbeat desde 08:12.", updatedAt: now() },
        { id: "dev-gw-03", name: "Gateway do 3º andar", type: "Gateway", room: "3º andar", serial: "GW-03", status: "manutencao", note: "Em substituição preventiva.", updatedAt: now() }
      ];
    }
    return state.keys.devices;
  };
  const findFinanceOrder = (id) => state.finance.purchaseOrders.find((order) => order.id === id);
  const findExpense = (id) => state.finance.expenses.find((expense) => expense.id === id);
  const findInvoice = (id) => state.finance.invoices.find((invoice) => invoice.id === id);
  const findFinanceSupplier = (id) => state.finance.suppliers.find((supplier) => supplier.id === id);
  const ensureFinanceCategories = () => {
    if (!Array.isArray(state.finance.categories)) {
      state.finance.categories = [
        ...new Set(
          [
            ...(state.finance.budgets || []).map((item) => item.category),
            ...(state.finance.suppliers || []).map((item) => item.category),
            ...(state.finance.expenses || []).map((item) => item.category),
            ...(state.finance.purchaseOrders || []).map((item) => item.category)
          ].filter(Boolean)
        )
      ];
    }
    return state.finance.categories;
  };
  const nextNumber = (prefix, lists, start = 1) => {
    const values = lists
      .flat()
      .map((item) => Number(String(item?.id || "").replace(/\D/g, "")))
      .filter((value) => Number.isFinite(value));
    return `${prefix}-${Math.max(start, ...values) + 1}`;
  };
  const ledgerEntry = ({ date, description, debit, credit, amount, source, ref }) => {
    const entry = {
      id: nextNumber("L", [state.finance.ledger], 1000),
      date: date || now().slice(0, 10),
      description,
      debit,
      credit,
      amount: Number(amount) || 0,
      source: source || "Financeiro",
      ref: ref || ""
    };
    state.finance.ledger.unshift(entry);
    return entry;
  };

  const groupBillingPending = (group) => {
    const billing = group?.billing;
    if (!billing) return 0;
    return Math.max(0, Number(billing.total || 0) - Number(billing.paid || 0));
  };

  const autoAssigneeForTask = (task) => {
    const active = state.staff.filter(
      (person) => person.status === "Ativo" && person.role !== "Diretoria"
    );
    const role = task.kind === "manutencao" ? "Manutenção" : "Governança";
    const candidates = active.filter((person) => person.role === role);
    const pool = candidates.length ? candidates : active;
    const load = (person) =>
      state.tasks.filter(
        (entry) =>
          entry.id !== task.id &&
          entry.status !== "Concluída" &&
          (entry.assigneeId === person.id || entry.assignee === person.name)
      ).length;
    return [...pool].sort((a, b) => load(a) - load(b) || a.name.localeCompare(b.name))[0] || null;
  };

  const findGuestProfile = (id) => (state.guestProfiles || []).find((profile) => profile.id === id) || null;

  const guestStays = (id) =>
    (state.guestStays || [])
      .filter((stay) => stay.guestId === id)
      .sort((a, b) => String(b.checkin || "").localeCompare(String(a.checkin || "")));

  const guestMetrics = (id) => {
    const stays = guestStays(id);
    const counted = stays.filter((stay) => ["completed", "in-house"].includes(stay.status));
    const sorted = [...counted].sort((a, b) => String(a.checkin || "").localeCompare(String(b.checkin || "")));
    const first = sorted[0] || null;
    const last = sorted[sorted.length - 1] || null;
    const nights = counted.reduce((sum, stay) => sum + Number(stay.nights || 0), 0);
    const total = counted.reduce((sum, stay) => sum + Number(stay.total || 0), 0);
    return {
      stays: counted.length,
      nights,
      total,
      avgNight: nights ? total / nights : 0,
      first,
      last,
      next: [...stays]
        .filter((stay) => ["confirmed", "pre-checkin"].includes(stay.status))
        .sort((a, b) => String(a.checkin || "").localeCompare(String(b.checkin || "")))[0] || null
    };
  };

  const addGuestAudit = (profile, action, detail, actor = "Sistema") => {
    if (!profile) return;
    profile.audit = profile.audit || [];
    profile.audit.unshift({ at: now(), actor, action, detail });
  };

  const addGuestEvent = (profile, type, title, detail, actor = "Sistema", ref = "") => {
    if (!profile) return;
    profile.events = profile.events || [];
    profile.events.unshift({ id: uid("gev"), type, title, detail, at: now(), actor, ref });
  };

  const guestTimeline = (id) => {
    const profile = findGuestProfile(id);
    if (!profile) return [];
    const events = [];
    guestStays(id).forEach((stay) => {
      events.push({
        at: stay.checkin,
        type: "stay",
        title: `Check-in · quarto ${stay.room}`,
        detail: `${stay.roomType} · ${stay.nights} noites · ${stay.channel}`,
        ref: stay.reservationCode
      });
      if (stay.checkout) {
        events.push({
          at: stay.checkout,
          type: "stay",
          title: `Check-out · quarto ${stay.room}`,
          detail: `${stay.status === "completed" ? "Estadia concluída" : stay.status}`,
          ref: stay.reservationCode
        });
      }
    });
    (profile.notes || []).forEach((note) => {
      events.push({ at: note.createdAt, type: "note", title: "Nota registrada", detail: note.text, ref: note.visibility });
    });
    (profile.consents || []).forEach((consent) => {
      events.push({
        at: consent.grantedAt || consent.revokedAt,
        type: "consent",
        title: consent.granted ? `Consentimento · ${consent.purpose}` : `Consentimento revogado · ${consent.purpose}`,
        detail: consent.legalBasis,
        ref: consent.channel
      });
    });
    (profile.events || []).forEach((event) => {
      events.push({ at: event.at, type: event.type, title: event.title, detail: event.detail, ref: event.ref });
    });
    const currentRoom = guestStays(id).find((stay) => stay.status === "in-house")?.room;
    if (currentRoom) {
      (state.requests || [])
        .filter((request) => String(request.room) === String(currentRoom) && request.guest === profile.name)
        .forEach((request) => {
          events.push({
            at: request.createdAt,
            type: "request",
            title: request.title,
            detail: `${request.category} · ${request.status}`,
            ref: request.id
          });
        });
      (state.engineering?.tickets || [])
        .filter(
          (ticket) =>
            String(ticket.room) === String(currentRoom) &&
            (String(ticket.source || "").includes("App do hóspede") || ticket.requestId)
        )
        .forEach((ticket) => {
          events.push({
            at: ticket.openedAt,
            type: "ticket",
            title: ticket.title,
            detail: `${ticket.status} · ${ticket.priority}`,
            ref: ticket.id
          });
        });
    }
    return events.filter((event) => event.at).sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  };

  const api = {
    get state() {
      return state;
    },
    use(tenant) {
      tenantRef = tenant;
      slug = tenant.slug;
      const raw = storage.get(keyFor(slug));
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed.version === VERSION) {
            state = parsed;
            ensureRequests();
            ensureGuestProfiles();
            return api;
          }
        } catch (_error) {
          /* re-seed */
        }
      }
      state = seed(tenant);
      ensureRequests();
      ensureGuestProfiles();
      save();
      return api;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onStorage() {
      window.addEventListener("storage", (event) => {
        if (event.key === keyFor(slug) && event.newValue) {
          try {
            state = JSON.parse(event.newValue);
            ensureRequests();
            ensureGuestProfiles();
            notify();
          } catch (_error) {
            /* ignore */
          }
        }
      });
    },
    getGuest() {
      const guest = state.guest || {};
      const reservation =
        state.reservations.find((item) => item.id === guest.reservationId) ||
        state.reservations.find((item) => item.guest.name === guest.name);
      const group = state.groups.find((item) => item.id === (reservation?.groupId || guest.groupId));
      return {
        ...guest,
        reservation: reservation || null,
        group: group || null,
        room: reservation?.room || guest.room,
        roomType: reservation?.roomType || guest.roomType,
        checkin: reservation?.checkin || guest.checkin,
        checkout: reservation?.checkout || guest.checkout,
        balance: reservation && reservation.total ? reservation.balance : guest.balance,
        nights: reservation?.nights || guest.nights,
        code: reservation?.code || "",
        status: reservation?.status || ""
      };
    },
    getReservationByCode(code) {
      return state.reservations.find((item) => item.code === code || item.id === code) || null;
    },
    activateReservation(code) {
      const reservation = api.getReservationByCode(code);
      if (!reservation) return null;
      state.guest = {
        ...state.guest,
        name: reservation.guest.name,
        firstName: reservation.guest.firstName,
        room: reservation.room,
        roomType: reservation.roomType,
        checkin: reservation.checkin,
        checkout: reservation.checkout,
        nights: reservation.nights,
        balance: reservation.balance,
        deposit: Number(reservation.deposit || 0),
        reservationId: reservation.id,
        groupId: reservation.groupId,
        keyStatus: reservation.status === "in-house" ? "active" : "pending",
        keyCode: String(reservation.code || reservation.room || "").replace(/\D/g, "").slice(-4).padStart(4, "0"),
        docProvided: Boolean(reservation.docProvided),
        requests: [],
        folio: [{ label: `Diárias · ${reservation.nights} noites`, value: reservation.total || 0 }],
        upsells: state.guest?.upsells || []
      };
      commit();
      return reservation;
    },
    exportReservation(reservation) {
      const payload = {
        v: 3,
        a: [
          reservation.code,
          reservation.room,
          reservation.roomType,
          reservation.checkin,
          reservation.checkout,
          reservation.nights,
          reservation.pax,
          reservation.total,
          reservation.guest.firstName || "Hóspede",
          Number(reservation.deposit || 0)
        ]
      };
      return btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    },
    importReservation(payload) {
      try {
        const data = JSON.parse(decodeURIComponent(escape(atob(payload))));
        if (data.v === 3 && Array.isArray(data.a)) {
          const [code, room, roomType, checkin, checkout, nights, pax, total, firstName, deposit] = data.a;
          const existing = api.getReservationByCode(code);
          if (existing) return api.activateReservation(existing.code);
          const reservation = {
            id: uid("res"),
            code,
            guest: { name: firstName || "Hóspede", firstName: firstName || "Hóspede", email: "", phone: "", doc: "" },
            room,
            roomType,
            checkin,
            checkout,
            arrivalTime: "agora",
            nights: Number(nights) || 1,
            pax: Number(pax) || 2,
            total: Number(total) || 0,
            deposit: Number(deposit) || 0,
            balance: Math.max(0, Number(total) - Number(deposit || 0)),
            channel: "Direto",
            status: "confirmed",
            groupId: null,
            createdAt: now()
          };
          state.reservations.unshift(reservation);
          state.guest = {
            name: reservation.guest.name,
            firstName: reservation.guest.firstName,
            room: reservation.room,
            roomType: reservation.roomType,
            checkin: reservation.checkin,
            checkout: reservation.checkout,
            nights: reservation.nights,
            balance: reservation.balance,
            deposit: reservation.deposit,
            reservationId: reservation.id,
            keyStatus: "pending",
            requests: [],
            folio: [{ label: `Diárias · ${reservation.nights} noites`, value: reservation.total }],
            upsells: state.guest?.upsells || []
          };
          addEvent("app", "Estadia aberta no celular", `${reservation.guest.name} · quarto ${reservation.room}`, reservation.code, "info");
          commit();
          return reservation;
        }
        if (data.v === 2 && data.r) {
          const source = data.r;
          const existing = api.getReservationByCode(source.code);
          if (existing) return api.activateReservation(existing.code);
          const reservation = {
            id: uid("res"),
            code: source.code,
            guest: { name: source.guest?.name || "Hóspede", firstName: source.guest?.name || "Hóspede", email: "", phone: "", doc: "" },
            room: source.room,
            roomType: source.roomType,
            checkin: source.checkin,
            checkout: source.checkout,
            arrivalTime: "agora",
            nights: Number(source.nights) || 1,
            pax: Number(source.pax) || 2,
            total: Number(source.total) || 0,
            deposit: Number(data.d) || 0,
            balance: Math.max(0, Number(source.total) - Number(data.d || 0)),
            channel: "Direto",
            status: "confirmed",
            groupId: null,
            createdAt: now()
          };
          state.reservations.unshift(reservation);
          state.guest = {
            name: reservation.guest.name,
            firstName: reservation.guest.firstName,
            room: reservation.room,
            roomType: reservation.roomType,
            checkin: reservation.checkin,
            checkout: reservation.checkout,
            nights: reservation.nights,
            balance: reservation.balance,
            deposit: reservation.deposit,
            reservationId: reservation.id,
            keyStatus: reservation.status === "in-house" ? "active" : "pending",
            requests: [],
            folio: [{ label: `Diárias · ${reservation.nights} noites`, value: reservation.total }],
            upsells: state.guest?.upsells || []
          };
          addEvent("app", "Estadia aberta no celular", `${reservation.guest.name} · quarto ${reservation.room}`, reservation.code, "info");
          commit();
          return reservation;
        }
        return null;
      } catch (_error) {
        return null;
      }
    },
    createReservation(data) {
      const marketingRoom = (tenantRef.rooms || []).find((room) => room.id === data.roomId);
      const roomType = marketingRoom?.name || data.roomName || "Standard Casal";
      const used = new Set(
        state.reservations
          .filter((item) => ["confirmed", "pre-checkin", "in-house"].includes(item.status))
          .map((item) => String(item.room))
      );
      const room = state.rooms.find(
        (item) => item.type === roomType && item.status === "livre" && !used.has(String(item.number))
      );
      if (!room) return null;
      const name = data.name || "Hóspede";
      const reservation = {
        id: uid("res"),
        code: `CG-${room.number}-${Math.floor(10 + Math.random() * 89)}`,
        guest: {
          name,
          firstName: String(name).split(" ")[0],
          docProvided: Boolean(data.doc)
        },
        room: room.number,
        roomType: room.type,
        checkin: data.checkin || "a definir",
        checkout: data.checkout || "a definir",
        arrivalTime: "agora",
        nights: Number(data.nights) || 1,
        pax: Number(data.pax) || 2,
        total: Number(data.total) || 0,
        deposit: Number(data.deposit) || 0,
        balance: Math.max(0, Number(data.total) - Number(data.deposit)),
        channel: "Direto",
        status: "confirmed",
        groupId: null,
        createdAt: now()
      };
      state.reservations.unshift(reservation);
      state.guest = {
        ...state.guest,
        name: reservation.guest.name,
        firstName: reservation.guest.firstName,
        room: reservation.room,
        roomType: reservation.roomType,
        checkin: reservation.checkin,
        checkout: reservation.checkout,
        nights: reservation.nights,
        balance: reservation.balance,
        deposit: reservation.deposit,
        reservationId: reservation.id,
        groupId: null,
        keyStatus: "pending",
        requests: [],
        folio: [
          { label: `Diárias · ${reservation.nights} noites`, value: reservation.total },
          { label: "Sinal / depósito", value: reservation.deposit }
        ],
        upsells: state.guest?.upsells || []
      };
      addEvent("site", "Reserva direta confirmada", `${name} · quarto ${room.number} · ${reservation.nights} noites`, reservation.code, "ok");
      addEvent("pms", "Nova chegada", `${name} · quarto ${room.number} · ${reservation.checkin}`, reservation.code, "info");
      commit();
      return reservation;
    },
    checkIn(id) {
      const reservation = findReservation(id);
      if (!reservation) return null;
      const reservationGroup = reservation.groupId
        ? state.groups.find((group) => group.id === reservation.groupId)
        : null;
      if (reservationGroup && groupBillingPending(reservationGroup) > 0) {
        api.lastCheckinError = "billing";
        return null;
      }
      const openBalance = !reservationGroup && Number(reservation.balance) > 0;
      let room = findRoom(reservation.room);
      if (!room) {
        room = state.rooms.find((item) => item.type === reservation.roomType && item.status === "livre");
        if (room) reservation.room = room.number;
      }
      if (!room || room.status !== "livre") {
        api.lastCheckinError = "room";
        return null;
      }
      reservation.status = "in-house";
      room.status = "ocupado";
      room.guest = reservation.guest.name;
      room.until = reservation.checkout;
      room.reservationId = reservation.id;
      const manualKey = state.keys.items.find((item) => item.room === String(room.number) && item.type === "manual");
      if (manualKey) {
        manualKey.status = "guest";
        manualKey.holder = reservation.guest.name;
        manualKey.due = reservation.checkout;
        manualKey.sensor = "absent";
        manualKey.lastEvent = "Entregue no check-in";
        manualKey.updatedAt = now();
      }
      if (!state.keys.digital.some((item) => item.room === String(room.number) && item.status === "active")) {
        state.keys.digital.unshift({
          id: `DG-${room.number}-${Math.floor(10 + Math.random() * 89)}`,
          room: String(room.number),
          guest: reservation.guest.name,
          status: "active",
          issued: timeLabel(now()),
          expires: reservation.checkout
        });
      }
      const group = state.groups.find((item) => item.id === reservation.groupId);
      if (group) group.checkedIn = Math.min(group.pax, Number(group.checkedIn || 0) + Number(reservation.pax || 1));
      if (state.guest?.reservationId === reservation.id) {
        state.guest.room = room.number;
        state.guest.keyStatus = "active";
      }
      if (openBalance) {
        reservation.balanceOpen = true;
        addEvent(
          "pms",
          "Check-in com saldo em aberto",
          `${reservation.guest.name} · quarto ${room.number} · ${reservation.balance}`,
          reservation.code,
          "warn"
        );
      }
      addEvent("pms", "Check-in concluído", `${reservation.guest.name} · quarto ${room.number}`, reservation.code, "ok");
      addEvent("chaves", "Chave emitida", `Quarto ${room.number} · manual + digital`, manualKey?.qr || "", "info");
      commit();
      return reservation;
    },
    requestCheckout(id) {
      const reservation = findReservation(id);
      if (!reservation || reservation.status !== "in-house") return null;
      reservation.status = "checkout-requested";
      reservation.checkoutRequestedAt = now();
      reservation.checkoutRequestedBy = "App do hóspede";
      const reception = state.staff.find(
        (person) => person.role === "Recepção" && person.status === "Ativo"
      );
      addNotification(reception?.id, "Check-out solicitado", `${reservation.guest.name} · quarto ${reservation.room}`, {
        room: String(reservation.room),
        reservationId: reservation.id
      });
      addEvent(
        "app",
        "Check-out solicitado",
        `${reservation.guest.name} · quarto ${reservation.room}`,
        reservation.id,
        "info"
      );
      commit();
      return reservation;
    },
    checkOut(id, options = {}) {
      const reservation = findReservation(id);
      if (!reservation || !["in-house", "checkout-requested"].includes(reservation.status)) return null;
      const at = now();
      const by = options.by || "Recepção";
      reservation.status = "checked-out";
      reservation.checkoutAt = at;
      reservation.checkoutBy = by;
      const room = findRoom(reservation.room);
      if (room) {
        room.status = "vistoria";
        room.phase = "checkout-inspection";
        room.inspectionStage = "checkout";
        room.guest = "";
        room.until = "";
        room.reservationId = null;
        room.lastCheckout = {
          at,
          guest: reservation.guest.name,
          by,
          reservationId: reservation.id
        };
        room.checkoutGuest = reservation.guest.name;
        room.checkoutReservationId = reservation.id;
        room.inspectionHistory = room.inspectionHistory || [];
        room.inspectionHistory.unshift({ stage: "checkout", result: "pending", at, by });
      }
      const manualKey = state.keys.items.find((item) => item.room === String(reservation.room) && item.type === "manual");
      if (manualKey) {
        if (manualKey.sensor === "present" || manualKey.status === "reception") {
          manualKey.status = "reception";
          manualKey.holder = "";
          manualKey.due = "";
          manualKey.sensor = "present";
          manualKey.lastEvent = "Devolvida antes do check-out";
        } else {
          manualKey.status = "overdue";
          manualKey.holder = reservation.guest.name;
          manualKey.due = reservation.checkout;
          manualKey.lastEvent = "Check-out sem devolução";
          addEvent("chaves", "Chave manual pendente", `Quarto ${reservation.room} · aguardando devolução`, manualKey.qr, "warn");
        }
        manualKey.updatedAt = now();
      }
      state.keys.digital.forEach((item) => {
        if (item.room === String(reservation.room) && item.status === "active") item.status = "revoked";
      });
      const reception = state.staff.find((person) => person.role === "Recepção" && person.status === "Ativo");
      addNotification(
        reception?.id,
        "Vistoria de check-out",
        `Quarto ${reservation.room} · ${reservation.guest.name} saiu. Vistoria pendente.`,
        { room: String(reservation.room), reservationId: reservation.id }
      );
      if (state.guest?.reservationId === reservation.id) state.guest.keyStatus = "expired";
      addEvent("pms", "Check-out concluído", `${reservation.guest.name} · quarto ${reservation.room}`, reservation.code, "ok");
      addEvent("governança", "Vistoria de check-out pendente", `Quarto ${reservation.room} · ${reservation.guest.name}`, String(reservation.room), "warn");
      addEvent("chaves", "Chave devolvida", `Quarto ${reservation.room} · baixa no quadro`, manualKey?.qr || "", "ok");
      commit();
      return reservation;
    },
    inspectRoom(roomNumber, result, notes = "", by = "Recepção") {
      const room = findRoom(roomNumber);
      if (!room) return null;
      const stage =
        room.phase === "final-inspection" ? "final" : room.phase === "checkout-inspection" ? "checkout" : null;
      if (!stage) return null;
      const at = now();
      room.inspectionHistory = room.inspectionHistory || [];
      room.inspectionHistory.unshift({ stage, result, notes, by, at });
      const cleaningStaff =
        state.staff.find((person) => person.name === "Bia" && person.status === "Ativo") ||
        state.staff.find((person) => person.role === "Governança" && person.status === "Ativo");
      const maintenanceStaff =
        state.staff.find((person) => person.name === "Tiago" && person.status === "Ativo") ||
        state.staff.find((person) => person.role === "Manutenção" && person.status === "Ativo");
      const createCleaningTask = () => {
        const task = {
          id: uid("task"),
          room: String(room.number),
          task: "Limpeza de check-out",
          status: "Pendente",
          priority: "média",
          assignee: cleaningStaff?.name || "Governança",
          assigneeId: cleaningStaff?.id || null,
          assignedBy: "manual",
          kind: "limpeza",
          source: "Vistoria de check-out",
          createdAt: at,
          assignedAt: at,
          roomPhase: "cleaning"
        };
        state.tasks.unshift(task);
        addNotification(
          cleaningStaff?.id,
          "Nova limpeza designada",
          `Quarto ${room.number} · ${notes || "liberado pela vistoria"}`,
          { taskId: task.id, room: String(room.number) }
        );
        return task;
      };
      const createMaintenanceTask = () => {
        const task = {
          id: uid("task"),
          room: String(room.number),
          task: "Manutenção pós check-out",
          status: "Pendente",
          priority: "alta",
          assignee: maintenanceStaff?.name || "Manutenção",
          assigneeId: maintenanceStaff?.id || null,
          assignedBy: "manual",
          kind: "manutencao",
          source: "Vistoria de check-out",
          createdAt: at,
          assignedAt: at,
          roomPhase: "maintenance"
        };
        state.tasks.unshift(task);
        const ticket = {
          id: `FC-${1047 + state.engineering.tickets.length}`,
          type: "manutencao",
          team: "manutencao",
          room: String(room.number),
          area: `Quarto ${room.number}`,
          title: "Manutenção pós check-out",
          description: notes || "Quarto interditado pela vistoria de check-out.",
          priority: "alta",
          status: "open",
          source: "Vistoria de check-out",
          openedBy: by,
          openedAt: at,
          supplierId: null,
          cost: 0,
          sla: "4h",
          taskId: task.id,
          assigneeId: maintenanceStaff?.id || null,
          assigneeName: maintenanceStaff?.name || "Manutenção",
          messages: [
            {
              id: uid("msg"),
              from: "staff",
              author: by,
              text: notes || "Quarto interditado pela vistoria de check-out.",
              at
            }
          ]
        };
        state.engineering.tickets.unshift(ticket);
        room.ticketId = ticket.id;
        addNotification(
          maintenanceStaff?.id,
          "Chamado de manutenção atribuído",
          `Quarto ${room.number} · ${ticket.title}`,
          { ticketId: ticket.id, taskId: task.id, room: String(room.number) }
        );
        return task;
      };
      if (stage === "checkout") {
        room.inspectionStage = null;
        if (result === "cleaning") {
          room.status = "limpeza";
          room.phase = "cleaning";
          createCleaningTask();
          addEvent("governança", "Quarto liberado para limpeza", `Quarto ${room.number} · ${by}`, String(room.number), "info");
        } else if (result === "maintenance") {
          room.status = "manutencao";
          room.phase = "maintenance";
          createMaintenanceTask();
          addEvent("manutenção", "Quarto enviado para manutenção", `Quarto ${room.number} · ${notes || "vistoria"}`, String(room.number), "warn");
        } else if (result === "approved") {
          room.status = "livre";
          room.phase = "ready";
          room.readyAt = at;
          addEvent("pms", "Quarto liberado na vistoria", `Quarto ${room.number} · ${by}`, String(room.number), "ok");
        } else {
          return null;
        }
      } else {
        room.inspectionStage = null;
        if (result === "approved") {
          room.status = "livre";
          room.phase = "ready";
          room.readyAt = at;
          state.tasks
            .filter((task) => String(task.room) === String(room.number) && task.status !== "Concluída")
            .filter((task) => ["limpeza", "manutencao"].includes(task.kind))
            .forEach((task) => {
              task.status = "Concluída";
              task.completedAt = at;
            });
          addEvent("pms", "Vistoria final aprovada", `Quarto ${room.number} livre para venda`, String(room.number), "ok");
          addEvent("governança", "Quarto liberado", `Quarto ${room.number} · ${by}`, String(room.number), "ok");
        } else if (result === "cleaning") {
          room.status = "limpeza";
          room.phase = "cleaning";
          createCleaningTask();
          addEvent("governança", "Vistoria reprovada", `Quarto ${room.number} volta para limpeza`, String(room.number), "warn");
        } else if (result === "maintenance") {
          room.status = "manutencao";
          room.phase = "maintenance";
          createMaintenanceTask();
          addEvent("manutenção", "Vistoria reprovada", `Quarto ${room.number} vai para manutenção`, String(room.number), "warn");
        } else {
          return null;
        }
      }
      commit();
      return room;
    },
    addTask(data) {
      const task = {
        id: uid("task"),
        room: String(data.room || ""),
        task: data.task || "Solicitação",
        status: "Pendente",
        priority: data.priority || "média",
        assignee: data.assignee || "Bia",
        assigneeId: null,
        assignedBy: "auto",
        kind: data.kind || "governanca",
        source: data.source || "PMS",
        createdAt: now()
      };
      const person = state.staff.find((item) => item.name === task.assignee);
      task.assigneeId = person?.id || null;
      task.assignedAt = now();
      state.tasks.unshift(task);
      if (task.source !== "App do hóspede") {
        addNotification(
          person?.id,
          "Nova tarefa designada",
          `${task.task} · quarto ${task.room}`,
          { taskId: task.id, room: task.room }
        );
      }
      if (task.kind === "manutencao" && task.source !== "App do hóspede") {
        api.createTicket({
          room: task.room,
          title: task.task,
          description: data.description || "Aberto a partir de uma solicitação de governança.",
          priority: task.priority,
          source: task.source
        });
      }
      if (task.source === "App do hóspede") {
        const ticket = api.createTicket({
          type: task.kind === "manutencao" ? "manutencao" : "hospede",
          team: task.kind === "manutencao" ? "manutencao" : "governanca",
          room: task.room,
          area: `Quarto ${task.room}`,
          title: task.task,
          description: data.description || `Pedido feito pelo app: ${task.task}.`,
          priority: task.priority,
          source: "App do hóspede",
          openedBy: data.openedBy || state.guest?.name || "Hóspede",
          assigneeId: person?.id,
          message: data.description || `Pedido feito pelo app: ${task.task}.`
        });
        task.ticketId = ticket.id;
      }
      addEvent(data.source === "App do hóspede" ? "app" : "governança", "Novo pedido", `${task.task} · quarto ${task.room}`, task.room, "info");
      commit();
      return task;
    },
    addRequestCategory(data = {}) {
      ensureRequests();
      const name = String(data.name || "").trim();
      if (!name) return null;
      const normalized = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (state.requestCategories.some((category) => category.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === normalized)) {
        return null;
      }
      const category = {
        id: uid("cat"),
        name,
        team: data.team || "recepcao",
        sla: data.sla || "15 min",
        approvedBy: data.approvedBy || "Recepção",
        createdAt: now()
      };
      state.requestCategories.push(category);
      addEvent("solicitações", "Categoria aprovada", `${category.name} · ${category.team}`, category.id, "ok");
      commit();
      return category;
    },
    assignRequestCategory(id, categoryName, by = "Recepção") {
      const request = findRequest(id);
      const category = (state.requestCategories || []).find((item) => item.name === categoryName);
      if (!request || !category) return null;
      request.category = category.name;
      request.subcategory = category.name;
      request.assignedTeam = category.team;
      request.sla = category.sla;
      request.status = request.status === "nova" ? "em-triagem" : request.status;
      request.history.unshift({ at: now(), action: `Categoria aprovada: ${category.name}`, by });
      addEvent("solicitações", "Solicitação categorizada", `${request.title} · ${category.name}`, request.id, "info");
      commit();
      return request;
    },
    createRequest(data = {}) {
      ensureRequests();
      const room = String(data.room || "");
      const title = String(data.title || "Solicitação").trim();
      if (!room || !title) return null;
      const at = now();
      const request = {
        id: nextNumber("SOL", [state.requests], 1000),
        room,
        guest: String(data.guest || state.guest?.name || "Hóspede"),
        reservationId: data.reservationId || null,
        category: data.category || "Outros",
        subcategory: data.subcategory || "",
        title,
        description: String(data.description || ""),
        source: data.source || "Recepção",
        status: "nova",
        priority: data.priority || "normal",
        sla: data.sla || "15 min",
        assignedTeam: data.assignedTeam || "recepcao",
        triagedBy: "",
        triagedAt: null,
        ticketId: null,
        resolution: "",
        createdAt: at,
        history: [{ at, action: "Solicitação recebida", by: data.createdBy || data.source || "Hóspede" }]
      };
      state.requests.unshift(request);
      const reception = state.staff.find((person) => person.role === "Recepção" && person.status === "Ativo");
      addNotification(
        reception?.id,
        "Nova solicitação",
        `${request.title} · quarto ${request.room}`,
        { requestId: request.id, room: request.room }
      );
      addEvent("solicitações", "Nova solicitação", `${request.title} · quarto ${request.room}`, request.id, "info");
      commit();
      return request;
    },
    updateRequestSla(id, value, by = "Recepção") {
      const request = findRequest(id);
      if (!request) return null;
      request.sla = String(value || "").trim();
      request.history.unshift({
        at: now(),
        action: request.sla ? `Prazo ajustado para ${request.sla}` : "SLA desabilitado",
        by
      });
      addEvent("solicitações", "Prazo da solicitação ajustado", `${request.title} · ${request.sla || "sem SLA"}`, request.id, "info");
      commit();
      return request;
    },
    triageRequest(id, action, data = {}) {
      const request = findRequest(id);
      if (!request) return null;
      const at = now();
      const by = data.by || "Recepção";
      const history = (text) => request.history.unshift({ at, action: text, by });
      if (action === "resolve") {
        request.status = "resolvida";
        request.resolution = String(data.note || "Resolvida na recepção.");
        request.triagedBy = by;
        request.triagedAt = at;
        history(request.resolution);
        addEvent("solicitações", "Solicitação resolvida", `${request.title} · quarto ${request.room}`, request.id, "ok");
        commit();
        return request;
      }
      if (action === "duplicate") {
        request.status = "duplicada";
        request.resolution = String(data.note || "Duplicada de outra solicitação.");
        request.triagedBy = by;
        request.triagedAt = at;
        history(request.resolution);
        addEvent("solicitações", "Solicitação duplicada", `${request.title} · quarto ${request.room}`, request.id, "warn");
        commit();
        return request;
      }
      if (action === "cancel") {
        request.status = "cancelada";
        request.resolution = String(data.note || "Cancelada pela recepção.");
        request.triagedBy = by;
        request.triagedAt = at;
        history(request.resolution);
        addEvent("solicitações", "Solicitação cancelada", `${request.title} · quarto ${request.room}`, request.id, "warn");
        commit();
        return request;
      }
      if (action === "ticket") {
        const team = data.team || "governanca";
        const assigneeId =
          data.assigneeId || (team === "manutencao" ? "staff-3" : team === "recepcao" ? "staff-1" : "staff-2");
        const ticket = api.createTicket({
          type: team === "recepcao" ? "recepcao" : "governanca",
          team,
          room: request.room,
          area: `Quarto ${request.room}`,
          title: request.title,
          description: request.description,
          priority: request.priority === "normal" ? "média" : request.priority,
          source: "Recepção",
          openedBy: by,
          assigneeId,
          requestId: request.id,
          budgetRequired: true,
          message: request.description
        });
        if (!ticket) return null;
        request.status = "chamado";
        request.assignedTeam = team;
        request.ticketId = ticket.id;
        request.triagedBy = by;
        request.triagedAt = at;
        history(`Chamado ${ticket.id} criado para ${team}`);
        addEvent("solicitações", "Solicitação virou chamado", `${request.title} · ${ticket.id}`, ticket.id, "info");
        commit();
        return request;
      }
      if (action === "maintenance") {
        const ticket = api.createTicket({
          type: "manutencao",
          team: "manutencao",
          room: request.room,
          area: `Quarto ${request.room}`,
          title: request.title,
          description: request.description,
          priority: request.priority === "normal" ? "média" : request.priority,
          status: "in-progress",
          source: "Recepção",
          openedBy: by,
          assigneeId: data.assigneeId || "staff-3",
          requestId: request.id,
          budgetRequired: false,
          message: request.description
        });
        if (!ticket) return null;
        request.status = "manutencao";
        request.assignedTeam = "manutencao";
        request.ticketId = ticket.id;
        request.triagedBy = by;
        request.triagedAt = at;
        history(`Manutenção solicitada (${ticket.id})`);
        addEvent("solicitações", "Manutenção solicitada", `${request.title} · ${ticket.id}`, ticket.id, "info");
        commit();
        return request;
      }
      return null;
    },
    assignTask(id, staffId) {
      const task = state.tasks.find((item) => item.id === id);
      if (!task) return null;
      const active = state.staff.filter(
        (person) => person.status === "Ativo" && person.role !== "Diretoria"
      );
      const auto = !staffId || staffId === "auto";
      let person = null;
      if (auto) {
        person = autoAssigneeForTask(task);
      } else {
        person = active.find((item) => item.id === staffId) || null;
        if (!person) return null;
      }
      task.assignee = person?.name || task.assignee || "Equipe";
      task.assigneeId = person?.id || null;
      task.assignedBy = auto ? "auto" : "manual";
      task.assignedAt = now();
      addNotification(
        person?.id,
        "Nova tarefa designada",
        `${task.task} · quarto ${task.room}`,
        { taskId: task.id, room: task.room }
      );
      addEvent(
        "governança",
        auto ? "Tarefa reatribuída" : "Tarefa delegada",
        `${task.task} · quarto ${task.room} → ${task.assignee}`,
        task.room,
        "info"
      );
      commit();
      return task;
    },
    completeTask(id) {
      const task = state.tasks.find((item) => item.id === id);
      if (!task) return null;
      const at = now();
      task.status = "Concluída";
      task.completedAt = at;
      const room = findRoom(task.room);
      if (room && room.phase === "cleaning" && task.kind === "limpeza") {
        room.status = "vistoria";
        room.phase = "final-inspection";
        room.inspectionStage = "final";
        room.cleaningDoneAt = at;
        room.cleanedBy = task.assignee;
        const reception = state.staff.find((person) => person.role === "Recepção" && person.status === "Ativo");
        addNotification(
          reception?.id,
          "Vistoria final pendente",
          `Quarto ${room.number} · limpeza concluída por ${task.assignee}`,
          { room: String(room.number), taskId: task.id }
        );
        addEvent("governança", "Limpeza concluída", `Quarto ${room.number} · ${task.assignee}`, String(room.number), "ok");
        addEvent("pms", "Quarto aguardando vistoria final", `Quarto ${room.number}`, String(room.number), "warn");
        commit();
        return task;
      }
      if (room && room.phase === "maintenance" && task.kind === "manutencao") {
        room.status = "vistoria";
        room.phase = "final-inspection";
        room.inspectionStage = "final";
        room.maintenanceDoneAt = at;
        const reception = state.staff.find((person) => person.role === "Recepção" && person.status === "Ativo");
        addNotification(
          reception?.id,
          "Vistoria final pendente",
          `Quarto ${room.number} · manutenção concluída por ${task.assignee}`,
          { room: String(room.number), taskId: task.id }
        );
        addEvent("manutenção", "Manutenção concluída", `Quarto ${room.number} · ${task.assignee}`, String(room.number), "ok");
        addEvent("pms", "Quarto aguardando vistoria final", `Quarto ${room.number}`, String(room.number), "warn");
        commit();
        return task;
      }
      if (room && room.status !== "ocupado") {
        room.status = /manuten/i.test(task.task) ? "manutencao" : "livre";
        room.phase = room.status === "manutencao" ? "maintenance" : "ready";
        if (room.phase === "ready") room.readyAt = at;
        room.guest = "";
        room.reservationId = null;
      }
      addEvent("governança", "Tarefa concluída", `${task.task} · quarto ${task.room}`, task.room, "ok");
      commit();
      return task;
    },
    createTicket(data) {
      const type = data.type || "manutencao";
      const person =
        state.staff.find((item) => item.id === data.assigneeId) ||
        state.staff.find((item) => item.name === (data.assignee || "Tiago")) ||
        state.staff.find((item) => item.role === "Manutenção");
      const ticket = {
        id: `${type === "manutencao" ? "FC" : "CH"}-${(type === "manutencao" ? 1047 : 2101) + state.engineering.tickets.length}`,
        type,
        team: data.team || (type === "manutencao" ? "manutencao" : "governanca"),
        room: String(data.room || ""),
        area: data.area || `Quarto ${data.room || ""}`,
        title: data.title || (type === "manutencao" ? "Chamado de manutenção" : "Solicitação"),
        description: data.description || "",
        priority: data.priority || "média",
        status: data.status || "open",
        source: data.source || "PMS",
        openedBy: data.openedBy || "Equipe",
        openedAt: now(),
        supplierId: data.supplierId || null,
        cost: 0,
        sla: data.priority === "crítica" ? "2h" : data.priority === "alta" ? "4h" : "24h",
        taskId: data.taskId || null,
        requestId: data.requestId || null,
        budgetRequired: data.budgetRequired !== false,
        assigneeId: person?.id || null,
        assigneeName: person?.name || "Equipe",
        messages: data.message
          ? [{ id: uid("msg"), from: "guest", author: data.openedBy || "Hóspede", text: data.message, at: now() }]
          : []
      };
      state.engineering.tickets.unshift(ticket);
      addNotification(
        person?.id,
        "Chamado atribuído",
        `${ticket.title} · quarto ${ticket.room} · SLA ${ticket.sla}`,
        { ticketId: ticket.id, room: ticket.room }
      );
      addEvent("chamados", "Chamado aberto", `${ticket.title} · ${ticket.area}`, ticket.id, "warn");
      commit();
      return ticket;
    },
    requestQuote(ticketId, supplierId) {
      const ticket = findTicket(ticketId);
      const supplier = state.engineering.suppliers.find((item) => item.id === supplierId);
      if (!ticket || !supplier) return null;
      if (["approved", "in-progress", "done"].includes(ticket.status)) return null;
      if (state.engineering.purchaseOrders.some((order) => order.ticketId === ticketId)) return null;
      const existingQuote = state.engineering.quotes.find(
        (item) => item.ticketId === ticketId && item.supplierId === supplierId
      );
      if (existingQuote) return existingQuote;
      let quote = state.engineering.quotes.find(
        (item) => item.ticketId === ticketId && item.supplierId === supplierId && item.status === "requested"
      );
      if (!quote) {
        quote = {
          id: `OR-${9005 + state.engineering.quotes.length}`,
          ticketId,
          supplierId,
          supplier: supplier.name,
          items: [],
          total: 0,
          leadTime: "",
          validUntil: "",
          status: "requested",
          requestedAt: now()
        };
        state.engineering.quotes.push(quote);
      }
      ticket.status = "quote";
      ticket.supplierId = supplierId;
      addEvent("manutencao", "Orçamento solicitado", `${supplier.name} · ${ticket.title}`, ticket.id, "info");
      commit();
      return quote;
    },
    submitQuote(quoteId, data) {
      const quote = findQuote(quoteId);
      if (!quote || quote.status !== "requested") return null;
      if (state.engineering.purchaseOrders.some((order) => order.ticketId === quote.ticketId)) return null;
      const items = (data.items || []).filter((item) => item.label);
      const subtotal = items.reduce(
        (sum, item) => sum + Number(item.qty || 0) * Number(item.unit || 0),
        0
      );
      const freight = Math.max(0, Number(data.freight) || 0);
      const discount = Math.max(0, Number(data.discount) || 0);
      quote.items = items;
      quote.subtotal = subtotal;
      quote.freight = freight;
      quote.discount = discount;
      quote.total = Math.max(0, subtotal + freight - discount);
      quote.leadTime = data.leadTime || "";
      quote.validUntil = data.validUntil || "";
      quote.paymentTerms = data.paymentTerms || "";
      quote.delivery = data.delivery || "";
      quote.warranty = data.warranty || "";
      quote.notes = data.notes || "";
      quote.status = "received";
      const ticket = findTicket(quote.ticketId);
      if (ticket) {
        ticket.status = "quote-received";
        ticket.supplierId = quote.supplierId;
      }
      addEvent("manutencao", "Orçamento recebido", `${quote.supplier} · R$ ${quote.total.toLocaleString("pt-BR")}`, quote.ticketId, "ok");
      addEvent("fornecedor", "Orçamento enviado", `${quote.supplier} · ${quote.id}`, quote.id, "info");
      commit();
      return quote;
    },
    approveQuote(quoteId, options = {}) {
      api.lastApprovalError = "";
      const quote = findQuote(quoteId);
      if (!quote || quote.status !== "received") {
        api.lastApprovalError = "Orçamento indisponível para aprovação.";
        return null;
      }
      if (state.engineering.purchaseOrders.some((order) => order.ticketId === quote.ticketId)) {
        api.lastApprovalError = "Já existe uma compra para este chamado.";
        return null;
      }
      const limit = api.approvalLimitFor(quote.total);
      if (!limit) {
        api.lastApprovalError = "Nenhuma alçada de aprovação cadastrada.";
        return null;
      }
      const siblings = state.engineering.quotes.filter(
        (item) => item.ticketId === quote.ticketId && item.id !== quote.id && item.status === "received"
      );
      const approvedAt = now();
      quote.status = "approved";
      quote.approvedAt = approvedAt;
      quote.approvedBy = options.by || "Camila · Diretoria";
      quote.approvedWithin = limit.label;
      quote.approvedLimit = limit.limit;
      siblings.forEach((item) => {
        item.status = "rejected";
        item.rejectedAt = approvedAt;
        item.rejectedBy = options.by || "Camila · Diretoria";
        item.rejectionReason = `Outro orçamento foi aprovado para o chamado (${quote.id}).`;
        addEvent(
          "diretoria",
          "Orçamento rejeitado",
          `${item.supplier} · R$ ${Number(item.total).toLocaleString("pt-BR")} · outro fornecedor aprovado`,
          item.id,
          "warn"
        );
      });
      const ticket = findTicket(quote.ticketId);
      if (ticket) {
        ticket.status = "approved";
        ticket.supplierId = quote.supplierId;
        ticket.cost = quote.total;
      }
      const orderId = nextNumber("OC", [state.engineering.purchaseOrders, state.finance.purchaseOrders], 500);
      const purchaseOrder = {
        id: orderId,
        ticketId: quote.ticketId,
        quoteId: quote.id,
        supplierId: quote.supplierId,
        supplier: quote.supplier,
        description: ticket?.title || "Serviço de manutenção",
        category: "Manutenção",
        costCenter: "Manutenção",
        total: quote.total,
        status: "pending",
        source: "manutencao",
        createdAt: approvedAt,
        delivery: quote.leadTime || "a confirmar",
        approvedBy: options.by || "Camila · Diretoria",
        approvedAt,
        approvalLimit: { label: limit.label, limit: limit.limit, approver: limit.approver }
      };
      state.engineering.purchaseOrders.unshift(purchaseOrder);
      state.finance.purchaseOrders.unshift({
        ...purchaseOrder,
        status: "aprovado",
        note: `Aprovado na Diretoria · chamado ${quote.ticketId} · alçada ${limit.label}`
      });
      const removedPending = quote.total + siblings.reduce((sum, item) => sum + Number(item.total || 0), 0);
      state.engineering.committed += quote.total;
      state.engineering.pending = Math.max(0, state.engineering.pending - removedPending);
      addEvent(
        "diretoria",
        "Compra aprovada",
        `${quote.supplier} · R$ ${Number(quote.total).toLocaleString("pt-BR")} · ${limit.label}`,
        quote.ticketId,
        "ok"
      );
      addEvent("financeiro", "Pedido criado", `${orderId} · ${quote.supplier}`, quote.ticketId, "ok");
      addEvent("manutencao", "Orçamento aprovado", `${quote.supplier} · ${quote.ticketId}`, quote.id, "ok");
      commit();
      return purchaseOrder;
    },
    rejectQuote(quoteId, options = {}) {
      api.lastApprovalError = "";
      const quote = findQuote(quoteId);
      if (!quote || quote.status !== "received") {
        api.lastApprovalError = "Orçamento indisponível para rejeição.";
        return null;
      }
      if (state.engineering.purchaseOrders.some((order) => order.ticketId === quote.ticketId)) {
        api.lastApprovalError = "Este chamado já tem uma compra aprovada.";
        return null;
      }
      quote.status = "rejected";
      quote.rejectedAt = now();
      quote.rejectedBy = options.by || "Camila · Diretoria";
      quote.rejectionReason = String(options.reason || "Rejeitado pela Diretoria.").trim();
      state.engineering.pending = Math.max(0, state.engineering.pending - Number(quote.total || 0));
      const ticket = findTicket(quote.ticketId);
      if (ticket) {
        const remaining = state.engineering.quotes.filter(
          (item) => item.ticketId === quote.ticketId && item.status === "received"
        );
        if (!remaining.length) ticket.status = "open";
      }
      addEvent(
        "diretoria",
        "Orçamento rejeitado",
        `${quote.supplier} · R$ ${Number(quote.total).toLocaleString("pt-BR")} · ${quote.rejectionReason}`,
        quote.id,
        "warn"
      );
      addEvent("manutencao", "Orçamento rejeitado", `${quote.supplier} · ${quote.ticketId}`, quote.id, "warn");
      commit();
      return quote;
    },
    approvalLimits() {
      return ensureApprovalLimits();
    },
    approvalLimitFor(amount) {
      const value = Number(amount) || 0;
      const limits = ensureApprovalLimits();
      const finite = limits
        .filter((item) => Number(item.limit) > 0)
        .sort((a, b) => Number(a.limit) - Number(b.limit));
      const match = finite.find((item) => value <= Number(item.limit));
      if (match) return match;
      return limits.find((item) => Number(item.limit) === 0) || finite[finite.length - 1] || null;
    },

    markDelivered(poId) {
      const order = state.engineering.purchaseOrders.find((item) => item.id === poId);
      if (!order) return null;
      order.status = "delivered";
      const financeOrder = findFinanceOrder(order.id);
      if (financeOrder && ["aguardando", "aprovado"].includes(financeOrder.status)) {
        financeOrder.status = "recebido";
      }
      const ticket = findTicket(order.ticketId);
      if (ticket) ticket.status = "in-progress";
      addEvent("fornecedor", "Material entregue", `${order.supplier} · ${order.id}`, order.ticketId, "ok");
      addEvent("manutencao", "Material recebido", `${order.supplier} · ${order.ticketId}`, order.id, "info");
      commit();
      return order;
    },
    addStaff(data) {
      const name = String(data.name || "").trim();
      if (!name) return null;
      const person = {
        id: uid("staff"),
        name,
        role: data.role || "Equipe",
        shift: data.shift || "Manhã",
        phone: data.phone || "",
        email: data.email || "",
        status: data.status || "Ativo",
        notes: data.notes || ""
      };
      state.staff.push(person);
      addEvent("governança", "Equipe cadastrada", `${person.name} · ${person.role}`, person.id, "ok");
      commit();
      return person;
    },
    updateStaff(id, patch) {
      const person = state.staff.find((item) => item.id === id);
      if (!person) return null;
      Object.assign(person, patch);
      state.tasks.forEach((task) => {
        if (task.assigneeId !== id) return;
        if (
          task.status !== "Concluída" &&
          (person.status !== "Ativo" || person.role === "Diretoria")
        ) {
          const next = autoAssigneeForTask(task);
          task.assignee = next?.name || "Equipe";
          task.assigneeId = next?.id || null;
          task.assignedBy = "auto";
        } else {
          task.assignee = person.name;
        }
      });
      addEvent("governança", "Equipe atualizada", `${person.name} · ${person.status}`, person.id, "info");
      commit();
      return person;
    },
    removeStaff(id) {
      const person = state.staff.find((item) => item.id === id);
      if (!person) return null;
      state.staff = state.staff.filter((item) => item.id !== id);
      let reassigned = 0;
      state.tasks.forEach((task) => {
        if (task.status === "Concluída") return;
        if (task.assigneeId !== id && task.assignee !== person.name) return;
        const next = autoAssigneeForTask(task);
        task.assignee = next?.name || "Equipe";
        task.assigneeId = next?.id || null;
        task.assignedBy = "auto";
        reassigned += 1;
      });
      addEvent(
        "governança",
        "Equipe removida",
        `${person.name}${reassigned ? ` · ${reassigned} tarefa(s) reatribuída(s)` : ""}`,
        person.id,
        "warn"
      );
      commit();
      return person;
    },
    financeSummary() {
      const finance = state.finance;
      const paidExpenses = finance.expenses.filter((item) => item.status === "pago");
      const openExpenses = finance.expenses.filter((item) => item.status === "aprovado");
      const pendingExpenses = finance.expenses.filter((item) => ["aguardando", "atrasado"].includes(item.status));
      const paidOrders = finance.purchaseOrders.filter((item) => item.status === "pago");
      const openOrders = finance.purchaseOrders.filter((item) => ["aprovado", "recebido", "faturado"].includes(item.status));
      const pendingOrders = finance.purchaseOrders.filter((item) => item.status === "aguardando");
      const sum = (list, key = "amount") => list.reduce((total, item) => total + Number(item[key] || 0), 0);
      const paid = sum(paidExpenses) + sum(paidOrders, "total");
      const incomes = finance.incomes || [];
      const incomeReceived = incomes.filter((item) => item.status === "recebido").reduce((total, item) => total + Number(item.amount || 0), 0);
      const incomeExpected = incomes.reduce((total, item) => total + Number(item.amount || 0), 0);
      const incomeOpen = Math.max(0, incomeExpected - incomeReceived);
      const committed = sum(openExpenses) + sum(openOrders, "total");
      const pending = sum(pendingExpenses) + sum(pendingOrders, "total");
      const budget = Number(finance.budget) || 0;
      const cashIn = finance.ledger
        .filter((entry) => entry.debit === "Caixa e bancos")
        .reduce((total, entry) => total + Number(entry.amount || 0), 0);
      const cashOut = finance.ledger
        .filter((entry) => entry.credit === "Caixa e bancos")
        .reduce((total, entry) => total + Number(entry.amount || 0), 0);
      const overdueInvoices = finance.invoices.filter(
        (invoice) => invoice.status !== "paga" && invoice.due && invoice.due < finance.today
      );
      const overdueExpenses = finance.expenses.filter((item) => item.status === "atrasado");
      return {
        budget,
        paid,
        committed,
        pending,
        available: budget - paid - committed - pending,
        pendingApprovals: pendingExpenses.length + pendingOrders.length,
        pendingExpenseTotal: sum(pendingExpenses),
        pendingOrderTotal: sum(pendingOrders, "total"),
        paidExpenses: paidExpenses.length,
        openExpenses: openExpenses.length,
        paidOrders: paidOrders.length,
        openOrders: openOrders.length,
        overdue: overdueInvoices.length + overdueExpenses.length,
        overdueInvoices,
        cash: (Number(finance.openingBalance) || 0) + cashIn - cashOut,
        cashIn,
        cashOut,
        incomeReceived,
        incomeExpected,
        incomeOpen,
        incomeOverdue: incomes.filter((item) => item.status === "atrasado").length,
        invoicesOpen: finance.invoices.filter((invoice) => invoice.status !== "paga").length,
        suppliers: finance.suppliers.length
      };
    },
    financeCategories() {
      const finance = state.finance;
      const buckets = new Map();
      (finance.budgets || []).forEach((item) => {
        buckets.set(item.category, { category: item.category, budget: Number(item.budget) || 0, paid: 0, committed: 0, pending: 0 });
      });
      finance.expenses.forEach((expense) => {
        if (!buckets.has(expense.category)) {
          buckets.set(expense.category, { category: expense.category, budget: 0, paid: 0, committed: 0, pending: 0 });
        }
        const bucket = buckets.get(expense.category);
        if (expense.status === "pago") bucket.paid += Number(expense.amount || 0);
        else if (expense.status === "aprovado") bucket.committed += Number(expense.amount || 0);
        else bucket.pending += Number(expense.amount || 0);
      });
      finance.purchaseOrders.forEach((order) => {
        const category = order.category || "Manutenção";
        if (!buckets.has(category)) {
          buckets.set(category, { category, budget: 0, paid: 0, committed: 0, pending: 0 });
        }
        const bucket = buckets.get(category);
        if (order.status === "pago") bucket.paid += Number(order.total || 0);
        else if (order.status === "aguardando") bucket.pending += Number(order.total || 0);
        else if (order.status !== "cancelado") bucket.committed += Number(order.total || 0);
      });
      return [...buckets.values()].sort((a, b) => b.budget + b.paid + b.committed + b.pending - (a.budget + a.paid + a.committed + a.pending));
    },
    createIncome(data) {
      const amount = Number(data.amount) || 0;
      if (amount <= 0) return null;
      const income = {
        id: nextNumber("EN", [state.finance.incomes || []], 1000),
        date: data.date || state.finance.today,
        due: data.due || data.date || state.finance.today,
        source: data.source || "Reservas",
        reference: data.reference || "",
        description: data.description || "Entrada",
        amount,
        status: (data.due || state.finance.today) < state.finance.today ? "atrasado" : "previsto",
        method: data.method || "Pix",
        receivedAt: null,
        entryId: null
      };
      state.finance.incomes = state.finance.incomes || [];
      state.finance.incomes.unshift(income);
      addEvent("financeiro", "Entrada prevista", `${income.description} · R$ ${amount.toLocaleString("pt-BR")}`, income.id, "info");
      commit();
      return income;
    },
    receiveIncome(id) {
      const income = (state.finance.incomes || []).find((item) => item.id === id);
      if (!income || income.status === "recebido") return null;
      income.status = "recebido";
      income.receivedAt = state.finance.today;
      const entry = ledgerEntry({
        date: income.receivedAt,
        description: income.description,
        debit: "Caixa e bancos",
        credit: "Receitas de hospedagem",
        amount: income.amount,
        source: "Entradas",
        ref: income.id
      });
      income.entryId = entry.id;
      addEvent("financeiro", "Entrada recebida", `${income.description} · R$ ${Number(income.amount).toLocaleString("pt-BR")}`, income.id, "ok");
      commit();
      return income;
    },
    createExpense(data) {
      const amount = Number(data.amount) || 0;
      if (amount <= 0) return null;
      const supplier = data.supplierId ? findFinanceSupplier(data.supplierId) : null;
      const expense = {
        id: nextNumber("DP", [state.finance.expenses], 1200),
        date: data.date || state.finance.today,
        due: data.due || data.date || state.finance.today,
        supplierId: supplier?.id || null,
        supplier: supplier?.name || data.supplier || "Despesa avulsa",
        category: data.category || "Administrativo e TI",
        costCenter: data.costCenter || "Operação do hotel",
        description: data.description || "Despesa operacional",
        amount,
        status: "aguardando",
        method: data.method || "Boleto",
        invoiceId: null,
        approvedAt: null,
        approvedBy: null,
        paidAt: null,
        entryId: null,
        note: data.note || ""
      };
      state.finance.expenses.unshift(expense);
      addEvent("financeiro", "Despesa lançada", `${expense.description} · R$ ${amount.toLocaleString("pt-BR")}`, expense.id, "info");
      commit();
      return expense;
    },
    approveExpense(id) {
      const expense = findExpense(id);
      if (!expense || !["aguardando", "atrasado"].includes(expense.status)) return null;
      expense.status = "aprovado";
      expense.approvedAt = state.finance.today;
      expense.approvedBy = "Diretoria";
      addEvent("financeiro", "Despesa aprovada", `${expense.description} · R$ ${Number(expense.amount).toLocaleString("pt-BR")}`, expense.id, "ok");
      commit();
      return expense;
    },
    payExpense(id) {
      const expense = findExpense(id);
      if (!expense || expense.status !== "aprovado") return null;
      expense.status = "pago";
      expense.paidAt = state.finance.today;
      const entry = ledgerEntry({
        date: expense.paidAt,
        description: expense.description,
        debit: expense.category,
        credit: "Caixa e bancos",
        amount: expense.amount,
        source: "Despesas",
        ref: expense.id
      });
      expense.entryId = entry.id;
      addEvent("financeiro", "Despesa paga", `${expense.description} · R$ ${Number(expense.amount).toLocaleString("pt-BR")}`, expense.id, "ok");
      commit();
      return expense;
    },
    createPurchaseOrder(data) {
      const supplier = data.supplierId ? findFinanceSupplier(data.supplierId) : null;
      const amount = Number(data.amount) || 0;
      if (!supplier || amount <= 0) return null;
      const order = {
        id: nextNumber("OC", [state.engineering.purchaseOrders, state.finance.purchaseOrders], 500),
        supplierId: supplier.id,
        supplier: supplier.name,
        description: data.description || "Compra",
        category: data.category || supplier.category,
        costCenter: data.costCenter || "Operação do hotel",
        total: amount,
        status: "aguardando",
        source: "compras",
        ticketId: null,
        createdAt: `${state.finance.today}T12:00:00`,
        delivery: data.delivery || "a confirmar",
        approvedBy: null,
        approvedAt: null,
        invoiceId: null,
        paidAt: null,
        note: data.note || ""
      };
      state.finance.purchaseOrders.unshift(order);
      addEvent("financeiro", "Pedido registrado", `${order.id} · ${supplier.name}`, order.id, "info");
      commit();
      return order;
    },
    approvePurchaseOrder(id) {
      const order = findFinanceOrder(id);
      if (!order || order.status !== "aguardando") return null;
      order.status = "aprovado";
      order.approvedBy = "Camila";
      order.approvedAt = state.finance.today;
      addEvent("financeiro", "Pedido aprovado", `${order.id} · ${order.supplier}`, order.id, "ok");
      commit();
      return order;
    },
    receivePurchaseOrder(id) {
      const order = findFinanceOrder(id);
      if (!order || order.status !== "aprovado") return null;
      order.status = "recebido";
      order.receivedAt = state.finance.today;
      const engineeringOrder = state.engineering.purchaseOrders.find((item) => item.id === id);
      if (engineeringOrder && engineeringOrder.status === "pending") engineeringOrder.status = "delivered";
      addEvent("financeiro", "Pedido recebido", `${order.id} · ${order.supplier}`, order.id, "ok");
      if (engineeringOrder?.ticketId) {
        addEvent("manutencao", "Material recebido", `${order.supplier} · ${engineeringOrder.ticketId}`, order.id, "info");
      }
      commit();
      return order;
    },
    registerInvoice(data) {
      const order = data.poId ? findFinanceOrder(data.poId) : null;
      if (order && order.status !== "recebido") return null;
      if (order && state.finance.invoices.some((invoice) => invoice.poId === order.id)) return null;
      const amount = Number(data.amount) || Number(order?.total) || 0;
      if (amount <= 0) return null;
      if (order && Math.abs(amount - Number(order.total || 0)) > 0.01) return null;
      const highestNumber = Math.max(4400, ...state.finance.invoices.map((item) => Number(item.number) || 0));
      const invoice = {
        id: nextNumber("NF", [state.finance.invoices], 4400),
        number: data.number || String(highestNumber + 1),
        supplierId: order?.supplierId || data.supplierId || null,
        supplier: order?.supplier || data.supplier || "Fornecedor",
        poId: order?.id || null,
        description: data.description || order?.description || "Nota fiscal",
        amount,
        tax: Number(data.tax) || 0,
        issued: data.issued || state.finance.today,
        due: data.due || state.finance.today,
        status: "lançada",
        file: data.file || `nf-${data.number || "nova"}-${String(data.supplier || order?.supplier || "fornecedor").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`,
        paidAt: null,
        entryId: null
      };
      state.finance.invoices.unshift(invoice);
      if (order) {
        order.status = "faturado";
        order.invoiceId = invoice.id;
      }
      addEvent("financeiro", "Nota registrada", `${invoice.id} · ${invoice.supplier}`, invoice.id, "info");
      commit();
      return invoice;
    },
    importInvoice(data = {}) {
      const amount = Number(data.amount) || 0;
      if (amount <= 0) return null;
      const supplier = data.supplierId ? findFinanceSupplier(data.supplierId) : null;
      const highestNumber = Math.max(4400, ...state.finance.invoices.map((item) => Number(item.number) || 0));
      const order = data.poId ? findFinanceOrder(data.poId) : null;
      const canLink =
        order &&
        order.status === "recebido" &&
        !state.finance.invoices.some((invoice) => invoice.poId === order.id) &&
        Math.abs(amount - Number(order.total || 0)) <= 0.01;
      const invoice = {
        id: nextNumber("NF", [state.finance.invoices], 4400),
        number: data.number || String(highestNumber + 1),
        supplierId: supplier?.id || data.supplierId || null,
        supplier: supplier?.name || data.supplier || order?.supplier || "Fornecedor importado",
        poId: canLink ? order.id : null,
        description: data.description || order?.description || "Nota importada",
        amount,
        tax: Number(data.tax) || 0,
        issued: data.issued || state.finance.today,
        due: data.due || state.finance.today,
        status: "lançada",
        file: data.file || "nota-importada.pdf",
        paidAt: null,
        entryId: null,
        source: "Importação"
      };
      state.finance.invoices.unshift(invoice);
      if (canLink) order.status = "faturado";
      addEvent("financeiro", "Nota importada", `${invoice.id} · ${invoice.supplier}`, invoice.id, "info");
      commit();
      return invoice;
    },
    checkInvoice(id) {
      const invoice = findInvoice(id);
      if (!invoice || invoice.status !== "lançada") return null;
      invoice.status = "conferida";
      addEvent("financeiro", "Nota conferida", `${invoice.id} · ${invoice.supplier}`, invoice.id, "ok");
      commit();
      return invoice;
    },
    payInvoice(id) {
      const invoice = findInvoice(id);
      if (!invoice || invoice.status !== "conferida") return null;
      const order = invoice.poId ? findFinanceOrder(invoice.poId) : null;
      if (order && !["recebido", "faturado"].includes(order.status)) return null;
      invoice.status = "paga";
      invoice.paidAt = state.finance.today;
      if (order) {
        order.status = "pago";
        order.paidAt = state.finance.today;
      }
      const entry = ledgerEntry({
        date: invoice.paidAt,
        description: invoice.description,
        debit: order?.category || "Despesas operacionais",
        credit: "Caixa e bancos",
        amount: invoice.amount,
        source: "Notas",
        ref: invoice.id
      });
      invoice.entryId = entry.id;
      addEvent("financeiro", "Nota paga", `${invoice.id} · ${invoice.supplier}`, invoice.id, "ok");
      commit();
      return invoice;
    },
    addLedger(data) {
      const amount = Number(data.amount) || 0;
      if (amount <= 0 || !data.debit || !data.credit) return null;
      const entry = ledgerEntry({
        date: data.date,
        description: data.description || "Lançamento manual",
        debit: data.debit,
        credit: data.credit,
        amount,
        source: "Manual",
        ref: data.ref || ""
      });
      addEvent("financeiro", "Lançamento manual", `${entry.description} · R$ ${amount.toLocaleString("pt-BR")}`, entry.id, "info");
      commit();
      return entry;
    },
    addSupplier(data) {
      const name = String(data.name || "").trim();
      if (!name) return null;
      const id = name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
      if (!id || findFinanceSupplier(id)) return null;
      const supplier = {
        id,
        name,
        category: data.category || "Outros",
        contact: data.contact || "",
        phone: data.phone || "",
        whatsapp: data.whatsapp || "",
        email: data.email || "",
        status: "ativo",
        since: state.finance.today.slice(0, 4),
        note: data.note || "Fornecedor cadastrado na demonstração.",
        demo: true
      };
      state.finance.suppliers.unshift(supplier);
      if (!ensureFinanceCategories().includes(supplier.category)) ensureFinanceCategories().push(supplier.category);
      addEvent("financeiro", "Fornecedor cadastrado", supplier.name, supplier.id, "ok");
      commit();
      return supplier;
    },
    updateSupplier(id, data) {
      const supplier = findFinanceSupplier(id);
      if (!supplier) return null;
      const name = String(data.name || supplier.name || "").trim();
      if (!name) return null;
      supplier.name = name;
      supplier.category = String(data.category || supplier.category || "Outros").trim();
      supplier.contact = data.contact ?? supplier.contact;
      supplier.phone = data.phone ?? supplier.phone;
      supplier.whatsapp = data.whatsapp ?? supplier.whatsapp;
      supplier.email = data.email ?? supplier.email;
      supplier.note = data.note ?? supplier.note;
      const categories = ensureFinanceCategories();
      if (supplier.category && !categories.includes(supplier.category)) categories.push(supplier.category);
      addEvent("financeiro", "Fornecedor atualizado", `${supplier.name} · ${supplier.category}`, supplier.id, "info");
      commit();
      return supplier;
    },
    setSupplierStatus(id, status) {
      const supplier = findFinanceSupplier(id);
      if (!supplier) return null;
      supplier.status = status === "ativo" ? "ativo" : "inativo";
      addEvent(
        "financeiro",
        supplier.status === "ativo" ? "Fornecedor reativado" : "Fornecedor desativado",
        supplier.name,
        supplier.id,
        supplier.status === "ativo" ? "ok" : "warn"
      );
      commit();
      return supplier;
    },
    financeCategoryList() {
      return [...ensureFinanceCategories()].sort((a, b) => String(a).localeCompare(String(b), "pt-BR"));
    },
    addCategory(name) {
      const value = String(name || "").trim();
      if (!value) return null;
      const categories = ensureFinanceCategories();
      if (categories.some((item) => item.toLowerCase() === value.toLowerCase())) return null;
      categories.push(value);
      if (!(state.finance.budgets || []).some((item) => item.category === value)) {
        state.finance.budgets.push({ category: value, budget: 0 });
      }
      addEvent("financeiro", "Categoria criada", value, "cadastro", "ok");
      commit();
      return value;
    },
    renameCategory(from, to) {
      const before = String(from || "").trim();
      const after = String(to || "").trim();
      if (!before || !after || before === after) return null;
      const categories = ensureFinanceCategories();
      if (!categories.includes(before)) return null;
      if (categories.some((item) => item !== before && item.toLowerCase() === after.toLowerCase())) return null;
      state.finance.categories = categories.map((item) => (item === before ? after : item));
      (state.finance.budgets || []).forEach((item) => {
        if (item.category === before) item.category = after;
      });
      state.finance.suppliers.forEach((item) => {
        if (item.category === before) item.category = after;
      });
      state.finance.expenses.forEach((item) => {
        if (item.category === before) item.category = after;
      });
      state.finance.purchaseOrders.forEach((item) => {
        if (item.category === before) item.category = after;
      });
      addEvent("financeiro", "Categoria renomeada", `${before} → ${after}`, "cadastro", "info");
      commit();
      return after;
    },
    removeCategory(name) {
      const value = String(name || "").trim();
      const categories = ensureFinanceCategories();
      if (!categories.includes(value)) return false;
      const budget = (state.finance.budgets || []).find((item) => item.category === value);
      const used =
        Number(budget?.budget || 0) > 0 ||
        state.finance.suppliers.some((item) => item.category === value) ||
        state.finance.expenses.some((item) => item.category === value) ||
        state.finance.purchaseOrders.some((item) => item.category === value);
      if (used) return false;
      state.finance.categories = categories.filter((item) => item !== value);
      state.finance.budgets = (state.finance.budgets || []).filter((item) => item.category !== value);
      addEvent("financeiro", "Categoria removida", value, "cadastro", "warn");
      commit();
      return true;
    },
    addCostCenter(name) {
      const value = String(name || "").trim();
      if (!value) return null;
      const centers = state.finance.costCenters || (state.finance.costCenters = []);
      if (centers.some((item) => item.toLowerCase() === value.toLowerCase())) return null;
      centers.push(value);
      addEvent("financeiro", "Centro de custo criado", value, "cadastro", "ok");
      commit();
      return value;
    },
    renameCostCenter(from, to) {
      const before = String(from || "").trim();
      const after = String(to || "").trim();
      if (!before || !after || before === after) return null;
      const centers = state.finance.costCenters || [];
      if (!centers.includes(before)) return null;
      if (centers.some((item) => item !== before && item.toLowerCase() === after.toLowerCase())) return null;
      state.finance.costCenters = centers.map((item) => (item === before ? after : item));
      state.finance.expenses.forEach((item) => {
        if (item.costCenter === before) item.costCenter = after;
      });
      state.finance.purchaseOrders.forEach((item) => {
        if (item.costCenter === before) item.costCenter = after;
      });
      addEvent("financeiro", "Centro de custo renomeado", `${before} → ${after}`, "cadastro", "info");
      commit();
      return after;
    },
    removeCostCenter(name) {
      const value = String(name || "").trim();
      const centers = state.finance.costCenters || [];
      if (!centers.includes(value)) return false;
      const used =
        state.finance.expenses.some((item) => item.costCenter === value) ||
        state.finance.purchaseOrders.some((item) => item.costCenter === value);
      if (used) return false;
      state.finance.costCenters = centers.filter((item) => item !== value);
      addEvent("financeiro", "Centro de custo removido", value, "cadastro", "warn");
      commit();
      return true;
    },
    addEngineeringSupplier(data) {
      const name = String(data.name || "").trim();
      if (!name) return null;
      const id = name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
      if (!id || state.engineering.suppliers.some((item) => item.id === id)) return null;
      const supplier = {
        id,
        name,
        category: data.category || "Manutenção",
        address: data.address || "",
        phone: data.phone || "",
        whatsapp: data.whatsapp || "",
        email: data.email || "",
        delivery: data.delivery || "",
        note: data.note || "Fornecedor cadastrado na demonstração.",
        since: state.finance.today.slice(0, 4),
        rating: ""
      };
      state.engineering.suppliers.unshift(supplier);
      addEvent("manutencao", "Fornecedor cadastrado", `${supplier.name} · ${supplier.category}`, supplier.id, "ok");
      commit();
      return supplier;
    },
    updateEngineeringSupplier(id, data) {
      const supplier = state.engineering.suppliers.find((item) => item.id === id);
      if (!supplier) return null;
      const name = String(data.name || supplier.name || "").trim();
      if (!name) return null;
      supplier.name = name;
      supplier.category = data.category ?? supplier.category;
      supplier.address = data.address ?? supplier.address;
      supplier.phone = data.phone ?? supplier.phone;
      supplier.whatsapp = data.whatsapp ?? supplier.whatsapp;
      supplier.email = data.email ?? supplier.email;
      supplier.delivery = data.delivery ?? supplier.delivery;
      supplier.note = data.note ?? supplier.note;
      addEvent("manutencao", "Fornecedor atualizado", `${supplier.name} · ${supplier.category}`, supplier.id, "info");
      commit();
      return supplier;
    },
    completeTicket(ticketId) {
      const ticket = findTicket(ticketId);
      if (!ticket) return null;
      const at = now();
      ticket.status = "done";
      ticket.completedAt = at;
      const room = findRoom(ticket.room);
      if (room && room.phase === "maintenance") {
        room.status = "vistoria";
        room.phase = "final-inspection";
        room.inspectionStage = "final";
        room.maintenanceDoneAt = at;
        const reception = state.staff.find((person) => person.role === "Recepção" && person.status === "Ativo");
        addNotification(
          reception?.id,
          "Vistoria final pendente",
          `Quarto ${room.number} · manutenção concluída`,
          { room: String(room.number), ticketId: ticket.id }
        );
        addEvent("pms", "Quarto aguardando vistoria final", `${ticket.area} · manutenção concluída`, ticket.room, "warn");
      } else if (room && room.status !== "ocupado") {
        room.status = "livre";
        room.phase = "ready";
        room.readyAt = at;
        room.guest = "";
        room.reservationId = null;
        addEvent("pms", "Quarto liberado", `${ticket.area} · manutenção concluída`, ticket.room, "ok");
      }
      const linkedRequest = ticket.requestId ? findRequest(ticket.requestId) : null;
      if (linkedRequest) {
        linkedRequest.status = "resolvida";
        linkedRequest.resolution = linkedRequest.resolution || "Concluída pela manutenção.";
        linkedRequest.resolvedAt = at;
        linkedRequest.history.unshift({
          at,
          action: `Chamado ${ticket.id} concluído pela manutenção`,
          by: ticket.assigneeName || "Manutenção"
        });
        addEvent("solicitações", "Solicitação resolvida", `${linkedRequest.title} · ${ticket.id}`, linkedRequest.id, "ok");
      }
      const linkedTask = state.tasks.find(
        (task) => String(task.room) === String(ticket.room) && /manuten/i.test(task.task) && task.status !== "Concluída"
      );
      if (linkedTask) {
        linkedTask.status = "Concluída";
        linkedTask.completedAt = at;
      }
      addEvent("manutenção", "Reparo concluído", `${ticket.title} · ${ticket.area}`, ticket.id, "ok");
      commit();
      return ticket;
    },
    arriveGroup(id) {
      const group = findGroup(id);
      if (!group) return null;
      group.status = "No hotel";
      group.progress = 100;
      group.etaMinutes = 0;
      group.eta = timeLabel(now());
      group.arrivedAt = now();
      addEvent("romarias", "Ônibus chegou ao hotel", `${group.name} · ${group.pax} peregrinos`, group.short, "ok");
      commit();
      return group;
    },
    saveGroupBilling(id, data = {}) {
      const group = findGroup(id);
      if (!group) return null;
      const total = Math.max(0, Number(data.total) || 0);
      if (!total) return null;
      const deposit = Math.min(total, Math.max(0, Number(data.deposit) || 0));
      const count = Math.max(1, Math.min(4, Number(data.installments) || 1));
      const balance = total - deposit;
      const today = String(state.finance?.today || now()).slice(0, 10);
      const addMonths = (iso, months) => {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || today));
        const base = match
          ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
          : { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)), day: Number(today.slice(8, 10)) };
        const absolute = base.month - 1 + Number(months || 0);
        const year = base.year + Math.floor(absolute / 12);
        const month = ((absolute % 12) + 12) % 12;
        const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        const day = Math.min(base.day, lastDay);
        const pad = (value) => String(value).padStart(2, "0");
        return `${year}-${pad(month + 1)}-${pad(day)}`;
      };
      const installments = [];
      if (deposit > 0) {
        installments.push({
          label: "Sinal",
          amount: deposit,
          dueDate: data.depositDue || data.balanceDue || today,
          status: "pendente"
        });
      }
      if (balance > 0) {
        const chunk = Math.floor(balance / count);
        for (let index = 0; index < count; index += 1) {
          const amount = index === count - 1 ? balance - chunk * (count - 1) : chunk;
          if (amount <= 0) continue;
          installments.push({
            label: count === 1 ? "Saldo na chegada" : `${index + 1}ª parcela do saldo`,
            amount,
            dueDate: addMonths(data.balanceDue || today, index),
            status: "pendente"
          });
        }
      }
      const previous = group.billing || {};
      const paid = Math.min(total, Math.max(0, Number(previous.paid) || 0));
      let remainingPaid = paid;
      installments.forEach((item) => {
        const amount = Number(item.amount) || 0;
        const applied = Math.min(amount, remainingPaid);
        remainingPaid -= applied;
        item.paidAmount = applied;
        item.status =
          applied >= amount ? "pago" : item.dueDate < today ? "atrasado" : "pendente";
      });
      const dueDate =
        installments.find((item) => item.status !== "pago")?.dueDate ||
        installments[installments.length - 1]?.dueDate ||
        data.balanceDue ||
        today;
      const pending = Math.max(0, total - paid);
      let forecast =
        state.finance.incomes.find(
          (item) => item.id === previous.forecastId && item.status !== "recebido"
        ) ||
        state.finance.incomes.find(
          (item) =>
            item.source === "Romaria" &&
            item.status !== "recebido" &&
            (item.reference === group.short || item.description.includes(group.name))
        ) ||
        null;
      if (pending > 0) {
        if (forecast) {
          Object.assign(forecast, {
            due: dueDate,
            amount: pending,
            description: `Saldo da ${group.name}`,
            status: dueDate < today ? "atrasado" : "previsto"
          });
        } else {
          forecast = {
            id: uid("EN"),
            date: today,
            due: dueDate,
            source: "Romaria",
            reference: group.short || group.id,
            description: `Cobrança da ${group.name}`,
            amount: pending,
            status: "previsto",
            method: "Pix",
            receivedAt: null,
            entryId: null
          };
          state.finance.incomes.unshift(forecast);
        }
      } else if (forecast && forecast.status !== "recebido") {
        state.finance.incomes = state.finance.incomes.filter((item) => item !== forecast);
        forecast = null;
      }
      group.billing = {
        ...previous,
        total,
        paid,
        dueDate,
        forecastId: forecast?.id || null,
        installments,
        notes: String(data.notes || "").trim(),
        updatedAt: now()
      };
      addEvent(
        "romarias",
        "Cobrança cadastrada",
        `${group.name} · ${installments.length} parcela(s) · ${total.toFixed(2)}`,
        group.short,
        "info"
      );
      commit();
      return group;
    },
    payGroupBilling(id, method = "Pix", amount = null) {
      const group = findGroup(id);
      const billing = group?.billing;
      const pending = groupBillingPending(group);
      const received = Math.min(pending, Math.max(0, Number(amount) || pending));
      if (!billing || pending <= 0 || received <= 0) return group || null;
      const paidAt = now();
      const paidDate = String(state.finance?.today || now()).slice(0, 10);
      billing.paid = Math.min(Number(billing.total) || 0, Number(billing.paid || 0) + received);
      let remaining = received;
      billing.installments = (billing.installments || []).map((item) => {
        const total = Number(item.amount) || 0;
        const already = item.status === "pago" ? total : Math.max(0, Number(item.paidAmount) || 0);
        const open = Math.max(0, total - already);
        const applied = Math.min(open, remaining);
        remaining -= applied;
        const paidAmount = Math.min(total, already + applied);
        return {
          ...item,
          paidAmount,
          status:
            paidAmount >= total
              ? "pago"
              : item.dueDate < paidDate
                ? "atrasado"
                : "pendente"
        };
      });
      billing.paidAt = paidAt;
      billing.method = method;
      billing.lastPaymentAmount = received;
      const entryId = uid("L");
      const openForecast =
        state.finance.incomes.find(
          (item) => item.id === billing.forecastId && item.status !== "recebido"
        ) ||
        state.finance.incomes.find(
          (item) =>
            item.source === "Romaria" &&
            item.status !== "recebido" &&
            (item.description.includes(group.name) || item.reference === group.short)
        );
      const remainingAfter = Math.max(0, pending - received);
      if (remainingAfter <= 0 && openForecast) {
        Object.assign(openForecast, {
          date: paidDate,
          due: paidDate,
          description: `Pagamento da ${group.name}`,
          amount: received,
          status: "recebido",
          method,
          receivedAt: paidDate,
          entryId
        });
      } else {
        if (openForecast) {
          openForecast.amount = remainingAfter;
          openForecast.due = billing.dueDate || openForecast.due;
          openForecast.description = `Saldo da ${group.name}`;
        } else if (remainingAfter > 0) {
          const forecast = {
            id: uid("EN"),
            date: paidDate,
            due: billing.dueDate || paidDate,
            source: "Romaria",
            reference: group.short || group.id,
            description: `Saldo da ${group.name}`,
            amount: remainingAfter,
            status: "previsto",
            method,
            receivedAt: null,
            entryId: null
          };
          state.finance.incomes.unshift(forecast);
          billing.forecastId = forecast.id;
        }
        state.finance.incomes.unshift({
          id: uid("EN"),
          date: paidDate,
          due: paidDate,
          source: "Romaria",
          reference: group.short || group.id,
          description:
            remainingAfter > 0
              ? `Recebimento parcial da ${group.name}`
              : `Pagamento da ${group.name}`,
          amount: received,
          status: "recebido",
          method,
          receivedAt: paidDate,
          entryId
        });
      }
      state.finance.ledger.unshift({
        id: entryId,
        date: paidDate,
        description:
          remainingAfter > 0
            ? `Recebimento parcial da ${group.name}`
            : `Recebimento da ${group.name}`,
        debit: "Caixa e bancos",
        credit: "Receitas de hospedagem",
        amount: received,
        source: "Romaria"
      });
      addEvent(
        "financeiro",
        remainingAfter > 0 ? "Recebimento parcial de romaria" : "Pagamento de romaria",
        `${group.name} · ${method} · ${received.toFixed(2)}`,
        group.short,
        remainingAfter > 0 ? "info" : "ok"
      );
      commit();
      return group;
    },
    chargeGroups(ids, channel = "ecossistema") {
      const list = (ids || [])
        .map((id) => findGroup(id))
        .filter((group) => group && groupBillingPending(group) > 0);
      if (!list.length) return 0;
      list.forEach((group) => {
        group.billing.lastChargeAt = now();
        group.billing.lastChannel = channel;
        group.billing.chargeCount = Number(group.billing.chargeCount || 0) + 1;
        addEvent(
          "romarias",
          channel === "whatsapp" ? "Cobrança aberta no WhatsApp" : "Cobrança enviada pelo ecossistema",
          `${group.name} · ${groupBillingPending(group).toFixed(2)}`,
          group.short,
          "info"
        );
      });
      commit();
      return list.length;
    },
    checkInGroup(id) {
      const group = findGroup(id);
      if (!group) return null;
      if (groupBillingPending(group) > 0) {
        api.lastGroupCheckinError = "billing";
        return null;
      }
      const assignments = group.rooming?.assignments || [];
      if (!assignments.length) {
        api.lastGroupCheckinError = "rooming";
        return null;
      }
      const activeStatuses = ["confirmed", "pre-checkin", "in-house"];
      const activeGroupRooms = new Set(
        state.reservations
          .filter(
            (reservation) =>
              reservation.groupId === id && activeStatuses.includes(reservation.status)
          )
          .map((reservation) => String(reservation.room))
      );
      const busyRooms = new Set(
        state.reservations
          .filter(
            (reservation) =>
              reservation.groupId !== id && reservation.status === "in-house"
          )
          .map((reservation) => String(reservation.room))
      );
      const missingPeople = assignments.some(
        (assignment) =>
          !group.passengers.find((item) => item.id === assignment.guestIds?.[0])
      );
      const missingRoom = assignments.some((assignment) => {
        const room = findRoom(String(assignment.room));
        return !room || room.status !== "livre";
      });
      if (missingPeople || missingRoom || assignments.some((assignment) => busyRooms.has(String(assignment.room)))) {
        api.lastGroupCheckinError = missingPeople || missingRoom ? "rooming" : "conflict";
        return null;
      }
      const roomTotal = Math.round((Number(group.billing?.total) || 0) / assignments.length);
      assignments.forEach((assignment, index) => {
        const room = String(assignment.room);
        if (activeGroupRooms.has(room)) return;
        const person =
          group.passengers.find((item) => item.id === assignment.guestIds?.[0]) ||
          group.passengers[index];
        const roomInfo = findRoom(room);
        state.reservations.unshift({
          id: `res-${group.id}-${room}`,
          code: `GRP-${String(group.short || group.id).replace(/\W+/g, "").slice(0, 3).toUpperCase()}-${room}`,
          guest: {
            name: person.name,
            firstName: String(person.name || "").split(" ")[0],
            email: "",
            phone: person.phone || group.contactPhone || "",
            doc: person.doc || ""
          },
          room,
          roomType: roomInfo?.type || "Standard",
          checkin: group.checkin,
          checkout: group.checkout,
          arrivalTime: group.eta || "agora",
          nights: 2,
          pax: Math.max(1, assignment.guestIds?.length || 1),
          total: roomTotal,
          deposit: 0,
          balance: 0,
          channel: "Grupo",
          status: "confirmed",
          groupId: id,
          fnrhSent: true,
          arrivalListed: false,
          createdAt: now()
        });
        activeGroupRooms.add(room);
      });
      let checked = 0;
      state.reservations
        .filter(
          (reservation) =>
            reservation.groupId === id && ["confirmed", "pre-checkin"].includes(reservation.status)
        )
        .forEach((reservation) => {
          if (api.checkIn(reservation.id)) checked += 1;
        });
      if (!checked) {
        api.lastGroupCheckinError = "rooms";
        return null;
      }
      api.arriveGroup(id);
      const checkedRooms = new Set(
        state.reservations
          .filter((reservation) => reservation.groupId === id && reservation.status === "in-house")
          .map((reservation) => String(reservation.room))
      );
      group.passengers.forEach((person) => {
        if (person.room && checkedRooms.has(String(person.room))) person.status = "No hotel";
      });
      group.checkedIn = state.reservations
        .filter((reservation) => reservation.groupId === id && reservation.status === "in-house")
        .reduce((sum, reservation) => sum + Number(reservation.pax || 1), 0);
      group.checkedIn = Math.min(Number(group.pax) || group.checkedIn, group.checkedIn);
      group.roomsReady = checkedRooms.size || group.roomsReady;
      api.lastGroupCheckinError = "";
      addEvent("pms", "Check-in de grupo concluído", `${group.name} · ${checkedRooms.size} quartos`, group.short, "ok");
      commit();
      return group;
    },
    createGroup(data) {
      const group = {
        id: uid("group"),
        name: data.name || "Novo grupo",
        short: data.short || data.name || "Grupo",
        parish: data.parish || "",
        city: data.city || "",
        origin: data.city || "",
        distanceKm: 0,
        status: data.status || "Programada",
        eta: "A confirmar",
        etaMinutes: null,
        progress: 0,
        pax: Number(data.pax) || 0,
        rooms: Number(data.rooms) || 0,
        roomsReady: 0,
        checkedIn: 0,
        busCount: Number(data.busCount) || 1,
        driver: data.driver || "",
        driverPhone: data.driverPhone || "",
        plate: data.plate || "",
        busModel: data.busModel || "",
        contact: data.contact || "",
        contactPhone: data.contactPhone || data.phone || "",
        notes: data.notes || "",
        requestedDate: data.requestedDate || "",
        checkin: data.checkin || "2026-12-12",
        checkout: data.checkout || "2026-12-14",
        roomNumbers: Array.isArray(data.roomNumbers) ? data.roomNumbers.map(String) : [],
        passengers: [],
        rooming: null,
        roomingHistory: []
      };
      state.groups.unshift(group);
      addEvent("romarias", "Grupo criado", `${group.name} · ${group.pax} pessoas`, group.short, "ok");
      commit();
      return group;
    },
    updateGroup(id, patch) {
      const group = findGroup(id);
      if (!group) return null;
      const clean = { ...patch };
      delete clean.silent;
      if (typeof clean.roomNumbers === "string") {
        clean.roomNumbers = clean.roomNumbers
          .split(/[,\s]+/)
          .map((item) => item.trim())
          .filter(Boolean);
      }
      if (Array.isArray(clean.roomNumbers)) {
        clean.roomNumbers = [...new Set(clean.roomNumbers.map(String))];
        clean.rooms = clean.roomNumbers.length;
      }
      const previousBlock = [...(group.roomNumbers || [])];
      Object.assign(group, clean);
      if (Array.isArray(clean.roomNumbers)) applyBlockFilter(group, clean.roomNumbers, previousBlock);
      else if (group.rooming) syncRooming(group);
      addEvent("romarias", "Grupo atualizado", `${group.name} · ${group.status}`, group.short, "info");
      commit();
      return group;
    },
    restoreGroupProgress(snapshot) {
      let changed = 0;
      Object.entries(snapshot || {}).forEach(([id, data]) => {
        const group = findGroup(id);
        if (!group) return;
        if (data.status) group.status = data.status;
        if (Number.isFinite(Number(data.progress))) group.progress = Number(data.progress);
        if (data.eta !== undefined) group.eta = data.eta;
        if (data.etaMinutes !== undefined) group.etaMinutes = data.etaMinutes;
        if (data.checkedIn !== undefined) group.checkedIn = Number(data.checkedIn) || 0;
        if (data.passengers) {
          (group.passengers || []).forEach((person) => {
            person.status = data.passengers[person.id] ?? data.status ?? person.status;
          });
        }
        changed += 1;
      });
      if (changed) {
        addEvent("romarias", "Simulação reiniciada", `${changed} grupos restaurados`, "demo", "info");
        commit();
      }
      return changed;
    },
    advanceGroups(updates) {
      let changed = 0;
      (updates || []).forEach(({ id, patch }) => {
        const group = findGroup(id);
        if (!group) return;
        Object.assign(group, patch);
        changed += 1;
      });
      if (changed) commit();
      return changed;
    },
    archiveGroup(id) {
      const group = findGroup(id);
      if (!group) return null;
      group.status = "Arquivado";
      addEvent("romarias", "Grupo arquivado", group.name, group.short, "warn");
      commit();
      return group;
    },
    duplicateGroup(id) {
      const source = findGroup(id);
      if (!source) return null;
      const copy = clone(source);
      copy.id = uid("group");
      copy.name = `${source.name} (cópia)`;
      copy.short = copy.name;
      copy.status = "Programada";
      copy.checkedIn = 0;
      copy.roomsReady = 0;
      copy.roomingHistory = [];
      copy.passengers = copy.passengers.map((person, index) => ({
        ...person,
        id: uid("pax"),
        room: "",
        status: "Pendente"
      }));
      copy.rooming = null;
      state.groups.unshift(copy);
      addEvent("romarias", "Grupo duplicado", `${source.name} → ${copy.name}`, copy.short, "info");
      commit();
      return copy;
    },
    addPassenger(groupId, data) {
      const group = findGroup(groupId);
      if (!group) return null;
      const candidate = { ...data, family: data.family || String(data.name || "").split(" ").slice(-1)[0] };
      if (group.passengers.some((person) => personKey(person) === personKey(candidate))) {
        return { error: "Esta pessoa já está na lista deste grupo." };
      }
      const person = normalizePassenger(group, { ...data, id: uid("pax"), room: "" }, group.passengers.length);
      group.passengers.push(person);
      ensureRooming(group);
      syncRooming(group);
      if (data.room) api.assignPassenger(groupId, person.id, data.room);
      addEvent("romarias", "Pessoa adicionada", `${person.name} · ${group.name}`, group.short, "ok");
      commit();
      return person;
    },
    addPassengers(groupId, rows, replace = false) {
      const group = findGroup(groupId);
      if (!group) return null;
      if (replace) {
        group.passengers = [];
        group.rooming = null;
        group.roomingHistory = [];
        state.reservations = state.reservations.filter((reservation) => reservation.groupId !== groupId);
      }
      const known = new Set(group.passengers.map(personKey));
      (rows || []).forEach((row) => {
        const key = personKey(row);
        if (known.has(key)) return;
        known.add(key);
        group.passengers.push(
          normalizePassenger(group, { ...row, id: uid("pax"), room: "" }, group.passengers.length)
        );
      });
      ensureRooming(group);
      syncRooming(group);
      addEvent(
        "romarias",
        replace ? "Lista substituída" : "Lista adicionada",
        `${group.name} · ${rows.length} pessoas`,
        group.short,
        "ok"
      );
      commit();
      return group;
    },
    updatePassenger(groupId, id, patch) {
      const group = findGroup(groupId);
      const person = passengerById(group, id);
      if (!group || !person) return null;
      if (patch.name && group.passengers.some((item) => item.id !== id && personKey(item) === personKey(patch))) {
        return { error: "Já existe uma pessoa com este nome neste grupo." };
      }
      const oldRoom = person.room;
      Object.assign(person, patch);
      if (patch.room !== undefined && String(patch.room) !== String(oldRoom || "")) {
        const result = api.assignPassenger(groupId, id, patch.room);
        if (result?.error) return result;
      }
      syncRooming(group);
      addEvent("romarias", "Pessoa atualizada", `${person.name} · ${group.name}`, group.short, "info");
      commit();
      return person;
    },
    removePassenger(groupId, id) {
      const group = findGroup(groupId);
      const person = passengerById(group, id);
      if (!group || !person) return null;
      group.passengers = group.passengers.filter((item) => item.id !== id);
      state.reservations = state.reservations.filter(
        (reservation) => !(reservation.groupId === group.id && reservation.guest.name === person.name)
      );
      if (group.rooming) {
        group.rooming.assignments.forEach((assignment) => {
          assignment.guestIds = (assignment.guestIds || []).filter((guestId) => guestId !== id);
        });
        syncRooming(group);
      }
      addEvent("romarias", "Pessoa removida", `${person.name} · ${group.name}`, group.short, "warn");
      commit();
      return person;
    },
    updateRoomBlock(groupId, roomNumbers) {
      const group = findGroup(groupId);
      if (!group) return null;
      const numbers = [...new Set((roomNumbers || []).map(String).filter(Boolean))];
      const previousBlock = [...(group.roomNumbers || [])];
      group.roomNumbers = numbers;
      group.rooms = numbers.length;
      applyBlockFilter(group, numbers, previousBlock);
      addEvent("romarias", "Bloco de quartos atualizado", `${group.name} · ${numbers.length} quartos`, group.short, "info");
      commit();
      return group;
    },
    assignPassenger(groupId, personId, roomNumber) {
      const group = findGroup(groupId);
      const person = passengerById(group, personId);
      const room = findRoom(roomNumber);
      if (!group || !person) return { error: "Pessoa não encontrada." };
      if (!room) return { error: "Quarto não encontrado." };
      if (room.status === "manutencao") return { error: "Quarto em manutenção." };
      if (String(person.room || "") === String(room.number)) return person;
      if (group.roomNumbers?.length && !group.roomNumbers.map(String).includes(String(room.number))) {
        return { error: "Quarto fora do bloco deste grupo." };
      }
      const rooming = ensureRooming(group);
      const locked = new Set((rooming.lockedRooms || []).map(String));
      const current = rooming.assignments.find((assignment) => (assignment.guestIds || []).includes(personId));
      if (current && locked.has(String(current.room))) return { error: "O quarto atual está travado." };
      if (locked.has(String(room.number))) return { error: "O quarto de destino está travado." };
      const target = findAssignment(rooming, room.number);
      const occupants = target?.guestIds?.length || 0;
      if (target && occupants >= roomCapacity(room)) {
        return { error: `Quarto ${room.number} já está cheio (${roomCapacity(room)} lugares).` };
      }
      rooming.assignments.forEach((assignment) => {
        assignment.guestIds = (assignment.guestIds || []).filter((id) => id !== personId);
      });
      rooming.assignments = rooming.assignments.filter((assignment) => assignment.guestIds.length);
      if (target) {
        target.guestIds = [...(target.guestIds || []), personId];
      } else {
        rooming.assignments.push({
          room: String(room.number),
          floor: Number(String(room.number)[0]) || 1,
          family: person.family || "Grupo",
          guestIds: [personId],
          guests: [],
          reason: "Alocação manual",
          split: false
        });
      }
      syncRooming(group);
      addEvent("romarias", "Pessoa realocada", `${person.name} · quarto ${room.number}`, group.short, "info");
      commit();
      return passengerById(group, personId);
    },
    unassignPassenger(groupId, personId) {
      const group = findGroup(groupId);
      const person = passengerById(group, personId);
      if (!group || !person) return null;
      const rooming = ensureRooming(group);
      const locked = new Set((rooming.lockedRooms || []).map(String));
      const current = rooming.assignments.find((assignment) => (assignment.guestIds || []).includes(personId));
      if (current && locked.has(String(current.room))) return { error: "O quarto atual está travado." };
      rooming.assignments.forEach((assignment) => {
        assignment.guestIds = (assignment.guestIds || []).filter((id) => id !== personId);
      });
      rooming.assignments = rooming.assignments.filter((assignment) => assignment.guestIds.length);
      syncRooming(group);
      addEvent("romarias", "Pessoa sem quarto", `${person.name} · ${group.name}`, group.short, "warn");
      commit();
      return person;
    },
    swapPassengers(groupId, firstId, secondId) {
      const group = findGroup(groupId);
      const first = passengerById(group, firstId);
      const second = passengerById(group, secondId);
      if (!group || !first || !second || firstId === secondId) return null;
      const firstRoom = first.room;
      const secondRoom = second.room;
      if (!firstRoom || !secondRoom) return { error: "As duas pessoas precisam estar em quartos." };
      api.assignPassenger(groupId, firstId, secondRoom);
      api.assignPassenger(groupId, secondId, firstRoom);
      addEvent("romarias", "Quartos trocados", `${first.name} ↔ ${second.name}`, group.short, "info");
      return group;
    },
    saveRooming(groupId, rooming) {
      const group = findGroup(groupId);
      if (!group) return null;
      const previous = group.rooming ? clone(group.rooming) : null;
      const next = clone(rooming || {});
      next.assignments = (next.assignments || []).map((assignment) => {
        const guestIds = assignment.guestIds || (assignment.guests || [])
          .map((name) => group.passengers.find((person) => person.name === name)?.id)
          .filter(Boolean);
        return { ...assignment, guestIds, guests: [] };
      });
      const invalid = next.assignments.find((assignment) => {
        const room = findRoom(assignment.room);
        return (
          !room ||
          room.status === "manutencao" ||
          !(group.roomNumbers || []).map(String).includes(String(assignment.room)) ||
          (assignment.guestIds || []).length > roomCapacity(room)
        );
      });
      if (invalid) return null;
      const plannedRoomByPerson = new Map();
      next.assignments.forEach((assignment) => {
        (assignment.guestIds || []).forEach((personId) =>
          plannedRoomByPerson.set(personId, String(assignment.room))
        );
      });
      const movePlan = [];
      let blockedMove = false;
      state.reservations
        .filter((reservation) => reservation.groupId === group.id && reservation.status === "in-house")
        .forEach((reservation) => {
          const person = group.passengers.find((item) => item.name === reservation.guest.name);
          const target = person ? plannedRoomByPerson.get(person.id) : null;
          if (!target || target === String(reservation.room)) return;
          const conflict = state.reservations.some(
            (item) =>
              item.id !== reservation.id &&
              item.groupId !== group.id &&
              item.status === "in-house" &&
              String(item.room) === target
          );
          if (conflict) {
            blockedMove = true;
            return;
          }
          movePlan.push({ reservation, from: String(reservation.room), to: target });
        });
      if (blockedMove) return null;
      next.version = (group.rooming?.version || 0) + 1;
      next.updatedAt = now();
      next.appliedAt = now();
      next.lockedRooms = next.lockedRooms || group.rooming?.lockedRooms || [];
      next.audit = [
        ...(group.rooming?.audit || []),
        { at: now(), action: "apply", detail: `${next.assignments.length} quartos · ${next.unassigned?.length || 0} sem quarto` }
      ];
      const createdReservationIds = [];
      next.createdReservationIds = createdReservationIds;
      group.roomingHistory = [previous, ...(group.roomingHistory || [])].filter(Boolean).slice(0, 5);
      group.rooming = next;
      syncRooming(group);
      group.passengers
        .filter((person) => person.room)
        .forEach((person) => {
          const room = findRoom(person.room);
          let reservation = state.reservations.find(
            (item) => item.guest.name === person.name && (!item.groupId || item.groupId === group.id)
          );
          if (!reservation) {
            reservation = {
              id: uid("res"),
              code: `CG-${person.room}-${Math.floor(10 + Math.random() * 89)}`,
              guest: { name: person.name, firstName: person.name.split(" ")[0], email: "", phone: person.phone || "", doc: "" },
              room: person.room,
              roomType: room?.type || "Standard Casal",
              checkin: group.checkin,
              checkout: group.checkout,
              arrivalTime: "a confirmar",
              nights: 2,
              pax: 1,
              total: 0,
              deposit: 0,
              balance: 0,
              channel: "Grupo",
              status: "confirmed",
              groupId: group.id,
              fnrhSent: false,
              arrivalListed: false,
              createdAt: now()
            };
            state.reservations.unshift(reservation);
            createdReservationIds.push(reservation.id);
          } else {
            reservation.room = person.room;
            reservation.roomType = room?.type || reservation.roomType;
            reservation.checkin = group.checkin;
            reservation.checkout = group.checkout;
            reservation.groupId = group.id;
          }
        });
      state.reservations
        .filter((reservation) => reservation.groupId === group.id)
        .forEach((reservation) => {
          const person = group.passengers.find((item) => item.name === reservation.guest.name);
          if (person && !person.room) reservation.room = "";
        });
      movePlan.forEach(({ reservation, from, to }) => {
        const target = findRoom(to);
        const oldRoom = findRoom(from);
        const stillInOld = state.reservations.some(
          (item) =>
            item.id !== reservation.id &&
            item.status === "in-house" &&
            String(item.room) === from
        );
        if (oldRoom && !stillInOld) {
          oldRoom.status = "limpeza";
          oldRoom.guest = "";
          oldRoom.until = "";
          oldRoom.reservationId = null;
          const oldKey = state.keys.items.find(
            (item) => String(item.room) === from && item.type === "manual"
          );
          if (oldKey) {
            oldKey.status = "reception";
            oldKey.holder = "";
            oldKey.due = "";
            oldKey.sensor = "present";
            oldKey.lastEvent = "Quarto liberado pelo rooming";
            oldKey.updatedAt = now();
          }
          state.keys.digital
            .filter((item) => String(item.room) === from && item.status === "active")
            .forEach((item) => {
              item.status = "revoked";
            });
        }
        if (target) {
          target.status = "ocupado";
          target.guest = reservation.guest.name;
          target.until = reservation.checkout;
          target.reservationId = reservation.id;
          const targetKey = state.keys.items.find(
            (item) => String(item.room) === to && item.type === "manual"
          );
          if (targetKey) {
            targetKey.status = "guest";
            targetKey.holder = reservation.guest.name;
            targetKey.due = reservation.checkout;
            targetKey.sensor = "absent";
            targetKey.lastEvent = "Chave movida com o rooming";
            targetKey.updatedAt = now();
          }
          if (
            !state.keys.digital.some(
              (item) => String(item.room) === to && item.status === "active"
            )
          ) {
            state.keys.digital.unshift({
              id: `DG-${to}-${Math.floor(10 + Math.random() * 89)}`,
              room: String(to),
              guest: reservation.guest.name,
              status: "active",
              issued: timeLabel(now()),
              expires: reservation.checkout
            });
          }
        }
      });
      const guestPerson = group.passengers.find((person) => person.name === state.guest?.name);
      if (guestPerson && state.guest && (state.guest.groupId === group.id || !state.guest.groupId)) {
        const oldRoom = state.guest.room;
        const room = findRoom(guestPerson.room);
        state.guest.room = guestPerson.room || oldRoom;
        state.guest.roomType = room?.type || state.guest.roomType;
        const reservation = state.reservations.find((item) => item.id === state.guest.reservationId);
        if (reservation && guestPerson.room) reservation.room = guestPerson.room;
      }
      addEvent(
        "romarias",
        "Rooming list aplicada",
        `${group.name} · ${next.assignments.length} quartos · ${next.unassigned?.length || 0} sem quarto`,
        group.short,
        next.unassigned?.length ? "warn" : "ok"
      );
      commit();
      return group;
    },
    undoRooming(groupId) {
      const group = findGroup(groupId);
      if (!group || !(group.roomingHistory || []).length) return null;
      const currentAudit = group.rooming?.audit || [];
      (group.rooming?.createdReservationIds || []).forEach((reservationId) => {
        state.reservations = state.reservations.filter((item) => item.id !== reservationId);
      });
      group.rooming = group.roomingHistory.shift();
      if (Array.isArray(group.rooming.block)) {
        group.roomNumbers = [...group.rooming.block];
        group.rooms = group.roomNumbers.length;
      }
      group.rooming.audit = [
        ...currentAudit,
        { at: now(), action: "undo", detail: `Versão ${group.rooming.version || 0} restaurada` }
      ];
      syncRooming(group);
      group.passengers.forEach((person) => {
        const reservation = state.reservations.find(
          (item) => item.groupId === group.id && item.guest.name === person.name
        );
        if (reservation) {
          reservation.room = person.room;
          reservation.roomType = findRoom(person.room)?.type || reservation.roomType;
        }
      });
      const guestPerson = group.passengers.find((person) => person.name === state.guest?.name);
      if (guestPerson && state.guest) {
        const room = findRoom(guestPerson.room);
        state.guest.room = guestPerson.room;
        state.guest.roomType = room?.type || state.guest.roomType;
        const reservation = state.reservations.find((item) => item.id === state.guest.reservationId);
        if (reservation) reservation.room = guestPerson.room;
      }
      addEvent("romarias", "Rooming desfeito", `${group.name} · versão ${group.rooming.version || 0}`, group.short, "warn");
      commit();
      return group;
    },
    addGroupLead(data) {
      const group = {
        id: uid("group"),
        name: data.name || "Novo grupo",
        short: data.name || "Grupo",
        parish: data.parish || "",
        city: data.city || "",
        origin: data.city || "",
        distanceKm: 0,
        status: "Solicitação",
        eta: "A confirmar",
        etaMinutes: null,
        progress: 0,
        pax: Number(data.pax) || 0,
        rooms: Number(data.rooms) || 0,
        roomsReady: 0,
        checkedIn: 0,
        busCount: Number(data.buses) || 1,
        driver: "",
        driverPhone: "",
        plate: "",
        busModel: "",
        contact: data.contact || data.name || "",
        contactPhone: data.phone || "",
        notes: data.notes || "",
        requestedDate: data.date || "",
        passengers: []
      };
      state.groups.unshift(group);
      addEvent("romarias", "Nova solicitação de grupo", `${group.name} · ${group.pax} pessoas · ${group.rooms} quartos`, group.id.slice(-4).toUpperCase(), "warn");
      commit();
      return group;
    },
    confirmGroupLead(id) {
      const group = findGroup(id);
      if (!group) return null;
      group.status = "Pré-reserva";
      group.notes = `${group.notes} Pré-reserva registrada na demonstração.`.trim();
      addEvent("romarias", "Pré-reserva registrada (demo)", `${group.name} · ${group.rooms} quartos`, group.id.slice(-4).toUpperCase(), "ok");
      commit();
      return group;
    },
    issueKey({ room, type = "manual", holder = "" }) {      const number = String(room);
      if (type === "digital") {
        const digital = {
          id: `DG-${number}-${Math.floor(10 + Math.random() * 89)}`,
          room: number,
          guest: holder || "Hóspede",
          status: "active",
          issued: timeLabel(now()),
          expires: "no check-out"
        };
        state.keys.digital.unshift(digital);
        addEvent("chaves", "Chave digital emitida", `Quarto ${number} · ${digital.guest}`, digital.id, "info");
        commit();
        return digital;
      }
      const manual = state.keys.items.find((item) => item.room === number && item.type === "manual");
      if (!manual) return null;
      manual.status = "guest";
      manual.holder = holder || "Hóspede";
      manual.sensor = "absent";
      manual.lastEvent = "Entregue na recepção";
      manual.updatedAt = now();
      addEvent("chaves", "Chave manual entregue", `Quarto ${number} · ${manual.holder}`, manual.qr, "info");
      commit();
      return manual;
    },
    revokeDigitalKey(id) {
      const key = state.keys.digital.find((item) => item.id === id);
      if (!key) return null;
      key.status = "revoked";
      if (state.guest && String(state.guest.room) === String(key.room)) {
        state.guest.keyStatus = "revoked";
      }
      addEvent("chaves", "Chave digital revogada", `Quarto ${key.room} · ${key.guest}`, key.id, "warn");
      commit();
      return key;
    },
    returnKey(value, method = "QR") {      const key = findKey(value);
      if (!key) return null;
      key.status = "reception";
      key.holder = "";
      key.due = "";
      key.sensor = "present";
      key.lastEvent = `Devolvida via ${method}`;
      key.updatedAt = now();
      addEvent("chaves", "Chave devolvida", `Quarto ${key.room} · ${method}`, key.qr, "ok");
      commit();
      return key;
    },
    setKeyPresence(value, present) {
      const key = findKey(value);
      if (!key) return null;
      key.sensor = present ? "present" : "absent";
      key.updatedAt = now();
      if (present && (key.status === "guest" || key.status === "overdue")) {
        key.status = "reception";
        key.holder = "";
        key.due = "";
        key.lastEvent = "Sensor: devolvida ao quadro";
        addEvent("chaves", "Sensor: chave de volta ao quadro", `Quarto ${key.room} · conferência pendente`, key.qr, "warn");
      } else if (!present && key.status === "reception") {
        key.status = "guest";
        key.holder = "Retirada no balcão";
        key.lastEvent = "Sensor: retirada do quadro";
        addEvent("chaves", "Sensor: chave saiu do quadro", `Quarto ${key.room} · sem leitura de QR`, key.qr, "warn");
      }
      commit();
      return key;
    },
    keyStats() {
      const items = state.keys.items;
      const digital = state.keys.digital.filter((item) => item.status === "active");
      return {
        total: items.length,
        reception: items.filter((item) => item.status === "reception").length,
        guest: items.filter((item) => item.status === "guest").length,
        overdue: items.filter((item) => item.status === "overdue").length,
        maintenance: items.filter((item) => item.status === "maintenance").length,
        digital: digital.length,
        present: items.filter((item) => item.sensor === "present").length,
        absent: items.filter((item) => item.sensor === "absent").length
      };
    },
    aiPolicies() {
      return ensureAiPolicies();
    },
    addAiPolicy(data) {
      const name = String(data.name || "").trim();
      if (!name) return null;
      const policy = {
        id: uid("policy"),
        name,
        tool: String(data.tool || name).trim(),
        mode: data.mode || "aprovacao",
        note: String(data.note || "").trim()
      };
      ensureAiPolicies().push(policy);
      addEvent("ia", "Política criada", `${policy.tool} · ${policy.mode}`, policy.id, "ok");
      commit();
      return policy;
    },
    updateAiPolicy(id, data) {
      const policy = ensureAiPolicies().find((item) => item.id === id);
      if (!policy) return null;
      const name = String(data.name || policy.name || "").trim();
      if (!name) return null;
      policy.name = name;
      policy.tool = String(data.tool ?? policy.tool).trim();
      policy.mode = data.mode ?? policy.mode;
      policy.note = String(data.note ?? policy.note).trim();
      addEvent("ia", "Política atualizada", `${policy.tool} · ${policy.mode}`, policy.id, "info");
      commit();
      return policy;
    },
    removeAiPolicy(id) {
      const policies = ensureAiPolicies();
      const policy = policies.find((item) => item.id === id);
      if (!policy) return false;
      state.aiPolicies = policies.filter((item) => item.id !== id);
      addEvent("ia", "Política removida", policy.tool, policy.id, "warn");
      commit();
      return true;
    },
    guestProfiles() {
      return (state.guestProfiles || []).filter((profile) => profile.status !== "merged");
    },
    guestProfile(id) {
      return findGuestProfile(id);
    },
    guestMetrics(id) {
      return guestMetrics(id);
    },
    guestTimeline(id) {
      return guestTimeline(id);
    },
    guestDuplicates() {
      return (state.guestDuplicates || []).filter((match) => {
        const from = findGuestProfile(match.from);
        const to = findGuestProfile(match.to);
        return from && to && from.status !== "merged" && !from.anonymized && !to.anonymized;
      });
    },
    searchGuests(query = "") {
      const term = String(query || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const digits = term.replace(/\D/g, "");
      const profiles = (state.guestProfiles || []).filter((profile) => profile.status !== "merged");
      if (!term) {
        return profiles.sort(
          (a, b) =>
            new Date(guestMetrics(b.id).last?.checkin || 0).getTime() -
            new Date(guestMetrics(a.id).last?.checkin || 0).getTime()
        );
      }
      return profiles.filter((profile) => {
        const stays = guestStays(profile.id);
        const haystack = [
          profile.name,
          profile.socialName,
          profile.document,
          profile.email,
          profile.phone,
          profile.city,
          ...stays.flatMap((stay) => [stay.room, stay.reservationCode, stay.roomType])
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        if (haystack.includes(term)) return true;
        if (!digits) return false;
        return [profile.document, profile.phone].some((value) =>
          String(value || "").replace(/\D/g, "").includes(digits)
        );
      });
    },
    addGuestNote(id, data = {}) {
      const profile = findGuestProfile(id);
      const text = String(data.text || "").trim();
      if (!profile || !text) return null;
      profile.notes = profile.notes || [];
      profile.notes.unshift({
        id: uid("gnote"),
        text,
        visibility: data.visibility || "recepcao",
        author: data.author || "Recepção",
        createdAt: now(),
        archived: false
      });
      addGuestAudit(profile, "Nota criada", `${data.visibility || "recepcao"} · ${text.slice(0, 60)}`, data.author || "Recepção");
      addGuestEvent(profile, "note", "Nota registrada", text, data.author || "Recepção");
      commit();
      return profile;
    },
    setGuestConsent(id, purpose, granted, by = "Recepção") {
      const profile = findGuestProfile(id);
      if (!profile) return null;
      profile.consents = profile.consents || [];
      let consent = profile.consents.find((item) => item.purpose === purpose);
      if (!consent) {
        consent = { purpose, legalBasis: "Consentimento", granted: false, grantedAt: null, revokedAt: null, channel: "Recepção", evidence: "Demo" };
        profile.consents.push(consent);
      }
      consent.granted = Boolean(granted);
      if (granted) {
        consent.grantedAt = now();
        consent.revokedAt = null;
      } else {
        consent.revokedAt = now();
      }
      addGuestAudit(profile, granted ? "Consentimento concedido" : "Consentimento revogado", purpose, by);
      addGuestEvent(profile, "consent", granted ? `Consentimento · ${purpose}` : `Consentimento revogado · ${purpose}`, consent.legalBasis, by);
      commit();
      return profile;
    },
    mergeGuests(fromId, toId, options = {}) {
      const from = findGuestProfile(fromId);
      const to = findGuestProfile(toId);
      if (!from || !to || from.id === to.id || from.status === "merged") return null;
      const stayIds = (state.guestStays || []).filter((stay) => stay.guestId === fromId).map((stay) => stay.id);
      (state.guestStays || []).forEach((stay) => {
        if (stay.guestId !== fromId) return;
        stay.guestId = toId;
        stay.mergedFrom = fromId;
      });
      from.status = "merged";
      from.mergedInto = toId;
      from.mergedAt = now();
      state.guestMerges.unshift({
        id: uid("gmerge"),
        from: fromId,
        to: toId,
        fromName: from.name,
        stayIds,
        score: Number(options.score) || 0,
        by: options.by || "Camila · Diretoria",
        at: now(),
        undoneAt: null
      });
      addGuestAudit(to, "Perfil mesclado", `${from.name} · ${stayIds.length} estadia(s)`, options.by || "Camila · Diretoria");
      addGuestEvent(to, "merge", "Perfil mesclado", `${from.name} foi incorporado a esta ficha.`, options.by || "Camila · Diretoria");
      commit();
      return to;
    },
    unmergeGuest(fromId, by = "Camila · Diretoria") {
      const merge = (state.guestMerges || []).find((item) => item.from === fromId && !item.undoneAt);
      const from = findGuestProfile(fromId);
      if (!merge || !from) return null;
      (state.guestStays || []).forEach((stay) => {
        if (!merge.stayIds.includes(stay.id)) return;
        stay.guestId = fromId;
        delete stay.mergedFrom;
      });
      from.status = "active";
      from.mergedInto = null;
      from.mergedAt = null;
      merge.undoneAt = now();
      const to = findGuestProfile(merge.to);
      addGuestAudit(from, "Merge desfeito", `Separado de ${to?.name || merge.to}`, by);
      addGuestAudit(to, "Merge desfeito", from.name, by);
      commit();
      return from;
    },
    anonymizeGuest(id, by = "Camila · Diretoria") {
      const profile = findGuestProfile(id);
      if (!profile) return null;
      const oldName = String(profile.name || "");
      const anonymized = "Hóspede anonimizado";
      const scrubText = (value) => String(value || "").split(oldName).join(anonymized);
      profile.anonymized = true;
      const anonymizedCount =
        (state.guestProfiles || []).filter((item) => item.anonymized && item.id !== id).length + 1;
      profile.name = `${anonymized} ${anonymizedCount}`;
      profile.socialName = "";
      profile.document = "";
      profile.documentMasked = "";
      profile.birthDate = "";
      profile.email = "";
      profile.phone = "";
      profile.city = "";
      profile.state = "";
      profile.preferences = [];
      profile.alerts = [];
      profile.notes = [];
      profile.documents = [];
      profile.consents = (profile.consents || []).map((consent) => ({
        ...consent,
        granted: false,
        revokedAt: now()
      }));
      profile.events = [];
      profile.tags = ["Anonimizado"];
      profile.audit = (profile.audit || []).map((entry) => ({
        ...entry,
        action: scrubText(entry.action),
        detail: scrubText(entry.detail)
      }));

      (state.reservations || []).forEach((reservation) => {
        if (reservation.guest?.name !== oldName) return;
        reservation.guest = {
          ...reservation.guest,
          name: profile.name,
          firstName: "Hóspede",
          email: "",
          phone: "",
          doc: ""
        };
      });
      (state.requests || []).forEach((request) => {
        if (request.guest === oldName) request.guest = profile.name;
        if (request.createdBy === oldName) request.createdBy = profile.name;
        request.title = scrubText(request.title);
        request.description = scrubText(request.description);
      });
      (state.engineering?.tickets || []).forEach((ticket) => {
        if (ticket.guest === oldName) ticket.guest = profile.name;
        (ticket.messages || []).forEach((message) => {
          if (message.author === oldName) message.author = profile.name;
          message.text = scrubText(message.text);
        });
      });
      (state.events || []).forEach((event) => {
        event.title = scrubText(event.title);
        event.detail = scrubText(event.detail);
      });
      (state.notifications || []).forEach((notification) => {
        notification.body = scrubText(notification.body);
      });
      (state.rooms || []).forEach((room) => {
        if (room.guest !== oldName) return;
        room.guest = profile.name;
        room.checkoutGuest = room.checkoutGuest === oldName ? profile.name : room.checkoutGuest;
      });
      (state.keys?.items || []).forEach((key) => {
        if (key.holder === oldName) key.holder = profile.name;
      });
      (state.keys?.digital || []).forEach((key) => {
        if (key.guest === oldName) key.guest = profile.name;
      });
      (state.guestMerges || []).forEach((merge) => {
        if (merge.fromName === oldName) merge.fromName = profile.name;
      });
      if (state.guest?.name === oldName) {
        state.guest = {
          ...state.guest,
          name: profile.name,
          firstName: "Hóspede",
          email: "",
          phone: "",
          doc: ""
        };
      }
      addGuestAudit(profile, "Perfil anonimizado", "Dados pessoais removidos; estadias preservadas", by);
      commit();
      return profile;
    },

    keyDevices() {
      return ensureKeyDevices();
    },
    addKeyDevice(data) {
      const name = String(data.name || "").trim();
      if (!name) return null;
      const device = {
        id: uid("dev"),
        name,
        type: data.type || "Fechadura digital",
        room: String(data.room || "").trim(),
        serial: String(data.serial || "").trim(),
        status: data.status || "online",
        note: data.note || "Dispositivo cadastrado na demonstração.",
        updatedAt: now()
      };
      ensureKeyDevices().unshift(device);
      addEvent("chaves", "Dispositivo cadastrado", `${device.name} · ${device.room}`, device.serial || device.id, "ok");
      commit();
      return device;
    },
    updateKeyDevice(id, data) {
      const device = ensureKeyDevices().find((item) => item.id === id);
      if (!device) return null;
      const name = String(data.name || device.name || "").trim();
      if (!name) return null;
      device.name = name;
      device.type = data.type ?? device.type;
      device.room = data.room ?? device.room;
      device.serial = data.serial ?? device.serial;
      device.status = data.status ?? device.status;
      device.note = data.note ?? device.note;
      device.updatedAt = now();
      addEvent("chaves", "Dispositivo atualizado", `${device.name} · ${device.status}`, device.serial || device.id, "info");
      commit();
      return device;
    },
    removeKeyDevice(id) {
      const device = ensureKeyDevices().find((item) => item.id === id);
      if (!device) return false;
      state.keys.devices = state.keys.devices.filter((item) => item.id !== id);
      addEvent("chaves", "Dispositivo removido", device.name, device.serial || device.id, "warn");
      commit();
      return true;
    },
    manualKeyFor(room) {
      return state.keys.items.find((item) => item.room === String(room) && item.type === "manual") || null;
    },
    addFolioItem(label, value) {
      if (!state.guest) return null;
      state.guest.folio = state.guest.folio || [];
      state.guest.folio.push({ label, value: Number(value) || 0 });
      const total = state.guest.folio
        .filter((item) => !/sinal|dep[oó]sito/i.test(item.label))
        .reduce((sum, item) => sum + Number(item.value || 0), 0);
      state.guest.balance = Math.max(0, total - Number(state.guest.deposit || 0));
      const reservation = state.reservations.find((item) => item.id === state.guest.reservationId);
      if (reservation) reservation.balance = state.guest.balance;
      addEvent("app", "Consumo lançado", `${label} · R$ ${Number(value || 0).toLocaleString("pt-BR")}`, state.guest.room || "", "info");
      commit();
      return state.guest;
    },
    payFolio() {
      if (!state.guest) return null;
      const total = (state.guest.folio || [])
        .filter((item) => !/sinal|dep[oó]sito/i.test(item.label))
        .reduce((sum, item) => sum + Number(item.value || 0), 0);
      const previousDeposit = Number(state.guest.deposit) || 0;
      const paidNow = Math.max(0, total - previousDeposit);
      if (paidNow <= 0) return null;
      state.guest.deposit = total;
      state.guest.balance = 0;
      const reservation = state.reservations.find((item) => item.id === state.guest.reservationId);
      if (reservation) {
        reservation.deposit = total;
        reservation.balance = 0;
      }
      if (state.finance) {
        ledgerEntry({
          date: state.finance.today,
          description: `Conta do hóspede · quarto ${state.guest.room || ""}`,
          debit: "Caixa e bancos",
          credit: "Receitas de hospedagem",
          amount: paidNow,
          source: "App do hóspede",
          ref: state.guest.code || state.guest.reservationId || ""
        });
      }
      addEvent("app", "Pix simulado confirmado", `Saldo quitado · quarto ${state.guest.room || ""}`, state.guest.code || "", "ok");
      commit();
      return state.guest;
    },
    preCheckIn(doc) {
      const guest = api.getGuest();
      const reservation = guest.reservation;
      if (!reservation) return null;
      reservation.docProvided = Boolean(String(doc || "").trim());
      if (reservation.status === "confirmed") reservation.status = "pre-checkin";
      state.guest.keyStatus = "pending";
      addEvent("app", "Pré-check-in concluído", `${reservation.guest.name} · quarto ${reservation.room}`, reservation.code, "ok");
      addEvent("pms", "FNRH atualizada", `Documento recebido · quarto ${reservation.room}`, reservation.code, "info");
      commit();
      return reservation;
    },
    useDigitalKey() {
      const guest = api.getGuest();
      if (!guest.reservation || guest.reservation.status !== "in-house") return false;
      const digital = state.keys.digital.find(
        (item) => String(item.room) === String(guest.room) && item.status === "active"
      );
      if (!digital) return false;
      addEvent("chaves", "Chave digital usada", `Quarto ${guest.room} · ${guest.firstName}`, guest.code, "info");
      commit();
      return true;
    },
    notificationsFor(staffId) {
      return (state.notifications || [])
        .filter((item) => !staffId || item.staffId === staffId)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    },
    unreadNotifications(staffId) {
      return api.notificationsFor(staffId).filter((item) => !item.read).length;
    },
    markNotificationRead(id) {
      const item = (state.notifications || []).find((notification) => notification.id === id);
      if (!item) return null;
      item.read = true;
      commit();
      return item;
    },
    markAllNotificationsRead(staffId) {
      (state.notifications || []).forEach((item) => {
        if (item.staffId === staffId) item.read = true;
      });
      commit();
      return api.notificationsFor(staffId);
    },
    assignTicket(id, staffId) {
      const ticket = findTicket(id);
      const person = state.staff.find((item) => item.id === staffId);
      if (!ticket || !person) return null;
      ticket.assigneeId = person.id;
      ticket.assigneeName = person.name;
      ticket.team =
        person.role === "Manutenção" ? "manutencao" : person.role === "Recepção" ? "recepcao" : "governanca";
      ticket.updatedAt = now();
      addNotification(
        person.id,
        "Chamado atribuído",
        `${ticket.title} · quarto ${ticket.room || "área comum"}`,
        { ticketId: ticket.id, room: ticket.room }
      );
      addEvent("chamados", "Chamado atribuído", `${ticket.title} · ${person.name}`, ticket.id, "info");
      commit();
      return ticket;
    },
    replyTicket(id, text, options = {}) {
      const ticket = findTicket(id);
      const message = String(text || "").trim();
      if (!ticket || !message) return null;
      ticket.messages = ticket.messages || [];
      ticket.messages.push({
        id: uid("msg"),
        from: options.from || "staff",
        author: options.author || "Equipe",
        text: message,
        at: now()
      });
      ticket.updatedAt = now();
      if (ticket.status === "open") ticket.status = "in-progress";
      addEvent("chamados", "Resposta no chamado", `${ticket.title} · ${options.author || "Equipe"}`, ticket.id, "info");
      commit();
      return ticket;
    },
    setTicketStatus(id, status) {
      const ticket = findTicket(id);
      if (!ticket || !status) return null;
      ticket.status = status;
      ticket.updatedAt = now();
            if (status === "done" || status === "resolved") ticket.resolvedAt = now();
      if (status === "closed") ticket.closedAt = now();
      const linkedRequest = ticket.requestId ? findRequest(ticket.requestId) : null;
      if (linkedRequest && ["done", "resolved", "closed"].includes(status)) {
        linkedRequest.status = "resolvida";
        linkedRequest.resolution = linkedRequest.resolution || "Concluída pela equipe.";
        linkedRequest.resolvedAt = now();
        linkedRequest.history.unshift({
          at: now(),
          action: `Chamado ${ticket.id} concluído`,
          by: ticket.assigneeName || "Equipe"
        });
        addEvent("solicitações", "Solicitação resolvida", `${linkedRequest.title} · ${ticket.id}`, linkedRequest.id, "ok");
      }
      addEvent("chamados", "Status do chamado alterado", `${ticket.title} · ${status}`, ticket.id, "info");
      commit();
      return ticket;
    },
    supplierProducts(supplierId) {
      const supplier = state.engineering.suppliers.find((item) => item.id === supplierId);
      return supplier?.products || [];
    },
    findSupplierProduct(supplierId, code) {
      const value = String(code || "").trim();
      if (!value) return null;
      return (api.supplierProducts(supplierId) || []).find(
        (product) =>
          String(product.barcode) === value || String(product.sku).toLowerCase() === value.toLowerCase()
      ) || null;
    },
    addSupplierProduct(supplierId, data = {}) {
      const supplier = state.engineering.suppliers.find((item) => item.id === supplierId);
      const name = String(data.name || "").trim();
      if (!supplier || !name) return null;
      const barcode = String(data.barcode || "").trim();
      const sku = String(data.sku || "").trim();
      if (barcode && api.findSupplierProduct(supplierId, barcode)) {
        return { error: "Já existe um produto com este código de barras." };
      }
      if (sku && api.findSupplierProduct(supplierId, sku)) {
        return { error: "Já existe um produto com este SKU." };
      }
      const product = {
        id: uid("prod"),
        sku: sku || `CB-${Date.now().toString().slice(-6)}`,
        barcode: barcode || `INT-${Date.now().toString().slice(-10)}`,
        name,
        category: String(data.category || "Geral").trim(),
        unit: String(data.unit || "un").trim(),
        price: Math.max(0, Number(data.price) || 0),
        stock: Math.max(0, Number(data.stock) || 0),
        leadTime: String(data.leadTime || "24h").trim(),
        description: String(data.description || "").trim(),
        createdAt: now()
      };
      supplier.products = supplier.products || [];
      supplier.products.unshift(product);
      addEvent("fornecedor", "Produto cadastrado", `${supplier.name} · ${product.name}`, product.sku, "ok");
      commit();
      return product;
    },
    updateSupplierProduct(supplierId, productId, data = {}) {
      const supplier = state.engineering.suppliers.find((item) => item.id === supplierId);
      const product = (supplier?.products || []).find((item) => item.id === productId);
      if (!supplier || !product) return null;
      const barcode = String(data.barcode ?? product.barcode).trim();
      const sku = String(data.sku ?? product.sku).trim();
      const duplicate = (supplier.products || []).find(
        (item) =>
          item.id !== product.id &&
          ((barcode && String(item.barcode) === barcode) ||
            (sku && String(item.sku).toLowerCase() === sku.toLowerCase()))
      );
      if (duplicate) return { error: "Código ou SKU já usado por outro produto." };
      Object.assign(product, {
        sku,
        barcode,
        name: String(data.name ?? product.name).trim() || product.name,
        category: String(data.category ?? product.category).trim(),
        unit: String(data.unit ?? product.unit).trim(),
        price: Math.max(0, Number(data.price ?? product.price) || 0),
        stock: Math.max(0, Number(data.stock ?? product.stock) || 0),
        leadTime: String(data.leadTime ?? product.leadTime).trim(),
        description: String(data.description ?? product.description).trim(),
        updatedAt: now()
      });
      addEvent("fornecedor", "Produto atualizado", `${supplier.name} · ${product.name}`, product.sku, "info");
      commit();
      return product;
    },
    setRoomStatus(number, status, stage = null) {
      const room = findRoom(number);
      if (!room) return null;
      room.status = status;
      room.phase =
        status === "ocupado"
          ? "occupied"
          : status === "limpeza"
            ? "cleaning"
            : status === "manutencao"
              ? "maintenance"
              : status === "vistoria"
                ? "checkout-inspection"
                : "ready";
      room.inspectionStage = status === "vistoria" ? stage || "checkout" : null;
      if (status !== "ocupado") {
        room.guest = "";
        room.reservationId = null;
      }
      if (status === "livre") room.readyAt = now();
      if (status === "ocupado" && !room.guest) room.guest = "Hóspede";
      addEvent("pms", "Status de quarto alterado", `Quarto ${room.number} · ${status}`, room.number, "info");
      commit();
      return room;
    },
    fnrhPending() {
      return state.reservations.filter(
        (reservation) =>
          !reservation.fnrhSent &&
          (reservation.status === "in-house" || reservation.status === "confirmed" || reservation.status === "pre-checkin")
      );
    },
    sendFnrh() {
      const pending = api.fnrhPending();
      pending.forEach((reservation) => {
        reservation.fnrhSent = true;
      });
      addEvent("pms", "FNRH transmitida", `${pending.length} fichas no ambiente de demonstração`, "FNRH", "ok");
      commit();
      return pending.length;
    },
    reset() {
      if (!slug) return;
      storage.remove(keyFor(slug));
      state = seed(tenantRef);
      commit();
    },
    statusLabel(status) {
      return (
        {
          reception: "Na recepção",
          guest: "Com o hóspede",
          overdue: "Em atraso",
          maintenance: "Manutenção",
          active: "Ativa",
          revoked: "Revogada"
        }[status] || status
      );
    },
    moduleLabel(module) {
      return (
        {
          site: "Site",
          pms: "PMS",
          app: "App do hóspede",
          romarias: "Romarias",
          manutencao: "Manutenção",
          diretoria: "Diretoria",
          governança: "Governança",
          chaves: "Chaves",
          fornecedor: "Fornecedor",
          financeiro: "Financeiro",
          rooming: "Rooming list",
          ia: "Concierge"
        }[module] || module
      );
    }
  };

  window.HospedeStore = api;
})();
