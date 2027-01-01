/* =====================================================================
   KOTOBA VOCABULARY FLASHCARDS, PROGRESS SYNC, CHECKPOINT & CARD MODALS
   ===================================================================== */

/* =====================================================================
   QUIZLET-STYLE 3D SWIPE FLASHCARD ENGINE (GPU TRANSFORM + OPTIMISTIC SYNC)
   Right = MASTERED (Thuộc) | Left = UNLEARNED (Chưa thuộc) | Down = PARTIAL (Sơ sơ)
   ===================================================================== */
const fcSwipe = {
  boundEl: null,
  bookKey: null,
  filterMode: "all",
  orderIds: [],
  shuffledActive: false,
  roundFilterWeak: false,
  roundCompleted: false,
  history: [], // { entryId, prevIndex, prevStatus, newStatus }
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

/* =====================================================================
   FLASHCARD PROGRESS PERSISTENCE (DB + LOCALSTORAGE MIRROR FOR RESUME)
   ===================================================================== */
const FC_PROGRESS_STORAGE_PREFIX = "kotoba_fc_progress_v1:";

const fcProgress = {
  byBook: {},
  decidedInSession: new Set(),
  autoRestoredBooks: new Set(),
  saveTimerId: null,
  pendingPayload: null,
  loadedFromServer: false
};

function getFcBookKey() {
  if (window.kotobaVocabTextbooks?.isTextbookActive?.()) {
    return window.kotobaVocabTextbooks.getActiveDeckKey() || "__TB_NONE__";
  }
  return (state.studyBook || "").trim() || "__ALL__";
}

function getFcLocalStorageKey(customIdentity = null) {
  const identity = String(customIdentity || state.email || state.name || "guest").trim().toLowerCase() || "guest";
  return `${FC_PROGRESS_STORAGE_PREFIX}${identity}`;
}

function readLocalFcProgressMap() {
  const readByKey = (storageKey) => {
    const parsed = window.kotobaReadJsonStorage?.(storageKey, {});
    return parsed && typeof parsed === "object" ? parsed : {};
  };
  const primary = readByKey(getFcLocalStorageKey());
  // Backward-compatibility merge if an older session saved under displayName before /api/session included email
  if (state.email && state.name && state.email.trim().toLowerCase() !== state.name.trim().toLowerCase()) {
    const legacy = readByKey(getFcLocalStorageKey(state.name));
    Object.keys(legacy).forEach((k) => {
      if (!primary[k] || parseProgressTs(legacy[k]?.updatedAt) > parseProgressTs(primary[k]?.updatedAt)) {
        primary[k] = legacy[k];
      }
    });
  }
  return primary;
}

function writeLocalFcProgressMap(map) {
  window.kotobaWriteJsonStorage?.(getFcLocalStorageKey(), map || {});
}

function parseProgressTs(value) {
  if (!value) return 0;
  const ts = Date.parse(value);
  return Number.isNaN(ts) ? 0 : ts;
}

function normalizeSavedProgressRecord(bookKey, raw) {
  if (!raw || typeof raw !== "object") return null;
  const key = (raw.bookKey || bookKey || "").trim() || "__ALL__";
  const currentIndex = Math.max(0, Number(raw.currentIndex) || 0);
  const totalCards = Math.max(0, Number(raw.totalCards) || 0);
  const currentEntryIdRaw = raw.currentEntryId != null && raw.currentEntryId !== "" ? Number(raw.currentEntryId) : null;
  const currentEntryKey = typeof raw.currentEntryKey === "string" ? raw.currentEntryKey : (currentEntryIdRaw != null ? String(currentEntryIdRaw) : "");
  const filterMode = ["all", "unlearned", "starred", "due", "weak"].includes(String(raw.filterMode || "").toLowerCase())
    ? String(raw.filterMode).toLowerCase()
    : "all";
  const orderIds = Array.isArray(raw.orderIds) ? raw.orderIds.map((id) => String(id)).filter(Boolean) : [];
  return {
    bookKey: key,
    filterMode,
    currentIndex,
    currentEntryId: Number.isFinite(currentEntryIdRaw) ? currentEntryIdRaw : null,
    currentEntryKey,
    totalCards,
    orderIds,
    completed: Boolean(raw.completed),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : ""
  };
}

function mergeFlashcardProgress(serverMap) {
  const localMap = readLocalFcProgressMap();
  const merged = {};
  const keys = new Set([
    ...Object.keys(localMap || {}),
    ...Object.keys(serverMap || {})
  ]);
  const newerLocalToPush = [];

  for (const key of keys) {
    if (String(key).startsWith("__KANJI__:")) continue;
    const localRec = normalizeSavedProgressRecord(key, localMap?.[key]);
    const serverRec = normalizeSavedProgressRecord(key, serverMap?.[key]);
    if (localRec && serverRec) {
      const localTs = parseProgressTs(localRec.updatedAt);
      const serverTs = parseProgressTs(serverRec.updatedAt);
      if (localTs > serverTs + 1000) {
        merged[key] = localRec;
        newerLocalToPush.push(localRec);
      } else {
        merged[key] = serverRec;
      }
    } else if (serverRec) {
      merged[key] = serverRec;
    } else if (localRec) {
      merged[key] = localRec;
      if (!String(key).startsWith("tb:") && !localRec.completed && (localRec.currentIndex > 0 || localRec.currentEntryId != null)) {
        newerLocalToPush.push(localRec);
      }
    }
  }

  fcProgress.byBook = merged;
  fcProgress.loadedFromServer = Boolean(serverMap);
  writeLocalFcProgressMap(merged);

  // If the user studied right before a session expired, sync the fresher local progress back to DB.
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

function buildFlashcardDeckEntriesForFilter(base, mode, savedOrderIds = null) {
  let filtered = base;
  if (mode === "weak") {
    filtered = base.filter((e) => (e.masteryStatus || "UNLEARNED").toUpperCase() !== "MASTERED");
  } else if (mode === "starred") {
    filtered = base.filter((e) => Boolean(e.starred));
  } else if (mode === "due") {
    filtered = base.filter((e) => typeof window.kotobaAnkiBucket === "function" && window.kotobaAnkiBucket(e) === "due");
  } else if (mode === "unlearned") {
    filtered = base.filter((e) => (e.masteryStatus || "UNLEARNED").toUpperCase() === "UNLEARNED");
  }
  if (!Array.isArray(savedOrderIds) || !savedOrderIds.length) {
    return filtered;
  }
  const byId = new Map(filtered.map((e) => [String(e.id), e]));
  const ordered = [];
  const seen = new Set();
  for (const id of savedOrderIds) {
    const sid = String(id);
    const item = byId.get(sid);
    if (item && !seen.has(sid)) {
      ordered.push(item);
      seen.add(sid);
    }
  }
  filtered.forEach((e) => {
    const sid = String(e.id);
    if (!seen.has(sid)) ordered.push(e);
  });
  return ordered;
}

function resolveSavedResumeState(bookKey) {
  if (!bookKey) return null;
  const saved = fcProgress.byBook[bookKey];
  if (!saved || saved.completed) return null;
  const base = studyVocabulary();
  if (!base.length) return null;

  let effectiveMode = saved.filterMode || "all";
  let deck = buildFlashcardDeckEntriesForFilter(base, effectiveMode, saved.orderIds);
  if (!deck.length && effectiveMode !== "all") {
    effectiveMode = "all";
    deck = buildFlashcardDeckEntriesForFilter(base, "all", saved.orderIds);
  }
  if (!deck.length) return null;

  let resolvedIndex = -1;
  if (saved.currentEntryKey) {
    resolvedIndex = deck.findIndex((e) => String(e.id) === String(saved.currentEntryKey));
  } else if (saved.currentEntryId != null) {
    resolvedIndex = deck.findIndex((e) => Number(e.id) === Number(saved.currentEntryId));
  }
  if (resolvedIndex < 0) {
    resolvedIndex = Math.max(0, Math.min(saved.currentIndex, deck.length - 1));
  }
  const hasMeaningfulProgress = resolvedIndex > 0
    || (saved.currentIndex > 0 && (saved.currentEntryId != null || Boolean(saved.currentEntryKey)))
    || (effectiveMode !== "all" && (saved.currentEntryId != null || Boolean(saved.currentEntryKey)));
  if (!hasMeaningfulProgress) return null;

  return {
    saved,
    effectiveMode,
    deck,
    resolvedIndex,
    entry: deck[resolvedIndex]
  };
}

function applySavedVocabFlashcardIfNeeded() {
  const bookKey = getFcBookKey();
  if (!state.authenticated || !bookKey) return;
  if (fcProgress.autoRestoredBooks.has(bookKey) || fcProgress.decidedInSession.has(bookKey)) return;
  const resume = resolveSavedResumeState(bookKey);
  if (!resume) return;

  fcProgress.autoRestoredBooks.add(bookKey);
  fcSwipe.roundFilterWeak = resume.effectiveMode === "weak";
  fcSwipe.filterMode = resume.effectiveMode === "weak" ? "all" : resume.effectiveMode;
  fcSwipe.bookKey = `${state.studyBook || "__ALL__"}:${resume.effectiveMode}`;
  fcSwipe.orderIds = resume.deck.map((e) => String(e.id));
  fcSwipe.shuffledActive = Array.isArray(resume.saved.orderIds) && resume.saved.orderIds.length > 0;
  fcSwipe.roundCompleted = false;
  fcSwipe.history = [];
  state.cardIndex = resume.resolvedIndex;
  $("#flashcard")?.classList.remove("flipped");
}

function filterModeLabelVi(mode) {
  switch (mode) {
    case "unlearned": return "Chưa thuộc";
    case "starred": return "Từ khó ★";
    case "due": return "Đến hạn Anki";
    case "weak": return "Ôn từ chưa thuộc";
    default: return "Tất cả thẻ";
  }
}

function formatSavedTimeVi(isoString) {
  const ts = parseProgressTs(isoString);
  if (!ts) return "";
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

function renderFlashcardResumeBanner() {
  const banner = $("#fc-resume-banner");
  if (!banner) return;
  const bookKey = getFcBookKey();
  const isTb = Boolean(window.kotobaVocabTextbooks?.isTextbookActive?.());
  if ((!state.authenticated && !isTb) || !bookKey || fcProgress.decidedInSession.has(bookKey) || fcSwipe.roundCompleted) {
    banner.hidden = true;
    return;
  }
  const resume = resolveSavedResumeState(bookKey);
  if (!resume) {
    banner.hidden = true;
    return;
  }
  const cardNo = resume.resolvedIndex + 1;
  const total = resume.deck.length;
  const pct = Math.round((cardNo / total) * 100);
  const titleEl = $("#fc-resume-title");
  const subEl = $("#fc-resume-sub");
  const contBtn = $("#fc-resume-continue-btn");
  if (titleEl) {
    titleEl.textContent = `Đã khôi phục tại thẻ ${cardNo} / ${total} (${pct}%)`;
  }
  if (subEl) {
    const parts = [];
    if (resume.entry?.japanese) parts.push(`Thẻ cuối cùng: “${resume.entry.japanese}”`);
    if (resume.effectiveMode !== "all") parts.push(`Bộ lọc: ${filterModeLabelVi(resume.effectiveMode)}`);
    const timeStr = formatSavedTimeVi(resume.saved.updatedAt);
    if (timeStr) parts.push(`Lưu lúc ${timeStr}`);
    subEl.textContent = parts.length
      ? parts.join(" · ")
      : "Bạn muốn tiếp tục từ thẻ này hay học lại từ đầu?";
  }
  if (contBtn) {
    contBtn.textContent = `▶ Tiếp tục từ thẻ ${cardNo}`;
  }
  banner.hidden = false;
}

function scheduleSaveFlashcardProgress({ immediate = false, overrideIndex = null, overrideCompleted = null } = {}) {
  const bookKey = getFcBookKey();
  if (!bookKey) return;
  const entries = getFlashcardDeck();
  if (!entries.length) return;

  const isCompleted = overrideCompleted !== null ? Boolean(overrideCompleted) : Boolean(fcSwipe.roundCompleted);
  const rawIdx = overrideIndex !== null ? Number(overrideIndex) : state.cardIndex;
  const idx = isCompleted ? entries.length : Math.max(0, Math.min(rawIdx, entries.length - 1));
  const currentEntry = !isCompleted ? entries[idx] : null;
  const isTbKey = String(bookKey).startsWith("tb:");
  const numericId = !isTbKey && currentEntry ? Number(currentEntry.id) : null;
  const payload = {
    bookKey,
    filterMode: fcSwipe.roundFilterWeak ? "weak" : (fcSwipe.filterMode || "all"),
    currentIndex: idx,
    currentEntryId: Number.isFinite(numericId) ? numericId : null,
    currentEntryKey: currentEntry ? String(currentEntry.id) : "",
    totalCards: entries.length,
    orderIds: fcSwipe.shuffledActive ? fcSwipe.orderIds.slice(0, 2500) : [],
    completed: isCompleted,
    updatedAt: new Date().toISOString()
  };

  fcProgress.byBook[bookKey] = payload;
  writeLocalFcProgressMap(fcProgress.byBook);
  if (isTbKey) return;
  fcProgress.pendingPayload = payload;

  if (!state.authenticated) return;
  clearTimeout(fcProgress.saveTimerId);
  const sendNow = () => {
    const toSend = fcProgress.pendingPayload;
    if (!toSend || !state.authenticated) return;
    fcProgress.pendingPayload = null;
    api("/api/vocabulary/flashcard-progress", {
      method: "POST",
      background: true,
      body: JSON.stringify(toSend)
    }).catch(() => {
      // Keep localStorage mirror intact so progress recovers cleanly after re-login / session expiry.
    });
  };

  if (immediate) {
    sendNow();
  } else {
    fcProgress.saveTimerId = setTimeout(sendNow, 180);
  }
}

function flushFlashcardProgressKeepalive() {
  clearTimeout(fcProgress.saveTimerId);
  const toSend = fcProgress.pendingPayload;
  if (!toSend || !state.authenticated) return;
  fcProgress.pendingPayload = null;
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
  } catch {
    // ignore
  }
}

async function flushFlashcardProgressBeforeLogout() {
  clearTimeout(fcProgress.saveTimerId);
  const toSend = fcProgress.pendingPayload;
  if (!toSend || !state.authenticated) return;
  fcProgress.pendingPayload = null;
  try {
    await api("/api/vocabulary/flashcard-progress", {
      method: "POST",
      background: true,
      body: JSON.stringify(toSend)
    });
  } catch {
    // ignore
  }
}

function clearFlashcardProgressForBook(bookKey = getFcBookKey()) {
  if (!bookKey) return;
  clearTimeout(fcProgress.saveTimerId);
  if (fcProgress.pendingPayload?.bookKey === bookKey) {
    fcProgress.pendingPayload = null;
  }
  delete fcProgress.byBook[bookKey];
  writeLocalFcProgressMap(fcProgress.byBook);
  if (state.authenticated && !String(bookKey).startsWith("tb:")) {
    api(`/api/vocabulary/flashcard-progress?bookKey=${encodeURIComponent(bookKey)}`, {
      method: "DELETE",
      background: true
    }).catch(() => {});
  }
}

function resumeFlashcardFromSavedProgress() {
  const bookKey = getFcBookKey();
  const resume = resolveSavedResumeState(bookKey);
  fcProgress.decidedInSession.add(bookKey);
  fcProgress.autoRestoredBooks.add(bookKey);
  if (!resume) {
    renderFlashcardResumeBanner();
    return;
  }
  fcSwipe.roundFilterWeak = resume.effectiveMode === "weak";
  fcSwipe.filterMode = resume.effectiveMode === "weak" ? "all" : resume.effectiveMode;
  fcSwipe.bookKey = `${state.studyBook || "__ALL__"}:${resume.effectiveMode}`;
  fcSwipe.orderIds = resume.deck.map((e) => String(e.id));
  fcSwipe.shuffledActive = Array.isArray(resume.saved.orderIds) && resume.saved.orderIds.length > 0;
  fcSwipe.roundCompleted = false;
  fcSwipe.history = [];
  state.cardIndex = resume.resolvedIndex;
  $("#flashcard")?.classList.remove("flipped");
  renderFlashcard();
  toast(`▶ Đã tiếp tục từ thẻ ${resume.resolvedIndex + 1} / ${resume.deck.length}.`, "success", 2400);
}

function restartFlashcardFromBeginning() {
  const bookKey = getFcBookKey();
  fcProgress.decidedInSession.add(bookKey);
  fcProgress.autoRestoredBooks.add(bookKey);
  fcSwipe.filterMode = "all";
  fcSwipe.roundFilterWeak = false;
  fcSwipe.shuffledActive = false;
  fcSwipe.bookKey = null;
  fcSwipe.roundCompleted = false;
  fcSwipe.history = [];
  state.cardIndex = 0;
  $("#flashcard")?.classList.remove("flipped");
  clearFlashcardProgressForBook(bookKey);
  renderFlashcard();
  toast("↺ Đã đặt lại tiến trình — bắt đầu học lại từ thẻ 1.", "info", 2400);
}

function resetFlashcardProgressUi() {
  clearTimeout(fcProgress.saveTimerId);
  fcProgress.saveTimerId = null;
  fcProgress.pendingPayload = null;
  fcProgress.byBook = {};
  fcProgress.decidedInSession.clear();
  fcProgress.autoRestoredBooks.clear();
  fcProgress.loadedFromServer = false;
  _vocabLastLoadedAt = 0;
  if ($("#fc-resume-banner")) $("#fc-resume-banner").hidden = true;
}

window.flushFlashcardProgressBeforeLogout = flushFlashcardProgressBeforeLogout;
window.flushFlashcardProgressKeepalive = flushFlashcardProgressKeepalive;
window.resetFlashcardProgressUi = resetFlashcardProgressUi;

function getFlashcardDeck() {
  const base = studyVocabulary();
  const mode = fcSwipe.roundFilterWeak ? "weak" : (fcSwipe.filterMode || "all");
  const key = `${state.studyBook || "__ALL__"}:${mode}`;
  if (fcSwipe.bookKey !== key) {
    fcSwipe.bookKey = key;
    fcSwipe.roundCompleted = false;
    fcSwipe.history = [];
    let filtered = base;
    if (mode === "weak") {
      filtered = base.filter((e) => (e.masteryStatus || "UNLEARNED").toUpperCase() !== "MASTERED");
    } else if (mode === "starred") {
      filtered = base.filter((e) => Boolean(e.starred));
    } else if (mode === "due") {
      filtered = base.filter((e) => typeof window.kotobaAnkiBucket === "function" && window.kotobaAnkiBucket(e) === "due");
    } else if (mode === "unlearned") {
      filtered = base.filter((e) => (e.masteryStatus || "UNLEARNED").toUpperCase() === "UNLEARNED");
    }
    fcSwipe.orderIds = filtered.map((e) => String(e.id));
    state.cardIndex = 0;
  }
  const byId = new Map(base.map((e) => [String(e.id), e]));
  const ordered = [];
  for (const id of fcSwipe.orderIds) {
    const item = byId.get(id);
    if (item) ordered.push(item);
  }
  if (mode === "all" && ordered.length !== base.length) {
    const present = new Set(ordered.map((e) => String(e.id)));
    base.forEach((e) => { if (!present.has(String(e.id))) ordered.push(e); });
    fcSwipe.orderIds = ordered.map((e) => String(e.id));
  }
  return ordered;
}

function toggleFlashcardFlip() {
  const card = $("#flashcard");
  if (!card || fcSwipe.roundCompleted) return;
  card.classList.toggle("flipped");
}

function bindFlashcardSwipeGesture() {
  const card = $("#flashcard");
  if (!card || typeof window.kotobaBindSwipeCard !== "function") return;
  window.kotobaBindSwipeCard({
    card,
    swipeState: fcSwipe,
    getStampEl: () => $("#fc-stamp"),
    getNextCardEl: () => $("#fc-next-card"),
    getGuideLeftEl: () => $("#fc-guide-left"),
    getGuideRightEl: () => $("#fc-guide-right"),
    getGuideDownEl: () => $("#fc-guide-down"),
    canStart: () => getFlashcardDeck().length > 0,
    onTapFlip: () => toggleFlashcardFlip(),
    onCommitSwipe: (intent) => commitFlashcardSwipe(intent)
  });
}

function animateFlashcardAdvance({ entry, idx, total, targetStatus, exitClass, stampText, triggeredCheckpoint }) {
  const card = $("#flashcard");
  if (!card) return;
  const st = $("#fc-stamp");
  if (st) {
    st.classList.remove("is-mastered", "is-unlearned", "is-partial");
    st.classList.add(targetStatus === "MASTERED" ? "is-mastered" : "is-unlearned");
    st.textContent = stampText;
    st.style.opacity = "1";
  }

  const willComplete = idx + 1 >= total;
  const nextIdx = willComplete ? total : idx + 1;
  fcProgress.decidedInSession.add(getFcBookKey());
  fcProgress.autoRestoredBooks.add(getFcBookKey());
  scheduleSaveFlashcardProgress({ immediate: willComplete, overrideIndex: nextIdx, overrideCompleted: willComplete });

  fcSwipe.animating = true;
  card.style.transform = "";
  card.classList.add(exitClass);

  setTimeout(() => {
    const runSwap = () => {
      card.classList.remove(exitClass, "flipped");
      if (st) {
        st.style.opacity = "0";
        st.textContent = "";
        st.classList.remove("is-mastered", "is-unlearned", "is-partial");
      }
      const nx = $("#fc-next-card");
      if (nx) { nx.style.transform = ""; nx.style.opacity = ""; }
      $("#fc-guide-left")?.classList.remove("is-lit");
      $("#fc-guide-right")?.classList.remove("is-lit");
      $("#fc-guide-down")?.classList.remove("is-lit");

      if (willComplete) fcSwipe.roundCompleted = true;
      else state.cardIndex = nextIdx;
      renderFlashcard();
      if (!fcSwipe.roundCompleted) {
        card.classList.add("is-entering");
        setTimeout(() => card.classList.remove("is-entering"), 300);
      }
    };
    if (typeof window.kotobaPreserveScrollAround === "function") {
      window.kotobaPreserveScrollAround($("#fc-stage"), runSwap, {
        containerEl: $("#flashcard-panel"),
        fallbackFocusEl: card
      });
    } else {
      runSwap();
    }
    fcSwipe.animating = false;
    if (triggeredCheckpoint) {
      fcCheckpoint.launchQuiz();
    }
  }, 260);
}

function commitFlashcardSwipe(masteryStatus) {
  if (fcSwipe.animating || fcSwipe.roundCompleted) return;
  const entries = getFlashcardDeck();
  const card = $("#flashcard");
  if (!entries.length || !card) return;
  const idx = Math.max(0, Math.min(state.cardIndex, entries.length - 1));
  const entry = entries[idx];
  if (!entry) return;

  const prevStatus = (entry.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED" ? "MASTERED" : "UNLEARNED";
  const targetStatus = String(masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED" ? "MASTERED" : "UNLEARNED";
  const exitClass = targetStatus === "MASTERED" ? "is-exit-right" : "is-exit-left";

  fcSwipe.history.push({ entryId: entry.id, prevIndex: idx, prevStatus, newStatus: targetStatus });
  entry.masteryStatus = targetStatus;
  bumpCounterPill(targetStatus);
  syncFlashcardUndoButton();

  const triggeredCheckpoint = targetStatus === "MASTERED"
    ? fcCheckpoint.recordMastered(entry.id)
    : (fcCheckpoint.removeEntry(entry.id), false);
  fcCheckpoint.renderPill();

  persistMasteryOptimistic(entry.id, targetStatus, prevStatus);
  animateFlashcardAdvance({
    entry,
    idx,
    total: entries.length,
    targetStatus,
    exitClass,
    stampText: targetStatus === "MASTERED" ? "✓ THUỘC" : "✕ CHƯA THUỘC",
    triggeredCheckpoint
  });
}

/* =====================================================================
   CUMULATIVE 10-WORD FLASHCARD CHECKPOINT ENGINE (10 -> 20 -> 30 -> ...)
   ===================================================================== */
const FC_CHECKPOINT_BATCH_SIZE = 10;
const FC_CHECKPOINT_STORAGE_PREFIX = "kotoba_fc_checkpoint_v1:";

const fcCheckpoint = {
  getStorageKey() {
    const identity = window.kotobaCurrentUserIdentity?.() || "guest";
    return `${FC_CHECKPOINT_STORAGE_PREFIX}${identity}`;
  },
  readMap() {
    const parsed = window.kotobaReadJsonStorage?.(this.getStorageKey(), {});
    return parsed && typeof parsed === "object" ? parsed : {};
  },
  writeMap(map) {
    window.kotobaWriteJsonStorage?.(this.getStorageKey(), map || {});
  },
  getBookState(bookKey = getFcBookKey()) {
    const map = this.readMap();
    const raw = map[bookKey] || {};
    const roundCount = Math.max(0, Number(raw.roundCount) || 0);
    const pendingNewIds = Array.isArray(raw.pendingNewIds) ? [...new Set(raw.pendingNewIds.map(String))] : [];
    const confirmedIds = Array.isArray(raw.confirmedIds) ? [...new Set(raw.confirmedIds.map(String))] : [];
    return { roundCount, pendingNewIds, confirmedIds };
  },
  saveBookState(bookState, bookKey = getFcBookKey()) {
    const map = this.readMap();
    map[bookKey] = {
      roundCount: Math.max(0, Number(bookState?.roundCount) || 0),
      pendingNewIds: Array.isArray(bookState?.pendingNewIds) ? [...new Set(bookState.pendingNewIds.map(String))] : [],
      confirmedIds: Array.isArray(bookState?.confirmedIds) ? [...new Set(bookState.confirmedIds.map(String))] : []
    };
    this.writeMap(map);
  },
  recordMastered(entryId) {
    const sid = String(entryId);
    const st = this.getBookState();
    if (!st.confirmedIds.includes(sid) && !st.pendingNewIds.includes(sid)) {
      st.pendingNewIds.push(sid);
      this.saveBookState(st);
    }
    return st.pendingNewIds.length >= FC_CHECKPOINT_BATCH_SIZE;
  },
  removeEntry(entryId) {
    const sid = String(entryId);
    const st = this.getBookState();
    st.pendingNewIds = st.pendingNewIds.filter((id) => id !== sid);
    st.confirmedIds = st.confirmedIds.filter((id) => id !== sid);
    this.saveBookState(st);
  },
  getValidBookPool(bookState = this.getBookState()) {
    const base = studyVocabulary();
    const byId = new Map(base.map((e) => [String(e.id), e]));
    const newEntries = [];
    const prevEntries = [];
    const seen = new Set();

    bookState.pendingNewIds.forEach((id) => {
      const e = byId.get(id);
      if (e && !seen.has(id)) {
        seen.add(id);
        newEntries.push(e);
      }
    });
    bookState.confirmedIds.forEach((id) => {
      const e = byId.get(id);
      if (e && !seen.has(id) && (e.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED") {
        seen.add(id);
        prevEntries.push(e);
      }
    });
    return { newEntries, prevEntries, cumulative: [...newEntries, ...prevEntries] };
  },
  renderPill() {
    const pill = $("#fc-checkpoint-pill");
    const st = this.getBookState();
    const { newEntries, prevEntries, cumulative } = this.getValidBookPool(st);
    const pendingCount = newEntries.length;
    const prevCount = prevEntries.length;
    if (pill) {
      if (!studyVocabulary().length) {
        pill.hidden = true;
      } else {
        pill.hidden = false;
        const roundNo = st.roundCount + 1;
        pill.textContent = prevCount > 0
          ? `🎯 Kiểm tra lần ${roundNo}: ${pendingCount}/${FC_CHECKPOINT_BATCH_SIZE} mới (+${prevCount} cũ)`
          : `🎯 Kiểm tra lần ${roundNo}: ${pendingCount}/${FC_CHECKPOINT_BATCH_SIZE} từ thuộc`;
        pill.disabled = cumulative.length === 0;
        pill.classList.toggle("is-ready", pendingCount >= FC_CHECKPOINT_BATCH_SIZE);
      }
    }
    const tailBtn = $("#fc-checkpoint-tail-btn");
    if (tailBtn) {
      tailBtn.hidden = cumulative.length < 2;
      tailBtn.textContent = `🎯 Kiểm tra cộng dồn ${cumulative.length} từ ngay`;
    }
  },
  launchQuiz({ onlyEntries = null, isRetry = false } = {}) {
    if (!window.kotobaFocusQuiz || typeof window.kotobaFocusQuiz.open !== "function") return;
    const bookKey = getFcBookKey();
    const bookName = state.studyBook || "Sổ từ của bạn";
    const basePool = studyVocabulary();
    const allVocabPool = basePool.length >= 4 ? basePool : state.vocabulary;
    const st = this.getBookState(bookKey);
    const { cumulative } = this.getValidBookPool(st);
    const targetEntries = Array.isArray(onlyEntries) && onlyEntries.length
      ? onlyEntries
      : cumulative;
    if (!targetEntries.length) {
      toast("Hãy vuốt ✓ Thuộc ít nhất vài từ trước khi kiểm tra cộng dồn.", "info");
      return;
    }

    const quizEntries = shuffled([...targetEntries]);
    const roundNo = st.roundCount + 1;
    const title = isRetry
      ? `Ôn lại ${quizEntries.length} từ chưa nhớ · ${bookName}`
      : `Kiểm tra cộng dồn Lần ${roundNo} · ${bookName}`;

    window.kotobaFocusQuiz.open({
      title,
      bookName,
      mode: isRetry ? "retry" : "checkpoint",
      entries: quizEntries,
      pool: allVocabPool,
      onAnswer: ({ entry, isCorrect }) => {
        if (!entry) return;
        const sid = String(entry.id);
        const curState = this.getBookState(bookKey);
        if (isCorrect) {
          const prevStatus = (entry.masteryStatus || "UNLEARNED").toUpperCase();
          entry.masteryStatus = "MASTERED";
          if (prevStatus !== "MASTERED") {
            persistMasteryOptimistic(entry.id, "MASTERED", prevStatus);
          }
          if (!curState.confirmedIds.includes(sid)) curState.confirmedIds.push(sid);
          curState.pendingNewIds = curState.pendingNewIds.filter((id) => id !== sid);
          this.saveBookState(curState, bookKey);
        } else {
          // Rule: if user fails checkpoint, revert word back to UNLEARNED!
          const prevStatus = (entry.masteryStatus || "UNLEARNED").toUpperCase();
          entry.masteryStatus = "UNLEARNED";
          if (prevStatus !== "UNLEARNED") {
            persistMasteryOptimistic(entry.id, "UNLEARNED", prevStatus);
          }
          curState.confirmedIds = curState.confirmedIds.filter((id) => id !== sid);
          curState.pendingNewIds = curState.pendingNewIds.filter((id) => id !== sid);
          this.saveBookState(curState, bookKey);
        }
        renderFlashcard();
        this.renderPill();
      },
      onComplete: ({ questions, answers }) => {
        if (!isRetry) {
          const finalState = this.getBookState(bookKey);
          const testedIds = new Set(questions.map((q) => String(q.entry?.id)));
          finalState.roundCount = finalState.roundCount + 1;
          finalState.pendingNewIds = finalState.pendingNewIds.filter((id) => !testedIds.has(id));
          questions.forEach((q) => {
            const sid = String(q.entry?.id);
            const ok = Boolean(answers[q.id]?.correct);
            if (ok && !finalState.confirmedIds.includes(sid)) {
              finalState.confirmedIds.push(sid);
            }
          });
          this.saveBookState(finalState, bookKey);
        }
        renderFlashcard();
        this.renderPill();
        renderVocabularyBooks();
      },
      onRetryWrong: (wrongEntries) => {
        this.launchQuiz({ onlyEntries: wrongEntries, isRetry: true });
      },
      onContinueStudy: () => {
        renderFlashcard();
        this.renderPill();
      },
      onReviewUnlearned: () => {
        startFlashcardWeakRound();
      },
      getBookStats: () => {
        const all = studyVocabulary();
        const mStats = computeMasteryStats(all);
        const cur = this.getBookState(bookKey);
        const knownOrReviewed = new Set([...cur.confirmedIds, ...cur.pendingNewIds]);
        const unseen = all.filter((e) =>
          (e.masteryStatus || "UNLEARNED").toUpperCase() !== "MASTERED"
          && !knownOrReviewed.has(String(e.id))
          && !fcSwipe.history.some((h) => String(h.entryId) === String(e.id))
        ).length;
        return {
          total: mStats.total,
          mastered: mStats.mastered,
          unlearned: Math.max(0, mStats.unlearned),
          unseen: Math.min(mStats.unlearned, unseen)
        };
      }
    });
  }
};

window.kotobaLaunchCheckpointQuiz = () => fcCheckpoint.launchQuiz();

function bumpCounterPill(status) {
  const cls = status === "MASTERED" ? ".fc-counter.is-mastered" : status === "PARTIAL" ? ".fc-counter.is-partial" : ".fc-counter.is-unlearned";
  const el = document.querySelector(cls);
  if (!el) return;
  el.classList.remove("is-bump");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.classList.add("is-bump");
      setTimeout(() => el.classList.remove("is-bump"), 220);
    });
  });
}

async function persistMasteryOptimistic(entryId, newStatus, rollbackStatus) {
  if (!entryId) return;
  if (window.kotobaVocabTextbooks?.isTextbookEntryId?.(entryId)) {
    window.kotobaVocabTextbooks.updateLocalMastery(entryId, newStatus);
    if (typeof updateSrsMasteryBar === "function") updateSrsMasteryBar();
    return;
  }
  if (!state.authenticated) return;
  try {
    const res = await api(`/api/vocabulary/${encodeURIComponent(entryId)}/mastery`, {
      method: "POST",
      background: true,
      body: JSON.stringify({ masteryStatus: newStatus })
    });
    const book = state.vocabularyBooks.find((item) => item.name === res.setName);
    if (book) {
      book.masteredCount = res.masteredCount;
      book.partialCount = res.partialCount;
      book.unlearnedCount = res.unlearnedCount;
      book.masteryPercent = res.masteryPercent;
    }
    if (typeof res.pointsBalance === "number") {
      window.kotobaSyncPointsBalance?.(res.pointsBalance);
    }
    const earnedCoins = Number(res.pointsEarned) || 0;
    if (earnedCoins > 0) {
      window.markRewardsDirty?.();
      toast(`🪙 +${earnedCoins} xu · Đã thuộc từ mới!`, "reward", 2200);
    }
    renderVocabularyBooks();
    if (typeof updateSrsMasteryBar === "function") updateSrsMasteryBar();
    window.refreshDashboardStats?.({ triggerCelebration: true });
  } catch (error) {
    const entry = state.vocabulary.find((item) => String(item.id) === String(entryId));
    if (entry && rollbackStatus) entry.masteryStatus = rollbackStatus;
    renderFlashcard();
    toast(error.message || "Không lưu được trạng thái thẻ.", "error");
  }
}

function undoLastFlashcardSwipe() {
  if (fcSwipe.animating || !fcSwipe.history.length) return;
  const last = fcSwipe.history.pop();
  const entry = state.vocabulary.find((item) => String(item.id) === String(last.entryId));
  if (entry) {
    entry.masteryStatus = last.prevStatus;
    if (last.newStatus === "MASTERED" && last.prevStatus !== "MASTERED") {
      fcCheckpoint.removeEntry(entry.id);
    }
    persistMasteryOptimistic(entry.id, last.prevStatus, last.newStatus);
  }
  fcSwipe.roundCompleted = false;
  state.cardIndex = Math.max(0, last.prevIndex);
  fcProgress.decidedInSession.add(getFcBookKey());
  const card = $("#flashcard");
  card?.classList.remove("flipped");
  syncFlashcardUndoButton();
  renderFlashcard();
  scheduleSaveFlashcardProgress();
  if (card) {
    card.classList.add("is-entering");
    setTimeout(() => card.classList.remove("is-entering"), 300);
  }
}

function shuffleFlashcardDeck() {
  const entries = getFlashcardDeck();
  if (entries.length < 2) return;
  fcSwipe.orderIds = shuffled(entries.map((e) => String(e.id)));
  fcSwipe.shuffledActive = true;
  fcSwipe.roundCompleted = false;
  fcSwipe.history = [];
  state.cardIndex = 0;
  fcProgress.decidedInSession.add(getFcBookKey());
  $("#flashcard")?.classList.remove("flipped");
  syncFlashcardUndoButton();
  renderFlashcard();
  scheduleSaveFlashcardProgress({ immediate: true });
  toast("🔀 Đã trộn ngẫu nhiên thứ tự thẻ!", "info", 1800);
}

function startFlashcardWeakRound() {
  fcSwipe.roundFilterWeak = true;
  fcSwipe.shuffledActive = false;
  fcSwipe.bookKey = null;
  fcSwipe.roundCompleted = false;
  fcSwipe.history = [];
  state.cardIndex = 0;
  fcProgress.decidedInSession.add(getFcBookKey());
  renderFlashcard();
  scheduleSaveFlashcardProgress({ immediate: true });
}

function restartFlashcardFullRound() {
  fcSwipe.roundFilterWeak = false;
  fcSwipe.filterMode = "all";
  fcSwipe.shuffledActive = false;
  fcSwipe.bookKey = null;
  fcSwipe.roundCompleted = false;
  fcSwipe.history = [];
  state.cardIndex = 0;
  fcProgress.decidedInSession.add(getFcBookKey());
  clearFlashcardProgressForBook(getFcBookKey());
  renderFlashcard();
}

function syncFlashcardUndoButton() {
  const btn = $("#card-undo-btn");
  if (btn) btn.disabled = fcSwipe.history.length === 0;
}

function syncFlashcardFullscreenBtn() {
  const panel = $("#flashcard-panel");
  const btn = $("#flashcard-fullscreen-btn");
  if (!panel || !btn) return;
  const active = document.fullscreenElement === panel || panel.classList.contains("is-flashcard-fullscreen");
  btn.textContent = active ? "🗗 Thu nhỏ" : "⛶ Toàn màn hình";
  btn.setAttribute("aria-pressed", String(active));
  if (panel.classList.contains("is-flashcard-fullscreen")) {
    window.kotobaScrollLock?.lock("fc-fullscreen");
  } else {
    window.kotobaScrollLock?.unlock("fc-fullscreen");
  }
}

function toggleFlashcardFullscreen() {
  const panel = $("#flashcard-panel");
  if (!panel) return;
  const isNative = document.fullscreenElement === panel;
  const isCss = panel.classList.contains("is-flashcard-fullscreen");
  if (isNative) {
    document.exitFullscreen?.().catch(() => {});
    panel.classList.remove("is-flashcard-fullscreen");
    syncFlashcardFullscreenBtn();
    return;
  }
  if (isCss) {
    panel.classList.remove("is-flashcard-fullscreen");
    syncFlashcardFullscreenBtn();
    return;
  }
  if (typeof panel.requestFullscreen === "function") {
    panel.requestFullscreen().then(() => syncFlashcardFullscreenBtn()).catch(() => {
      panel.classList.add("is-flashcard-fullscreen");
      syncFlashcardFullscreenBtn();
    });
  } else {
    panel.classList.add("is-flashcard-fullscreen");
    syncFlashcardFullscreenBtn();
  }
}

function moveCard(direction) {
  const entries = getFlashcardDeck();
  if (!entries.length) return;
  fcSwipe.roundCompleted = false;
  state.cardIndex = (state.cardIndex + direction + entries.length) % entries.length;
  fcProgress.decidedInSession.add(getFcBookKey());
  $("#flashcard")?.classList.remove("flipped");
  renderFlashcard();
  scheduleSaveFlashcardProgress();
}

function commitFlashcardAnkiRate(rating) {
  if (fcSwipe.animating || fcSwipe.roundCompleted) return;
  const entries = getFlashcardDeck();
  const card = $("#flashcard");
  if (!entries.length || !card) return;
  const idx = Math.max(0, Math.min(state.cardIndex, entries.length - 1));
  const entry = entries[idx];
  if (!entry) return;

  const normalized = String(rating || "GOOD").toUpperCase();
  const targetStatus = (normalized === "GOOD" || normalized === "EASY") ? "MASTERED" : "UNLEARNED";
  const prevStatus = (entry.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED" ? "MASTERED" : "UNLEARNED";
  const exitClass = targetStatus === "MASTERED" ? "is-exit-right" : "is-exit-left";

  fcSwipe.history.push({ entryId: entry.id, prevIndex: idx, prevStatus, newStatus: targetStatus });
  entry.masteryStatus = targetStatus;
  bumpCounterPill(targetStatus);
  syncFlashcardUndoButton();

  const triggeredCheckpoint = targetStatus === "MASTERED"
    ? fcCheckpoint.recordMastered(entry.id)
    : (fcCheckpoint.removeEntry(entry.id), false);
  fcCheckpoint.renderPill();

  if (typeof window.kotobaSubmitAnkiReview === "function") {
    window.kotobaSubmitAnkiReview(entry.id, normalized, { silent: false });
  } else {
    persistMasteryOptimistic(entry.id, targetStatus, prevStatus);
  }

  animateFlashcardAdvance({
    entry,
    idx,
    total: entries.length,
    targetStatus,
    exitClass,
    stampText: normalized === "AGAIN" ? "↺ LẠI" : normalized === "HARD" ? "✕ KHÓ" : normalized === "EASY" ? "⚡ DỄ" : "✓ TỐT",
    triggeredCheckpoint
  });
}

function renderFlashcard() {
  if (typeof window.kotobaPreserveScrollAround === "function") {
    return window.kotobaPreserveScrollAround(
      $("#fc-stage"),
      () => renderFlashcardDom(),
      { containerEl: $("#flashcard-panel"), fallbackFocusEl: $("#flashcard") }
    );
  }
  return renderFlashcardDom();
}

function renderFlashcardDom() {
  bindFlashcardSwipeGesture();
  syncFlashcardUndoButton();
  applySavedVocabFlashcardIfNeeded();
  fcCheckpoint.renderPill();

  const entries = getFlashcardDeck();
  const baseAll = studyVocabulary();
  const stats = computeMasteryStats(baseAll);
  const summaryEl = $("#flashcard-mastery-summary");
  if (summaryEl) {
    summaryEl.textContent = baseAll.length ? `Thuộc ${stats.percent}% (${stats.mastered}/${baseAll.length})` : "Chưa chọn sổ";
  }

  if ($("#fc-count-unlearned")) $("#fc-count-unlearned").textContent = String(stats.unlearned || 0);
  if ($("#fc-count-partial")) $("#fc-count-partial").textContent = String(stats.partial || 0);
  if ($("#fc-count-mastered")) $("#fc-count-mastered").textContent = String(stats.mastered || 0);

  // Anki queue counters + filter chip counts
  let ankiNew = 0;
  let ankiDue = 0;
  let ankiLearned = 0;
  let starCount = 0;
  baseAll.forEach((e) => {
    if (e.starred) starCount++;
    const bucket = typeof window.kotobaAnkiBucket === "function" ? window.kotobaAnkiBucket(e) : "new";
    if (bucket === "due") ankiDue++;
    else if (bucket === "learned") ankiLearned++;
    else ankiNew++;
  });
  if ($("#fc-anki-new")) $("#fc-anki-new").textContent = String(ankiNew);
  if ($("#fc-anki-due")) $("#fc-anki-due").textContent = String(ankiDue);
  if ($("#fc-anki-learned")) $("#fc-anki-learned").textContent = String(ankiLearned);
  if ($("#fc-filter-star-count")) $("#fc-filter-star-count").textContent = String(starCount);
  if ($("#fc-filter-due-count")) $("#fc-filter-due-count").textContent = String(ankiDue);
  document.querySelectorAll("[data-fc-filter]").forEach((btn) => {
    btn.classList.toggle("is-active", !fcSwipe.roundFilterWeak && (fcSwipe.filterMode || "all") === btn.dataset.fcFilter);
  });

  const stage = $("#fc-stage");
  const summaryCard = $("#flashcard-summary");
  const controlsBar = $("#flashcard-mastery-controls");
  const ankiBar = $("#fc-anki-actions");
  const progressFill = $("#fc-progress-fill");
  const restartBtn = $("#card-restart-btn");
  renderFlashcardResumeBanner();

  if (!entries.length) {
    if (restartBtn) restartBtn.hidden = true;
    if (stage) stage.hidden = false;
    if (summaryCard) summaryCard.hidden = true;
    if ($("#fc-next-card")) $("#fc-next-card").hidden = true;
    if (progressFill) progressFill.style.width = "0%";
    $("#card-progress").textContent = "0 / 0";
    const filterMsg = fcSwipe.filterMode === "starred"
      ? "Chưa có từ khó ★ nào trong sổ này"
      : fcSwipe.filterMode === "due"
        ? "🎉 Không có thẻ nào đến hạn Anki!"
        : fcSwipe.filterMode === "unlearned"
          ? "🎉 Không còn từ chưa thuộc!"
          : fcSwipe.roundFilterWeak
            ? "🎉 Tuyệt vời! Bạn đã thuộc hết sổ này!"
            : state.studyBook ? "Sổ từ này chưa có từ" : "Hãy chọn một sổ từ";
    $("#card-front").textContent = filterMsg;
    $("#card-reading").textContent = fcSwipe.filterMode !== "all" || fcSwipe.roundFilterWeak
      ? "Bấm “Tất cả” hoặc “Ôn lại toàn bộ sổ từ” để xem tiếp"
      : state.studyBook ? "Thêm từ vào sổ để bắt đầu ôn tập" : "Chọn sổ từ bên trên để bắt đầu";
    $("#card-back").textContent = "";
    $("#card-example").textContent = "";
    if ($("#card-hanviet-row")) $("#card-hanviet-row").hidden = true;
    ["#fc-star-btn-front", "#fc-star-btn-back"].forEach((sel) => {
      const btn = $(sel);
      if (btn) { btn.textContent = "☆"; btn.classList.remove("is-active"); btn.setAttribute("aria-pressed", "false"); btn.disabled = true; }
    });
    const statusBadge = $("#fc-status-badge");
    if (statusBadge) { statusBadge.textContent = ""; statusBadge.className = "fc-status-dot"; }
    if (controlsBar) {
      controlsBar.querySelectorAll("[data-flashcard-mastery]").forEach((btn) => {
        btn.disabled = true;
        btn.classList.remove("is-active");
      });
    }
    if (ankiBar) ankiBar.hidden = true;
    return;
  }

  if (fcSwipe.roundCompleted) {
    if (restartBtn) restartBtn.hidden = true;
    if (stage) stage.hidden = true;
    if (summaryCard) summaryCard.hidden = false;
    if (progressFill) progressFill.style.width = "100%";
    $("#card-progress").textContent = `${entries.length} / ${entries.length}`;
    if ($("#fc-sum-mastered")) $("#fc-sum-mastered").textContent = String(stats.mastered || 0);
    if ($("#fc-sum-partial")) $("#fc-sum-partial").textContent = String(stats.partial || 0);
    if ($("#fc-sum-unlearned")) $("#fc-sum-unlearned").textContent = String(stats.unlearned || 0);
    const weakBtn = $("#fc-review-weak-btn");
    if (weakBtn) {
      const weakCount = stats.unlearned || 0;
      weakBtn.hidden = weakCount === 0;
      weakBtn.textContent = `↻ Ôn tiếp ${weakCount} từ chưa thuộc`;
    }
    if (controlsBar) controlsBar.hidden = true;
    if (ankiBar) ankiBar.hidden = true;
    return;
  }

  if (stage) stage.hidden = false;
  if (summaryCard) summaryCard.hidden = true;
  if (controlsBar) controlsBar.hidden = false;
  const ankiToggle = $("#fc-anki-toggle");
  if (ankiBar && ankiToggle) {
    ankiBar.hidden = ankiToggle.getAttribute("aria-expanded") !== "true";
  }

  state.cardIndex = Math.max(0, Math.min(state.cardIndex, entries.length - 1));
  if (restartBtn) restartBtn.hidden = !(entries.length > 1 && state.cardIndex > 0);
  const entry = entries[state.cardIndex];
  const isMastered = (entry.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED";
  const status = isMastered ? "MASTERED" : "UNLEARNED";
  const pct = Math.round(((state.cardIndex + 1) / entries.length) * 100);
  if (progressFill) progressFill.style.width = `${pct}%`;

  $("#card-progress").textContent = `${state.cardIndex + 1} / ${entries.length}`;
  $("#card-front").textContent = entry.japanese;
  $("#card-reading").textContent = entry.reading || "Thử nhớ cách đọc";
  $("#card-back").textContent = entry.vietnamese || "Chưa thêm nghĩa";
  $("#card-example").textContent = entry.example || "";

  // Han Viet badge on back face (persisted value or built-in Kanji lookup)
  const hvRow = $("#card-hanviet-row");
  const hvBadge = $("#card-hanviet");
  if (hvRow && hvBadge) {
    const hvCustom = (entry.hanViet || "").trim();
    const hvAuto = typeof window.kotobaLookupHanViet === "function" ? window.kotobaLookupHanViet(entry.japanese) : "";
    const hvText = hvCustom || hvAuto;
    hvRow.hidden = false;
    if (hvText) {
      hvBadge.textContent = `漢 ${hvText}`;
      hvBadge.classList.remove("is-empty");
      hvBadge.title = hvCustom ? "Nghĩa Hán Việt đã lưu (nhấn ✎ để sửa)" : "Gợi ý âm Hán Việt tự động (nhấn ✎ để sửa)";
    } else {
      hvBadge.textContent = "漢 + Thêm Hán Việt";
      hvBadge.classList.add("is-empty");
    }
  }

  // Star state on both faces
  const isStarred = Boolean(entry.starred);
  ["#fc-star-btn-front", "#fc-star-btn-back"].forEach((sel) => {
    const btn = $(sel);
    if (btn) {
      btn.disabled = false;
      btn.textContent = isStarred ? "★" : "☆";
      btn.classList.toggle("is-active", isStarred);
      btn.setAttribute("aria-pressed", String(isStarred));
    }
  });

  // Live predicted Anki SM-2 intervals
  if (typeof window.kotobaPredictAnkiIntervals === "function") {
    const iv = window.kotobaPredictAnkiIntervals(entry);
    if ($("#anki-iv-again")) $("#anki-iv-again").textContent = iv.AGAIN;
    if ($("#anki-iv-hard")) $("#anki-iv-hard").textContent = iv.HARD;
    if ($("#anki-iv-good")) $("#anki-iv-good").textContent = iv.GOOD;
    if ($("#anki-iv-easy")) $("#anki-iv-easy").textContent = iv.EASY;
  }

  const statusBadge = $("#fc-status-badge");
  if (statusBadge) {
    statusBadge.className = `fc-status-dot ${isMastered ? "is-mastered" : "is-unlearned"}`;
    statusBadge.textContent = isMastered ? "✓ Đã thuộc" : "Chưa thuộc";
  }

  // Next-card peek stack preview
  const nextEntry = entries[state.cardIndex + 1];
  const nextCardEl = $("#fc-next-card");
  if (nextCardEl) {
    if (nextEntry) {
      nextCardEl.hidden = false;
      $("#fc-next-front").textContent = nextEntry.japanese;
      $("#fc-next-hint").textContent = `Tiếp theo (${state.cardIndex + 2}/${entries.length})`;
    } else {
      nextCardEl.hidden = true;
    }
  }

  if (controlsBar) {
    controlsBar.querySelectorAll("[data-flashcard-mastery]").forEach((btn) => {
      btn.disabled = false;
      btn.classList.toggle("is-active", btn.dataset.flashcardMastery === status);
    });
  }
}


/* =====================================================================
   VOCABULARY BOOK & ENTRY EDIT MODALS + AI EXAMPLE GENERATOR
   ===================================================================== */

function openEditBookModal(bookId) {
  const book = state.vocabularyBooks.find((item) => String(item.id) === String(bookId));
  if (!book) return toast("Không tìm thấy sổ từ cần sửa.", "error");
  const modal = $("#vocab-book-edit-modal");
  if (!modal) return;
  $("#edit-book-id").value = book.id;
  $("#edit-book-name").value = book.name || "";
  $("#edit-book-description").value = book.description || "";
  modal.hidden = false;
  window.kotobaScrollLock?.lock("vocab-book-edit");
  setTimeout(() => {
    const input = $("#edit-book-name");
    input?.focus();
    input?.select();
  }, 30);
}

function hideEditBookModal() {
  const modal = $("#vocab-book-edit-modal");
  if (modal) modal.hidden = true;
  window.kotobaScrollLock?.unlock("vocab-book-edit");
}
window.hideEditBookModal = hideEditBookModal;

async function saveEditedBook(event) {
  event.preventDefault();
  const id = $("#edit-book-id")?.value;
  const name = ($("#edit-book-name")?.value || "").trim();
  const description = ($("#edit-book-description")?.value || "").trim();
  if (!id || !name) {
    toast("Tên sổ từ không được để trống.", "error");
    $("#edit-book-name")?.focus();
    return;
  }

  const prevBook = state.vocabularyBooks.find((b) => String(b.id) === String(id));
  const oldName = prevBook?.name || "";

  await withButtonLoading($("#vocab-book-edit-save"), "Đang lưu…", async () => {
    try {
      const updated = await api(`/api/vocabulary/books/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify({ name, description })
      });
      const resolvedOld = updated.oldName || oldName;
      if (resolvedOld && state.deckFilter === resolvedOld) {
        state.deckFilter = updated.name;
        saveActiveVocabBook(updated.name);
      }
      if (resolvedOld && state.studyBook === resolvedOld) {
        state.studyBook = updated.name;
        saveActiveVocabBook(updated.name);
      }
      if (resolvedOld) {
        if (typeof fcProgress !== "undefined" && fcProgress.byBook[resolvedOld]) {
          fcProgress.byBook[updated.name] = { ...fcProgress.byBook[resolvedOld], bookKey: updated.name };
          delete fcProgress.byBook[resolvedOld];
          writeLocalFcProgressMap(fcProgress.byBook);
        }
        state.vocabulary.forEach((entry) => {
          if ((entry.setName || "Từ vựng của tôi") === resolvedOld) {
            entry.setName = updated.name;
          }
        });
      }
      window.invalidateCommunityBooksCache?.();
      await loadVocabulary(true);
      if (typeof renderQuiz === "function") renderQuiz();
      if (state.vocabTab === "study" && typeof renderStudio === "function") renderStudio();
      hideEditBookModal();
      toast(`Đã cập nhật tên sổ từ thành “${updated.name}”.`, "success");
    } catch (error) {
      toast(error.message || "Không thể sửa tên sổ từ.", "error");
    }
  });
}

function openEditWordModal(entryId, focusField = "") {
  if (window.kotobaVocabTextbooks?.isTextbookEntryId?.(entryId)) {
    toast("Từ giáo trình chuẩn được giữ nguyên bản. Bấm “💾 Lưu về sổ cá nhân” để tùy chỉnh riêng.", "info", 2800);
    return;
  }
  const entry = state.vocabulary.find((item) => String(item.id) === String(entryId));
  if (!entry) return toast("Không tìm thấy card từ vựng cần sửa.", "error");
  const modal = $("#vocab-entry-edit-modal");
  if (!modal) return;

  $("#edit-word-id").value = entry.id;
  $("#edit-word-japanese").value = entry.japanese || "";
  $("#edit-word-reading").value = entry.reading || "";
  $("#edit-word-hanviet").value = entry.hanViet || "";
  $("#edit-word-vietnamese").value = entry.vietnamese || "";
  $("#edit-word-example").value = entry.example || "";

  const setSelect = $("#edit-word-set");
  if (setSelect) {
    const currentSet = entry.setName || "Từ vựng của tôi";
    const bookNames = [...new Set([
      currentSet,
      ...state.vocabularyBooks.map((b) => b.name).filter(Boolean)
    ])];
    setSelect.innerHTML = bookNames
      .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
      .join("");
    setSelect.value = currentSet;
  }

  modal.hidden = false;
  window.kotobaScrollLock?.lock("vocab-entry-edit");
  setTimeout(() => {
    if (focusField === "hanViet") {
      $("#edit-word-hanviet")?.focus();
    } else if (!entry.vietnamese) {
      $("#edit-word-vietnamese")?.focus();
    } else {
      $("#edit-word-japanese")?.focus();
    }
  }, 30);
}

function hideEditWordModal() {
  const modal = $("#vocab-entry-edit-modal");
  if (modal) modal.hidden = true;
  window.kotobaScrollLock?.unlock("vocab-entry-edit");
}
window.hideEditWordModal = hideEditWordModal;

function suggestEditWordHanViet() {
  const jp = ($("#edit-word-japanese")?.value || "").trim();
  if (!jp) return toast("Hãy nhập từ tiếng Nhật trước.", "error");
  const hv = typeof window.kotobaLookupHanViet === "function" ? window.kotobaLookupHanViet(jp) : "";
  if (!hv) {
    toast("Từ này không chứa Kanji có âm Hán Việt gợi ý sẵn.", "info");
    $("#edit-word-hanviet")?.focus();
    return;
  }
  $("#edit-word-hanviet").value = hv;
  toast(`Đã gợi ý âm Hán Việt: ${hv}`, "success", 2000);
}

function syncWalletCoinsDisplay(pointsBalance) {
  window.kotobaSyncPointsBalance?.(pointsBalance);
}

async function runAiExampleGeneration({ japanese, reading, vietnamese, entryId, triggerBtn, onFilled }) {
  const jp = (japanese || "").trim();
  if (!jp) {
    toast("Hãy nhập từ tiếng Nhật trước khi nhờ AI tạo câu ví dụ.", "error");
    return;
  }
  await withButtonLoading(triggerBtn, "Đang tạo ví dụ…", async () => {
    try {
      const res = await api("/api/vocabulary/ai/generate-example", {
        method: "POST",
        body: JSON.stringify({
          japanese: jp,
          reading: (reading || "").trim(),
          vietnamese: (vietnamese || "").trim(),
          entryId: entryId || null
        })
      });
      onFilled?.(res);
      syncWalletCoinsDisplay(res.pointsBalance);
      window.markRewardsDirty?.();
      window.refreshDashboardStats?.({ triggerCelebration: false });
      toast(`✦ AI đã tạo câu ví dụ (−${res.coinsSpent || 100} xu · Còn ${res.pointsBalance} xu)`, "success", 3600);
    } catch (error) {
      toast(error.message || "Không thể tạo câu ví dụ bằng AI.", "error", 4500);
    }
  });
}

async function generateAiExampleForManualAdd() {
  const form = $("#vocabulary-form");
  if (!form) return;
  const jpInput = form.querySelector("[name='japanese']");
  const readInput = form.querySelector("[name='reading']");
  const hvInput = form.querySelector("[name='hanViet']");
  const viInput = form.querySelector("[name='vietnamese']");
  const exInput = form.querySelector("[name='example']");
  await runAiExampleGeneration({
    japanese: jpInput?.value,
    reading: readInput?.value,
    vietnamese: viInput?.value,
    triggerBtn: $("#manual-ai-example-btn"),
    onFilled: (res) => {
      if (exInput && res.example) exInput.value = res.example;
      if (readInput && !readInput.value.trim() && res.reading) readInput.value = res.reading;
      if (hvInput && !hvInput.value.trim() && res.hanViet) hvInput.value = res.hanViet;
      if (viInput && !viInput.value.trim() && res.vietnamese) viInput.value = res.vietnamese;
    }
  });
}

async function generateAiExampleForEditModal() {
  const id = $("#edit-word-id")?.value;
  await runAiExampleGeneration({
    japanese: $("#edit-word-japanese")?.value,
    reading: $("#edit-word-reading")?.value,
    vietnamese: $("#edit-word-vietnamese")?.value,
    entryId: id ? Number(id) : null,
    triggerBtn: $("#edit-word-ai-example-btn"),
    onFilled: (res) => {
      if ($("#edit-word-example") && res.example) $("#edit-word-example").value = res.example;
      if ($("#edit-word-reading") && !$("#edit-word-reading").value.trim() && res.reading) $("#edit-word-reading").value = res.reading;
      if ($("#edit-word-hanviet") && !$("#edit-word-hanviet").value.trim() && res.hanViet) $("#edit-word-hanviet").value = res.hanViet;
      if ($("#edit-word-vietnamese") && !$("#edit-word-vietnamese").value.trim() && res.vietnamese) $("#edit-word-vietnamese").value = res.vietnamese;
    }
  });
}

async function saveEditedWord(event) {
  event.preventDefault();
  const id = $("#edit-word-id")?.value;
  const japanese = ($("#edit-word-japanese")?.value || "").trim();
  const reading = ($("#edit-word-reading")?.value || "").trim();
  const hanViet = ($("#edit-word-hanviet")?.value || "").trim();
  const vietnamese = ($("#edit-word-vietnamese")?.value || "").trim();
  const example = ($("#edit-word-example")?.value || "").trim();
  const setName = ($("#edit-word-set")?.value || "").trim();

  if (!id || !japanese) {
    toast("Từ tiếng Nhật không được để trống.", "error");
    $("#edit-word-japanese")?.focus();
    return;
  }

  await withButtonLoading($("#edit-word-save"), "Đang lưu…", async () => {
    try {
      const updated = await api(`/api/vocabulary/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify({
          japanese,
          reading,
          hanViet,
          vietnamese,
          example,
          setName
        })
      });
      if (state.deckFilter && updated.setName && state.deckFilter !== updated.setName) {
        state.deckFilter = updated.setName;
        state.studyBook = updated.setName;
        saveActiveVocabBook(updated.setName);
      }
      await loadVocabulary(true);
      if (typeof renderQuiz === "function") renderQuiz();
      if (state.vocabTab === "study" && typeof renderStudio === "function") renderStudio();
      hideEditWordModal();
      toast(`Đã cập nhật card “${updated.japanese}”.`, "success");
    } catch (error) {
      toast(error.message || "Không thể cập nhật card từ vựng.", "error");
    }
  });
}

window.kotobaOpenEditWordModal = openEditWordModal;
