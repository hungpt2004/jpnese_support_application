/* =====================================================================
   KOTOBA KANJI FLASHCARD & CONTEXTUAL TEST ENGINE
   ===================================================================== */
(function () {
  "use strict";
  const K = window.__kotobaKanjiCtx;
  const {
    kanjiState, kanjiFc, kanjiFcProgress, kanjiTest,
    KANJI_FC_STORAGE_PREFIX, KANJI_FC_LAST_LEVEL_PREFIX,
    foldVietnamese, kataToHira, romajiToHira,
    isKanjiMastered, persistKanjiMastery, updateLevelCountBadges,
    renderKanjiWorkspace, renderKanjiGrid, speakKanjiReading, renderReadingChips
  } = K;

  function getKanjiFcIdentity() {
    return window.kotobaCurrentUserIdentity?.() || "guest";
  }

  function getKanjiFcKey(level = kanjiState.level) {
    return `__KANJI__:${String(level || "all").trim().toLowerCase()}`;
  }

  function readLocalKanjiFcProgressMap() {
    const readBy = (id) => {
      const parsed = window.kotobaReadJsonStorage?.(`${KANJI_FC_STORAGE_PREFIX}${id}`, {});
      return parsed && typeof parsed === "object" ? parsed : {};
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
    window.kotobaWriteJsonStorage?.(`${KANJI_FC_STORAGE_PREFIX}${getKanjiFcIdentity()}`, map || {});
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
    if (!card || typeof window.kotobaBindSwipeCard !== "function") return;
    window.kotobaBindSwipeCard({
      card,
      swipeState: kanjiFc,
      getStampEl: () => $("#kanji-fc-stamp"),
      getNextCardEl: () => $("#kanji-fc-next-card"),
      canStart: () => getActiveKanjiFcOrder().length > 0,
      onTapFlip: () => card.classList.toggle("is-flipped"),
      onCommitSwipe: (intent) => commitKanjiFlashcardSwipe(intent)
    });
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
      const runSwap = () => {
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
      };
      if (typeof window.kotobaPreserveScrollAround === "function") {
        window.kotobaPreserveScrollAround($("#kanji-fc-stage"), runSwap, {
          containerEl: $("#kanji-fc-panel"),
          fallbackFocusEl: card
        });
      } else {
        runSwap();
      }
      kanjiFc.animating = false;
    }, 260);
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
    if (typeof window.kotobaPreserveScrollAround === "function") {
      return window.kotobaPreserveScrollAround(
        $("#kanji-fc-stage"),
        () => renderKanjiFlashcardDom(),
        { containerEl: $("#kanji-fc-panel"), fallbackFocusEl: $("#kanji-fc-card") }
      );
    }
    return renderKanjiFlashcardDom();
  }

  function renderKanjiFlashcardDom() {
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

    const autoMasteredDuringTest = kanjiTest.source === "level" && kanjiTest.round === "initial" && correct;
    let newlyAutoMastered = false;
    if (autoMasteredDuringTest) {
      newlyAutoMastered = !kanjiState.masteredSet.has(q.kanji);
      kanjiState.masteredSet.add(q.kanji);
      updateLevelCountBadges();
      if (kanjiState.mode === "grid") renderKanjiGrid();
      if (newlyAutoMastered && state.authenticated) {
        api("/api/kanji/mastery", {
          method: "POST",
          background: true,
          body: JSON.stringify({ kanji: q.kanji, status: "MASTERED", skipReward: true })
        }).catch(() => {});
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
        const autoTag = autoMasteredDuringTest
          ? `<span class="kt-fb-chip is-auto-mastered">${newlyAutoMastered ? "✓ Tự đánh dấu Đã thuộc" : "✓ Đã thuộc"}</span>`
          : "";
        row.innerHTML = `
          ${autoTag}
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
      autoPromoteCorrect: kanjiTest.source === "level",
      results: log.map((x) => ({ kanji: x.question.kanji, correct: x.correct }))
    };

    try {
      const submitted = await api("/api/kanji/test/submit", {
        method: "POST",
        background: true,
        body: JSON.stringify(payload)
      });
      kanjiTest.lastSubmitResponse = submitted;
      if (Array.isArray(submitted?.promotedKanji) && submitted.promotedKanji.length) {
        submitted.promotedKanji.forEach((ch) => kanjiState.masteredSet.add(ch));
        updateLevelCountBadges();
      }
      if (Array.isArray(submitted?.demotedKanji) && submitted.demotedKanji.length) {
        submitted.demotedKanji.forEach((ch) => kanjiState.masteredSet.delete(ch));
        updateLevelCountBadges();
      }
      if (typeof submitted?.pointsBalance === "number") {
        window.kotobaSyncPointsBalance?.(submitted.pointsBalance);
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


  Object.assign(K, {
    getKanjiFcKey,
    mergeKanjiFlashcardProgress,
    flushKanjiFlashcardProgressKeepalive,
    flushKanjiFlashcardProgressBeforeLogout,
    renderKanjiFlashcard,
    renderKanjiTestPanel,
    renderKanjiTestSetup,
    renderKanjiTestResults,
    renderCustomKanjiPicker,
    currentFlashcardItem,
    commitKanjiFlashcardSwipe,
    moveKanjiFlashcard,
    undoLastKanjiSwipe,
    startKanjiWeakRound,
    restartKanjiFlashcardRound,
    resumeKanjiFlashcardFromSavedProgress,
    restartKanjiFlashcardFromBeginning,
    shuffleKanjiFlashcards,
    scheduleSaveKanjiFlashcardProgress,
    startKanjiTest,
    answerKanjiQuestion,
    advanceKanjiQuestion,
    stopKanjiTestTimer,
    currentTestQuestion,
    saveLastKanjiFcLevel,
    clearKanjiFlashcardProgress
  });
  window.flushKanjiFlashcardProgressKeepalive = flushKanjiFlashcardProgressKeepalive;
  window.flushKanjiFlashcardProgressBeforeLogout = flushKanjiFlashcardProgressBeforeLogout;
})();
