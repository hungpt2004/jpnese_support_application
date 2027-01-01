const state = {
  authenticated: false,
  name: "",
  email: "",
  avatarUrl: "",
  authProvider: "LOCAL",
  googleClientId: "",
  csrfToken: "",
  vocabulary: [],
  vocabularyBooks: [],
  communityBooks: [],
  questions: [],
  category: "all",
  authMode: "login",
  vocabTab: "list",
  cardIndex: 0,
  quizIndex: 0,
  quizOptions: [],
  quizCorrectCount: 0,
  quizAnswered: false,
  quizCompleted: false,
  quizRound: "initial",
  quizEntries: [],
  quizMistakeEntries: [],
  quizRetryEntries: [],
  quizLastAnswerCorrect: false,
  deckFilter: "",
  masteryFilter: "ALL",
  studyBook: "",
  vocabPage: 1,
  vocabAddOpen: false,
  vocabAddMode: "",
  activeView: "home",
  pendingView: "",
  pendingCategory: "",
  toastTimer: null,
  pendingImport: null,
  pendingDictionaryWord: "",
  aiMessages: [],
  aiImage: null,
  aiImageUrl: "",
  aiAttachmentName: "",
  aiAttachmentText: "",
  aiConversationId: null,
  aiRequestController: null,
  aiRequestId: null,
  aiRequestCompletion: null,
  aiGenerating: false,
  currentStudyRoomId: null,
  studyRoomPoll: null,
  studyRoomClockInterval: null,
  roomTimerInterval: null,
  roomTimerSeconds: 0,
  roomTimerRunning: false,
  roomTimerEndsAt: 0,
  roomTimerCanContinue: false,
  roomGoalHours: 0,
  roomTotalStudySeconds: 0,
  roomTotalSnapshotAt: 0,
  roomActiveCount: 0,
  roomMembers: [],
  roomMyUserId: null,
  dictionarySelectionTimer: null,
  dictionarySelectionHideTimer: null,
  dictionarySelectionRequest: 0,
  dictionarySelectionWord: "",
  dictionarySelectionCache: new Map()
};

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const shuffled = (items) => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
};

let _activeApiCount = 0;
let _globalProgressFinishTimer = null;

function beginGlobalApiLoading() {
  _activeApiCount++;
  const bar = $("#global-api-progress");
  if (!bar) return;
  clearTimeout(_globalProgressFinishTimer);
  bar.classList.remove("is-done");
  bar.classList.add("is-active");
}

function endGlobalApiLoading() {
  _activeApiCount = Math.max(0, _activeApiCount - 1);
  if (_activeApiCount > 0) return;
  const bar = $("#global-api-progress");
  if (!bar) return;
  bar.classList.remove("is-active");
  bar.classList.add("is-done");
  clearTimeout(_globalProgressFinishTimer);
  _globalProgressFinishTimer = setTimeout(() => {
    if (_activeApiCount === 0) bar.classList.remove("is-done");
  }, 240);
}

function setButtonLoading(button, isLoading, loadingLabel = "") {
  if (!button) return;
  if (isLoading) {
    if (button.dataset.loadingActive === "1") {
      if (loadingLabel) {
        const textSpan = button.querySelector(".loading-label-text");
        if (textSpan) textSpan.textContent = loadingLabel;
      }
      return;
    }
    button.dataset.loadingActive = "1";
    button.dataset.origDisabled = button.disabled ? "1" : "0";
    button.dataset.origHtml = button.innerHTML;
    const width = button.getBoundingClientRect().width;
    if (width > 0) button.style.minWidth = `${Math.ceil(width)}px`;
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    const labelHtml = loadingLabel ? `<span class="loading-label-text">${escapeHtml(loadingLabel)}</span>` : "";
    button.innerHTML = `<span class="ui-spinner" aria-hidden="true"></span>${labelHtml}`;
  } else if (button.dataset.loadingActive === "1") {
    delete button.dataset.loadingActive;
    button.classList.remove("is-loading");
    button.removeAttribute("aria-busy");
    if (button.dataset.origHtml !== undefined) {
      button.innerHTML = button.dataset.origHtml;
      delete button.dataset.origHtml;
    }
    button.style.minWidth = "";
    button.disabled = button.dataset.origDisabled === "1";
    delete button.dataset.origDisabled;
  }
}

async function withButtonLoading(button, loadingLabel, task) {
  if (button?.dataset.loadingActive === "1") return undefined;
  setButtonLoading(button, true, loadingLabel);
  try {
    return await task();
  } finally {
    setButtonLoading(button, false);
  }
}

function setBoxLoading(el, isLoading) {
  if (!el) return;
  el.classList.toggle("is-container-loading", Boolean(isLoading));
  if (isLoading) el.setAttribute("aria-busy", "true");
  else el.removeAttribute("aria-busy");
}

function signatureLoaderEmblemHtml(size = "sm") {
  const isLg = size === "lg";
  return `<span class="kotoba-enso-spinner ${isLg ? "is-lg" : ""} kotoba-keep-spin" aria-hidden="true">
    <svg class="kotoba-enso-svg kotoba-keep-spin" viewBox="0 0 40 40" fill="none">
      <circle class="enso-track" cx="20" cy="20" r="15.5" />
      <path class="enso-stroke" d="M20 4.5 A15.5 15.5 0 1 1 7.2 28.8" stroke-linecap="round" />
      <circle class="enso-dot" cx="20" cy="4.5" r="2.2" />
    </svg>
    <span class="kotoba-enso-kanji" lang="ja">言</span>
  </span>`;
}

function inlineLoadingMarkup(message = "Đang tải dữ liệu…") {
  return `<div class="inline-loading-box kotoba-sig-inline" role="status">${signatureLoaderEmblemHtml("sm")}<span class="kotoba-sig-msg">${escapeHtml(message)}</span></div>`;
}

window.kotobaSignatureLoaderHtml = (message = "Đang tải dữ liệu…", size = "sm") =>
  `<div class="inline-loading-box kotoba-sig-inline ${size === "lg" ? "is-lg" : ""}" role="status">${signatureLoaderEmblemHtml(size)}<span class="kotoba-sig-msg">${escapeHtml(message)}</span></div>`;

function hideAppBootLoader() {
  const loader = $("#app-boot-loader");
  if (!loader || loader.hidden) return;
  loader.classList.add("is-leaving");
  setTimeout(() => { loader.hidden = true; }, 260);
}

window.setButtonLoading = setButtonLoading;
window.withButtonLoading = withButtonLoading;
window.setBoxLoading = setBoxLoading;
window.inlineLoadingMarkup = inlineLoadingMarkup;

const _apiEtagCache = new Map();
const API_ETAG_CACHE_MAX = 120;
const PERSIST_CACHE_PREFIX = "kotoba_api_cache_v1:";

function apiCacheIdentityKey() {
  const raw = state.email || state.name || "anon";
  return String(raw).trim().toLowerCase() || "anon";
}

