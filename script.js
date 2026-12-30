(function () {
  // ======================================================================
  // COSMOS BACKGROUND (used by the "Dark Mythical" theme)
  // ======================================================================
  var cosmosCanvas = document.getElementById("cosmos");
  var cx2d = cosmosCanvas ? cosmosCanvas.getContext("2d") : null;
  var cosmosRaf = null;
  var cosmosLast = 0;
  var cosmosT = 0;
  var cosmosW = 0, cosmosH = 0, cosmosDpr = 1;
  var cosmosStars = [];
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Planets: orbit = fraction of the base radius, speed = radians/sec,
  // size = px radius, hue = 220 (blue) .. 290 (purple), phase = start angle.
  var PLANETS = [
    { orbit: 0.30, speed: 0.55, size: 5,  hue: 215, phase: 0.4 },
    { orbit: 0.45, speed: 0.38, size: 8,  hue: 255, phase: 2.1 },
    { orbit: 0.62, speed: 0.27, size: 11, hue: 280, phase: 4.0 },
    { orbit: 0.80, speed: 0.19, size: 7,  hue: 235, phase: 5.3 },
    { orbit: 1.00, speed: 0.13, size: 13, hue: 265, phase: 1.2 },
    { orbit: 1.22, speed: 0.09, size: 6,  hue: 295, phase: 3.3 }
  ];
  // Real constellation figures (IAU line data from d3-celestial, ofrohn/d3-celestial).
  // Each figure is projected flat around its own centre and scaled to fit -1..1.
  // pos = [angle (rad), distance from centre (0..1 of half-diagonal), size (fraction of min screen side)].
  var CONSTELLATIONS = [
    { name: "Orion", pos: [3.6, 0.6, 0.34], lines: [[[-0.628,-0.515],[-0.425,-0.856],[-0.572,-0.848],[-0.696,-0.48],[-0.548,-0.197],[-0.437,-0.059],[0.025,0.007],[0.491,-0.229]],[[0.434,0.294],[0.501,0.249],[0.547,0.053],[0.569,-0.031],[0.557,-0.151],[0.491,-0.229],[0.468,-0.437],[0.342,-0.554],[0.263,-0.566]],[[0.188,0.909],[0.035,0.549],[-0.081,0.419],[0.025,0.007],[-0.129,-0.215],[-0.437,-0.059],[-0.216,0.521],[-0.323,1.0]],[[-0.216,0.521],[-0.146,0.475],[-0.081,0.419]]] },
    { name: "Ursa Major", pos: [0.5, 0.64, 0.4], lines: [[[-0.783,-0.083],[-0.615,-0.154],[-0.611,-0.073],[-0.733,-0.032],[-0.783,-0.083],[-0.874,-0.067],[-0.944,-0.051],[-1.0,0.034]],[[-0.733,-0.032],[-0.714,0.057],[-0.65,0.279],[-0.649,0.303]],[[-0.714,0.057],[-0.629,0.107],[-0.518,0.152]],[[-0.629,0.107],[-0.505,0.131]],[[-0.615,-0.154],[-0.398,-0.174],[-0.254,-0.139],[-0.444,-0.113],[-0.611,-0.073]],[[-0.611,-0.073],[-0.447,-0.038],[-0.401,-0.002],[-0.322,0.053]],[[-0.333,0.066],[-0.401,-0.002]]] },
    { name: "Cassiopeia", pos: [5.6, 0.58, 0.26], lines: [[[-1.0,-0.545],[-0.462,-0.026],[0.087,-0.099],[0.392,0.532],[0.982,0.138]]] },
    { name: "Scorpius", pos: [2.3, 0.62, 0.36], lines: [[[0.812,-0.506],[0.788,-0.779],[0.704,-1.0]],[[0.788,-0.779],[0.444,-0.547],[0.308,-0.481],[0.201,-0.341],[-0.034,0.135],[-0.063,0.429],[-0.107,0.767],[-0.397,0.835],[-0.812,0.816],[-0.982,0.592],[-0.898,0.506],[-0.751,0.355]]] },
    { name: "Cygnus", pos: [1.4, 0.6, 0.3], lines: [[[-0.943,0.774],[-0.553,0.487],[-0.202,0.005],[0.342,-0.368],[0.565,-0.874],[0.749,-1.0]],[[-0.483,-0.38],[-0.202,0.005],[0.177,0.402],[0.55,0.948]]] },
    { name: "Leo", pos: [4.6, 0.62, 0.3], lines: [[[0.254,0.346],[0.267,0.094],[0.11,-0.068],[-0.565,-0.103],[-1.0,0.209],[-0.566,0.164],[0.254,0.346]],[[0.11,-0.068],[0.151,-0.256],[0.449,-0.392],[0.535,-0.274]]] }
  ];

  var TILT = -0.35;   // rotation of the whole orbital plane (radians)
  var SQUASH = 0.38;  // how flat the orbits look (1 = circle)

  function cosmosResize() {
    if (!cosmosCanvas) return;
    cosmosDpr = Math.min(window.devicePixelRatio || 1, 2);
    cosmosW = window.innerWidth;
    cosmosH = window.innerHeight;
    cosmosCanvas.width = Math.round(cosmosW * cosmosDpr);
    cosmosCanvas.height = Math.round(cosmosH * cosmosDpr);
    cosmosBuildStars();
    if (cosmosRaf === null && cosmosCanvas.parentNode && document.documentElement.getAttribute("data-cosmos") === "on") {
      cosmosFrame(0, true); // static redraw (reduced motion)
    }
  }

  function cosmosBuildStars() {
    var diag = Math.sqrt(cosmosW * cosmosW + cosmosH * cosmosH) / 2;
    var count = Math.min(240, Math.round((cosmosW * cosmosH) / 7000));
    cosmosStars = [];
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var r = Math.sqrt(Math.random()) * diag;
      cosmosStars.push({
        a: a, r: r,
        s: Math.random() * 1.4 + 0.3,
        tw: Math.random() * Math.PI * 2,
        hue: 215 + Math.random() * 80
      });
    }
  }

  function starXY(s, spin) {
    return { x: s.r * Math.cos(s.a + spin), y: s.r * Math.sin(s.a + spin) };
  }

  function drawStarfield(c, spin, t) {
    cosmosStars.forEach(function (s) {
      var p = starXY(s, spin);
      var tw = 0.55 + 0.45 * Math.sin(t * 1.3 + s.tw);
      c.fillStyle = "hsla(" + s.hue + ",80%,85%," + (0.55 * tw) + ")";
      c.beginPath();
      c.arc(p.x, p.y, s.s, 0, Math.PI * 2);
      c.fill();
    });
  }

  function drawOrbitPaths(c, base) {
    c.strokeStyle = "rgba(170,160,255,0.09)";
    c.lineWidth = 1;
    PLANETS.forEach(function (p) {
      c.beginPath();
      c.ellipse(0, 0, base * p.orbit, base * p.orbit * SQUASH, 0, 0, Math.PI * 2);
      c.stroke();
    });
  }

  function drawStar(c, base, t) {
    var pulse = 1 + 0.04 * Math.sin(t * 1.1);
    var glowR = base * 0.26 * pulse;
    var g = c.createRadialGradient(0, 0, 0, 0, 0, glowR);
    g.addColorStop(0, "rgba(225,210,255,0.55)");
    g.addColorStop(0.15, "rgba(175,150,245,0.32)");
    g.addColorStop(0.5, "rgba(115,95,225,0.10)");
    g.addColorStop(1, "rgba(80,70,200,0)");
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, glowR, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(235,225,255,0.7)";
    c.beginPath();
    c.arc(0, 0, base * 0.018, 0, Math.PI * 2);
    c.fill();
  }

  function planetXY(p, base, t) {
    var ang = p.phase + t * p.speed;
    return { x: Math.cos(ang) * base * p.orbit, y: Math.sin(ang) * base * p.orbit * SQUASH, back: Math.sin(ang) < 0 };
  }

  function drawPlanet(c, p, pos) {
    var g = c.createRadialGradient(pos.x - p.size * 0.35, pos.y - p.size * 0.35, 0, pos.x, pos.y, p.size * 2.4);
    g.addColorStop(0, "hsla(" + p.hue + ",90%,82%,0.95)");
    g.addColorStop(0.35, "hsla(" + p.hue + ",75%,60%,0.7)");
    g.addColorStop(1, "hsla(" + p.hue + ",70%,45%,0)");
    c.fillStyle = g;
    c.beginPath();
    c.arc(pos.x, pos.y, p.size * 2.4, 0, Math.PI * 2);
    c.fill();
  }

  // ---- MYTHICAL EXTRAS (written, but switched off) ----------------------
  // Glowing dashed rings around the star, turning in opposite directions.
  function drawRings(c, base, t) {
    c.lineWidth = 1;
    [0.12, 0.17, 0.23].forEach(function (f, i) {
      var dir = i % 2 ? -1 : 1;
      c.strokeStyle = "rgba(190,170,255," + (0.28 - i * 0.06) + ")";
      c.setLineDash([2, 7 + i * 3]);
      c.lineDashOffset = dir * t * (12 + i * 5);
      c.beginPath();
      c.ellipse(0, 0, base * f, base * f * SQUASH, 0, 0, Math.PI * 2);
      c.stroke();
    });
    c.setLineDash([]);
  }

  // Real constellations (see CONSTELLATIONS above), turning with the sky.
  function drawConstellations(c, spin, t) {
    var half = Math.sqrt(cosmosW * cosmosW + cosmosH * cosmosH) / 2;
    var unit = Math.min(cosmosW, cosmosH);
    CONSTELLATIONS.forEach(function (k, n) {
      var ang = k.pos[0] + spin, dist = k.pos[1] * half, sc = k.pos[2] * unit / 2;
      var ox = Math.cos(ang) * dist, oy = Math.sin(ang) * dist;
      c.strokeStyle = "rgba(170,180,255," + (0.2 + 0.06 * Math.sin(t * 0.7 + n)) + ")";
      c.lineWidth = 1;
      k.lines.forEach(function (line) {
        c.beginPath();
        line.forEach(function (p, i) {
          var x = ox + p[0] * sc, y = oy + p[1] * sc;
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        });
        c.stroke();
        line.forEach(function (p, i) {
          c.fillStyle = "rgba(215,225,255," + (0.55 + 0.25 * Math.sin(t * 1.4 + i + n)) + ")";
          c.beginPath();
          c.arc(ox + p[0] * sc, oy + p[1] * sc, 1.7, 0, Math.PI * 2);
          c.fill();
        });
      });
    });
  }
  // -----------------------------------------------------------------------

  function cosmosFrame(now, staticOnly) {
    if (!cx2d) return;
    if (!staticOnly) {
      var dt = cosmosLast ? Math.min((now - cosmosLast) / 1000, 0.1) : 0;
      cosmosLast = now;
      cosmosT += dt;
    }
    var c = cx2d;
    c.setTransform(cosmosDpr, 0, 0, cosmosDpr, 0, 0);
    c.clearRect(0, 0, cosmosW, cosmosH);
    var base = Math.min(cosmosW, cosmosH) * 0.42;
    var spin = cosmosT * 0.012;

    // starfield + constellations (centered, slowly turning)
    c.save();
    c.translate(cosmosW / 2, cosmosH / 2);
    drawStarfield(c, spin, cosmosT);
    // ---- real constellations: add // at the start of the next line to hide them ----
    drawConstellations(c, spin, cosmosT);
    c.restore();

    // solar system (tilted orbital plane)
    c.save();
    c.translate(cosmosW / 2, cosmosH / 2);
    c.rotate(TILT);
    drawOrbitPaths(c, base);
    var pos = PLANETS.map(function (p) { return planetXY(p, base, cosmosT); });
    PLANETS.forEach(function (p, i) { if (pos[i].back) drawPlanet(c, p, pos[i]); });
    drawStar(c, base, cosmosT);
    // ---- MYTHICAL EXTRAS: remove the leading // to enable ----
    // drawRings(c, base, cosmosT);
    PLANETS.forEach(function (p, i) { if (!pos[i].back) drawPlanet(c, p, pos[i]); });
    c.restore();

    if (!staticOnly) cosmosRaf = requestAnimationFrame(cosmosFrame);
  }

  function cosmosStart() {
    if (!cx2d || cosmosRaf !== null) return;
    cosmosResize();
    cosmosLast = 0;
    if (reducedMotion.matches) { cosmosFrame(0, true); return; }
    cosmosRaf = requestAnimationFrame(cosmosFrame);
  }
  function cosmosStop() {
    if (cosmosRaf !== null) { cancelAnimationFrame(cosmosRaf); cosmosRaf = null; }
    if (cx2d) cx2d.clearRect(0, 0, cosmosCanvas.width, cosmosCanvas.height);
  }

  window.addEventListener("resize", function () {
    if (document.documentElement.getAttribute("data-cosmos") === "on") cosmosResize();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.documentElement.getAttribute("data-cosmos") !== "on" || reducedMotion.matches) return;
    if (document.hidden) { if (cosmosRaf !== null) { cancelAnimationFrame(cosmosRaf); cosmosRaf = null; } }
    else if (cosmosRaf === null) { cosmosLast = 0; cosmosRaf = requestAnimationFrame(cosmosFrame); }
  });

  // ---- phone battery warning ----
  var toastEl = document.getElementById("cosmosToast");
  var toastTimer = null;
  function showCosmosToast() {
    if (!toastEl) return;
    toastEl.textContent = "Dark Mythical runs a continuous animation and may use more battery on phones.";
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 4500);
  }
  var phoneQuery = window.matchMedia("(max-width: 860px), (pointer: coarse)");

  // ======================================================================
  // THEME (palette + light / dark / dark mythical / auto)
  // ======================================================================
  var root = document.documentElement;
  var toggle = document.getElementById("themeToggle");
  var themeMenu = document.getElementById("themeMenu");
  var themeOptions = Array.prototype.slice.call(document.querySelectorAll(".theme-option"));
  var paletteOptions = Array.prototype.slice.call(document.querySelectorAll(".theme-palette-option"));
  var media = window.matchMedia("(prefers-color-scheme: dark)");
  var MODES = ["light", "dark", "cosmos", "auto"];
  var PALETTES = ["cyber", "nebula"];

  function updatePaletteMenu() {
    var selected = root.getAttribute("data-palette");
    paletteOptions.forEach(function (o) {
      o.setAttribute("aria-pressed", o.getAttribute("data-palette") === selected ? "true" : "false");
    });
  }
  function applyPalette(palette) {
    if (PALETTES.indexOf(palette) === -1) palette = "cyber";
    root.setAttribute("data-palette", palette);
    localStorage.setItem("palette", palette);
    updatePaletteMenu();
  }

  function effectiveTheme(mode) {
    if (mode === "cosmos") return "dark";
    return mode === "auto" ? (media.matches ? "dark" : "light") : mode;
  }
  // highlight the option that matches what is currently showing
  function updateThemeMenu() {
    var shown = root.getAttribute("data-cosmos") === "on" ? "cosmos" : root.getAttribute("data-theme");
    themeOptions.forEach(function (o) {
      o.setAttribute("aria-pressed", o.getAttribute("data-mode") === shown ? "true" : "false");
    });
  }
  function applyTheme(mode, fromUser) {
    if (MODES.indexOf(mode) === -1) mode = "dark";
    root.setAttribute("data-theme", effectiveTheme(mode));
    if (mode === "cosmos") {
      root.setAttribute("data-cosmos", "on");
      cosmosStart();
      if (fromUser && phoneQuery.matches) showCosmosToast();
    } else {
      root.removeAttribute("data-cosmos");
      cosmosStop();
    }
    localStorage.setItem("theme", mode); // remembered across reloads
    updateThemeMenu();
  }
  applyPalette(localStorage.getItem("palette") || "cyber");
  applyTheme(localStorage.getItem("theme") || "dark");

  media.addEventListener("change", function () {
    if (localStorage.getItem("theme") === "auto") applyTheme("auto");
  });

  // click the corner button -> palette and appearance picker
  function setThemeMenu(open) {
    themeMenu.hidden = !open;
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  }
  toggle.addEventListener("click", function (e) {
    e.stopPropagation();
    setThemeMenu(themeMenu.hidden);
  });
  themeOptions.forEach(function (o) {
    o.addEventListener("click", function () {
      applyTheme(o.getAttribute("data-mode"), true);
      setThemeMenu(false);
    });
  });
  paletteOptions.forEach(function (o) {
    o.addEventListener("click", function () {
      applyPalette(o.getAttribute("data-palette"));
    });
  });
  document.addEventListener("click", function (e) {
    if (!themeMenu.hidden && !themeMenu.contains(e.target) && !toggle.contains(e.target)) setThemeMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !themeMenu.hidden) setThemeMenu(false);
  });

  // ---- scroll-spy nav ----
  var sections = Array.prototype.slice.call(document.querySelectorAll(".section[id]"));
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".nav-link"));

  function setActive(id) {
    navLinks.forEach(function (link) {
      link.classList.toggle("active", link.getAttribute("href") === "#" + id);
    });
  }

  if ("IntersectionObserver" in window && sections.length) {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) setActive(entry.target.id);
        });
      },
      { rootMargin: "-20% 0px -70% 0px", threshold: 0 }
    );
    sections.forEach(function (s) { observer.observe(s); });
  }

  // ---- local time (IST, 12hr) ----
  var timeEl = document.getElementById("localTime");
  if (timeEl) {
    var tz = timeEl.getAttribute("data-tz") || "Asia/Kolkata";
    var fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true
    });
    function tick() { timeEl.textContent = fmt.format(new Date()); }
    tick();
    setInterval(tick, 1000);
  }

  // ---- click-to-reveal contact info ----
  Array.prototype.slice.call(document.querySelectorAll(".reveal-btn")).forEach(function (btn) {
    btn.addEventListener("click", function () {
      var kind = btn.getAttribute("data-reveal");
      var value = btn.getAttribute("data-value");
      var link = document.createElement("a");
      link.className = "meta-value link revealed";
      link.textContent = value;
      link.href = kind === "email" ? "mailto:" + value : "tel:" + value;
      link.setAttribute("data-reveal", kind);
      link.setAttribute("data-value", value);
      btn.replaceWith(link);
    });
  });

  // ---- utm tracking on outbound links ----
  function addUtm(url) {
    try {
      var u = new URL(url, window.location.href);
      if (u.origin === window.location.origin) return url; // internal/local asset, leave alone
      if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "portfolio");
      if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "referral");
      return u.toString();
    } catch (e) {
      return url;
    }
  }
  Array.prototype.slice.call(document.querySelectorAll("a[href^='http']")).forEach(function (a) {
    a.setAttribute("href", addUtm(a.getAttribute("href")));
  });

  // ---- mobile hamburger menu ----
  var mobileMenuTrigger = document.getElementById("mobileMenuTrigger");
  var mobileNav = document.getElementById("mobileNav");
  if (mobileMenuTrigger && mobileNav) {
    var openMobileNav = function () {
      mobileNav.hidden = false;
      mobileMenuTrigger.classList.add("open");
      mobileMenuTrigger.setAttribute("aria-expanded", "true");
    };
    var closeMobileNav = function () {
      mobileNav.hidden = true;
      mobileMenuTrigger.classList.remove("open");
      mobileMenuTrigger.setAttribute("aria-expanded", "false");
    };
    mobileMenuTrigger.addEventListener("click", function (e) {
      e.stopPropagation();
      mobileNav.hidden ? openMobileNav() : closeMobileNav();
    });
    Array.prototype.slice.call(mobileNav.querySelectorAll(".mobile-nav-link")).forEach(function (link) {
      link.addEventListener("click", closeMobileNav);
    });
    document.addEventListener("click", function (e) {
      if (!mobileNav.hidden && !mobileNav.contains(e.target) && !mobileMenuTrigger.contains(e.target)) {
        closeMobileNav();
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !mobileNav.hidden) closeMobileNav();
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 860) closeMobileNav();
    });
  }

  // ---- resume / vCard dropdown ----
  function getContactValue(kind) {
    var el = document.querySelector('[data-reveal="' + kind + '"]');
    if (!el) return "";
    return el.getAttribute("data-value") || el.textContent.trim();
  }

  function downloadVCard() {
    var email = getContactValue("email");
    var tel = getContactValue("tel");
    var lines = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Vijay;Rakshita;;;",
      "FN:Rakshita Vijay",
      "TITLE:CS Engineering Student \u00b7 AI/ML",
      "ORG:BITS Pilani, Hyderabad Campus",
      email ? "EMAIL;TYPE=INTERNET:" + email : null,
      tel ? "TEL;TYPE=CELL:" + tel : null,
      "URL:https://github.com/rakshita-vijay",
      "URL:https://www.linkedin.com/in/rakshita-vijay/",
      "END:VCARD"
    ].filter(Boolean);
    var blob = new Blob([lines.join("\r\n")], { type: "text/vcard;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "rakshita-vijay.vcf";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  var resumeMenuTrigger = document.getElementById("resumeMenuTrigger");
  var resumeMenu = document.getElementById("resumeMenu");
  var vcardBtn = document.getElementById("vcardBtn");

  if (resumeMenuTrigger && resumeMenu) {
    var openResumeMenu = function () {
      resumeMenu.hidden = false;
      resumeMenuTrigger.setAttribute("aria-expanded", "true");
    };
    var closeResumeMenu = function () {
      resumeMenu.hidden = true;
      resumeMenuTrigger.setAttribute("aria-expanded", "false");
    };
    resumeMenuTrigger.addEventListener("click", function (e) {
      e.stopPropagation();
      resumeMenu.hidden ? openResumeMenu() : closeResumeMenu();
    });
    document.addEventListener("click", function (e) {
      if (!resumeMenu.hidden && !resumeMenu.contains(e.target) && !resumeMenuTrigger.contains(e.target)) {
        closeResumeMenu();
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !resumeMenu.hidden) closeResumeMenu();
    });
    if (vcardBtn) {
      vcardBtn.addEventListener("click", function () {
        downloadVCard();
        closeResumeMenu();
      });
    }
  }

  // ---- photo lightbox ----
  var avatarBtn = document.getElementById("avatarBtn");
  var photoLightbox = document.getElementById("photoLightbox");
  var photoLightboxClose = document.getElementById("photoLightboxClose");
  if (avatarBtn && photoLightbox) {
    var openLightbox = function () {
      photoLightbox.hidden = false;
      photoLightboxClose.focus();
    };
    var closeLightbox = function () {
      photoLightbox.hidden = true;
      avatarBtn.focus();
    };
    avatarBtn.addEventListener("click", openLightbox);
    photoLightboxClose.addEventListener("click", closeLightbox);
    photoLightbox.addEventListener("click", function (e) {
      if (e.target === photoLightbox) closeLightbox();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !photoLightbox.hidden) closeLightbox();
    });
  }

  // ---- adaptive sidebar lock ----
  // If the sidebar's content is short enough to fit the viewport, the default
  // CSS sticky-top (see styles.css) handles everything with zero JS and never
  // clips anything. If it's taller than the viewport, plain CSS sticky (top OR
  // bottom) has no way to *defer* engaging until the content has naturally
  // scrolled into place - it clamps immediately on load. So for that case
  // only: work out the exact scrollY at which the sidebar's own natural
  // (unlocked) bottom edge would just reach the viewport's bottom edge - stay
  // in normal document flow before that point (About/Education), then lock
  // (fixed) for the rest of the page. Everything needed for that scrollY is
  // measured once (and on resize/load) rather than every scroll frame, so the
  // boundary is a fixed number to compare scrollY against - not a live
  // measurement racing the DOM - which is what removes the flicker. There's
  // deliberately no separate "release near the footer" state here - that
  // needed its own live measurement and was the source of every bug in this
  // feature (including the sidebar reappearing mid-page); two reliable
  // states beat three flaky ones.
  var sidebarEl = document.querySelector(".sidebar");
  var sidebarInnerEl = document.querySelector(".sidebar-inner");
  if (sidebarEl && sidebarInnerEl) {
    var sidebarRaf = null;
    var cachedTop = 0; // sidebar's static top, in page (document) coordinates
    var cachedLockAt = 0; // scrollY at which the lock should engage
    var cachedFits = false;
    var topOffset = 40;
    var bottomOffset = 24;

    var measureSidebar = function () {
      var scrollY = window.scrollY || window.pageYOffset;
      var vh = window.innerHeight;
      var asideRect = sidebarEl.getBoundingClientRect();
      var innerH = sidebarInnerEl.getBoundingClientRect().height;
      cachedTop = asideRect.top + scrollY;
      cachedFits = innerH <= vh - topOffset - bottomOffset;
      cachedLockAt = cachedTop + innerH - vh + bottomOffset;
    };

    var layoutSidebar = function () {
      sidebarRaf = null;
      if (window.innerWidth <= 860 || cachedFits) {
        sidebarInnerEl.removeAttribute("data-mode");
        sidebarInnerEl.style.left = "";
        sidebarInnerEl.style.width = "";
        return;
      }
      var scrollY = window.scrollY || window.pageYOffset;

      if (scrollY < cachedLockAt) {
        sidebarInnerEl.setAttribute("data-mode", "free");
        sidebarInnerEl.style.left = "";
        sidebarInnerEl.style.width = "";
      } else {
        var asideRect = sidebarEl.getBoundingClientRect();
        sidebarInnerEl.setAttribute("data-mode", "locked");
        sidebarInnerEl.style.left = asideRect.left + "px";
        sidebarInnerEl.style.width = asideRect.width + "px";
      }
    };
    var requestSidebarLayout = function () {
      if (sidebarRaf === null) sidebarRaf = requestAnimationFrame(layoutSidebar);
    };
    var remeasureAndLayout = function () {
      measureSidebar();
      layoutSidebar();
    };
    remeasureAndLayout();
    window.addEventListener("scroll", requestSidebarLayout, { passive: true });
    window.addEventListener("resize", remeasureAndLayout);
    window.addEventListener("load", remeasureAndLayout);
  }

  // ---- scroll to top ----
  var scrollTopBtn = document.getElementById("scrollTop");
  if (scrollTopBtn) {
    window.addEventListener("scroll", function () {
      scrollTopBtn.classList.toggle("visible", window.scrollY > 400);
    });
    scrollTopBtn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // ---- command palette ----
  var cmdkOverlay = document.getElementById("cmdkOverlay");
  var cmdkInput = document.getElementById("cmdkInput");
  var cmdkBody = document.getElementById("cmdkBody");
  var cmdkTrigger = document.getElementById("cmdkTrigger");
  var cmdkClose = document.getElementById("cmdkClose");

  var ICONS = {
    about: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 6h16M4 12h10M4 18h7"/>',
    education: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 3 2 8l10 5 10-5-10-5Z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M6 10.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-5.5"/>',
    stack: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="m12 3 9 5-9 5-9-5 9-5Z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="m3 13 9 5 9-5"/>',
    experience: '<rect x="3" y="7" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    projects: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 2 3 7l9 5 9-5-9-5Z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M3 12l9 5 9-5M3 17l9 5 9-5"/>',
    leadership: '<circle cx="12" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M8.5 12.5 7 22l5-3 5 3-1.5-9.5"/>',
    talks: '<rect x="9" y="2" width="6" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
    github: '<path fill="currentColor" d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58l-.01-2.23c-3.34.73-4.04-1.42-4.04-1.42-.55-1.38-1.33-1.76-1.33-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.8 1.3 3.49.99.11-.78.42-1.3.76-1.6-2.66-.3-5.47-1.34-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.53.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.6-2.81 5.62-5.49 5.92.43.37.81 1.1.81 2.22l-.01 3.29c0 .32.22.7.83.58A12 12 0 0 0 12 .5Z"/>',
    linkedin: '<path fill="currentColor" d="M20.45 20.45h-3.56v-5.58c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.95v5.67H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.38-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.07 2.07 0 1 1 0-4.13 2.07 2.07 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45Z"/>',
    sun: '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>',
    cosmos: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M19 14.5A8 8 0 1 1 9.5 5a6.2 6.2 0 0 0 9.5 9.5Z"/><path fill="currentColor" d="M18 3l.8 1.9L20.7 6l-1.9.8L18 8.7l-.8-1.9L15.3 6l1.9-1.1L18 3ZM22 10l.5 1.2 1.2.5-1.2.5L22 13.4l-.5-1.2-1.2-.5 1.2-.5L22 10Z"/>',
    moon: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M20 14.5A9 9 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>',
    auto: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" d="M12 3a9 9 0 0 1 0 18V3Z"/>',
    resume: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v11m0 0 4-4m-4 4-4-4M5 19h14"/>',
    vcard: '<rect x="3" y="6" width="18" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M3 8l9 6 9-6"/>'
  };

  function svg(name) { return '<svg viewBox="0 0 24 24" width="16" height="16">' + ICONS[name] + '</svg>'; }

  function goTo(hash) {
    var el = document.querySelector(hash);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  }
  function openUrl(url) { window.open(addUtm(url), "_blank", "noopener"); }

  var cmdkGroups = [
    {
      label: "Portfolio",
      items: [
        { label: "About", icon: "about", action: function () { goTo("#about"); } },
        { label: "Education", icon: "education", action: function () { goTo("#education"); } },
        { label: "Stack", icon: "stack", action: function () { goTo("#stack"); } },
        { label: "Experience", icon: "experience", action: function () { goTo("#experience"); } },
        { label: "Projects", icon: "projects", action: function () { goTo("#projects"); } },
        { label: "Leadership", icon: "leadership", action: function () { goTo("#leadership"); } },
        { label: "Talks & Workshops", icon: "talks", action: function () { goTo("#extras"); } },
        { label: "Resume", icon: "resume", action: function () { openUrl("assets/resume.pdf"); } },
        { label: "Save Contact (vCard)", icon: "vcard", action: function () { downloadVCard(); } }
      ]
    },
    {
      label: "Social Links",
      items: [
        { label: "GitHub", icon: "github", action: function () { openUrl("https://github.com/rakshita-vijay"); } },
        { label: "LinkedIn", icon: "linkedin", action: function () { openUrl("https://www.linkedin.com/in/rakshita-vijay/"); } }
      ]
    },
    {
      label: "Theme",
      items: [
        { label: "Light", icon: "sun", action: function () { applyTheme("light"); } },
        { label: "Dark", icon: "moon", action: function () { applyTheme("dark"); } },
        { label: "Dark Mythical", icon: "cosmos", action: function () { applyTheme("cosmos", true); } },
        { label: "Auto", icon: "auto", action: function () { applyTheme("auto"); } }
      ]
    }
  ];

  var activeIndex = -1;
  var currentFiltered = [];
  var flatRendered = [];

  function renderGroups(groups) {
    cmdkBody.innerHTML = "";
    var flat = [];
    var anyItems = groups.some(function (g) { return g.items.length; });
    if (!anyItems) {
      var empty = document.createElement("div");
      empty.className = "cmdk-empty";
      empty.textContent = "No matches.";
      cmdkBody.appendChild(empty);
      return flat;
    }
    groups.forEach(function (g) {
      if (!g.items.length) return;
      var label = document.createElement("div");
      label.className = "cmdk-group-label";
      label.textContent = g.label;
      cmdkBody.appendChild(label);
      g.items.forEach(function (item) {
        var row = document.createElement("div");
        row.className = "cmdk-item";
        row.innerHTML = svg(item.icon) + "<span>" + item.label + "</span>";
        row.addEventListener("click", function () { runItem(item); });
        cmdkBody.appendChild(row);
        flat.push({ item: item, el: row });
      });
    });
    return flat;
  }

  function filterItems(q) {
    q = q.trim().toLowerCase();
    var groups = !q ? cmdkGroups : cmdkGroups.map(function (g) {
      return { label: g.label, items: g.items.filter(function (i) { return i.label.toLowerCase().indexOf(q) !== -1; }) };
    });
    flatRendered = renderGroups(groups);
    currentFiltered = flatRendered.map(function (r) { return r.item; });
    activeIndex = flatRendered.length ? 0 : -1;
    if (flatRendered.length) flatRendered[0].el.classList.add("active");
  }

  function runItem(item) {
    closePalette();
    item.action();
  }

  function openPalette() {
    cmdkOverlay.hidden = false;
    cmdkInput.value = "";
    filterItems("");
    cmdkInput.focus();
  }
  function closePalette() {
    cmdkOverlay.hidden = true;
  }

  if (cmdkOverlay && cmdkInput && cmdkBody) {
    if (cmdkTrigger) cmdkTrigger.addEventListener("click", openPalette);
    if (cmdkClose) cmdkClose.addEventListener("click", closePalette);

    document.addEventListener("keydown", function (e) {
      var isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      if (isCmdK) {
        e.preventDefault();
        cmdkOverlay.hidden ? openPalette() : closePalette();
        return;
      }
      if (cmdkOverlay.hidden) return;
      if (e.key === "Escape") { closePalette(); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!flatRendered.length) return;
        flatRendered[activeIndex] && flatRendered[activeIndex].el.classList.remove("active");
        activeIndex = e.key === "ArrowDown"
          ? (activeIndex + 1) % flatRendered.length
          : (activeIndex - 1 + flatRendered.length) % flatRendered.length;
        flatRendered[activeIndex].el.classList.add("active");
        flatRendered[activeIndex].el.scrollIntoView({ block: "nearest" });
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (currentFiltered[activeIndex]) runItem(currentFiltered[activeIndex]);
      }
    });

    cmdkInput.addEventListener("input", function () { filterItems(cmdkInput.value); });
    cmdkOverlay.addEventListener("click", function (e) {
      if (e.target === cmdkOverlay) closePalette();
    });
  }
})();
