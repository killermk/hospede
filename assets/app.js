/* Hóspede, camada de leitura do dossiê.
   Dados em JSON; nenhuma dependência externa. */

(function () {
  "use strict";

  document.documentElement.classList.add("js");

  // Se qualquer script falhar, o conteúdo volta a ser visível por padrão.
  const showAllOnFailure = () => document.documentElement.classList.remove("js");
  window.addEventListener("error", showAllOnFailure);
  window.addEventListener("unhandledrejection", showAllOnFailure);

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const escapeHTML = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");

  const stateClass = (state) => {
    const key = String(state || "").toLowerCase();
    if (key.startsWith("confirm")) return "confirmed";
    if (key.startsWith("valid") || key.startsWith("em andamento")) return "validated";
    if (key.startsWith("propost") || key.startsWith("proposal")) return "proposed";
    if (key.startsWith("hipot") || key.startsWith("hypoth")) return "hypothesis";
    if (key.startsWith("bloq") || key.startsWith("block")) return "blocked";
    return "pending";
  };

  const chip = (state, extra = "") =>
    `<span class="chip chip--${stateClass(state)} ${extra}">${escapeHTML(state)}</span>`;

  const revealNow = (root = document) => {
    $$("[data-reveal]", root).forEach((el) => el.classList.add("is-visible"));
  };

  const load = async (path) => {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error(`Falha ao carregar ${path}`);
    return response.json();
  };

  /* ---------- navegação ---------- */

  const currentPage = location.pathname.split("/").pop() || "index.html";
  $$("[data-nav]").forEach((link) => {
    if (link.getAttribute("href") === currentPage) {
      link.setAttribute("aria-current", "page");
    }
  });
  $$("[data-year]").forEach((el) => (el.textContent = String(new Date().getFullYear())));

  const navToggle = $(".nav-toggle");
  const nav = $("#site-nav");
  if (navToggle && nav) {
    navToggle.addEventListener("click", () => {
      const open = navToggle.getAttribute("aria-expanded") === "true";
      navToggle.setAttribute("aria-expanded", String(!open));
      navToggle.setAttribute("aria-label", !open ? "Fechar menu" : "Abrir menu");
      nav.dataset.open = String(!open);
    });
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) {
        navToggle.setAttribute("aria-expanded", "false");
        navToggle.setAttribute("aria-label", "Abrir menu");
        nav.dataset.open = "false";
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && nav.dataset.open === "true") {
        navToggle.setAttribute("aria-expanded", "false");
        nav.dataset.open = "false";
        navToggle.focus();
      }
    });
  }

  /* ---------- trilho de seções ---------- */

  const buildRail = () => {
    const main = $("main");
    const header = $(".site-header");
    if (!main || !header) return;

    const sections = $$(":scope > section", main).filter(
      (section) => !section.classList.contains("hero")
    );
    if (!sections.length) return;

    const slug = (text) =>
      text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 42) || "secao";

    const items = sections.map((section, index) => {
      const heading = section.querySelector("h1, h2");
      const indexEl = section.querySelector(".index");
      const indexMatch = indexEl && indexEl.textContent.match(/^\s*\d{2}\s*\/\s*(.+)$/);
      const explicitLabel = section.dataset.railLabel;
      const label = explicitLabel
        ? explicitLabel
        : indexMatch
          ? indexMatch[1].trim()
          : (heading ? heading.textContent : `Seção ${index + 1}`).trim().replace(/\s+/g, " ");
      const base = slug(label);
      let id = section.id || base;
      if (document.getElementById(id) && section.id !== id) id = `${base}-${index + 1}`;
      section.id = id;
      return { id, label, index };
    });

    const rail = document.createElement("nav");
    rail.className = "page-rail";
    rail.setAttribute("aria-label", "Seções desta página");
    rail.innerHTML = `<div class="container page-rail__inner"><span class="page-rail__tag">Board / Fase 0</span>${items
      .map(
        (item) =>
          `<a href="#${item.id}" data-rail-link="${item.id}"><span>${String(item.index + 1).padStart(2, "0")}</span>${escapeHTML(item.label)}</a>`
      )
      .join("")}</div>`;
    header.insertAdjacentElement("afterend", rail);

    const links = $$("[data-rail-link]", rail);
    const setActive = (id) => {
      links.forEach((link) => {
        const active = link.dataset.railLink === id;
        if (active) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      });
    };

    setActive(items[0].id);

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
          if (visible[0]) setActive(visible[0].target.id);
        },
        { rootMargin: "-30% 0px -55% 0px", threshold: [0, 0.15, 0.4, 0.75] }
      );
      sections.forEach((section) => observer.observe(section));
    }
  };

  buildRail();

  /* ---------- tabelas roláveis por teclado ---------- */

  $$(".table-wrap").forEach((wrap) => {
    const caption = wrap.querySelector("caption");
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "region");
    wrap.setAttribute("aria-label", caption ? caption.textContent.trim() : "Tabela com rolagem horizontal");
    const hint = document.createElement("p");
    hint.className = "table-hint";
    hint.textContent = "Tabela rolável na horizontal. Arraste para ver as colunas.";
    wrap.parentNode.insertBefore(hint, wrap);
  });

  /* ---------- revelação ---------- */

  const reveal = $$("[data-reveal]");
  if ("IntersectionObserver" in window && reveal.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    reveal.forEach((el) => observer.observe(el));
  } else {
    reveal.forEach((el) => el.classList.add("is-visible"));
  }

  /* ---------- site ---------- */

  const applySite = (site) => {
    $$("[data-site='brand']").forEach((el) => (el.textContent = site.brand));
    $$("[data-site='descriptor']").forEach((el) => (el.textContent = site.descriptor));
    $$("[data-site='phase']").forEach((el) => (el.textContent = site.phase));
    $$("[data-site='updated']").forEach((el) => (el.textContent = site.updatedLabel));
    $$("[data-site='window']").forEach((el) => (el.textContent = site.windowLabel));
    $$("[data-site='publicUrl']").forEach((el) => {
      el.textContent = site.publicUrl;
      el.href = site.publicUrl;
    });
    $$("[data-count='fronts']").forEach((el) => (el.textContent = site.counts.fronts));
    $$("[data-count='radar']").forEach((el) => (el.textContent = site.counts.radar));
    $$("[data-count='vendors']").forEach((el) => (el.textContent = site.counts.vendors));
    $$("[data-count='sources']").forEach((el) => (el.textContent = site.counts.sources));
    $$("[data-count='decisions']").forEach((el) => (el.textContent = site.counts.decisions));
  };

  /* ---------- radar ---------- */

  const renderRadar = (items) => {
    const root = $("[data-radar]");
    if (!root) return;
    const filterRoot = $("[data-radar-filters]");
    const countRoot = $("[data-radar-count]");
    const tags = ["Todos", ...new Set(items.flatMap((item) => item.tags || []))];
    const priority = ["MCP", "PMS", "Distribuição por IA", "Governança de IA", "Operação", "Permissões"];
    const primary = tags.filter((tag) => tag === "Todos" || priority.includes(tag));
    const rest = tags.filter((tag) => !primary.includes(tag));
    let active = "Todos";

    const draw = () => {
      const visible = active === "Todos" ? items : items.filter((item) => (item.tags || []).includes(active));
      root.innerHTML = visible
        .map(
          (item, index) => `
        <article class="radar-item" data-reveal style="--reveal-delay:${Math.min(index * 45, 240)}ms">
          <div class="radar-item__date">
            ${escapeHTML(item.date)}
            <span>${escapeHTML(item.type)}</span>
          </div>
          <div>
            <h3>${escapeHTML(item.title)}</h3>
            <p>${escapeHTML(item.summary)}</p>
            <p class="mt-2"><strong>Por que importa:</strong> ${escapeHTML(item.why)}</p>
            <div class="radar-item__tags">
              ${(item.tags || []).map((tag) => `<span class="tag">${escapeHTML(tag)}</span>`).join("")}
            </div>
          </div>
          <div class="radar-item__side">
            ${chip(item.evidence)}
            <span>${escapeHTML(item.vendor)}</span>
            <span>${escapeHTML(item.maturity || "")}</span>
            <a href="${escapeHTML(item.source)}" target="_blank" rel="noopener">Fonte ↗</a>
          </div>
        </article>`
        )
        .join("");
      if (countRoot) countRoot.textContent = `${visible.length} de ${items.length} sinais`;
      // reaplica a revelação nos novos nós
      $$("[data-reveal]", root).forEach((el) => {
        if ("IntersectionObserver" in window) {
          const obs = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                entry.target.classList.add("is-visible");
                obs.unobserve(entry.target);
              }
            });
          }, { threshold: 0.05 });
          obs.observe(el);
        } else {
          el.classList.add("is-visible");
        }
      });
    };

    if (filterRoot) {
      filterRoot.innerHTML =
        primary
          .map(
            (tag) =>
              `<button class="filter-btn" type="button" aria-pressed="${tag === active}" data-tag="${escapeHTML(tag)}">${escapeHTML(tag)}</button>`
          )
          .join("") +
        (rest.length
          ? `<details class="filter-more"><summary>Mais temas (${rest.length})</summary><div class="filter-more__list">${rest
              .map(
                (tag) =>
                  `<button class="filter-btn" type="button" aria-pressed="${tag === active}" data-tag="${escapeHTML(tag)}">${escapeHTML(tag)}</button>`
              )
              .join("")}</div></details>`
          : "");
      filterRoot.addEventListener("click", (event) => {
        const button = event.target.closest("[data-tag]");
        if (!button) return;
        active = button.dataset.tag;
        $$("[data-tag]", filterRoot).forEach((el) =>
          el.setAttribute("aria-pressed", String(el.dataset.tag === active))
        );
        draw();
      });
    }

    draw();
  };

  /* ---------- benchmark ---------- */

  const renderBenchmark = (data) => {
    const root = $("[data-benchmark]");
    if (!root) return;
    const filterRoot = $("[data-benchmark-filters]");
    const search = $("[data-benchmark-search]") || $("#benchmark-search");
    const countRoot = $("[data-benchmark-count]");
    const categories = [{ id: "all", label: "Todos" }, ...data.categories];
    let active = "all";
    let query = "";

    const draw = () => {
      const rows = data.vendors.filter((vendor) => {
        const inCategory = active === "all" || vendor.category === active;
        const haystack = `${vendor.name} ${vendor.origin} ${vendor.capabilities} ${vendor.limits} ${vendor.api}`.toLowerCase();
        return inCategory && (!query || haystack.includes(query.toLowerCase()));
      });
      root.innerHTML = rows.length
        ? rows
        .map(
          (vendor) => `
        <tr>
          <td>${escapeHTML(vendor.name)}<span class="sub">${escapeHTML(vendor.segment || "")}</span></td>
          <td>${escapeHTML(vendor.origin)}</td>
          <td>${escapeHTML(vendor.capabilities)}</td>
          <td>${escapeHTML(vendor.limits)}</td>
          <td>${escapeHTML(vendor.api)}</td>
          <td>${escapeHTML(vendor.price)}</td>
          <td>${chip(vendor.evidence)}<span class="sub"><a class="url" href="${escapeHTML(vendor.source)}" target="_blank" rel="noopener">${escapeHTML(vendor.sourceLabel || "Fonte")} ↗</a></span></td>
          <td>${escapeHTML(vendor.gap || "")}</td>
        </tr>`
        )
        .join("")
        : `<tr><td colspan="8">Nenhum fornecedor para “${escapeHTML(query)}”. Limpe a busca para ver os 43.</td></tr>`;
      if (countRoot) countRoot.textContent = `${rows.length} de ${data.vendors.length} fornecedores`;
    };

    if (filterRoot) {
      filterRoot.innerHTML = categories
        .map(
          (category) =>
            `<button class="filter-btn" type="button" aria-pressed="${category.id === active}" data-category="${category.id}">${escapeHTML(category.label)}</button>`
        )
        .join("");
      filterRoot.addEventListener("click", (event) => {
        const button = event.target.closest("[data-category]");
        if (!button) return;
        active = button.dataset.category;
        $$("[data-category]", filterRoot).forEach((el) =>
          el.setAttribute("aria-pressed", String(el.dataset.category === active))
        );
        draw();
      });
    }

    if (search) {
      search.addEventListener("input", (event) => {
        query = event.target.value.trim();
        draw();
      });
    }

    draw();
  };

  /* ---------- decisões ---------- */

  const renderDecisions = (items) => {
    const root = $("[data-decisions]");
    if (!root) return;
    root.innerHTML = items
      .map(
        (item) => `
      <article class="card" data-reveal>
        <div class="card__index">${escapeHTML(item.id)} / ${escapeHTML(item.owner)}</div>
        <h3>${escapeHTML(item.title)}</h3>
        <p>${escapeHTML(item.question)}</p>
        <p class="small">${escapeHTML(item.why)}</p>
        <div class="callout callout--green mt-3"><strong>O que falta para decidir</strong>${escapeHTML(item.needed)}</div>
        <div class="card__foot">${chip(item.status)}<span>Decisão registrada</span></div>
      </article>`
      )
      .join("");
    revealNow(root);
  };

  /* ---------- escopo ---------- */

  const renderScope = (data) => {
    const phasesRoot = $("[data-phases]");
    if (phasesRoot) {
      phasesRoot.innerHTML = data.phases
        .map(
          (phase) => `
        <article class="phase" data-reveal>
          <span class="phase__num">FASE ${escapeHTML(phase.num)} / ${escapeHTML(phase.window)}</span>
          <h3>${escapeHTML(phase.title)}</h3>
          <p>${escapeHTML(phase.scope)}</p>
          <div class="phase__gate"><strong>Gate:</strong> ${escapeHTML(phase.gate)}</div>
          <div>${chip(phase.state)}</div>
        </article>`
        )
        .join("");
    }

    const gatesRoot = $("[data-gates]");
    if (gatesRoot) {
      gatesRoot.innerHTML = data.gates
        .map(
          (gate) => `
        <div class="state">
          <h3>${escapeHTML(gate.title)}</h3>
          <p>${escapeHTML(gate.text)}</p>
          <div class="mt-2">${chip(gate.status)}</div>
        </div>`
        )
        .join("");
    }

    const outRoot = $("[data-out-of-scope]");
    if (outRoot) {
      outRoot.innerHTML = data.outOfScope
        .map((item) => `<li>${escapeHTML(item)}</li>`)
        .join("");
    }

    const wedgeRoot = $("[data-wedge]");
    if (wedgeRoot) {
      wedgeRoot.innerHTML = `
        <p class="lede">${escapeHTML(data.wedge.title)}</p>
        <p class="body mt-3">${escapeHTML(data.wedge.text)}</p>
        <div class="callout callout--copper mt-4"><strong>O que este produto não é</strong>${data.wedge.not
          .map((item) => `<span class="small">- ${escapeHTML(item)}</span>`)
          .join("<br>")}</div>`;
    }

    revealNow(document);
  };

  /* ---------- fontes ---------- */

  const renderSources = (data) => {
    const root = $("[data-sources]");
    if (!root) return;
    const filterRoot = $("[data-sources-filters]");
    const countRoot = $("[data-sources-count]");
    const categories = [{ id: "all", label: "Todas" }, ...data.categories];
    let active = "all";

    const draw = () => {
      const rows = data.sources.filter((source) => active === "all" || source.category === active);
      root.innerHTML = rows
        .map(
          (source) => `
        <article class="source">
          <div class="source__date">${escapeHTML(source.date)}</div>
          <div class="source__title">
            <a href="${escapeHTML(source.url)}" target="_blank" rel="noopener">${escapeHTML(source.title)}</a>
            <div class="source__meta">${escapeHTML(source.publisher)}, ${escapeHTML(source.type)}, consulta ${escapeHTML(source.accessed)}</div>
          </div>
          <div class="source__meta">${escapeHTML(source.note || "")}</div>
        </article>`
        )
        .join("");
      if (countRoot) countRoot.textContent = `${rows.length} de ${data.sources.length} fontes`;
    };

    if (filterRoot) {
      filterRoot.innerHTML = categories
        .map(
          (category) =>
            `<button class="filter-btn" type="button" aria-pressed="${category.id === active}" data-source-category="${category.id}">${escapeHTML(category.label)}</button>`
        )
        .join("");
      filterRoot.addEventListener("click", (event) => {
        const button = event.target.closest("[data-source-category]");
        if (!button) return;
        active = button.dataset.sourceCategory;
        $$("[data-source-category]", filterRoot).forEach((el) =>
          el.setAttribute("aria-pressed", String(el.dataset.sourceCategory === active))
        );
        draw();
      });
    }

    draw();
  };

  /* ---------- boot ---------- */

  const boot = async () => {
    try {
      const site = await load("assets/data/site.json");
      applySite(site);
    } catch (error) {
      console.warn(error);
    }

    const tasks = [
      load("assets/data/radar.json").then(renderRadar).catch((error) => console.warn(error)),
      load("assets/data/benchmark.json").then(renderBenchmark).catch((error) => console.warn(error)),
      load("assets/data/decisions.json").then(renderDecisions).catch((error) => console.warn(error)),
      load("assets/data/scope.json").then(renderScope).catch((error) => console.warn(error)),
      load("assets/data/sources.json").then(renderSources).catch((error) => console.warn(error))
    ];

    await Promise.allSettled(tasks);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