function readPersistentApiEntry(etagCacheKey) {
  if (!etagCacheKey) return null;
  try {
    const raw = localStorage.getItem(`${PERSIST_CACHE_PREFIX}${apiCacheIdentityKey()}:${etagCacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.payload === undefined) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writePersistentApiEntry(etagCacheKey, entry) {
  if (!etagCacheKey || !entry) return;
  try {
    const serialized = JSON.stringify({
      etag: entry.etag || "",
      payload: entry.payload,
      savedAt: Date.now()
    });
    if (serialized.length > 2_000_000) return; // skip overly large responses (>2MB)
    localStorage.setItem(`${PERSIST_CACHE_PREFIX}${apiCacheIdentityKey()}:${etagCacheKey}`, serialized);
  } catch {
    // quota full — ignore gracefully
  }
}

function invalidateApiCache(...keys) {
  for (const key of keys) {
    if (!key) continue;
    _apiEtagCache.delete(key);
    try {
      localStorage.removeItem(`${PERSIST_CACHE_PREFIX}${apiCacheIdentityKey()}:${key}`);
    } catch {}
  }
}

function invalidateCachesForMutation(path) {
  const p = String(path || "");
  if (p.startsWith("/api/vocabulary")) {
    invalidateApiCache("vocab-list", "vocab-books", "fc-progress", "dashboard", "rewards-summary");
  } else if (p.startsWith("/api/kanji")) {
    invalidateApiCache("kanji-mastery", "dashboard", "rewards-summary");
  } else if (p.startsWith("/api/rewards") || p.startsWith("/api/anime-cards")) {
    invalidateApiCache("rewards-summary", "dashboard");
  } else if (p.startsWith("/api/jlpt-mock")) {
    invalidateApiCache("jlpt-mock-catalog", "dashboard", "rewards-summary");
  } else if (p.startsWith("/api/profile")) {
    invalidateApiCache("dashboard");
  }
}

function clearApiClientCache() {
  _apiEtagCache.clear();
  try {
    const prefix = `${PERSIST_CACHE_PREFIX}${apiCacheIdentityKey()}:`;
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {}
}

window.clearApiClientCache = clearApiClientCache;
window.invalidateApiCache = invalidateApiCache;

async function api(path, options = {}) {
  const {
    background = false,
    silentLoading = false,
    etagCacheKey = "",
    ttlMs = 0,
    persistCache = false,
    timeoutMs = 0,
    ...fetchOptions
  } = options;
  const method = (fetchOptions.method || "GET").toUpperCase();
  const useEtagCache = method === "GET" && Boolean(etagCacheKey);
  let cachedEntry = useEtagCache ? _apiEtagCache.get(etagCacheKey) : null;
  if (!cachedEntry && useEtagCache && persistCache) {
    const persisted = readPersistentApiEntry(etagCacheKey);
    if (persisted) {
      cachedEntry = {
        etag: persisted.etag || "",
        payload: persisted.payload,
        expiresAt: ttlMs > 0 ? (Number(persisted.savedAt) || 0) + ttlMs : 0
      };
      _apiEtagCache.set(etagCacheKey, cachedEntry);
    }
  }

  if (cachedEntry && ttlMs > 0 && Date.now() < cachedEntry.expiresAt) {
    return cachedEntry.payload;
  }

  const headers = new Headers(fetchOptions.headers || {});
  if (cachedEntry?.etag) {
    headers.set("If-None-Match", cachedEntry.etag);
  }
  if (state.csrfToken && fetchOptions.method && !["GET", "HEAD"].includes(method)) {
    headers.set("X-CSRF-TOKEN", state.csrfToken);
  }
  if (fetchOptions.body && !(fetchOptions.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const trackLoading = !background && !silentLoading;
  if (trackLoading) beginGlobalApiLoading();
  const controller = timeoutMs > 0 && typeof AbortController === "function" && !fetchOptions.signal
    ? new AbortController()
    : null;
  const abortTimer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response;
  try {
    response = await fetch(path, {
      ...fetchOptions,
      headers,
      credentials: "same-origin",
      signal: controller ? controller.signal : fetchOptions.signal
    });
  } catch (error) {
    const isAbort = error?.name === "AbortError" || Boolean(controller?.signal?.aborted);
    if (isAbort) {
      if (background && cachedEntry && cachedEntry.payload !== undefined) {
        return cachedEntry.payload;
      }
      const timeoutErr = new Error("Kết nối tới máy chủ quá lâu. Vui lòng thử lại.");
      timeoutErr.name = "AbortError";
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    if (error instanceof TypeError) {
      throw new Error("Không kết nối được máy chủ. Hãy kiểm tra ứng dụng Spring Boot đang chạy; xem log trong cửa sổ Run/Terminal của backend.");
    }
    throw error;
  } finally {
    if (abortTimer) clearTimeout(abortTimer);
    if (trackLoading) endGlobalApiLoading();
  }
  if (response.status === 304 && cachedEntry) {
    const refreshedEtag = response.headers.get("ETag") || cachedEntry.etag;
    const renewed = {
      etag: refreshedEtag,
      payload: cachedEntry.payload,
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0
    };
    _apiEtagCache.set(etagCacheKey, renewed);
    if (persistCache) writePersistentApiEntry(etagCacheKey, renewed);
    return cachedEntry.payload;
  }
  const payload = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) showAuth();
    throw new Error(payload?.error || "Có lỗi xảy ra. Vui lòng thử lại.");
  }
  if (!["GET", "HEAD"].includes(method)) {
    invalidateCachesForMutation(path);
  }
  if (useEtagCache) {
    const respEtag = response.headers.get("ETag") || "";
    if (_apiEtagCache.size >= API_ETAG_CACHE_MAX && !_apiEtagCache.has(etagCacheKey)) {
      _apiEtagCache.delete(_apiEtagCache.keys().next().value);
    }
    const stored = {
      etag: respEtag,
      payload,
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0
    };
    _apiEtagCache.set(etagCacheKey, stored);
    if (persistCache) writePersistentApiEntry(etagCacheKey, stored);
  }
  return payload;
}

function portalModalsToBody() {
  const selectors = [
    ".modal-backdrop",
    ".reward-modal-backdrop",
    ".lc-modal-backdrop",
    ".cel-backdrop"
  ];
  document.querySelectorAll(selectors.join(", ")).forEach((el) => {
    if (el && el.parentElement !== document.body) {
      document.body.appendChild(el);
    }
  });
}
window.kotobaPortalModalsToBody = portalModalsToBody;

let _activeCustomDialogResolver = null;

function openCustomKotobaDialog({
  mode = "confirm",
  eyebrow = "XÁC NHẬN",
  title = "Xác nhận thao tác",
  message = "",
  confirmText = "Xác nhận",
  cancelText = "Hủy",
  tone = "primary",
  inputLabel = "Nội dung",
  defaultValue = "",
  placeholder = "",
  allowEmpty = false
} = {}) {
  portalModalsToBody();
  const backdrop = $("#kotoba-dialog-modal");
  if (!backdrop) {
    return Promise.resolve(mode === "prompt" ? null : false);
  }
  if (_activeCustomDialogResolver) {
    _activeCustomDialogResolver(mode === "prompt" ? null : false);
    _activeCustomDialogResolver = null;
  }

  const card = backdrop.querySelector(".kotoba-dialog-card");
  const iconEl = $("#kotoba-dialog-icon");
  const eyebrowEl = $("#kotoba-dialog-eyebrow");
  const titleEl = $("#kotoba-dialog-title");
  const msgEl = $("#kotoba-dialog-message");
  const inputWrap = $("#kotoba-dialog-input-wrap");
  const inputLabelEl = $("#kotoba-dialog-input-label");
  const inputEl = $("#kotoba-dialog-input");
  const cancelBtn = $("#kotoba-dialog-cancel");
  const confirmBtn = $("#kotoba-dialog-confirm");
  const closeBtn = $("#kotoba-dialog-close");

  if (card) card.classList.toggle("is-danger", tone === "danger");
  if (iconEl) iconEl.textContent = mode === "prompt" ? "✎" : tone === "danger" ? "!" : "?";
  if (eyebrowEl) eyebrowEl.textContent = eyebrow;
  if (titleEl) titleEl.textContent = title;
  if (msgEl) {
    msgEl.textContent = message || "";
    msgEl.hidden = !message;
  }

  if (inputWrap && inputEl) {
    const isPrompt = mode === "prompt";
    inputWrap.hidden = !isPrompt;
    if (inputLabelEl) inputLabelEl.textContent = inputLabel;
    inputEl.value = isPrompt ? String(defaultValue ?? "") : "";
    inputEl.placeholder = placeholder || "";
  }

  if (cancelBtn) {
    cancelBtn.textContent = cancelText || "Hủy";
    cancelBtn.hidden = !cancelText;
  }
  if (confirmBtn) {
    confirmBtn.textContent = confirmText || "Xác nhận";
    confirmBtn.classList.toggle("button-danger", tone === "danger");
    confirmBtn.classList.toggle("button-primary", tone !== "danger");
  }

  backdrop.hidden = false;
  window.kotobaScrollLock?.lock("kotoba-dialog");

  return new Promise((resolve) => {
    const finish = (result) => {
      cleanup();
      backdrop.hidden = true;
      window.kotobaScrollLock?.unlock("kotoba-dialog");
      _activeCustomDialogResolver = null;
      resolve(result);
    };

    const onConfirm = () => {
      if (mode === "prompt") {
        const val = inputEl ? inputEl.value : "";
        if (!allowEmpty && !val.trim()) {
          inputEl?.focus();
          return;
        }
        finish(val);
      } else {
        finish(true);
      }
    };

    const onCancel = () => finish(mode === "prompt" ? null : false);
    const onBackdropClick = (e) => {
      if (e.target === backdrop) onCancel();
    };
    const onKeyDown = (e) => {
      if (backdrop.hidden) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      } else if (e.key === "Enter" && mode === "prompt" && document.activeElement === inputEl) {
        e.preventDefault();
        onConfirm();
      }
    };

    const cleanup = () => {
      confirmBtn?.removeEventListener("click", onConfirm);
      cancelBtn?.removeEventListener("click", onCancel);
      closeBtn?.removeEventListener("click", onCancel);
      backdrop.removeEventListener("click", onBackdropClick);
      document.removeEventListener("keydown", onKeyDown);
    };

    _activeCustomDialogResolver = finish;
    confirmBtn?.addEventListener("click", onConfirm);
    cancelBtn?.addEventListener("click", onCancel);
    closeBtn?.addEventListener("click", onCancel);
    backdrop.addEventListener("click", onBackdropClick);
    document.addEventListener("keydown", onKeyDown);

    requestAnimationFrame(() => {
      if (mode === "prompt" && inputEl) {
        inputEl.focus();
        inputEl.select();
      } else if (tone === "danger") {
        cancelBtn?.focus();
      } else {
        confirmBtn?.focus();
      }
    });
  });
}

window.kotobaConfirm = (options = {}) => openCustomKotobaDialog({ ...options, mode: "confirm" });
window.kotobaPrompt = (options = {}) => openCustomKotobaDialog({ ...options, mode: "prompt" });

async function loadPageFragments() {
  const pageNames = ["home", "ai-tutor", "study-rooms", "kaiwa", "vocabulary", "kanji", "grammar", "translation", "community", "interview", "mail", "nippo", "jlpt-mock", "keigo"];
  const resources = ["landing", "shared-ui", ...pageNames];
  const fragments = await Promise.all(resources.map(async (name) => {
    const response = await fetch(`/pages/${name}.html?v=20270101-4`, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Không thể tải giao diện ${name} (${response.status}).`);
    return [name, await response.text()];
  }));
  const markup = Object.fromEntries(fragments);
  $("#landing-page-root").innerHTML = markup.landing;
  window.initLandingInteractions?.();
  $("#shared-ui-root").innerHTML = markup["shared-ui"];
  $("#page-container").innerHTML = pageNames.map((name) => markup[name]).join("\n");
  portalModalsToBody();
  window.kotobaTheme?.syncButtons?.();
}

