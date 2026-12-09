/* Financeiro do hotel: despesas, pedidos, notas, lançamentos e fornecedores. */

(function () {
  "use strict";

  const { ready, escapeHTML, formatBRL, $, $$, toast } = window.Hospede;

  const state = {
    store: null,
    tenant: null,
    tab: "overview",
    viewInvoiceId: null,
    importKind: "",
    importFiles: [],
    importRows: [],
    importLoading: false
  };

  const loadScript = (src) =>
    new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const script = document.createElement("script");
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Falha ao carregar ${src}`));
      document.head.appendChild(script);
    });

  let pdfLoader = null;
  let xlsxLoader = null;

  const ensurePdf = () => {
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/js/vendor/pdf.worker.min.js";
      return Promise.resolve(window.pdfjsLib);
    }
    if (!pdfLoader) {
      pdfLoader = loadScript("assets/js/vendor/pdf.min.js").then(() => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = "assets/js/vendor/pdf.worker.min.js";
        return window.pdfjsLib;
      });
    }
    return pdfLoader;
  };

  const ensureXlsx = () => {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!xlsxLoader) {
      xlsxLoader = loadScript("assets/js/vendor/xlsx.full.min.js").then(() => window.XLSX);
    }
    return xlsxLoader;
  };

  const money = (value) => formatBRL(Number(value) || 0);
  const isDirector = () => window.Hospede.role === "diretoria";
  const normalize = (value) =>
    String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const dateLabel = (value) => {
    const text = String(value || "");
    if (!/^[\d\/\s.A-Za-zÀ-ÿ-]+$/.test(text)) return "—";
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
      const [year, month, day] = text.slice(0, 10).split("-");
      return `${day}/${month}/${year.slice(2)}`;
    }
    return text || "—";
  };
  const longDate = (value) => {
    const text = String(value || "");
    if (!/^[\d\/\s.A-Za-zÀ-ÿ-]+$/.test(text)) return "—";
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
      const [year, month, day] = text.slice(0, 10).split("-");
      return `${day}/${month}/${year}`;
    }
    return text || "—";
  };
  const statusLabel = (status) =>
    ({
      aguardando: "Aguardando",
      aprovado: "Aprovado",
      atrasado: "Atrasado",
      pago: "Pago",
      recebido: "Recebido",
      faturado: "Faturado",
      "lançada": "Lançada",
      conferida: "Conferida",
      ativo: "Ativo",
      prospect: "Prospect"
    }[status] || status || "—");
  const chip = (status) => `<span class="fin-chip fin-chip--${normalize(status)}">${escapeHTML(statusLabel(status))}</span>`;
  const supplierById = (id) => state.store.state.finance.suppliers.find((item) => item.id === id);
  const supplierName = (expense) => expense.supplier || supplierById(expense.supplierId)?.name || "—";

  const feedback = (message) => {
    const box = $("#fin-feedback");
    box.textContent = message;
    box.dataset.message = message;
    window.clearTimeout(feedback.timer);
    feedback.timer = window.setTimeout(() => {
      if (box.dataset.message === message) box.textContent = "";
    }, 6000);
  };

  const openDialog = (id) => {
    const dialog = document.getElementById(id);
    if (!dialog) return;
    if (dialog.open) dialog.close();
    dialog.showModal();
    const first = dialog.querySelector("input, select, button");
    if (first) window.setTimeout(() => first.focus(), 40);
  };

  const closeDialog = (button) => {
    const dialog = button.closest("dialog");
    if (dialog) dialog.close();
  };

  const options = (values, selected, emptyLabel = "") => {
    const list = [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "pt-BR"));
    return `${emptyLabel ? `<option value="">${escapeHTML(emptyLabel)}</option>` : ""}${list
      .map((value) => `<option value="${escapeHTML(value)}"${value === selected ? " selected" : ""}>${escapeHTML(value)}</option>`)
      .join("")}`;
  };

  const budgetCategoryFor = (supplier) => {
    const category = normalize(supplier?.category || "");
    if (/(manut|ferragem|elevador|clima|hidraul)/.test(category)) return "Manutenção";
    if (category.includes("lavanderia")) return "Lavanderia";
    if (/(aliment|cafe)/.test(category)) return "Alimentos e bebidas";
    if (/(energia|gas)/.test(category)) return "Energia, água e gás";
    if (/(administrativo|ti)/.test(category)) return "Administrativo e TI";
    return "";
  };

  const applySupplierCategory = (supplierId, selectId) => {
    const supplier = supplierById(supplierId);
    const category = budgetCategoryFor(supplier);
    const select = document.getElementById(selectId);
    if (category && select && [...select.options].some((option) => option.value === category)) {
      select.value = category;
    }
  };

  const supplierOptions = (selected, withEmpty = false) =>
    `${withEmpty ? '<option value="">Despesa avulsa</option>' : ""}${state.store.state.finance.suppliers
      .map(
        (supplier) =>
          `<option value="${escapeHTML(supplier.id)}"${supplier.id === selected ? " selected" : ""}>${escapeHTML(
            supplier.name
          )}</option>`
      )
      .join("")}`;

  const fillFilters = () => {
    const finance = state.store.state.finance;
    const categories = [...(finance.budgets || []).map((item) => item.category), ...finance.expenses.map((item) => item.category)];
    const currentCategory = $("#expense-category").value;
    $("#expense-category").innerHTML = options(
      [...categories, ...state.store.financeCategoryList()],
      currentCategory,
      "Todas"
    );

    const supplierCategories = state.store.financeCategoryList();
    const currentSupplierCategory = $("#supplier-category").value;
    $("#supplier-category").innerHTML = options(supplierCategories, currentSupplierCategory, "Todas");
    const datalist = $("#supplier-categories");
    if (datalist) {
      datalist.innerHTML = supplierCategories
        .map((category) => `<option value="${escapeHTML(category)}"></option>`)
        .join("");
    }

    const accounts = [
      "Caixa e bancos",
      "Receitas de hospedagem",
      "Fornecedores",
      "Despesas operacionais",
      ...(finance.budgets || []).map((item) => item.category),
      ...finance.ledger.flatMap((entry) => [entry.debit, entry.credit])
    ];
    const currentAccount = $("#ledger-account").value;
    $("#ledger-account").innerHTML = options(accounts, currentAccount, "Todas");
  };

  const setTab = (tab) => {
    state.tab = tab;
    $$("[data-fin-tab]").forEach((button) => {
      const selected = button.dataset.finTab === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    $$("[data-fin-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.finPanel !== tab;
    });
    render();
    requestAnimationFrame(animateFinance);
  };

  const renderStats = () => {
    const summary = state.store.financeSummary();
    const used = summary.paid + summary.committed + summary.pending;
    const usedPercent = summary.budget ? Math.round((used / summary.budget) * 100) : 0;
    const cards = isDirector()
      ? [
          ["Orçamento do mês", money(summary.budget), state.store.state.finance.period, ""],
          ["Pago", money(summary.paid), `${summary.paidExpenses} despesas · ${summary.paidOrders} pedidos`, "is-good"],
          ["Comprometido", money(summary.committed), `${summary.openOrders} pedidos · ${summary.openExpenses} despesas`, ""],
          ["Aguardando", money(summary.pending), `${summary.pendingApprovals} aprovações na mesa`, summary.pendingApprovals ? "is-alert" : ""],
          ["Disponível", money(summary.available), `${usedPercent}% do orçamento em uso`, summary.available < 0 ? "is-alert" : "is-good"]
        ]
      : [
          ["Recebido", money(summary.incomeReceived), "entradas confirmadas", "is-good"],
          ["Em aberto", money(summary.incomeOpen), "a receber", ""],
          ["Saldo em caixa", money(summary.cash), "caixa e bancos", ""]
        ];
    $("#fin-stats").innerHTML = cards
      .map(
        ([label, value, detail, tone]) =>
          `<div class="fin-stat ${tone}"><strong>${value}</strong><span>${escapeHTML(label)}</span><small>${escapeHTML(
            detail
          )}</small></div>`
      )
      .join("");
    $("#fin-period").textContent = state.store.state.finance.period;
    $("#fin-updated").textContent = `Cenário de ${longDate(state.store.state.finance.today)} · dados ilustrativos`;
  };

  const renderBudget = () => {
    const categories = state.store.financeCategories();
    $("#fin-budget").innerHTML = categories
      .map((bucket) => {
        const used = bucket.paid + bucket.committed + bucket.pending;
        const percent = bucket.budget ? Math.min(100, Math.round((used / bucket.budget) * 100)) : 0;
        return `<div class="fin-budget__row">
          <div class="fin-budget__top"><strong>${escapeHTML(bucket.category)}</strong><span>${money(used)} / ${money(
            bucket.budget
          )}</span></div>
          <div class="fin-budget__track"><div class="fin-budget__fill${percent >= 90 ? " is-hot" : ""}" style="width:${percent}%"></div></div>
          <div class="fin-budget__legend"><span>Pago ${money(bucket.paid)}</span><span>A pagar ${money(
            bucket.committed + bucket.pending
          )}</span><span>${percent}%</span></div>
        </div>`;
      })
      .join("");
  };

  const approvalCard = (kind, item) => {
    if (kind === "expense") {
      return `<div class="fin-approval">
        <div class="fin-approval__top"><strong>${escapeHTML(item.description)}</strong><b>${money(item.amount)}</b></div>
        <span>${escapeHTML(supplierName(item))} · ${escapeHTML(item.category)} · vence ${dateLabel(item.due)}</span>
        <div class="fin-approval__actions">
          <button class="fin-action fin-action--primary" type="button" data-approve-expense="${escapeHTML(item.id)}">Aprovar despesa</button>
        </div>
      </div>`;
    }
    return `<div class="fin-approval">
      <div class="fin-approval__top"><strong>${escapeHTML(item.id)} · ${escapeHTML(item.supplier)}</strong><b>${money(
        item.total
      )}</b></div>
      <span>${escapeHTML(item.description)} · ${escapeHTML(item.costCenter || "Operação")} · entrega ${escapeHTML(
        dateLabel(item.delivery) || "a confirmar"
      )}</span>
      <div class="fin-approval__actions">
        <button class="fin-action fin-action--primary" type="button" data-approve-order="${escapeHTML(item.id)}">Aprovar pedido</button>
        ${
          item.source === "manutencao"
            ? `<a class="fin-action" href="manutencao.html?tenant=${encodeURIComponent(state.tenant.slug)}">Ver chamado</a>`
            : ""
        }
      </div>
    </div>`;
  };

  const renderApprovals = () => {
    const finance = state.store.state.finance;
    const expenses = finance.expenses.filter((item) => ["aguardando", "atrasado"].includes(item.status));
    const orders = finance.purchaseOrders.filter((item) => item.status === "aguardando");
    const cards = [...expenses.map((item) => approvalCard("expense", item)), ...orders.map((item) => approvalCard("order", item))];
    $("#fin-approvals-count").textContent = `${cards.length} pendentes`;
    $("#fin-approvals").innerHTML =
      cards.slice(0, 6).join("") ||
      `<p class="fin-hint">Nada na mesa. Despesas e pedidos do mês estão aprovados ou pagos.</p>`;
  };

  const renderCash = () => {
    const summary = state.store.financeSummary();
    const totalFlow = Math.max(summary.cashIn, summary.cashOut, 1);
    $("#fin-cash").innerHTML = `<div class="fin-cash__line"><span>Saldo inicial</span><b>${money(
      state.store.state.finance.openingBalance
    )}</b></div>
      <div class="fin-cash__line"><span>Entradas no caixa</span><b>+ ${money(summary.cashIn)}</b></div>
      <div class="fin-cash__line"><span>Saídas do caixa</span><b>− ${money(summary.cashOut)}</b></div>
      <div class="fin-cash__bar"><i class="is-in" style="width:${Math.round((summary.cashIn / totalFlow) * 100)}%"></i><i class="is-out" style="width:${Math.round(
      (summary.cashOut / totalFlow) * 100
    )}%"></i></div>
      <div class="fin-cash__total"><strong>${money(summary.cash)}</strong><span>Saldo em caixa e bancos</span></div>
      <p class="fin-hint">Cada pagamento de despesa ou nota gera um lançamento e reduz o caixa. O saldo é recalculado na hora.</p>`;
  };

  const renderRecent = () => {
    const ledger = [...state.store.state.finance.ledger].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id))).slice(0, 6);
    $("#fin-recent-count").textContent = `${state.store.state.finance.ledger.length} no mês`;
    $("#fin-recent").innerHTML =
      ledger
        .map((entry) => {
          const inflow = entry.debit === "Caixa e bancos";
          return `<div class="fin-recent__line"><time>${dateLabel(entry.date)}</time><span title="${escapeHTML(
            entry.description
          )}">${escapeHTML(entry.description)}</span><b>${inflow ? "+" : "−"} ${money(entry.amount)}</b></div>`;
        })
        .join("") || `<p class="fin-empty">Nenhum lançamento.</p>`;
  };

  const renderIncomes = () => {
    const finance = state.store.state.finance;
    const summary = state.store.financeSummary();
    const status = $("#income-status").value;
    const source = $("#income-source").value;
    const list = (finance.incomes || [])
      .filter((item) => (!status || item.status === status) && (!source || item.source === source))
      .sort((a, b) => String(b.due).localeCompare(String(a.due)) || String(b.id).localeCompare(String(a.id)));
    const total = list.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    $("#income-stats").innerHTML = [
      ["Previsto", money(summary.incomeExpected), "receitas do mês"],
      ["Recebido", money(summary.incomeReceived), "já no caixa", "is-good"],
      ["Em aberto", money(summary.incomeOpen), `${summary.incomeOverdue} em atraso`, summary.incomeOverdue ? "is-alert" : ""]
    ]
      .map(
        ([label, value, detail, tone]) =>
          `<div class="fin-stat ${tone || ""}"><strong>${value}</strong><span>${escapeHTML(label)}</span><small>${escapeHTML(
            detail
          )}</small></div>`
      )
      .join("");
    $("#income-summary").innerHTML = `<strong>${list.length}</strong> entradas · <strong>${money(total)}</strong> no filtro. Receber uma entrada gera lançamento no caixa e receita de hospedagem.`;
    $("#income-table").innerHTML =
      list
        .map((item) => {
          const actions = [];
          if (item.status !== "recebido") actions.push(`<button class="fin-action fin-action--primary" type="button" data-receive-income="${escapeHTML(item.id)}">Receber</button>`);
          return `<tr>
            <td><strong>${escapeHTML(item.description)}</strong><small>${escapeHTML(item.id)} · ${escapeHTML(item.method || "")}</small></td>
            <td>${escapeHTML(item.source || "—")}</td>
            <td>${escapeHTML(item.reference || "—")}</td>
            <td>${dateLabel(item.due)}</td>
            <td>${item.receivedAt ? dateLabel(item.receivedAt) : "—"}</td>
            <td class="fin-num">${money(item.amount)}</td>
            <td>${chip(item.status)}</td>
            <td><div class="fin-table__actions">${actions.join("") || `<span class="fin-hint">—</span>`}</div></td>
          </tr>`;
        })
        .join("") || `<tr><td colspan="8" class="fin-empty">Nenhuma entrada neste filtro.</td></tr>`;
  };

  const renderExpenses = () => {
    const finance = state.store.state.finance;
    const status = $("#expense-status").value;
    const category = $("#expense-category").value;
    const list = finance.expenses
      .filter((item) => (!status || item.status === status) && (!category || item.category === category))
      .sort((a, b) => String(b.due).localeCompare(String(a.due)) || String(b.id).localeCompare(String(a.id)));
    const total = list.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    $("#expense-summary").innerHTML = `<strong>${list.length}</strong> despesas · <strong>${money(total)}</strong> no filtro. Pagas, aprovadas e em aprovação entram no orçamento.
    
    `;
    $("#expense-table").innerHTML =
      list
        .map((item) => {
          const actions = [];
          if (isDirector() && ["aguardando", "atrasado"].includes(item.status)) actions.push(`<button class="fin-action fin-action--primary" type="button" data-approve-expense="${escapeHTML(item.id)}">Aprovar</button>`);
          if (item.status === "aprovado") actions.push(`<button class="fin-action" type="button" data-pay-expense="${escapeHTML(item.id)}">Pagar</button>`);
          return `<tr>
            <td><strong>${escapeHTML(item.description)}</strong><small>${escapeHTML(item.id)} · ${escapeHTML(item.method || "")}</small></td>
            <td>${escapeHTML(supplierName(item))}</td>
            <td>${escapeHTML(item.category)}</td>
            <td>${escapeHTML(item.costCenter || "—")}</td>
            <td>${dateLabel(item.due)}</td>
            <td class="fin-num">${money(item.amount)}</td>
            <td>${chip(item.status)}</td>
            <td><div class="fin-table__actions">${actions.join("") || `<span class="fin-hint">—</span>`}</div></td>
          </tr>`;
        })
        .join("") || `<tr><td colspan="8" class="fin-empty">Nenhuma despesa neste filtro.</td></tr>`;
  };

  const renderOrders = () => {
    const finance = state.store.state.finance;
    const status = $("#order-status").value;
    const source = $("#order-source").value;
    const list = finance.purchaseOrders
      .filter((item) => (!status || item.status === status) && (!source || item.source === source))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const total = list.reduce((sum, item) => sum + Number(item.total || 0), 0);
    $("#order-summary").innerHTML = `<strong>${list.length}</strong> pedidos · <strong>${money(total)}</strong> no filtro. Pedido aprovado vira compromisso; recebido libera a nota; nota paga vira saída de caixa.`;
    $("#order-table").innerHTML =
      list
        .map((item) => {
          const actions = [];
          if (isDirector() && item.status === "aguardando") actions.push(`<button class="fin-action fin-action--primary" type="button" data-approve-order="${escapeHTML(item.id)}">Aprovar</button>`);
          if (item.status === "aprovado") actions.push(`<button class="fin-action" type="button" data-receive-order="${escapeHTML(item.id)}">Receber</button>`);
          if (item.status === "recebido") actions.push(`<button class="fin-action" type="button" data-invoice-order="${escapeHTML(item.id)}">Emitir nota</button>`);
          if (["faturado", "pago"].includes(item.status)) {
            const invoice = finance.invoices.find((note) => note.poId === item.id);
            if (invoice) actions.push(`<button class="fin-action" type="button" data-view-invoice="${escapeHTML(invoice.id)}">Ver nota</button>`);
          }
          return `<tr>
            <td><strong>${escapeHTML(item.id)}</strong><small>${item.source === "manutencao" ? `Chamado ${escapeHTML(item.ticketId || "")}` : "Compras"}</small></td>
            <td>${escapeHTML(item.supplier)}</td>
            <td>${escapeHTML(item.description)}<small>${escapeHTML(item.costCenter || "")}</small></td>
            <td>${item.source === "manutencao" ? "Manutenção" : "Compras"}</td>
            <td>${escapeHTML(dateLabel(item.delivery) || "a confirmar")}</td>
            <td class="fin-num">${money(item.total)}</td>
            <td>${chip(item.status)}</td>
            <td><div class="fin-table__actions">${actions.join("") || `<span class="fin-hint">—</span>`}</div></td>
          </tr>`;
        })
        .join("") || `<tr><td colspan="8" class="fin-empty">Nenhum pedido neste filtro.</td></tr>`;
  };

  const renderInvoices = () => {
    const finance = state.store.state.finance;
    const status = $("#invoice-status").value;
    const list = finance.invoices
      .filter((item) => !status || item.status === status)
      .sort((a, b) => String(b.issued).localeCompare(String(a.issued)) || String(b.id).localeCompare(String(a.id)));
    const open = list.filter((item) => item.status !== "paga").reduce((sum, item) => sum + Number(item.amount || 0), 0);
    $("#invoice-summary").innerHTML = `<strong>${list.length}</strong> notas · <strong>${money(open)}</strong> em aberto no filtro. Conferir antes de pagar evita divergência entre pedido, nota e caixa.`;
    $("#invoice-table").innerHTML =
      list
        .map((item) => {
          const actions = [`<button class="fin-action" type="button" data-view-invoice="${escapeHTML(item.id)}">Ver</button>`];
          if (item.status === "lançada") actions.unshift(`<button class="fin-action fin-action--primary" type="button" data-check-invoice="${escapeHTML(item.id)}">Conferir</button>`);
          if (item.status === "conferida") actions.push(`<button class="fin-action" type="button" data-pay-invoice="${escapeHTML(item.id)}">Pagar</button>`);
          return `<tr>
            <td><strong>${escapeHTML(item.id)}</strong><small>Nº ${escapeHTML(item.number)}</small></td>
            <td>${escapeHTML(item.supplier)}</td>
            <td>${escapeHTML(item.poId || "—")}</td>
            <td>${dateLabel(item.issued)}</td>
            <td>${dateLabel(item.due)}</td>
            <td class="fin-num">${money(item.amount)}</td>
            <td>${chip(item.status)}</td>
            <td><div class="fin-table__actions">${actions.join("")}</div></td>
          </tr>`;
        })
        .join("") || `<tr><td colspan="8" class="fin-empty">Nenhuma nota neste filtro.</td></tr>`;
  };

  const renderLedger = () => {
    const finance = state.store.state.finance;
    const summary = state.store.financeSummary();
    $("#ledger-stats").innerHTML = [
      ["Entradas", money(summary.cashIn), "reservas e recebimentos"],
      ["Saídas", money(summary.cashOut), "despesas e notas pagas"],
      ["Saldo em caixa", money(summary.cash), "saldo inicial + entradas − saídas"]
    ]
      .map(
        ([label, value, detail]) =>
          `<div class="fin-stat"><strong>${value}</strong><span>${escapeHTML(label)}</span><small>${escapeHTML(
            detail
          )}</small></div>`
      )
      .join("");
    const account = $("#ledger-account").value;
    const list = [...finance.ledger]
      .filter((entry) => !account || entry.debit === account || entry.credit === account)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
    $("#ledger-table").innerHTML =
      list
        .map(
          (entry) => `<tr>
            <td>${dateLabel(entry.date)}</td>
            <td><strong>${escapeHTML(entry.description)}</strong><small>${escapeHTML(entry.id)} · ${escapeHTML(entry.ref || "")}</small></td>
            <td>${escapeHTML(entry.debit)}</td>
            <td>${escapeHTML(entry.credit)}</td>
            <td class="fin-num">${money(entry.amount)}</td>
            <td>${escapeHTML(entry.source || "—")}</td>
          </tr>`
        )
        .join("") || `<tr><td colspan="6" class="fin-empty">Nenhum lançamento neste filtro.</td></tr>`;
  };

  const supplierTotals = (supplierId) => {
    const finance = state.store.state.finance;
    const orders = finance.purchaseOrders.filter((item) => item.supplierId === supplierId);
    const paid = orders.filter((item) => item.status === "pago").reduce((sum, item) => sum + Number(item.total || 0), 0);
    const open = orders.filter((item) => ["aprovado", "recebido", "faturado", "aguardando"].includes(item.status)).reduce((sum, item) => sum + Number(item.total || 0), 0);
    return { paid, open, count: orders.length };
  };

  const renderSuppliers = () => {
    const finance = state.store.state.finance;
    const category = $("#supplier-category").value;
    const status = $("#supplier-status").value;
    const list = finance.suppliers.filter((item) => (!category || item.category === category) && (!status || item.status === status));
    const active = finance.suppliers.filter((item) => item.status === "ativo").length;
    $("#supplier-summary").innerHTML = `<strong>${list.length}</strong> fornecedores no filtro · <strong>${active}</strong> ativos no total. O histórico de compras e notas fica no mesmo cadastro.`;
    $("#supplier-grid").innerHTML =
      list
        .map((supplier) => {
          const totals = supplierTotals(supplier.id);
          const phone = String(supplier.phone || "").replace(/[^\d+]/g, "");
          const wa = String(supplier.whatsapp || "").replace(/\D/g, "");
          return `<article class="fin-supplier">
            <div class="fin-supplier__top"><h3>${escapeHTML(supplier.name)}</h3>${chip(supplier.status)}</div>
            <span class="fin-supplier__cat">${escapeHTML(supplier.category || "Outros")}</span>
            <p>${escapeHTML(supplier.note || "Fornecedor cadastrado na demonstração.")}</p>
            <div class="fin-supplier__meta"><span>Comprado</span><b>${money(totals.paid + totals.open)}</b></div>
            <div class="fin-supplier__meta"><span>Em aberto</span><b>${money(totals.open)}</b></div>
            <div class="fin-supplier__meta"><span>Pedidos</span><b>${totals.count}</b></div>
            <p>${supplier.contact ? `${escapeHTML(supplier.contact)} · ` : ""}${phone ? `<a href="tel:${phone}">${escapeHTML(supplier.phone)}</a>` : "sem telefone"}${
              wa ? ` · <a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ""
            }</p>
            <div class="fin-supplier__actions">
              <button class="fin-mini" type="button" data-edit-supplier="${escapeHTML(supplier.id)}">Editar</button>
              <button class="fin-mini" type="button" data-toggle-supplier="${escapeHTML(supplier.id)}" data-next-status="${
                supplier.status === "ativo" ? "inativo" : "ativo"
              }">${supplier.status === "ativo" ? "Desativar" : "Ativar"}</button>
            </div>
          </article>`;
        })
        .join("") || `<p class="fin-empty">Nenhum fornecedor neste filtro.</p>`;
    renderMaster();
  };

  const renderMaster = () => {
    const finance = state.store.state.finance;
    const categories = state.store.financeCategoryList();
    $("#fin-category-list").innerHTML =
      categories
        .map((category) => {
          const suppliers = finance.suppliers.filter((item) => item.category === category).length;
          const expenses = finance.expenses.filter((item) => item.category === category).length;
          const budget = Number(finance.budgets.find((item) => item.category === category)?.budget || 0);
          const used = suppliers > 0 || expenses > 0 || budget > 0;
          return `<form class="fin-master__row" data-category-row="${escapeHTML(category)}">
            <input class="input" name="name" value="${escapeHTML(category)}" maxlength="40" aria-label="Categoria ${escapeHTML(category)}">
            <span>${suppliers} forn. · ${expenses} desp.</span>
            <button class="fin-mini" type="submit">Salvar</button>
            <button class="fin-mini" type="button" data-remove-category="${escapeHTML(category)}" ${
              used ? 'disabled title="Em uso"' : ""
            }>Excluir</button>
          </form>`;
        })
        .join("") || `<p class="fin-empty">Nenhuma categoria.</p>`;
    $("#fin-center-list").innerHTML =
      (finance.costCenters || [])
        .map((center) => {
          const expenses = finance.expenses.filter((item) => item.costCenter === center).length;
          const orders = finance.purchaseOrders.filter((item) => item.costCenter === center).length;
          const used = expenses > 0 || orders > 0;
          return `<form class="fin-master__row" data-center-row="${escapeHTML(center)}">
            <input class="input" name="name" value="${escapeHTML(center)}" maxlength="40" aria-label="Centro ${escapeHTML(center)}">
            <span>${expenses} desp. · ${orders} pedidos</span>
            <button class="fin-mini" type="submit">Salvar</button>
            <button class="fin-mini" type="button" data-remove-center="${escapeHTML(center)}" ${
              used ? 'disabled title="Em uso"' : ""
            }>Excluir</button>
          </form>`;
        })
        .join("") || `<p class="fin-empty">Nenhum centro de custo.</p>`;
  };

  const labelTables = () => {
    $$(".fin-table").forEach((table) => {
      const headers = [...table.querySelectorAll("thead th")].map((cell) => cell.textContent.trim());
      table.querySelectorAll("tbody tr").forEach((row) => {
        if (row.querySelector(".fin-empty")) return;
        [...row.children].forEach((cell, index) => {
          cell.dataset.label = headers[index] || "";
        });
      });
    });
  };

  const applyRoleView = () => {
    const director = isDirector();
    const lock = $("#fin-lock");
    if (lock) lock.textContent = director ? "Diretoria" : "Operação · recepção";
    const exportButton = $("#fin-export");
    if (exportButton) exportButton.hidden = !director;
    const eyebrow = document.querySelector(".fin-head .pms-top__eyebrow");
    if (eyebrow) eyebrow.textContent = director ? "Diretoria · back office" : "Recepção · caixa e entradas";
    $$(".fin-head a").forEach((link) => {
      const url = new URL(link.getAttribute("href"), location.href);
      if (url.origin !== location.origin) return;
      url.searchParams.set("role", window.Hospede.role || "recepcao");
      link.href = `${url.pathname.split("/").pop()}${url.search}`;
    });
    const directorLink = $("#fin-directoria-link");
    if (directorLink) directorLink.hidden = !director;
    const budgetCard = $("#budget-title")?.closest(".fin-card");
    const approvalsCard = $("#approvals-title")?.closest(".fin-card");
    if (budgetCard) budgetCard.hidden = !director;
    if (approvalsCard) approvalsCard.hidden = !director;
    $("#fin-stats").classList.toggle("fin-stats--compact", !director);
  };

  const render = () => {
    renderStats();
    renderIncomes();
    if (isDirector()) {
      renderBudget();
      renderApprovals();
    } else {
      $("#fin-budget").innerHTML = "";
      $("#fin-approvals").innerHTML = "";
    }
    renderCash();
    renderRecent();
    renderExpenses();
    renderOrders();
    renderInvoices();
    renderLedger();
    renderSuppliers();
    labelTables();
  };

  const renderActive = () => {
    if (state.tab === "incomes") renderIncomes();
    else if (state.tab === "expenses") renderExpenses();
    else if (state.tab === "orders") renderOrders();
    else if (state.tab === "invoices") renderInvoices();
    else if (state.tab === "ledger") renderLedger();
    else if (state.tab === "suppliers") renderSuppliers();
    else render();
    labelTables();
  };

  const animateFinance = () => {
    const { animateNumbers, animateBars } = window.Hospede;
    if (state.tab === "overview") {
      animateNumbers($$("#fin-stats .fin-stat strong"));
      animateBars($$("#fin-budget .fin-budget__fill"), "width", 700, 55);
      animateBars($$("#fin-cash .fin-cash__bar i"), "width");
    } else if (state.tab === "incomes") {
      animateNumbers($$("#income-stats .fin-stat strong"));
    } else if (state.tab === "ledger") {
      animateNumbers($$("#ledger-stats .fin-stat strong"));
    }
  };

  const fillDialogOptions = () => {
    const finance = state.store.state.finance;
    $("#expense-supplier").innerHTML = supplierOptions("", true);
    $("#expense-category-input").innerHTML = options(state.store.financeCategoryList(), "Administrativo e TI");
    $("#expense-cost-center").innerHTML = options(finance.costCenters, "Operação do hotel");
    $("#order-supplier").innerHTML = supplierOptions("");
    $("#order-category").innerHTML = options(finance.budgets.map((item) => item.category), "Manutenção");
    $("#order-cost-center").innerHTML = options(finance.costCenters, "Operação do hotel");
    $("#ledger-debit").innerHTML = options(
      ["Despesas operacionais", ...finance.budgets.map((item) => item.category), "Fornecedores"],
      "Despesas operacionais"
    );
    $("#ledger-credit").innerHTML = options(["Caixa e bancos", "Fornecedores"], "Caixa e bancos");
  };

  const openExpenseDialog = () => {
    const form = $("#expense-form");
    form.reset();
    $("#expense-supplier").innerHTML = supplierOptions("", true);
    form.elements.due.value = state.store.state.finance.today;
    openDialog("expense-dialog");
  };

  const openOrderDialog = () => {
    const form = $("#order-form");
    form.reset();
    $("#order-supplier").innerHTML = supplierOptions("");
    openDialog("order-dialog");
  };

  const openInvoiceDialog = (poId = "") => {
    const form = $("#invoice-form");
    form.reset();
    const finance = state.store.state.finance;
    const candidates = finance.purchaseOrders.filter(
      (order) => order.status === "recebido" && !finance.invoices.some((invoice) => invoice.poId === order.id)
    );
    $("#invoice-po").innerHTML = candidates
      .map(
        (order) =>
          `<option value="${escapeHTML(order.id)}"${order.id === poId ? " selected" : ""}>${escapeHTML(order.id)} · ${escapeHTML(
            order.supplier
          )} · ${money(order.total)}</option>`
      )
      .join("");
    if (!candidates.length) {
      feedback("Nenhum pedido aprovado ou recebido para faturar.");
      return;
    }
    const selected = candidates.find((order) => order.id === poId) || candidates[0];
    form.elements.poId.value = selected.id;
    form.elements.amount.value = selected.total;
    form.elements.due.value = state.store.state.finance.today;
    form.elements.issued.value = state.store.state.finance.today;
    form.elements.file.value = `nf-${selected.id.toLowerCase()}-${state.tenant.slug}.pdf`;
    openDialog("invoice-dialog");
  };

  const openInvoiceView = (id) => {
    const invoice = state.store.state.finance.invoices.find((item) => item.id === id);
    if (!invoice) return;
    state.viewInvoiceId = id;
    $("#invoice-view-title").textContent = `Nota ${invoice.id}`;
    $("#invoice-view-body").innerHTML = `<div class="fin-view">
      <div class="fin-view__line"><span>Fornecedor</span><b>${escapeHTML(invoice.supplier)}</b></div>
      <div class="fin-view__line"><span>Pedido</span><b>${escapeHTML(invoice.poId || "—")}</b></div>
      <div class="fin-view__line"><span>Descrição</span><b>${escapeHTML(invoice.description)}</b></div>
      <div class="fin-view__line"><span>Emissão</span><b>${longDate(invoice.issued)}</b></div>
      <div class="fin-view__line"><span>Vencimento</span><b>${longDate(invoice.due)}</b></div>
      <div class="fin-view__line"><span>Valor</span><b>${money(invoice.amount)}</b></div>
      <div class="fin-view__line"><span>Status</span><b>${escapeHTML(statusLabel(invoice.status))}</b></div>
      <div class="fin-view__line"><span>Arquivo</span><b>${escapeHTML(invoice.file || "sem arquivo")}</b></div>
      <div class="fin-view__line"><span>Lançamento</span><b>${escapeHTML(invoice.entryId || "ainda não pago")}</b></div>
    </div>
    <p class="fin-hint">Documento simulado. O arquivo abaixo é gerado no navegador e não representa uma nota fiscal real.</p>`;
    openDialog("invoice-view");
  };

  const pdfSafe = (value) =>
    String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7E]/g, " ");

  const pdfEscape = (value) => pdfSafe(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

  const receiptPdf = (lines) => {
    const encoder = new TextEncoder();
    const chunks = [];
    const offsets = [];
    let length = 0;
    const write = (text) => {
      const bytes = encoder.encode(text);
      chunks.push(bytes);
      length += bytes.length;
    };
    const object = (id, body) => {
      offsets[id] = length;
      write(`${id} 0 obj\n${body}\nendobj\n`);
    };
    write("%PDF-1.4\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    object(
      3,
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"
    );
    object(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const content = [
      "BT",
      "/F1 11 Tf",
      "48 800 Td",
      ...lines.flatMap((line, index) => {
        const text = pdfEscape(line);
        return [`${index ? "0 -18 Td" : ""} (${text}) Tj`];
      }),
      "ET"
    ].join("\n");
    object(5, `<< /Length ${encoder.encode(content).length} >>\nstream\n${content}\nendstream`);
    const xref = length;
    write("xref\n0 6\n0000000000 65535 f \n");
    for (let id = 1; id <= 5; id += 1) {
      write(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
    }
    write(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(chunks, { type: "application/pdf" });
  };

  const downloadInvoice = () => {
    const invoice = state.store.state.finance.invoices.find((item) => item.id === state.viewInvoiceId);
    if (!invoice) return;
    const lines = [
      "HOSPEDE - FINANCEIRO",
      `Nota ${invoice.id} - ${invoice.supplier}`,
      `Pedido: ${invoice.poId || "-"}`,
      `Descricao: ${invoice.description}`,
      `Emissao: ${longDate(invoice.issued)}`,
      `Vencimento: ${longDate(invoice.due)}`,
      `Valor: ${money(invoice.amount)}`,
      `Status: ${statusLabel(invoice.status)}`,
      "",
      "Documento simulado da vitrine Hospede.",
      "Sem valor fiscal. Nao substitui a nota original."
    ];
    const blob = receiptPdf(lines);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${invoice.id}-comprovante.pdf`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const csvCell = (value) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csvRow = (values) => values.map(csvCell).join(";");

  const exportCSV = () => {
    if (!isDirector()) {
      toast("Exportação disponível apenas para a Diretoria.");
      return;
    }
    const finance = state.store.state.finance;
    const summary = state.store.financeSummary();
    const lines = [
      csvRow(["Financeiro", state.tenant.brand?.name || "Hotel", finance.period]),
      csvRow(["Indicador", "Valor"]),
      ...(isDirector()
        ? [
            csvRow(["Orçamento", summary.budget]),
            csvRow(["Pago", summary.paid]),
            csvRow(["Comprometido", summary.committed]),
            csvRow(["Aguardando", summary.pending]),
            csvRow(["Disponível", summary.available])
          ]
        : [
            csvRow(["Recebido", summary.incomeReceived]),
            csvRow(["Em aberto", summary.incomeOpen])
          ]),
      csvRow(["Saldo em caixa", summary.cash]),
      "",
      csvRow(["Entradas", "Descrição", "Origem", "Referência", "Vencimento", "Valor", "Status"]),
      ...(finance.incomes || []).map((item) =>
        csvRow([item.id, item.description, item.source, item.reference, item.due, item.amount, item.status])
      ),
      "",
      csvRow(["Despesas", "Descrição", "Fornecedor", "Categoria", "Vencimento", "Valor", "Status"]),
      ...finance.expenses.map((item) =>
        csvRow([item.id, item.description, supplierName(item), item.category, item.due, item.amount, item.status])
      ),
      "",
      csvRow(["Pedidos", "Fornecedor", "Descrição", "Origem", "Valor", "Status"]),
      ...finance.purchaseOrders.map((item) =>
        csvRow([item.id, item.supplier, item.description, item.source, item.total, item.status])
      ),
      "",
      csvRow(["Notas", "Fornecedor", "Pedido", "Valor", "Vencimento", "Status"]),
      ...finance.invoices.map((item) => csvRow([item.id, item.supplier, item.poId || "", item.amount, item.due, item.status])),
      "",
      csvRow(["Lançamentos", "Data", "Débito", "Crédito", "Valor", "Origem"]),
      ...finance.ledger.map((item) =>
        csvRow([item.description, item.date, item.debit, item.credit, item.amount, item.source])
      )
    ];
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `financeiro-${state.tenant.slug}-${finance.today}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    feedback("CSV do mês exportado.");
  };

  const importKey = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  const importPick = (record, aliases) => {
    const keys = Object.keys(record || {});
    for (const alias of aliases) {
      const wanted = importKey(alias);
      const found = keys.find((key) => {
        const current = importKey(key);
        return current === wanted || current.includes(wanted) || wanted.includes(current);
      });
      if (found && String(record[found] ?? "").trim()) return String(record[found]).trim();
    }
    return "";
  };

  const importAmount = (value) => {
    if (typeof value === "number") return value;
    let text = String(value ?? "").replace(/[^\d,.-]/g, "");
    if (!text) return 0;
    if (text.includes(",") && text.includes(".")) {
      text = text.lastIndexOf(",") > text.lastIndexOf(".")
        ? text.replace(/\./g, "").replace(",", ".")
        : text.replace(/,/g, "");
    } else if (text.includes(",")) {
      text = text.replace(/\./g, "").replace(",", ".");
    }
    const number = Number(text);
    return Number.isFinite(number) ? number : 0;
  };

  const importDate = (value) => {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
    const text = String(value ?? "").trim();
    if (!text) return "";
    let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
    match = /^(\d{2})[\/.-](\d{2})[\/.-](\d{4})/.exec(text);
    if (match) return `${match[3]}-${match[2]}-${match[1]}`;
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
  };

  const parseDelimited = (text) => {
    const clean = String(text || "").replace(/^\uFEFF/, "").trim();
    if (!clean) return [];
    const first = clean.split(/\r?\n/)[0] || "";
    const delimiter = [";", "\t", ","].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let index = 0; index < clean.length; index += 1) {
      const char = clean[index];
      if (quoted) {
        if (char === '"' && clean[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else if (char === '"') {
          quoted = false;
        } else {
          cell += char;
        }
      } else if (char === '"') {
        quoted = true;
      } else if (char === delimiter) {
        row.push(cell);
        cell = "";
      } else if (char === "\n") {
        row.push(cell);
        if (row.some((value) => String(value).trim())) rows.push(row);
        row = [];
        cell = "";
      } else if (char !== "\r") {
        cell += char;
      }
    }
    row.push(cell);
    if (row.some((value) => String(value).trim())) rows.push(row);
    return rows;
  };

  const recordsFromDelimited = (text, kind) => {
    const rows = parseDelimited(text);
    if (!rows.length) return [];
    const first = rows[0].map((value) => importKey(value));
    const hasHeader = first.some((value) => /descri|valor|fornecedor|data|nota|origem|amount/.test(value));
    const positional = {
      incomes: ["description", "source", "reference", "due", "amount", "method"],
      orders: ["supplier", "description", "amount", "delivery", "category", "costCenter"],
      invoices: ["supplier", "number", "amount", "issued", "due", "description"]
    }[kind];
    const headers = hasHeader ? rows[0] : positional;
    const data = hasHeader ? rows.slice(1) : rows;
    return data.map((cells) =>
      Object.fromEntries(headers.map((header, index) => [String(header || positional[index] || `col-${index}`), cells[index] ?? ""]))
    );
  };

  const xmlValue = (doc, names) => {
    const elements = [...doc.getElementsByTagName("*")];
    for (const name of names) {
      const wanted = name.toLowerCase();
      const found = elements.find((element) => element.localName?.toLowerCase() === wanted);
      if (found?.textContent?.trim()) return found.textContent.trim();
    }
    return "";
  };

  const recordsFromXml = (text) => {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror")) return [];
    const record = {
      supplier: xmlValue(doc, ["xNome", "nome", "fornecedor", "emitente", "prestador"]),
      number: xmlValue(doc, ["nNF", "numero", "número", "numeroNota"]),
      amount: xmlValue(doc, ["vNF", "vPag", "valor", "total", "amount", "montante"]),
      issued: xmlValue(doc, ["dhEmi", "dEmi", "dataEmissao", "emissao", "data"]),
      due: xmlValue(doc, ["dVenc", "vencimento", "due"]),
      description: xmlValue(doc, ["xProd", "natOp", "descricao", "descrição", "historico", "histórico"])
    };
    if (!record.amount) {
      const match = text.replace(/<[^>]+>/g, " ").match(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+\.\d{2})/);
      if (match) record.amount = match[1];
    }
    return [record];
  };

  const recordsFromOfx = (text) => {
    const blocks = String(text).split(/<STMTTRN>/i).slice(1);
    return blocks.map((block) => {
      const amount = /<TRNAMT>([^<]+)/i.exec(block)?.[1] || "";
      const date = /<DTPOSTED>(\d{4})(\d{2})(\d{2})/i.exec(block);
      const name = /<NAME>([^<]+)/i.exec(block)?.[1] || /<MEMO>([^<]+)/i.exec(block)?.[1] || "Lançamento OFX";
      return {
        description: name,
        amount,
        due: date ? `${date[1]}-${date[2]}-${date[3]}` : "",
        reference: /<FITID>([^<]+)/i.exec(block)?.[1] || ""
      };
    });
  };

  const recordsFromQif = (text) => {
    const records = [];
    let current = null;
    String(text).split(/\r?\n/).forEach((line) => {
      if (line.startsWith("!")) return;
      const type = line[0];
      const value = line.slice(1).trim();
      if (type === "D") {
        if (current) records.push(current);
        current = { due: importDate(value), description: "Lançamento QIF" };
      } else if (current && type === "T") current.amount = value;
      else if (current && type === "P") current.description = value;
      else if (current && type === "M") current.description = `${current.description} · ${value}`;
    });
    if (current) records.push(current);
    return records;
  };

  const recordsFromPdf = async (file) => {
    let pdfjsLib = null;
    try {
      pdfjsLib = await ensurePdf();
    } catch (_error) {
      pdfjsLib = null;
    }
    if (!pdfjsLib) return [{ description: file.name.replace(/\.[^.]+$/, ""), amount: "", due: "" }];
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
    let text = "";
    for (let pageNumber = 1; pageNumber <= Math.min(2, pdf.numPages); pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      text += `${content.items.map((item) => item.str).join(" ")}\n`;
    }
    const amount = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+\.\d{2})/.exec(text)?.[1] || "";
    const dates = [...text.matchAll(/(\d{2}\/\d{2}\/\d{4})/g)].map((match) => match[1]);
    const supplier =
      /(?:Fornecedor|Emitente)\s*:\s*(.+?)(?=\s+(?:Descri|Emiss|Venc|Valor|CNPJ|Nota|$))/i.exec(text)?.[1]?.trim() ||
      text.split(/\n/).map((line) => line.trim()).find((line) => line.length > 3)?.slice(0, 80) ||
      "";
    const number = /(?:Nota(?:\s+Fiscal)?|NF)\s*[:\s]*([0-9]{1,12})/i.exec(text)?.[1] || "";
    const description =
      /(?:Descri(?:cao|ção))\s*:\s*(.+?)(?=\s+(?:Emiss|Venc|Valor|$))/i.exec(text)?.[1]?.trim() ||
      file.name.replace(/\.[^.]+$/, "");
    return [
      {
        supplier,
        number,
        description,
        amount,
        issued: dates[0] || "",
        due: dates[1] || dates[0] || ""
      }
    ];
  };

  const recordsFromFile = async (file) => {
    const extension = String(file.name).split(".").pop().toLowerCase();
    if (["xlsx", "xls"].includes(extension)) {
      const XLSX = await ensureXlsx();
      if (!XLSX) throw new Error("Leitor de Excel indisponível.");
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true, sheetRows: 2000 });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      return XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
    }
    if (extension === "xml") return recordsFromXml(await file.text());
    if (extension === "ofx") return recordsFromOfx(await file.text());
    if (extension === "qif") return recordsFromQif(await file.text());
    if (extension === "pdf") return recordsFromPdf(file);
    if (file.type.startsWith("image/")) {
      return [{ description: file.name.replace(/\.[^.]+$/, ""), amount: "", due: "" }];
    }
    if (extension === "json") {
      const parsed = JSON.parse(await file.text());
      return Array.isArray(parsed) ? parsed : parsed.items || parsed.data || parsed.records || [parsed];
    }
    return recordsFromDelimited(await file.text(), state.importKind);
  };

  const supplierIdForName = (name) => {
    const wanted = importKey(name);
    if (!wanted) return "";
    return (
      state.store.state.finance.suppliers.find((supplier) => importKey(supplier.name) === wanted)?.id ||
      state.store.state.finance.suppliers.find((supplier) => importKey(supplier.name).includes(wanted))?.id ||
      ""
    );
  };

  const rowFromRecord = (record, file) => {
    const finance = state.store.state.finance;
    const description = importPick(record, ["descricao", "descrição", "description", "historico", "histórico", "memo", "name", "nome"]) || file.name.replace(/\.[^.]+$/, "");
    const amount = importAmount(importPick(record, ["valor", "value", "amount", "total", "montante"]));
    const due = importDate(importPick(record, ["vencimento", "due", "dtvenc", "data"])) || finance.today;
    const supplier = importPick(record, ["fornecedor", "supplier", "emitente", "prestador", "xNome"]);
    if (state.importKind === "incomes") {
      return {
        description,
        source: importPick(record, ["origem", "source", "tipo"]) || "Outros",
        reference: importPick(record, ["referencia", "referência", "reference", "documento", "doc", "numero", "número"]) || file.name,
        due,
        amount,
        method: importPick(record, ["forma", "method", "pagamento", "payment"]) || "Pix",
        file: file.name,
        needsReview: amount <= 0
      };
    }
    if (state.importKind === "orders") {
      return {
        supplierId: supplierIdForName(supplier),
        supplierName: supplier,
        description,
        category: importPick(record, ["categoria", "category"]) || "",
        costCenter: importPick(record, ["centro de custo", "centro", "costcenter", "cost center"]) || "Operação do hotel",
        delivery: importDate(importPick(record, ["entrega", "delivery", "prazo"])) || "",
        amount,
        file: file.name,
        needsReview: amount <= 0 || !supplierIdForName(supplier)
      };
    }
    return {
      supplier,
      number: importPick(record, ["numero", "número", "number", "nNF", "nota", "nf"]) || "",
      description,
      issued: importDate(importPick(record, ["emissao", "emissão", "issued", "data"])) || finance.today,
      due,
      amount,
      file: file.name,
      needsReview: amount <= 0
    };
  };

  const importSupplierOptions = (selected) =>
    `<option value="">Selecione</option>${state.store.state.finance.suppliers
      .map(
        (supplier) =>
          `<option value="${escapeHTML(supplier.id)}"${supplier.id === selected ? " selected" : ""}>${escapeHTML(
            supplier.name
          )}</option>`
      )
      .join("")}`;

  const renderImportPreview = () => {
    const host = $("#finance-import-preview");
    const button = $("#finance-import-run");
    if (!host) return;
    if (!state.importRows.length) {
      host.innerHTML = `<p class="fin-import__empty">Selecione um arquivo para ver a prévia.</p>`;
      if (button) {
        button.disabled = true;
        button.textContent = "Importar 0";
      }
      return;
    }
    const kind = state.importKind;
    const head =
      kind === "incomes"
        ? "<th>Descrição</th><th>Origem</th><th>Referência</th><th>Vencimento</th><th>Valor</th><th>Forma</th>"
        : kind === "orders"
          ? "<th>Fornecedor</th><th>Descrição</th><th>Categoria</th><th>Centro</th><th>Entrega</th><th>Valor</th>"
          : "<th>Fornecedor</th><th>Número</th><th>Emissão</th><th>Vencimento</th><th>Valor</th><th>Arquivo</th>";
    host.innerHTML = `<table class="fin-import__table"><thead><tr>${head}</tr></thead><tbody>${state.importRows
      .map((row, index) => {
        if (kind === "incomes") {
          return `<tr data-import-row="${index}" class="${row.needsReview ? "is-review" : ""}">
            <td><input data-field="description" aria-label="Descrição" value="${escapeHTML(row.description)}"></td>
            <td><input data-field="source" aria-label="Origem" value="${escapeHTML(row.source)}"></td>
            <td><input data-field="reference" aria-label="Referência" value="${escapeHTML(row.reference)}"></td>
            <td><input data-field="due" aria-label="Vencimento" type="date" value="${escapeHTML(row.due)}"></td>
            <td><input data-field="amount" aria-label="Valor" type="number" min="0.01" step="0.01" value="${row.amount || ""}"></td>
            <td><input data-field="method" aria-label="Forma de pagamento" value="${escapeHTML(row.method)}"></td>
          </tr>`;
        }
        if (kind === "orders") {
          return `<tr data-import-row="${index}" class="${row.needsReview ? "is-review" : ""}">
            <td><select data-field="supplierId" aria-label="Fornecedor">${importSupplierOptions(row.supplierId)}</select></td>
            <td><input data-field="description" aria-label="Descrição" value="${escapeHTML(row.description)}"></td>
            <td><input data-field="category" aria-label="Categoria" value="${escapeHTML(row.category || "")}"></td>
            <td><input data-field="costCenter" aria-label="Centro de custo" value="${escapeHTML(row.costCenter || "")}"></td>
            <td><input data-field="delivery" aria-label="Entrega" type="date" value="${escapeHTML(row.delivery || "")}"></td>
            <td><input data-field="amount" aria-label="Valor" type="number" min="0.01" step="0.01" value="${row.amount || ""}"></td>
          </tr>`;
        }
        return `<tr data-import-row="${index}" class="${row.needsReview ? "is-review" : ""}">
          <td><input data-field="supplier" aria-label="Fornecedor" value="${escapeHTML(row.supplier || "")}"></td>
          <td><input data-field="number" aria-label="Número da nota" value="${escapeHTML(row.number || "")}"></td>
          <td><input data-field="issued" aria-label="Emissão" type="date" value="${escapeHTML(row.issued || "")}"></td>
          <td><input data-field="due" aria-label="Vencimento" type="date" value="${escapeHTML(row.due || "")}"></td>
          <td><input data-field="amount" aria-label="Valor" type="number" min="0.01" step="0.01" value="${row.amount || ""}"></td>
          <td><input data-field="file" aria-label="Arquivo" value="${escapeHTML(row.file || "")}"></td>
        </tr>`;
      })
      .join("")}</tbody></table>`;
    updateImportSummary();
  };

  const collectImportRows = () =>
    $$("[data-import-row]").map((row) => {
      const value = (field) => row.querySelector(`[data-field="${field}"]`)?.value.trim() || "";
      return {
        description: value("description"),
        amount: Number(value("amount")) || 0,
        source: value("source"),
        reference: value("reference"),
        due: value("due"),
        method: value("method"),
        supplierId: value("supplierId"),
        supplier: value("supplier"),
        category: value("category"),
        costCenter: value("costCenter"),
        delivery: value("delivery"),
        number: value("number"),
        issued: value("issued"),
        file: value("file")
      };
    });

  const validImportRow = (row) =>
    row.amount > 0 &&
    (state.importKind === "invoices" || row.description) &&
    (state.importKind !== "orders" || row.supplierId) &&
    (state.importKind !== "invoices" || row.supplier);

  const updateImportSummary = () => {
    const rows = collectImportRows();
    const valid = rows.filter(validImportRow);
    const invalid = rows.length - valid.length;
    $("#finance-import-summary").textContent = `${rows.length} registro(s) de ${state.importFiles.length} arquivo(s)${
      invalid ? ` · ${invalid} para revisar` : ""
    }.`;
    const button = $("#finance-import-run");
    if (button) {
      button.disabled = state.importLoading || !valid.length;
      button.textContent = `Importar ${valid.length}`;
    }
  };

  const handleImportFiles = async (files) => {
    const selected = [...files];
    const oversized = selected.find((file) => file.size > 10 * 1024 * 1024);
    if (oversized) {
      toast(`${oversized.name}: arquivo acima de 10 MB. Reduza antes de importar.`);
      $("#finance-import-summary").textContent = "Importação cancelada: arquivo acima de 10 MB.";
      return;
    }
    if (selected.length > 10) {
      toast("Importe no máximo 10 arquivos por vez.");
      $("#finance-import-summary").textContent = "Importação cancelada: mais de 10 arquivos.";
      return;
    }
    state.importFiles = selected;
    state.importLoading = true;
    state.importRows = [];
    $("#finance-import-summary").textContent = "Lendo arquivos...";
    renderImportPreview();
    const rows = [];
    for (const file of state.importFiles) {
      try {
        const parsedRecords = await recordsFromFile(file);
        const records = parsedRecords.slice(0, 2000);
        if (parsedRecords.length > records.length) {
          toast(`${file.name}: importadas as primeiras 2.000 linhas.`);
        }
        if (!records.length) {
          rows.push(rowFromRecord({ description: file.name.replace(/\.[^.]+$/, "") }, file));
        } else {
          records.forEach((record) => rows.push(rowFromRecord(record, file)));
        }
      } catch (_error) {
        rows.push(rowFromRecord({ description: file.name.replace(/\.[^.]+$/, "") }, file));
      }
    }
    state.importRows = rows;
    state.importLoading = false;
    renderImportPreview();
  };

  const openImportDialog = (kind) => {
    state.importKind = kind;
    state.importFiles = [];
    state.importRows = [];
    state.importLoading = false;
    $("#finance-import-title").textContent =
      kind === "incomes" ? "Importar entradas" : kind === "orders" ? "Importar pedidos" : "Importar notas";
    $("#finance-import-files").value = "";
    $("#finance-import-summary").textContent = "Nenhum arquivo selecionado.";
    $("#finance-import-preview").innerHTML = `<p class="fin-import__empty">Selecione PDF, XML, Excel, CSV, OFX, JSON ou imagem.</p>`;
    $("#finance-import-run").disabled = true;
    $("#finance-import-run").textContent = "Importar 0";
    openDialog("finance-import-dialog");
  };

  const runImport = () => {
    const rows = collectImportRows();
    const valid = rows.filter(validImportRow);
    if (!valid.length) {
      feedback("Preencha valor e campos obrigatórios antes de importar.");
      return;
    }
    if (valid.length !== rows.length) {
      feedback("Há linhas com valor ou fornecedor pendente. Corrija antes de importar.");
      return;
    }
    let imported = 0;
    valid.forEach((row) => {
      let result = null;
      if (state.importKind === "incomes") {
        result = state.store.createIncome({
          description: row.description,
          source: row.source || "Outros",
          reference: row.reference,
          amount: row.amount,
          due: row.due || state.store.state.finance.today,
          method: row.method || "Pix"
        });
      } else if (state.importKind === "orders") {
        result = state.store.createPurchaseOrder({
          supplierId: row.supplierId,
          description: row.description,
          category: row.category || "Compras",
          costCenter: row.costCenter || "Operação do hotel",
          amount: row.amount,
          delivery: row.delivery || "",
          note: "Importado"
        });
      } else {
        result = state.store.importInvoice({
          supplier: row.supplier,
          number: row.number,
          description: row.description,
          amount: row.amount,
          issued: row.issued || state.store.state.finance.today,
          due: row.due || state.store.state.finance.today,
          file: row.file || "nota-importada.pdf"
        });
      }
      if (result) imported += 1;
    });
    $("#finance-import-dialog").close();
    render();
    feedback(`${imported} registro(s) importado(s) para ${state.importKind === "incomes" ? "entradas" : state.importKind === "orders" ? "pedidos" : "notas"}.`);
  };

  const handleAction = (button) => {
    const approveExpense = button.dataset.approveExpense;
    const payExpense = button.dataset.payExpense;
    const approveOrder = button.dataset.approveOrder;
    const receiveOrder = button.dataset.receiveOrder;
    const invoiceOrder = button.dataset.invoiceOrder;
    const checkInvoice = button.dataset.checkInvoice;
    const payInvoice = button.dataset.payInvoice;
    const viewInvoice = button.dataset.viewInvoice;
    const receiveIncome = button.dataset.receiveIncome;
    if (receiveIncome) {
      const result = state.store.receiveIncome(receiveIncome);
      feedback(result ? "Entrada recebida. O lançamento entrou no caixa." : "Esta entrada já foi recebida.");
    } else if (approveExpense) {
      const result = state.store.approveExpense(approveExpense);
      feedback(result ? "Despesa aprovada e comprometida no orçamento." : "Não foi possível aprovar esta despesa.");
    } else if (payExpense) {
      const result = state.store.payExpense(payExpense);
      feedback(result ? "Despesa paga. O lançamento entrou no caixa." : "Aprove a despesa antes de pagar.");
    } else if (approveOrder) {
      const result = state.store.approvePurchaseOrder(approveOrder);
      feedback(result ? "Pedido aprovado. O valor entrou como comprometido." : "Este pedido não está aguardando aprovação.");
    } else if (receiveOrder) {
      const result = state.store.receivePurchaseOrder(receiveOrder);
      feedback(result ? "Pedido recebido. A nota já pode ser registrada." : "Não foi possível receber este pedido.");
    } else if (invoiceOrder) {
      openInvoiceDialog(invoiceOrder);
      return;
    } else if (checkInvoice) {
      const result = state.store.checkInvoice(checkInvoice);
      feedback(result ? "Nota conferida. O pagamento está liberado." : "Esta nota não está mais lançada.");
    } else if (payInvoice) {
      const result = state.store.payInvoice(payInvoice);
      feedback(result ? "Nota paga. Pedido quitado e caixa atualizado." : "Esta nota já está paga.");
    } else if (viewInvoice) {
      openInvoiceView(viewInvoice);
      return;
    }
    render();
  };

  ready.then(({ tenant }) => {
    if (window.Hospede.requireConsagrado(tenant, "Financeiro")) return;
    const role = window.Hospede.role || "recepcao";
    if (!["recepcao", "diretoria"].includes(role)) {
      const main = document.querySelector("main");
      if (main) {
        main.innerHTML = `<section class="container fin-guard"><p class="pms-top__eyebrow">Acesso restrito</p><h1>Financeiro disponível para recepção e diretoria.</h1><p class="lede">O papel atual (${escapeHTML(role)}) não pode ver caixa, aprovações ou pagamentos. Volte ao painel com um perfil autorizado.</p><a class="pms-btn pms-btn--primary" href="pms.html?tenant=${encodeURIComponent(tenant.slug)}&role=recepcao">Abrir como recepção</a></section>`;
      }
      return;
    }
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    fillDialogOptions();
    fillFilters();
    applyRoleView();
    render();
    requestAnimationFrame(animateFinance);

    $$("[data-fin-tab]").forEach((button) => {
      button.tabIndex = button.dataset.finTab === state.tab ? 0 : -1;
      button.addEventListener("click", () => setTab(button.dataset.finTab));
    });
    $(".fin-tabs")?.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const tabs = $$("[data-fin-tab]");
      const index = tabs.indexOf(document.activeElement);
      if (index === -1) return;
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      setTab(tabs[next].dataset.finTab);
      tabs[next].focus();
    });
    ["income-status", "income-source", "expense-status", "expense-category", "order-status", "order-source", "invoice-status", "ledger-account", "supplier-category", "supplier-status"].forEach(
      (id) => {
        const element = document.getElementById(id);
        if (element) element.addEventListener("change", renderActive);
      }
    );
    $$("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => closeDialog(button)));
    document.addEventListener("click", (event) => {
      const button = event.target.closest(
        "[data-receive-income],[data-approve-expense],[data-pay-expense],[data-approve-order],[data-receive-order],[data-invoice-order],[data-check-invoice],[data-pay-invoice],[data-view-invoice]"
      );
      if (button) handleAction(button);
    });

    $("#import-incomes").addEventListener("click", () => openImportDialog("incomes"));
    $("#import-orders").addEventListener("click", () => openImportDialog("orders"));
    $("#import-invoices").addEventListener("click", () => openImportDialog("invoices"));
    $("#finance-import-files").addEventListener("change", (event) => handleImportFiles(event.target.files));
    $("#finance-import-preview").addEventListener("input", updateImportSummary);
    $("#finance-import-preview").addEventListener("change", updateImportSummary);
    $("#finance-import-run").addEventListener("click", runImport);

    $("#new-income").addEventListener("click", () => {
      const form = $("#income-form");
      form.reset();
      form.elements.due.value = state.store.state.finance.today;
      openDialog("income-dialog");
    });
    $("#new-expense").addEventListener("click", openExpenseDialog);
    $("#new-order").addEventListener("click", openOrderDialog);
    $("#new-invoice").addEventListener("click", () => openInvoiceDialog(""));
    $("#new-ledger").addEventListener("click", () => {
      const form = $("#ledger-form");
      form.reset();
      form.elements.date.value = state.store.state.finance.today;
      openDialog("ledger-dialog");
    });
    const openSupplierDialog = (supplier = null) => {
      const form = $("#supplier-form");
      form.reset();
      form.dataset.supplierId = supplier?.id || "";
      $("#supplier-dialog-title").textContent = supplier ? "Editar fornecedor" : "Novo fornecedor";
      if (supplier) {
        form.elements.name.value = supplier.name || "";
        form.elements.category.value = supplier.category || "";
        form.elements.contact.value = supplier.contact || "";
        form.elements.phone.value = supplier.phone || "";
        form.elements.whatsapp.value = supplier.whatsapp || "";
        form.elements.email.value = supplier.email || "";
        form.elements.note.value = supplier.note || "";
      }
      openDialog("supplier-dialog");
    };
    $("#new-supplier").addEventListener("click", () => openSupplierDialog());
    $("#fin-export").addEventListener("click", exportCSV);
    $("#invoice-download").addEventListener("click", downloadInvoice);

    $("#income-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget).entries());
      const result = state.store.createIncome(data);
      if (!result) {
        feedback("Informe descrição e valor maiores que zero.");
        return;
      }
      event.currentTarget.closest("dialog").close();
      feedback(`Entrada ${result.id} registrada como prevista.`);
      render();
    });
    $("#expense-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget).entries());
      const result = state.store.createExpense(data);
      if (!result) {
        feedback("Informe descrição e valor maiores que zero.");
        return;
      }
      event.currentTarget.closest("dialog").close();
      feedback(`Despesa ${result.id} registrada.`);
      render();
    });
    $("#order-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget).entries());
      const result = state.store.createPurchaseOrder(data);
      if (!result) {
        feedback("Escolha um fornecedor e informe um valor maior que zero.");
        return;
      }
      event.currentTarget.closest("dialog").close();
      feedback(`Pedido ${result.id} registrado e enviado para aprovação.`);
      render();
    });
    $("#invoice-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget).entries());
      if (!data.poId) {
        feedback("Escolha o pedido vinculado à nota.");
        return;
      }
      const result = state.store.registerInvoice(data);
      if (!result) {
        feedback("O pedido precisa estar recebido, sem nota, e o valor deve fechar com o pedido.");
        return;
      }
      event.currentTarget.closest("dialog").close();
      feedback(`Nota ${result.id} registrada. O pedido está faturado.`);
      render();
    });
    $("#ledger-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget).entries());
      const result = state.store.addLedger(data);
      if (!result) {
        feedback("Informe contas de débito e crédito e um valor maior que zero.");
        return;
      }
      event.currentTarget.closest("dialog").close();
      feedback(`Lançamento ${result.id} registrado.`);
      render();
    });
    $("#supplier-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget).entries());
      const id = event.currentTarget.dataset.supplierId;
      const result = id ? state.store.updateSupplier(id, data) : state.store.addSupplier(data);
      if (!result) {
        feedback(id ? "Informe o nome do fornecedor." : "Informe o nome. Fornecedor já cadastrado não é duplicado.");
        return;
      }
      event.currentTarget.closest("dialog").close();
      event.currentTarget.dataset.supplierId = "";
      fillDialogOptions();
      fillFilters();
      feedback(`${result.name} ${id ? "atualizado" : "cadastrado"}.`);
      render();
    });

    document.addEventListener("click", (event) => {
      const edit = event.target.closest("[data-edit-supplier]");
      if (edit) {
        const supplier = supplierById(edit.dataset.editSupplier);
        if (supplier) openSupplierDialog(supplier);
        return;
      }
      const toggle = event.target.closest("[data-toggle-supplier]");
      if (toggle) {
        const supplier = state.store.setSupplierStatus(toggle.dataset.toggleSupplier, toggle.dataset.nextStatus);
        if (supplier) {
          feedback(`${supplier.name} ${supplier.status === "ativo" ? "reativado" : "desativado"}.`);
          render();
        }
        return;
      }
      const removeCategory = event.target.closest("[data-remove-category]");
      if (removeCategory) {
        const name = removeCategory.dataset.removeCategory;
        if (!window.confirm(`Excluir a categoria "${name}"?`)) return;
        const removed = state.store.removeCategory(name);
        feedback(removed ? `Categoria "${name}" excluída.` : "Categoria em uso. Reclassifique antes de excluir.");
        if (removed) render();
        return;
      }
      const removeCenter = event.target.closest("[data-remove-center]");
      if (removeCenter) {
        const name = removeCenter.dataset.removeCenter;
        if (!window.confirm(`Excluir o centro de custo "${name}"?`)) return;
        const removed = state.store.removeCostCenter(name);
        feedback(removed ? `Centro "${name}" excluído.` : "Centro em uso. Reclassifique antes de excluir.");
        if (removed) render();
      }
    });

    document.addEventListener("submit", (event) => {
      const add = event.target.closest("[data-master-add]");
      if (add) {
        event.preventDefault();
        const name = add.elements.name.value;
        const result =
          add.dataset.masterAdd === "category"
            ? state.store.addCategory(name)
            : state.store.addCostCenter(name);
        feedback(result ? `"${result}" cadastrado.` : "Informe um nome novo e único.");
        if (result) {
          add.reset();
          fillDialogOptions();
          fillFilters();
          render();
        }
        return;
      }
      const categoryRow = event.target.closest("[data-category-row]");
      if (categoryRow) {
        event.preventDefault();
        const result = state.store.renameCategory(
          categoryRow.dataset.categoryRow,
          categoryRow.elements.name.value
        );
        feedback(result ? "Categoria atualizada." : "Nome inválido ou já existente.");
        if (result) {
          fillDialogOptions();
          fillFilters();
          render();
        }
        return;
      }
      const centerRow = event.target.closest("[data-center-row]");
      if (centerRow) {
        event.preventDefault();
        const result = state.store.renameCostCenter(
          centerRow.dataset.centerRow,
          centerRow.elements.name.value
        );
        feedback(result ? "Centro de custo atualizado." : "Nome inválido ou já existente.");
        if (result) {
          fillDialogOptions();
          fillFilters();
          render();
        }
      }
    });

    $("#invoice-po").addEventListener("change", (event) => {
      const order = state.store.state.finance.purchaseOrders.find((item) => item.id === event.target.value);
      if (order) {
        $("#invoice-form").elements.amount.value = order.total;
        $("#invoice-form").elements.file.value = `nf-${order.id.toLowerCase()}-${state.tenant.slug}.pdf`;
      }
    });
    $("#expense-supplier").addEventListener("change", (event) => applySupplierCategory(event.target.value, "expense-category-input"));
    $("#order-supplier").addEventListener("change", (event) => applySupplierCategory(event.target.value, "order-category"));

    state.store.subscribe(() => {
      fillFilters();
      render();
    });
    state.store.onStorage();
  });
})();
