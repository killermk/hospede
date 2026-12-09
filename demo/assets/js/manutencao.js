/* Manutenção do Consagrado: chamados, orçamentos, compras e portal do fornecedor. */

(function () {
  "use strict";

  const { ready, escapeHTML, formatBRL, $, $$, toast, params } = window.Hospede;

  const state = {
    store: null,
    tenant: null,
    view: params.get("view") || "manutencao",
    filter: "all",
    selected: params.get("ticket") || null,
    supplierId: params.get("supplier") || "casa-brasil",
    catalogQuery: "",
    quoteRows: [],
    scanStream: null,
    scanDetector: null,
    scanTimer: null
  };

  const STATUS = {
    open: "Aberto",
    quote: "Orçamento",
    "quote-received": "Orçamento recebido",
    approved: "Aprovado",
    "in-progress": "Em execução",
    done: "Concluído"
  };

  const tickets = () =>
    state.store.state.engineering.tickets.filter(
      (ticket) => !ticket.type || ticket.type === "manutencao"
    );
  const quotes = () => state.store.state.engineering.quotes;
  const orders = () => state.store.state.engineering.purchaseOrders;
  const suppliers = () => state.store.state.engineering.suppliers;

  const ticketById = (id) => tickets().find((ticket) => ticket.id === id);
  const selectedTicket = () => ticketById(state.selected) || tickets()[0] || null;
  const quotesFor = (ticketId) => quotes().filter((quote) => quote.ticketId === ticketId);
  const ordersFor = (ticketId) => orders().filter((order) => order.ticketId === ticketId);
  const supplierById = (id) => suppliers().find((supplier) => supplier.id === id);

  const statusChip = (status) => `<span class="ticket-status">${escapeHTML(STATUS[status] || status)}</span>`;
  const orderStatusLabel = (status) => ({ pending: "Pendente", delivered: "Entregue", approved: "Aprovada" }[status] || status);
  const quoteStatusLabel = (status) => ({ requested: "Solicitado", received: "Aguardando aprovação", approved: "Aprovado", rejected: "Não escolhido" }[status] || status);

  const renderStats = () => {
    const open = tickets().filter((ticket) => !["done"].includes(ticket.status)).length;
    const critical = tickets().filter((ticket) => ticket.priority === "crítica" && ticket.status !== "done").length;
    const eng = state.store.state.engineering;
    if (state.view !== "diretoria") {
      $("#eng-stats").classList.add("is-restricted");
      $("#eng-stats").innerHTML = [
        ["Chamados abertos", open, "em manutenção"],
        ["Prioridade crítica", critical, "exigem ação imediata"]
      ]
        .map(
          ([label, value, detail], index) =>
            `<div class="eng-stat${index === 1 && critical ? " is-alert" : ""}"><strong>${value}</strong><span>${label}</span><small>${detail}</small></div>`
        )
        .join("");
      return;
    }
    $("#eng-stats").classList.remove("is-restricted");
    $("#eng-stats").innerHTML = [
      ["Orçamento do mês", formatBRL(eng.budget), "FC Engenharia"],
      ["Comprometido", formatBRL(eng.committed), "ordens aprovadas"],
      ["Aguardando aprovação", formatBRL(eng.pending), "orçamentos recebidos"],
      ["Chamados abertos", open, "em manutenção"],
      ["Críticos", critical, "prioridade máxima"]
    ]
      .map(
        ([label, value, detail], index) =>
          `<div class="eng-stat${index === 4 && critical ? " is-alert" : ""}"><strong>${value}</strong><span>${label}</span><small>${detail}</small></div>`
      )
      .join("");
  };

  const renderFilters = () => {
    const filters = [
      ["all", "Todos"],
      ["open", "Abertos"],
      ["quote", "Em orçamento"],
      ["quote-received", "Recebidos"],
      ["approved", "Aprovados"],
      ["in-progress", "Em execução"],
      ["done", "Concluídos"]
    ];
    $("#eng-filters").innerHTML = filters
      .map(
        ([value, label]) =>
          `<button class="room-filter" type="button" data-ticket-filter="${value}" aria-pressed="${
            state.filter === value
          }">${label}</button>`
      )
      .join("");
    $$("[data-ticket-filter]").forEach((button) =>
      button.addEventListener("click", () => {
        state.filter = button.dataset.ticketFilter;
        renderTickets();
      })
    );
  };

  const renderTickets = () => {
    const list = tickets().filter((ticket) => state.filter === "all" || ticket.status === state.filter);
    $("#ticket-count").textContent = `${list.length} chamados`;
    $("#ticket-list").innerHTML = list
      .map((ticket) => {
        const supplier = ticket.supplierId ? supplierById(ticket.supplierId) : null;
        return `<button class="ticket-row${state.selected === ticket.id ? " is-selected" : ""}" type="button" data-ticket="${escapeHTML(ticket.id)}">
          <span class="ticket-row__code">${escapeHTML(ticket.id)}</span>
          <span><strong>${escapeHTML(ticket.title)}</strong><small>${escapeHTML(ticket.area)} · ${escapeHTML(
            ticket.source
          )}${supplier ? ` · ${escapeHTML(supplier.name)}` : ""}${ticket.budgetRequired === false ? " · execução direta" : ""}</small></span>
          <span class="ticket-row__side"><span class="ticket-priority" data-priority="${escapeHTML(
            ticket.priority
          )}">${escapeHTML(ticket.priority)}</span>${statusChip(ticket.status)}${
            state.view === "diretoria" && ticket.cost ? `<small>${formatBRL(ticket.cost)}</small>` : ""
          }</span>
        </button>`;
      })
      .join("") || `<p class="eng-hint">Nenhum chamado neste filtro.</p>`;
    $$("[data-ticket]").forEach((button) =>
      button.addEventListener("click", () => {
        state.selected = button.dataset.ticket;
        renderTickets();
        renderDetail();
      })
    );
  };

  const quoteCard = (quote, ticket) => {
    const approved = quote.status === "approved";
    return `<div class="quote-card${approved ? " is-approved" : ""}">
      <div class="quote-card__top"><div><strong>${escapeHTML(quote.supplier)}</strong><small>${escapeHTML(
        quote.leadTime || "prazo a confirmar"
      )} · validade ${escapeHTML(quote.validUntil || "—")}</small></div><span class="quote-card__total">${formatBRL(
      quote.total
    )}</span></div>
      ${
        quote.items.length
          ? `<div class="quote-card__items">${quote.items
              .map(
                (item) =>
                  `<div class="quote-card__item"><span>${escapeHTML(item.label)} · ${item.qty}x</span><span>${formatBRL(
                    item.unit * item.qty
                  )}</span></div>`
              )
              .join("")}</div>
            <div class="quote-card__terms"><span>Frete ${formatBRL(
              quote.freight || 0
            )}</span><span>Desconto ${formatBRL(quote.discount || 0)}</span><span>Pagamento ${escapeHTML(
              quote.paymentTerms || "a combinar"
            )}</span><span>Entrega ${escapeHTML(quote.delivery || "-")}</span><span>Garantia ${escapeHTML(
              quote.warranty || "-"
            )}</span></div>`
          : `<p class="eng-hint">Orçamento solicitado. Aguardando retorno do fornecedor.</p>`
      }
      <div class="quote-card__actions">
        ${
          quote.status === "received" && state.view === "diretoria"
            ? `<button class="pms-btn pms-btn--primary" type="button" data-approve="${escapeHTML(
                quote.id
              )}">Aprovar compra</button>`
            : quote.status === "received"
              ? `<span class="small">Aprovação da diretoria</span>`
              : `<span class="small">${approved ? "Compra aprovada" : escapeHTML(quoteStatusLabel(quote.status))}</span>`
        }
      </div>
    </div>`;
  };

  const renderDetail = () => {
    const ticket = selectedTicket();
    if (!ticket) {
      $("#ticket-detail").innerHTML = `<p class="eng-hint">Selecione um chamado.</p>`;
      $("#detail-code").textContent = "—";
      return;
    }
    $("#detail-code").textContent = ticket.id;
    const ticketQuotes = quotesFor(ticket.id);
    const ticketOrders = ordersFor(ticket.id);
    const direct = ticket.budgetRequired === false;
    const canRequestQuote =
      !direct && !ticketOrders.length && !["approved", "in-progress", "done"].includes(ticket.status);
    const supplierOptions = suppliers()
      .map(
        (supplier) =>
          `<option value="${escapeHTML(supplier.id)}"${supplier.id === ticket.supplierId ? " selected" : ""}>${escapeHTML(
            supplier.name
          )}</option>`
      )
      .join("");
    $("#ticket-detail").innerHTML = `<div class="ticket-detail">
      <h3>${escapeHTML(ticket.title)}</h3>
      <p class="eng-hint">${escapeHTML(ticket.description)}</p>
      <div class="ticket-meta">
        <div><span>Área</span><span>${escapeHTML(ticket.area)}</span></div>
        <div><span>Prioridade</span><span>${escapeHTML(ticket.priority)}</span></div>
        <div><span>SLA</span><span>${escapeHTML(ticket.sla)}</span></div>
        <div><span>Aberto por</span><span>${escapeHTML(ticket.openedBy)}</span></div>
        <div><span>Origem</span><span>${escapeHTML(ticket.source)}</span></div>
        <div><span>Status</span><span>${escapeHTML(STATUS[ticket.status] || ticket.status)}</span></div>
      </div>
      ${
        state.view === "diretoria"
          ? `<div class="quote-block"><h4>Orçamentos e compras</h4>
              ${direct ? `<p class="eng-hint">Execução direta solicitada pela recepção. Sem orçamento e sem ordem de compra.</p>` : ""}
              ${ticketQuotes.map((quote) => quoteCard(quote, ticket)).join("") || `<p class="eng-hint">Nenhum orçamento solicitado.</p>`}
              ${
                canRequestQuote
                  ? `<div class="eng-form-grid" style="margin-top:0.55rem;">
                <div class="field"><label for="quote-supplier">Pedir orçamento a</label><select class="select" id="quote-supplier">${supplierOptions}</select></div>
                <div class="field"><label>&nbsp;</label><button class="pms-btn" type="button" id="request-quote">Solicitar</button></div>
              </div>`
                  : ""
              }
            </div>
            ${
              ticketOrders.length
                ? `<div class="quote-block"><h4>Compras</h4>${ticketOrders
                    .map(
                      (order) =>
                        `<div class="po-row"><span class="po-row__code">${escapeHTML(order.id)}</span><span><strong>${escapeHTML(
                          order.supplier
                        )}</strong><small>${formatBRL(order.total)} · entrega ${escapeHTML(order.delivery || "—")}</small></span><span class="small">${escapeHTML(
                          orderStatusLabel(order.status)
                        )}</span><span class="pms-row__actions">${
                          order.status === "pending"
                            ? `<button class="pms-btn" type="button" data-deliver="${escapeHTML(order.id)}">Marcar entrega</button>`
                            : `<button class="pms-btn pms-btn--primary" type="button" data-complete="${escapeHTML(
                                ticket.id
                              )}">Concluir reparo</button>`
                        }</span></div>`
                    )
                    .join("")}</div>`
                : ""
            }`
          : `<div class="quote-block"><h4>Financeiro</h4><p class="eng-hint">${direct ? "Execução direta solicitada pela recepção. Sem orçamento e sem ordem de compra." : "Orçamentos, valores e compras ficam na diretoria. A manutenção vê apenas o chamado, a prioridade, o SLA e a execução."}</p>${
              ["approved", "in-progress"].includes(ticket.status)
                ? `<button class="pms-btn pms-btn--primary" type="button" data-complete="${escapeHTML(
                    ticket.id
                  )}">Concluir reparo</button>`
                : ""
            }</div>`
      }
    </div>`;
    $("#request-quote")?.addEventListener("click", () => {
      const supplierId = $("#quote-supplier").value;
      const result = state.store.requestQuote(ticket.id, supplierId);
      if (!result) {
        toast("Não foi possível solicitar: o chamado já tem compra ou orçamento fechado.");
        return;
      }
      renderAll();
      toast(
        result.status === "requested"
          ? `Orçamento solicitado a ${supplierById(supplierId)?.name || "fornecedor"}.`
          : "Este fornecedor já tem orçamento registrado neste chamado."
      );
    });
    $$("[data-approve]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.approveQuote(button.dataset.approve);
        renderAll();
        toast("Compra aprovada pela diretoria. Ordem de compra criada.");
      })
    );
    $$("[data-deliver]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.markDelivered(button.dataset.deliver);
        renderAll();
        toast("Material marcado como entregue.");
      })
    );
    $$("[data-complete]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.completeTicket(button.dataset.complete);
        renderAll();
        toast("Reparo concluído. O quarto voltou a ficar disponível.");
      })
    );
  };

  const renderOrders = () => {
    $("#po-count").textContent = `${orders().length} ordens`;
    $("#purchase-orders").innerHTML =
      orders()
        .map(
          (order) =>
            `<div class="po-row"><span class="po-row__code">${escapeHTML(order.id)}</span><span><strong>${escapeHTML(
              order.supplier
            )}</strong><small>${escapeHTML(order.ticketId)} · ${formatBRL(order.total)} · ${escapeHTML(
              order.delivery || ""
            )}</small></span><span class="ticket-status">${escapeHTML(orderStatusLabel(order.status))}</span><span class="pms-row__actions">${
              order.status === "pending"
                ? `<button class="pms-btn" type="button" data-deliver="${escapeHTML(order.id)}">Entregar</button>`
                : `<button class="pms-btn" type="button" data-open-ticket="${escapeHTML(order.ticketId)}">Abrir</button>`
            }</span></div>`
        )
        .join("") || `<p class="eng-hint">Nenhuma ordem de compra.</p>`;
    $$("[data-deliver]").forEach((button) =>
      button.addEventListener("click", () => {
        state.store.markDelivered(button.dataset.deliver);
        renderAll();
        toast("Material marcado como entregue.");
      })
    );
    $$("[data-open-ticket]").forEach((button) =>
      button.addEventListener("click", () => {
        state.selected = button.dataset.openTicket;
        renderAll();
      })
    );
  };

  const openEngSupplierDialog = (supplier = null) => {
    const form = $("#eng-supplier-form");
    form.reset();
    form.dataset.supplierId = supplier?.id || "";
    $("#eng-supplier-title").textContent = supplier ? "Editar fornecedor" : "Novo fornecedor";
    if (supplier) {
      form.elements.name.value = supplier.name || "";
      form.elements.category.value = supplier.category || "";
      form.elements.address.value = supplier.address || "";
      form.elements.phone.value = supplier.phone || "";
      form.elements.whatsapp.value = supplier.whatsapp || "";
      form.elements.email.value = supplier.email || "";
      form.elements.delivery.value = supplier.delivery || "";
      form.elements.note.value = supplier.note || "";
    }
    $("#eng-supplier-dialog").showModal();
    form.elements.name.focus();
  };

  const renderSuppliers = () => {
    $("#supplier-list").innerHTML = suppliers()
      .map(
        (supplier) =>
          `<div class="supplier-card"><strong>${escapeHTML(supplier.name)}</strong><span>${escapeHTML(
            supplier.category
          )}</span><span>${escapeHTML(supplier.address)} · ${escapeHTML(supplier.phone)}</span><small>Entrega: ${escapeHTML(
            supplier.delivery
          )}${supplier.rating ? ` · ${supplier.rating} ★` : ""}</small>
          <div class="supplier-card__actions"><button class="pms-btn" type="button" data-edit-eng-supplier="${escapeHTML(
            supplier.id
          )}">Editar</button></div></div>`
      )
      .join("");
  };

  const openProductDialog = (product = null, prefill = {}) => {
    const form = $("#product-form");
    form.reset();
    form.dataset.productId = product?.id || "";
    $("#product-dialog-title").textContent = product ? "Editar produto" : "Novo produto";
    $("#product-feedback").textContent = "";
    const values = product || prefill;
    $("#product-barcode").value = values.barcode || "";
    $("#product-sku").value = values.sku || "";
    $("#product-name").value = values.name || "";
    $("#product-category").value = values.category || "";
    $("#product-unit").value = values.unit || "un";
    $("#product-price").value = values.price ?? "";
    $("#product-stock").value = values.stock ?? "";
    $("#product-lead").value = values.leadTime || "24h";
    $("#product-description").value = values.description || "";
    $("#product-dialog").showModal();
    $("#product-name").focus();
  };

  const stopScan = () => {
    if (state.scanTimer) clearInterval(state.scanTimer);
    state.scanTimer = null;
    if (state.scanStream) {
      state.scanStream.getTracks().forEach((track) => track.stop());
    }
    state.scanStream = null;
    const video = $("#scan-video");
    if (video) video.srcObject = null;
  };

  const lookupScan = () => {
    const code = $("#scan-code").value.trim();
    const result = $("#scan-result");
    const use = $("#scan-use");
    if (!code) {
      result.innerHTML = `<p class="eng-hint">Digite ou leia um código para continuar.</p>`;
      use.textContent = "Continuar";
      state.scanMatch = null;
      return;
    }
    const product = state.store.findSupplierProduct(state.supplierId, code);
    state.scanMatch = product;
    if (product) {
      result.innerHTML = `<div class="scan-match"><span>Produto já cadastrado</span><strong>${escapeHTML(
        product.name
      )}</strong><small>${escapeHTML(product.sku)} · ${escapeHTML(product.barcode)} · ${formatBRL(
        product.price
      )} · ${product.stock} ${escapeHTML(product.unit)}</small><p>O mesmo código abre este produto para atualizar preço e estoque. Não cria duplicata.</p></div>`;
      use.textContent = "Abrir produto";
    } else {
      result.innerHTML = `<div class="scan-match"><span>Código novo</span><strong>Produto ainda não cadastrado</strong><small>${escapeHTML(
        code
      )}</small><p>O código será levado para o formulário. Complete nome, preço, estoque e categoria para fazer o primeiro cadastro.</p></div>`;
      use.textContent = "Cadastrar produto";
    }
  };

  const openScanDialog = () => {
    stopScan();
    state.scanMatch = null;
    $("#scan-code").value = "";
    $("#scan-result").innerHTML = "";
    $("#scan-status").textContent = "Aponte a câmera para o código de barras ou digite o código.";
    $("#scan-use").textContent = "Continuar";
    $("#scan-dialog").showModal();
    $("#scan-code").focus();
  };

  const supplierProducts = (supplier) => supplier?.products || [];

  const productById = (supplier, id) =>
    supplierProducts(supplier).find((product) => product.id === id) || null;

  const productOptionLabel = (product) =>
    `${product.name} · ${formatBRL(product.price)} · ${product.stock} ${product.unit}`;

  const renderProducts = (supplier) => {
    const host = $("#product-list");
    if (!host) return;
    const query = state.catalogQuery.trim().toLowerCase();
    const products = supplierProducts(supplier).filter(
      (product) =>
        !query ||
        [product.name, product.sku, product.barcode, product.category]
          .join(" ")
          .toLowerCase()
          .includes(query)
    );
    $("#catalog-count").textContent = `${products.length} de ${supplierProducts(supplier).length} produtos`;
    host.innerHTML =
      products
        .map(
          (product) => `<article class="product-row">
            <div class="product-row__main"><strong>${escapeHTML(product.name)}</strong><small>${escapeHTML(
              product.sku
            )} · ${escapeHTML(product.barcode)} · ${escapeHTML(product.category)}</small><span>${escapeHTML(
              product.description || ""
            )}</span></div>
            <div class="product-row__meta"><strong>${formatBRL(product.price)}</strong><small>${product.stock} ${escapeHTML(
              product.unit
            )} em estoque</small><small>${escapeHTML(product.leadTime || "24h")}</small></div>
            <button class="pms-btn" type="button" data-edit-product="${escapeHTML(product.id)}">Editar</button>
          </article>`
        )
        .join("") || `<p class="eng-hint">Nenhum produto encontrado. Cadastre o primeiro ou limpe a busca.</p>`;
    $$("[data-edit-product]", host).forEach((button) =>
      button.addEventListener("click", () => {
        const product = productById(supplier, button.dataset.editProduct);
        if (product) openProductDialog(product);
      })
    );
  };

  const quoteTotals = () => {
    const subtotal = state.quoteRows.reduce(
      (sum, row) => sum + Math.max(0, Number(row.qty) || 0) * Math.max(0, Number(row.unit) || 0),
      0
    );
    const freight = Math.max(0, Number($("#quote-freight")?.value) || 0);
    const discount = Math.max(0, Number($("#quote-discount")?.value) || 0);
    return { subtotal, freight, discount, total: Math.max(0, subtotal + freight - discount) };
  };

  const updateQuoteTotals = () => {
    const totals = quoteTotals();
    if ($("#quote-subtotal")) $("#quote-subtotal").textContent = formatBRL(totals.subtotal);
    if ($("#quote-total")) $("#quote-total").textContent = formatBRL(totals.total);
    $$("[data-quote-line]").forEach((element) => {
      const row = state.quoteRows[Number(element.dataset.quoteLine)];
      if (!row) return;
      element.textContent = formatBRL(Math.max(0, Number(row.qty) || 0) * Math.max(0, Number(row.unit) || 0));
    });
  };

  const renderQuoteRows = () => {
    const supplier = supplierById(state.supplierId) || suppliers()[0];
    const products = supplierProducts(supplier);
    if (!state.quoteRows.length) {
      state.quoteRows = [
        { productId: "", label: "", qty: 1, unit: 0 },
        { productId: "", label: "", qty: 1, unit: 0 }
      ];
    }
    $("#quote-items").innerHTML = state.quoteRows
      .map(
        (row, index) => `<div class="quote-item-row" data-quote-row="${index}">
          <select class="select" data-quote-product="${index}" aria-label="Produto do catálogo">
            <option value="">Outro item</option>
            ${products
              .map(
                (product) =>
                  `<option value="${escapeHTML(product.id)}"${
                    product.id === row.productId ? " selected" : ""
                  }>${escapeHTML(productOptionLabel(product))}</option>`
              )
              .join("")}
          </select>
          <input class="input" type="text" placeholder="Material ou serviço" data-quote-label="${index}" value="${escapeHTML(
            row.label || ""
          )}" aria-label="Descrição do item">
          <input class="input" type="number" min="1" step="1" value="${Number(row.qty) || 1}" data-quote-qty="${index}" aria-label="Quantidade">
          <input class="input" type="number" min="0" step="0.01" value="${Number(row.unit) || 0}" data-quote-unit="${index}" aria-label="Valor unitário">
          <strong class="quote-item-row__total" data-quote-line="${index}">${formatBRL(
            Math.max(0, Number(row.qty) || 0) * Math.max(0, Number(row.unit) || 0)
          )}</strong>
          <button class="quote-item-row__remove" type="button" data-remove-quote-item="${index}" aria-label="Remover item">×</button>
        </div>`
      )
      .join("");
    $$("[data-quote-product]").forEach((select) =>
      select.addEventListener("change", () => {
        const index = Number(select.dataset.quoteProduct);
        const product = productById(supplier, select.value);
        const row = state.quoteRows[index];
        if (!row) return;
        row.productId = select.value;
        if (product) {
          row.label = product.name;
          row.unit = product.price;
          $(`[data-quote-label="${index}"]`).value = product.name;
          $(`[data-quote-unit="${index}"]`).value = product.price;
        }
        updateQuoteTotals();
      })
    );
    $$("[data-quote-label]").forEach((input) =>
      input.addEventListener("input", () => {
        const row = state.quoteRows[Number(input.dataset.quoteLabel)];
        if (row) row.label = input.value;
      })
    );
    $$("[data-quote-qty]").forEach((input) =>
      input.addEventListener("input", () => {
        const row = state.quoteRows[Number(input.dataset.quoteQty)];
        if (row) row.qty = Number(input.value) || 0;
        updateQuoteTotals();
      })
    );
    $$("[data-quote-unit]").forEach((input) =>
      input.addEventListener("input", () => {
        const row = state.quoteRows[Number(input.dataset.quoteUnit)];
        if (row) row.unit = Number(input.value) || 0;
        updateQuoteTotals();
      })
    );
    $$("[data-remove-quote-item]").forEach((button) =>
      button.addEventListener("click", () => {
        if (state.quoteRows.length <= 1) {
          toast("Mantenha ao menos um item no orçamento.");
          return;
        }
        state.quoteRows.splice(Number(button.dataset.removeQuoteItem), 1);
        renderQuoteRows();
        updateQuoteTotals();
      })
    );
    if ($("#add-quote-item")) {
      $("#add-quote-item").onclick = () => {
        state.quoteRows.push({ productId: "", label: "", qty: 1, unit: 0 });
        renderQuoteRows();
        updateQuoteTotals();
      };
    }
    updateQuoteTotals();
  };

  const renderSupplierView = () => {
    const supplier = supplierById(state.supplierId) || suppliers()[0];
    if (!supplier) return;
    state.supplierId = supplier.id;
    const switchHost = $("#supplier-switch");
    if (switchHost) {
      switchHost.innerHTML = suppliers()
        .map(
          (item) =>
            `<option value="${escapeHTML(item.id)}"${item.id === supplier.id ? " selected" : ""}>${escapeHTML(
              item.name
            )} · ${escapeHTML(item.category)}</option>`
        )
        .join("");
    }
    const note = $("#supplier-switch-note");
    if (note) {
      note.textContent = `${supplierProducts(supplier).length} produtos no catálogo · ${supplier.paymentTerms || "condição a combinar"}`;
    }
    $("#supplier-profile").innerHTML = `<div><p class="pms-top__eyebrow">Portal do fornecedor</p><h2>${escapeHTML(
      supplier.name
    )}</h2><p>${escapeHTML(supplier.category)} · ${escapeHTML(supplier.note)}</p><div class="supplier-profile__meta"><span>${escapeHTML(
      supplier.address
    )}</span><span>${escapeHTML(supplier.phone)}</span><span>${escapeHTML(supplier.email)}</span><span>${escapeHTML(
      supplier.contact || ""
    )}</span></div><div class="supplier-profile__meta"><span>CNPJ ${escapeHTML(
      supplier.cnpj || "não informado"
    )}</span><span>Pedido mínimo ${formatBRL(supplier.minimumOrder || 0)}</span><span>${escapeHTML(
      supplier.paymentTerms || "condição a combinar"
    )}</span><span>${escapeHTML(supplier.hours || "horário comercial")}</span></div></div><div class="supplier-profile__meta"><span>${
      supplier.rating ? `${supplier.rating} ★` : "Fornecedor de exemplo"
    }</span><span>Desde ${escapeHTML(supplier.since || "-")}</span><span>${escapeHTML(
      supplier.leadTime || ""
    )}</span><a class="pms-btn" href="manutencao.html?tenant=${encodeURIComponent(state.tenant.slug)}">Sair do portal</a></div>`;
    const requests = quotes().filter((quote) => quote.supplierId === supplier.id && quote.status === "requested");
    $("#supplier-requests-count").textContent = `${requests.length} solicita${requests.length === 1 ? "ção" : "ções"}`;
    $("#supplier-requests").innerHTML =
      requests
        .map((quote) => {
          const ticket = ticketById(quote.ticketId);
          return `<div class="supplier-request"><div><strong>${escapeHTML(ticket?.title || "Chamado")} · ${escapeHTML(
            quote.ticketId
          )}</strong><small>${escapeHTML(ticket?.area || "")} · ${escapeHTML(ticket?.priority || "")} · aberto em ${escapeHTML(
            ticket?.openedAt?.slice(0, 10) || ""
          )}</small></div><button class="pms-btn pms-btn--primary" type="button" data-respond="${escapeHTML(
            quote.id
          )}">Responder</button></div>`;
        })
        .join("") || `<p class="eng-hint">Nenhuma solicitação pendente para este fornecedor.</p>`;
    $("#quote-ticket").innerHTML =
      requests
        .map((quote) => `<option value="${escapeHTML(quote.id)}">${escapeHTML(quote.ticketId)} · ${escapeHTML(
          ticketById(quote.ticketId)?.title || ""
        )}</option>`)
        .join("") || `<option value="">Nenhuma solicitação</option>`;
    $("#supplier-quote-code").textContent = requests[0]?.ticketId || "-";
    renderQuoteRows();
    renderProducts(supplier);
    $$("[data-respond]").forEach((button) =>
      button.addEventListener("click", () => {
        $("#quote-ticket").value = button.dataset.respond;
        $("#supplier-quote-code").textContent = quotes().find((quote) => quote.id === button.dataset.respond)?.ticketId || "-";
        $("#supplier-quote-form").scrollIntoView({ behavior: "smooth", block: "center" });
      })
    );
  };

  const setView = (view) => {
    state.view = view;
    $$("[data-eng-view]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.engView === view)));
    document.body.classList.toggle("is-supplier", view === "fornecedor");
    const role = document.querySelector(".demo-bar__role");
    if (role) role.textContent = view === "fornecedor" ? "Fornecedor" : view === "diretoria" ? "Diretoria" : "Manutenção";
    const isSupplier = view === "fornecedor";
    $("#eng-internal").hidden = isSupplier;
    $("#eng-bottom").hidden = isSupplier || view !== "diretoria";
    $("#finance-link").hidden = view !== "diretoria";
    $("#supplier-view").hidden = !isSupplier;
    $("#eng-stats").hidden = isSupplier;
    $(".eng-actions")?.toggleAttribute("hidden", isSupplier);
    if (isSupplier) renderSupplierView();
    else {
      renderAll();
      requestAnimationFrame(() => window.Hospede.animateNumbers($$("#eng-stats .eng-stat strong")));
    }
  };

  const renderAll = () => {
    renderStats();
    renderFilters();
    renderTickets();
    renderDetail();
    renderOrders();
    renderSuppliers();
    if (state.view === "fornecedor") renderSupplierView();
  };

  ready.then(({ tenant }) => {
    if (window.Hospede.requireConsagrado(tenant, "Manutenção")) return;
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    const demoRole = window.Hospede.role || "manutencao";
    const chamadosLink = $("#chamados-link");
    if (chamadosLink) {
      chamadosLink.href = `pms.html?tenant=${encodeURIComponent(
        tenant.slug
      )}&panel=tickets&role=${encodeURIComponent(demoRole)}&staff=${
        demoRole === "diretoria" ? "staff-5" : "staff-3"
      }`;
    }
    if (demoRole !== "diretoria") {
      $$('[data-eng-view="diretoria"]').forEach((button) => {
        button.hidden = true;
      });
      if (state.view === "diretoria") state.view = "manutencao";
    }
    state.selected = selectedTicket()?.id || null;
    renderAll();
    setView(state.view);

    $$("[data-eng-view]").forEach((button) =>
      button.addEventListener("click", () => setView(button.dataset.engView))
    );

    const dialog = $("#ticket-dialog");
    $("#new-ticket").addEventListener("click", () => dialog.showModal());
    $$("[data-close-ticket]").forEach((button) => button.addEventListener("click", () => dialog.close()));
    $("#ticket-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const area = $("#ticket-area").value.trim();
      const title = $("#ticket-title").value.trim();
      if (!area || !title) return;
      const ticket = state.store.createTicket({
        room: area,
        area,
        title,
        description: $("#ticket-description").value.trim(),
        priority: $("#ticket-priority").value,
        source: "PMS · manutenção",
        openedBy: "Tiago"
      });
      state.selected = ticket.id;
      dialog.close();
      $("#ticket-form").reset();
      renderAll();
      toast(`Chamado ${ticket.id} aberto.`);
    });

    $("#supplier-quote-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const quoteId = $("#quote-ticket").value;
      if (!quoteId) {
        $("#supplier-quote-feedback").textContent = "Selecione uma solicitação.";
        return;
      }
      const quote = quotes().find((item) => item.id === quoteId);
      if (!quote) return;
      const items = state.quoteRows
        .map((row) => ({
          label: String(row.label || "").trim(),
          qty: Number(row.qty) || 0,
          unit: Number(row.unit) || 0
        }))
        .filter((item) => item.label && item.unit > 0 && item.qty > 0);
      if (!items.length) {
        $("#supplier-quote-feedback").textContent = "Preencha ao menos um item com quantidade e valor.";
        return;
      }
      const totals = quoteTotals();
      if (totals.discount > totals.subtotal + totals.freight) {
        $("#supplier-quote-feedback").textContent = "O desconto não pode ser maior que o subtotal com frete.";
        return;
      }
      const result = state.store.submitQuote(quoteId, {
        items,
        subtotal: totals.subtotal,
        freight: totals.freight,
        discount: totals.discount,
        total: totals.total,
        leadTime: $("#quote-lead").value.trim(),
        validUntil: $("#quote-valid").value,
        paymentTerms: $("#quote-payment").value.trim(),
        delivery: $("#quote-delivery").value.trim(),
        warranty: $("#quote-warranty").value.trim(),
        notes: $("#quote-notes").value.trim()
      });
      if (!result) {
        $("#supplier-quote-feedback").textContent = "Este orçamento não está mais aberto. A compra já foi aprovada ou o pedido foi encerrado.";
        return;
      }
      $("#supplier-quote-feedback").textContent = "Orçamento enviado ao hotel. A diretoria recebe para aprovação.";
      state.quoteRows = [];
      renderSupplierView();
      toast("Orçamento enviado. O hotel já pode comparar e aprovar.");
    });

    $("#supplier-switch")?.addEventListener("change", (event) => {
      state.supplierId = event.target.value;
      state.quoteRows = [];
      renderSupplierView();
    });
    $("#catalog-search")?.addEventListener("input", (event) => {
      state.catalogQuery = event.target.value;
      const supplier = supplierById(state.supplierId);
      if (supplier) renderProducts(supplier);
    });
    $("#new-product")?.addEventListener("click", () => openProductDialog());
    $("#scan-product")?.addEventListener("click", openScanDialog);
    $("#scan-code")?.addEventListener("input", lookupScan);
    $("#scan-start")?.addEventListener("click", async () => {
      const video = $("#scan-video");
      const status = $("#scan-status");
      if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
        status.textContent = "Este navegador não tem leitura de câmera nativa. Digite o código ou use Simular leitura.";
        return;
      }
      try {
        stopScan();
        state.scanStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" }
        });
        video.srcObject = state.scanStream;
        await video.play();
        state.scanDetector = new window.BarcodeDetector({
          formats: ["ean_13", "ean_8", "code_128", "qr_code"]
        });
        status.textContent = "Câmera ativa. Aproxime o código.";
        state.scanTimer = setInterval(async () => {
          try {
            const codes = await state.scanDetector.detect(video);
            if (!codes.length) return;
            $("#scan-code").value = codes[0].rawValue;
            lookupScan();
            stopScan();
            status.textContent = "Código lido. Confira o resultado e continue.";
          } catch (_error) {
            stopScan();
            status.textContent = "Não foi possível ler o código. Digite manualmente.";
          }
        }, 550);
      } catch (_error) {
        status.textContent = "Câmera indisponível ou permissão negada. Digite o código ou use Simular leitura.";
      }
    });
    $("#scan-simulate")?.addEventListener("click", () => {
      const supplier = supplierById(state.supplierId);
      const sample = supplierProducts(supplier)[0];
      $("#scan-code").value = sample?.barcode || "7891234500015";
      lookupScan();
    });
    $("#scan-use")?.addEventListener("click", () => {
      const code = $("#scan-code").value.trim();
      const product = state.scanMatch || state.store.findSupplierProduct(state.supplierId, code);
      stopScan();
      $("#scan-dialog").close();
      if (product) openProductDialog(product);
      else openProductDialog(null, { barcode: code });
    });
    $$("[data-close-scan]").forEach((button) =>
      button.addEventListener("click", () => {
        stopScan();
        $("#scan-dialog").close();
      })
    );
    $("#scan-dialog")?.addEventListener("click", (event) => {
      if (event.target === $("#scan-dialog")) {
        stopScan();
        $("#scan-dialog").close();
      }
    });
    $$("[data-close-product]").forEach((button) =>
      button.addEventListener("click", () => $("#product-dialog").close())
    );
    $("#product-dialog")?.addEventListener("click", (event) => {
      if (event.target === $("#product-dialog")) $("#product-dialog").close();
    });
    $("#product-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = {
        barcode: $("#product-barcode").value.trim(),
        sku: $("#product-sku").value.trim(),
        name: $("#product-name").value.trim(),
        category: $("#product-category").value.trim(),
        unit: $("#product-unit").value.trim(),
        price: Number($("#product-price").value) || 0,
        stock: Number($("#product-stock").value) || 0,
        leadTime: $("#product-lead").value.trim(),
        description: $("#product-description").value.trim()
      };
      if (!data.name) {
        $("#product-feedback").textContent = "Informe o nome do produto.";
        return;
      }
      const id = form.dataset.productId;
      const result = id
        ? state.store.updateSupplierProduct(state.supplierId, id, data)
        : state.store.addSupplierProduct(state.supplierId, data);
      if (!result || result.error) {
        $("#product-feedback").textContent = result?.error || "Não foi possível salvar o produto.";
        return;
      }
      $("#product-dialog").close();
      renderSupplierView();
      toast(id ? "Produto atualizado." : "Produto cadastrado no catálogo.");
    });
    $("#quote-freight")?.addEventListener("input", updateQuoteTotals);
    $("#quote-discount")?.addEventListener("input", updateQuoteTotals);

    $("#new-eng-supplier").addEventListener("click", () => openEngSupplierDialog());
    $$("[data-close-eng-supplier]").forEach((button) =>
      button.addEventListener("click", () => $("#eng-supplier-dialog").close())
    );
    $("#eng-supplier-dialog").addEventListener("click", (event) => {
      if (event.target === $("#eng-supplier-dialog")) $("#eng-supplier-dialog").close();
    });
    document.addEventListener("click", (event) => {
      const edit = event.target.closest("[data-edit-eng-supplier]");
      if (!edit) return;
      const supplier = supplierById(edit.dataset.editEngSupplier);
      if (supplier) openEngSupplierDialog(supplier);
    });
    $("#eng-supplier-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      const id = form.dataset.supplierId;
      const supplier = id ? state.store.updateEngineeringSupplier(id, data) : state.store.addEngineeringSupplier(data);
      if (!supplier) {
        toast("Informe o nome. Fornecedor já cadastrado não é duplicado.");
        return;
      }
      form.dataset.supplierId = "";
      $("#eng-supplier-dialog").close();
      renderAll();
      toast(`${supplier.name} ${id ? "atualizado" : "cadastrado"}.`);
    });
    state.store.subscribe(() => renderAll());
    state.store.onStorage();
  });
})();
