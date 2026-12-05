/* Rooming list completa: grupos, pessoas, importação, alocação e realocação. */

(function () {
  "use strict";

  const { ready, escapeHTML, $, $$, toast } = window.Hospede;

  const state = {
    store: null,
    tenant: null,
    groupId: null,
    tab: "groups",
    rows: [],
    rooming: null,
    selectedPersonId: null,
    swapSource: null,
    dragPersonId: null,
    dirty: false,
    importRows: []
  };

  const SAMPLE = `nome;familia;tipo;necessidade
Pe. João Batista;Coordenação;adulto;
Marina Duarte;Duarte;adulto;
João Duarte;Duarte;adulto;
Rafael Assis;Assis;adulto;
Beatriz Assis;Assis;adulto;
Lucas Assis;Assis;criança;
Ana Assis;Assis;criança;
Joana Ribeiro;Ribeiro;adulto;
Carlos Ribeiro;Ribeiro;adulto;
Márcia Ribeiro;Ribeiro;criança;
Sebastião Lima;Lima;adulto;acessível
Regina Lima;Lima;adulto;`;

  const groups = () => state.store.state.groups.filter((group) => group.status !== "Arquivado");
  const currentGroup = () => groups().find((group) => group.id === state.groupId) || groups()[0] || null;
  const surname = (name) => String(name || "").trim().split(/\s+/).slice(-1)[0] || "Sem família";
  const normalize = (value) =>
    String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  const roomCapacity = (room) => (/triplo/i.test(room?.type || "") ? 3 : 2);
  const groupRooms = () => {
    const group = currentGroup();
    if (!group) return [];
    const allowed = new Set((group.roomNumbers || []).map(String));
    return state.store.state.rooms
      .filter((room) => allowed.has(String(room.number)))
      .filter((room) => room.status !== "manutencao")
      .sort((a, b) => String(a.number).localeCompare(String(b.number)))
      .map((room) => ({ ...room, floor: Number(String(room.number)[0]) || 1, capacity: roomCapacity(room) }));
  };
  const passengerById = (id) => currentGroup()?.passengers.find((person) => person.id === id) || null;
  const assignmentFor = (room) => state.rooming?.assignments.find((item) => String(item.room) === String(room));
  const guestIds = (assignment) => assignment?.guestIds || [];
  const isAccessible = (person) => /acess/i.test(`${person.need} ${person.notes}`);
  const isChild = (person) => /crian/i.test(person.type);

  const feedback = (message, error = false) => {
    const box = $("#rm-feedback");
    box.textContent = message;
    box.classList.toggle("is-error", error);
    window.clearTimeout(feedback.timer);
    feedback.timer = window.setTimeout(() => {
      if (box.textContent === message) box.textContent = "";
    }, 6000);
  };

  const markDirty = () => {
    state.dirty = true;
    $("#rm-dirty").hidden = false;
  };

  const setTab = (tab) => {
    state.tab = tab;
    $$("[data-rm-tab]").forEach((button) => {
      const selected = button.dataset.rmTab === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    $$("[data-rm-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.rmPanel !== tab;
    });
    renderAll();
  };

  const parseText = (text) => {
    let lines = String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) return [];
    const pipeLines = lines.filter((line) => (line.match(/\|/g) || []).length >= 2);
    if (pipeLines.length) {
      lines = lines
        .map((line) => line.replace(/^\s*\|/, "").replace(/\|\s*$/, ""))
        .filter((line) => !/^[\s:|-]+$/.test(line));
    }
    const sample = lines.slice(0, 10);
    const counts = [";", "\t", ","].map((delimiter) => [
      delimiter,
      sample.reduce((total, line) => total + (line.match(new RegExp(`\\${delimiter}`, "g")) || []).length, 0)
    ]);
    counts.sort((a, b) => b[1] - a[1]);
    const delimiter = pipeLines.length ? "|" : counts[0][1] > 0 ? counts[0][0] : "";
    const cells = (line) => {
      if (delimiter) return line.split(delimiter).map((cell) => cell.trim());
      if (/\t/.test(line)) return line.split(/\t+/).map((cell) => cell.trim());
      if (/\s{2,}/.test(line)) return line.split(/\s{2,}/).map((cell) => cell.trim());
      return [line.trim()];
    };
    const headerLine = lines.find((line) => /nome|hóspede|hospede|passageiro|name/i.test(line));
    const header = headerLine ? cells(headerLine).map((cell) => cell.toLowerCase()) : [];
    const hasHeader = header.length > 1;
    const find = (patterns, fallback) => {
      const index = header.findIndex((cell) => patterns.test(cell));
      return index === -1 ? fallback : index;
    };
    const nameIndex = find(/nome|hóspede|hospede|passageiro|name/, 0);
    const familyIndex = find(/fam[ií]lia|familia|family|grupo/, 1);
    const typeIndex = find(/tipo|type|categoria/, 2);
    const needIndex = find(/necess|observ|restri|need|acess/, 3);
    const dataLines = hasHeader ? lines.slice(lines.indexOf(headerLine) + 1) : lines;
    return dataLines
      .map((line) => {
        if (/^[\s:|-]+$/.test(line)) return null;
        if (/nome|hóspede|hospede|passageiro/i.test(line) && /fam[ií]lia|familia|tipo|necess/i.test(line)) return null;
        let row = cells(line);
        if (row.length === 1) {
          const need = (line.match(/acess[íi]vel|acessibilidade|necessidade especial/i) || [""])[0].toLowerCase();
          const type = (line.match(/crian[çc]a|adulto|idoso/i) || ["adulto"])[0].toLowerCase();
          const name = line
            .replace(/acess[íi]vel|acessibilidade|necessidade especial/gi, "")
            .replace(/crian[çc]a|adulto|idoso/gi, "")
            .replace(/\s{2,}/g, " ")
            .trim();
          row = [name, name, type, need];
        }
        const name = row[nameIndex] || "";
        if (!name || /^(nome|hóspede|hospede|passageiro|name)$/i.test(name)) return null;
        return {
          name,
          family: row[familyIndex] || surname(name),
          type: (row[typeIndex] || "adulto").toLowerCase(),
          need: (row[needIndex] || "").toLowerCase()
        };
      })
      .filter(Boolean);
  };

  const CDN_INTEGRITY = {
    "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js":
      "sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw",
    "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js":
      "sha384-/cXAMbzovUIKbBERjPmR3SnPTh8siWr5lsvFYj1Uq4XP0yaJUZJmsh0YXyGv5P0y",
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js":
      "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e",
    "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js":
      "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F"
  };

  const loadScript = (src) =>
    new Promise((resolve, reject) => {
      if ([...document.scripts].some((script) => script.src === src)) return resolve();
      const script = document.createElement("script");
      script.src = src;
      if (CDN_INTEGRITY[src]) {
        script.integrity = CDN_INTEGRITY[src];
        script.crossOrigin = "anonymous";
      }
      script.onload = resolve;
      script.onerror = () => reject(new Error("Falha ao carregar leitor"));
      document.head.appendChild(script);
    });

  const readFile = async (file) => {
    const extension = file.name.split(".").pop().toLowerCase();
    if (file.size > 10 * 1024 * 1024) throw new Error("Arquivo acima de 10 MB");
    if (["txt", "md", "csv"].includes(extension)) return await file.text();
    if (extension === "xlsx") {
      await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js");
      const buffer = await file.arrayBuffer();
      const workbook = window.XLSX.read(buffer, { type: "array" });
      return window.XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]);
    }
    if (extension === "docx") {
      await loadScript("https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js");
      const buffer = await file.arrayBuffer();
      const result = await window.mammoth.convertToHtml({ arrayBuffer: buffer });
      const parsed = new DOMParser().parseFromString(result.value || "", "text/html");
      const tableRows = [...parsed.querySelectorAll("tr")];
      if (tableRows.length) {
        return tableRows
          .map((row) =>
            [...row.querySelectorAll("th,td")]
              .map((cell) => String(cell.textContent || "").replace(/\s+/g, " ").trim())
              .join(";")
          )
          .filter((line) => line.replace(/;/g, "").trim())
          .join("\n");
      }
      return parsed.body.textContent || "";
    }
    if (extension === "pdf") {
      await loadScript("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js");
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
      const buffer = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false }).promise;
      const pages = [];
      for (let index = 1; index <= pdf.numPages; index += 1) {
        const page = await pdf.getPage(index);
        const content = await page.getTextContent();
        const rows = new Map();
        content.items
          .filter((item) => String(item.str || "").trim())
          .forEach((item) => {
            const y = Math.round((item.transform?.[5] || 0) / 4);
            if (!rows.has(y)) rows.set(y, []);
            rows.get(y).push({ text: item.str, x: item.transform?.[4] || 0 });
          });
        pages.push(
          [...rows.entries()]
            .sort((a, b) => b[0] - a[0])
            .map(([, items]) => {
              items.sort((a, b) => a.x - b.x);
              return items.reduce((line, item, index) => {
                if (index === 0) return item.text;
                const gap = item.x - items[index - 1].x;
                return line + (gap > 14 ? "\t" : " ") + item.text;
              }, "");
            })
            .join("\n")
        );
      }
      return pages.join("\n");
    }
    if (["png", "jpg", "jpeg"].includes(extension)) {
      await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
      const result = await window.Tesseract.recognize(file, "por", {
        logger: (info) => {
          if (info.status === "recognizing text") setStatus(`Lendo imagem… ${Math.round(info.progress * 100)}%`);
        }
      });
      return result.data.text;
    }
    throw new Error("Formato não suportado");
  };

  const setStatus = (message, error = false) => {
    const box = $("#rm-status");
    box.textContent = message;
    box.classList.toggle("is-error", error);
  };

  const ensureLocalRooming = () => {
    const group = currentGroup();
    if (!group) return null;
    if (!state.rooming) {
      state.rooming = group.rooming
        ? JSON.parse(JSON.stringify(group.rooming))
        : { version: 0, assignments: [], unassigned: [], lockedRooms: [], audit: [] };
    }
    state.rooming.assignments = state.rooming.assignments || [];
    state.rooming.unassigned = state.rooming.unassigned || [];
    state.rooming.lockedRooms = state.rooming.lockedRooms || [];
    return state.rooming;
  };

  const refreshUnassigned = () => {
    const rooming = ensureLocalRooming();
    if (!rooming) return;
    const assigned = new Set(rooming.assignments.flatMap((assignment) => guestIds(assignment)));
    rooming.unassigned = currentGroup().passengers.filter((person) => !assigned.has(person.id)).map((person) => person.id);
  };

  const removeFromAssignments = (personId) => {
    const rooming = ensureLocalRooming();
    rooming.assignments.forEach((assignment) => {
      assignment.guestIds = guestIds(assignment).filter((id) => id !== personId);
    });
    rooming.assignments = rooming.assignments.filter((assignment) => guestIds(assignment).length);
  };

  const moveLocal = (personId, roomNumber, silent = false) => {
    const group = currentGroup();
    const person = passengerById(personId);
    const room = groupRooms().find((item) => String(item.number) === String(roomNumber));
    if (!group || !person || !room) return false;
    if (guestIds(assignmentFor(room.number)).includes(personId)) return true;
    const rooming = ensureLocalRooming();
    const locked = new Set((rooming.lockedRooms || []).map(String));
    const current = assignmentFor(person.room);
    if (current && locked.has(String(current.room))) {
      feedback("Este quarto está travado. Destrave antes de mover a pessoa.", true);
      return false;
    }
    if (locked.has(String(room.number))) {
      feedback("Este quarto está travado.", true);
      return false;
    }
    const target = assignmentFor(room.number);
    if (target && guestIds(target).length >= room.capacity) {
      feedback(`Quarto ${room.number} está cheio (${room.capacity} lugares).`, true);
      return false;
    }
    removeFromAssignments(personId);
    if (target) {
      target.guestIds = [...guestIds(target), personId];
    } else {
      rooming.assignments.push({
        room: String(room.number),
        floor: room.floor,
        family: person.family || surname(person.name),
        guestIds: [personId],
        guests: [],
        reason: "Alocação manual",
        split: false
      });
    }
    refreshUnassigned();
    markDirty();
    if (!silent) {
      renderAll();
      feedback(`${person.name} no quarto ${room.number}.`);
    }
    return true;
  };

  const unassignLocal = (personId) => {
    const rooming = ensureLocalRooming();
    const current = rooming.assignments.find((assignment) => guestIds(assignment).includes(personId));
    if (current && (rooming.lockedRooms || []).map(String).includes(String(current.room))) {
      feedback("Este quarto está travado. Destrave antes de retirar a pessoa.", true);
      return;
    }
    removeFromAssignments(personId);
    refreshUnassigned();
    markDirty();
    renderAll();
    feedback("Pessoa sem quarto.");
  };

  const swapLocal = (firstId, secondId) => {
    const rooming = ensureLocalRooming();
    const firstAssignment = rooming.assignments.find((assignment) => guestIds(assignment).includes(firstId));
    const secondAssignment = rooming.assignments.find((assignment) => guestIds(assignment).includes(secondId));
    if (!firstAssignment || !secondAssignment || firstAssignment.room === secondAssignment.room) {
      feedback("Os dois precisam estar em quartos diferentes.", true);
      return false;
    }
    const locked = new Set((rooming.lockedRooms || []).map(String));
    if (locked.has(String(firstAssignment.room)) || locked.has(String(secondAssignment.room))) {
      feedback("Um dos quartos está travado. Destrave antes da troca.", true);
      return false;
    }
    const firstPerson = passengerById(firstId);
    const secondPerson = passengerById(secondId);
    removeFromAssignments(firstId);
    removeFromAssignments(secondId);
    const firstRoom = rooming.assignments.find((assignment) => assignment.room === secondAssignment.room);
    const secondRoom = rooming.assignments.find((assignment) => assignment.room === firstAssignment.room);
    if (firstRoom) firstRoom.guestIds.push(firstId);
    else rooming.assignments.push({ ...secondAssignment, guestIds: [firstId], guests: [firstPerson.name], reason: "Troca manual" });
    if (secondRoom) secondRoom.guestIds.push(secondId);
    else rooming.assignments.push({ ...firstAssignment, guestIds: [secondId], guests: [secondPerson.name], reason: "Troca manual" });
    refreshUnassigned();
    markDirty();
    state.swapSource = null;
    renderAll();
    feedback(`${firstPerson.name} e ${secondPerson.name} trocaram de quarto.`);
    return true;
  };

  const mergeFamily = (family) => {
    const group = currentGroup();
    if (!group) return;
    const members = group.passengers.filter((person) => (person.family || surname(person.name)) === family);
    if (members.length < 2) {
      feedback("A família precisa ter ao menos duas pessoas.", true);
      return;
    }
    const rooming = ensureLocalRooming();
    const memberIds = new Set(members.map((person) => person.id));
    const currentRooms = new Set(
      members
        .map((person) => rooming.assignments.find((assignment) => guestIds(assignment).includes(person.id))?.room)
        .filter(Boolean)
    );
    if (
      currentRooms.size === 1 &&
      members.every((person) =>
        rooming.assignments.some((assignment) => guestIds(assignment).includes(person.id))
      )
    ) {
      feedback(`${family} já está no mesmo quarto.`);
      return;
    }
    const locked = new Set((rooming.lockedRooms || []).map(String));
    if (
      members.some((person) => {
        const assignment = rooming.assignments.find((item) => guestIds(item).includes(person.id));
        return assignment && locked.has(String(assignment.room));
      })
    ) {
      feedback("Há pessoa desta família em quarto travado. Destrave antes de juntar.", true);
      return;
    }
    const room = groupRooms().find((candidate) => {
      const assignment = rooming.assignments.find((item) => String(item.room) === String(candidate.number));
      return (
        !locked.has(String(candidate.number)) &&
        candidate.capacity >= members.length &&
        (assignment?.guestIds?.filter((id) => !memberIds.has(id)).length || 0) <= candidate.capacity - members.length &&
        (!members.some(isAccessible) || /acess/i.test(candidate.type))
      );
    });
    if (!room) {
      feedback("Não há um quarto com capacidade e acessibilidade para juntar esta família.", true);
      return;
    }
    members.forEach((person) => removeFromAssignments(person.id));
    const target = rooming.assignments.find((item) => String(item.room) === String(room.number));
    if (target) target.guestIds.push(...members.map((person) => person.id));
    else
      rooming.assignments.push({
        room: String(room.number),
        floor: room.floor,
        family,
        guestIds: members.map((person) => person.id),
        guests: members.map((person) => person.name),
        reason: "Família reunida manualmente",
        split: false
      });
    refreshUnassigned();
    markDirty();
    renderAll();
    feedback(`${family} reunida no quarto ${room.number}.`);
  };

  const splitFamily = (family) => {
    const group = currentGroup();
    if (!group) return;
    const members = group.passengers.filter((person) => (person.family || surname(person.name)) === family);
    if (members.length < 2) return;
    const rooming = ensureLocalRooming();
    const assignedCount = members.filter((person) =>
      rooming.assignments.some((assignment) => guestIds(assignment).includes(person.id))
    ).length;
    if (!assignedCount) {
      feedback(`${family} já está sem quarto.`);
      return;
    }
    const locked = new Set((rooming.lockedRooms || []).map(String));
    if (
      members.some((person) => {
        const assignment = rooming.assignments.find((item) => guestIds(item).includes(person.id));
        return assignment && locked.has(String(assignment.room));
      })
    ) {
      feedback("Há pessoa desta família em quarto travado. Destrave antes de separar.", true);
      return;
    }
    if (!window.confirm(`Separar ${family} em pessoas sem quarto para realocar?`)) return;
    members.forEach((person) => removeFromAssignments(person.id));
    refreshUnassigned();
    markDirty();
    renderAll();
    feedback(`${family} separada. Aloque cada pessoa no quarto desejado.`);
  };

  const chooseRoom = (rooms, used, size, accessible, preferredFloor) => {
    let candidates = rooms.filter((room) => !used.has(String(room.number)));
    if (!candidates.length) return null;
    if (accessible) {
      const accessibleRooms = candidates.filter((room) => /acess/i.test(room.type));
      if (!accessibleRooms.length) return null;
      candidates = accessibleRooms;
    } else {
      const normal = candidates.filter((room) => !/acess/i.test(room.type));
      if (normal.length) candidates = normal;
    }
    const exact = candidates
      .filter((room) => room.capacity >= size)
      .sort((a, b) => {
        const floorA = preferredFloor ? (a.floor === preferredFloor ? 0 : 1) : 0;
        const floorB = preferredFloor ? (b.floor === preferredFloor ? 0 : 1) : 0;
        return floorA - floorB || a.capacity - b.capacity || String(a.number).localeCompare(String(b.number));
      });
    return exact[0] || candidates.sort((a, b) => b.capacity - a.capacity)[0] || null;
  };

  const allocate = () => {
    const group = currentGroup();
    const rooms = groupRooms();
    if (!group || !rooms.length) {
      feedback("Defina o bloco de quartos antes de alocar.", true);
      return;
    }
    const rooming = ensureLocalRooming();
    const locked = new Set((rooming.lockedRooms || []).map(String));
    const assignments = rooming.assignments.filter((assignment) => locked.has(String(assignment.room)));
    const used = new Set(assignments.map((assignment) => String(assignment.room)));
    const assigned = new Set(assignments.flatMap((assignment) => guestIds(assignment)));
    const availableRooms = rooms.filter((room) => !locked.has(String(room.number)));
    const families = new Map();
    group.passengers
      .filter((person) => !assigned.has(person.id))
      .forEach((person) => {
        const family = person.family || surname(person.name);
        if (!families.has(family)) families.set(family, []);
        families.get(family).push(person);
      });
    const units = [...families.entries()]
      .map(([family, members]) => ({
        family,
        members: [...members].sort((a, b) => Number(isAccessible(b)) - Number(isAccessible(a))),
        accessible: members.some(isAccessible),
        children: members.some(isChild)
      }))
      .sort((a, b) => Number(b.accessible) - Number(a.accessible) || b.members.length - a.members.length);

    units.forEach((unit) => {
      let remaining = [...unit.members];
      let firstFloor = null;
      let accessiblePending = unit.accessible;
      let split = false;
      let differentFloor = false;
      while (remaining.length) {
        const targetSize = remaining.length > 3 ? Math.min(3, Math.ceil(remaining.length / 2)) : remaining.length;
        const room = chooseRoom(availableRooms, used, targetSize, accessiblePending, firstFloor);
        if (!room) {
          break;
        }
        const guests = remaining.splice(0, Math.min(room.capacity, targetSize));
        if (firstFloor === null) firstFloor = room.floor;
        if (room.floor !== firstFloor) differentFloor = true;
        if (guests.length < unit.members.length) split = true;
        if (guests.some(isAccessible)) accessiblePending = false;
        assignments.push({
          room: String(room.number),
          floor: room.floor,
          family: unit.family,
          guestIds: guests.map((person) => person.id),
          guests: guests.map((person) => person.name),
          reason:
            guests.length === unit.members.length
              ? /acess/i.test(room.type)
                ? "Quarto acessível para a família"
                : "Família mantida no mesmo quarto"
              : differentFloor
                ? "Família dividida entre andares"
                : "Família dividida em quartos no mesmo andar",
          split
        });
        used.add(String(room.number));
      }
      remaining.forEach((person) => {
        if (!assignments.some((assignment) => guestIds(assignment).includes(person.id))) {
          // fica sem quarto e entra no alerta abaixo
        }
      });
    });

    rooming.assignments = assignments.sort((a, b) => String(a.room).localeCompare(String(b.room)));
    refreshUnassigned();
    markDirty();
    renderAll();
    const count = rooming.unassigned.length;
    feedback(count ? `Alocação pronta com ${count} pessoa(s) sem quarto.` : "Alocação pronta. Revise e salve.", count > 0);
  };

  const groupMatches = (group, query) => {
    if (!query) return true;
    const text = normalize(`${group.name} ${group.city} ${group.contact} ${group.parish}`);
    return text.includes(normalize(query));
  };

  const renderStatus = () => {
    const group = currentGroup();
    if (!group) {
      $("#rm-group-name").textContent = "Nenhum grupo";
      $("#rm-group-meta").textContent = "Crie um grupo para começar.";
      $("#rm-version").textContent = "—";
      $("#rm-undo").disabled = true;
      return;
    }
    const rooming = ensureLocalRooming();
    $("#rm-group-name").textContent = group.name;
    $("#rm-group-meta").textContent = `${group.status} · ${group.pax || 0} previstos · ${group.passengers.length} na lista · ${group.roomNumbers?.length || 0} quartos no bloco`;
    $("#rm-version").textContent = `versão ${rooming.version || 0}`;
    const governance = $("#rm-governance-link");
    if (governance) {
      governance.href = `pms.html?tenant=${encodeURIComponent(state.tenant.slug)}&panel=housekeeping&groupId=${encodeURIComponent(
        group.id
      )}`;
    }
    $("#rm-undo").disabled = !(group.roomingHistory || []).length;
    $("#rm-dirty").hidden = !state.dirty;
  };

  const renderGroups = () => {
    const query = $("#rm-group-search")?.value || "";
    const list = groups().filter((group) => groupMatches(group, query));
    $("#rm-groups").innerHTML =
      list
        .map(
          (group) => `<article class="rm-group${group.id === state.groupId ? " is-active" : ""}">
            <div class="rm-group__top"><h2>${escapeHTML(group.name)}</h2><span>${escapeHTML(group.status)}</span></div>
            <p>${escapeHTML(group.city || "Cidade a confirmar")} · ${escapeHTML(group.contact || "Sem contato")} · ${escapeHTML(
              group.checkin || ""
            )} a ${escapeHTML(group.checkout || "")}</p>
            <div class="rm-group__stats"><span><b>${group.pax || 0}</b> previstos</span><span><b>${
              group.passengers.length
            }</b> na lista</span><span><b>${group.roomNumbers?.length || 0}</b> quartos</span></div>
            <div class="rm-group__actions">
              <button class="pms-btn pms-btn--primary" type="button" data-select-group="${escapeHTML(group.id)}">Abrir</button>
              <button class="pms-btn" type="button" data-edit-group="${escapeHTML(group.id)}">Editar</button>
              <button class="pms-btn" type="button" data-duplicate-group="${escapeHTML(group.id)}">Duplicar</button>
              <button class="pms-btn" type="button" data-archive-group="${escapeHTML(group.id)}">Arquivar</button>
            </div>
          </article>`
        )
        .join("") || `<p class="rm-empty">Nenhum grupo encontrado. Crie o primeiro grupo.</p>`;
  };

  const filteredPeople = () => {
    const group = currentGroup();
    if (!group) return [];
    const filter = $("#rm-filter")?.value || "all";
    const family = $("#rm-family-filter")?.value || "";
    const rooming = ensureLocalRooming();
    const assigned = new Set(rooming.assignments.flatMap((assignment) => guestIds(assignment)));
    return group.passengers.filter((person) => {
      if (family && (person.family || surname(person.name)) !== family) return false;
      if (filter === "unassigned") return !assigned.has(person.id);
      if (filter === "accessible") return isAccessible(person);
      return true;
    });
  };

  const roomOptions = (selected) => {
    const group = currentGroup();
    const options = [`<option value="">Sem quarto</option>`];
    const floors = new Map();
    groupRooms().forEach((room) => {
      if (!floors.has(room.floor)) floors.set(room.floor, []);
      floors.get(room.floor).push(room);
    });
    [...floors.entries()]
      .sort((a, b) => a[0] - b[0])
      .forEach(([floor, rooms]) => {
        options.push(`<optgroup label="${floor}º andar">`);
        rooms.forEach((room) => {
          options.push(
            `<option value="${escapeHTML(room.number)}"${String(selected) === String(room.number) ? " selected" : ""}>${escapeHTML(
              room.number
            )} · ${escapeHTML(room.type)} · ${room.capacity} lugares</option>`
          );
        });
        options.push("</optgroup>");
      });
    return options.join("");
  };

  const renderPeople = () => {
    const group = currentGroup();
    const rooming = ensureLocalRooming();
    const people = filteredPeople();
    const peopleHost = $("#rm-people");
    const peopleWrap = peopleHost.closest(".rm-table-wrap");
    const peopleScroll = peopleWrap?.scrollTop || 0;
    peopleHost.innerHTML =
      people
        .map((person) => {
          const assignment = rooming.assignments.find((item) => guestIds(item).includes(person.id));
          const assignedRoom = assignment?.room || "";
          return `<tr data-person-row="${escapeHTML(person.id)}" draggable="true" class="${
            state.selectedPersonId === person.id ? "is-selected" : ""
          }">
            <td data-label="Pessoa"><strong>${escapeHTML(person.name)}</strong><small>${escapeHTML(person.phone || person.doc || "")}</small></td>
            <td data-label="Família">${escapeHTML(person.family || surname(person.name))}</td>
            <td data-label="Tipo">${escapeHTML(person.type)}${person.age ? ` · ${escapeHTML(String(person.age))}` : ""}</td>
            <td data-label="Necessidade">${person.need ? `<span class="rm-chip">${escapeHTML(person.need)}</span>` : "—"}</td>
            <td data-label="Quarto"><select class="select" data-assign="${escapeHTML(person.id)}" aria-label="Quarto de ${escapeHTML(
              person.name
            )}">${roomOptions(assignedRoom)}</select></td>
            <td data-label="Status">${escapeHTML(person.status || "Pendente")}${assignment?.split ? `<small>dividido</small>` : ""}</td>
            <td data-label="Ações"><div class="rm-person-actions"><button type="button" data-select-person="${escapeHTML(
              person.id
            )}">Selecionar</button><button type="button" data-swap-person="${escapeHTML(
              person.id
            )}">Trocar</button><button type="button" data-edit-person="${escapeHTML(
              person.id
            )}">Editar</button><button class="is-danger" type="button" data-remove-person="${escapeHTML(
              person.id
            )}">Remover</button></div></td>
          </tr>`;
        })
        .join("") || `<tr><td colspan="7" class="rm-empty">Nenhuma pessoa neste filtro.</td></tr>`;
    if (peopleWrap) peopleWrap.scrollTop = peopleScroll;
    $("#rm-person-count").textContent = `${people.length} de ${group?.passengers.length || 0} pessoas na lista.`;
    $$("[data-person-row]").forEach((row) => {
      row.addEventListener("dragstart", (event) => {
        state.dragPersonId = row.dataset.personRow;
        event.dataTransfer.setData("text/plain", row.dataset.personRow);
      });
      row.addEventListener("dragend", () => {
        state.dragPersonId = null;
      });
    });
    $$("[data-assign]").forEach((select) =>
      select.addEventListener("change", () => {
        if (select.value) {
          if (!moveLocal(select.dataset.assign, select.value)) renderAll();
        } else {
          unassignLocal(select.dataset.assign);
          renderAll();
        }
      })
    );
    renderSummary();
    renderRoomDock();
  };

  const renderRoomDock = () => {
    const dock = $("#rm-room-dock");
    const selected = passengerById(state.selectedPersonId);
    if (!selected || state.tab !== "people") {
      dock.hidden = true;
      return;
    }
    const rooming = ensureLocalRooming();
    const rooms = groupRooms().filter((room) => {
      const assignment = rooming.assignments.find((item) => String(item.room) === String(room.number));
      return (assignment?.guestIds?.length || 0) < room.capacity;
    });
    dock.hidden = false;
    dock.innerHTML = `<span>Levar ${escapeHTML(selected.name)} para:</span><div class="rm-room-dock__list">${rooms
      .map(
        (room) =>
          `<button type="button" data-dock-room="${escapeHTML(room.number)}">${escapeHTML(room.number)}<small>${escapeHTML(
            room.type
          )} · ${(rooming.assignments.find((item) => String(item.room) === String(room.number))?.guestIds?.length || 0)}/${
            room.capacity
          }</small></button>`
      )
      .join("")}</div>`;
    $$("[data-dock-room]").forEach((button) => {
      button.addEventListener("dragover", (event) => event.preventDefault());
      button.addEventListener("drop", (event) => {
        event.preventDefault();
        const personId = event.dataTransfer.getData("text/plain") || state.dragPersonId;
        if (personId) moveLocal(personId, button.dataset.dockRoom);
      });
      button.addEventListener("click", () => {
        if (!state.selectedPersonId) return;
        moveLocal(state.selectedPersonId, button.dataset.dockRoom);
      });
    });
  };

  const renderSummary = () => {
    const group = currentGroup();
    const rooming = ensureLocalRooming();
    if (!group) {
      $("#rm-summary").innerHTML = "";
      $("#rm-unassigned-list").innerHTML = "";
      $("#rm-family-list").innerHTML = "";
      return;
    }
    const assigned = rooming.assignments.reduce((sum, assignment) => sum + guestIds(assignment).length, 0);
    const families = new Map();
    group.passengers.forEach((person) => {
      const family = person.family || surname(person.name);
      families.set(family, (families.get(family) || 0) + 1);
    });
    $("#rm-summary-tag").textContent = `${assigned}/${group.passengers.length}`;
    $("#rm-summary").innerHTML = `<div class="rm-summary__line"><span>Pessoas previstas</span><b>${group.pax || 0}</b></div><div class="rm-summary__line"><span>Pessoas na lista</span><b>${group.passengers.length}</b></div><div class="rm-summary__line"><span>Com quarto</span><b>${assigned}</b></div><div class="rm-summary__line"><span>Quartos no bloco</span><b>${group.roomNumbers?.length || 0}</b></div><div class="rm-summary__line"><span>Famílias</span><b>${families.size}</b></div>`;
    const unassigned = rooming.unassigned.map(passengerById).filter(Boolean);
    $("#rm-unassigned-count").textContent = unassigned.length;
    $("#rm-unassigned-list").innerHTML =
      unassigned
        .map(
          (person) => `<button type="button" data-select-person="${escapeHTML(person.id)}"><span>${escapeHTML(
            person.name
          )}</span><small>${escapeHTML(person.family || surname(person.name))}</small></button>`
        )
        .join("") || `<p class="rm-hint">Todos com quarto.</p>`;
    $("#rm-family-count").textContent = families.size;
    const audit = (rooming.audit || []).slice(-4).reverse();
    $("#rm-history-count").textContent = audit.length;
    $("#rm-history").innerHTML =
      audit
        .map(
          (entry) =>
            `<div class="rm-summary__line"><span>${escapeHTML(entry.action || "evento")}</span><b>${escapeHTML(
              entry.detail || ""
            )}</b></div>`
        )
        .join("") || `<p class="rm-hint">Nenhuma aplicação registrada.</p>`;
    $("#rm-family-list").innerHTML = [...families.entries()]
      .map(
        ([family, count]) =>
          `<div class="rm-family-row"><button type="button" data-family="${escapeHTML(
            family
          )}"><span>${escapeHTML(family)}</span><small>${count}</small></button><span class="rm-family-actions"><button type="button" data-merge-family="${escapeHTML(
            family
          )}">Juntar</button><button type="button" data-split-family="${escapeHTML(family)}">Separar</button></span></div>`
      )
      .join("");
    $$("[data-family]").forEach((button) =>
      button.addEventListener("click", () => {
        const select = $("#rm-family-filter");
        if (![...select.options].some((option) => option.value === button.dataset.family)) {
          select.insertAdjacentHTML("beforeend", `<option value="${escapeHTML(button.dataset.family)}">${escapeHTML(button.dataset.family)}</option>`);
        }
        select.value = button.dataset.family;
        renderPeople();
      })
    );
    const selected = passengerById(state.selectedPersonId);
    const banner = $("#rm-selected");
    banner.hidden = !selected;
    if (selected) {
      banner.innerHTML = `<span>Selecionado: <strong>${escapeHTML(selected.name)}</strong> · ${escapeHTML(
        selected.family || surname(selected.name)
      )}${state.swapSource ? " · escolha a segunda pessoa em Trocar" : ""}</span><button type="button" id="clear-selected">Limpar seleção</button>`;
      $("#clear-selected").addEventListener("click", () => {
        state.selectedPersonId = null;
        renderAll();
      });
    }
  };

  const renderRooms = () => {
    const group = currentGroup();
    const rooming = ensureLocalRooming();
    const rooms = groupRooms();
    const assigned = rooming.assignments.reduce((sum, assignment) => sum + guestIds(assignment).length, 0);
    $("#rm-block-count").textContent = `${group?.roomNumbers?.length || 0} quartos`;
    $("#rm-room-summary").textContent = `${assigned} pessoas com quarto · ${rooming.unassigned.length} sem quarto · ${rooming.assignments.length} quartos usados`;
    const byFloor = new Map();
    rooms.forEach((room) => {
      if (!byFloor.has(room.floor)) byFloor.set(room.floor, []);
      byFloor.get(room.floor).push(room);
    });
    $("#rm-floors").innerHTML =
      [...byFloor.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(
          ([floor, floorRooms]) => `<section class="rm-floor"><div class="rm-floor__head"><span>${floor}º andar</span><span>${
            floorRooms.length
          } quartos</span></div>${floorRooms
            .map((room) => {
              const assignment = assignmentFor(room.number);
              const people = guestIds(assignment).map(passengerById).filter(Boolean);
              const locked = (rooming.lockedRooms || []).map(String).includes(String(room.number));
              return `<article class="rm-room${people.length >= room.capacity ? " is-full" : ""}${!people.length ? " is-empty" : ""}${
                locked ? " is-locked" : ""
              }${/acess/i.test(room.type) ? " is-accessible" : ""}" data-room="${escapeHTML(room.number)}">
                <div class="rm-room__top"><strong>${escapeHTML(room.number)}</strong><span>${escapeHTML(room.type)} · ${
                  people.length
                }/${room.capacity}</span></div>
                <div class="rm-room__occupants">${
                  people.length
                    ? people
                        .map(
                          (person) => `<div class="rm-room__person"><span>${escapeHTML(person.name)}</span><small>${escapeHTML(
                            person.family || surname(person.name)
                          )}</small></div>`
                        )
                        .join("")
                    : `<span class="rm-room__empty">Livre no bloco</span>`
                }</div>
                <div class="rm-room__actions">
                  <button type="button" data-room-move="${escapeHTML(room.number)}">Mover selecionado</button>
                  <button type="button" class="${locked ? "is-active" : ""}" data-room-lock="${escapeHTML(room.number)}">${
                    locked ? "Travado" : "Travar"
                  }</button>
                </div>
              </article>`;
            })
            .join("")}</section>`
        )
        .join("") || `<p class="rm-empty">Nenhum quarto no bloco. Edite o bloco para começar.</p>`;
    $$("[data-room]").forEach((card) => {
      card.addEventListener("dragover", (event) => {
        event.preventDefault();
        card.classList.add("is-dropover");
      });
      card.addEventListener("dragleave", () => card.classList.remove("is-dropover"));
      card.addEventListener("drop", (event) => {
        event.preventDefault();
        card.classList.remove("is-dropover");
        const personId = event.dataTransfer.getData("text/plain");
        if (personId) moveLocal(personId, card.dataset.room);
      });
    });
    $$("[data-room-move]").forEach((button) =>
      button.addEventListener("click", () => {
        if (!state.selectedPersonId) {
          feedback("Selecione uma pessoa na aba Pessoas.", true);
          return;
        }
        moveLocal(state.selectedPersonId, button.dataset.roomMove);
      })
    );
    $$("[data-room-lock]").forEach((button) =>
      button.addEventListener("click", () => {
        const room = String(button.dataset.roomLock);
        const locked = new Set((rooming.lockedRooms || []).map(String));
        if (locked.has(room)) locked.delete(room);
        else locked.add(room);
        rooming.lockedRooms = [...locked];
        markDirty();
        renderAll();
      })
    );
  };

  const renderImportPreview = () => {
    const rows = state.importRows;
    const group = currentGroup();
    const known = new Set((group?.passengers || []).map((person) => normalize(person.name)));
    const seenRows = new Set();
    $("#rm-import-preview").innerHTML =
      rows
        .map((row, index) => {
          const key = normalize(row.name);
          const duplicate = known.has(key) || seenRows.has(key);
          seenRows.add(key);
          return `<tr><td data-label="Prévia"><strong>${escapeHTML(row.name)}</strong><small>linha ${index + 1}</small></td><td data-label="Família">${escapeHTML(
            row.family
          )}</td><td data-label="Tipo">${escapeHTML(row.type)}</td><td data-label="Necessidade">${escapeHTML(row.need || "—")}</td><td data-label="Aviso">${
            duplicate ? `<span class="rm-chip is-warn">Possível duplicata</span>` : "—"
          }<button type="button" class="rm-remove-row" data-import-remove="${index}">Remover</button></td></tr>`;
        })
        .join("") || `<tr><td colspan="5" class="rm-empty">Nenhuma lista lida.</td></tr>`;
    $("#rm-import-count").textContent = rows.length ? `${rows.length} pessoas na prévia` : "—";
    $("#rm-import-add").disabled = !rows.length;
    $("#rm-import-replace").disabled = !rows.length;
  };

  const renderAll = () => {
    const group = currentGroup();
    if (!group) {
      $("#rm-groups").innerHTML = `<p class="rm-empty">Nenhum grupo. Crie o primeiro grupo.</p>`;
      $("#rm-group-name").textContent = "Nenhum grupo";
      $("#rm-group-meta").textContent = "Crie um grupo para começar.";
      $("#rm-people").innerHTML = `<tr><td colspan="7" class="rm-empty">Nenhuma pessoa.</td></tr>`;
      $("#rm-floors").innerHTML = `<p class="rm-empty">Nenhum quarto.</p>`;
      $("#rm-summary").innerHTML = "";
      return;
    }
    if (!state.rooming || state.rooming.groupId !== group.id) {
      state.rooming = group.rooming ? JSON.parse(JSON.stringify(group.rooming)) : null;
      state.rooming = ensureLocalRooming();
      state.rooming.groupId = group.id;
    }
    refreshUnassigned();
    renderStatus();
    renderGroups();
    renderPeople();
    renderRooms();
    renderImportPreview();
    const familySelect = $("#rm-family-filter");
    const currentFamily = familySelect.value;
    const families = [...new Set(group.passengers.map((person) => person.family || surname(person.name)))].sort();
    familySelect.innerHTML = `<option value="">Todas</option>${families
      .map((family) => `<option value="${escapeHTML(family)}"${family === currentFamily ? " selected" : ""}>${escapeHTML(family)}</option>`)
      .join("")}`;
  };

  const parseRoomInput = (value) => {
    const rooms = new Set(
      String(value || "")
        .split(/[,\n]+/)
        .map((part) => part.trim())
        .filter(Boolean)
        .flatMap((part) => {
          const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
          if (!range) return [part];
          const start = Number(range[1]);
          const end = Number(range[2]);
          if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start > 80) return [];
          const width = range[1].length;
          return Array.from({ length: end - start + 1 }, (_, index) => String(start + index).padStart(width, "0"));
        })
    );
    return [...rooms].filter((number) => state.store.state.rooms.some((room) => String(room.number) === String(number)));
  };

  const confirmBlockLoss = (group, numbers) => {
    if (!group?.rooming) return true;
    const lost = group.rooming.assignments.filter((assignment) => !numbers.includes(String(assignment.room)));
    if (!lost.length) return true;
    return window.confirm(
      `O novo bloco remove ${lost.length} quarto(s) com hóspedes. As pessoas voltam para “Sem quarto”. Continuar?`
    );
  };

  const openGroupDialog = (group = null) => {
    const form = $("#group-form");
    form.reset();
    form.dataset.groupId = group?.id || "";
    $("#group-dialog-title").textContent = group ? "Editar grupo" : "Novo grupo";
    if (group) {
      ["name", "parish", "city", "contact", "contactPhone", "checkin", "checkout", "pax", "busCount", "status", "notes"].forEach(
        (key) => {
          if (form.elements[key]) form.elements[key].value = group[key] ?? "";
        }
      );
      form.elements.roomNumbers.value = (group.roomNumbers || []).join(", ");
    } else {
      form.elements.checkin.value = state.store.state.finance.today;
      form.elements.checkout.value = "2026-12-14";
      form.elements.status.value = "Programada";
    }
    $("#group-dialog").showModal();
    form.elements.name.focus();
  };

  const openPersonDialog = (person = null) => {
    const form = $("#person-form");
    form.reset();
    form.dataset.personId = person?.id || "";
    $("#person-dialog-title").textContent = person ? "Editar pessoa" : "Nova pessoa";
    const localAssignment = person
      ? state.rooming?.assignments.find((assignment) => guestIds(assignment).includes(person.id))
      : null;
    $("#person-room").innerHTML = roomOptions(localAssignment?.room || person?.room || "");
    if (person) {
      ["name", "family", "type", "age", "doc", "phone", "need", "status", "notes"].forEach((key) => {
        if (form.elements[key]) form.elements[key].value = person[key] ?? "";
      });
      form.elements.room.value = localAssignment?.room || person.room || "";
    } else {
      form.elements.family.value = "";
      form.elements.status.value = "Pendente";
      form.elements.room.value = "";
    }
    $("#person-dialog").showModal();
    form.elements.name.focus();
  };

  const saveRooming = () => {
    const group = currentGroup();
    const rooming = ensureLocalRooming();
    if (!group || !rooming) return;
    refreshUnassigned();
    if (rooming.unassigned.length) {
      const ok = window.confirm(
        `${rooming.unassigned.length} pessoa(s) estão sem quarto. Salvar mesmo assim e manter essas pessoas no balde sem quarto?`
      );
      if (!ok) return;
    }
    const payload = JSON.parse(JSON.stringify(rooming));
    delete payload.groupId;
    const result = state.store.saveRooming(group.id, payload);
    if (!result) {
      feedback("Não foi possível salvar o rooming.", true);
      return;
    }
    state.dirty = false;
    state.rooming = JSON.parse(JSON.stringify(result.rooming));
    state.rooming.groupId = group.id;
    renderAll();
    feedback("Rooming salvo. O Guia do hóspede e o grupo foram atualizados.");
    toast("Rooming salvo.");
  };

  const setupFile = () => {
    const input = $("#rm-file");
    const drop = $("#rm-drop");
    const handle = async (file) => {
      if (!file) return;
      setStatus(`Lendo ${file.name}…`);
      try {
        const text = await readFile(file);
        state.importRows = parseText(text);
        renderImportPreview();
        const review = /\.(png|jpe?g)$/i.test(file.name) ? " Confira a coluna de família: o OCR pode juntar colunas." : "";
        setStatus(`${file.name}: ${state.importRows.length} pessoas lidas.${review}`);
      } catch (error) {
        state.importRows = [];
        renderImportPreview();
        setStatus(`Não foi possível ler ${file.name}. ${error.message || ""} Cole a lista ao lado.`, true);
      }
    };
    input.addEventListener("change", () => handle(input.files?.[0]));
    drop.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      input.click();
    });
    ["dragenter", "dragover"].forEach((event) =>
      drop.addEventListener(event, (e) => {
        e.preventDefault();
        drop.classList.add("is-over");
      })
    );
    ["dragleave", "drop"].forEach((event) =>
      drop.addEventListener(event, (e) => {
        e.preventDefault();
        drop.classList.remove("is-over");
      })
    );
    drop.addEventListener("drop", (e) => handle(e.dataTransfer?.files?.[0]));
  };

  const setup = () => {
    $$("[data-rm-tab]").forEach((button) => {
      button.tabIndex = button.dataset.rmTab === state.tab ? 0 : -1;
      button.addEventListener("click", () => setTab(button.dataset.rmTab));
    });
    $(".rm-tabs").addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const tabs = $$("[data-rm-tab]");
      const index = tabs.indexOf(document.activeElement);
      if (index === -1) return;
      event.preventDefault();
      const next =
        event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      setTab(tabs[next].dataset.rmTab);
      tabs[next].focus();
    });

    $("#new-group").addEventListener("click", () => openGroupDialog());
    $("#add-person").addEventListener("click", () => {
      if (!currentGroup()) {
        feedback("Crie um grupo antes de adicionar pessoas.", true);
        return;
      }
      openPersonDialog();
    });
    $("#rm-save").addEventListener("click", saveRooming);
    $("#rm-undo").addEventListener("click", () => {
      const group = currentGroup();
      if (!group) return;
      if (!window.confirm("Desfazer a última aplicação de rooming?")) return;
      state.store.undoRooming(group.id);
      state.rooming = group.rooming ? JSON.parse(JSON.stringify(group.rooming)) : null;
      state.rooming = ensureLocalRooming();
      state.rooming.groupId = group.id;
      state.dirty = false;
      renderAll();
      feedback("Última aplicação desfeita.");
    });
    $("#rm-group-search").addEventListener("input", renderGroups);
    $("#rm-filter").addEventListener("change", renderPeople);
    $("#rm-family-filter").addEventListener("change", renderPeople);
    $("#rm-allocate").addEventListener("click", allocate);
    $("#rm-reoptimize").addEventListener("click", () => {
      const rooming = ensureLocalRooming();
      if (!rooming.assignments.length) {
        allocate();
        return;
      }
      if (!window.confirm("Reotimizar mantém os quartos travados e recalcula os demais. Continuar?")) return;
      rooming.assignments = rooming.assignments.filter((assignment) => rooming.lockedRooms.map(String).includes(String(assignment.room)));
      allocate();
    });
    $("#rm-edit-block").addEventListener("click", () => {
      const group = currentGroup();
      if (!group) return;
      const form = $("#block-form");
      form.elements.roomNumbers.value = (group.roomNumbers || []).join(", ");
      $("#block-dialog").showModal();
    });
    $("#rm-export").addEventListener("click", () => {
      const group = currentGroup();
      if (!group) return;
      const rows = [["Nome", "Família", "Tipo", "Idade", "Necessidade", "Quarto", "Status"]];
      const rooming = ensureLocalRooming();
      const cell = (value) => {
        let text = String(value || "");
        if (/^\s*[=+\-@\t\r]/.test(text)) text = `'${text}`;
        return `"${text.replace(/"/g, '""')}"`;
      };
      group.passengers.forEach((person) => {
        const assignment = rooming.assignments.find((item) => guestIds(item).includes(person.id));
        rows.push([person.name, person.family, person.type, person.age, person.need, assignment?.room || "", person.status]);
      });
      const text = rows.map((row) => row.map(cell).join(";")).join("\r\n");
      const blob = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `rooming-${group.id}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      feedback("Lista exportada em CSV.");
    });
    $("#toggle-import").addEventListener("click", () => {
      const panel = $("#rm-import-panel");
      panel.hidden = !panel.hidden;
      if (!panel.hidden) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    $("#close-import").addEventListener("click", () => {
      $("#rm-import-panel").hidden = true;
    });
    $("#rm-parse").addEventListener("click", () => {
      state.importRows = parseText($("#rm-paste").value);
      renderImportPreview();
      setStatus(state.importRows.length ? `${state.importRows.length} pessoas lidas.` : "Nenhuma pessoa encontrada.", !state.importRows.length);
    });
    $("#rm-sample").addEventListener("click", () => {
      $("#rm-paste").value = SAMPLE;
      state.importRows = parseText(SAMPLE);
      renderImportPreview();
      setStatus(`${state.importRows.length} pessoas lidas no exemplo.`);
    });
    $("#rm-download").addEventListener("click", () => {
      const blob = new Blob([SAMPLE], { type: "text/csv;charset=utf-8" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "rooming-modelo.csv";
      link.click();
      URL.revokeObjectURL(link.href);
    });
    $("#rm-import-add").addEventListener("click", () => {
      const group = currentGroup();
      if (!group || !state.importRows.length) return;
      state.store.addPassengers(group.id, state.importRows, false);
      state.importRows = [];
      state.rooming = null;
      state.rooming = ensureLocalRooming();
      state.rooming.groupId = group.id;
      renderAll();
      toast("Pessoas adicionadas à lista.");
    });
    $("#rm-import-replace").addEventListener("click", () => {
      const group = currentGroup();
      if (!group || !state.importRows.length) return;
      if (!window.confirm("Substituir a lista atual? Os quartos atuais serão limpos.")) return;
      state.store.addPassengers(group.id, state.importRows, true);
      state.importRows = [];
      state.rooming = null;
      state.rooming = ensureLocalRooming();
      state.rooming.groupId = group.id;
      renderAll();
      toast("Lista substituída.");
    });
    $$("[data-close-group]").forEach((button) => button.addEventListener("click", () => $("#group-dialog").close()));
    $$("[data-close-person]").forEach((button) => button.addEventListener("click", () => $("#person-dialog").close()));
    $$("[data-close-block]").forEach((button) => button.addEventListener("click", () => $("#block-dialog").close()));

    $("#group-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      if (data.checkout && data.checkin && new Date(data.checkout) <= new Date(data.checkin)) {
        feedback("O check-out precisa ser depois do check-in.", true);
        return;
      }
      data.roomNumbers = parseRoomInput(data.roomNumbers);
      data.rooms = data.roomNumbers.length;
      const id = form.dataset.groupId;
      if (id && !confirmBlockLoss(groups().find((item) => item.id === id), data.roomNumbers)) return;
      const group = id ? state.store.updateGroup(id, data) : state.store.createGroup(data);
      if (!group) return;
      state.groupId = group.id;
      state.rooming = null;
      state.rooming = ensureLocalRooming();
      state.rooming.groupId = group.id;
      form.closest("dialog").close();
      renderAll();
      toast(id ? "Grupo atualizado." : "Grupo criado.");
    });
    $("#person-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      const id = form.dataset.personId;
      const group = currentGroup();
      if (!group) return;
      const person = id ? state.store.updatePassenger(group.id, id, data) : state.store.addPassenger(group.id, data);
      if (!person) return;
      if (person.error) {
        feedback(person.error, true);
        return;
      }
      if (data.room) moveLocal(person.id, data.room, true);
      form.closest("dialog").close();
      renderAll();
      toast(id ? "Pessoa atualizada." : "Pessoa adicionada.");
    });
    $("#block-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const group = currentGroup();
      if (!group) return;
      const data = Object.fromEntries(new FormData(event.currentTarget).entries());
      const numbers = parseRoomInput(data.roomNumbers);
      if (!confirmBlockLoss(group, numbers)) return;
      state.store.updateRoomBlock(group.id, numbers);
      state.rooming = null;
      state.rooming = ensureLocalRooming();
      state.rooming.groupId = group.id;
      event.currentTarget.closest("dialog").close();
      renderAll();
      toast("Bloco atualizado.");
    });
    setupFile();

    document.addEventListener("click", (event) => {
      const selectGroup = event.target.closest("[data-select-group]");
      const editGroup = event.target.closest("[data-edit-group]");
      const duplicateGroup = event.target.closest("[data-duplicate-group]");
      const archiveGroup = event.target.closest("[data-archive-group]");
      const editPerson = event.target.closest("[data-edit-person]");
      const removePerson = event.target.closest("[data-remove-person]");
      const selectPerson = event.target.closest("[data-select-person]");
      const swapPerson = event.target.closest("[data-swap-person]");
      const importRemove = event.target.closest("[data-import-remove]");
      const mergeFamilyButton = event.target.closest("[data-merge-family]");
      const splitFamilyButton = event.target.closest("[data-split-family]");
      if (selectGroup) {
        if (state.dirty && !window.confirm("Há alterações de rooming não salvas. Trocar de grupo e descartar?")) return;
        state.groupId = selectGroup.dataset.selectGroup;
        state.rooming = null;
        state.selectedPersonId = null;
        state.swapSource = null;
        state.dirty = false;
        $("#rm-filter").value = "all";
        $("#rm-family-filter").value = "";
        setTab("people");
        return;
      }
      if (editGroup) {
        openGroupDialog(groups().find((group) => group.id === editGroup.dataset.editGroup));
        return;
      }
      if (duplicateGroup) {
        const copy = state.store.duplicateGroup(duplicateGroup.dataset.duplicateGroup);
        if (copy) {
          state.groupId = copy.id;
          state.rooming = null;
          renderAll();
          toast("Grupo duplicado.");
        }
        return;
      }
      if (archiveGroup) {
        const group = groups().find((item) => item.id === archiveGroup.dataset.archiveGroup);
        if (!group || !window.confirm(`Arquivar ${group.name}?`)) return;
        state.store.archiveGroup(group.id);
        state.groupId = null;
        state.rooming = null;
        renderAll();
        toast("Grupo arquivado.");
        return;
      }
      if (editPerson) {
        openPersonDialog(passengerById(editPerson.dataset.editPerson));
        return;
      }
      if (removePerson) {
        const person = passengerById(removePerson.dataset.removePerson);
        if (!person || !window.confirm(`Remover ${person.name} da lista?`)) return;
        state.store.removePassenger(currentGroup().id, person.id);
        removeFromAssignments(person.id);
        refreshUnassigned();
        renderAll();
        toast("Pessoa removida.");
        return;
      }
      if (selectPerson) {
        state.selectedPersonId = state.selectedPersonId === selectPerson.dataset.selectPerson ? null : selectPerson.dataset.selectPerson;
        renderAll();
        return;
      }
      if (swapPerson) {
        const id = swapPerson.dataset.swapPerson;
        if (!state.swapSource) {
          state.swapSource = id;
          state.selectedPersonId = id;
          feedback("Selecione a segunda pessoa em Trocar para concluir a troca.");
          renderAll();
          return;
        }
        if (state.swapSource === id) {
          state.swapSource = null;
          feedback("Troca cancelada.");
          renderAll();
          return;
        }
        swapLocal(state.swapSource, id);
        return;
      }
      if (importRemove) {
        state.importRows.splice(Number(importRemove.dataset.importRemove), 1);
        renderImportPreview();
        return;
      }
      if (mergeFamilyButton) {
        mergeFamily(mergeFamilyButton.dataset.mergeFamily);
        return;
      }
      if (splitFamilyButton) {
        splitFamily(splitFamilyButton.dataset.splitFamily);
        return;
      }
    });
  };

  window.addEventListener("beforeunload", (event) => {
    if (!state.dirty) return;
    event.preventDefault();
    event.returnValue = "";
  });

  ready.then(({ tenant }) => {
    if (window.Hospede.requireConsagrado(tenant, "Rooming list")) return;
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    const requestedGroup = new URLSearchParams(location.search).get("groupId");
    if (requestedGroup && groups().some((group) => group.id === requestedGroup)) {
      state.groupId = requestedGroup;
    } else {
      try {
        const stored = sessionStorage.getItem("hospede:rooming:group");
        if (stored && groups().some((group) => group.id === stored)) state.groupId = stored;
      } catch (_error) {
        /* modo privado */
      }
    }
    state.groupId = currentGroup()?.id || null;
    setup();
    renderAll();
    if (!groups().length) setTab("groups");
    state.store.subscribe(() => {
      renderAll();
      try {
        if (state.groupId) sessionStorage.setItem("hospede:rooming:group", state.groupId);
      } catch (_error) {
        /* modo privado */
      }
    });
    state.store.onStorage();
  });
})();