function setQuestionCategory(category) {
  state.category = category;
  const chips = $("#question-categories").querySelectorAll(".filter-chip");
  chips.forEach((chip) => chip.classList.toggle("active", chip.dataset.category === category));
  if (typeof renderInterviewProgress === "function") renderInterviewProgress();
  if (typeof renderQuestions === "function") renderQuestions();
}

function toast(message, type = "info", duration = 3200) {
  const element = $("#toast");
  if (!element) return;
  const iconMap = {
    info: "言",
    success: "✓",
    error: "!",
    reward: "🪙"
  };
  const iconEl = $("#toast-icon");
  const msgEl = $("#toast-message");
  if (iconEl) iconEl.textContent = iconMap[type] || "言";
  if (msgEl) msgEl.textContent = message;
  else element.textContent = message;

  element.classList.remove("error", "success", "reward", "info");
  element.classList.add(type || "info");
  element.classList.add("show");
  clearTimeout(state.toastTimer);
  if (duration > 0) state.toastTimer = setTimeout(() => element.classList.remove("show"), duration);
}

function requestLogoutConfirmation() {
  if (!state.authenticated) return showAuth();
  const confirmToast = $("#logout-confirm-toast");
  if (!confirmToast) return performLogout();
  confirmToast.hidden = false;
  requestAnimationFrame(() => confirmToast.classList.add("is-open"));
}

function hideLogoutConfirmation() {
  const confirmToast = $("#logout-confirm-toast");
  if (!confirmToast || confirmToast.hidden) return;
  confirmToast.classList.remove("is-open");
  confirmToast.hidden = true;
}

function showApplication() {
  $("#landing-page").hidden = true;
  $(".app-shell").hidden = false;
}

function renderUserAvatar(container, displayName, avatarUrl) {
  if (!container) return;
  const fallbackChar = (displayName || "K").trim().charAt(0).toUpperCase() || "K";
  const safeUrl = typeof avatarUrl === "string" && avatarUrl.startsWith("https://") ? avatarUrl : "";
  if (!safeUrl) {
    container.classList.remove("has-photo");
    container.textContent = fallbackChar;
    return;
  }
  container.classList.add("has-photo");
  container.innerHTML = `<img src="${escapeHtml(safeUrl)}" alt="${escapeHtml(displayName || "Avatar")}" referrerpolicy="no-referrer">`;
  const img = container.querySelector("img");
  if (img) {
    img.addEventListener("error", () => {
      container.classList.remove("has-photo");
      container.textContent = fallbackChar;
    }, { once: true });
  }
}

function setAuthenticated(session) {
  state.authenticated = Boolean(session.authenticated);
  state.name = session.name || "";
  if (session.email !== undefined) state.email = session.email || "";
  state.avatarUrl = state.authenticated ? (session.avatarUrl || "") : "";
  if (session.authProvider) state.authProvider = session.authProvider;
  if (session.googleClientId !== undefined) state.googleClientId = session.googleClientId || "";
  state.csrfToken = session.csrfToken || "";
  const label = state.authenticated ? state.name : "Khách";
  $("#profile-name").textContent = label;
  $("#profile-subtitle").textContent = state.authenticated ? (state.email || "Không gian học của bạn") : "Đăng nhập để đồng bộ";
  renderUserAvatar($("#avatar"), label, state.avatarUrl);
  $("#welcome-name").textContent = state.authenticated ? label : "người học";
  $("#auth-button").textContent = state.authenticated ? "Đăng xuất" : "Đăng nhập";
  const topbarPointsBtn = $("#topbar-points-btn");
  if (topbarPointsBtn) topbarPointsBtn.hidden = !state.authenticated;
  const topbarNotifWrap = $("#topbar-notif-wrap");
  if (topbarNotifWrap) topbarNotifWrap.hidden = !state.authenticated;
  const badgeChip = $("#profile-badge-chip");
  if (badgeChip && !state.authenticated) {
    badgeChip.hidden = true;
    badgeChip.textContent = "";
  }
  window.initGoogleSignInUi?.();
  if (state.authenticated) {
    showApplication();
    window.kotobaRealtime?.connect();
    loadDashboard();
    if (typeof loadNotifications === "function") loadNotifications(true);
    if (typeof setFloatingAiWidgetVisibility === "function") setFloatingAiWidgetVisibility(true);
    if (typeof loadAiChatQuota === "function") loadAiChatQuota();
    scheduleWorkspacePrefetch();
  }
  else {
    state.email = "";
    state.authProvider = "LOCAL";
    clearApiClientCache();
    _scrollPosByView.clear();
    state.activeView = "home";
    window.hideProfileModal?.();
    window.hideEditBookModal?.();
    window.hideEditWordModal?.();
    window.kotobaRealtime?.disconnect();
    hideLogoutConfirmation();
    if (typeof setFloatingAiWidgetVisibility === "function") setFloatingAiWidgetVisibility(false);
    if (typeof resetAiQuotaUi === "function") resetAiQuotaUi();
    $("#landing-page").hidden = false;
    $(".app-shell").hidden = true;
    state.pendingView = "";
    state.pendingCategory = "";
    document.querySelectorAll(".view").forEach((section) => section.classList.toggle("active", section.id === "view-home"));
    document.querySelectorAll(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.view === "home"));
    $("#breadcrumb-current").textContent = "Tổng quan";
    state.vocabulary = [];
    if ($("#rank-profile-panel")) { $("#rank-profile-panel").hidden = true; $("#rank-profile-panel").innerHTML = ""; }
    if (typeof resetVocabularyCache === "function") resetVocabularyCache();
    if (typeof resetRewardsUi === "function") resetRewardsUi();
    if (typeof resetNotificationsUi === "function") resetNotificationsUi();
    if (typeof resetCelebrationTracking === "function") resetCelebrationTracking();
    if (typeof resetFlashcardProgressUi === "function") resetFlashcardProgressUi();
    if (typeof resetKanjiMasteryUi === "function") resetKanjiMasteryUi();
    if (typeof resetCommunityCache === "function") resetCommunityCache();
    if (typeof resetCommunityBooksCache === "function") resetCommunityBooksCache();
    if (typeof resetAiConversationsCache === "function") resetAiConversationsCache();
    if (typeof resetNippoUi === "function") resetNippoUi();
    if (typeof resetTranslationUi === "function") resetTranslationUi();
    if (typeof resetInterviewUi === "function") resetInterviewUi();
    if (typeof resetStudyRoomsUi === "function") resetStudyRoomsUi();
    if (typeof resetKaiwaUi === "function") resetKaiwaUi();
    if (typeof resetRankAndLeaderboardUi === "function") resetRankAndLeaderboardUi();
    kotobaScrollLock.releaseAll();
    resetAiChat(null);
    $("#ai-conversation-list").innerHTML = `<p class="ai-history-empty">Các cuộc trò chuyện của bạn sẽ hiện ở đây.</p>`;
    renderVocabulary();
  }
}

function yieldAnimationFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

let _prefetchStarted = false;

function scheduleWorkspacePrefetch() {
  if (_prefetchStarted || !state.authenticated) return;
  _prefetchStarted = true;

  const runQueue = async () => {
    const tasks = [
      () => (typeof loadVocabulary === "function" ? loadVocabulary(false, { background: true }) : Promise.resolve()),
      () => (typeof preloadKanjiWorkspace === "function" ? preloadKanjiWorkspace() : Promise.resolve()),
      () => (typeof preloadGrammarCatalog === "function" ? preloadGrammarCatalog() : Promise.resolve()),
      () => (typeof loadQuestions === "function" ? loadQuestions() : Promise.resolve()),
      () => (typeof window.preloadMojipittanDictionary === "function" ? window.preloadMojipittanDictionary() : Promise.resolve()),
      () => (typeof window.preloadJlptMockCatalog === "function" ? window.preloadJlptMockCatalog() : Promise.resolve()),
      () => (typeof loadRewardsSummary === "function" ? loadRewardsSummary(false) : Promise.resolve())
    ];
    let cursor = 0;
    const worker = async () => {
      while (cursor < tasks.length && state.authenticated) {
        const fn = tasks[cursor++];
        try {
          await Promise.race([
            Promise.resolve().then(fn),
            new Promise((resolve) => setTimeout(resolve, 15000))
          ]);
        } catch {
          // silent background prefetch
        }
      }
    };
    await Promise.all([worker(), worker()]);
  };

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(() => { runQueue(); }, { timeout: 350 });
  } else {
    setTimeout(runQueue, 120);
  }
}

