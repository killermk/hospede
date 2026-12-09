/* Hóspede Demo, shell compartilhado.
   Carrega o tenant, aplica o tema, monta a barra de demonstração e expõe
   utilidades para as páginas. Sem backend: JSON remoto com fallback local. */

(function () {
  "use strict";

  document.documentElement.classList.add("js");

  const params = new URLSearchParams(location.search);
  const fullscreenKey = "hospede:demo:fullscreen";
  const isEmbed = params.get("embed") === "1" || window.self !== window.top;
  const wantsFullscreen = (() => {
    if (isEmbed) return true;
    if (params.get("full") === "1") {
      try {
        localStorage.setItem(fullscreenKey, "1");
      } catch (_error) {
        /* modo CSS segue ativo nesta página */
      }
      return true;
    }
    try {
      return localStorage.getItem(fullscreenKey) === "1";
    } catch (_error) {
      return false;
    }
  })();
  if (wantsFullscreen) document.body.classList.add("is-fullscreen");
  const slugPattern = /^[a-z0-9-]{1,48}$/;
  const requestedSlug = (() => {
    const raw = params.get("tenant");
    return raw && slugPattern.test(raw) ? raw : null;
  })();
  const isPreview = params.get("preview") === "1";
  const currentPage = location.pathname.split("/").pop() || "index.html";
  const chrome = document.body.dataset.chrome || "sales";
  const storedRole = (() => {
    try {
      return localStorage.getItem("hospede:demo:role") || "";
    } catch (_error) {
      return "";
    }
  })();
  const role = params.get("role") || storedRole || document.body.dataset.role || "";
  if (role) document.body.dataset.role = role;
  const remoteBase = "https://raw.githubusercontent.com/killermk/hospede-demos/main/tenants";
  const localBase = "assets/data/tenants";
  const dataVersion = String(Date.now());
  const dossierHref = location.pathname.includes("/demo/") ? "../index.html" : "../site/index.html";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const escapeHTML = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");

  const safeImage = (value, fallback = "") =>
    /^assets\/img\/[a-z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(String(value || ""))
      ? String(value)
      : fallback;

  const emphasize = (value) => escapeHTML(value).replace(/\*([^*]+)\*/g, "<em>$1</em>");

  const formatBRL = (value) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(
      Number(value) || 0
    );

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

  const loadIndex = async () => {
    try {
      return await fetchJSON(`${localBase}/index.json?v=${dataVersion}`);
    } catch (_error) {
      return await fetchJSON(`${remoteBase}/index.json?v=${dataVersion}`);
    }
  };

  const loadTenant = async (slug) => {
    if (!slugPattern.test(String(slug || ""))) throw new Error("Slug inválido");
    if (isPreview) {
      let draft = null;
      try {
        draft = localStorage.getItem(`hospede:draft:${slug}`);
      } catch (_error) {
        draft = null;
      }
      if (draft) {
        try {
          return JSON.parse(draft);
        } catch (_error) {
          /* segue para o JSON publicado */
        }
      }
    }
    try {
      return await fetchJSON(`${localBase}/${encodeURIComponent(slug)}.json?v=${dataVersion}`);
    } catch (_error) {
      return await fetchJSON(`${remoteBase}/${encodeURIComponent(slug)}.json?v=${dataVersion}`);
    }
  };

  const applyTenant = (tenant) => {
    const theme = tenant.theme || "praia";
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.setProperty("--accent", tenant.brand?.accent || "#b14a2e");
    document.documentElement.style.setProperty("--accent-2", tenant.brand?.accent2 || "#0e3b43");
    document.title = tenant.seo?.title || `${tenant.brand?.name || "Hóspede"} · Hóspede Demo`;
    const description = tenant.seo?.description;
    if (description) {
      let meta = document.querySelector('meta[name="description"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "description";
        document.head.appendChild(meta);
      }
      meta.content = description;
    }
    $$("[data-brand-name]").forEach((el) => (el.textContent = tenant.brand?.name || "Hóspede"));
    $$("[data-brand-descriptor]").forEach((el) => (el.textContent = tenant.brand?.descriptor || ""));
    $$("[data-brand-tagline]").forEach((el) => (el.textContent = tenant.brand?.tagline || ""));
    const mark = (tenant.brand?.name || "H").trim().charAt(0).toUpperCase();
    if (tenant.brand?.mark === "crown") {
      $$("[data-brand-mark]").forEach((el) => {
        el.classList.add("brand-crown");
        el.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M3.5 18.5h17M4.5 8.5 8 12l4-7 4 7 3.5-3.5L18 18.5H6L4.5 8.5Z"/><circle cx="12" cy="15" r="1"/></svg>';
      });
    } else {
      $$("[data-brand-mark]").forEach((el) => (el.textContent = mark));
    }
    $$("[data-year]").forEach((el) => (el.textContent = String(new Date().getFullYear())));
  };

  const roleLabel = (value) =>
    ({
      recepcao: "Recepção",
      governanca: "Governança",
      manutencao: "Manutenção",
      diretoria: "Diretoria",
      motorista: "Motorista",
      reservas: "Reservas"
    }[value] || value);

  const linkTo = (page, label, tenant) =>
    `<a class="demo-bar__link" href="${page}?tenant=${encodeURIComponent(tenant.slug)}${
      role ? `&role=${encodeURIComponent(role)}` : ""
    }${isPreview ? "&preview=1" : ""}${isEmbed ? "&embed=1" : ""}"${page === currentPage ? ' aria-current="page"' : ""}>${label}</a>`;

  const renderSalesBar = (tenants, tenant) => {
    if ($(".demo-bar")) return;
    const bar = document.createElement("header");
    bar.className = "demo-bar";
    bar.setAttribute("aria-label", "Mesa de apresentação");
    bar.innerHTML = `<div class="container demo-bar__inner">
      <a class="demo-bar__brand" href="index.html?tenant=${encodeURIComponent(tenant.slug)}${isEmbed ? "&embed=1" : ""}"><span class="demo-bar__brand-name">Mesa de apresentação</span></a>
      <span class="demo-bar__hotel">${escapeHTML(tenant.brand?.name || "Hotel")}</span>
      <nav class="demo-bar__links" aria-label="Módulos da apresentação">
        ${linkTo("site.html", "Site", tenant)}
        ${linkTo("app.html", "App", tenant)}
        ${linkTo("pms.html", "Painel", tenant)}
        ${linkTo("romarias.html", "Romarias", tenant)}
        ${linkTo("manutencao.html", "Manutenção", tenant)}
        ${linkTo("financeiro.html", "Financeiro", tenant)}
        ${linkTo("diretoria.html", "Diretoria", tenant)}
      </nav>
      <button class="demo-bar__back" type="button" id="reset-demo">Recomeçar</button>
      <a class="demo-bar__back" href="${dossierHref}">Dossiê</a>
    </div>`;
    const slot = $(".demo-bar-slot");
    if (slot) slot.replaceWith(bar);
    else document.body.prepend(bar);
    $("#reset-demo")?.addEventListener("click", async () => {
      try {
        Object.keys(localStorage)
          .filter((key) => key.startsWith("hospede:demo:"))
          .forEach((key) => localStorage.removeItem(key));
        localStorage.removeItem("hospede:studio:token");
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((key) => key.startsWith("consagrado-app")).map((key) => caches.delete(key)));
        }
      } catch (_error) {
        /* ignore */
      }
      location.reload();
    });
  };

  const renderOpsBar = (tenant) => {
    if ($(".demo-bar")) return;
    const bar = document.createElement("header");
    bar.className = "demo-bar demo-bar--ops";
    bar.setAttribute("aria-label", "Operação do hotel");
    const link = (page, label) =>
      `<a class="demo-bar__link" href="${page}?tenant=${encodeURIComponent(tenant.slug)}${
        role ? `&role=${encodeURIComponent(role)}` : ""
      }${isPreview ? "&preview=1" : ""}${isEmbed ? "&embed=1" : ""}"${page === currentPage ? ' aria-current="page"' : ""}>${label}</a>`;
    bar.innerHTML = `<div class="container demo-bar__inner">
      <a class="demo-bar__brand" href="pms.html?tenant=${encodeURIComponent(tenant.slug)}${
        role ? `&role=${encodeURIComponent(role)}` : ""
      }${isEmbed ? "&embed=1" : ""}"><span class="demo-bar__brand-name">${escapeHTML(tenant.brand?.name || "Hotel")}</span><small>Operação</small></a>
      <nav class="demo-bar__links" aria-label="Módulos da operação">
        ${link("pms.html", "Painel")}
        ${link("chaves.html", "Chaves")}
        ${link("vistorias.html", "Vistorias")}
        ${link("romarias.html", "Romarias")}
        ${["recepcao", "diretoria"].includes(role) ? link("financeiro.html", "Financeiro") : ""}
        ${role === "diretoria" ? link("diretoria.html", "Diretoria") : ""}
        ${link("manutencao.html", "Manutenção")}
        ${link("ai.html", "Concierge")}
      </nav>
      <span class="demo-bar__demo">Demonstração</span>
      <span class="demo-bar__role">${escapeHTML(
        role === "diretoria" ? "Camila" : role === "recepcao" ? "Ana" : roleLabel(role)
      )}</span>
      <a class="demo-bar__back" href="site.html?tenant=${encodeURIComponent(tenant.slug)}${
        role ? `&role=${encodeURIComponent(role)}` : ""
      }${isEmbed ? "&embed=1" : ""}">Ver site</a>
      <a class="demo-bar__back" href="index.html?tenant=${encodeURIComponent(tenant.slug)}${
        isEmbed ? "&embed=1" : ""
      }">Apresentação</a>
    </div>`;
    const slot = $(".demo-bar-slot");
    if (slot) slot.replaceWith(bar);
    else document.body.prepend(bar);
    const skipLink = $(".skip-link");
    if (skipLink) bar.prepend(skipLink);
  };

  const syncBarHeight = () => {
    if (document.body.classList.contains("is-fullscreen")) {
      document.documentElement.style.setProperty("--bar-h", "0px");
      return;
    }
    const bar = $(".demo-bar");
    if (!bar) return;
    const root = document.documentElement;
    root.style.setProperty("--bar-h", "auto");
    const height = Math.round(bar.getBoundingClientRect().height);
    if (height > 0) root.style.setProperty("--bar-h", `${height}px`);
    else root.style.removeProperty("--bar-h");
  };

  const renderChrome = (tenants, tenant) => {
    if (isEmbed) {
      $(".demo-bar-slot")?.remove();
      document.documentElement.style.setProperty("--bar-h", "0px");
      return;
    }
    if (chrome === "guest") {
      $(".demo-bar-slot")?.remove();
      return;
    }
    if (chrome === "ops") {
      renderOpsBar(tenant);
    } else {
      renderSalesBar(tenants, tenant);
      const skipLink = $(".skip-link");
      if (skipLink) $(".demo-bar")?.prepend(skipLink);
    }
    syncBarHeight();
    requestAnimationFrame(syncBarHeight);
    const bar = $(".demo-bar");
    if (bar && "ResizeObserver" in window) new ResizeObserver(syncBarHeight).observe(bar);
    window.addEventListener("resize", syncBarHeight, { passive: true });
    const moduleLinks = $(".demo-bar__links");
    if (moduleLinks) {
      const syncScrollState = () => moduleLinks.classList.toggle("is-scrolled", moduleLinks.scrollLeft > 4);
      moduleLinks.addEventListener("scroll", syncScrollState, { passive: true });
      syncScrollState();
    }
    try {
      let focusModule = sessionStorage.getItem("hospede:demo:focus");
      if (!focusModule && role === "diretoria") focusModule = "diretoria";
      if (focusModule && window.matchMedia("(max-width: 760px)").matches) {
        const target = $$(".demo-bar__link").find((link) =>
          (link.getAttribute("href") || "").startsWith(`${focusModule}.html`)
        );
        if (target) requestAnimationFrame(() => target.scrollIntoView({ inline: "center", block: "nearest" }));
        sessionStorage.removeItem("hospede:demo:focus");
      }
    } catch (_error) {
      /* modo privado */
    }
  };

  let toastTimer;
  const toast = (message, options = {}) => {
    let element = $(".toast");
    if (!element) {
      element = document.createElement("div");
      element.className = "toast";
      element.setAttribute("role", "status");
      element.setAttribute("aria-live", "polite");
      element.setAttribute("aria-atomic", "true");
      element.tabIndex = -1;
      document.body.appendChild(element);
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") $(".toast")?.classList.remove("is-visible");
      });
    }
    const text = String(message ?? "");
    const duration =
      Number(options.duration) || Math.min(8000, Math.max(4000, text.length * 60));
    element.innerHTML = `<span class="toast__text">${escapeHTML(
      text
    )}</span><button class="toast__close" type="button" aria-label="Fechar notificação">×</button>`;
    element.setAttribute("aria-hidden", "false");
    element.classList.add("is-visible");

    const hide = () => {
      clearTimeout(toastTimer);
      element.classList.remove("is-visible");
      element.setAttribute("aria-hidden", "true");
    };

    element.querySelector(".toast__close")?.addEventListener("click", (event) => {
      event.stopPropagation();
      hide();
    });
    // Tocar em qualquer parte da mensagem fecha. No celular, o toque dispara
    // mouseenter e não dispara mouseleave, então a pausa por hover só existe
    // em aparelho com ponteiro real.
    element.onclick = hide;
    if (window.matchMedia?.("(hover: hover)").matches) {
      element.onmouseenter = () => clearTimeout(toastTimer);
      element.onmouseleave = () => {
        clearTimeout(toastTimer);
        toastTimer = setTimeout(hide, 1600);
      };
    } else {
      element.onmouseenter = null;
      element.onmouseleave = null;
    }

    clearTimeout(toastTimer);
    toastTimer = setTimeout(hide, duration);
  };

  const reveal = () => {
    const items = $$("[data-reveal]");
    if (!("IntersectionObserver" in window) || !items.length) {
      items.forEach((item) => item.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.06 }
    );
    items.forEach((item) => observer.observe(item));
  };

  const showAll = () => document.documentElement.classList.remove("js");
  window.addEventListener("error", showAll);
  window.addEventListener("unhandledrejection", showAll);

  const ready = (async () => {
    const tenants = await loadIndex();
    const published = tenants.filter((item) => item.status !== "draft" || isPreview);
    const fallback = published[0] || tenants[0];
    const slug = requestedSlug || fallback?.slug;
    let tenant;
    try {
      tenant = await loadTenant(slug);
    } catch (_error) {
      tenant = await loadTenant(fallback.slug);
    }
    applyTenant(tenant);
    renderChrome(tenants, tenant);
    reveal();
    return { tenant, tenants, isPreview };
  })();

  const requireConsagrado = (tenant, moduleName) => {
    if (tenant.slug === "consagrado") return false;
    const main = $("main");
    if (main) {
      main.innerHTML = `<section class="container guard-note" style="padding:3rem 0 5rem;">
        <p class="section-head__note">Módulo do Consagrado</p>
        <h1>${escapeHTML(moduleName)} está disponível na demonstração do Hotel Consagrado.</h1>
        <p class="lede mt-3">Este módulo usa a operação de 80 quartos, romarias e manutenção do Consagrado. Abra a <a href="${currentPage}?tenant=consagrado">demonstração completa</a> ou volte à <a href="index.html?tenant=${encodeURIComponent(
          tenant.slug
        )}">apresentação</a>.</p>
      </section>`;
    }
    return true;
  };

  const toNodes = (targets) => {
    if (!targets) return [];
    if (typeof targets === "string") return $$(targets);
    if (targets instanceof Element) return [targets];
    return Array.from(targets);
  };

  const animateNumbers = (targets, duration = 600) => {
    const nodes = toNodes(targets);
    if (!nodes.length) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stagger = nodes.length >= 3 ? 45 : 0;
    nodes.forEach((node, index) => {
      if (!node) return;
      const finalText = node.dataset.countFinal || node.textContent.trim();
      if (!finalText) return;
      const match = finalText.match(/-?\d[\d.,]*/);
      if (!match) return;
      const raw = match[0];
      const target = Number(raw.replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(target)) return;
      const decimals = raw.includes(",") ? Math.min(2, raw.split(",")[1].replace(/\D/g, "").length) : 0;
      const before = finalText.slice(0, match.index);
      const after = finalText.slice(match.index + raw.length);
      const format = (value) =>
        new Intl.NumberFormat("pt-BR", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals
        }).format(value);
      if (reduced) {
        node.textContent = finalText;
        return;
      }
      if (node._countFrame) cancelAnimationFrame(node._countFrame);
      if (node._countTimeout) clearTimeout(node._countTimeout);
      node.dataset.countFinal = finalText;
      const startValue = 0;
      const run = () => {
        const start = performance.now();
        const step = (now) => {
          const progress = Math.min(1, (now - start) / duration);
          const eased =
            progress < 0.5 ? 4 * progress ** 3 : 1 - Math.pow(-2 * progress + 2, 3) / 2;
          const value = startValue + (target - startValue) * eased;
          const capped =
            target >= 0 ? Math.max(0, Math.min(target, value)) : Math.min(0, Math.max(target, value));
          node.textContent = `${before}${format(capped)}${after}`;
          if (progress < 1) {
            node._countFrame = requestAnimationFrame(step);
          } else {
            node.textContent = finalText;
            node._countFrame = null;
            node._countTimeout = null;
            delete node.dataset.countFinal;
          }
        };
        node._countFrame = requestAnimationFrame(step);
      };
      if (stagger > 0) {
        node.textContent = `${before}${format(startValue)}${after}`;
        node._countTimeout = setTimeout(run, index * stagger);
      } else {
        run();
      }
    });
  };

  const animateBars = (targets, property = "width", duration = 700, stagger = 0) => {
    const nodes = toNodes(targets);
    if (!nodes.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    nodes.forEach((node, index) => {
      if (!node) return;
      const finalValue = node.style[property] || getComputedStyle(node)[property];
      if (!finalValue || finalValue === "0px" || finalValue === "0%") return;
      const delay = stagger ? index * stagger : 0;
      node.style.transition = "none";
      node.style[property] = "0%";
      void node.offsetWidth;
      node.style.transition = `${property} ${duration}ms cubic-bezier(0.2, 0.7, 0.2, 1) ${delay}ms`;
      requestAnimationFrame(() => {
        node.style[property] = finalValue;
      });
    });
  };

  window.Hospede = {
    ready,
    role,
    get tenant() {
      return this._tenant;
    },
    set tenant(value) {
      this._tenant = value;
    },
    toast,
    formatBRL,
    animateNumbers,
    animateBars,
    escapeHTML,
    emphasize,
    safeImage,
    requireConsagrado,
    $,
    $$,
    params,
    isPreview,
    dossierHref
  };

  ready
    .then((result) => {
      window.Hospede.tenant = result.tenant;
      document.dispatchEvent(new CustomEvent("hospede:ready", { detail: result }));
    })
    .catch((error) => {
      console.error(error);
      showAll();
      toast("Não foi possível carregar o hotel de demonstração.");
    });
})();
