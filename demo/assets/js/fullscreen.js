/* Botão de apresentação em tela cheia 1:1.
   Evita depender do Fullscreen API em navegadores móveis: o modo CSS
   funciona em qualquer aparelho e o botão tenta o fullscreen nativo.
   Em tela cheia, links de módulo abrem numa camada interna para a
   apresentação não perder o fullscreen nativo a cada navegação. */

(function () {
  "use strict";

  const body = document.body;
  const params = new URLSearchParams(location.search);
  const fullscreenKey = "hospede:demo:fullscreen";
  const isEmbed = params.get("embed") === "1" || window.self !== window.top;
  const persist = (on) => {
    try {
      if (on) localStorage.setItem(fullscreenKey, "1");
      else localStorage.removeItem(fullscreenKey);
    } catch (_error) {
      /* sem storage, o modo CSS ainda funciona nesta página */
    }
  };
  let stored = false;
  try {
    stored = localStorage.getItem(fullscreenKey) === "1";
  } catch (_error) {
    stored = false;
  }
  if (params.get("full") === "1") {
    persist(true);
    stored = true;
  }
  if (stored || isEmbed) body.classList.add("is-fullscreen");
  if (isEmbed) return;
  if (body.dataset.demo !== "true") return;

  const stage = document.createElement("div");
  stage.className = "fullscreen-stage";
  stage.hidden = true;
  stage.setAttribute("role", "dialog");
  stage.setAttribute("aria-modal", "true");
  stage.setAttribute("aria-label", "Módulo em tela cheia");
  stage.innerHTML = `<div class="fullscreen-stage__bar">
      <button type="button" class="fullscreen-stage__back">← Voltar ao painel</button>
      <span class="fullscreen-stage__title"></span>
      <button type="button" class="fullscreen-stage__exit" data-fullscreen>Sair da tela cheia</button>
      <a class="fullscreen-stage__newtab" target="_blank" rel="noopener">Abrir em nova aba</a>
    </div>
    <iframe class="fullscreen-stage__frame" title="Módulo da demonstração" loading="eager" allow="camera; microphone; fullscreen"></iframe>`;
  document.body.appendChild(stage);

  const frame = stage.querySelector("iframe");
  const stageTitle = stage.querySelector(".fullscreen-stage__title");
  const stageBack = stage.querySelector(".fullscreen-stage__back");
  const stageNewTab = stage.querySelector(".fullscreen-stage__newtab");
  let stageOpen = false;
  let stageTrigger = null;

  const withEmbed = (href) => {
    const url = new URL(href, location.href);
    url.searchParams.set("embed", "1");
    return url.href;
  };

  const styleFrame = () => {
    try {
      const doc = frame.contentDocument;
      if (!doc) return;
      doc.documentElement.classList.add("is-embed");
      doc.body.classList.add("is-fullscreen");
      if (!doc.getElementById("hospede-embed-style")) {
        const style = doc.createElement("style");
        style.id = "hospede-embed-style";
        style.textContent =
          ".demo-bar{display:none!important}.demo-fullscreen{display:none!important}.skip-link{display:none!important}html{--bar-h:0px!important}body{padding-top:0!important}";
        doc.head.appendChild(style);
      }
    } catch (_error) {
      /* navegação externa ou documento ainda sem acesso */
    }
  };

  frame.addEventListener("load", styleFrame);

  const openStage = (href, label, trigger) => {
    if (stageOpen) return;
    stageOpen = true;
    stageTrigger = trigger || null;
    stageTitle.textContent = label || "Módulo";
    stageNewTab.href = href;
    frame.src = withEmbed(href);
    stage.hidden = false;
    document.body.classList.add("is-stage-open");
    history.pushState({ hospedeStage: true }, "", location.href);
    stageBack.focus({ preventScroll: true });
  };

  window.HospedeFullscreen = {
    open: (href, label) => openStage(href, label || "Módulo", null)
  };

  const closeStage = (fromHistory = false) => {
    if (!stageOpen) return;
    stageOpen = false;
    stage.hidden = true;
    frame.src = "about:blank";
    document.body.classList.remove("is-stage-open");
    if (!fromHistory) history.back();
    if (stageTrigger) stageTrigger.focus({ preventScroll: true });
    stageTrigger = null;
  };

  stageBack.addEventListener("click", () => closeStage(false));
  window.addEventListener("popstate", () => {
    if (stageOpen) closeStage(true);
  });

  document.addEventListener("click", (event) => {
    if (!body.classList.contains("is-fullscreen") || stageOpen) return;
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[href]");
    if (!link || link.target || link.hasAttribute("download")) return;
    if (link.closest(".fullscreen-stage")) return;
    let url;
    try {
      url = new URL(link.href, location.href);
    } catch (_error) {
      return;
    }
    if (url.origin !== location.origin) return;
    if (!/\.html$/i.test(url.pathname)) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    event.preventDefault();
    openStage(
      url.href,
      (link.textContent || "").trim() || link.getAttribute("aria-label") || "Módulo",
      link
    );
  });

  const button = document.createElement("button");
  button.type = "button";
  button.className = "demo-fullscreen";
  button.textContent = "Tela cheia 1:1";
  button.setAttribute("aria-label", "Tela cheia 1:1 - abrir esta demonstração em tamanho real");

  let mounted = false;
  let barHost = null;
  const place = (on) => {
    if (on) {
      button.classList.remove("demo-fullscreen--bar");
      button.classList.add("demo-fullscreen--float");
      document.body.appendChild(button);
    } else if (barHost && body.dataset.chrome !== "guest") {
      button.classList.remove("demo-fullscreen--float");
      button.classList.add("demo-fullscreen--bar");
      barHost.appendChild(button);
    } else {
      button.classList.remove("demo-fullscreen--float");
      button.classList.add("demo-fullscreen--bar");
      document.body.appendChild(button);
    }
  };
  const mount = () => {
    if (mounted) return;
    barHost = document.querySelector(".demo-bar__inner");
    if (body.classList.contains("is-fullscreen")) place(true);
    else if (barHost && body.dataset.chrome !== "guest") {
      button.classList.add("demo-fullscreen--bar");
      barHost.appendChild(button);
    } else {
      document.body.appendChild(button);
    }
    mounted = true;
  };

  if (body.dataset.chrome === "guest") mount();
  else {
    document.addEventListener("hospede:ready", mount, { once: true });
    window.setTimeout(mount, 1800);
  }

  const sync = () => {
    const on = body.classList.contains("is-fullscreen");
    button.textContent = on ? "Sair da tela cheia" : "Tela cheia 1:1";
    button.setAttribute(
      "aria-label",
      on ? "Sair da tela cheia 1:1" : "Tela cheia 1:1 - abrir esta demonstração em tamanho real"
    );
    button.setAttribute("aria-pressed", String(on));
  };

  const toggle = async () => {
    if (stageOpen) closeStage(false);
    const on = body.classList.toggle("is-fullscreen");
    persist(on);
    place(on);
    window.dispatchEvent(new Event("resize"));
    sync();
    try {
      if (on && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!on && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch (_error) {
      /* o modo CSS continua ativo */
    }
  };

  button.addEventListener("click", toggle);
  document.querySelectorAll("[data-fullscreen]").forEach((element) => element.addEventListener("click", toggle));
  document.addEventListener("fullscreenchange", sync);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (stageOpen) {
      event.preventDefault();
      closeStage(false);
      return;
    }
    if (body.classList.contains("is-fullscreen")) {
      body.classList.remove("is-fullscreen");
      persist(false);
      window.dispatchEvent(new Event("resize"));
      sync();
    }
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== fullscreenKey) return;
    const on = event.newValue === "1";
    if (!on && stageOpen) closeStage(true);
    body.classList.toggle("is-fullscreen", on);
    place(on);
    window.dispatchEvent(new Event("resize"));
    sync();
  });
  sync();
})();