async function init() {
  restoreDesktopSidebarState();
  // Critical path only (< 2s): load session + HTML shell fragments first; heavy catalogs stage in after paint
  const sessionPromise = api("/api/session", { timeoutMs: 15000 }).catch((error) => ({ __error: error }));
  try {
    await loadPageFragments();
    // Yield 1 frame after mounting all HTML fragments so the boot spinner keeps rotating cleanly
    await yieldAnimationFrame();
    $("#today-label").textContent = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
    initScrollReveal();
    $("#profile-button").addEventListener("click", () => state.authenticated ? window.openProfileModal?.() : showAuth());
    try {
      const session = await sessionPromise;
      if (session && session.__error) throw session.__error;
      setAuthenticated(session);
      if (!session?.authenticated) {
        preloadKanjiCatalog?.();
        preloadGrammarCatalog?.();
        loadQuestions().catch(() => {});
      }
    } catch (error) {
      toast(error.message);
    }
    bindEvents();
    kotobaAnalytics.init();
    await yieldAnimationFrame();
  } finally {
    hideAppBootLoader();
  }
}

function initScrollReveal() {
  const targets = document.querySelectorAll("[data-scroll-reveal]");
  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    targets.forEach((element) => element.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      currentObserver.unobserve(entry.target);
    });
  }, { threshold: 0.14, rootMargin: "0px 0px -35px 0px" });
  targets.forEach((element) => observer.observe(element));
}

function bindEvents() {
  document.addEventListener("pointerup", (event) => {
    if (event.target.closest("#dictionary-selection-toast")) return;
    clearTimeout(state.dictionarySelectionTimer);
    state.dictionarySelectionTimer = setTimeout(lookupSelectedJapaneseWord, 80);
  });
  document.addEventListener("keyup", (event) => {
    if (event.target.closest("#dictionary-selection-toast")) return;
    clearTimeout(state.dictionarySelectionTimer);
    state.dictionarySelectionTimer = setTimeout(lookupSelectedJapaneseWord, 80);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hideDictionarySelectionToast();
      hideLogoutConfirmation();
      closeMobileSidebar();
    }
  });
  $("#mobile-nav-toggle")?.addEventListener("click", () => {
    const open = !document.body.classList.contains("mobile-nav-open");
    setMobileSidebarOpen(open);
  });
  $("#desktop-sidebar-toggle")?.addEventListener("click", () => {
    toggleDesktopSidebarCollapsed();
  });
  $("#sidebar-collapse-btn")?.addEventListener("click", () => {
    if (window.innerWidth <= 960) {
      closeMobileSidebar();
    } else {
      toggleDesktopSidebarCollapsed();
    }
  });
  $("#sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);
  window.addEventListener("resize", () => {
    if (window.innerWidth > 960 && document.body.classList.contains("mobile-nav-open")) {
      closeMobileSidebar();
    }
  }, { passive: true });
  $("#toast-close")?.addEventListener("click", () => {
    clearTimeout(state.toastTimer);
    $("#toast")?.classList.remove("show");
  });
  $("#logout-confirm-no")?.addEventListener("click", hideLogoutConfirmation);
  $("#logout-confirm-yes")?.addEventListener("click", (event) => {
    performLogout(event.currentTarget);
  });
  $("#topbar-points-btn")?.addEventListener("click", () => {
    navigate("vocabulary");
    setVocabTab("rewards");
  });
  $("#dictionary-selection-toast").addEventListener("click", (event) => {
    if (event.target.closest("[data-dictionary-toast-close]")) hideDictionarySelectionToast();
    if (event.target.closest("[data-save-selected-word]")) saveSelectedWord();
  });
  document.querySelectorAll("[data-landing-auth]").forEach((button) => button.addEventListener("click", () => {
    state.pendingView = "";
    state.pendingCategory = "";
    setAuthMode(button.dataset.landingAuth);
    showAuth();
  }));
  const interviewNav = $(".interview-nav-item");
  const interviewNavToggle = $(".interview-nav-toggle");
  interviewNavToggle.addEventListener("click", () => {
    const expanded = interviewNavToggle.getAttribute("aria-expanded") === "true";
    interviewNavToggle.setAttribute("aria-expanded", String(!expanded));
    interviewNav.classList.toggle("open", !expanded);
  });
  $("#interview-nav-menu").addEventListener("click", (event) => {
    const option = event.target.closest("[data-interview-category]");
    if (!option) return;
    const category = option.dataset.interviewCategory;
    interviewNav.classList.remove("open");
    interviewNavToggle.setAttribute("aria-expanded", "false");
    state.pendingView = "interview";
    state.pendingCategory = category;
    if (!state.authenticated) {
      setAuthMode("login");
      showAuth();
      return;
    }
    state.pendingView = "";
    state.pendingCategory = "";
    showApplication();
    navigate("interview");
    setQuestionCategory(category);
  });
  document.addEventListener("click", (event) => {
    if (interviewNav.contains(event.target)) return;
    interviewNav.classList.remove("open");
    interviewNavToggle.setAttribute("aria-expanded", "false");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    interviewNav.classList.remove("open");
    interviewNavToggle.setAttribute("aria-expanded", "false");
  });
  document.querySelectorAll(".landing-nav a, .landing-footer a, .landing-hero-actions a").forEach((link) => link.addEventListener("click", (event) => {
    const href = link.getAttribute("href") || "";
    if (!href.startsWith("#") || href.length < 2) return;
    const target = document.querySelector(href);
    if (target) {
      event.preventDefault();
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
    }
  }));
  document.querySelectorAll(".nav-link").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.view)));
  document.querySelectorAll(".nav-group-toggle").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const group = toggle.closest(".nav-group");
      if (!group) return;
      const open = !group.classList.contains("is-open");
      group.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    });
  });
  document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.go)));
  document.querySelectorAll("[data-action='add']").forEach((button) => button.addEventListener("click", () => {
    openVocabularyAdd();
  }));
  $("#add-word-button")?.addEventListener("click", openVocabularyAdd);
  $("#open-community-books-btn")?.addEventListener("click", () => {
    navigate("community");
    selectCommunityTab("books");
  });
  $("#vocab-add-close")?.addEventListener("click", closeVocabularyAdd);
  $("#vocabulary-form")?.addEventListener("submit", saveVocabulary);
  $("#book-create-form")?.addEventListener("submit", createVocabularyBook);
  $("#my-books-list")?.addEventListener("click", handleMyBooksClick);
  $("#community-search-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    loadCommunityBooks($("#community-search")?.value || "", true);
  });
  document.querySelectorAll("[data-community-sort]").forEach((btn) => btn.addEventListener("click", () => {
    setCommunityBookSort?.(btn.dataset.communitySort);
    if (typeof communityBooksUi !== "undefined" && communityBooksUi.activeAuthorId && !$("#community-author-profile")?.hidden) {
      openAuthorBooks(communityBooksUi.activeAuthorId);
    } else {
      loadCommunityBooks($("#community-search")?.value || "", false);
    }
  }));
  $("#community-book-grid")?.addEventListener("click", (event) => handleCommunityBooksClick?.(event));
  $("#community-author-books-grid")?.addEventListener("click", (event) => handleCommunityBooksClick?.(event));
  $("#community-book-content")?.addEventListener("click", (event) => handleCommunityBooksClick?.(event));
  $("#community-author-back")?.addEventListener("click", () => loadCommunityBooks($("#community-search")?.value || "", false));
  bindCommunityEvents();
  bindNotificationEvents?.();
  $("#ai-chat-form").addEventListener("submit", sendAiMessage);
  $("#ai-chat-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("#ai-chat-form").requestSubmit();
    }
  });
  $("#ai-chat-stop").addEventListener("click", stopAiReply);
  $("#ai-new-chat").addEventListener("click", startNewAiChat);
  $("#ai-attach-toggle").addEventListener("click", toggleAiAttachMenu);
  $("#ai-attach-menu").addEventListener("click", (event) => {
    const option = event.target.closest("[data-ai-picker]");
    if (!option) return;
    $("#ai-attach-menu").hidden = true;
    $("#ai-attach-toggle").setAttribute("aria-expanded", "false");
    const picker = { image: "#ai-chat-image", file: "#ai-chat-file", camera: "#ai-chat-camera" }[option.dataset.aiPicker];
    if (picker) $(picker).click();
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest(".ai-attach-wrap")) return;
    $("#ai-attach-menu").hidden = true;
    $("#ai-attach-toggle").setAttribute("aria-expanded", "false");
  });
  ["#ai-chat-image", "#ai-chat-file", "#ai-chat-camera"].forEach((selector) => $(selector).addEventListener("change", selectAiAttachment));
  $("#ai-chat-input").addEventListener("input", resizeAiComposer);
  $("#ai-image-remove").addEventListener("click", removeAiImage);
  $("#ai-conversation-list").addEventListener("click", handleAiConversationListClick);
  $("#ai-chat-messages").addEventListener("click", (event) => {
    const prompt = event.target.closest("[data-ai-prompt]");
    if (prompt) {
      $("#ai-chat-input").value = prompt.dataset.aiPrompt;
      $("#ai-chat-input").focus();
      return;
    }
    const edit = event.target.closest("[data-edit-ai-msg]");
    if (edit) editAiMessage(Number(edit.dataset.editAiMsg));
  });
  $("#study-room-create-form").addEventListener("submit", createStudyRoom);
  $("#study-room-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-join-study-room]");
    if (button) joinStudyRoom(Number(button.dataset.joinStudyRoom), button);
  });
  $("#study-room-refresh").addEventListener("click", (event) => loadStudyRooms(event.currentTarget, true));
  $("#study-room-back").addEventListener("click", showStudyRoomLobby);
  $("#study-room-leave").addEventListener("click", toggleStudyRoomMembership);
  $("#room-timer-toggle").addEventListener("click", toggleStudyRoomTimer);
  $("#room-timer-minutes").addEventListener("change", () => {
    if (!state.roomTimerRunning) state.roomTimerCanContinue = false;
  });
  $("#community-back")?.addEventListener("click", () => {
    if (typeof goBackFromCommunityBookDetail === "function") goBackFromCommunityBookDetail();
    else {
      if ($("#community-book-detail")) $("#community-book-detail").hidden = true;
      if ($("#community-library")) $("#community-library").hidden = false;
    }
  });
  $("#file-input").addEventListener("change", importVocabulary);
  document.querySelectorAll("[data-add-mode]").forEach((button) => button.addEventListener("click", () => setVocabularyAddMode(button.dataset.addMode)));
  $("#vocabulary-ai-form").addEventListener("submit", buildAiPreview);
  $("#import-add-row").addEventListener("click", () => {
    if (!state.pendingImport) return;
    const list = state.pendingImport.entries || (state.pendingImport.entries = []);
    list.push({ japanese: "", reading: "", hanViet: "", vietnamese: "", example: "" });
    state.pendingImport.search = "";
    state.pendingImport.onlyMissing = false;
    state.pendingImport.page = Math.max(1, Math.ceil(list.length / (state.pendingImport.pageSize || 50)));
    if ($("#import-preview-search")) $("#import-preview-search").value = "";
    if ($("#import-preview-missing-only")) $("#import-preview-missing-only").checked = false;
    renderImportPreview();
  });
  $("#import-cancel").addEventListener("click", closeImportPreview);
  $("#import-confirm").addEventListener("click", confirmVocabularyImport);
  $("#import-ai-enrich").addEventListener("click", enrichImportPreview);
  $("#deck-filter").addEventListener("change", (event) => {
    if (window.kotobaVocabTextbooks?.handleSelectChangeValue?.(event.target.value)) return;
    if (typeof setActiveVocabBook === "function") {
      setActiveVocabBook(event.target.value);
    } else {
      state.deckFilter = event.target.value;
      state.studyBook = event.target.value;
      state.vocabPage = 1;
      state.cardIndex = 0;
      resetQuiz();
      renderVocabulary();
    }
  });
  ["#flashcard-book-select", "#quiz-book-select"].forEach((selector) => $(selector)?.addEventListener("change", (event) => {
    if (window.kotobaVocabTextbooks?.handleSelectChangeValue?.(event.target.value)) return;
    if (typeof setActiveVocabBook === "function") {
      setActiveVocabBook(event.target.value);
    } else {
      state.studyBook = event.target.value;
      state.deckFilter = event.target.value;
      state.cardIndex = 0;
      $("#flashcard")?.classList.remove("flipped");
      resetQuiz();
      renderBookSelectors();
      renderFlashcard();
      renderQuiz();
    }
  }));
  $("#auth-button").addEventListener("click", () => state.authenticated ? requestLogoutConfirmation() : showAuth());
  $("#modal-close").addEventListener("click", hideAuth);
  $("#auth-modal").addEventListener("click", (event) => { if (event.target === $("#auth-modal")) hideAuth(); });
  document.querySelectorAll("[data-auth-mode]").forEach((button) => button.addEventListener("click", () => setAuthMode(button.dataset.authMode)));
  $("#auth-form").addEventListener("submit", submitAuth);
  $("#dictionary-form").addEventListener("submit", lookupDictionary);
  document.querySelectorAll("[data-vocab-back]").forEach((button) => button.addEventListener("click", () => setVocabTab("list")));
  document.querySelectorAll("[data-vocab-tab]").forEach((button) => button.addEventListener("click", () => setVocabTab(button.dataset.vocabTab)));
  document.querySelectorAll("[data-jlpt-tab]").forEach((button) => button.addEventListener("click", () => {
    const activeTab = button.dataset.jlptTab;
    document.querySelectorAll("[data-jlpt-tab]").forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll("[data-jlpt-section]").forEach((section) => {
      section.hidden = section.dataset.jlptSection !== activeTab;
    });
  }));
  // Flashcard flip & swipe are handled by the Quizlet swipe engine in vocabulary.js
  $("#card-prev")?.addEventListener("click", () => moveCard(-1));
  $("#card-next")?.addEventListener("click", () => moveCard(1));
  $("#quiz-next").addEventListener("click", advanceQuiz);
  $("#quiz-options").addEventListener("click", answerQuiz);
  $("#vocab-list")?.addEventListener("click", (event) => {
    const speakBtn = event.target.closest("[data-speak-word]");
    if (speakBtn && typeof speakJapaneseText === "function") {
      speakJapaneseText(speakBtn.dataset.speakWord);
      return;
    }
    const button = event.target.closest("[data-analyze-word]");
    if (button) analyzeVocabularyEntry(button);
  });
  $("#question-categories")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    setQuestionCategory(button.dataset.category);
  });
  if (typeof bindProfileAndGoogleAuthEvents === "function") bindProfileAndGoogleAuthEvents();
  if (typeof bindVocabularyWorkspaceExtras === "function") bindVocabularyWorkspaceExtras();
  if (typeof bindKanjiEvents === "function") bindKanjiEvents();
  if (typeof bindGrammarEvents === "function") bindGrammarEvents();
  if (typeof bindVocabGameEvents === "function") bindVocabGameEvents();
  if (typeof bindStudyRoomExtras === "function") bindStudyRoomExtras();
  if (typeof bindKaiwaEvents === "function") bindKaiwaEvents();
  if (typeof bindMailComposerEvents === "function") bindMailComposerEvents();
  if (typeof bindNippoEvents === "function") bindNippoEvents();
  if (typeof bindTranslationEvents === "function") bindTranslationEvents();
  if (typeof bindInterviewExtras === "function") bindInterviewExtras();
  if (typeof bindFloatingAiWidgetEvents === "function") bindFloatingAiWidgetEvents();
  setVocabularyAddMode(state.vocabAddMode);
}

