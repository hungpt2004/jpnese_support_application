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
    return String(raw || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .trim();
  }

  function kataToHira(raw) {
    return String(raw || "")
      .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
      .replace(/[.\-]/g, "")
      .trim();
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

  function getKanjiFcIdentity() {
    return String(state.email || state.name || "guest").trim().toLowerCase() || "guest";
  }

  function getKanjiFcKey(level = kanjiState.level) {
    return `__KANJI__:${String(level || "all").trim().toLowerCase()}`;
  }

  function readLocalKanjiFcProgressMap() {
    const readBy = (id) => {
      try {
        const raw = localStorage.getItem(`${KANJI_FC_STORAGE_PREFIX}${id}`);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch {
        return {};
      }
    };
    const primary = readBy(getKanjiFcIdentity());
    if (state.email && state.name && state.email.trim().toLowerCase() !== state.name.trim().toLowerCase()) {
      const legacy = readBy(state.name.trim().toLowerCase());
      Object.keys(legacy).forEach((k) => {
        const lTs = Date.parse(legacy[k]?.updatedAt || "") || 0;
        const pTs = Date.parse(primary[k]?.updatedAt || "") || 0;
        if (!primary[k] || lTs > pTs) primary[k] = legacy[k];
      });
    }
    return primary;
  }

  function writeLocalKanjiFcProgressMap(map) {
    try {
      localStorage.setItem(`${KANJI_FC_STORAGE_PREFIX}${getKanjiFcIdentity()}`, JSON.stringify(map || {}));
    } catch { /* ignore */ }
  }

  function saveLastKanjiFcLevel(level) {
    try {
      localStorage.setItem(`${KANJI_FC_LAST_LEVEL_PREFIX}${getKanjiFcIdentity()}`, String(level || "all"));
    } catch { /* ignore */ }
  }

  function readLastKanjiFcLevel() {
    try {
      return localStorage.getItem(`${KANJI_FC_LAST_LEVEL_PREFIX}${getKanjiFcIdentity()}`) || "";
    } catch {
      return "";
    }
  }

  function normalizeKanjiProgressRecord(key, raw) {
    if (!raw || typeof raw !== "object") return null;
    const bookKey = String(raw.bookKey || key || "").trim();
    if (!bookKey.startsWith("__KANJI__:")) return null;
    const currentIndex = Math.max(0, Number(raw.currentIndex) || 0);
    const totalCards = Math.max(0, Number(raw.totalCards) || 0);
    const cp = raw.currentEntryId != null && raw.currentEntryId !== "" ? Number(raw.currentEntryId) : null;
    const filterMode = ["all", "unlearned", "mastered", "weak"].includes(String(raw.filterMode || "").toLowerCase())
      ? String(raw.filterMode).toLowerCase()
      : "all";
    const orderIds = Array.isArray(raw.orderIds) ? raw.orderIds.map((c) => String(c)).filter(Boolean) : [];
    return {
      bookKey,
      filterMode,
      currentIndex,
      currentEntryId: Number.isFinite(cp) && cp > 0 ? cp : null,
      totalCards,
      orderIds,
      completed: Boolean(raw.completed),
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : ""
    };
  }

  function mergeKanjiFlashcardProgress(serverMap) {
    const localMap = readLocalKanjiFcProgressMap();
    const merged = {};
    const keys = new Set([
      ...Object.keys(localMap || {}),
      ...Object.keys(serverMap || {})
    ]);
    const newerLocalToPush = [];

    for (const key of keys) {
      if (!String(key).startsWith("__KANJI__:")) continue;
      const localRec = normalizeKanjiProgressRecord(key, localMap?.[key]);
      const serverRec = normalizeKanjiProgressRecord(key, serverMap?.[key]);
      if (localRec && serverRec) {
        const lTs = Date.parse(localRec.updatedAt || "") || 0;
        const sTs = Date.parse(serverRec.updatedAt || "") || 0;
        if (lTs > sTs + 1000) {
          merged[key] = localRec;
          newerLocalToPush.push(localRec);
        } else {
          merged[key] = serverRec;
        }
      } else if (serverRec) {
        merged[key] = serverRec;
      } else if (localRec) {
        merged[key] = localRec;
        if (!localRec.completed && (localRec.currentIndex > 0 || localRec.currentEntryId != null)) {
          newerLocalToPush.push(localRec);
        }
      }
    }

    kanjiFcProgress.byKey = merged;
    kanjiFcProgress.loadedFromServer = Boolean(serverMap);
    writeLocalKanjiFcProgressMap(merged);

    if (state.authenticated && newerLocalToPush.length) {
      newerLocalToPush.slice(0, 5).forEach((rec) => {
        api("/api/vocabulary/flashcard-progress", {
          method: "POST",
          background: true,
          body: JSON.stringify(rec)
        }).catch(() => {});
      });
    }
  }

  function buildKanjiDeckForLevelAndFilter(level, filterMode, savedOrderIds = null) {
    const rawQuery = (kanjiState.query || "").trim();
    const foldedQuery = foldVietnamese(rawQuery);
    const hiraQuery = /[\u3040-\u30ff]/.test(rawQuery) ? kataToHira(rawQuery) : "";
    const romajiHira = romajiToHira(rawQuery);
    let list = kanjiState.catalog.filter((item) => {
      if (level !== "all" && String(item.lv) !== String(level)) return false;
      if (filterMode === "mastered" && !isKanjiMastered(item.k)) return false;
      if ((filterMode === "unlearned" || filterMode === "weak") && isKanjiMastered(item.k)) return false;
      return matchesKanjiQuery(item, rawQuery, foldedQuery, hiraQuery, romajiHira);
    });
    const baseChars = list.map((item) => item.k);
    if (!Array.isArray(savedOrderIds) || !savedOrderIds.length) {
      return baseChars;
    }
    const baseSet = new Set(baseChars);
    const ordered = [];
    const seen = new Set();
    for (const ch of savedOrderIds) {
      if (baseSet.has(ch) && !seen.has(ch)) {
        ordered.push(ch);
        seen.add(ch);
      }
    }
    baseChars.forEach((ch) => {
      if (!seen.has(ch)) ordered.push(ch);
    });
    return ordered;
  }

  function resolveSavedKanjiResumeState(level = kanjiState.level) {
    if ((kanjiState.query || "").trim()) return null;
    const key = getKanjiFcKey(level);
    const saved = kanjiFcProgress.byKey[key];
    if (!saved || saved.completed) return null;

    let effectiveMode = saved.filterMode || "all";
    let deck = buildKanjiDeckForLevelAndFilter(level, effectiveMode, saved.orderIds);
    if (!deck.length && effectiveMode !== "all") {
      effectiveMode = "all";
      deck = buildKanjiDeckForLevelAndFilter(level, "all", saved.orderIds);
    }
    if (!deck.length) return null;

    let resolvedIndex = -1;
    let savedChar = "";
    if (saved.currentEntryId != null && saved.currentEntryId > 0) {
      try {
        savedChar = String.fromCodePoint(saved.currentEntryId);
        resolvedIndex = deck.indexOf(savedChar);
      } catch {
        savedChar = "";
      }
    }
    if (resolvedIndex < 0) {
      resolvedIndex = Math.max(0, Math.min(saved.currentIndex, deck.length - 1));
    }
    const hasMeaningfulProgress = resolvedIndex > 0
      || (saved.currentIndex > 0 && saved.currentEntryId != null)
      || (effectiveMode !== "all" && saved.currentEntryId != null);
    if (!hasMeaningfulProgress) return null;

    const char = deck[resolvedIndex];
    return {
      key,
      saved,
      effectiveMode,
      deck,
      resolvedIndex,
      char,
      item: kanjiState.byChar.get(char) || null
    };
  }

  function applySavedKanjiFlashcardIfNeeded() {
    if (!state.authenticated || !kanjiState.loaded || (kanjiState.query || "").trim()) return;
    // If user hasn't explicitly switched levels yet and has saved progress on their last studied Kanji level, restore that level automatically
    if (!kanjiState.levelManuallyChosen) {
      const lastLv = readLastKanjiFcLevel();
      if (lastLv && lastLv !== String(kanjiState.level) && resolveSavedKanjiResumeState(lastLv)) {
        kanjiState.level = lastLv;
        kanjiState.filtered = kanjiState.catalog.filter((item) =>
          lastLv === "all" || String(item.lv) === String(lastLv)
        );
        document.querySelectorAll("[data-kanji-level]").forEach((btn) => {
          btn.classList.toggle("is-active", btn.dataset.kanjiLevel === String(kanjiState.level));
        });
      }
    }
    const key = getKanjiFcKey(kanjiState.level);
    if (kanjiFcProgress.autoRestoredKeys.has(key) || kanjiFcProgress.decidedInSession.has(key)) return;
    const resume = resolveSavedKanjiResumeState(kanjiState.level);
    if (!resume) return;

    kanjiFcProgress.autoRestoredKeys.add(key);
    kanjiFc.roundFilterWeak = resume.effectiveMode === "weak";
    if (resume.effectiveMode !== "weak" && kanjiState.masteryFilter !== resume.effectiveMode) {
      kanjiState.masteryFilter = resume.effectiveMode;
      document.querySelectorAll("[data-kanji-mfilter]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.kanjiMfilter === String(kanjiState.masteryFilter));
      });
    }
    kanjiFc.order = resume.deck;
    kanjiFc.shuffledActive = Array.isArray(resume.saved.orderIds) && resume.saved.orderIds.length > 0;
    kanjiFc.roundCompleted = false;
    kanjiFc.history = [];
    kanjiFc.index = resume.resolvedIndex;
    $("#kanji-fc-card")?.classList.remove("is-flipped");
  }

  function formatKanjiSavedTimeVi(isoString) {
    const ts = Date.parse(isoString || "");
    if (!ts || Number.isNaN(ts)) return "";
    try {
      return new Intl.DateTimeFormat("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit"
      }).format(new Date(ts));
    } catch {
      return "";
    }
  }

  function renderKanjiFcResumeBanner() {
    const banner = $("#kanji-fc-resume-banner");
    if (!banner) return;
    const key = getKanjiFcKey(kanjiState.level);
    if (!state.authenticated || kanjiFcProgress.decidedInSession.has(key) || kanjiFc.roundCompleted) {
      banner.hidden = true;
      return;
    }
    const resume = resolveSavedKanjiResumeState(kanjiState.level);
    if (!resume) {
      banner.hidden = true;
      return;
    }
    const cardNo = resume.resolvedIndex + 1;
    const total = resume.deck.length;
    const pct = Math.round((cardNo / total) * 100);
    const lvLabel = kanjiState.level === "all" ? "Tất cả N5–N1" : `JLPT N${kanjiState.level}`;
    if ($("#kanji-fc-resume-title")) {
      $("#kanji-fc-resume-title").textContent = `Đã khôi phục tại thẻ ${cardNo} / ${total} (${pct}%)`;
    }
    if ($("#kanji-fc-resume-sub")) {
      const parts = [lvLabel];
      if (resume.char) {
        const hv = resume.item?.hv ? ` (${resume.item.hv})` : "";
        parts.push(`Chữ cuối cùng: 「${resume.char}」${hv}`);
      }
      const timeStr = formatKanjiSavedTimeVi(resume.saved.updatedAt);
      if (timeStr) parts.push(`Lưu lúc ${timeStr}`);
      $("#kanji-fc-resume-sub").textContent = parts.join(" · ");
    }
    if ($("#kanji-fc-resume-continue-btn")) {
      $("#kanji-fc-resume-continue-btn").textContent = `▶ Tiếp tục từ thẻ ${cardNo}`;
    }
    banner.hidden = false;
  }

  function scheduleSaveKanjiFlashcardProgress({ immediate = false, overrideIndex = null, overrideCompleted = null } = {}) {
    if ((kanjiState.query || "").trim()) return;
    const order = getActiveKanjiFcOrder();
    if (!order.length) return;
    const key = getKanjiFcKey(kanjiState.level);
    const isCompleted = overrideCompleted !== null ? Boolean(overrideCompleted) : Boolean(kanjiFc.roundCompleted);
    const rawIdx = overrideIndex !== null ? Number(overrideIndex) : kanjiFc.index;
    const idx = isCompleted ? order.length : Math.max(0, Math.min(rawIdx, order.length - 1));
    const currentChar = !isCompleted ? order[idx] : "";
    const payload = {
      bookKey: key,
      filterMode: kanjiFc.roundFilterWeak ? "weak" : (kanjiState.masteryFilter || "all"),
      currentIndex: idx,
      currentEntryId: currentChar ? currentChar.codePointAt(0) : null,
      totalCards: order.length,
      orderIds: kanjiFc.shuffledActive ? order.slice(0, 2500) : [],
      completed: isCompleted,
      updatedAt: new Date().toISOString()
    };

    kanjiFcProgress.byKey[key] = payload;
    writeLocalKanjiFcProgressMap(kanjiFcProgress.byKey);
    saveLastKanjiFcLevel(kanjiState.level);
    kanjiFcProgress.pendingPayload = payload;

    if (!state.authenticated) return;
    clearTimeout(kanjiFcProgress.saveTimerId);
    const sendNow = () => {
      const toSend = kanjiFcProgress.pendingPayload;
      if (!toSend || !state.authenticated) return;
      kanjiFcProgress.pendingPayload = null;
      api("/api/vocabulary/flashcard-progress", {
        method: "POST",
        background: true,
        body: JSON.stringify(toSend)
      }).catch(() => {});
    };
    if (immediate) sendNow();
    else kanjiFcProgress.saveTimerId = setTimeout(sendNow, 180);
  }

  function flushKanjiFlashcardProgressKeepalive() {
    clearTimeout(kanjiFcProgress.saveTimerId);
    const toSend = kanjiFcProgress.pendingPayload;
    if (!toSend || !state.authenticated) return;
    kanjiFcProgress.pendingPayload = null;
    try {
      const headers = { "Content-Type": "application/json" };
      if (state.csrfToken) headers["X-CSRF-TOKEN"] = state.csrfToken;
      fetch("/api/vocabulary/flashcard-progress", {
        method: "POST",
        keepalive: true,
        credentials: "same-origin",
        headers,
        body: JSON.stringify(toSend)
      }).catch(() => {});
    } catch { /* ignore */ }
  }

  async function flushKanjiFlashcardProgressBeforeLogout() {
    clearTimeout(kanjiFcProgress.saveTimerId);
    const toSend = kanjiFcProgress.pendingPayload;
    if (!toSend || !state.authenticated) return;
    kanjiFcProgress.pendingPayload = null;
    try {
      await api("/api/vocabulary/flashcard-progress", {
        method: "POST",
        background: true,
        body: JSON.stringify(toSend)
      });
    } catch { /* ignore */ }
  }

  function clearKanjiFlashcardProgress(level = kanjiState.level) {
    const key = getKanjiFcKey(level);
    clearTimeout(kanjiFcProgress.saveTimerId);
    if (kanjiFcProgress.pendingPayload?.bookKey === key) {
      kanjiFcProgress.pendingPayload = null;
    }
    delete kanjiFcProgress.byKey[key];
    writeLocalKanjiFcProgressMap(kanjiFcProgress.byKey);
    if (state.authenticated) {
      api(`/api/vocabulary/flashcard-progress?bookKey=${encodeURIComponent(key)}`, {
        method: "DELETE",
        background: true
      }).catch(() => {});
    }
  }

  function resumeKanjiFlashcardFromSavedProgress() {
    const key = getKanjiFcKey(kanjiState.level);
    const resume = resolveSavedKanjiResumeState(kanjiState.level);
    kanjiFcProgress.decidedInSession.add(key);
    kanjiFcProgress.autoRestoredKeys.add(key);
    if (!resume) {
      renderKanjiFcResumeBanner();
      return;
    }
    kanjiFc.roundFilterWeak = resume.effectiveMode === "weak";
    if (resume.effectiveMode !== "weak") kanjiState.masteryFilter = resume.effectiveMode;
    kanjiFc.order = resume.deck;
    kanjiFc.shuffledActive = Array.isArray(resume.saved.orderIds) && resume.saved.orderIds.length > 0;
    kanjiFc.roundCompleted = false;
    kanjiFc.history = [];
    kanjiFc.index = resume.resolvedIndex;
    $("#kanji-fc-card")?.classList.remove("is-flipped");
    renderKanjiFlashcard();
    toast(`▶ Tiếp tục Kanji từ thẻ ${resume.resolvedIndex + 1} / ${resume.deck.length}.`, "success", 2200);
  }

  function restartKanjiFlashcardFromBeginning() {
    const key = getKanjiFcKey(kanjiState.level);
    kanjiFcProgress.decidedInSession.add(key);
    kanjiFcProgress.autoRestoredKeys.add(key);
    kanjiFc.roundFilterWeak = false;
    kanjiFc.shuffledActive = false;
    kanjiFc.order = kanjiState.filtered.map((item) => item.k);
    kanjiFc.index = 0;
    kanjiFc.roundCompleted = false;
    kanjiFc.history = [];
    $("#kanji-fc-card")?.classList.remove("is-flipped");
    clearKanjiFlashcardProgress(kanjiState.level);
    renderKanjiFlashcard();
    toast("↺ Đã đặt lại tiến trình Kanji — học lại từ thẻ 1.", "info", 2200);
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
      mergeKanjiFlashcardProgress(progressRes?.progressByBook || null);
      if (!kanjiTest.sourceManuallyChosen) {
        kanjiTest.source = kanjiState.masteredSet.size > 0 ? "mastered" : "level";
      }
    } catch {
      mergeKanjiFlashcardProgress(null);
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
    closeKanjiDetail();
    stopKanjiTestTimer();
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
    closeKanjiDetail({ restoreScroll: false });
    if (kanjiState.mode === "flashcard" && valid !== "flashcard") {
      flushKanjiFlashcardProgressKeepalive();
    }
    if (kanjiState.mode === "test" && valid !== "test" && kanjiTest.phase === "running") {
      stopKanjiTestTimer();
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
      renderKanjiFlashcard();
    } else {
      renderKanjiTestPanel();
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
          if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(res.pointsBalance);
          if ($("#home-points-balance")) $("#home-points-balance").textContent = String(res.pointsBalance);
          if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = String(res.pointsBalance);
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

  /* =====================================================================
     QUIZLET-STYLE 3D SWIPE FLASHCARD ENGINE FOR KANJI
     Swipe Right = MASTERED (Thuộc -> Xanh lá trên lưới) | Swipe Left = UNLEARNED
     ===================================================================== */
  function getActiveKanjiFcOrder() {
    if (!kanjiFc.order.length && kanjiState.filtered.length && !kanjiFc.roundFilterWeak) {
      kanjiFc.order = kanjiState.filtered.map((item) => item.k);
    }
    return kanjiFc.order;
  }

  function currentFlashcardItem() {
    const order = getActiveKanjiFcOrder();
    if (!order.length) return null;
    kanjiFc.index = Math.max(0, Math.min(kanjiFc.index, order.length - 1));
    return kanjiState.byChar.get(order[kanjiFc.index]) || null;
  }

  function bindKanjiSwipeGesture() {
    const card = $("#kanji-fc-card");
    if (!card || kanjiFc.boundEl === card) return;
    kanjiFc.boundEl = card;

    const stamp = () => $("#kanji-fc-stamp");
    const nextCard = () => $("#kanji-fc-next-card");

    const clearFeedback = () => {
      const st = stamp();
      if (st) {
        st.style.opacity = "0";
        st.textContent = "";
        st.classList.remove("is-mastered", "is-unlearned");
      }
      const nx = nextCard();
      if (nx) {
        nx.style.transform = "";
        nx.style.opacity = "";
      }
    };

    const detectIntent = (dx, dy) => {
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (absX < 20 || absX <= absY * 0.7) return null;
      return dx > 0 ? "MASTERED" : "UNLEARNED";
    };

    const paintDragFrame = () => {
      kanjiFc.rafId = null;
      if (!kanjiFc.dragging) return;
      const dx = kanjiFc.dx;
      const dy = kanjiFc.dy * 0.25;
      const rot = Math.max(-16, Math.min(16, dx * 0.05));
      card.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot.toFixed(2)}deg)`;

      const progress = Math.max(0, Math.min(1, Math.abs(dx) / 95));
      const intent = detectIntent(dx, kanjiFc.dy);
      const st = stamp();
      if (st) {
        st.classList.remove("is-mastered", "is-unlearned");
        if (intent === "MASTERED") {
          st.classList.add("is-mastered");
          st.textContent = "✓ THUỘC";
          st.style.opacity = String(progress);
        } else if (intent === "UNLEARNED") {
          st.classList.add("is-unlearned");
          st.textContent = "✕ CHƯA THUỘC";
          st.style.opacity = String(progress);
        } else {
          st.style.opacity = "0";
        }
      }

      const nx = nextCard();
      if (nx && !nx.hidden) {
        const s = 0.94 + progress * 0.06;
        const y = 10 - progress * 10;
        const op = 0.65 + progress * 0.35;
        nx.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
        nx.style.opacity = op.toFixed(2);
      }
    };

    card.addEventListener("pointerdown", (e) => {
      if (kanjiFc.animating || kanjiFc.roundCompleted) return;
      if (e.target.closest("button")) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (!getActiveKanjiFcOrder().length) return;

      kanjiFc.dragging = true;
      kanjiFc.pointerId = e.pointerId;
      kanjiFc.pointerType = e.pointerType || "mouse";
      kanjiFc.gestureLock = kanjiFc.pointerType === "mouse" ? "horizontal" : null;
      kanjiFc.captured = false;
      kanjiFc.startX = e.clientX;
      kanjiFc.startY = e.clientY;
      kanjiFc.startTs = performance.now();
      kanjiFc.dx = 0;
      kanjiFc.dy = 0;
      if (kanjiFc.pointerType === "mouse") {
        card.classList.add("is-dragging");
        try {
          card.setPointerCapture(e.pointerId);
          kanjiFc.captured = true;
        } catch { /* ignore */ }
      }
    });

    card.addEventListener("pointermove", (e) => {
      if (!kanjiFc.dragging || e.pointerId !== kanjiFc.pointerId) return;
      kanjiFc.dx = e.clientX - kanjiFc.startX;
      kanjiFc.dy = e.clientY - kanjiFc.startY;

      if (kanjiFc.gestureLock === null) {
        const absX = Math.abs(kanjiFc.dx);
        const absY = Math.abs(kanjiFc.dy);
        if (absY > 10 && absY > absX * 1.15) {
          kanjiFc.gestureLock = "vertical";
          kanjiFc.dragging = false;
          card.classList.remove("is-dragging");
          card.style.transform = "";
          clearFeedback();
          return;
        }
        if (absX > 10 && absX > absY * 1.15) {
          kanjiFc.gestureLock = "horizontal";
          card.classList.add("is-dragging");
          try {
            card.setPointerCapture(e.pointerId);
            kanjiFc.captured = true;
          } catch { /* ignore */ }
        } else {
          return;
        }
      }

      if (!kanjiFc.rafId) kanjiFc.rafId = requestAnimationFrame(paintDragFrame);
    });

    const cancelDrag = (e) => {
      if (!kanjiFc.dragging || e.pointerId !== kanjiFc.pointerId) return;
      kanjiFc.dragging = false;
      kanjiFc.gestureLock = null;
      if (kanjiFc.rafId) {
        cancelAnimationFrame(kanjiFc.rafId);
        kanjiFc.rafId = null;
      }
      card.classList.remove("is-dragging");
      if (kanjiFc.captured) {
        try { card.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
        kanjiFc.captured = false;
      }
      card.style.transform = "";
      clearFeedback();
    };

    const endDrag = (e) => {
      if (!kanjiFc.dragging || e.pointerId !== kanjiFc.pointerId) return;
      const locked = kanjiFc.gestureLock;
      kanjiFc.dragging = false;
      kanjiFc.gestureLock = null;
      if (kanjiFc.rafId) {
        cancelAnimationFrame(kanjiFc.rafId);
        kanjiFc.rafId = null;
      }
      card.classList.remove("is-dragging");
      if (kanjiFc.captured) {
        try { card.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
        kanjiFc.captured = false;
      }

      const dx = kanjiFc.dx;
      const dy = kanjiFc.dy;
      const elapsed = Math.max(1, performance.now() - kanjiFc.startTs);
      const totalMove = Math.hypot(dx, dy);

      if (totalMove < 8 && elapsed < 350) {
        card.style.transform = "";
        clearFeedback();
        card.classList.toggle("is-flipped");
        return;
      }

      if (locked !== "horizontal") {
        card.style.transform = "";
        clearFeedback();
        return;
      }

      const intent = detectIntent(dx, dy);
      const velocity = totalMove / elapsed;
      const commitDist = Math.abs(dx);
      if (intent && (commitDist >= 85 || (commitDist >= 42 && velocity >= 0.55))) {
        commitKanjiFlashcardSwipe(intent);
      } else {
        card.style.transform = "";
        clearFeedback();
      }
    };

    card.addEventListener("pointerup", endDrag);
    card.addEventListener("pointercancel", cancelDrag);
  }

  function commitKanjiFlashcardSwipe(targetStatus) {
    if (kanjiFc.animating || kanjiFc.roundCompleted) return;
    const order = getActiveKanjiFcOrder();
    const card = $("#kanji-fc-card");
    if (!order.length || !card) return;
    const idx = Math.max(0, Math.min(kanjiFc.index, order.length - 1));
    const ch = order[idx];
    if (!ch) return;

    const newMastered = String(targetStatus || "").toUpperCase() === "MASTERED";
    const prevMastered = isKanjiMastered(ch);
    const exitClass = newMastered ? "is-exit-right" : "is-exit-left";

    const st = $("#kanji-fc-stamp");
    if (st) {
      st.classList.remove("is-mastered", "is-unlearned");
      st.classList.add(newMastered ? "is-mastered" : "is-unlearned");
      st.textContent = newMastered ? "✓ THUỘC" : "✕ CHƯA THUỘC";
      st.style.opacity = "1";
    }

    kanjiFc.history.push({ kanji: ch, prevIndex: idx, prevMastered, newMastered });
    const willComplete = idx + 1 >= order.length;
    const nextIdx = willComplete ? order.length : idx + 1;
    const kKey = getKanjiFcKey(kanjiState.level);
    kanjiFcProgress.decidedInSession.add(kKey);
    kanjiFcProgress.autoRestoredKeys.add(kKey);
    // Persist target next card IMMEDIATELY before the 270ms swipe animation!
    scheduleSaveKanjiFlashcardProgress({ immediate: willComplete, overrideIndex: nextIdx, overrideCompleted: willComplete });

    persistKanjiMastery(ch, newMastered, prevMastered);

    kanjiFc.animating = true;
    card.style.transform = "";
    card.classList.add(exitClass);

    setTimeout(() => {
      card.classList.remove(exitClass, "is-flipped");
      if (st) {
        st.style.opacity = "0";
        st.textContent = "";
        st.classList.remove("is-mastered", "is-unlearned");
      }
      const nx = $("#kanji-fc-next-card");
      if (nx) { nx.style.transform = ""; nx.style.opacity = ""; }

      if (willComplete) {
        kanjiFc.roundCompleted = true;
      } else {
        kanjiFc.index = nextIdx;
      }
      renderKanjiFlashcard();
      if (!kanjiFc.roundCompleted) {
        card.classList.add("is-entering");
        setTimeout(() => card.classList.remove("is-entering"), 280);
      }
      kanjiFc.animating = false;
    }, 270);
  }

  function undoLastKanjiSwipe() {
    if (kanjiFc.animating || !kanjiFc.history.length) return;
    const last = kanjiFc.history.pop();
    persistKanjiMastery(last.kanji, last.prevMastered, last.newMastered);
    kanjiFc.roundCompleted = false;
    kanjiFc.index = Math.max(0, last.prevIndex);
    const kKey = getKanjiFcKey(kanjiState.level);
    kanjiFcProgress.decidedInSession.add(kKey);
    kanjiFcProgress.autoRestoredKeys.add(kKey);
    const card = $("#kanji-fc-card");
    card?.classList.remove("is-flipped");
    renderKanjiFlashcard();
    scheduleSaveKanjiFlashcardProgress();
    if (card) {
      card.classList.add("is-entering");
      setTimeout(() => card.classList.remove("is-entering"), 280);
    }
  }

  function startKanjiWeakRound() {
    const weak = kanjiState.filtered.filter((item) => !isKanjiMastered(item.k)).map((item) => item.k);
    kanjiFc.roundFilterWeak = true;
    kanjiFc.shuffledActive = false;
    kanjiFc.order = weak;
    kanjiFc.index = 0;
    kanjiFc.roundCompleted = false;
    kanjiFc.history = [];
    const kKey = getKanjiFcKey(kanjiState.level);
    kanjiFcProgress.decidedInSession.add(kKey);
    kanjiFcProgress.autoRestoredKeys.add(kKey);
    $("#kanji-fc-card")?.classList.remove("is-flipped");
    renderKanjiFlashcard();
    scheduleSaveKanjiFlashcardProgress({ immediate: true });
  }

  function restartKanjiFlashcardRound() {
    restartKanjiFlashcardFromBeginning();
  }

  function renderKanjiFlashcard() {
    bindKanjiSwipeGesture();
    applySavedKanjiFlashcardIfNeeded();
    renderKanjiFcResumeBanner();
    const order = getActiveKanjiFcOrder();
    const total = order.length;

    let masteredInDeck = 0;
    order.forEach((ch) => { if (isKanjiMastered(ch)) masteredInDeck++; });
    const unlearnedInDeck = total - masteredInDeck;

    if ($("#kanji-fc-count-mastered")) $("#kanji-fc-count-mastered").textContent = String(masteredInDeck);
    if ($("#kanji-fc-count-unlearned")) $("#kanji-fc-count-unlearned").textContent = String(unlearnedInDeck);
    if ($("#kanji-fc-undo")) $("#kanji-fc-undo").disabled = kanjiFc.history.length === 0;

    const stage = $("#kanji-fc-stage");
    const summary = $("#kanji-fc-summary");
    const dock = $("#kanji-fc-controls-dock");
    const counter = $("#kanji-fc-counter");
    const fill = $("#kanji-fc-progress-fill");

    if (!total) {
      if (stage) stage.hidden = false;
      if (summary) summary.hidden = true;
      if (dock) dock.hidden = false;
      if (counter) counter.textContent = "0 / 0";
      if (fill) fill.style.width = "0%";
      if ($("#kanji-fc-next-card")) $("#kanji-fc-next-card").hidden = true;
      if ($("#kanji-fc-char")) $("#kanji-fc-char").textContent = kanjiFc.roundFilterWeak ? "🎉" : "—";
      if ($("#kanji-fc-hv")) $("#kanji-fc-hv").textContent = kanjiFc.roundFilterWeak ? "Đã thuộc hết!" : "Không có chữ phù hợp";
      if ($("#kanji-fc-meaning")) $("#kanji-fc-meaning").textContent = "Thử đổi cấp độ JLPT hoặc bấm “Ôn lại toàn bộ”.";
      if ($("#kanji-fc-on")) $("#kanji-fc-on").innerHTML = "";
      if ($("#kanji-fc-kun")) $("#kanji-fc-kun").innerHTML = "";
      return;
    }

    if (kanjiFc.roundCompleted) {
      if (stage) stage.hidden = true;
      if (summary) summary.hidden = false;
      if (dock) dock.hidden = true;
      if (fill) fill.style.width = "100%";
      if (counter) counter.textContent = `${total} / ${total}`;
      if ($("#kanji-fc-sum-mastered")) $("#kanji-fc-sum-mastered").textContent = String(masteredInDeck);
      if ($("#kanji-fc-sum-unlearned")) $("#kanji-fc-sum-unlearned").textContent = String(unlearnedInDeck);
      const weakBtn = $("#kanji-fc-review-weak");
      if (weakBtn) {
        weakBtn.hidden = unlearnedInDeck === 0;
        weakBtn.textContent = `↻ Ôn tiếp ${unlearnedInDeck} chữ chưa thuộc`;
      }
      const testMasteredBtn = $("#kanji-fc-go-test-mastered");
      if (testMasteredBtn) testMasteredBtn.hidden = kanjiState.masteredSet.size === 0;
      return;
    }

    if (stage) stage.hidden = false;
    if (summary) summary.hidden = true;
    if (dock) dock.hidden = false;

    const item = currentFlashcardItem();
    if (!item) return;

    const pos = kanjiFc.index + 1;
    if (counter) counter.textContent = `${pos} / ${total}`;
    if (fill) fill.style.width = `${Math.round((pos / total) * 100)}%`;

    const lvText = `JLPT N${item.lv}`;
    ["#kanji-fc-level", "#kanji-fc-level-back"].forEach((sel) => {
      const el = $(sel);
      if (el) {
        el.textContent = lvText;
        el.className = `kanji-lv-badge is-n${item.lv}`;
      }
    });
    if ($("#kanji-fc-strokes")) $("#kanji-fc-strokes").textContent = item.sc ? `${item.sc} nét` : "";
    if ($("#kanji-fc-char")) $("#kanji-fc-char").textContent = item.k;
    if ($("#kanji-fc-hv")) $("#kanji-fc-hv").textContent = item.hv || "—";
    if ($("#kanji-fc-meaning")) {
      const m = item.vi || item.en || "";
      $("#kanji-fc-meaning").textContent = m;
      $("#kanji-fc-meaning").hidden = !m;
    }
    renderReadingChips($("#kanji-fc-on"), item.on, "on");
    renderReadingChips($("#kanji-fc-kun"), item.kun, "kun");

    const mastered = isKanjiMastered(item.k);
    const badge = $("#kanji-fc-status-badge");
    if (badge) {
      badge.className = `fc-status-dot ${mastered ? "is-mastered" : "is-unlearned"}`;
      badge.textContent = mastered ? "✓ Đã thuộc (xanh lá trên lưới)" : "Chưa thuộc";
    }

    const card = $("#kanji-fc-card");
    if (card) {
      card.setAttribute("data-current-kanji", item.k);
      card.classList.toggle("is-mastered-card", mastered);
    }

    document.querySelectorAll("[data-kanji-swipe]").forEach((btn) => {
      btn.classList.toggle("is-active", (btn.dataset.kanjiSwipe === "MASTERED") === mastered);
    });

    // Next-card peek
    const nextChar = order[kanjiFc.index + 1];
    const nextCardEl = $("#kanji-fc-next-card");
    if (nextCardEl) {
      if (nextChar) {
        nextCardEl.hidden = false;
        if ($("#kanji-fc-next-char")) $("#kanji-fc-next-char").textContent = nextChar;
        if ($("#kanji-fc-next-hint")) $("#kanji-fc-next-hint").textContent = `Tiếp theo (${pos + 1}/${total})`;
      } else {
        nextCardEl.hidden = true;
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

  function moveKanjiFlashcard(delta) {
    const order = getActiveKanjiFcOrder();
    if (!order.length) return;
    kanjiFc.roundCompleted = false;
    kanjiFc.index = (kanjiFc.index + delta + order.length) % order.length;
    const kKey = getKanjiFcKey(kanjiState.level);
    kanjiFcProgress.decidedInSession.add(kKey);
    kanjiFcProgress.autoRestoredKeys.add(kKey);
    $("#kanji-fc-card")?.classList.remove("is-flipped");
    renderKanjiFlashcard();
    scheduleSaveKanjiFlashcardProgress();
  }

  function shuffleKanjiFlashcards() {
    const order = getActiveKanjiFcOrder();
    if (order.length < 2) return;
    kanjiFc.order = shuffled(order);
    kanjiFc.shuffledActive = true;
    kanjiFc.index = 0;
    kanjiFc.roundCompleted = false;
    kanjiFc.history = [];
    const kKey = getKanjiFcKey(kanjiState.level);
    kanjiFcProgress.decidedInSession.add(kKey);
    kanjiFcProgress.autoRestoredKeys.add(kKey);
    $("#kanji-fc-card")?.classList.remove("is-flipped");
    renderKanjiFlashcard();
    scheduleSaveKanjiFlashcardProgress({ immediate: true });
    toast("🔀 Đã trộn ngẫu nhiên bộ thẻ Kanji.", "info", 1800);
  }

  /* =====================================================================
     KANJI CONTEXTUAL TEST ENGINE (SETUP · TIMED QUIZ · RETRY · RESULTS)
     ===================================================================== */
  function renderKanjiTestPanel() {
    const setupEl = $("#kanji-test-setup");
    const runnerEl = $("#kanji-test-runner");
    const resultEl = $("#kanji-test-result");
    if (setupEl) setupEl.hidden = kanjiTest.phase !== "setup";
    if (runnerEl) runnerEl.hidden = kanjiTest.phase !== "running";
    if (resultEl) resultEl.hidden = kanjiTest.phase !== "result";

    if (kanjiTest.phase === "setup") {
      renderKanjiTestSetup();
    } else if (kanjiTest.phase === "running") {
      renderCurrentKanjiQuestion();
    } else if (kanjiTest.phase === "result") {
      renderKanjiTestResults();
    }
  }

  function renderKanjiTestSetup() {
    if ($("#kt-mastered-pill")) $("#kt-mastered-pill").textContent = `${kanjiState.masteredSet.size} chữ`;
    if ($("#kt-custom-pill")) $("#kt-custom-pill").textContent = `${kanjiTest.customSet.size} chữ`;
    if ($("#kt-level-pill")) $("#kt-level-pill").textContent = kanjiTest.level === "all" ? "N5–N1" : `N${kanjiTest.level}`;

    document.querySelectorAll("[data-kt-source]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.ktSource === kanjiTest.source);
    });
    document.querySelectorAll("[data-kt-level]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.ktLevel === String(kanjiTest.level));
    });
    document.querySelectorAll("[data-kt-count]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.ktCount) === Number(kanjiTest.questionCount));
    });
    if ($("#kt-custom-count")) $("#kt-custom-count").value = String(kanjiTest.questionCount);

    document.querySelectorAll("[data-kt-time]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.ktTime) === Number(kanjiTest.timePerQuestion));
    });
    document.querySelectorAll("[data-kt-reading]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.ktReading === kanjiTest.readingScope);
    });
    document.querySelectorAll("[data-kt-gen]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.ktGen === kanjiTest.generationMode);
    });
    const genNote = $("#kt-gen-note");
    if (genNote) {
      genNote.textContent = kanjiTest.generationMode === "ai"
        ? "✨ Chế độ AI Gen sẽ tạo câu tiếng Nhật mới, gạch chân từ mục tiêu, dịch nghĩa và 3 đáp án nhiễu kiểu JLPT (đặc biệt hữu ích cho N1 và chống lặp câu)."
        : "📚 Kho chuẩn sử dụng 4.961 câu ví dụ sẵn có (mở bài tức thì). Chuyển sang ✨ AI Gen nếu muốn đề mới hoàn toàn.";
    }
    if ($("#kt-retry-wrong")) $("#kt-retry-wrong").checked = kanjiTest.retryWrong;
    if ($("#kt-demote-wrong")) $("#kt-demote-wrong").checked = kanjiTest.demoteWrongMastered;

    const levelPanel = $("#kt-level-subpanel");
    const customPanel = $("#kt-custom-subpanel");
    if (levelPanel) levelPanel.hidden = kanjiTest.source !== "level";
    if (customPanel) customPanel.hidden = kanjiTest.source !== "custom";
    if (kanjiTest.source === "custom") {
      renderCustomKanjiPicker();
    }

    const hint = $("#kt-setup-hint");
    const startBtn = $("#kanji-test-start-btn");
    let canStart = true;
    let hintMsg = "";
    const timeText = kanjiTest.timePerQuestion > 0 ? `${kanjiTest.timePerQuestion} giây/câu` : "không giới hạn giờ";

    const genSuffix = kanjiTest.generationMode === "ai" ? " · ✨ AI Gen" : "";
    if (kanjiTest.source === "mastered") {
      if (kanjiState.masteredSet.size === 0) {
        canStart = false;
        hintMsg = "Bạn chưa có chữ nào ở trạng thái Đã thuộc — hãy vuốt phải ở Flashcard Kanji hoặc chọn Tự chọn / Random theo cấp độ.";
      } else {
        hintMsg = `Sẽ tạo ${kanjiTest.questionCount} câu ngẫu nhiên từ ${kanjiState.masteredSet.size} chữ đã thuộc (${timeText}${genSuffix}).`;
      }
    } else if (kanjiTest.source === "custom") {
      if (kanjiTest.customSet.size === 0) {
        canStart = false;
        hintMsg = "Hãy chọn ít nhất 1 chữ Kanji ở bảng phía trên để tạo bài kiểm tra.";
      } else {
        hintMsg = `Sẽ tạo ${kanjiTest.questionCount} câu từ ${kanjiTest.customSet.size} chữ bạn đã chọn (${timeText}${genSuffix}).`;
      }
    } else {
      const lvLabel = kanjiTest.level === "all" ? "toàn bộ N5–N1" : `JLPT N${kanjiTest.level}`;
      hintMsg = `Sẽ tạo ${kanjiTest.questionCount} câu ngẫu nhiên từ ${lvLabel} (${timeText}${genSuffix}).`;
    }

    if (hint) hint.textContent = hintMsg;
    if (startBtn) {
      startBtn.disabled = !canStart;
      startBtn.textContent = kanjiTest.generationMode === "ai"
        ? "✨ Tạo đề AI & Bắt đầu kiểm tra"
        : "▶ Bắt đầu kiểm tra Kanji";
    }
  }

  function renderCustomKanjiPicker() {
    const tray = $("#kt-selected-tray");
    const grid = $("#kt-picker-grid");
    const picked = [...kanjiTest.customSet];

    if (tray) {
      if (!picked.length) {
        tray.innerHTML = `<span class="kt-selected-empty">Chưa chọn chữ nào — bấm vào các ô Kanji bên dưới để thêm vào đề thi.</span>`;
      } else {
        tray.innerHTML = picked.map((ch) => {
          const item = kanjiState.byChar.get(ch);
          return `<button type="button" class="kt-selected-chip" data-kt-toggle-char="${escapeHtml(ch)}" title="Bỏ chọn ${escapeHtml(ch)}">
            <b lang="ja">${escapeHtml(ch)}</b><span>${escapeHtml(item?.hv || "")}</span><i>×</i>
          </button>`;
        }).join("");
      }
    }

    if (!grid) return;
    const rawQ = (kanjiTest.pickerQuery || "").trim();
    const foldQ = foldVietnamese(rawQ);
    const hiraQ = /[\u3040-\u30ff]/.test(rawQ) ? kataToHira(rawQ) : "";
    const romQ = romajiToHira(rawQ);

    const list = kanjiState.catalog.filter((item) => {
      if (kanjiTest.pickerLevel !== "all" && String(item.lv) !== String(kanjiTest.pickerLevel)) return false;
      return matchesKanjiQuery(item, rawQ, foldQ, hiraQ, romQ);
    }).slice(0, 90);

    grid.innerHTML = list.map((item) => {
      const active = kanjiTest.customSet.has(item.k);
      const mastered = isKanjiMastered(item.k);
      return `
        <button type="button" class="kt-picker-cell ${active ? "is-selected" : ""} ${mastered ? "is-mastered" : ""}"
                data-kt-toggle-char="${escapeHtml(item.k)}" title="${escapeHtml(item.k)} — ${escapeHtml(item.hv)} (N${item.lv})">
          <strong lang="ja">${escapeHtml(item.k)}</strong>
          <span>${escapeHtml(item.hv)}</span>
        </button>
      `;
    }).join("") || `<p class="kanji-draw-empty">Không có chữ Kanji khớp bộ lọc.</p>`;
  }

  async function startKanjiTest(overrideConfig = null) {
    if (!state.authenticated) {
      showAuth();
      return;
    }
    const source = overrideConfig?.source || kanjiTest.source;
    const customList = overrideConfig?.kanjiList || [...kanjiTest.customSet];
    const level = overrideConfig?.level || kanjiTest.level;
    const questionCount = overrideConfig?.questionCount || kanjiTest.questionCount;
    const readingScope = overrideConfig?.readingScope || kanjiTest.readingScope;
    const generationMode = overrideConfig?.generationMode || kanjiTest.generationMode || "bank";

    const btn = $("#kanji-test-start-btn");
    const loadingText = generationMode === "ai" ? "✨ AI đang tạo câu hỏi Kanji…" : "Đang tạo đề kiểm tra…";
    await withButtonLoading(btn, loadingText, async () => {
      try {
        const res = await api("/api/kanji/test/generate", {
          method: "POST",
          timeoutMs: generationMode === "ai" ? 45000 : 12000,
          body: JSON.stringify({
            source,
            kanjiList: customList,
            level,
            questionCount,
            readingScope,
            generationMode
          })
        });
        const questions = Array.isArray(res?.questions) ? res.questions : [];
        if (!questions.length) {
          toast("Không tạo được câu hỏi phù hợp. Hãy thử đổi nguồn Kanji.", "error");
          return;
        }
        if (generationMode === "ai" && Number(res?.aiGeneratedCount) > 0) {
          const fbCount = Number(res?.bankFallbackCount) || 0;
          toast(
            fbCount > 0
              ? `✨ AI đã tạo ${res.aiGeneratedCount} câu mới (${fbCount} câu bổ sung từ kho chuẩn).`
              : `✨ AI đã tạo ${res.aiGeneratedCount} câu hỏi Kanji mới!`,
            "success",
            2800
          );
        }
        kanjiTest.questions = questions;
        kanjiTest.retryQueue = [];
        kanjiTest.round = "initial";
        kanjiTest.qIndex = 0;
        kanjiTest.answered = false;
        kanjiTest.lastCorrect = false;
        kanjiTest.streak = 0;
        kanjiTest.maxStreak = 0;
        kanjiTest.firstRoundLog = [];
        kanjiTest.lastSubmitResponse = null;
        kanjiTest.phase = "running";
        renderKanjiTestPanel();
      } catch (error) {
        toast(error.message || "Không thể tạo bài kiểm tra Kanji.", "error");
      }
    });
  }

  function currentTestQuestion() {
    const list = kanjiTest.round === "retry" ? kanjiTest.retryQueue : kanjiTest.questions;
    if (!list.length) return null;
    return list[kanjiTest.qIndex % list.length] || null;
  }

  function highlightSurfaceInSentence(sentence, surface) {
    const safeSentence = String(sentence || "");
    const safeSurface = String(surface || "");
    if (!safeSurface) return escapeHtml(safeSentence);
    const idx = safeSentence.indexOf(safeSurface);
    if (idx < 0) return escapeHtml(safeSentence);
    return escapeHtml(safeSentence.slice(0, idx))
      + `<mark class="kt-underline">${escapeHtml(safeSurface)}</mark>`
      + escapeHtml(safeSentence.slice(idx + safeSurface.length));
  }

  function stopKanjiTestTimer() {
    clearInterval(kanjiTest.timerInterval);
    kanjiTest.timerInterval = null;
  }

  function startKanjiQuestionTimer() {
    stopKanjiTestTimer();
    const limitSec = Number(kanjiTest.timePerQuestion) || 0;
    const pill = $("#kt-timer-pill");
    const track = $("#kt-timer-track");
    const fill = $("#kt-timer-bar-fill");

    kanjiTest.questionStartedAt = performance.now();
    if (limitSec <= 0) {
      if (pill) {
        pill.textContent = "∞ Không giới hạn";
        pill.className = "kt-timer-pill";
      }
      if (track) track.hidden = true;
      return;
    }

    const totalMs = limitSec * 1000;
    kanjiTest.remainingMs = totalMs;
    if (track) track.hidden = false;
    if (fill) {
      fill.style.width = "100%";
      fill.className = "kt-timer-bar-fill";
    }
    if (pill) {
      pill.textContent = `⏱ ${limitSec}s`;
      pill.className = "kt-timer-pill";
    }

    kanjiTest.timerInterval = setInterval(() => {
      if (kanjiTest.answered || kanjiTest.phase !== "running") {
        stopKanjiTestTimer();
        return;
      }
      const elapsed = performance.now() - kanjiTest.questionStartedAt;
      const rem = Math.max(0, totalMs - elapsed);
      kanjiTest.remainingMs = rem;
      const secLeft = Math.ceil(rem / 1000);
      const pct = Math.max(0, Math.min(100, (rem / totalMs) * 100));
      const warnState = secLeft <= 2 ? "is-danger" : secLeft <= 4 ? "is-warn" : "";

      if (pill) {
        pill.textContent = `⏱ ${secLeft}s`;
        pill.className = `kt-timer-pill ${warnState}`;
      }
      if (fill) {
        fill.style.width = `${pct.toFixed(1)}%`;
        fill.className = `kt-timer-bar-fill ${warnState}`;
      }

      if (rem <= 0) {
        stopKanjiTestTimer();
        answerKanjiQuestion(null, true);
      }
    }, 80);
  }

  function renderCurrentKanjiQuestion() {
    const q = currentTestQuestion();
    if (!q) {
      finishKanjiTest();
      return;
    }

    kanjiTest.answered = false;
    kanjiTest.lastCorrect = false;
    const list = kanjiTest.round === "retry" ? kanjiTest.retryQueue : kanjiTest.questions;

    if ($("#kt-progress-label")) {
      $("#kt-progress-label").textContent = kanjiTest.round === "retry"
        ? `Ôn câu sai ${kanjiTest.qIndex + 1} / ${list.length}`
        : `Câu ${kanjiTest.qIndex + 1} / ${list.length}`;
    }
    if ($("#kt-round-badge")) $("#kt-round-badge").hidden = kanjiTest.round !== "retry";
    const streakEl = $("#kt-streak-pill");
    if (streakEl) {
      streakEl.hidden = kanjiTest.streak < 2;
      streakEl.textContent = `🔥 Chuỗi ${kanjiTest.streak}`;
    }

    const typeBadge = $("#kt-reading-type");
    if (typeBadge) {
      typeBadge.textContent = q.readingTypeLabel || "Cách đọc Kanji";
      typeBadge.className = `kt-reading-type-badge is-${q.readingType || "on"}`;
    }
    const aiBadge = $("#kt-ai-badge");
    if (aiBadge) {
      aiBadge.hidden = q.generatedBy !== "ai";
    }
    if ($("#kt-focus-kanji")) $("#kt-focus-kanji").textContent = q.kanji;
    const lvEl = $("#kt-focus-level");
    if (lvEl) {
      lvEl.textContent = q.level ? `N${q.level}` : "Kanji";
      lvEl.className = `kanji-lv-badge ${q.level ? `is-n${q.level}` : ""}`;
    }

    const sentenceBox = $("#kt-sentence-box");
    if (sentenceBox) {
      sentenceBox.innerHTML = highlightSurfaceInSentence(q.sentence, q.targetSurface);
    }

    const optionsGrid = $("#kt-options-grid");
    if (optionsGrid) {
      optionsGrid.innerHTML = (q.options || []).map((opt, idx) => `
        <button type="button" class="kt-option-btn" data-kt-option="${idx}" lang="ja">
          <span class="kt-option-key">${idx + 1}</span>
          <strong class="kt-option-text">${escapeHtml(opt)}</strong>
        </button>
      `).join("");
    }

    if ($("#kt-feedback-box")) $("#kt-feedback-box").hidden = true;
    const nextBtn = $("#kt-next-btn");
    if (nextBtn) {
      nextBtn.disabled = true;
      nextBtn.textContent = "Câu tiếp theo →";
    }

    startKanjiQuestionTimer();
  }

  function answerKanjiQuestion(optionIndex, timedOut = false) {
    if (kanjiTest.answered || kanjiTest.phase !== "running") return;
    const q = currentTestQuestion();
    if (!q) return;

    stopKanjiTestTimer();
    kanjiTest.answered = true;
    const elapsedMs = Math.max(100, Math.round(performance.now() - kanjiTest.questionStartedAt));

    const selected = timedOut || optionIndex == null ? "" : (q.options?.[optionIndex] || "");
    const correct = !timedOut && selected === q.correctAnswer;
    kanjiTest.lastCorrect = correct;

    if (correct) {
      kanjiTest.streak++;
      if (kanjiTest.streak > kanjiTest.maxStreak) kanjiTest.maxStreak = kanjiTest.streak;
    } else {
      kanjiTest.streak = 0;
    }
    window.kotobaSound?.playQuizOutcome(correct, kanjiTest.streak);

    if (kanjiTest.round === "initial") {
      kanjiTest.firstRoundLog.push({
        question: q,
        selected,
        correct,
        timedOut,
        elapsedMs
      });
      if (!correct && kanjiTest.retryWrong && !kanjiTest.retryQueue.some((item) => item.id === q.id)) {
        kanjiTest.retryQueue.push(q);
      }
    }

    // Highlight buttons
    const btns = [...document.querySelectorAll("#kt-options-grid .kt-option-btn")];
    btns.forEach((btn, idx) => {
      btn.disabled = true;
      const val = q.options?.[idx];
      if (val === q.correctAnswer) btn.classList.add("is-correct");
      else if (!timedOut && idx === optionIndex && !correct) btn.classList.add("is-wrong");
    });

    const streakEl = $("#kt-streak-pill");
    if (streakEl) {
      streakEl.hidden = kanjiTest.streak < 2;
      streakEl.textContent = `🔥 Chuỗi ${kanjiTest.streak}`;
    }

    // Populate deep-learning feedback box
    const fb = $("#kt-feedback-box");
    if (fb) {
      fb.hidden = false;
      fb.className = `kt-feedback-box ${correct ? "is-correct" : "is-wrong"}`;
      const verdict = $("#kt-feedback-verdict");
      if (verdict) {
        if (correct) {
          verdict.textContent = `✓ Chính xác! ${q.targetSurface} (${q.correctAnswer})${q.wordMeaningVi ? ` — ${q.wordMeaningVi}` : ""}`;
        } else if (timedOut) {
          verdict.textContent = `⏱ Hết giờ! Đáp án đúng: ${q.targetSurface} (${q.correctAnswer})${q.wordMeaningVi ? ` — ${q.wordMeaningVi}` : ""}`;
        } else {
          verdict.textContent = `✕ Chưa đúng — Đáp án đúng: ${q.targetSurface} (${q.correctAnswer})${q.wordMeaningVi ? ` — ${q.wordMeaningVi}` : ""}`;
        }
      }
      const trEl = $("#kt-feedback-sentence-vi");
      if (trEl) {
        trEl.textContent = q.sentenceTranslationVi ? `Dịch câu: ${q.sentenceTranslationVi}` : "";
        trEl.hidden = !q.sentenceTranslationVi;
      }
      const row = $("#kt-feedback-kanji-row");
      if (row) {
        const onText = (q.onyomi || []).slice(0, 4).join("・") || "—";
        const kunText = (q.kunyomi || []).slice(0, 4).join("・") || "—";
        row.innerHTML = `
          <span class="kt-fb-chip is-hv"><b>${escapeHtml(q.kanji)}</b> · ${escapeHtml(q.hanViet || "—")}</span>
          <span class="kt-fb-chip is-on">On: <span lang="ja">${escapeHtml(onText)}</span></span>
          <span class="kt-fb-chip is-kun">Kun: <span lang="ja">${escapeHtml(kunText)}</span></span>
        `;
      }
    }

    const nextBtn = $("#kt-next-btn");
    if (nextBtn) {
      nextBtn.disabled = false;
      if (kanjiTest.round === "initial" && kanjiTest.qIndex >= kanjiTest.questions.length - 1) {
        nextBtn.textContent = kanjiTest.retryQueue.length
          ? `↻ Vào vòng ôn ${kanjiTest.retryQueue.length} câu sai →`
          : "Xem kết quả bài kiểm tra →";
      } else if (kanjiTest.round === "retry" && correct && kanjiTest.retryQueue.length === 1) {
        nextBtn.textContent = "Xem kết quả bài kiểm tra →";
      } else {
        nextBtn.textContent = "Câu tiếp theo →";
      }
    }
  }

  function advanceKanjiQuestion() {
    if (!kanjiTest.answered) return;
    if (kanjiTest.round === "initial") {
      if (kanjiTest.qIndex + 1 < kanjiTest.questions.length) {
        kanjiTest.qIndex++;
        renderCurrentKanjiQuestion();
      } else if (kanjiTest.retryQueue.length) {
        kanjiTest.round = "retry";
        kanjiTest.qIndex = 0;
        toast(`↻ Bắt đầu vòng ôn nhanh ${kanjiTest.retryQueue.length} câu sai để ghi nhớ chắc!`, "info", 3000);
        renderCurrentKanjiQuestion();
      } else {
        finishKanjiTest();
      }
      return;
    }

    // Retry round: remove when correct, push to back when wrong
    if (kanjiTest.lastCorrect) {
      kanjiTest.retryQueue.splice(kanjiTest.qIndex, 1);
      if (!kanjiTest.retryQueue.length) {
        finishKanjiTest();
        return;
      }
      if (kanjiTest.qIndex >= kanjiTest.retryQueue.length) kanjiTest.qIndex = 0;
    } else {
      kanjiTest.qIndex = (kanjiTest.qIndex + 1) % kanjiTest.retryQueue.length;
    }
    renderCurrentKanjiQuestion();
  }

  async function finishKanjiTest() {
    stopKanjiTestTimer();
    kanjiTest.phase = "result";

    const log = kanjiTest.firstRoundLog;
    const total = log.length;
    const correct = log.filter((x) => x.correct).length;
    if (total > 0 && correct / total >= 0.5) {
      window.kotobaSound?.play("victory");
    }
    const payload = {
      maxStreak: kanjiTest.maxStreak,
      demoteWrongMastered: kanjiTest.demoteWrongMastered,
      results: log.map((x) => ({ kanji: x.question.kanji, correct: x.correct }))
    };

    try {
      const submitted = await api("/api/kanji/test/submit", {
        method: "POST",
        background: true,
        body: JSON.stringify(payload)
      });
      kanjiTest.lastSubmitResponse = submitted;
      if (Array.isArray(submitted?.demotedKanji) && submitted.demotedKanji.length) {
        submitted.demotedKanji.forEach((ch) => kanjiState.masteredSet.delete(ch));
        updateLevelCountBadges();
      }
      if (typeof submitted?.pointsBalance === "number") {
        if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(submitted.pointsBalance);
        if ($("#home-points-balance")) $("#home-points-balance").textContent = String(submitted.pointsBalance);
        if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = String(submitted.pointsBalance);
        if ($("#game-reward-points")) $("#game-reward-points").textContent = `🪙 ${submitted.pointsBalance}`;
      }
      if (Number(submitted?.pointsEarned) > 0) {
        window.markRewardsDirty?.();
      }
      window.refreshDashboardStats?.({ triggerCelebration: true });
      if (typeof window.celebrateQuizResult === "function" && total > 0) {
        window.celebrateQuizResult({
          correctCount: correct,
          totalCount: total,
          title: "Hoàn thành bài kiểm tra Kanji!"
        });
      }
    } catch {
      kanjiTest.lastSubmitResponse = null;
    }

    renderKanjiTestPanel();
  }

  function renderKanjiTestResults() {
    const log = kanjiTest.firstRoundLog;
    const total = log.length;
    const correct = log.filter((x) => x.correct).length;
    const accuracy = total ? Math.round((correct * 100) / total) : 0;
    const avgSec = total ? (log.reduce((sum, x) => sum + (x.elapsedMs || 0), 0) / total / 1000).toFixed(1) : "0.0";
    const coins = Number(kanjiTest.lastSubmitResponse?.pointsEarned) || 0;
    const wrongChars = [...new Set(log.filter((x) => !x.correct).map((x) => x.question.kanji))];

    if ($("#kt-result-headline")) {
      $("#kt-result-headline").textContent = accuracy >= 90
        ? `Xuất sắc! Bạn đạt ${accuracy}% ở lượt đầu`
        : accuracy >= 70
          ? `Làm tốt lắm! Đạt ${accuracy}% ở lượt đầu`
          : `Đạt ${accuracy}% — ôn thêm các chữ sai bên dưới nhé!`;
    }
    if ($("#kt-res-accuracy")) $("#kt-res-accuracy").textContent = `${accuracy}%`;
    if ($("#kt-res-ratio")) $("#kt-res-ratio").textContent = `${correct} / ${total} câu đúng`;
    if ($("#kt-res-streak")) $("#kt-res-streak").textContent = String(kanjiTest.maxStreak);
    if ($("#kt-res-speed")) $("#kt-res-speed").textContent = `${avgSec}s`;
    if ($("#kt-res-coins")) {
      const bd = kanjiTest.lastSubmitResponse?.rewardBreakdown || "";
      $("#kt-res-coins").textContent = `+${coins} xu`;
      $("#kt-res-coins").title = bd;
    }

    const retestBtn = $("#kt-retest-wrong-btn");
    if (retestBtn) {
      retestBtn.hidden = wrongChars.length === 0;
      retestBtn.textContent = `↻ Kiểm tra lại ${wrongChars.length} chữ làm sai`;
    }

    const reviewList = $("#kt-review-list");
    if (reviewList) {
      reviewList.innerHTML = log.map((item) => {
        const q = item.question;
        const mastered = isKanjiMastered(q.kanji);
        const statusTag = item.correct
          ? `<span class="kt-rev-verdict is-ok">✓ Đúng</span>`
          : item.timedOut
            ? `<span class="kt-rev-verdict is-bad">⏱ Hết giờ</span>`
            : `<span class="kt-rev-verdict is-bad">✕ Chọn: ${escapeHtml(item.selected)}</span>`;
        return `
          <article class="kt-review-row ${item.correct ? "is-ok" : "is-bad"}">
            <div class="kt-rev-kanji-tile ${mastered ? "is-mastered" : ""}" lang="ja">${escapeHtml(q.kanji)}</div>
            <div class="kt-rev-body">
              <div class="kt-rev-top">
                <strong lang="ja">${escapeHtml(q.targetSurface)}</strong>
                <span class="kt-rev-reading" lang="ja">(${escapeHtml(q.correctAnswer)})</span>
                <span class="kt-fb-chip is-hv">${escapeHtml(q.hanViet || "—")}</span>
                ${statusTag}
              </div>
              <p class="kt-rev-sentence" lang="ja">${highlightSurfaceInSentence(q.sentence, q.targetSurface)}</p>
              ${q.sentenceTranslationVi ? `<small class="kt-rev-vi">${escapeHtml(q.sentenceTranslationVi)}</small>` : ""}
            </div>
            <div class="kt-rev-actions">
              <button type="button" class="kt-rev-mastery-btn ${mastered ? "is-mastered" : ""}" data-toggle-kanji-mastery="${escapeHtml(q.kanji)}">
                ${mastered ? "✓ Đã thuộc" : "+ Đánh dấu thuộc"}
              </button>
              <button type="button" class="word-mini-btn" data-open-kanji-direct="${escapeHtml(q.kanji)}">✍ Xem nét</button>
            </div>
          </article>
        `;
      }).join("");
    }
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

  /* =====================================================================
     KANJI DETAIL MODAL + ANIMATED KANJIVG STROKE PLAYER + TRACE PRACTICE
     ===================================================================== */
  function buildInstantLocalCompounds(ch) {
    const own = Array.isArray(state.vocabulary)
      ? state.vocabulary.filter((v) => String(v?.japanese || "").includes(ch)).slice(0, 6)
      : [];
    return own.map((ve) => ({
      word: ve.japanese,
      reading: ve.reading || "",
      vietnamese: ve.vietnamese || "",
      hanViet: ve.hanViet || "",
      level: 0,
      pos: ve.setName || "Sổ của bạn",
      inMyVocab: true,
      source: "my-vocab"
    }));
  }

  function prefetchKanjiAssets(ch) {
    const kanji = String(ch || "").trim();
    if (!kanji) return;
    if (!kanjiState.detailCache.has(kanji)) fetchKanjiDetailData(kanji).catch(() => {});
    if (!kanjiState.svgCache.has(kanji)) fetchKanjiVgSvg(kanji).catch(() => {});
  }

  function prefetchNeighborKanji(ch) {
    const list = kanjiState.filtered.length ? kanjiState.filtered : kanjiState.catalog;
    if (!list.length) return;
    const idx = list.findIndex((item) => item.k === ch);
    if (idx < 0) return;
    const nextItem = list[(idx + 1) % list.length];
    const prevItem = list[(idx - 1 + list.length) % list.length];
    if (nextItem?.k) prefetchKanjiAssets(nextItem.k);
    if (prevItem?.k && prevItem.k !== nextItem?.k) prefetchKanjiAssets(prevItem.k);
  }

  function ensureKanjiDetailPanel() {
    let panel = $("#kanji-detail-panel");
    if (panel) return panel;
    const legacyModal = $("#kanji-detail-modal");
    if (legacyModal) {
      legacyModal.id = "kanji-detail-panel";
      legacyModal.className = "kanji-inline-detail";
      legacyModal.removeAttribute("role");
      const closeBtn = $("#kanji-detail-close");
      if (closeBtn) {
        closeBtn.className = "button button-outline button-small";
        closeBtn.textContent = "← Quay lại danh sách Kanji";
      }
      return legacyModal;
    }
    return null;
  }

  async function openKanjiDetail(ch) {
    const kanji = String(ch || "").trim();
    if (!kanji) return;
    let panel = ensureKanjiDetailPanel();
    if (!panel) {
      try {
        const res = await fetch(`/pages/kanji.html?v=latest-${Date.now()}`, { credentials: "same-origin", cache: "no-store" });
        if (res.ok) {
          const tpl = document.createElement("template");
          tpl.innerHTML = await res.text();
          const fetchedPanel = tpl.content.querySelector("#kanji-detail-panel");
          const kanjiView = $("#view-kanji");
          if (fetchedPanel && kanjiView) {
            kanjiView.appendChild(fetchedPanel);
            panel = fetchedPanel;
          }
        }
      } catch { /* ignore */ }
    }
    if (!panel) return;
    if (!kanjiState.detailChar) {
      kanjiState.prevScrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    }
    kanjiState.detailChar = kanji;
    renderKanjiWorkspace();
    syncKanjiCompoundBookSelect();
    if (typeof window.scrollInstantTo === "function") {
      window.scrollInstantTo(0);
    } else {
      panel.scrollIntoView({ behavior: "auto", block: "start" });
    }

    setPracticeMode(false);
    clearPracticeCanvas();

    const local = kanjiState.byChar.get(kanji);
    paintDetailHeader(local ? {
      kanji: local.k,
      level: local.lv,
      hanViet: local.hv,
      hanVietAll: local.hva,
      onyomi: local.on,
      kunyomi: local.kun,
      strokeCount: local.sc,
      meaningVi: local.vi,
      meaningEn: local.en
    } : { kanji, level: 0, hanViet: "", hanVietAll: [], onyomi: [], kunyomi: [], strokeCount: 0, meaningVi: "", meaningEn: "" });

    syncDetailMasteryButton();
    syncDetailPrevNextButtons();

    const compoundsEl = $("#kanji-compounds-list");
    const cachedDetail = kanjiState.detailCache.get(kanji);
    if (cachedDetail) {
      paintDetailHeader(cachedDetail);
      renderKanjiCompounds(cachedDetail);
    } else if (compoundsEl) {
      const quickOwn = buildInstantLocalCompounds(kanji);
      if (quickOwn.length) {
        renderKanjiCompounds({ kanji, compounds: quickOwn });
      } else {
        compoundsEl.innerHTML = inlineLoadingMarkup("Đang tải từ vựng ghép liên quan…");
      }
    }

    const svgStage = $("#kanji-vg-stage");
    stopStrokeAnimation();
    const cachedSvg = kanjiState.svgCache.get(kanji);
    if (cachedSvg) {
      mountKanjiVgPlayer(cachedSvg);
    } else if (svgStage) {
      // Zero-wait instant preview glyph while SVG streams in independently
      svgStage.innerHTML = `
        <div class="kanji-vg-instant-preview">
          <span class="kanji-vg-preview-char" lang="ja">${escapeHtml(kanji)}</span>
          <span class="kanji-vg-preview-pill"><span class="ui-spinner" aria-hidden="true"></span> Đang nạp nét vẽ…</span>
        </div>`;
    }

    // Stream detail & SVG independently (NO Promise.all waterfall blocking!)
    if (!cachedDetail) {
      fetchKanjiDetailData(kanji).then((detail) => {
        if (kanjiState.detailChar !== kanji) return;
        if (detail) {
          paintDetailHeader(detail);
          renderKanjiCompounds(detail);
        } else if (compoundsEl && !buildInstantLocalCompounds(kanji).length) {
          compoundsEl.innerHTML = `<p class="kanji-compounds-empty">Chưa tải được từ vựng ghép cho chữ này.</p>`;
        }
      });
    }

    if (!cachedSvg) {
      fetchKanjiVgSvg(kanji).then((svgText) => {
        if (kanjiState.detailChar !== kanji) return;
        if (svgText) {
          mountKanjiVgPlayer(svgText);
        } else {
          mountFallbackGlyphStage(kanji);
        }
      });
    }

    // Speculatively prefetch prev/next Kanji so arrow navigation is 0ms instant!
    setTimeout(() => prefetchNeighborKanji(kanji), 120);
  }

  function closeKanjiDetail({ restoreScroll = true } = {}) {
    stopStrokeAnimation();
    setPracticeMode(false);
    const wasOpen = Boolean(kanjiState.detailChar);
    kanjiState.detailChar = "";
    const panel = $("#kanji-detail-panel");
    if (panel) panel.hidden = true;
    document.body.classList.remove("kanji-modal-open");
    window.kotobaScrollLock?.unlock("kanji-detail");
    if (wasOpen) {
      renderKanjiWorkspace();
      if (restoreScroll && typeof kanjiState.prevScrollTop === "number") {
        const y = kanjiState.prevScrollTop;
        requestAnimationFrame(() => {
          if (typeof window.scrollInstantTo === "function") window.scrollInstantTo(y);
          else window.scrollTo(0, y);
        });
      }
    }
  }

  function navigateKanjiDetail(delta) {
    if (!kanjiState.detailChar) return;
    const list = kanjiState.filtered.length ? kanjiState.filtered : kanjiState.catalog;
    if (!list.length) return;
    const idx = list.findIndex((item) => item.k === kanjiState.detailChar);
    if (idx < 0) return;
    const nextIdx = (idx + delta + list.length) % list.length;
    openKanjiDetail(list[nextIdx].k);
  }

  function syncDetailPrevNextButtons() {
    const list = kanjiState.filtered.length ? kanjiState.filtered : kanjiState.catalog;
    const idx = list.findIndex((item) => item.k === kanjiState.detailChar);
    const disable = idx < 0 || list.length < 2;
    if ($("#kanji-detail-prev")) $("#kanji-detail-prev").disabled = disable;
    if ($("#kanji-detail-next")) $("#kanji-detail-next").disabled = disable;
    if ($("#kanji-detail-pos")) {
      $("#kanji-detail-pos").textContent = idx >= 0 ? `${idx + 1} / ${list.length}` : `— / ${list.length}`;
    }
  }

  function paintDetailHeader(detail) {
    const ch = detail.kanji || "";
    const lv = Number(detail.level) || 0;
    const sc = Number(detail.strokeCount) || 0;
    if ($("#kanji-detail-title")) $("#kanji-detail-title").textContent = ch;
    const lvEl = $("#kanji-detail-level");
    if (lvEl) {
      lvEl.textContent = lv >= 1 && lv <= 5 ? `JLPT N${lv}` : "Kanji";
      lvEl.className = `kanji-lv-badge ${lv >= 1 && lv <= 5 ? `is-n${lv}` : ""}`;
    }
    const scEl = $("#kanji-detail-strokes");
    if (scEl) {
      scEl.textContent = sc > 0 ? `${sc} nét` : "";
      scEl.hidden = sc <= 0;
    }

    const hvPrimary = String(detail.hanViet || "").toUpperCase();
    const hvAll = Array.isArray(detail.hanVietAll) ? detail.hanVietAll.map((x) => String(x).toUpperCase()).filter(Boolean) : [];
    if ($("#kanji-detail-hv")) $("#kanji-detail-hv").textContent = hvPrimary || "—";

    const hvAlt = $("#kanji-detail-hv-alt");
    if (hvAlt) {
      const extras = hvAll.filter((x) => x !== hvPrimary);
      if (extras.length) {
        hvAlt.textContent = `Âm khác: ${extras.join(" · ")}`;
        hvAlt.hidden = false;
      } else {
        hvAlt.hidden = true;
      }
    }

    const meaningEl = $("#kanji-detail-meaning");
    if (meaningEl) {
      const parts = [];
      if (detail.meaningVi) parts.push(detail.meaningVi);
      if (detail.meaningEn && (!detail.meaningVi || detail.meaningEn.toLowerCase() !== detail.meaningVi.toLowerCase())) {
        parts.push(detail.meaningVi ? `(${detail.meaningEn})` : detail.meaningEn);
      }
      meaningEl.textContent = parts.join(" ");
      meaningEl.hidden = !parts.length;
    }

    renderReadingChips($("#kanji-detail-on"), detail.onyomi || [], "on");
    renderReadingChips($("#kanji-detail-kun"), detail.kunyomi || [], "kun");

    if ($("#kanji-compounds-title")) {
      $("#kanji-compounds-title").textContent = `3. Từ vựng liên quan ghép từ chữ “${ch}”`;
    }
  }

  async function fetchKanjiDetailData(ch) {
    if (kanjiState.detailCache.has(ch)) return kanjiState.detailCache.get(ch);
    if (_kanjiDetailInFlight.has(ch)) return _kanjiDetailInFlight.get(ch);
    const promise = (async () => {
      try {
        const data = await api(`/api/kanji/${encodeURIComponent(ch)}`, { background: true });
        kanjiState.detailCache.set(ch, data);
        return data;
      } catch {
        return null;
      } finally {
        _kanjiDetailInFlight.delete(ch);
      }
    })();
    _kanjiDetailInFlight.set(ch, promise);
    return promise;
  }

  async function readSvgFromBrowserCache(hex) {
    if (!("caches" in window)) return "";
    try {
      const cache = await window.caches.open(KANJI_SVG_CACHE_NAME);
      const hit = await cache.match(`/kanjivg/${hex}.svg`);
      if (hit) {
        const text = await hit.text();
        if (text && text.includes("<svg")) return text;
      }
    } catch { /* ignore */ }
    return "";
  }

  async function writeSvgToBrowserCache(hex, svgText) {
    if (!("caches" in window) || !svgText) return;
    try {
      const cache = await window.caches.open(KANJI_SVG_CACHE_NAME);
      await cache.put(`/kanjivg/${hex}.svg`, new Response(svgText, {
        headers: { "Content-Type": "image/svg+xml;charset=UTF-8" }
      }));
    } catch { /* ignore */ }
  }

  async function fetchKanjiVgSvg(ch) {
    if (kanjiState.svgCache.has(ch)) return kanjiState.svgCache.get(ch);
    if (_kanjiSvgInFlight.has(ch)) return _kanjiSvgInFlight.get(ch);

    const hex = ch.codePointAt(0).toString(16).padStart(5, "0");
    const promise = (async () => {
      try {
        // 1) Instant persistent browser Cache API (<5ms!)
        const persisted = await readSvgFromBrowserCache(hex);
        if (persisted) {
          kanjiState.svgCache.set(ch, persisted);
          return persisted;
        }
        // 2) Fast 1-hop global CDN first (avoids Render -> jsDelivr -> Render double hop!), fallback to server proxy
        const fetchValidSvg = async (url, opts) => {
          const res = await fetch(url, opts);
          if (!res.ok) throw new Error("not ok");
          const text = await res.text();
          if (!text || !text.includes("<svg")) throw new Error("invalid svg");
          return text;
        };
        let svgText = "";
        try {
          svgText = await fetchValidSvg(`https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg@master/kanji/${hex}.svg`, { mode: "cors" });
        } catch {
          try {
            svgText = await fetchValidSvg(`/api/kanji/${encodeURIComponent(ch)}/svg`, { credentials: "same-origin" });
          } catch {
            svgText = "";
          }
        }
        if (svgText) {
          kanjiState.svgCache.set(ch, svgText);
          writeSvgToBrowserCache(hex, svgText);
        }
        return svgText;
      } finally {
        _kanjiSvgInFlight.delete(ch);
      }
    })();
    _kanjiSvgInFlight.set(ch, promise);
    return promise;
  }

  function renderKanjiCompounds(detail) {
    const listEl = $("#kanji-compounds-list");
    const countEl = $("#kanji-compounds-count");
    if (!listEl) return;

    const targetChar = detail.kanji || "";
    const compounds = Array.isArray(detail.compounds) ? detail.compounds : [];
    if (countEl) countEl.textContent = `${compounds.length} từ`;

    if (!compounds.length) {
      listEl.innerHTML = `<p class="kanji-compounds-empty">Chưa có từ ghép mẫu trong bộ từ cho chữ Kanji này.</p>`;
      return;
    }

    listEl.innerHTML = compounds.map((c, idx) => {
      const highlightedWord = [...String(c.word || "")].map((ch) =>
        ch === targetChar
          ? `<mark class="kanji-target-mark">${escapeHtml(ch)}</mark>`
          : escapeHtml(ch)
      ).join("");
      const saved = Boolean(c.inMyVocab);
      const lvChip = c.level >= 1 && c.level <= 5 ? `<span class="kanji-comp-lv is-n${c.level}">N${c.level}</span>` : "";
      return `
        <article class="kanji-compound-item">
          <div class="kanji-compound-main">
            <div class="kanji-compound-top">
              <strong class="kanji-compound-word" lang="ja">${highlightedWord}</strong>
              ${c.reading ? `<span class="kanji-compound-reading" lang="ja">${escapeHtml(c.reading)}</span>` : ""}
              ${lvChip}
            </div>
            ${c.hanViet ? `<span class="kanji-compound-hv">漢 ${escapeHtml(c.hanViet)}</span>` : ""}
            <p class="kanji-compound-vi">${escapeHtml(c.vietnamese || "")}</p>
          </div>
          <div class="kanji-compound-actions">
            <button type="button" class="word-mini-btn" data-kanji-speak="${escapeHtml(c.reading || c.word)}" title="Nghe phát âm">🔊</button>
            <button type="button" class="word-mini-btn kanji-save-comp-btn ${saved ? "is-saved" : ""}"
                    data-save-compound-idx="${idx}" ${saved ? "disabled" : ""}
                    title="${saved ? "Đã có trong sổ từ của bạn" : "Lưu từ này vào sổ từ vựng"}">
              ${saved ? "✓ Đã lưu" : "+ Sổ từ"}
            </button>
          </div>
        </article>
      `;
    }).join("");
  }

  function syncKanjiCompoundBookSelect() {
    const sel = $("#kanji-compound-book-select");
    if (!sel) return;
    const counts = new Map();
    (state.vocabularyBooks || []).forEach((b) => {
      const name = String(b?.name || "").trim();
      if (name) counts.set(name, Number(b.entryCount) || 0);
    });
    (state.vocabulary || []).forEach((e) => {
      const name = String(e?.setName || "Từ vựng của tôi").trim() || "Từ vựng của tôi";
      if (!counts.has(name)) counts.set(name, 1);
    });
    const books = [...counts.entries()];
    const prev = sel.value;
    if (books.length) {
      sel.innerHTML = books.map(([name, cnt]) =>
        `<option value="${escapeHtml(name)}">${escapeHtml(name)} (${cnt} từ)</option>`
      ).join("");
    } else {
      sel.innerHTML = `<option value="Từ vựng Kanji">Từ vựng Kanji (Sổ mới)</option>`;
    }
    const target = [prev, state.deckFilter, state.studyBook, books[0]?.[0], "Từ vựng Kanji"]
      .find((name) => name && [...sel.options].some((o) => o.value === name));
    if (target) sel.value = target;
  }
  window.syncKanjiCompoundBookSelect = syncKanjiCompoundBookSelect;

  async function saveCompoundToVocabBook(idx, button) {
    if (!state.authenticated) {
      showAuth();
      return;
    }
    const detail = kanjiState.detailCache.get(kanjiState.detailChar);
    const comp = detail?.compounds?.[idx];
    if (!comp) return;

    const targetBook = String($("#kanji-compound-book-select")?.value || state.deckFilter || state.studyBook || (state.vocabularyBooks?.[0]?.name) || "Từ vựng Kanji").trim();
    await withButtonLoading(button, "Đang lưu…", async () => {
      try {
        await api("/api/vocabulary", {
          method: "POST",
          body: JSON.stringify({
            setName: targetBook,
            japanese: comp.word,
            reading: comp.reading || "",
            hanViet: comp.hanViet || "",
            vietnamese: comp.vietnamese || "",
            example: ""
          })
        });
        comp.inMyVocab = true;
        button.textContent = "✓ Đã lưu";
        button.classList.add("is-saved");
        button.disabled = true;
        toast(`Đã lưu “${comp.word}” vào sổ “${targetBook}”.`, "success", 2800);
        if (typeof loadVocabulary === "function") loadVocabulary(true).catch(() => {});
      } catch (error) {
        if (String(error.message || "").toLowerCase().includes("trùng")) {
          comp.inMyVocab = true;
          button.textContent = "✓ Đã lưu";
          button.classList.add("is-saved");
          button.disabled = true;
        }
        toast(error.message || "Không thể lưu từ vào sổ.", "error");
      }
    });
  }

  /* ----- Official KanjiVG SVG Stroke-by-Stroke Animator ----- */
  function stopStrokeAnimation() {
    strokePlayer.playing = false;
    if (strokePlayer.rafId) {
      cancelAnimationFrame(strokePlayer.rafId);
      strokePlayer.rafId = null;
    }
    clearTimeout(strokePlayer.pauseTimerId);
    strokePlayer.pauseTimerId = null;
    syncStrokePlayButton();
  }

  function syncStrokePlayButton() {
    const btn = $("#kanji-svg-play");
    if (btn) btn.textContent = strokePlayer.playing ? "⏸ Dừng" : "▶ Phát";
  }

  function updateStrokeStepLabel() {
    const el = $("#kanji-svg-step-label");
    if (!el) return;
    const total = strokePlayer.paths.length;
    if (!total) {
      el.textContent = "KanjiVG";
      return;
    }
    const shown = Math.min(total, Math.max(0, strokePlayer.currentStroke));
    el.textContent = `Nét ${shown} / ${total}`;
  }

  function mountFallbackGlyphStage(ch) {
    stopStrokeAnimation();
    strokePlayer.paths = [];
    strokePlayer.numbers = [];
    strokePlayer.dotEl = null;
    const stage = $("#kanji-vg-stage");
    if (stage) stage.innerHTML = `<div class="kanji-vg-fallback" lang="ja">${escapeHtml(ch)}</div>`;
    updateStrokeStepLabel();
  }

  function mountKanjiVgPlayer(svgText) {
    stopStrokeAnimation();
    const stage = $("#kanji-vg-stage");
    if (!stage) return;

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, "image/svg+xml");
    const srcSvg = doc.querySelector("svg");
    if (!srcSvg) {
      mountFallbackGlyphStage(kanjiState.detailChar);
      return;
    }

    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", srcSvg.getAttribute("viewBox") || "0 0 109 109");
    svg.setAttribute("class", "kanji-vg-svg");
    svg.setAttribute("aria-hidden", "true");

    const rawPaths = [...srcSvg.querySelectorAll("g[id^='kvg:StrokePaths'] path")];
    const fallbackPaths = rawPaths.length ? rawPaths : [...srcSvg.querySelectorAll("path[d]")];
    const rawNums = [...srcSvg.querySelectorAll("g[id^='kvg:StrokeNumbers'] text")];

    if (!fallbackPaths.length) {
      mountFallbackGlyphStage(kanjiState.detailChar);
      return;
    }

    const ghostGroup = document.createElementNS(ns, "g");
    ghostGroup.setAttribute("class", "kvg-ghost-layer");
    fallbackPaths.forEach((p) => {
      const gp = document.createElementNS(ns, "path");
      gp.setAttribute("d", p.getAttribute("d") || "");
      ghostGroup.appendChild(gp);
    });
    svg.appendChild(ghostGroup);

    const strokeGroup = document.createElementNS(ns, "g");
    strokeGroup.setAttribute("class", "kvg-stroke-layer");
    const animPaths = [];
    fallbackPaths.forEach((p) => {
      const ap = document.createElementNS(ns, "path");
      ap.setAttribute("d", p.getAttribute("d") || "");
      ap.setAttribute("class", "kvg-stroke-path");
      strokeGroup.appendChild(ap);
      animPaths.push(ap);
    });
    svg.appendChild(strokeGroup);

    const numGroup = document.createElementNS(ns, "g");
    numGroup.setAttribute("class", "kvg-number-layer");
    const numEls = [];
    rawNums.forEach((t) => {
      const nt = document.createElementNS(ns, "text");
      if (t.getAttribute("transform")) nt.setAttribute("transform", t.getAttribute("transform"));
      nt.textContent = (t.textContent || "").trim();
      nt.setAttribute("class", "kvg-stroke-num");
      numGroup.appendChild(nt);
      numEls.push(nt);
    });
    svg.appendChild(numGroup);

    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("r", "3.4");
    dot.setAttribute("class", "kvg-brush-dot");
    dot.style.opacity = "0";
    svg.appendChild(dot);

    stage.innerHTML = "";
    stage.appendChild(svg);

    animPaths.forEach((ap) => {
      let len = 120;
      try { len = Math.max(1, ap.getTotalLength()); } catch { /* ignore */ }
      ap.dataset.len = String(len);
      ap.style.strokeDasharray = `${len} ${len}`;
      ap.style.strokeDashoffset = String(len);
    });

    strokePlayer.paths = animPaths;
    strokePlayer.numbers = numEls;
    strokePlayer.dotEl = dot;
    strokePlayer.currentStroke = 0;

    if ($("#kanji-detail-strokes") && animPaths.length) {
      $("#kanji-detail-strokes").textContent = `${animPaths.length} nét`;
      $("#kanji-detail-strokes").hidden = false;
    }

    syncStrokeNumbersVisibility();
    replayStrokeAnimation();
  }

  function applyStaticStrokeCount(count) {
    const total = strokePlayer.paths.length;
    const clamped = Math.max(0, Math.min(total, count));
    strokePlayer.currentStroke = clamped;
    strokePlayer.paths.forEach((ap, idx) => {
      const len = Number(ap.dataset.len) || 120;
      ap.classList.remove("is-active-stroke");
      if (idx < clamped) {
        ap.style.strokeDashoffset = "0";
        ap.classList.add("is-drawn");
      } else {
        ap.style.strokeDashoffset = String(len);
        ap.classList.remove("is-drawn");
      }
    });
    strokePlayer.numbers.forEach((nt, idx) => {
      nt.classList.toggle("is-visible", strokePlayer.showNumbers && idx < clamped);
      nt.classList.remove("is-active-num");
    });
    if (strokePlayer.dotEl) strokePlayer.dotEl.style.opacity = "0";
    updateStrokeStepLabel();
  }

  function syncStrokeNumbersVisibility() {
    const btn = $("#kanji-svg-numbers");
    if (btn) {
      btn.classList.toggle("is-active", strokePlayer.showNumbers);
      btn.setAttribute("aria-pressed", String(strokePlayer.showNumbers));
    }
    strokePlayer.numbers.forEach((nt, idx) => {
      nt.classList.toggle("is-visible", strokePlayer.showNumbers && idx < strokePlayer.currentStroke);
    });
  }

  function replayStrokeAnimation() {
    stopStrokeAnimation();
    if (!strokePlayer.paths.length) return;
    applyStaticStrokeCount(0);
    strokePlayer.playing = true;
    syncStrokePlayButton();
    animateNextStroke(0);
  }

  function toggleStrokePlayPause() {
    if (!strokePlayer.paths.length) return;
    if (strokePlayer.playing) {
      stopStrokeAnimation();
      return;
    }
    if (strokePlayer.currentStroke >= strokePlayer.paths.length) {
      replayStrokeAnimation();
      return;
    }
    strokePlayer.playing = true;
    syncStrokePlayButton();
    animateNextStroke(strokePlayer.currentStroke);
  }

  function stepStroke(delta) {
    if (!strokePlayer.paths.length) return;
    stopStrokeAnimation();
    const target = Math.max(0, Math.min(strokePlayer.paths.length, strokePlayer.currentStroke + delta));
    applyStaticStrokeCount(target);
  }

  function animateNextStroke(index) {
    if (!strokePlayer.playing) return;
    if (index >= strokePlayer.paths.length) {
      strokePlayer.currentStroke = strokePlayer.paths.length;
      if (strokePlayer.dotEl) strokePlayer.dotEl.style.opacity = "0";
      strokePlayer.numbers.forEach((n) => n.classList.remove("is-active-num"));
      strokePlayer.paths.forEach((p) => p.classList.remove("is-active-stroke"));
      strokePlayer.playing = false;
      syncStrokePlayButton();
      updateStrokeStepLabel();
      return;
    }

    const ap = strokePlayer.paths[index];
    const len = Number(ap.dataset.len) || 100;
    const baseMs = Math.max(260, Math.min(820, len * 6.5));
    const duration = baseMs / (strokePlayer.speed || 1);

    strokePlayer.currentStroke = index + 1;
    updateStrokeStepLabel();
    ap.classList.add("is-active-stroke", "is-drawn");

    strokePlayer.numbers.forEach((n, idx) => {
      n.classList.toggle("is-active-num", strokePlayer.showNumbers && idx === index);
      if (strokePlayer.showNumbers && idx <= index) n.classList.add("is-visible");
    });

    const startedAt = performance.now();
    const tick = (now) => {
      if (!strokePlayer.playing) return;
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - t, 2.2);
      ap.style.strokeDashoffset = String(len * (1 - eased));

      if (strokePlayer.dotEl) {
        try {
          const pt = ap.getPointAtLength(len * eased);
          strokePlayer.dotEl.setAttribute("cx", pt.x.toFixed(1));
          strokePlayer.dotEl.setAttribute("cy", pt.y.toFixed(1));
          strokePlayer.dotEl.style.opacity = "1";
        } catch {
          strokePlayer.dotEl.style.opacity = "0";
        }
      }

      if (t < 1) {
        strokePlayer.rafId = requestAnimationFrame(tick);
      } else {
        ap.style.strokeDashoffset = "0";
        ap.classList.remove("is-active-stroke");
        if (strokePlayer.numbers[index]) strokePlayer.numbers[index].classList.remove("is-active-num");
        const gapMs = Math.round(170 / (strokePlayer.speed || 1));
        strokePlayer.pauseTimerId = setTimeout(() => animateNextStroke(index + 1), gapMs);
      }
    };
    strokePlayer.rafId = requestAnimationFrame(tick);
  }

  /* ----- Trace Practice Overlay inside Kanji Detail Modal ----- */
  function bindPracticeCanvas() {
    const canvas = $("#kanji-practice-canvas");
    if (!canvas || practicePad.bound) return;
    practicePad.bound = true;
    practicePad.canvas = canvas;
    practicePad.ctx = canvas.getContext("2d");

    const posOf = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (!practicePad.active) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      practicePad.drawing = true;
      practicePad.pointerId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const pt = posOf(e);
      const ctx = practicePad.ctx;
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      ctx.strokeStyle = isDark ? "#93c5fd" : "#1e3a5f";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
      ctx.stroke();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!practicePad.drawing || e.pointerId !== practicePad.pointerId) return;
      e.preventDefault();
      const pt = posOf(e);
      practicePad.ctx.lineTo(pt.x, pt.y);
      practicePad.ctx.stroke();
    });

    const stop = (e) => {
      if (!practicePad.drawing || e.pointerId !== practicePad.pointerId) return;
      practicePad.drawing = false;
      practicePad.strokesDrawn++;
      const claimBtn = $("#kanji-practice-claim");
      if (claimBtn) claimBtn.disabled = practicePad.strokesDrawn < 1;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointercancel", stop);
  }

  async function claimKanjiPracticeReward() {
    if (!state.authenticated || !kanjiState.detailChar) return;
    const btn = $("#kanji-practice-claim");
    await withButtonLoading(btn, "Đang cộng điểm…", async () => {
      try {
        const res = await api("/api/kanji/practice-reward", {
          method: "POST",
          body: JSON.stringify({
            kanji: kanjiState.detailChar,
            strokesDrawn: Math.max(1, practicePad.strokesDrawn)
          })
        });
        if (Number(res?.pointsEarned) > 0) {
          if (typeof res.pointsBalance === "number") {
            if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(res.pointsBalance);
            if ($("#home-points-balance")) $("#home-points-balance").textContent = String(res.pointsBalance);
            if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = String(res.pointsBalance);
          }
          window.markRewardsDirty?.();
          window.refreshDashboardStats?.({ triggerCelebration: true });
          toast(`🪙 +${res.pointsEarned} xu · ${res.breakdown || "Hoàn thành tập viết Kanji!"} (còn ${res.remainingToday} lượt/ngày)`, "reward", 3600);
        } else {
          toast(res?.breakdown || "Bạn đã nhận điểm tập viết chữ này hôm nay.", "info", 3000);
        }
      } catch (error) {
        toast(error.message || "Không thể cộng điểm luyện viết.", "error");
      }
    });
  }

  function setPracticeMode(enabled) {
    bindPracticeCanvas();
    practicePad.active = Boolean(enabled);
    const canvas = $("#kanji-practice-canvas");
    const toggleBtn = $("#kanji-practice-toggle");
    const clearBtn = $("#kanji-practice-clear");
    const claimBtn = $("#kanji-practice-claim");
    const wrap = $("#kanji-stroke-canvas-wrap");
    if (canvas) canvas.hidden = !practicePad.active;
    if (clearBtn) clearBtn.hidden = !practicePad.active;
    if (claimBtn) {
      claimBtn.hidden = !practicePad.active;
      claimBtn.disabled = practicePad.strokesDrawn < 1;
    }
    if (wrap) wrap.classList.toggle("is-practicing", practicePad.active);
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-active", practicePad.active);
      toggleBtn.setAttribute("aria-pressed", String(practicePad.active));
      toggleBtn.textContent = practicePad.active ? "✓ Đang tập viết (tắt)" : "✍ Tập viết thử trên khung";
    }
    if (practicePad.active) {
      stopStrokeAnimation();
      applyStaticStrokeCount(0);
    }
  }

  function clearPracticeCanvas() {
    practicePad.strokesDrawn = 0;
    const claimBtn = $("#kanji-practice-claim");
    if (claimBtn) claimBtn.disabled = true;
    if (practicePad.ctx && practicePad.canvas) {
      practicePad.ctx.clearRect(0, 0, practicePad.canvas.width, practicePad.canvas.height);
    }
  }

  /* =====================================================================
     MAZII-STYLE HANDWRITING RECOGNITION PAD (PC MOUSE + IPAD / MOBILE TOUCH)
     ===================================================================== */
  function bindHandwritingPad() {
    const canvas = $("#kanji-draw-canvas");
    if (!canvas || drawPad.bound) return;
    drawPad.bound = true;
    drawPad.canvas = canvas;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = drawPad.logicalSize;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    drawPad.ctx = ctx;

    const getPoint = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(size, ((e.clientX - rect.left) / rect.width) * size)),
        y: Math.max(0, Math.min(size, ((e.clientY - rect.top) / rect.height) * size))
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      drawPad.drawing = true;
      drawPad.pointerId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (!drawPad.strokes.length) drawPad.startedAt = performance.now();

      const pt = getPoint(e);
      const t = Math.max(0, Math.round(performance.now() - drawPad.startedAt));
      drawPad.currentStroke = { xs: [pt.x], ys: [pt.y], ts: [t] };
      drawPad.strokes.push(drawPad.currentStroke);
      redrawHandwritingCanvas();
      updateDrawPadControls();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawPad.drawing || e.pointerId !== drawPad.pointerId || !drawPad.currentStroke) return;
      e.preventDefault();
      const pt = getPoint(e);
      const st = drawPad.currentStroke;
      const lastX = st.xs[st.xs.length - 1];
      const lastY = st.ys[st.ys.length - 1];
      if (Math.hypot(pt.x - lastX, pt.y - lastY) < 2.2) return;
      st.xs.push(pt.x);
      st.ys.push(pt.y);
      st.ts.push(Math.max(0, Math.round(performance.now() - drawPad.startedAt)));
      redrawHandwritingCanvas();
    });

    const finishStroke = (e) => {
      if (!drawPad.drawing || e.pointerId !== drawPad.pointerId) return;
      drawPad.drawing = false;
      drawPad.currentStroke = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      scheduleHandwritingRecognize();
    };

    canvas.addEventListener("pointerup", finishStroke);
    canvas.addEventListener("pointercancel", finishStroke);
  }

  function redrawHandwritingCanvas() {
    const ctx = drawPad.ctx;
    if (!ctx) return;
    const size = drawPad.logicalSize;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const drawColor = isDark ? "#f8fafc" : "#171c26";
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = drawColor;
    ctx.fillStyle = drawColor;
    ctx.lineWidth = 6.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const st of drawPad.strokes) {
      if (!st.xs.length) continue;
      if (st.xs.length === 1) {
        ctx.beginPath();
        ctx.arc(st.xs[0], st.ys[0], 3.2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(st.xs[0], st.ys[0]);
      for (let i = 1; i < st.xs.length - 1; i++) {
        const midX = (st.xs[i] + st.xs[i + 1]) / 2;
        const midY = (st.ys[i] + st.ys[i + 1]) / 2;
        ctx.quadraticCurveTo(st.xs[i], st.ys[i], midX, midY);
      }
      const last = st.xs.length - 1;
      ctx.lineTo(st.xs[last], st.ys[last]);
      ctx.stroke();
    }
  }

  function updateDrawPadControls() {
    const count = drawPad.strokes.length;
    if ($("#kanji-draw-undo")) $("#kanji-draw-undo").disabled = count === 0;
    if ($("#kanji-draw-stroke-count")) $("#kanji-draw-stroke-count").textContent = `${count} nét`;
  }

  function clearHandwritingPad() {
    clearTimeout(drawPad.recognizeTimer);
    drawPad.recognizeSeq++;
    drawPad.strokes = [];
    drawPad.currentStroke = null;
    redrawHandwritingCanvas();
    updateDrawPadControls();
    const list = $("#kanji-draw-candidates");
    if (list) list.innerHTML = `<p class="kanji-draw-empty">Hãy vẽ chữ Kanji vào ô bên trái để nhận diện tức thì…</p>`;
    if ($("#kanji-draw-engine-pill")) $("#kanji-draw-engine-pill").textContent = "Sẵn sàng";
  }

  function undoHandwritingStroke() {
    if (!drawPad.strokes.length) return;
    drawPad.strokes.pop();
    redrawHandwritingCanvas();
    updateDrawPadControls();
    if (!drawPad.strokes.length) clearHandwritingPad();
    else scheduleHandwritingRecognize();
  }

  window.addEventListener("kotoba:theme-change", () => {
    redrawHandwritingCanvas();
  });

  function scheduleHandwritingRecognize() {
    clearTimeout(drawPad.recognizeTimer);
    drawPad.recognizeTimer = setTimeout(runHandwritingRecognize, 180);
  }

  function loadExternalScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Không tải được thư viện KanjiCanvas offline."));
      document.head.appendChild(s);
    });
  }

  async function ensureOfflineKanjiCanvasLoaded() {
    if (window.KanjiCanvas && Array.isArray(window.KanjiCanvas.refPatterns) && window.KanjiCanvas.refPatterns.length) {
      return true;
    }
    if (!kanjiState.offlineEnginePromise) {
      kanjiState.offlineEnginePromise = (async () => {
        await loadExternalScriptOnce(KANJICANVAS_SCRIPT_URL);
        await loadExternalScriptOnce(KANJICANVAS_PATTERNS_URL);
        return Boolean(window.KanjiCanvas);
      })().catch(() => {
        kanjiState.offlineEnginePromise = null;
        return false;
      });
    }
    return kanjiState.offlineEnginePromise;
  }

  async function recognizeWithOfflineKanjiCanvas(strokes) {
    const ok = await ensureOfflineKanjiCanvasLoaded();
    if (!ok || !window.KanjiCanvas || typeof window.KanjiCanvas.recognize !== "function") return [];
    try {
      const id = "kanji-draw-canvas";
      const patterns = strokes.map((st) => st.xs.map((x, idx) => [x, st.ys[idx]]));
      window.KanjiCanvas[`recordedPattern_${id}`] = patterns;
      const raw = window.KanjiCanvas.recognize(id);
      const chars = String(raw || "").trim().split(/\s+/).filter(Boolean);
      return chars.slice(0, 12).map((ch) => {
        const cat = kanjiState.byChar.get(ch);
        return { kanji: ch, hanViet: cat?.hv || "", level: cat?.lv || 0, inCatalog: Boolean(cat) };
      });
    } catch {
      return [];
    }
  }

  async function runHandwritingRecognize() {
    if (!drawPad.strokes.length) return;
    const seq = ++drawPad.recognizeSeq;
    const pill = $("#kanji-draw-engine-pill");
    if (pill) pill.textContent = "Đang nhận diện…";

    const strokesPayload = drawPad.strokes.map((st) => [st.xs, st.ys, st.ts]);
    let candidates = [];
    let engineLabel = "Google IME (Mazii)";

    try {
      const res = await api("/api/kanji/recognize", {
        method: "POST",
        background: true,
        body: JSON.stringify({
          width: drawPad.logicalSize,
          height: drawPad.logicalSize,
          strokes: strokesPayload
        })
      });
      if (seq !== drawPad.recognizeSeq) return;
      if (Array.isArray(res?.candidates) && res.candidates.length) candidates = res.candidates;
    } catch { /* fallback */ }

    if (seq !== drawPad.recognizeSeq) return;

    if (!candidates.length) {
      if (pill) pill.textContent = "Đang tải KanjiCanvas…";
      candidates = await recognizeWithOfflineKanjiCanvas(drawPad.strokes);
      if (seq !== drawPad.recognizeSeq) return;
      engineLabel = candidates.length ? "KanjiCanvas (Offline)" : "Chưa khớp";
    }

    if (pill) pill.textContent = engineLabel;
    renderDrawCandidates(candidates);
  }

  function renderDrawCandidates(candidates) {
    const list = $("#kanji-draw-candidates");
    if (!list) return;
    if (!candidates.length) {
      list.innerHTML = `<p class="kanji-draw-empty">Chưa nhận diện được chữ khớp. Hãy vẽ rõ nét hơn hoặc thử xóa vẽ lại.</p>`;
      return;
    }
    list.innerHTML = candidates.map((c) => {
      const ch = c.kanji;
      const local = kanjiState.byChar.get(ch);
      const hv = c.hanViet || local?.hv || "";
      const lv = Number(c.level || local?.lv || 0);
      return `
        <button type="button" class="kanji-cand-chip ${lv ? `is-n${lv}` : ""}" data-pick-drawn-kanji="${escapeHtml(ch)}" role="listitem">
          <strong lang="ja">${escapeHtml(ch)}</strong>
          <span>${escapeHtml(hv || "Xem")}</span>
          ${lv ? `<small>N${lv}</small>` : ""}
        </button>
      `;
    }).join("");
  }

  function toggleHandwritingPanel(forceState) {
    const panel = $("#kanji-draw-panel");
    const btn = $("#kanji-draw-toggle");
    if (!panel || !btn) return;
    const nextOpen = typeof forceState === "boolean" ? forceState : panel.hidden;
    panel.hidden = !nextOpen;
    btn.classList.toggle("is-active", nextOpen);
    btn.setAttribute("aria-expanded", String(nextOpen));
    if (nextOpen) bindHandwritingPad();
  }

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
          renderCustomKanjiPicker();
        }, 80);
      });
    }

    $("#kt-picker-level")?.addEventListener("change", (e) => {
      kanjiTest.pickerLevel = e.target.value || "5";
      renderCustomKanjiPicker();
    });

    $("#kt-custom-count")?.addEventListener("input", (e) => {
      const val = Math.max(1, Math.min(50, Number(e.target.value) || 10));
      kanjiTest.questionCount = val;
      renderKanjiTestSetup();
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
        flushKanjiFlashcardProgressKeepalive();
        const nextLevel = levelBtn.dataset.kanjiLevel || "all";
        kanjiState.level = nextLevel;
        kanjiState.levelManuallyChosen = true;
        const nextKey = getKanjiFcKey(nextLevel);
        kanjiFcProgress.decidedInSession.delete(nextKey);
        kanjiFcProgress.autoRestoredKeys.delete(nextKey);
        applyKanjiFilters({ resetPage: true, resetFc: true });
        return;
      }

      const mFilterBtn = event.target.closest("[data-kanji-mfilter]");
      if (mFilterBtn) {
        kanjiState.masteryFilter = mFilterBtn.dataset.kanjiMfilter || "all";
        const kKey = getKanjiFcKey(kanjiState.level);
        kanjiFcProgress.decidedInSession.add(kKey);
        kanjiFcProgress.autoRestoredKeys.add(kKey);
        applyKanjiFilters({ resetPage: true, resetFc: true });
        if (kanjiState.mode === "flashcard") scheduleSaveKanjiFlashcardProgress({ immediate: true });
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
          openKanjiDetail(ch);
        }
        return;
      }

      const directOpen = event.target.closest("[data-open-kanji-direct]");
      if (directOpen) {
        openKanjiDetail(directOpen.dataset.openKanjiDirect);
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
        if (kanjiTest.phase === "result") renderKanjiTestResults();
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
          openKanjiDetail(ch);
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
        saveCompoundToVocabBook(Number(saveCompBtn.dataset.saveCompoundIdx), saveCompBtn);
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

      if (event.target.closest("#kanji-draw-toggle")) { toggleHandwritingPanel(); return; }
      if (event.target.closest("#kanji-draw-clear")) { clearHandwritingPad(); return; }
      if (event.target.closest("#kanji-draw-undo")) { undoHandwritingStroke(); return; }

      // Kanji Flashcard swipe & nav buttons
      const swipeBtn = event.target.closest("[data-kanji-swipe]");
      if (swipeBtn) {
        commitKanjiFlashcardSwipe(swipeBtn.dataset.kanjiSwipe);
        return;
      }
      if (event.target.closest("#kanji-fc-undo")) { undoLastKanjiSwipe(); return; }
      if (event.target.closest("#kanji-fc-resume-continue-btn")) { resumeKanjiFlashcardFromSavedProgress(); return; }
      if (event.target.closest("#kanji-fc-resume-restart-btn")) { restartKanjiFlashcardFromBeginning(); return; }
      if (event.target.closest("#kanji-fc-review-weak")) { startKanjiWeakRound(); return; }
      if (event.target.closest("#kanji-fc-restart-round")) { restartKanjiFlashcardRound(); return; }
      if (event.target.closest("#kanji-fc-go-test-mastered")) {
        kanjiTest.source = "mastered";
        kanjiTest.sourceManuallyChosen = true;
        kanjiTest.phase = "setup";
        setKanjiMode("test");
        return;
      }
      if (event.target.closest("#kanji-fc-speak-front") || event.target.closest("#kanji-fc-speak-back")) {
        event.stopPropagation();
        const item = currentFlashcardItem();
        if (item) speakKanjiReading(item.kun[0] || item.on[0] || item.k);
        return;
      }
      if (event.target.closest("#kanji-fc-detail-inline") || event.target.closest("#kanji-fc-open-detail")) {
        event.stopPropagation();
        const item = currentFlashcardItem();
        if (item) openKanjiDetail(item.k);
        return;
      }
      if (event.target.closest("#kanji-fc-flip")) {
        $("#kanji-fc-card")?.classList.toggle("is-flipped");
        return;
      }
      if (event.target.closest("#kanji-fc-prev")) { moveKanjiFlashcard(-1); return; }
      if (event.target.closest("#kanji-fc-next")) { moveKanjiFlashcard(1); return; }
      if (event.target.closest("#kanji-fc-shuffle")) { shuffleKanjiFlashcards(); return; }

      // Kanji Test Setup & Runner clicks
      const ktSrcBtn = event.target.closest("[data-kt-source]");
      if (ktSrcBtn) {
        kanjiTest.source = ktSrcBtn.dataset.ktSource || "level";
        kanjiTest.sourceManuallyChosen = true;
        renderKanjiTestSetup();
        return;
      }
      const ktLvBtn = event.target.closest("[data-kt-level]");
      if (ktLvBtn) {
        kanjiTest.level = ktLvBtn.dataset.ktLevel || "5";
        renderKanjiTestSetup();
        return;
      }
      const ktCntBtn = event.target.closest("[data-kt-count]");
      if (ktCntBtn) {
        kanjiTest.questionCount = Number(ktCntBtn.dataset.ktCount) || 10;
        renderKanjiTestSetup();
        return;
      }
      const ktTimeBtn = event.target.closest("[data-kt-time]");
      if (ktTimeBtn) {
        kanjiTest.timePerQuestion = Number(ktTimeBtn.dataset.ktTime) || 0;
        renderKanjiTestSetup();
        return;
      }
      const ktReadBtn = event.target.closest("[data-kt-reading]");
      if (ktReadBtn) {
        kanjiTest.readingScope = ktReadBtn.dataset.ktReading || "mixed";
        renderKanjiTestSetup();
        return;
      }
      const ktGenBtn = event.target.closest("[data-kt-gen]");
      if (ktGenBtn) {
        kanjiTest.generationMode = ktGenBtn.dataset.ktGen === "ai" ? "ai" : "bank";
        renderKanjiTestSetup();
        return;
      }
      const ktToggleChar = event.target.closest("[data-kt-toggle-char]");
      if (ktToggleChar) {
        const ch = ktToggleChar.dataset.ktToggleChar;
        if (kanjiTest.customSet.has(ch)) kanjiTest.customSet.delete(ch);
        else kanjiTest.customSet.add(ch);
        renderKanjiTestSetup();
        return;
      }
      if (event.target.closest("#kt-picker-quick-10")) {
        const pool = kanjiState.catalog.filter((item) =>
          kanjiTest.pickerLevel === "all" || String(item.lv) === String(kanjiTest.pickerLevel)
        );
        shuffled(pool).slice(0, 10).forEach((item) => kanjiTest.customSet.add(item.k));
        renderKanjiTestSetup();
        return;
      }
      if (event.target.closest("#kt-picker-clear")) {
        kanjiTest.customSet.clear();
        renderKanjiTestSetup();
        return;
      }
      if (event.target.closest("#kanji-test-start-btn")) {
        startKanjiTest();
        return;
      }
      const ktOptBtn = event.target.closest("[data-kt-option]");
      if (ktOptBtn && !ktOptBtn.disabled) {
        answerKanjiQuestion(Number(ktOptBtn.dataset.ktOption), false);
        return;
      }
      if (event.target.closest("#kt-next-btn")) {
        advanceKanjiQuestion();
        return;
      }
      if (event.target.closest("#kt-quit-btn")) {
        stopKanjiTestTimer();
        kanjiTest.phase = "setup";
        renderKanjiTestPanel();
        return;
      }
      if (event.target.closest("#kt-feedback-speak")) {
        const q = currentTestQuestion();
        if (q?.sentence) speakKanjiReading(q.sentence);
        return;
      }
      if (event.target.closest("#kt-feedback-detail")) {
        const q = currentTestQuestion();
        if (q?.kanji) openKanjiDetail(q.kanji);
        return;
      }
      if (event.target.closest("#kt-retest-wrong-btn")) {
        const wrong = [...new Set(kanjiTest.firstRoundLog.filter((x) => !x.correct).map((x) => x.question.kanji))];
        if (wrong.length) {
          startKanjiTest({
            source: "custom",
            kanjiList: wrong,
            questionCount: Math.max(wrong.length, Math.min(10, wrong.length * 2))
          });
        }
        return;
      }
      if (event.target.closest("#kt-new-same-btn")) {
        startKanjiTest();
        return;
      }
      if (event.target.closest("#kt-back-setup-btn")) {
        kanjiTest.phase = "setup";
        renderKanjiTestPanel();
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
        else if (kanjiState.mode === "flashcard") renderKanjiFlashcard();
        else if (kanjiTest.phase === "result") renderKanjiTestResults();
        toast(next ? `✓ Đã đánh dấu thuộc “${kanjiState.detailChar}” (tô xanh trên lưới).` : `Đã chuyển “${kanjiState.detailChar}” về Chưa thuộc.`, "info", 2000);
        return;
      }
      if (event.target.closest("#kanji-detail-close")) {
        closeKanjiDetail();
        return;
      }
      if (event.target.closest("#kanji-detail-prev")) { navigateKanjiDetail(-1); return; }
      if (event.target.closest("#kanji-detail-next")) { navigateKanjiDetail(1); return; }
      if (event.target.closest("#kanji-detail-speak")) {
        const d = kanjiState.detailCache.get(kanjiState.detailChar);
        const local = kanjiState.byChar.get(kanjiState.detailChar);
        const target = d?.kunyomi?.[0] || d?.onyomi?.[0] || local?.kun?.[0] || local?.on?.[0] || kanjiState.detailChar;
        speakKanjiReading(target);
        return;
      }
      if (event.target.closest("#kanji-svg-play")) { toggleStrokePlayPause(); return; }
      if (event.target.closest("#kanji-svg-replay")) { setPracticeMode(false); replayStrokeAnimation(); return; }
      if (event.target.closest("#kanji-svg-prev")) { setPracticeMode(false); stepStroke(-1); return; }
      if (event.target.closest("#kanji-svg-next")) { setPracticeMode(false); stepStroke(1); return; }
      if (event.target.closest("#kanji-svg-speed")) {
        const speeds = [0.5, 1, 1.5];
        const next = speeds[(speeds.indexOf(strokePlayer.speed) + 1) % speeds.length];
        strokePlayer.speed = next;
        if ($("#kanji-svg-speed")) $("#kanji-svg-speed").textContent = `${next}× Tốc độ`;
        return;
      }
      if (event.target.closest("#kanji-svg-numbers")) {
        strokePlayer.showNumbers = !strokePlayer.showNumbers;
        syncStrokeNumbersVisibility();
        return;
      }
      if (event.target.closest("#kanji-practice-toggle")) { setPracticeMode(!practicePad.active); return; }
      if (event.target.closest("#kanji-practice-clear")) { clearPracticeCanvas(); return; }
      if (event.target.closest("#kanji-practice-claim")) { claimKanjiPracticeReward(); return; }
    });

    window.addEventListener("pagehide", flushKanjiFlashcardProgressKeepalive);
    window.addEventListener("beforeunload", flushKanjiFlashcardProgressKeepalive);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushKanjiFlashcardProgressKeepalive();
    });

    // Speculative hover / keyboard-focus prefetch on Kanji cards (makes click -> modal 0ms!)
    const scheduleCardPrefetch = (target) => {
      const card = target?.closest?.("[data-open-kanji], [data-open-kanji-direct]");
      if (!card) return;
      const ch = card.dataset.openKanji || card.dataset.openKanjiDirect;
      if (!ch) return;
      clearTimeout(_kanjiHoverPrefetchTimer);
      _kanjiHoverPrefetchTimer = setTimeout(() => prefetchKanjiAssets(ch), 90);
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
        if (event.key === "Escape") closeKanjiDetail();
        else if (event.key === "ArrowLeft") { event.preventDefault(); navigateKanjiDetail(-1); }
        else if (event.key === "ArrowRight") { event.preventDefault(); navigateKanjiDetail(1); }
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
          const q = currentTestQuestion();
          if (q && idx < (q.options || []).length) {
            event.preventDefault();
            answerKanjiQuestion(idx, false);
          }
        } else if (kanjiTest.answered && (event.key === "Enter" || event.key === " " || event.code === "Space")) {
          event.preventDefault();
          advanceKanjiQuestion();
        }
        return;
      }

      // Kanji Flashcard Quizlet-style swipe shortcuts
      if (kanjiState.mode === "flashcard") {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          commitKanjiFlashcardSwipe("UNLEARNED");
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          commitKanjiFlashcardSwipe("MASTERED");
        } else if (event.key === " " || event.code === "Space" || event.key === "ArrowUp") {
          event.preventDefault();
          $("#kanji-fc-card")?.classList.toggle("is-flipped");
        } else if (event.key === "z" || event.key === "Z" || event.key === "Backspace") {
          if (kanjiFc.history.length) {
            event.preventDefault();
            undoLastKanjiSwipe();
          }
        } else if (event.key === "Enter") {
          const item = currentFlashcardItem();
          if (item) {
            event.preventDefault();
            openKanjiDetail(item.k);
          }
        }
      }
    });
  }

  window.loadKanjiWorkspace = loadKanjiWorkspace;
  window.preloadKanjiCatalog = preloadKanjiCatalog;
  window.preloadKanjiWorkspace = preloadKanjiWorkspace;
  window.bindKanjiEvents = bindKanjiEvents;
  window.openKanjiDetail = openKanjiDetail;
  window.resetKanjiMasteryUi = resetKanjiMasteryUi;
  window.flushKanjiFlashcardProgressKeepalive = flushKanjiFlashcardProgressKeepalive;
  window.flushKanjiFlashcardProgressBeforeLogout = flushKanjiFlashcardProgressBeforeLogout;
})();
