// Kuts & Kurls — page behaviour. Every page works without this file; it adds
// the language switch, menus, the gallery lightbox, scroll reveals, the
// chapter rail, and loads the three.js salon-tools scene (scene.js) after first paint.

const root = document.documentElement;
const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- language --------------------------------------------------- */

let currentLang = "en";
try {
  currentLang =
    localStorage.getItem("lang") ||
    (navigator.language && navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en");
} catch {
  currentLang = "en";
}

function applyLanguage() {
  const zh = currentLang === "zh";
  root.lang = zh ? "zh-Hans" : "en";
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    const on = btn.dataset.lang === currentLang;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  });
  // Elements with both attributes hold plain text only, so textContent is safe.
  document.querySelectorAll("[data-en][data-zh]").forEach((el) => {
    el.textContent = zh ? el.getAttribute("data-zh") : el.getAttribute("data-en");
  });
  document.querySelectorAll("[data-aria-en][data-aria-zh]").forEach((el) => {
    el.setAttribute("aria-label", zh ? el.getAttribute("data-aria-zh") : el.getAttribute("data-aria-en"));
  });
}

function setLang(lang) {
  currentLang = lang;
  try {
    localStorage.setItem("lang", lang);
  } catch {}
  applyLanguage();
}

/* ---------- header, progress, menu ------------------------------------- */

function initHeader() {
  const header = document.querySelector(".site-header");
  const bar = document.querySelector(".scroll-progress span");
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    if (header) header.classList.toggle("is-scrolled", y > 24);
    if (bar) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
    }
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true }
  );
  update();
}

function initMobileMenu() {
  const toggle = document.getElementById("nav-toggle");
  const menu = document.getElementById("mobile-menu");
  const close = document.getElementById("mobile-close");
  if (!toggle || !menu) return;

  const open = () => {
    menu.hidden = false;
    menu.classList.add("show");
    document.body.classList.add("menu-open");
    toggle.setAttribute("aria-expanded", "true");
    (close || menu).focus();
  };
  const shut = () => {
    menu.classList.remove("show");
    menu.hidden = true;
    document.body.classList.remove("menu-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.focus();
  };
  toggle.addEventListener("click", open);
  if (close) close.addEventListener("click", shut);
  menu.addEventListener("click", (e) => {
    if (e.target === menu) shut();
  });
  menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", shut));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) shut();
  });
}

/* ---------- accordion -------------------------------------------------- */

function initAccordion() {
  document.querySelectorAll(".acc-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = btn.closest(".acc-item");
      const panel = item && item.querySelector(".acc-panel");
      if (!panel) return;
      const willOpen = !item.classList.contains("open");
      item.classList.toggle("open", willOpen);
      panel.hidden = !willOpen;
      btn.setAttribute("aria-expanded", String(willOpen));
    });
  });
}

/* ---------- gallery lightbox ------------------------------------------- */

function initGallery() {
  const box = document.getElementById("lightbox");
  const img = document.getElementById("lightbox-img");
  const caption = document.getElementById("lightbox-caption");
  const closeBtn = document.getElementById("lightbox-close");
  if (!box || !img) return;
  let opener = null;

  const open = (src, alt, trigger) => {
    opener = trigger;
    img.src = src;
    img.alt = alt || "";
    if (caption) caption.textContent = alt || "";
    box.hidden = false;
    box.classList.add("active");
    document.body.style.overflow = "hidden";
    if (closeBtn) closeBtn.focus();
  };
  const close = () => {
    box.classList.remove("active");
    box.hidden = true;
    document.body.style.overflow = "";
    if (opener) opener.focus();
  };

  document.querySelectorAll("#gallery-grid button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pic = btn.querySelector("img");
      if (pic) open(pic.currentSrc || pic.src, pic.alt, btn);
    });
  });
  box.addEventListener("click", (e) => {
    if (e.target === box) close();
  });
  if (closeBtn) closeBtn.addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && box.classList.contains("active")) close();
  });
}

/* ---------- reveals + chapter rail ------------------------------------- */