const _scrollLockKeys = new Set();
let _scrollLockSavedY = 0;
let _scrollLockActive = false;
const _scrollPosByView = new Map();

function scrollInstantTo(y) {
  const root = document.documentElement;
  const prevBehavior = root.style.scrollBehavior;
  root.style.scrollBehavior = "auto";
  window.scrollTo(0, Math.max(0, Number(y) || 0));
  root.style.scrollBehavior = prevBehavior;
}

const kotobaScrollLock = {
  lock(key = "default") {
    const k = String(key || "default");
    _scrollLockKeys.add(k);
    if (_scrollLockActive) return;
    _scrollLockActive = true;
    _scrollLockSavedY = window.scrollY || window.pageYOffset || 0;
    document.body.style.top = `-${_scrollLockSavedY}px`;
    document.body.classList.add("kotoba-scroll-locked");
  },
  unlock(key = "default") {
    const k = String(key || "default");
    _scrollLockKeys.delete(k);
    if (!_scrollLockActive || _scrollLockKeys.size > 0) return;
    _scrollLockActive = false;
    const restoreY = _scrollLockSavedY;
    document.body.classList.remove("kotoba-scroll-locked");
    document.body.style.top = "";
    scrollInstantTo(restoreY);
  },
  releaseAll() {
    _scrollLockKeys.clear();
    const wasLocked = _scrollLockActive;
    _scrollLockActive = false;
    document.body.classList.remove("kotoba-scroll-locked", "mobile-nav-open", "kanji-modal-open");
    document.body.style.top = "";
    if (wasLocked) scrollInstantTo(_scrollLockSavedY);
  },
  isLocked() {
    return _scrollLockActive;
  },
  activeCount() {
    return _scrollLockKeys.size;
  }
};
window.kotobaScrollLock = kotobaScrollLock;

const SIDEBAR_COLLAPSED_STORAGE_KEY = "kotoba_sidebar_collapsed_v1";

function setDesktopSidebarCollapsed(collapsed) {
  const isCollapsed = Boolean(collapsed);
  document.body.classList.toggle("sidebar-collapsed", isCollapsed);
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, isCollapsed ? "1" : "0");
  } catch {}
  const topToggle = $("#desktop-sidebar-toggle");
  const sideBtn = $("#sidebar-collapse-btn");
  if (topToggle) {
    topToggle.setAttribute("aria-expanded", String(!isCollapsed));
    topToggle.title = isCollapsed ? "Mở thanh bên" : "Thu gọn thanh bên";
  }
  if (sideBtn) {
    sideBtn.textContent = isCollapsed ? "»" : "«";
    sideBtn.setAttribute("aria-label", isCollapsed ? "Mở thanh bên" : "Thu gọn thanh bên");
  }
}

function toggleDesktopSidebarCollapsed() {
  setDesktopSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"));
}

function restoreDesktopSidebarState() {
  try {
    if (localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "1") {
      setDesktopSidebarCollapsed(true);
    }
  } catch {}
}

function setMobileSidebarOpen(open) {
  const isOpen = Boolean(open);
  const wasOpen = document.body.classList.contains("mobile-nav-open");
  document.body.classList.toggle("mobile-nav-open", isOpen);
  const toggle = $("#mobile-nav-toggle");
  const backdrop = $("#sidebar-backdrop");
  if (toggle) toggle.setAttribute("aria-expanded", String(isOpen));
  if (backdrop) backdrop.hidden = !isOpen;
  if (isOpen && !wasOpen) kotobaScrollLock.lock("mobile-nav");
  else if (!isOpen && wasOpen) kotobaScrollLock.unlock("mobile-nav");
}

