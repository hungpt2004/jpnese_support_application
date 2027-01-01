/* =====================================================================
   KOTOBA KANJI LEARNING & TEST MODULE (JLPT N5–N1)
   - 2,211 JLPT Kanji catalog with Uppercase Han-Viet, On'yomi, Kun'yomi
   - 3 Modes:
       1) Square Grid (Mastered Kanji highlighted in Green + Pick-to-Test mode)
       2) Quizlet-Style 3D Swipe Flashcard (Swipe Left = Chưa thuộc, Right = Thuộc)
       3) JLPT Contextual Kanji Test (Mastered Random / Custom Picker / Level Random,
          Question Count, Fast Per-Question Countdown Timer, Retry-Wrong Round, XP/Coins)
   - Mazii-style Handwriting Recognition (PC mouse + iPad / Mobile Touch)
   - Official KanjiVG Animated Stroke Order Player + Trace Practice Canvas
   ===================================================================== */
(function () {
  "use strict";

  const PAGE_SIZE = 60;
  const KANJI_CATALOG_CACHE_KEY = "kotoba_kanji_catalog_v2";
  const KANJI_SVG_CACHE_NAME = "kotoba-kanjivg-svg-v1";
  const KANJI_FC_STORAGE_PREFIX = "kotoba_kanji_fc_progress_v1:";
  const KANJI_FC_LAST_LEVEL_PREFIX = "kotoba_kanji_fc_last_level_v1:";
  const KANJICANVAS_SCRIPT_URL = "https://cdn.jsdelivr.net/gh/asdfjkl/kanjicanvas@master/docs/resources/javascript/kanji-canvas.min.js";
  const KANJICANVAS_PATTERNS_URL = "https://cdn.jsdelivr.net/gh/asdfjkl/kanjicanvas@master/docs/resources/javascript/ref-patterns.js";

  let _kanjiHoverPrefetchTimer = null;
  const _kanjiDetailInFlight = new Map();
  const _kanjiSvgInFlight = new Map();

  const kanjiState = {
    loaded: false,
    masteryLoaded: false,
    loadingPromise: null,
    catalog: [],
    byChar: new Map(),
    masteredSet: new Set(),
    statsByKanji: {},
    counts: { "5": 0, "4": 0, "3": 0, "2": 0, "1": 0, all: 0 },
    level: "all",
    levelManuallyChosen: false,
    masteryFilter: "all", // "all" | "unlearned" | "mastered"
    query: "",
    mode: "grid", // "grid" | "flashcard" | "test"
    gridPickMode: false,
    page: 1,
    filtered: [],
    detailChar: "",
    detailCache: new Map(),
    svgCache: new Map(),
    offlineEnginePromise: null
  };

  // Quizlet-style 3D Swipe Flashcard state for Kanji
  const kanjiFc = {
    boundEl: null,
    order: [],
    shuffledActive: false,
    index: 0,
    roundCompleted: false,
    roundFilterWeak: false,
    history: [], // { kanji, prevIndex, prevMastered, newMastered }
    animating: false,
    dragging: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startTs: 0,
    dx: 0,
    dy: 0,
    rafId: null
  };

  // Persistent progress store for Kanji Flashcards (DB + localStorage mirror)
  const kanjiFcProgress = {
    byKey: {}, // { "__KANJI__:5": { bookKey, filterMode, currentIndex, currentEntryId, totalCards, orderIds, completed, updatedAt } }
    decidedInSession: new Set(),
    autoRestoredKeys: new Set(),
    saveTimerId: null,
    pendingPayload: null,
    loadedFromServer: false
  };

  // Contextual Kanji Test state
  const kanjiTest = {
    phase: "setup", // "setup" | "running" | "result"
    source: "level", // "mastered" | "custom" | "level"
    sourceManuallyChosen: false,
    level: "5",
    questionCount: 10,
    timePerQuestion: 10, // seconds; 0 = unlimited
    readingScope: "mixed", // "mixed" | "on" | "kun" | "single"
    generationMode: "bank", // "bank" | "ai"
    retryWrong: true,
    demoteWrongMastered: false,
    customSet: new Set(),
    pickerLevel: "5",
    pickerQuery: "",
    // Active run state
    questions: [],
    retryQueue: [],
    round: "initial", // "initial" | "retry"
    qIndex: 0,
    answered: false,
    lastCorrect: false,
    streak: 0,
    maxStreak: 0,
    firstRoundLog: [], // { question, selected, correct, timedOut, elapsedMs }
    timerInterval: null,
    questionStartedAt: 0,
    remainingMs: 0,
    lastSubmitResponse: null
  };

  // Stroke animator state
  const strokePlayer = {
    paths: [],
    numbers: [],
    dotEl: null,
    playing: false,
    speed: 1,
    showNumbers: true,
    currentStroke: 0,
    rafId: null,
    pauseTimerId: null
  };

  // Handwriting search pad state
  const drawPad = {
    bound: false,
    canvas: null,
    ctx: null,
    drawing: false,
    pointerId: null,
    strokes: [],
    currentStroke: null,
    startedAt: 0,
    recognizeTimer: null,
    recognizeSeq: 0,
    logicalSize: 280
  };

  // Detail modal trace-practice pad state
  const practicePad = {
    bound: false,
    active: false,
    drawing: false,
    pointerId: null,
    strokesDrawn: 0,
    canvas: null,
    ctx: null
  };

  const ROMAJI_TABLE = [
    ["ltsu","っ"],["xtsu","っ"],["sha","しゃ"],["shi","し"],["shu","しゅ"],["sho","しょ"],
    ["chi","ち"],["cha","ちゃ"],["chu","ちゅ"],["cho","ちょ"],["tsu","つ"],
    ["kya","きゃ"],["kyu","きゅ"],["kyo","きょ"],["gya","ぎゃ"],["gyu","ぎゅ"],["gyo","ぎょ"],
    ["nya","にゃ"],["nyu","にゅ"],["nyo","にょ"],["hya","ひゃ"],["hyu","ひゅ"],["hyo","ひょ"],
    ["bya","びゃ"],["byu","びゅ"],["byo","びょ"],["pya","ぴゃ"],["pyu","ぴゅ"],["pyo","ぴょ"],
    ["mya","みゃ"],["myu","みゅ"],["myo","みょ"],["rya","りゃ"],["ryu","りゅ"],["ryo","りょ"],
    ["ja","じゃ"],["ju","じゅ"],["jo","じょ"],["ji","じ"],["fu","ふ"],
    ["ka","か"],["ki","き"],["ku","く"],["ke","け"],["ko","こ"],
    ["ga","が"],["gi","ぎ"],["gu","ぐ"],["ge","げ"],["go","ご"],
    ["sa","さ"],["si","し"],["su","す"],["se","せ"],["so","そ"],
    ["za","ざ"],["zi","じ"],["zu","ず"],["ze","ぜ"],["zo","ぞ"],
    ["ta","た"],["ti","ち"],["tu","つ"],["te","て"],["to","と"],
    ["da","だ"],["di","ぢ"],["du","づ"],["de","で"],["do","ど"],
    ["na","な"],["ni","に"],["nu","ぬ"],["ne","ね"],["no","の"],
    ["ha","は"],["hi","ひ"],["hu","ふ"],["he","へ"],["ho","ほ"],
    ["ba","ば"],["bi","び"],["bu","ぶ"],["be","べ"],["bo","ぼ"],
    ["pa","ぱ"],["pi","ぴ"],["pu","ぷ"],["pe","ぺ"],["po","ぽ"],
    ["ma","ま"],["mi","み"],["mu","む"],["me","め"],["mo","も"],
    ["ya","や"],["yu","ゆ"],["yo","よ"],
    ["ra","ら"],["ri","り"],["ru","る"],["re","れ"],["ro","ろ"],
    ["wa","わ"],["wo","を"],["nn","ん"],
    ["a","あ"],["i","い"],["u","う"],["e","え"],["o","お"]
  ];

  function foldVietnamese(raw) {
    return typeof window.kotobaFoldVietnamese === "function"
      ? window.kotobaFoldVietnamese(raw, { lower: true })
      : String(raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();
  }

  function kataToHira(raw) {
    return typeof window.kotobaKataToHira === "function"
      ? window.kotobaKataToHira(raw, { stripDots: true })
      : String(raw || "").replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60)).replace(/[.\-]/g, "").trim();
  }

  function romajiToHira(raw) {
    const s = String(raw || "").toLowerCase().trim();
    if (!/^[a-z\- ]+$/.test(s) || s.length < 2) return "";
    let out = "";
    let i = 0;
    while (i < s.length) {
      if (s[i] === " " || s[i] === "-") { i++; continue; }
      if (i + 1 < s.length && s[i] === s[i + 1] && "kstpgzdbpcrjfhmyw".includes(s[i])) {
        out += "っ";
        i++;
        continue;
      }
      let matched = false;
      for (const [rom, kana] of ROMAJI_TABLE) {
        if (s.startsWith(rom, i)) {
          out += kana;
          i += rom.length;
          matched = true;
          break;
        }
      }
      if (!matched) {
        if (s[i] === "n") {
          out += "ん";
          i++;
        } else {
          return "";
        }
      }
    }
    return out;
  }

  function preprocessCatalogItem(raw) {
    const hv = String(raw.hv || "").toUpperCase();
    const hva = Array.isArray(raw.hva) && raw.hva.length ? raw.hva.map((x) => String(x).toUpperCase()) : (hv ? [hv] : []);
    const on = Array.isArray(raw.on) ? raw.on : [];
    const kun = Array.isArray(raw.kun) ? raw.kun : [];
    const vi = String(raw.vi || "");
    const en = String(raw.en || "");
    // Defer expensive Unicode NFD folding & kana normalization lazily so 2,211 items mount in < 2ms (zero main-thread freeze!)
    return {
      k: raw.k,
      lv: Number(raw.lv) || 0,
      hv,
      hva,
      on,
      kun,
      sc: Number(raw.sc) || 0,
      f: Number(raw.f) || 9999,
      vi,
      en,
      _indexed: false,
      _hvFold: null,
      _viFold: "",
      _enFold: "",
      _readingsHira: null
    };
  }

  function ensureKanjiSearchIndex(item) {
    if (item._indexed) return item;
    item._hvFold = item.hva.map(foldVietnamese);
    item._viFold = foldVietnamese(item.vi);
    item._enFold = item.en.toLowerCase();
    item._readingsHira = [...item.on, ...item.kun].map(kataToHira).filter(Boolean);
    item._indexed = true;
    return item;
  }

  function warmKanjiSearchIndexIdle() {
    const items = kanjiState.catalog;
    if (!items.length) return;
    let cursor = 0;
    const step = (deadline) => {
      const budgetMs = deadline && typeof deadline.timeRemaining === "function"
        ? Math.max(4, deadline.timeRemaining())
        : 6;
      const start = performance.now();
      while (cursor < items.length && (performance.now() - start) < budgetMs) {
        ensureKanjiSearchIndex(items[cursor++]);
      }
      if (cursor < items.length) {
        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(step, { timeout: 1500 });
        } else {
          setTimeout(() => step(null), 24);
        }
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(step, { timeout: 1500 });
    } else {
      setTimeout(() => step(null), 40);
    }
  }

  function isKanjiMastered(ch) {
    return kanjiState.masteredSet.has(ch);
  }

  async function loadKanjiMasteryFromServer() {
    if (!state.authenticated) return;
    try {
      const [res, progressRes] = await Promise.all([
        api("/api/kanji/mastery", { background: true }),
        api("/api/vocabulary/flashcard-progress", { background: true }).catch(() => null)
      ]);
      kanjiState.masteredSet = new Set(Array.isArray(res?.mastered) ? res.mastered : []);
      kanjiState.statsByKanji = res?.statsByKanji && typeof res.statsByKanji === "object" ? res.statsByKanji : {};
      kanjiState.masteryLoaded = true;
      K.mergeKanjiFlashcardProgress(progressRes?.progressByBook || null);
      if (!kanjiTest.sourceManuallyChosen) {
        kanjiTest.source = kanjiState.masteredSet.size > 0 ? "mastered" : "level";
      }
    } catch {
      K.mergeKanjiFlashcardProgress(null);
    }
  }

  function readPersistentCatalogCache() {
    try {
      const raw = localStorage.getItem(KANJI_CATALOG_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) return parsed;
    } catch { /* ignore storage errors */ }
    return null;
  }

  function writePersistentCatalogCache(payload) {
    if (!payload || !Array.isArray(payload.items) || !payload.items.length) return;
    try {
      localStorage.setItem(KANJI_CATALOG_CACHE_KEY, JSON.stringify({
        savedAt: Date.now(),
        total: payload.total || payload.items.length,
        counts: payload.counts || {},
        items: payload.items
      }));
    } catch { /* ignore quota exceeded */ }
  }

  function hydrateKanjiCatalogPayload(catalogRes) {
    const items = Array.isArray(catalogRes?.items) ? catalogRes.items.map(preprocessCatalogItem) : [];
    kanjiState.catalog = items;
    kanjiState.byChar.clear();
    items.forEach((item) => kanjiState.byChar.set(item.k, item));
    const counts = catalogRes?.counts || {};
    kanjiState.counts = {
      all: items.length,
      "5": Number(counts["5"]) || 0,
      "4": Number(counts["4"]) || 0,
      "3": Number(counts["3"]) || 0,
      "2": Number(counts["2"]) || 0,
      "1": Number(counts["1"]) || 0
    };
    kanjiState.loaded = true;
    updateLevelCountBadges();
    warmKanjiSearchIndexIdle();
    return items;
  }

  function fetchAndHydrateKanjiCatalog({ background = false } = {}) {
    if (kanjiState.loaded) return Promise.resolve(kanjiState.catalog);
    if (kanjiState.loadingPromise) return kanjiState.loadingPromise;

    // 1) Instant Stale-While-Revalidate hydration from browser localStorage (<15ms!)
    const cached = readPersistentCatalogCache();
    if (cached) {
      hydrateKanjiCatalogPayload(cached);
      if (state.authenticated && !kanjiState.masteryLoaded) {
        loadKanjiMasteryFromServer().then(() => {
          if ($("#view-kanji")?.classList.contains("active")) {
            updateLevelCountBadges();
            renderKanjiWorkspace();
          }
        }).catch(() => {});
      }
      // Refresh silently only if cache is older than 24h
      if (Date.now() - (Number(cached.savedAt) || 0) > 24 * 60 * 60 * 1000) {
        api("/api/kanji/catalog", { background: true, etagCacheKey: "kanji-catalog-v1" })
          .then((fresh) => {
            if (fresh && Array.isArray(fresh.items) && fresh.items.length) {
              writePersistentCatalogCache(fresh);
            }
          })
          .catch(() => {});
      }
      return Promise.resolve(kanjiState.catalog);
    }

    kanjiState.loadingPromise = (async () => {
      const [catalogRes] = await Promise.all([
        api("/api/kanji/catalog", {
          background,
          etagCacheKey: "kanji-catalog-v1",
          ttlMs: 12 * 60 * 60 * 1000
        }),
        state.authenticated && !kanjiState.masteryLoaded ? loadKanjiMasteryFromServer() : Promise.resolve()
      ]);
      writePersistentCatalogCache(catalogRes);
      return hydrateKanjiCatalogPayload(catalogRes);
    })().finally(() => {
      kanjiState.loadingPromise = null;
    });
    return kanjiState.loadingPromise;
  }

  function preloadKanjiCatalog() {
    if (kanjiState.loaded || kanjiState.loadingPromise) return;
    fetchAndHydrateKanjiCatalog({ background: true }).catch(() => {});
  }

  function preloadKanjiWorkspace() {
    const start = async () => {
      try {
        await fetchAndHydrateKanjiCatalog({ background: true });
        if (state.authenticated && !kanjiState.masteryLoaded) {
          await loadKanjiMasteryFromServer();
        }
        // If user already switched to Kanji view while preloading finished, paint immediately
        if ($("#view-kanji")?.classList.contains("active")) {
          applyKanjiFilters({ resetPage: false, resetFc: false });
        }
      } catch {
        // silent background preload
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => { start(); }, { timeout: 600 });
    } else {
      setTimeout(start, 60);
    }
  }

  async function loadKanjiWorkspace() {
    if (kanjiState.loaded) {
      if (state.authenticated && !kanjiState.masteryLoaded) {
        await loadKanjiMasteryFromServer();
      }
      if (!kanjiState.filtered.length && kanjiState.catalog.length && !kanjiState.query && kanjiState.masteryFilter === "all") {
        applyKanjiFilters({ resetPage: true, resetFc: true });
      } else {
        applyKanjiFilters({ resetPage: false, resetFc: false });
      }
      return;
    }

    const grid = $("#kanji-grid");
    if (grid) grid.innerHTML = inlineLoadingMarkup("Đang tải 2.211 chữ Kanji JLPT N5–N1…");

    try {
      await fetchAndHydrateKanjiCatalog({ background: false });
      if (state.authenticated && !kanjiState.masteryLoaded) {
        await loadKanjiMasteryFromServer();
      }
      applyKanjiFilters({ resetPage: true, resetFc: true });
    } catch (error) {
      if (grid) {
        grid.innerHTML = `<div class="kanji-empty-state"><p>${escapeHtml(error.message || "Không tải được kho Kanji.")}</p></div>`;
      }
      toast(error.message || "Không tải được dữ liệu Kanji.", "error");
    }
  }

  function resetKanjiMasteryUi() {
    K.closeKanjiDetail();
    K.stopKanjiTestTimer();
    clearTimeout(kanjiFcProgress.saveTimerId);
    kanjiFcProgress.saveTimerId = null;
    kanjiFcProgress.pendingPayload = null;
    kanjiFcProgress.byKey = {};
    kanjiFcProgress.decidedInSession.clear();
    kanjiFcProgress.autoRestoredKeys.clear();
    kanjiFcProgress.loadedFromServer = false;
    kanjiState.masteredSet.clear();
    kanjiState.statsByKanji = {};
    kanjiState.masteryLoaded = false;
    kanjiState.levelManuallyChosen = false;
    kanjiTest.customSet.clear();
    kanjiTest.phase = "setup";
    kanjiTest.sourceManuallyChosen = false;
    kanjiTest.source = "level";
    kanjiFc.history = [];
    kanjiFc.shuffledActive = false;
    kanjiFc.roundCompleted = false;
    kanjiFc.index = 0;
    if ($("#kanji-fc-resume-banner")) $("#kanji-fc-resume-banner").hidden = true;
  }

  function updateLevelCountBadges() {
    const map = {
      "#kanji-count-all": kanjiState.counts.all,
      "#kanji-count-5": kanjiState.counts["5"],
      "#kanji-count-4": kanjiState.counts["4"],
      "#kanji-count-3": kanjiState.counts["3"],
      "#kanji-count-2": kanjiState.counts["2"],
      "#kanji-count-1": kanjiState.counts["1"],
      "#kanji-mastered-total": kanjiState.masteredSet.size
    };
    Object.entries(map).forEach(([sel, val]) => {
      const el = $(sel);
      if (el) el.textContent = Number(val || 0).toLocaleString("vi-VN");
    });
  }

  function matchesKanjiQuery(item, rawQuery, foldedQuery, hiraQuery, romajiHira) {
    if (!rawQuery) return true;
    ensureKanjiSearchIndex(item);
    if (rawQuery.includes(item.k)) return true;
    if (item._hvFold.some((hv) => hv === foldedQuery || hv.startsWith(foldedQuery) || hv.includes(foldedQuery))) return true;
    if (hiraQuery && item._readingsHira.some((r) => r.includes(hiraQuery))) return true;
    if (romajiHira && item._readingsHira.some((r) => r.includes(romajiHira))) return true;
    if (foldedQuery.length >= 2 && item._viFold && item._viFold.includes(foldedQuery)) return true;
    if (foldedQuery.length >= 3 && item._enFold && item._enFold.includes(foldedQuery)) return true;
    return false;
  }

  function applyKanjiFilters({ resetPage = true, resetFc = true } = {}) {
    const rawQuery = (kanjiState.query || "").trim();
    const foldedQuery = foldVietnamese(rawQuery);
    const hiraQuery = /[\u3040-\u30ff]/.test(rawQuery) ? kataToHira(rawQuery) : "";
    const romajiHira = romajiToHira(rawQuery);

    const levelFilter = kanjiState.level;
    const mFilter = kanjiState.masteryFilter || "all";
    let list = kanjiState.catalog.filter((item) => {
      if (levelFilter !== "all" && String(item.lv) !== String(levelFilter)) return false;
      if (mFilter === "mastered" && !isKanjiMastered(item.k)) return false;
      if (mFilter === "unlearned" && isKanjiMastered(item.k)) return false;
      return matchesKanjiQuery(item, rawQuery, foldedQuery, hiraQuery, romajiHira);
    });

    if (rawQuery) {
      const scoreOf = (item) => {
        ensureKanjiSearchIndex(item);
        if (item.k === rawQuery) return 100;
        if (rawQuery.includes(item.k)) return 90;
        if (item._hvFold[0] === foldedQuery) return 85;
        if (item._hvFold.some((hv) => hv === foldedQuery)) return 80;
        if (item._hvFold.some((hv) => hv.startsWith(foldedQuery))) return 70;
        if (hiraQuery && item._readingsHira.some((r) => r === hiraQuery)) return 68;
        if (romajiHira && item._readingsHira.some((r) => r === romajiHira)) return 65;
        return 40;
      };
      list = [...list].sort((a, b) => scoreOf(b) - scoreOf(a) || b.lv - a.lv || a.f - b.f);
    }

    kanjiState.filtered = list;
    if (resetPage) kanjiState.page = 1;
    if (resetFc) {
      kanjiFc.roundFilterWeak = false;
      kanjiFc.shuffledActive = false;
      kanjiFc.roundCompleted = false;
      kanjiFc.history = [];
      kanjiFc.order = list.map((item) => item.k);
      kanjiFc.index = 0;
      $("#kanji-fc-card")?.classList.remove("is-flipped");
    }
    renderKanjiWorkspace();
  }

  function setKanjiMode(nextMode) {
    const valid = ["grid", "flashcard", "test"].includes(nextMode) ? nextMode : "grid";
    K.closeKanjiDetail({ restoreScroll: false });
    if (kanjiState.mode === "flashcard" && valid !== "flashcard") {
      K.flushKanjiFlashcardProgressKeepalive();
    }
    if (kanjiState.mode === "test" && valid !== "test" && kanjiTest.phase === "running") {
      K.stopKanjiTestTimer();
      kanjiTest.phase = "setup";
    }
    kanjiState.mode = valid;
    if (valid === "test") {
      if (!kanjiTest.sourceManuallyChosen) {
        if (kanjiTest.customSet.size > 0) kanjiTest.source = "custom";
        else if (kanjiState.masteredSet.size > 0) kanjiTest.source = "mastered";
        else kanjiTest.source = "level";
      }
    }
    renderKanjiWorkspace();
  }

  function renderKanjiWorkspace() {
    updateLevelCountBadges();

    document.querySelectorAll("[data-kanji-level]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.kanjiLevel === String(kanjiState.level));
    });
    document.querySelectorAll("[data-kanji-mfilter]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.kanjiMfilter === String(kanjiState.masteryFilter));
    });
    document.querySelectorAll("[data-kanji-mode]").forEach((btn) => {
      const active = btn.dataset.kanjiMode === kanjiState.mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    const clearBtn = $("#kanji-search-clear");
    if (clearBtn) clearBtn.hidden = !(kanjiState.query || "").trim();

    const detailOpen = Boolean(kanjiState.detailChar);
    const detailPanel = $("#kanji-detail-panel");
    const controlPanel = $("#kanji-control-panel");
    const gridPanel = $("#kanji-grid-panel");
    const fcPanel = $("#kanji-flashcard-panel");
    const testPanel = $("#kanji-test-panel");

    if (detailPanel) detailPanel.hidden = !detailOpen;
    if (controlPanel) controlPanel.hidden = detailOpen || kanjiState.mode === "test";

    const pickToggleBtn = $("#kanji-grid-pick-toggle");
    if (pickToggleBtn) {
      pickToggleBtn.hidden = kanjiState.mode !== "grid";
      pickToggleBtn.classList.toggle("is-active", kanjiState.gridPickMode);
      pickToggleBtn.setAttribute("aria-pressed", String(kanjiState.gridPickMode));
      pickToggleBtn.textContent = kanjiState.gridPickMode ? "✓ Đang chọn chữ test" : "☑ Chọn chữ để test";
    }
    renderGridPickBar();

    const summary = $("#kanji-result-summary");
    if (summary) {
      const lvLabel = kanjiState.level === "all" ? "N5–N1" : `N${kanjiState.level}`;
      const masteredInFiltered = kanjiState.filtered.filter((item) => isKanjiMastered(item.k)).length;
      summary.textContent = `${kanjiState.filtered.length.toLocaleString("vi-VN")} chữ (${lvLabel}) · Thuộc ${masteredInFiltered}`;
    }

    if (gridPanel) gridPanel.hidden = detailOpen || kanjiState.mode !== "grid";
    if (fcPanel) fcPanel.hidden = detailOpen || kanjiState.mode !== "flashcard";
    if (testPanel) testPanel.hidden = detailOpen || kanjiState.mode !== "test";

    if (detailOpen) return;

    if (kanjiState.mode === "grid") {
      renderKanjiGrid();
    } else if (kanjiState.mode === "flashcard") {
      K.renderKanjiFlashcard();
    } else {
      K.renderKanjiTestPanel();
    }
  }

  function renderGridPickBar() {
    const bar = $("#kanji-grid-pick-bar");
    if (!bar) return;
    const visible = kanjiState.mode === "grid" && (kanjiState.gridPickMode || kanjiTest.customSet.size > 0);
    bar.hidden = !visible;
    if (!visible) return;

    const picked = [...kanjiTest.customSet];
    if ($("#kanji-grid-pick-count")) $("#kanji-grid-pick-count").textContent = `${picked.length} chữ`;
    const goBtn = $("#kanji-grid-pick-go-test");
    if (goBtn) goBtn.disabled = picked.length === 0;
    const preview = $("#kanji-grid-pick-preview");
    if (preview) {
      preview.innerHTML = picked.slice(0, 14).map((ch) =>
        `<button type="button" class="kanji-pick-mini-tag" data-unpick-kanji="${escapeHtml(ch)}" title="Bỏ chọn ${escapeHtml(ch)}" lang="ja">${escapeHtml(ch)} ×</button>`
      ).join("") + (picked.length > 14 ? `<span class="kanji-pick-more">+${picked.length - 14}</span>` : "");
    }
  }

  function renderKanjiGrid() {
    const grid = $("#kanji-grid");
    const empty = $("#kanji-empty-state");
    const pagination = $("#kanji-pagination");
    if (!grid) return;

    const total = kanjiState.filtered.length;
    if (!total) {
      grid.innerHTML = "";
      if (empty) empty.hidden = false;
      if (pagination) pagination.hidden = true;
      return;
    }
    if (empty) empty.hidden = true;

    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    kanjiState.page = Math.max(1, Math.min(kanjiState.page, totalPages));
    const start = (kanjiState.page - 1) * PAGE_SIZE;
    const slice = kanjiState.filtered.slice(start, start + PAGE_SIZE);

    grid.innerHTML = slice.map((item) => {
      const mastered = isKanjiMastered(item.k);
      const picked = kanjiTest.customSet.has(item.k);
      const cls = [
        "kanji-square-card",
        `is-n${item.lv}`,
        mastered ? "is-mastered" : "",
        picked ? "is-picked" : "",
        kanjiState.gridPickMode ? "is-pick-mode" : ""
      ].filter(Boolean).join(" ");
      return `
        <button type="button" class="${cls}" data-open-kanji="${escapeHtml(item.k)}" role="listitem"
                aria-label="Kanji ${escapeHtml(item.k)} — ${escapeHtml(item.hv)} — JLPT N${item.lv}${mastered ? " — Đã thuộc" : ""}">
          <div class="kanji-card-meta">
            <span class="kanji-card-lv is-n${item.lv}">N${item.lv}</span>
            <span class="kanji-card-meta-right">
              ${mastered ? `<span class="kanji-card-mastered-badge" title="Đã thuộc">✓</span>` : (item.sc ? `<span class="kanji-card-sc">${item.sc} nét</span>` : "")}
              ${picked ? `<span class="kanji-card-picked-badge" title="Đã chọn kiểm tra">★</span>` : ""}
            </span>
          </div>
          <strong class="kanji-card-char" lang="ja">${escapeHtml(item.k)}</strong>
          <span class="kanji-card-hv">${escapeHtml(item.hv || "—")}</span>
        </button>
      `;
    }).join("");

    if (pagination) {
      if (totalPages <= 1) {
        pagination.hidden = true;
        pagination.innerHTML = "";
      } else {
        pagination.hidden = false;
        pagination.innerHTML = `
          <button type="button" class="button button-outline button-small" data-kanji-page="${kanjiState.page - 1}" ${kanjiState.page <= 1 ? "disabled" : ""}>← Trang trước</button>
          <span class="kanji-page-status">Trang <b>${kanjiState.page}</b> / ${totalPages} <small>(${start + 1}–${Math.min(start + PAGE_SIZE, total)} / ${total})</small></span>
          <button type="button" class="button button-outline button-small" data-kanji-page="${kanjiState.page + 1}" ${kanjiState.page >= totalPages ? "disabled" : ""}>Trang sau →</button>
        `;
      }
    }
  }

  /* =====================================================================
     OPTIMISTIC KANJI MASTERY PERSISTENCE
     ===================================================================== */
  async function persistKanjiMastery(ch, mastered, rollbackMastered) {
    if (mastered) kanjiState.masteredSet.add(ch);
    else kanjiState.masteredSet.delete(ch);
    updateLevelCountBadges();
    syncDetailMasteryButton();

    if (!state.authenticated) return;
    try {
      const res = await api("/api/kanji/mastery", {
        method: "POST",
        background: true,
        body: JSON.stringify({
          kanji: ch,
          status: mastered ? "MASTERED" : "UNLEARNED"
        })
      });
      if (res && typeof res.mastered === "boolean") {
        if (res.mastered) kanjiState.masteredSet.add(ch);
        else kanjiState.masteredSet.delete(ch);
      }
      if (res && Number(res.pointsEarned) > 0) {
        if (typeof res.pointsBalance === "number") {
          window.kotobaSyncPointsBalance?.(res.pointsBalance);
        }
        window.markRewardsDirty?.();
        window.refreshDashboardStats?.({ triggerCelebration: true });
        toast(`🪙 +${res.pointsEarned} xu · ${res.rewardBreakdown || `Đã thuộc Kanji 「${ch}」!`}`, "reward", 3200);
      }
      updateLevelCountBadges();
      syncDetailMasteryButton();
    } catch (error) {
      if (rollbackMastered) kanjiState.masteredSet.add(ch);
      else kanjiState.masteredSet.delete(ch);
      renderKanjiWorkspace();
      syncDetailMasteryButton();
      toast(error.message || "Không lưu được trạng thái thuộc chữ Kanji.", "error");
    }
  }

  function syncDetailMasteryButton() {
    const btn = $("#kanji-detail-mastery-btn");
    if (!btn || !kanjiState.detailChar) return;
    const mastered = isKanjiMastered(kanjiState.detailChar);
    btn.classList.toggle("is-mastered", mastered);
    btn.setAttribute("aria-pressed", String(mastered));
    btn.textContent = mastered ? "✓ Đã thuộc" : "○ Chưa thuộc";
  }

  function speakKanjiReading(text) {
    const clean = String(text || "").replace(/[.\-]/g, "").trim();
    if (!clean) return;
    if (typeof speakJapaneseText === "function") {
      speakJapaneseText(clean);
      return;
    }
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(clean);
        u.lang = "ja-JP";
        u.rate = 0.9;
        window.speechSynthesis.speak(u);
      } catch {
        // ignore
      }
    }
  }

  function renderReadingChips(container, list, kind) {
    if (!container) return;
    if (!Array.isArray(list) || !list.length) {
      container.innerHTML = `<span class="kanji-reading-empty">—</span>`;
      return;
    }
    container.innerHTML = list.slice(0, 12).map((reading) => {
      const cleanSpeak = String(reading).replace(/[.\-]/g, "");
      return `<button type="button" class="kanji-reading-chip is-${kind}" data-kanji-speak="${escapeHtml(cleanSpeak)}" title="Nghe phát âm ${escapeHtml(reading)}" lang="ja">${escapeHtml(reading)}</button>`;
    }).join("");
  }

  const K = (window.__kotobaKanjiCtx = {
    kanjiState, kanjiFc, kanjiFcProgress, kanjiTest, strokePlayer, drawPad, practicePad,
    KANJI_SVG_CACHE_NAME, KANJI_FC_STORAGE_PREFIX, KANJI_FC_LAST_LEVEL_PREFIX,
    KANJICANVAS_SCRIPT_URL, KANJICANVAS_PATTERNS_URL,
    _kanjiDetailInFlight, _kanjiSvgInFlight,
    foldVietnamese, kataToHira, romajiToHira,
    isKanjiMastered, persistKanjiMastery, updateLevelCountBadges, syncDetailMasteryButton,
    renderKanjiWorkspace, renderKanjiGrid, speakKanjiReading, renderReadingChips
  });

  /* =====================================================================
     EVENT BINDING
     ===================================================================== */
  function bindKanjiEvents() {
    if (bindKanjiEvents._bound) return;
    bindKanjiEvents._bound = true;

    const searchInput = $("#kanji-search-input");
    if (searchInput) {
      let searchTimer = null;
      searchInput.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          kanjiState.query = searchInput.value || "";
          applyKanjiFilters({ resetPage: true, resetFc: true });
        }, 90);
      });
    }

    const pickerSearch = $("#kt-picker-search");
    if (pickerSearch) {
      let pTimer = null;
      pickerSearch.addEventListener("input", () => {
        clearTimeout(pTimer);
        pTimer = setTimeout(() => {
          kanjiTest.pickerQuery = pickerSearch.value || "";
          K.renderCustomKanjiPicker();
        }, 80);
      });
    }

    $("#kt-picker-level")?.addEventListener("change", (e) => {
      kanjiTest.pickerLevel = e.target.value || "5";
      K.renderCustomKanjiPicker();
    });

    $("#kt-custom-count")?.addEventListener("input", (e) => {
      const val = Math.max(1, Math.min(50, Number(e.target.value) || 10));
      kanjiTest.questionCount = val;
      K.renderKanjiTestSetup();
    });

    $("#kt-retry-wrong")?.addEventListener("change", (e) => {
      kanjiTest.retryWrong = Boolean(e.target.checked);
    });

    $("#kt-demote-wrong")?.addEventListener("change", (e) => {
      kanjiTest.demoteWrongMastered = Boolean(e.target.checked);
    });

    document.addEventListener("click", (event) => {
      const levelBtn = event.target.closest("[data-kanji-level]");
      if (levelBtn) {
        K.flushKanjiFlashcardProgressKeepalive();
        const nextLevel = levelBtn.dataset.kanjiLevel || "all";
        kanjiState.level = nextLevel;
        kanjiState.levelManuallyChosen = true;
        const nextKey = K.getKanjiFcKey(nextLevel);
        kanjiFcProgress.decidedInSession.delete(nextKey);
        kanjiFcProgress.autoRestoredKeys.delete(nextKey);
        applyKanjiFilters({ resetPage: true, resetFc: true });
        return;
      }

      const mFilterBtn = event.target.closest("[data-kanji-mfilter]");
      if (mFilterBtn) {
        kanjiState.masteryFilter = mFilterBtn.dataset.kanjiMfilter || "all";
        const kKey = K.getKanjiFcKey(kanjiState.level);
        kanjiFcProgress.decidedInSession.add(kKey);
        kanjiFcProgress.autoRestoredKeys.add(kKey);
        applyKanjiFilters({ resetPage: true, resetFc: true });
        if (kanjiState.mode === "flashcard") K.scheduleSaveKanjiFlashcardProgress({ immediate: true });
        return;
      }

      const modeBtn = event.target.closest("[data-kanji-mode]");
      if (modeBtn) {
        setKanjiMode(modeBtn.dataset.kanjiMode);
        return;
      }

      const pageBtn = event.target.closest("[data-kanji-page]");
      if (pageBtn) {
        kanjiState.page = Math.max(1, Number(pageBtn.dataset.kanjiPage) || 1);
        renderKanjiGrid();
        $("#kanji-grid-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }

      const openCard = event.target.closest("[data-open-kanji]");
      if (openCard) {
        const ch = openCard.dataset.openKanji;
        if (kanjiState.gridPickMode) {
          if (kanjiTest.customSet.has(ch)) kanjiTest.customSet.delete(ch);
          else kanjiTest.customSet.add(ch);
          renderKanjiGrid();
          renderGridPickBar();
        } else {
          K.openKanjiDetail(ch);
        }
        return;
      }

      const directOpen = event.target.closest("[data-open-kanji-direct]");
      if (directOpen) {
        K.openKanjiDetail(directOpen.dataset.openKanjiDirect);
        return;
      }

      const unpickBtn = event.target.closest("[data-unpick-kanji]");
      if (unpickBtn) {
        kanjiTest.customSet.delete(unpickBtn.dataset.unpickKanji);
        renderKanjiGrid();
        renderGridPickBar();
        return;
      }

      const toggleMasteryBtn = event.target.closest("[data-toggle-kanji-mastery]");
      if (toggleMasteryBtn) {
        const ch = toggleMasteryBtn.dataset.toggleKanjiMastery;
        const next = !isKanjiMastered(ch);
        persistKanjiMastery(ch, next, !next);
        if (kanjiTest.phase === "result") K.renderKanjiTestResults();
        else renderKanjiWorkspace();
        return;
      }

      const drawnChip = event.target.closest("[data-pick-drawn-kanji]");
      if (drawnChip) {
        const ch = drawnChip.dataset.pickDrawnKanji;
        if (ch) {
          kanjiState.level = "all";
          kanjiState.masteryFilter = "all";
          kanjiState.query = ch;
          if ($("#kanji-search-input")) $("#kanji-search-input").value = ch;
          applyKanjiFilters({ resetPage: true, resetFc: true });
          K.openKanjiDetail(ch);
        }
        return;
      }

      const speakBtn = event.target.closest("[data-kanji-speak]");
      if (speakBtn) {
        event.stopPropagation();
        speakKanjiReading(speakBtn.dataset.kanjiSpeak);
        return;
      }

      const saveCompBtn = event.target.closest("[data-save-compound-idx]");
      if (saveCompBtn) {
        K.saveCompoundToVocabBook(Number(saveCompBtn.dataset.saveCompoundIdx), saveCompBtn);
        return;
      }

      // Grid pick-to-test controls
      if (event.target.closest("#kanji-grid-pick-toggle")) {
        kanjiState.gridPickMode = !kanjiState.gridPickMode;
        renderKanjiWorkspace();
        return;
      }
      if (event.target.closest("#kanji-grid-pick-clear")) {
        kanjiTest.customSet.clear();
        kanjiState.gridPickMode = false;
        renderKanjiWorkspace();
        return;
      }
      if (event.target.closest("#kanji-grid-pick-go-test")) {
        kanjiState.gridPickMode = false;
        kanjiTest.source = "custom";
        kanjiTest.sourceManuallyChosen = true;
        kanjiTest.phase = "setup";
        setKanjiMode("test");
        return;
      }

      if (event.target.closest("#kanji-search-clear") || event.target.closest("#kanji-reset-filters")) {
        kanjiState.query = "";
        if (event.target.closest("#kanji-reset-filters")) {
          kanjiState.level = "all";
          kanjiState.masteryFilter = "all";
        }
        if ($("#kanji-search-input")) $("#kanji-search-input").value = "";
        applyKanjiFilters({ resetPage: true, resetFc: true });
        return;
      }

      if (event.target.closest("#kanji-draw-toggle")) { K.toggleHandwritingPanel(); return; }
      if (event.target.closest("#kanji-draw-clear")) { K.clearHandwritingPad(); return; }
      if (event.target.closest("#kanji-draw-undo")) { K.undoHandwritingStroke(); return; }

      // Kanji Flashcard swipe & nav buttons
      const swipeBtn = event.target.closest("[data-kanji-swipe]");
      if (swipeBtn) {
        K.commitKanjiFlashcardSwipe(swipeBtn.dataset.kanjiSwipe);
        return;
      }
      if (event.target.closest("#kanji-fc-undo")) { K.undoLastKanjiSwipe(); return; }
      if (event.target.closest("#kanji-fc-resume-continue-btn")) { K.resumeKanjiFlashcardFromSavedProgress(); return; }
      if (event.target.closest("#kanji-fc-resume-restart-btn")) { K.restartKanjiFlashcardFromBeginning(); return; }
      if (event.target.closest("#kanji-fc-review-weak")) { K.startKanjiWeakRound(); return; }
      if (event.target.closest("#kanji-fc-restart-round")) { K.restartKanjiFlashcardRound(); return; }
      if (event.target.closest("#kanji-fc-go-test-mastered")) {
        kanjiTest.source = "mastered";
        kanjiTest.sourceManuallyChosen = true;
        kanjiTest.phase = "setup";
        setKanjiMode("test");
        return;
      }
      if (event.target.closest("#kanji-fc-speak-front") || event.target.closest("#kanji-fc-speak-back")) {
        event.stopPropagation();
        const item = K.currentFlashcardItem();
        if (item) speakKanjiReading(item.kun[0] || item.on[0] || item.k);
        return;
      }
      if (event.target.closest("#kanji-fc-detail-inline") || event.target.closest("#kanji-fc-open-detail")) {
        event.stopPropagation();
        const item = K.currentFlashcardItem();
        if (item) K.openKanjiDetail(item.k);
        return;
      }
      if (event.target.closest("#kanji-fc-flip")) {
        $("#kanji-fc-card")?.classList.toggle("is-flipped");
        return;
      }
      if (event.target.closest("#kanji-fc-prev")) { K.moveKanjiFlashcard(-1); return; }
      if (event.target.closest("#kanji-fc-next")) { K.moveKanjiFlashcard(1); return; }
      if (event.target.closest("#kanji-fc-shuffle")) { K.shuffleKanjiFlashcards(); return; }

      // Kanji Test Setup & Runner clicks
      const ktSrcBtn = event.target.closest("[data-kt-source]");
      if (ktSrcBtn) {
        kanjiTest.source = ktSrcBtn.dataset.ktSource || "level";
        kanjiTest.sourceManuallyChosen = true;
        K.renderKanjiTestSetup();
        return;
      }
      const ktLvBtn = event.target.closest("[data-kt-level]");
      if (ktLvBtn) {
        kanjiTest.level = ktLvBtn.dataset.ktLevel || "5";
        K.renderKanjiTestSetup();
        return;
      }
      const ktCntBtn = event.target.closest("[data-kt-count]");
      if (ktCntBtn) {
        kanjiTest.questionCount = Number(ktCntBtn.dataset.ktCount) || 10;
        K.renderKanjiTestSetup();
        return;
      }
      const ktTimeBtn = event.target.closest("[data-kt-time]");
      if (ktTimeBtn) {
        kanjiTest.timePerQuestion = Number(ktTimeBtn.dataset.ktTime) || 0;
        K.renderKanjiTestSetup();
        return;
      }
      const ktReadBtn = event.target.closest("[data-kt-reading]");
      if (ktReadBtn) {
        kanjiTest.readingScope = ktReadBtn.dataset.ktReading || "mixed";
        K.renderKanjiTestSetup();
        return;
      }
      const ktGenBtn = event.target.closest("[data-kt-gen]");
      if (ktGenBtn) {
        kanjiTest.generationMode = ktGenBtn.dataset.ktGen === "ai" ? "ai" : "bank";
        K.renderKanjiTestSetup();
        return;
      }
      const ktToggleChar = event.target.closest("[data-kt-toggle-char]");
      if (ktToggleChar) {
        const ch = ktToggleChar.dataset.ktToggleChar;
        if (kanjiTest.customSet.has(ch)) kanjiTest.customSet.delete(ch);
        else kanjiTest.customSet.add(ch);
        K.renderKanjiTestSetup();
        return;
      }
      if (event.target.closest("#kt-picker-quick-10")) {
        const pool = kanjiState.catalog.filter((item) =>
          kanjiTest.pickerLevel === "all" || String(item.lv) === String(kanjiTest.pickerLevel)
        );
        shuffled(pool).slice(0, 10).forEach((item) => kanjiTest.customSet.add(item.k));
        K.renderKanjiTestSetup();
        return;
      }
      if (event.target.closest("#kt-picker-clear")) {
        kanjiTest.customSet.clear();
        K.renderKanjiTestSetup();
        return;
      }
      if (event.target.closest("#kanji-test-start-btn")) {
        K.startKanjiTest();
        return;
      }
      const ktOptBtn = event.target.closest("[data-kt-option]");
      if (ktOptBtn && !ktOptBtn.disabled) {
        K.answerKanjiQuestion(Number(ktOptBtn.dataset.ktOption), false);
        return;
      }
      if (event.target.closest("#kt-next-btn")) {
        K.advanceKanjiQuestion();
        return;
      }
      if (event.target.closest("#kt-quit-btn")) {
        K.stopKanjiTestTimer();
        kanjiTest.phase = "setup";
        K.renderKanjiTestPanel();
        return;
      }
      if (event.target.closest("#kt-feedback-speak")) {
        const q = K.currentTestQuestion();
        if (q?.sentence) speakKanjiReading(q.sentence);
        return;
      }
      if (event.target.closest("#kt-feedback-detail")) {
        const q = K.currentTestQuestion();
        if (q?.kanji) K.openKanjiDetail(q.kanji);
        return;
      }
      if (event.target.closest("#kt-retest-wrong-btn")) {
        const wrong = [...new Set(kanjiTest.firstRoundLog.filter((x) => !x.correct).map((x) => x.question.kanji))];
        if (wrong.length) {
          K.startKanjiTest({
            source: "custom",
            kanjiList: wrong,
            questionCount: Math.max(wrong.length, Math.min(10, wrong.length * 2))
          });
        }
        return;
      }
      if (event.target.closest("#kt-new-same-btn")) {
        K.startKanjiTest();
        return;
      }
      if (event.target.closest("#kt-back-setup-btn")) {
        kanjiTest.phase = "setup";
        K.renderKanjiTestPanel();
        return;
      }
      if (event.target.closest("#kt-back-grid-btn")) {
        kanjiTest.phase = "setup";
        setKanjiMode("grid");
        return;
      }

      // Detail modal buttons
      if (event.target.closest("#kanji-detail-mastery-btn")) {
        if (!kanjiState.detailChar) return;
        const next = !isKanjiMastered(kanjiState.detailChar);
        persistKanjiMastery(kanjiState.detailChar, next, !next);
        if (kanjiState.mode === "grid") renderKanjiGrid();
        else if (kanjiState.mode === "flashcard") K.renderKanjiFlashcard();
        else if (kanjiTest.phase === "result") K.renderKanjiTestResults();
        toast(next ? `✓ Đã đánh dấu thuộc “${kanjiState.detailChar}” (tô xanh trên lưới).` : `Đã chuyển “${kanjiState.detailChar}” về Chưa thuộc.`, "info", 2000);
        return;
      }
      if (event.target.closest("#kanji-detail-close")) {
        K.closeKanjiDetail();
        return;
      }
      if (event.target.closest("#kanji-detail-prev")) { K.navigateKanjiDetail(-1); return; }
      if (event.target.closest("#kanji-detail-next")) { K.navigateKanjiDetail(1); return; }
      if (event.target.closest("#kanji-detail-speak")) {
        const d = kanjiState.detailCache.get(kanjiState.detailChar);
        const local = kanjiState.byChar.get(kanjiState.detailChar);
        const target = d?.kunyomi?.[0] || d?.onyomi?.[0] || local?.kun?.[0] || local?.on?.[0] || kanjiState.detailChar;
        speakKanjiReading(target);
        return;
      }
      if (event.target.closest("#kanji-svg-play")) { K.toggleStrokePlayPause(); return; }
      if (event.target.closest("#kanji-svg-replay")) { K.setPracticeMode(false); K.replayStrokeAnimation(); return; }
      if (event.target.closest("#kanji-svg-prev")) { K.setPracticeMode(false); K.stepStroke(-1); return; }
      if (event.target.closest("#kanji-svg-next")) { K.setPracticeMode(false); K.stepStroke(1); return; }
      if (event.target.closest("#kanji-svg-speed")) {
        const speeds = [0.5, 1, 1.5];
        const next = speeds[(speeds.indexOf(strokePlayer.speed) + 1) % speeds.length];
        strokePlayer.speed = next;
        if ($("#kanji-svg-speed")) $("#kanji-svg-speed").textContent = `${next}× Tốc độ`;
        return;
      }
      if (event.target.closest("#kanji-svg-numbers")) {
        strokePlayer.showNumbers = !strokePlayer.showNumbers;
        K.syncStrokeNumbersVisibility();
        return;
      }
      if (event.target.closest("#kanji-practice-toggle")) { K.setPracticeMode(!practicePad.active); return; }
      if (event.target.closest("#kanji-practice-clear")) { K.clearPracticeCanvas(); return; }
      if (event.target.closest("#kanji-practice-claim")) { K.claimKanjiPracticeReward(); return; }
    });

    window.addEventListener("pagehide", () => K.flushKanjiFlashcardProgressKeepalive?.());
    window.addEventListener("beforeunload", () => K.flushKanjiFlashcardProgressKeepalive?.());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") K.flushKanjiFlashcardProgressKeepalive();
    });

    // Speculative hover / keyboard-focus prefetch on Kanji cards (makes click -> modal 0ms!)
    const scheduleCardPrefetch = (target) => {
      const card = target?.closest?.("[data-open-kanji], [data-open-kanji-direct]");
      if (!card) return;
      const ch = card.dataset.openKanji || card.dataset.openKanjiDirect;
      if (!ch) return;
      clearTimeout(_kanjiHoverPrefetchTimer);
      _kanjiHoverPrefetchTimer = setTimeout(() => K.prefetchKanjiAssets(ch), 90);
    };
    document.addEventListener("pointerover", (event) => {
      if (event.pointerType === "mouse") scheduleCardPrefetch(event.target);
    }, { passive: true });
    document.addEventListener("focusin", (event) => {
      scheduleCardPrefetch(event.target);
    });

    document.addEventListener("keydown", (event) => {
      const detailPanel = $("#kanji-detail-panel");
      if (detailPanel && !detailPanel.hidden) {
        const active = document.activeElement;
        if (active && (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable)) return;
        if (event.key === "Escape") K.closeKanjiDetail();
        else if (event.key === "ArrowLeft") { event.preventDefault(); K.navigateKanjiDetail(-1); }
        else if (event.key === "ArrowRight") { event.preventDefault(); K.navigateKanjiDetail(1); }
        return;
      }

      const view = $("#view-kanji");
      if (!view?.classList.contains("active")) return;
      const active = document.activeElement;
      if (active && (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable)) return;

      // Active Kanji Test keyboard shortcuts (1-4 answer, Enter/Space next)
      if (kanjiState.mode === "test" && kanjiTest.phase === "running") {
        if (!kanjiTest.answered && ["1", "2", "3", "4"].includes(event.key)) {
          const idx = Number(event.key) - 1;
          const q = K.currentTestQuestion();
          if (q && idx < (q.options || []).length) {
            event.preventDefault();
            K.answerKanjiQuestion(idx, false);
          }
        } else if (kanjiTest.answered && (event.key === "Enter" || event.key === " " || event.code === "Space")) {
          event.preventDefault();
          K.advanceKanjiQuestion();
        }
        return;
      }

      // Kanji Flashcard Quizlet-style swipe shortcuts
      if (kanjiState.mode === "flashcard") {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          K.commitKanjiFlashcardSwipe("UNLEARNED");
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          K.commitKanjiFlashcardSwipe("MASTERED");
        } else if (event.key === " " || event.code === "Space" || event.key === "ArrowUp") {
          event.preventDefault();
          $("#kanji-fc-card")?.classList.toggle("is-flipped");
        } else if (event.key === "z" || event.key === "Z" || event.key === "Backspace") {
          if (kanjiFc.history.length) {
            event.preventDefault();
            K.undoLastKanjiSwipe();
          }
        } else if (event.key === "Enter") {
          const item = K.currentFlashcardItem();
          if (item) {
            event.preventDefault();
            K.openKanjiDetail(item.k);
          }
        }
      }
    });
  }

  window.loadKanjiWorkspace = loadKanjiWorkspace;
  window.preloadKanjiCatalog = preloadKanjiCatalog;
  window.preloadKanjiWorkspace = preloadKanjiWorkspace;
  window.bindKanjiEvents = bindKanjiEvents;
  window.resetKanjiMasteryUi = resetKanjiMasteryUi;
})();