function observeReveals() {
  const els = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window) || reducedMotion) {
    els.forEach((el) => el.classList.add("visible"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );
  els.forEach((el) => io.observe(el));
}

function initRail() {
  const links = Array.from(document.querySelectorAll(".chapter-rail a[href^='#']"));
  if (!links.length) return;
  const targets = links.map((a) => document.getElementById(a.getAttribute("href").slice(1))).filter(Boolean);
  const setActive = () => {
    const mid = window.innerHeight * 0.5;
    let active = targets[0];
    for (const t of targets) {
      if (t.getBoundingClientRect().top <= mid) active = t;
    }
    links.forEach((a) => {
      if (a.getAttribute("href") === `#${active.id}`) a.setAttribute("aria-current", "step");
      else a.removeAttribute("aria-current");
    });
  };
  let raf = 0;
  window.addEventListener(
    "scroll",
    () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(setActive);
    },
    { passive: true }
  );
  setActive();
}

/* ---------- three.js scene ----------------------------------------------- */

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGL2RenderingContext && c.getContext("webgl2"));
  } catch {
    return false;
  }
}

// Only wait for the opening viewport. A failed resource can use its fallback.
async function revealHome(sceneReady) {
  const loader = document.querySelector(".studio-loader");
  if (!loader) return;
  const images = Array.from(document.images).filter((image) => {
    const rect = image.getBoundingClientRect();
    return rect.width && rect.bottom > 0 && rect.top < innerHeight && rect.left < innerWidth && rect.right > 0;
  });
  let progress = 0;
  const track = async (jobs, weight) => {
    await Promise.allSettled(jobs);
    progress += weight;
    loader.dataset.progress = progress;
  };
  await Promise.all([
    track([document.fonts?.ready], 12),
    track(images.map((img) => img.decode()), 12),
    track([sceneReady], 36),
  ]);
  loader.dataset.progress = 100;
}

function loadScene() {
  if (document.body.dataset.scene === "off") return;
  const saveData = navigator.connection && navigator.connection.saveData;
  if (saveData || !webglAvailable()) return;
  return import("/public/scene.js")
    .then(({ startScene }) => startScene({ reducedMotion })?.ready)
    .catch((error) => console.warn("Using static layout.", error));
}

/* ---------- third parties (after the page is idle) --------------------- */

function loadScript(src, attrs) {
  return new Promise((resolve) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    if (attrs) Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
    s.onload = s.onerror = () => resolve();
    document.body.appendChild(s);
  });
}

function onIdle(fn, timeout) {
  const go = () => {
    const ric = window.requestIdleCallback || ((cb) => setTimeout(cb, timeout || 1200));
    ric(() => fn(), { timeout: timeout || 2000 });
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

function initDeferredThirdParties() {
  onIdle(() => {
    if (document.body.dataset.analytics === "1" && !window.__kkAnalytics) {
      window.__kkAnalytics = true;
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      loadScript("https://www.googletagmanager.com/gtm.js?id=GTM-5L93NMFZ");
      loadScript("https://www.googletagmanager.com/gtag/js?id=G-LH81QNLPL7").then(() => {
        window.gtag = function gtag() {
          window.dataLayer.push(arguments);
        };
        window.gtag("js", new Date());
        window.gtag("config", "G-LH81QNLPL7");
      });
    }
    if (document.querySelector("[data-elfsight-app-lazy]")) {
      loadScript("https://elfsightcdn.com/platform.js");
    }
    if (document.getElementById("Setmore_button_iframe") && !document.getElementById("setmore_script")) {
      loadScript("https://assets.setmore.com/integration/static/setmoreIframeLive.js", { id: "setmore_script" });
    }
  }, 2200);
}

/* ---------- boot -------------------------------------------------------- */

function init() {
  applyLanguage();
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => setLang(btn.dataset.lang));
  });
  initHeader();
  initMobileMenu();
  initAccordion();
  initGallery();
  observeReveals();
  initRail();
  revealHome(loadScene());
  initDeferredThirdParties();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