function closeMobileSidebar() {
  setMobileSidebarOpen(false);
}

function navigate(view) {
  closeMobileSidebar();
  if (!state.authenticated) {
    state.pendingView = view;
    setAuthMode("login");
    showAuth();
    return;
  }
  if (view === "conversation") view = "jlpt-mock";
  const titles = {
    home: "Tổng quan",
    vocabulary: "Từ vựng",
    kanji: "Học Kanji",
    grammar: "Ngữ pháp JLPT",
    translation: "Luyện dịch Nhật–Việt",
    community: "Cộng đồng",
    interview: "Luyện phỏng vấn",
    mail: "Soạn mail Nhật",
    nippo: "Viết Nippo",
    "jlpt-mock": "Thi thử JLPT",
    "ai-tutor": "Gia sư AI",
    "study-rooms": "Phòng học chung",
    kaiwa: "Gọi Kaiwa Realtime",
    keigo: "Mẹo nhỏ thi JLPT"
  };
  if (!titles[view]) view = "home";
  const prevView = state.activeView || "home";
  const viewChanged = prevView !== view;
  if (viewChanged && !kotobaScrollLock.isLocked()) {
    _scrollPosByView.set(prevView, window.scrollY || window.pageYOffset || 0);
  }
  state.activeView = view;
  if (viewChanged) {
    window.flushFlashcardProgressKeepalive?.();
    window.flushKanjiFlashcardProgressKeepalive?.();
    kotobaAnalytics.trackPageView(`/${view}`);
  }

  document.querySelectorAll(".view").forEach((section) => section.classList.toggle("active", section.id === `view-${view}`));
  document.querySelectorAll(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.view === view));
  document.querySelectorAll(".nav-group").forEach((group) => {
    const hasActive = Boolean(group.querySelector(`.nav-link[data-view="${view}"]`));
    group.classList.toggle("has-active-child", hasActive);
    if (hasActive) {
      group.classList.add("is-open");
      group.querySelector(".nav-group-toggle")?.setAttribute("aria-expanded", "true");
    }
  });
  $("#breadcrumb-current").textContent = titles[view];

  if (viewChanged && !kotobaScrollLock.isLocked()) {
    const savedY = _scrollPosByView.get(view) || 0;
    requestAnimationFrame(() => scrollInstantTo(savedY));
  }

  if (view === "vocabulary") {
    window.kotobaVocabTextbooks?.init?.();
    loadVocabulary(false);
    if (typeof loadRewardsSummary === "function") loadRewardsSummary(false);
  } else if (typeof stopAllGameTimers === "function") {
    stopAllGameTimers();
  }
  if (view === "kanji" && typeof loadKanjiWorkspace === "function") loadKanjiWorkspace();
  if (view === "grammar" && typeof loadGrammarWorkspace === "function") loadGrammarWorkspace();
  if (view === "jlpt-mock" && typeof loadJlptMockWorkspace === "function") loadJlptMockWorkspace();
  if (view === "community") {
    const activeTab = typeof communityUi !== "undefined" ? (communityUi.activeTab || "forum") : "forum";
    selectCommunityTab(activeTab);
  }
  if (view === "ai-tutor") {
    if (typeof setFloatingAiWidgetOpen === "function") setFloatingAiWidgetOpen(false);
    loadAiConversations(false);
    if (typeof loadAiChatQuota === "function") loadAiChatQuota(false);
  }
  if (view === "study-rooms") loadStudyRooms(null, false);
  if (view !== "study-rooms" && typeof stopTrainAnimationLoop === "function") stopTrainAnimationLoop();
  if (view === "kaiwa" && typeof loadKaiwaHub === "function") loadKaiwaHub({ force: false });
  if (view === "mail" && typeof initMailComposerView === "function") initMailComposerView();
  if (view === "nippo" && typeof loadNippoMonth === "function") loadNippoMonth(false);
  if (view === "translation" && typeof loadTranslationMonth === "function") loadTranslationMonth(false);
  if (view === "interview") {
    if (typeof loadInterviewAiStatus === "function") loadInterviewAiStatus();
    if (typeof loadInterviewProgress === "function") loadInterviewProgress(false);
  }
  if (view === "home") {
    if (typeof initHomeQuoteCard === "function") initHomeQuoteCard();
    if (typeof refreshDashboardStats === "function") refreshDashboardStats({ triggerCelebration: false, force: false });
    if (typeof loadLeaderboard === "function") loadLeaderboard(undefined, false);
  }
}

function showAuth() {
  const modal = $("#auth-modal");
  if (!modal) return;
  modal.hidden = false;
  kotobaScrollLock.lock("auth-modal");
  $("#auth-form [name='email']")?.focus();
}

function hideAuth() {
  const modal = $("#auth-modal");
  if (modal) modal.hidden = true;
  kotobaScrollLock.unlock("auth-modal");
  if (!state.authenticated) {
    $("#landing-page").hidden = false;
    $(".app-shell").hidden = true;
  }
}

function setAuthMode(mode) {
  state.authMode = mode;
  document.querySelectorAll("[data-auth-mode]").forEach((button) => button.classList.toggle("active", button.dataset.authMode === mode));
  const registering = mode === "register";
  $("#auth-title").textContent = registering ? "Bắt đầu hành trình" : "Chào mừng trở lại";
  $(".auth-description").textContent = registering ? "Tạo tài khoản để lưu từ vựng và tiến độ học tập của bạn." : "Đăng nhập để tiếp tục hành trình học tiếng Nhật.";
  $("#name-field").hidden = !registering;
  $("#auth-form [name='name']").required = registering;
  $("#auth-form [name='password']").autocomplete = registering ? "new-password" : "current-password";
  $("#auth-submit").innerHTML = registering ? "Tạo tài khoản <span>→</span>" : "Đăng nhập <span>→</span>";
}

function applySuccessfulAuthSession(session, message) {
  setAuthenticated(session);
  hideAuth();
  if (state.pendingView) {
    const destination = state.pendingView;
    const category = state.pendingCategory;
    state.pendingView = "";
    state.pendingCategory = "";
    navigate(destination);
    if (destination === "interview" && category) setQuestionCategory(category);
    if (destination === "vocabulary" && state.pendingDictionaryWord) {
      $("#vocabulary-form [name='japanese']").value = state.pendingDictionaryWord;
      $("#vocabulary-form [name='japanese']").focus();
      state.pendingDictionaryWord = "";
    }
  }
  toast(message, "success");
}

async function submitAuth(event) {
  event.preventDefault();
  const formEl = event.currentTarget;
  const submitBtn = $("#auth-submit");
  if (submitBtn?.dataset.loadingActive === "1") return;

  const isRegister = state.authMode === "register";
  const form = new FormData(formEl);
  const body = Object.fromEntries(form.entries());
  const path = isRegister ? "/api/auth/register" : "/api/auth/login";
  const tabs = [...document.querySelectorAll("[data-auth-mode]")];
  const inputs = [...formEl.querySelectorAll("input")];
  tabs.forEach((tab) => { tab.disabled = true; });
  inputs.forEach((input) => { input.readOnly = true; });

  await withButtonLoading(submitBtn, isRegister ? "Đang tạo tài khoản…" : "Đang đăng nhập…", async () => {
    try {
      const session = await api(path, { method: "POST", body: JSON.stringify(body) });
      applySuccessfulAuthSession(session, isRegister ? "Tài khoản đã sẵn sàng. よろしくお願いします！" : "Đăng nhập thành công.");
    } catch (error) {
      toast(error.message, "error");
    } finally {
      tabs.forEach((tab) => { tab.disabled = false; });
      inputs.forEach((input) => { input.readOnly = false; });
    }
  });
}

async function logout() {
  return requestLogoutConfirmation();
}

async function performLogout(triggerBtn = $("#logout-confirm-yes")) {
  if (!state.authenticated) return showAuth();
  const stayBtn = $("#logout-confirm-no");
  if (stayBtn) stayBtn.disabled = true;
  await withButtonLoading(triggerBtn, "Đang đăng xuất…", async () => {
    try {
      if (state.aiGenerating) await stopAiReply();
      if (typeof flushFlashcardProgressBeforeLogout === "function") await flushFlashcardProgressBeforeLogout();
      if (typeof window.flushKanjiFlashcardProgressBeforeLogout === "function") await window.flushKanjiFlashcardProgressBeforeLogout();
      await api("/api/auth/logout", { method: "POST" });
      if (typeof stopTrainAnimationLoop === "function") stopTrainAnimationLoop();
      navigate("home");
      setAuthenticated({ authenticated: false });
      const session = await api("/api/session");
      state.csrfToken = session.csrfToken;
      toast("Đã đăng xuất thành công. Hẹn gặp lại bạn nhé! またね 👋", "success", 4200);
    } catch (error) {
      toast(error.message, "error");
    } finally {
      if (stayBtn) stayBtn.disabled = false;
      hideLogoutConfirmation();
    }
  });
}

