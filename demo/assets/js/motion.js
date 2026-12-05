/* Movimento premium compartilhado. Curto, funcional e sem deslocar layout. */

(function () {
  "use strict";

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.matches || document.documentElement.dataset.motion === "off") return;

  const selectors = [
    ".hotel-section__head",
    ".about-grid > *",
    ".about-stats > *",
    ".groups-copy",
    ".group-form",
    ".groups-points li",
    ".booking-cta",
    ".location-grid > *",
    ".room-card",
    ".experience-card",
    ".review-card",
    ".dining-card",
    ".module-card",
    ".pain-card",
    ".hotel-footer__grid > *"
  ].join(",");

  let observer = null;
  const seen = new WeakSet();

  const reveal = (element, index) => {
    if (seen.has(element)) return;
    seen.add(element);
    if (!element.hasAttribute("data-reveal")) element.setAttribute("data-reveal", "");
    const delay = `${Math.min(index % 6, 5) * 55}ms`;
    element.dataset.revealDelay = delay;
    element.style.setProperty("--reveal-delay", delay);
    if (observer) observer.observe(element);
    else element.classList.add("is-visible");
  };

  const apply = (root = document) => {
    const elements = [...root.querySelectorAll(selectors)];
    elements.forEach((element, index) => reveal(element, index));
  };

  document.documentElement.classList.add("motion-ready");

  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.style.setProperty(
              "--reveal-delay",
              entry.target.dataset.revealDelay || "0ms"
            );
            entry.target.classList.add("is-visible");
          } else {
            entry.target.style.setProperty("--reveal-delay", "0ms");
            entry.target.classList.remove("is-visible");
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" }
    );
  }

  apply();
  document.addEventListener("hospede:ready", () => apply());
  document.addEventListener("focusin", (event) => {
    const item = event.target.closest("[data-reveal]");
    if (item) item.classList.add("is-visible");
  });

  const main = document.querySelector("main");
  if (main && "MutationObserver" in window) {
    const mutation = new MutationObserver(() => apply(main));
    mutation.observe(main, { childList: true, subtree: true });
  }

  const hero = document.querySelector(".hotel-hero");
  const replayHero = () => {
    if (!hero) return;
    hero.classList.remove("is-entering");
    void hero.offsetWidth;
    hero.classList.add("is-entering");
  };
  if (hero) replayHero();
  let heroWasAway = false;
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      document.body.classList.toggle("is-scrolled", window.scrollY > 28);
      if (hero) {
        hero.style.setProperty("--hero-shift", `${-Math.min(42, window.scrollY * 0.055)}px`);
        const nearTop = window.scrollY < 24;
        if (nearTop && heroWasAway) replayHero();
        heroWasAway = !nearTop;
      }
      ticking = false;
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();