async function loadDashboard({ triggerCelebration = false, allowDailyFlame = true } = {}) {
  setBoxLoading($("#rank-profile-panel"), true);
  try {
    const dashboard = await api("/api/dashboard", {
      etagCacheKey: "dashboard",
      persistCache: true,
      ttlMs: 45_000,
      timeoutMs: 18000
    });
    if (typeof window.syncDashboardState === "function") {
      window.syncDashboardState(dashboard, { triggerCelebration, allowDailyFlame });
      return dashboard;
    }
    $("#vocabulary-count").textContent = dashboard.vocabularyCount;
    $("#nav-count").textContent = dashboard.vocabularyCount;
    $("#question-count").textContent = dashboard.questions;
    $("#interview-count").textContent = dashboard.questions;
    const points = Number(dashboard.pointsBalance) || 0;
    window.kotobaSyncPointsBalance?.(points);
    if ($("#home-vocab-pill")) $("#home-vocab-pill").textContent = dashboard.vocabularyCount;
    if ($("#home-question-pill")) $("#home-question-pill").textContent = dashboard.questions;
    const badgeChip = $("#profile-badge-chip");
    if (badgeChip) {
      if (dashboard.equippedBadgeIcon) {
        badgeChip.textContent = dashboard.equippedBadgeIcon;
        badgeChip.title = dashboard.rank || "Huy hiệu Kotoba";
        badgeChip.hidden = false;
      } else {
        badgeChip.hidden = true;
      }
    }
    const unreadNotifs = Number(dashboard.unreadNotificationCount) || 0;
    if (typeof updateNotificationBadge === "function") updateNotificationBadge(unreadNotifs);
    renderLoginStreak(dashboard.streak);
    if (typeof window.renderRankProfileCard === "function") {
      window.renderRankProfileCard(dashboard.rankInfo, dashboard.name, dashboard.streak);
    }
    if ($("#home-streak-pill") && dashboard.streak) {
      $("#home-streak-pill").textContent = Number(dashboard.streak.currentStreak) || 0;
    }
    return dashboard;
  } catch (error) {
    toast(error.message, "error");
    return null;
  } finally {
    setBoxLoading($("#rank-profile-panel"), false);
  }
}

function renderLoginStreak(streak) {
  if (!streak) return;
  const current = Number(streak.currentStreak) || 0;
  $("#streak-current").textContent = current;
  $("#streak-longest").textContent = Number(streak.longestStreak) || 0;
  $("#streak-total").textContent = Number(streak.totalActiveDays) || 0;
  $("#sidebar-streak").innerHTML = `<span>続</span> ${current} ngày liên tiếp`;
  $("#streak-today-status").textContent = streak.activeToday
    ? "Tuyệt vời! Hôm nay bạn đã điểm danh — hãy giữ nhịp nhé."
    : "Đăng nhập hôm nay để giữ chuỗi của bạn.";
  $("#streak-timezone").textContent = `Ngày tính theo giờ máy chủ (${streak.timeZone})`;

  const activeDates = new Set(streak.activeDates || []);
  $("#streak-year-count").textContent = `${activeDates.size} ngày hoạt động trong năm qua`;
  const firstDay = new Date(`${streak.windowStart}T12:00:00`);
  firstDay.setDate(firstDay.getDate() - (firstDay.getDay() + 6) % 7);
  const windowStart = new Date(`${streak.windowStart}T12:00:00`);
  const lastDay = new Date(`${streak.today}T12:00:00`);
  const weekColumns = [];
  const monthLabels = [];
  let visibleMonth = "";
  let week = [];

  const gridEnd = new Date(lastDay);
  gridEnd.setDate(gridEnd.getDate() + (7 - (gridEnd.getDay() + 6) % 7) % 7);
  for (let date = new Date(firstDay); date <= gridEnd; date.setDate(date.getDate() + 1)) {
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    if (date.getDay() === 1 && week.length) {
      weekColumns.push(week);
      week = [];
    }
    const withinWindow = date >= windowStart && date <= lastDay;
    const monthKey = `${date.getFullYear()}-${date.getMonth()}`;
    if (withinWindow && monthKey !== visibleMonth) {
      visibleMonth = monthKey;
      const column = weekColumns.length + 1;
      if (!monthLabels.length || monthLabels[monthLabels.length - 1].column !== column) {
        const label = new Intl.DateTimeFormat("vi-VN", { month: "short" }).format(date);
        monthLabels.push({ column, label });
      }
    }
    if (withinWindow) {
      const active = activeDates.has(dateKey);
      week.push(`<span class="streak-day${active ? " is-active" : ""}" role="gridcell" aria-label="${dateKey}: ${active ? "Đã đăng nhập" : "Chưa đăng nhập"}" title="${dateKey}: ${active ? "Đã đăng nhập" : "Chưa đăng nhập"}"></span>`);
    } else {
      week.push('<span class="streak-day streak-day-empty" aria-hidden="true"></span>');
    }
  }
  if (week.length) weekColumns.push(week);

  const grid = $("#streak-grid");
  const months = $("#streak-months");
  grid.style.gridTemplateColumns = `repeat(${weekColumns.length}, 12px)`;
  grid.innerHTML = weekColumns.map((days) => days.join("")).join("");
  months.style.gridTemplateColumns = `repeat(${weekColumns.length}, 12px)`;
  months.innerHTML = monthLabels
    .map(({ column, label }) => `<span style="grid-column:${column}">${label}</span>`)
    .join("");
}

/* =====================================================================
   LIGHTWEIGHT WEB ANALYTICS TELEMETRY (VISITS · PAGE VIEWS · STUDY TIME)
   ===================================================================== */
const kotobaAnalytics = (() => {
  const VISITOR_KEY = "kotoba_visitor_id_v1";
  const SESSION_KEY = "kotoba_visit_session_v1";
  let currentPath = "/";
  let segmentStartedAt = Date.now();
  let lastInteractionAt = Date.now();
  let initialized = false;
  let timerId = null;

  function makeId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID().replace(/-/g, "");
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }

  function getVisitorId() {
    try {
      let id = localStorage.getItem(VISITOR_KEY);
      if (!id) {
        id = makeId();
        localStorage.setItem(VISITOR_KEY, id);
      }
      return id;
    } catch {
      return makeId();
    }
  }

  function getSessionId() {
    try {
      let id = sessionStorage.getItem(SESSION_KEY);
      if (!id) {
        id = makeId();
        sessionStorage.setItem(SESSION_KEY, id);
      }
      return id;
    } catch {
      return makeId();
    }
  }

  function detectDevice() {
    const w = window.innerWidth || 1280;
    if (w <= 680) return "mobile";
    if (w <= 1024) return "tablet";
    return "desktop";
  }

  function sendEvents(events, useBeacon = false) {
    if (!Array.isArray(events) || !events.length) return;
    const payload = JSON.stringify({
      visitorId: getVisitorId(),
      sessionId: getSessionId(),
      events
    });
    if (useBeacon && typeof navigator.sendBeacon === "function") {
      try {
        navigator.sendBeacon("/api/analytics/track", new Blob([payload], { type: "application/json" }));
        return;
      } catch {
        // fallback to fetch below
      }
    }
    fetch("/api/analytics/track", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true
    }).catch(() => {});
  }

  function flushStudyDuration(useBeacon = false) {
    const now = Date.now();
    const isVisible = document.visibilityState === "visible";
    const idleMs = now - lastInteractionAt;
    const elapsedSec = Math.floor((now - segmentStartedAt) / 1000);
    segmentStartedAt = now;
    if (!state.authenticated || elapsedSec < 5) return;
    // Cap idle background tabs so study duration stays accurate
    const cappedSec = (!isVisible || idleMs > 180_000) ? Math.min(elapsedSec, 60) : Math.min(elapsedSec, 300);
    if (cappedSec < 5) return;
    sendEvents([{
      eventType: "STUDY_DURATION",
      pagePath: currentPath,
      durationSeconds: cappedSec,
      deviceType: detectDevice()
    }], useBeacon);
  }

  function trackPageView(path) {
    const nextPath = String(path || "/").startsWith("/") ? String(path) : `/${path}`;
    flushStudyDuration(false);
    currentPath = nextPath;
    segmentStartedAt = Date.now();
    sendEvents([{
      eventType: "PAGE_VIEW",
      pagePath: currentPath,
      deviceType: detectDevice()
    }], false);
  }

  function init() {
    if (initialized) return;
    initialized = true;
    const initialPath = state.authenticated ? `/${state.activeView || "home"}` : "/landing";
    currentPath = initialPath;
    segmentStartedAt = Date.now();
    lastInteractionAt = Date.now();

    const visitFlagKey = `${SESSION_KEY}_sent`;
    const events = [];
    let visitSent = false;
    try { visitSent = sessionStorage.getItem(visitFlagKey) === "1"; } catch {}
    if (!visitSent) {
      events.push({ eventType: "VISIT", pagePath: initialPath, deviceType: detectDevice() });
      try { sessionStorage.setItem(visitFlagKey, "1"); } catch {}
    }
    events.push({ eventType: "PAGE_VIEW", pagePath: initialPath, deviceType: detectDevice() });
    sendEvents(events, false);

    const markActive = () => { lastInteractionAt = Date.now(); };
    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        flushStudyDuration(true);
      } else {
        segmentStartedAt = Date.now();
        lastInteractionAt = Date.now();
      }
    });
    window.addEventListener("pagehide", () => flushStudyDuration(true));
    timerId = setInterval(() => {
      if (document.visibilityState === "visible") flushStudyDuration(false);
    }, 60_000);
  }

// Shared lightweight Web Audio API sound effects across Kanji, Vocabulary, Study Studio & JLPT Mock
const kotobaSound = (() => {
  const STORAGE_KEY = "kotoba_quiz_sound_v1";
  let audioCtx = null;
  let enabled = true;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "false") enabled = false;
  } catch {}

  function ensureContext() {
    if (audioCtx) {
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      return audioCtx;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    return audioCtx;
  }

  function unlockAudioOnce() {
    const ctx = ensureContext();
    if (ctx && ctx.state === "running") {
      document.removeEventListener("pointerdown", unlockAudioOnce, true);
      document.removeEventListener("keydown", unlockAudioOnce, true);
    }
  }
  ["pointerdown", "keydown"].forEach((evt) => {
    document.addEventListener(evt, unlockAudioOnce, { capture: true, passive: true });
  });

  function note(ctx, now, freq, startOffset, duration, wave = "triangle", peakGain = 0.085, endFreq = null) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + startOffset + duration);
    }
    gain.gain.setValueAtTime(0.0008, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.025);
  }

  function syncButtons() {
    document.querySelectorAll(".js-sound-toggle, #game-sound-toggle").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(enabled));
      btn.classList.toggle("is-muted", !enabled);
      if (btn.id === "game-sound-toggle") {
        btn.textContent = enabled ? "🔊 Âm thanh: Bật" : "🔇 Âm thanh: Tắt";
      } else {
        btn.textContent = enabled ? "🔊 Âm thanh: Bật" : "🔇 Tắt âm";
      }
    });
    if (typeof gameState !== "undefined" && gameState && typeof gameState === "object") {
      gameState.soundEnabled = enabled;
    }
  }

  function dispatchNotes(ctx, type) {
    const now = ctx.currentTime;
    if (type === "correct") {
      note(ctx, now, 523.25, 0.00, 0.11, "triangle", 0.10); // C5
      note(ctx, now, 659.25, 0.055, 0.13, "triangle", 0.105); // E5
      note(ctx, now, 783.99, 0.11, 0.19, "sine", 0.085);     // G5 shimmer
    } else if (type === "combo-2") {
      note(ctx, now, 587.33, 0.00, 0.10, "triangle", 0.10); // D5
      note(ctx, now, 739.99, 0.055, 0.12, "triangle", 0.105); // F#5
      note(ctx, now, 880.00, 0.11, 0.18, "sine", 0.095);     // A5
    } else if (type === "combo-4") {
      note(ctx, now, 587.33, 0.00, 0.09, "triangle", 0.095);
      note(ctx, now, 739.99, 0.05, 0.10, "triangle", 0.10);
      note(ctx, now, 880.00, 0.10, 0.12, "triangle", 0.105);
      note(ctx, now, 1174.66, 0.15, 0.22, "sine", 0.10);    // D6 sparkle
    } else if (type === "combo-7") {
      note(ctx, now, 659.25, 0.00, 0.08, "triangle", 0.095);  // E5
      note(ctx, now, 830.61, 0.045, 0.09, "triangle", 0.10);// G#5
      note(ctx, now, 987.77, 0.09, 0.11, "triangle", 0.105);  // B5
      note(ctx, now, 1318.51, 0.135, 0.15, "sine", 0.11);   // E6
      note(ctx, now, 1661.22, 0.18, 0.22, "sine", 0.08);    // G#6
    } else if (type === "wrong") {
      note(ctx, now, 392.00, 0.00, 0.13, "triangle", 0.115, 293.66);
      note(ctx, now, 277.18, 0.10, 0.22, "sawtooth", 0.068, 196.00);
    } else if (type === "victory") {
      note(ctx, now, 523.25, 0.00, 0.12, "triangle", 0.09);
      note(ctx, now, 659.25, 0.08, 0.12, "triangle", 0.09);
      note(ctx, now, 783.99, 0.16, 0.15, "triangle", 0.095);
      note(ctx, now, 1046.50, 0.24, 0.34, "sine", 0.105);
      note(ctx, now, 1318.51, 0.28, 0.30, "sine", 0.055);
    } else if (type === "flag" || type === "note") {
      note(ctx, now, 698.46, 0.00, 0.06, "sine", 0.045, 880);
    } else {
      note(ctx, now, 520.00, 0.00, 0.05, "sine", 0.04, 640);
    }
  }

  function play(type = "correct") {
    if (!enabled) return;
    try {
      const ctx = ensureContext();
      if (!ctx) return;
      if (ctx.state === "suspended") {
        ctx.resume().then(() => dispatchNotes(ctx, type)).catch(() => {});
        return;
      }
      dispatchNotes(ctx, type);
    } catch {
      // Ignore Web Audio blocks when autoplay not yet unlocked
    }
  }

  function playQuizOutcome(correct, streak = 0) {
    if (!correct) {
      play("wrong");
      return;
    }
    const s = Number(streak) || 0;
    if (s >= 7) play("combo-7");
    else if (s >= 4) play("combo-4");
    else if (s >= 2) play("combo-2");
    else play("correct");
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    try { localStorage.setItem(STORAGE_KEY, String(enabled)); } catch {}
    syncButtons();
    if (enabled) play("click");
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest(".js-sound-toggle")) {
      toggle();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncButtons);
  } else {
    setTimeout(syncButtons, 0);
  }

  return {
    isEnabled: () => enabled,
    setEnabled,
    toggle,
    syncButtons,
    play,
    playQuizOutcome
  };
})();
window.kotobaSound = kotobaSound;

  return { init, trackPageView, flushStudyDuration };
})();
window.kotobaAnalytics = kotobaAnalytics;

// Global Light / Dark Theme Manager (Washi Light & Midnight Sumi Dark)
const kotobaTheme = (() => {
  const STORAGE_KEY = "kotoba_theme_v1";

  function resolveInitialTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch {}
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function syncButtons(mode) {
    const isDark = mode === "dark";
    document.querySelectorAll(".theme-switch-control").forEach((sw) => {
      sw.classList.toggle("is-dark", isDark);
      sw.setAttribute("aria-checked", String(isDark));
      sw.setAttribute("title", "Kéo thanh trượt qua lại để đổi Sáng / Tối");
      const thumb = sw.querySelector(".theme-switch-thumb");
      if (thumb) thumb.style.transform = "";
    });
  }

  function apply(mode, { persist = true } = {}) {
    const next = mode === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", next === "dark" ? "#0b1220" : "#f7f5f0");
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, next); } catch {}
    }
    syncButtons(next);
    window.dispatchEvent(new CustomEvent("kotoba:theme-change", { detail: { theme: next } }));
    return next;
  }

  function toggle() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    return apply(current === "dark" ? "light" : "dark");
  }

  // Sliding / dragging switch support (drag left = Sáng, drag right = Tối, plus click fallback on track/labels)
  let dragState = null;
  document.addEventListener("pointerdown", (event) => {
    const sw = event.target.closest(".theme-switch-control");
    if (!sw) return;
    const track = sw.querySelector(".theme-switch-track");
    const thumb = sw.querySelector(".theme-switch-thumb");
    if (!track || !thumb) return;
    const rect = track.getBoundingClientRect();
    const maxSlide = Math.max(16, rect.width - thumb.offsetWidth - 4);
    dragState = {
      sw,
      track,
      thumb,
      rect,
      maxSlide,
      startX: event.clientX,
      moved: false,
      startDark: sw.classList.contains("is-dark")
    };
    sw.classList.add("is-dragging");
    try { sw.setPointerCapture(event.pointerId); } catch {}
  });

  document.addEventListener("pointermove", (event) => {
    if (!dragState) return;
    const dx = event.clientX - dragState.startX;
    if (Math.abs(dx) >= 3) dragState.moved = true;
    const basePx = dragState.startDark ? dragState.maxSlide : 0;
    const clamped = Math.max(0, Math.min(dragState.maxSlide, basePx + dx));
    dragState.thumb.style.transform = `translateX(${clamped}px)`;
    dragState.lastRatio = clamped / dragState.maxSlide;
  });

  function finishThemeDrag(event) {
    if (!dragState) return;
    const st = dragState;
    dragState = null;
    st.sw.classList.remove("is-dragging");
    st.thumb.style.transform = "";
    if (st.moved) {
      apply((st.lastRatio ?? 0.5) >= 0.5 ? "dark" : "light");
    } else if (event?.target?.closest(".theme-switch-label.is-light")) {
      apply("light");
    } else if (event?.target?.closest(".theme-switch-label.is-dark")) {
      apply("dark");
    } else {
      toggle();
    }
  }

  document.addEventListener("pointerup", finishThemeDrag);
  document.addEventListener("pointercancel", finishThemeDrag);
  document.addEventListener("keydown", (event) => {
    const sw = event.target.closest?.(".theme-switch-control");
    if (!sw) return;
    if (event.key === "ArrowLeft") { event.preventDefault(); apply("light"); }
    else if (event.key === "ArrowRight") { event.preventDefault(); apply("dark"); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => apply(resolveInitialTheme(), { persist: false }));
  } else {
    apply(resolveInitialTheme(), { persist: false });
  }

  return {
    get: () => (document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"),
    set: (mode) => apply(mode, { persist: true }),
    toggle,
    syncButtons: () => syncButtons(document.documentElement.getAttribute("data-theme") || "light")
  };
})();
window.kotobaTheme = kotobaTheme;
