let _vocabInFlight = null;
let _vocabInFlightIsBg = false;
let _vocabLoaded = false;
const VOCAB_ACTIVE_BOOK_STORAGE_KEY = "kotoba_active_vocab_book_v1";

function resetVocabularyCache() {
  _vocabLoaded = false;
  _vocabInFlight = null;
  _vocabInFlightIsBg = false;
  window.kotobaScrollLock?.unlock("vocab-book-edit");
  window.kotobaScrollLock?.unlock("vocab-entry-edit");
  window.kotobaScrollLock?.unlock("fc-fullscreen");
}
window.resetVocabularyCache = resetVocabularyCache;

function loadSavedActiveVocabBook() {
  try {
    return localStorage.getItem(VOCAB_ACTIVE_BOOK_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function saveActiveVocabBook(bookName) {
  try {
    localStorage.setItem(VOCAB_ACTIVE_BOOK_STORAGE_KEY, bookName || "");
  } catch {
    // ignore storage quota errors
  }
}

function setActiveVocabBook(bookName, { persist = true, rerender = true } = {}) {
  const normalized = (bookName || "").trim();
  const prevBookKey = typeof getFcBookKey === "function" ? getFcBookKey() : (state.studyBook || "__ALL__");
  state.deckFilter = normalized;
  state.studyBook = normalized;
  state.vocabPage = 1;
  state.cardIndex = 0;
  if (typeof fcSwipe !== "undefined") {
    fcSwipe.roundFilterWeak = false;
    fcSwipe.roundCompleted = false;
    fcSwipe.shuffledActive = false;
    fcSwipe.bookKey = null;
    fcSwipe.history = [];
  }
  if (typeof fcProgress !== "undefined") {
    const nextBookKey = normalized || "__ALL__";
    if (prevBookKey !== nextBookKey) {
      flushFlashcardProgressKeepalive();
      fcProgress.decidedInSession.delete(nextBookKey);
      fcProgress.autoRestoredBooks.delete(nextBookKey);
    }
  }
  $("#flashcard")?.classList.remove("flipped");
  if (persist) saveActiveVocabBook(normalized);
  if (rerender) {
    resetQuiz();
    renderVocabulary();
    renderVocabularyBooks();
    renderFlashcard();
    renderQuiz();
    if (state.vocabTab === "study" && typeof window.renderQuizletAnkiStudio === "function") {
      window.renderQuizletAnkiStudio();
    }
  }
}

window.kotobaSetActiveVocabBook = setActiveVocabBook;

function resetActiveStudyContext() {
  state.vocabPage = 1;
  state.cardIndex = 0;
  if (typeof fcSwipe !== "undefined") {
    fcSwipe.roundFilterWeak = false;
    fcSwipe.roundCompleted = false;
    fcSwipe.shuffledActive = false;
    fcSwipe.bookKey = null;
    fcSwipe.history = [];
  }
  if (typeof fcProgress !== "undefined") {
    const key = typeof getFcBookKey === "function" ? getFcBookKey() : "__ALL__";
    fcProgress.decidedInSession.delete(key);
    fcProgress.autoRestoredBooks.delete(key);
  }
  $("#flashcard")?.classList.remove("flipped");
  resetQuiz();
}
window.kotobaResetActiveStudyContext = resetActiveStudyContext;

async function loadVocabulary(force = false, opts = {}) {
  if (!state.authenticated) return;
  if (!force && _vocabLoaded && fcProgress.loadedFromServer) {
    const listEl = $("#vocab-list");
    if (listEl && !listEl.children.length && state.vocabulary.length) {
      renderVocabulary();
      renderVocabularyBooks();
    }
    return;
  }
  const isBg = Boolean(opts?.background);
  if (_vocabInFlight) {
    if (!isBg && _vocabInFlightIsBg && !force) {
      const listEl = $("#vocab-list");
      const showInline = !state.vocabulary.length && listEl;
      if (showInline) {
        if ($("#vocab-empty")) $("#vocab-empty").hidden = true;
        listEl.innerHTML = inlineLoadingMarkup("Đang tải danh sách từ vựng…");
      }
      if (!showInline) {
        setBoxLoading(listEl, true);
        setBoxLoading($("#my-books-list"), true);
      }
      try {
        await _vocabInFlight;
      } finally {
        setBoxLoading(listEl, false);
        setBoxLoading($("#my-books-list"), false);
      }
      if (_vocabLoaded) return;
      return loadVocabulary(false, opts);
    }
    return _vocabInFlight;
  }

  _vocabInFlightIsBg = isBg;
  _vocabInFlight = (async () => {
    const listEl = $("#vocab-list");
    const showInline = !isBg && !state.vocabulary.length && listEl;
    if (showInline) {
      if ($("#vocab-empty")) $("#vocab-empty").hidden = true;
      listEl.innerHTML = inlineLoadingMarkup("Đang tải danh sách từ vựng…");
    }
    if (!isBg) {
      setBoxLoading(listEl, !showInline);
      setBoxLoading($("#my-books-list"), true);
    }
    if (force) {
      window.invalidateApiCache?.("vocab-list", "vocab-books", "fc-progress");
    }
    const vocabTimeoutMs = isBg ? 20000 : 35000;
    try {
      const [entries, books, progressRes] = await Promise.all([
        api("/api/vocabulary", { etagCacheKey: "vocab-list", persistCache: true, ttlMs: 120_000, background: isBg, timeoutMs: vocabTimeoutMs }),
        api("/api/vocabulary/books", { etagCacheKey: "vocab-books", persistCache: true, ttlMs: 120_000, background: isBg, timeoutMs: vocabTimeoutMs }),
        api("/api/vocabulary/flashcard-progress", { etagCacheKey: "fc-progress", persistCache: true, ttlMs: 120_000, background: true, timeoutMs: vocabTimeoutMs }).catch(() => null)
      ]);
      state.vocabulary = entries;
      state.vocabularyBooks = books;
      _vocabLoaded = true;
      mergeFlashcardProgress(progressRes?.progressByBook || null);

      // Restore unified saved book context across all vocabulary tabs
      const availableNames = new Set([
        ...books.map((b) => b.name),
        ...entries.map((e) => e.setName || "Từ vựng của tôi")
      ]);
      let activeBook = state.deckFilter || state.studyBook || loadSavedActiveVocabBook();
      if (activeBook && !availableNames.has(activeBook)) {
        activeBook = "";
        saveActiveVocabBook("");
      }
      state.deckFilter = activeBook;
      state.studyBook = activeBook;
      fcProgress.autoRestoredBooks.delete(getFcBookKey());

      renderVocabulary();
      renderVocabularyBooks();
      window.kotobaVocabTextbooks?.init?.();
      if (state.vocabTab === "study" && typeof window.renderQuizletAnkiStudio === "function") {
        window.renderQuizletAnkiStudio();
      }
    } catch (error) {
      if (!isBg) {
        const msg = error?.isTimeout || error?.name === "AbortError"
          ? "Tải danh sách từ vựng quá lâu (máy chủ đang bận). Vui lòng thử lại."
          : (error?.message || "Không tải được danh sách từ vựng.");
        if (!state.vocabulary.length && listEl) {
          listEl.innerHTML = `<div class="empty-state" style="padding:24px 16px"><p>${escapeHtml(msg)}</p><button type="button" class="button button-primary button-small" onclick="window.loadVocabulary?.(true)">Thử tải lại</button></div>`;
        }
        toast(msg, "error");
      }
    } finally {
      if (!isBg) {
        setBoxLoading(listEl, false);
        setBoxLoading($("#my-books-list"), false);
      }
      _vocabInFlight = null;
      _vocabInFlightIsBg = false;
    }
  })();
  return _vocabInFlight;
}

function computeMasteryStats(entries = []) {
  const total = entries.length;
  let mastered = 0;
  let unlearned = 0;
  entries.forEach((entry) => {
    const status = (entry.masteryStatus || "UNLEARNED").toUpperCase();
    if (status === "MASTERED") mastered++;
    else unlearned++;
  });
  const percent = total ? Math.round((mastered * 100) / total) : 0;
  return { total, mastered, partial: 0, unlearned, percent };
}

function masteryLabelVi(status) {
  switch ((status || "UNLEARNED").toUpperCase()) {
    case "MASTERED":
      return "Thuộc";
    case "STARRED":
      return "Từ khó";
    case "DUE":
      return "Đến hạn";
    default:
      return "Chưa thuộc";
  }
}

function renderBookMasteryBanner(bookEntries) {
  const banner = $("#book-mastery-banner");
  if (!banner) return;
  if (!bookEntries.length) {
    banner.hidden = true;
    banner.innerHTML = "";
    return;
  }
  const stats = computeMasteryStats(bookEntries);
  const currentFilter = state.masteryFilter === "PARTIAL" ? "UNLEARNED" : (state.masteryFilter || "ALL");
  const masteredW = stats.total ? (stats.mastered * 100) / stats.total : 0;
  const starredCount = bookEntries.filter((entry) => Boolean(entry.starred)).length;
  const dueCount = bookEntries.filter((entry) => typeof window.kotobaAnkiBucket === "function" && window.kotobaAnkiBucket(entry) === "due").length;
  const isTb = Boolean(window.kotobaVocabTextbooks?.isTextbookActive?.());
  const currentBook = !isTb && state.deckFilter
    ? state.vocabularyBooks.find((b) => b.name === state.deckFilter)
    : null;
  const title = isTb
    ? `Giáo trình: ${window.kotobaVocabTextbooks.getActiveDeckLabel() || "Chọn bài"}`
    : state.deckFilter ? `Tiến độ sổ “${state.deckFilter}”` : "Tổng tiến độ tất cả sổ từ";

  banner.hidden = false;
  banner.innerHTML = `
    <div class="mastery-banner-head">
      <div>
        <strong>${escapeHtml(title)}</strong>
        <small>${stats.mastered} thuộc · ${stats.unlearned} chưa thuộc / ${stats.total} từ</small>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        ${isTb ? `<button type="button" class="mastery-book-rename-btn" data-tb-save-personal title="Sao chép bài học giáo trình này vào Sổ từ cá nhân">💾 Lưu về sổ cá nhân</button>` : ""}
        ${currentBook ? `<button type="button" class="mastery-book-rename-btn" data-book-edit="${currentBook.id}" title="Đổi tên & mô tả sổ từ này">✎ Sửa tên sổ</button>` : ""}
        <div class="mastery-percent-badge">${stats.percent}%</div>
      </div>
    </div>
    <div class="mastery-stacked-track" role="progressbar" aria-valuenow="${stats.percent}" aria-valuemin="0" aria-valuemax="100">
      <span class="bar-mastered" style="width:${masteredW.toFixed(1)}%"></span>
    </div>
    <div class="mastery-filter-row" role="group" aria-label="Lọc từ theo mức độ thuộc">
      <button type="button" class="mastery-filter-pill ${currentFilter === "ALL" ? "is-active" : ""}" data-mastery-filter="ALL">Tất cả (${stats.total})</button>
      <button type="button" class="mastery-filter-pill is-unlearned ${currentFilter === "UNLEARNED" ? "is-active" : ""}" data-mastery-filter="UNLEARNED">Chưa thuộc (${stats.unlearned})</button>
      <button type="button" class="mastery-filter-pill is-mastered ${currentFilter === "MASTERED" ? "is-active" : ""}" data-mastery-filter="MASTERED">✓ Thuộc (${stats.mastered})</button>
      <button type="button" class="mastery-filter-pill is-starred ${currentFilter === "STARRED" ? "is-active" : ""}" data-mastery-filter="STARRED">★ Từ khó (${starredCount})</button>
      ${dueCount ? `<button type="button" class="mastery-filter-pill is-due ${currentFilter === "DUE" ? "is-active" : ""}" data-mastery-filter="DUE">⏰ Đến hạn (${dueCount})</button>` : ""}
    </div>`;
}

function renderVocabulary() {
  const isTb = Boolean(window.kotobaVocabTextbooks?.isTextbookActive?.());
  const entries = state.vocabulary;
  const deckNames = [...new Set([
    ...state.vocabularyBooks.map((book) => book.name),
    ...entries.map((entry) => entry.setName || "Từ vựng của tôi")
  ])];
  renderBookSelectors();
  if (isTb) {
    window.kotobaVocabTextbooks.syncSelectInputs();
  } else {
    if (!deckNames.includes(state.deckFilter)) state.deckFilter = "";
    $("#deck-filter").innerHTML = `<option value="">Tất cả bộ từ</option>${deckNames.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("")}`;
    $("#deck-filter").value = state.deckFilter;
  }

  const bookEntries = activeVocabulary();
  renderBookMasteryBanner(bookEntries);
  const mFilter = state.masteryFilter === "PARTIAL" ? "UNLEARNED" : (state.masteryFilter || "ALL");
  const visibleEntries = mFilter === "ALL"
    ? bookEntries
    : mFilter === "STARRED"
      ? bookEntries.filter((entry) => Boolean(entry.starred))
      : mFilter === "DUE"
        ? bookEntries.filter((entry) => typeof window.kotobaAnkiBucket === "function" && window.kotobaAnkiBucket(entry) === "due")
        : mFilter === "MASTERED"
          ? bookEntries.filter((entry) => (entry.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED")
          : bookEntries.filter((entry) => (entry.masteryStatus || "UNLEARNED").toUpperCase() !== "MASTERED");

  const pageCount = Math.max(1, Math.ceil(visibleEntries.length / 12));
  state.vocabPage = Math.min(state.vocabPage, pageCount);
  const pageEntries = visibleEntries.slice((state.vocabPage - 1) * 12, state.vocabPage * 12);

  $("#vocabulary-count").textContent = entries.length;
  $("#nav-count").textContent = entries.length;
  $("#list-count").textContent = visibleEntries.length;
  $("#vocab-empty").hidden = visibleEntries.length > 0;
  $("#vocab-empty").querySelector("h3").textContent = mFilter !== "ALL"
    ? `Chưa có từ nào ở mục “${masteryLabelVi(mFilter)}”`
    : isTb
      ? "Chưa có từ vựng cho cấp độ này"
      : state.deckFilter
        ? `Sổ “${state.deckFilter}” chưa có từ`
        : "Sổ từ của bạn đang chờ";
  $("#vocab-empty").querySelector("p").textContent = mFilter !== "ALL"
    ? "Thử chuyển bộ lọc mức độ thuộc hoặc đánh dấu thêm từ vựng."
    : isTb
      ? "Chọn một cấp độ hoặc bài học khác phía trên để luyện Flashcard."
      : state.deckFilter
        ? "Thêm từ hoặc nhập file vào sổ này để bắt đầu ôn tập."
        : "Nhấn \"Thêm từ / Sổ từ\" để thêm thủ công, tải file hoặc gửi từ cho AI tự dịch.";

  $("#vocab-list").innerHTML = pageEntries.map((entry) => {
    const showBookTag = !isTb && !state.deckFilter && entry.setName;
    const isMastered = (entry.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED";
    const status = isMastered ? "MASTERED" : "UNLEARNED";
    const hv = (entry.hanViet || (typeof window.kotobaLookupHanViet === "function" ? window.kotobaLookupHanViet(entry.japanese) : "") || "").trim();
    const isStarred = Boolean(entry.starred);
    const isReadOnlyTb = Boolean(entry.isTextbook);
    return `
      <article class="vocab-item is-mastery-${status.toLowerCase()} ${isStarred ? "is-starred" : ""}">
        <div class="vocab-card-head">
          <div class="vocab-word-main">
            <strong lang="ja">${escapeHtml(entry.japanese)}</strong>
            ${entry.reading ? `<span class="word-reading" lang="ja">${escapeHtml(entry.reading)}</span>` : ""}
            ${hv ? `<span class="word-hanviet-pill" title="Âm Hán Việt">漢 ${escapeHtml(hv)}</span>` : ""}
          </div>
          <div class="vocab-card-head-right">
            <button type="button" class="vocab-star-btn ${isStarred ? "is-active" : ""}" data-toggle-star-id="${entry.id}" aria-pressed="${isStarred}" title="${isStarred ? "Bỏ đánh dấu từ khó" : "Đánh dấu ★ từ khó"}">${isStarred ? "★" : "☆"}</button>
            ${showBookTag ? `<span class="vocab-book-pill">${escapeHtml(entry.setName)}</span>` : ""}
          </div>
        </div>
        <div class="word-meaning">${escapeHtml(entry.vietnamese || "Chưa thêm nghĩa")}</div>
        ${entry.example ? `<div class="word-example" lang="ja"><span class="example-tag">例</span><span>${escapeHtml(entry.example)}</span></div>` : ""}
        <div class="word-mastery-row" role="group" aria-label="Mức độ ghi nhớ từ ${escapeHtml(entry.japanese)}">
          <button type="button" class="mastery-chip is-unlearned ${!isMastered ? "is-active" : ""}" data-set-mastery-id="${entry.id}" data-mastery-value="UNLEARNED">Chưa thuộc</button>
          <button type="button" class="mastery-chip is-mastered ${isMastered ? "is-active" : ""}" data-set-mastery-id="${entry.id}" data-mastery-value="MASTERED">✓ Thuộc</button>
        </div>
        <div class="word-ai-result" data-ai-result hidden></div>
        <div class="vocab-card-foot">
          <div class="word-actions">
            <button type="button" class="word-mini-btn" title="Phát âm tiếng Nhật" data-speak-word="${escapeHtml(entry.japanese)}">🔊 Nghe</button>
            ${!isReadOnlyTb ? `<button type="button" class="word-mini-btn word-edit-btn" title="Sửa từ, nghĩa Việt, Hán Việt, câu ví dụ" data-edit-word="${entry.id}">✎ Sửa</button>` : ""}
            <button type="button" class="word-ai-button" title="Phân tích từ này bằng AI" data-analyze-word="${entry.id}">✦ AI</button>
            <button type="button" class="word-mini-btn" title="Tra từ điển" data-lookup="${escapeHtml(entry.japanese)}">⌕ Tra</button>
          </div>
          ${!isReadOnlyTb ? `<button type="button" class="delete-word" title="Xóa từ" data-delete="${entry.id}" aria-label="Xóa từ ${escapeHtml(entry.japanese)}">×</button>` : ""}
        </div>
      </article>`;
  }).join("");

  $("#vocab-list").querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => deleteVocabulary(button.dataset.delete, button)));
  $("#vocab-list").querySelectorAll("[data-lookup]").forEach((button) => button.addEventListener("click", () => {
    $("#dictionary-word").value = button.dataset.lookup;
    navigate("home");
    $("#dictionary-word").focus();
    lookupDictionary(new Event("submit", { cancelable: true }));
  }));

  renderVocabularyPagination(pageCount);
  renderFlashcard();
  if (typeof updateSrsMasteryBar === "function") updateSrsMasteryBar();
}

function renderVocabularyPagination(pageCount) {
  const pagination = $("#vocab-pagination");
  if (pageCount <= 1) {
    pagination.innerHTML = "";
    pagination.hidden = true;
    return;
  }
  pagination.hidden = false;
  pagination.innerHTML = `
    <button type="button" class="button button-outline" data-vocab-page="${state.vocabPage - 1}" ${state.vocabPage === 1 ? "disabled" : ""}>← Trước</button>
    <span>Trang ${state.vocabPage} / ${pageCount}</span>
    <button type="button" class="button button-outline" data-vocab-page="${state.vocabPage + 1}" ${state.vocabPage === pageCount ? "disabled" : ""}>Sau →</button>`;
  pagination.querySelectorAll("[data-vocab-page]").forEach((button) => button.addEventListener("click", () => {
    state.vocabPage = Number(button.dataset.vocabPage);
    renderVocabulary();
  }));
}

function getMergedPersonalBooks() {
  const counts = new Map();
  (state.vocabularyBooks || []).forEach((book) => {
    const name = String(book?.name || "").trim();
    if (!name) return;
    counts.set(name, Number(book.entryCount) || 0);
  });
  const liveCounts = new Map();
  (state.vocabulary || []).forEach((entry) => {
    const name = String(entry?.setName || "Từ vựng của tôi").trim() || "Từ vựng của tôi";
    liveCounts.set(name, (liveCounts.get(name) || 0) + 1);
  });
  liveCounts.forEach((cnt, name) => {
    if (!counts.has(name)) counts.set(name, cnt);
  });
  return [...counts.entries()].map(([name, entryCount]) => ({ name, entryCount }));
}

function renderBookSelectors() {
  const books = getMergedPersonalBooks();
  const selectOptions = books.map((book) => `<option value="${escapeHtml(book.name)}">${escapeHtml(book.name)} (${book.entryCount})</option>`).join("");

  ["manual", "file", "ai"].forEach((mode) => {
    const picker = document.querySelector(`[data-book-target="${mode}"]`);
    if (!picker) return;
    const selectEl = picker.querySelector(".book-target-select");
    const inputEl = picker.querySelector(".book-target-input");
    if (!selectEl || !inputEl) return;

    const prevSelected = selectEl.value;
    selectEl.innerHTML = books.length
      ? selectOptions
      : `<option value="">Chưa có sổ từ — hãy tạo sổ mới</option>`;

    if (books.some((b) => b.name === state.deckFilter)) {
      selectEl.value = state.deckFilter;
    } else if (books.some((b) => b.name === prevSelected)) {
      selectEl.value = prevSelected;
    } else if (books.length) {
      selectEl.value = books[0].name;
    }

    if (!books.length) {
      setBookTargetMode(mode, "new");
    } else {
      const currentMode = picker.dataset.bookMode || "existing";
      setBookTargetMode(mode, currentMode);
    }
  });

  const studySelectOptions = books.map((book) => `<option value="${escapeHtml(book.name)}">${escapeHtml(book.name)} (${book.entryCount} từ)</option>`).join("");
  const studyOptions = `<option value="">Chọn sổ từ cá nhân (${books.length} sổ)</option>${studySelectOptions}`;
  ["#flashcard-book-select", "#quiz-book-select"].forEach((selector) => {
    const studySelect = $(selector);
    if (!studySelect) return;
    studySelect.innerHTML = studyOptions;
    if (books.some((book) => book.name === state.studyBook)) {
      studySelect.value = state.studyBook;
    } else {
      state.studyBook = "";
      studySelect.value = "";
    }
  });

  const selectionBook = $("#dictionary-selection-toast")?.querySelector("[data-dictionary-book-select]");
  if (selectionBook) {
    const previousValue = selectionBook.value;
    selectionBook.innerHTML = studySelectOptions || `<option value="Từ vựng của tôi">Từ vựng của tôi</option>`;
    if ([...selectionBook.options].some((option) => option.value === previousValue)) selectionBook.value = previousValue;
  }

  window.syncMojipittanBooks?.();
  window.syncKanjiCompoundBookSelect?.();
  if (window.kotobaVocabTextbooks?.isTextbookActive?.()) {
    window.kotobaVocabTextbooks.syncSelectInputs();
  }
}

function setBookTargetMode(addMode, targetMode) {
  const picker = document.querySelector(`[data-book-target="${addMode}"]`);
  if (!picker) return;
  const hasBooks = state.vocabularyBooks.length > 0;
  const effectiveMode = !hasBooks ? "new" : targetMode === "new" ? "new" : "existing";
  picker.dataset.bookMode = effectiveMode;

  const existingBtn = picker.querySelector('[data-book-mode-btn="existing"]');
  const newBtn = picker.querySelector('[data-book-mode-btn="new"]');
  const selectEl = picker.querySelector(".book-target-select");
  const inputEl = picker.querySelector(".book-target-input");

  if (existingBtn) {
    existingBtn.disabled = !hasBooks;
    existingBtn.classList.toggle("is-active", effectiveMode === "existing");
  }
  if (newBtn) newBtn.classList.toggle("is-active", effectiveMode === "new");
  if (selectEl) selectEl.hidden = effectiveMode !== "existing";
  if (inputEl) {
    inputEl.hidden = effectiveMode !== "new";
    if (effectiveMode === "new" && !hasBooks && !inputEl.value.trim()) {
      inputEl.placeholder = "Nhập tên sổ mới (VD: Từ vựng IT N3)";
    }
  }
}

function resolveTargetBookName(addMode) {
  const picker = document.querySelector(`[data-book-target="${addMode}"]`);
  if (!picker) return "";
  const mode = picker.dataset.bookMode || "existing";
  if (mode === "new" || !state.vocabularyBooks.length) {
    return (picker.querySelector(".book-target-input")?.value || "").trim();
  }
  return (picker.querySelector(".book-target-select")?.value || "").trim();
}

function renderVocabularyBooks() {
  renderBookSelectors();
  const totalStats = computeMasteryStats(state.vocabulary);
  const allActive = !state.deckFilter;
  const bookCards = state.vocabularyBooks.map((book) => {
    const isActive = state.deckFilter === book.name;
    const bookEntries = state.vocabulary.filter((entry) => (entry.setName || "Từ vựng của tôi") === book.name);
    const liveStats = bookEntries.length || book.entryCount === 0
      ? computeMasteryStats(bookEntries)
      : { percent: Number(book.masteryPercent) || 0, mastered: Number(book.masteredCount) || 0 };
    const usageCount = Number(book.usageCount) || 0;
    const usageSuffix = (book.isPublic || usageCount > 0) ? ` · ${usageCount} lượt dùng` : "";
    return `
      <article class="my-book-card ${isActive ? "is-selected" : ""}" data-select-book="${escapeHtml(book.name)}">
        <div class="my-book-top">
          <strong class="my-book-title">${escapeHtml(book.name)}</strong>
          <span class="my-book-meta">${book.entryCount} từ · Thuộc ${liveStats.percent}%${usageSuffix}</span>
        </div>
        <div class="my-book-progress-track"><i style="width:${liveStats.percent}%"></i></div>
        <div class="my-book-foot">
          <button type="button" class="book-visibility ${book.isPublic ? "is-public" : ""}" data-book-visibility="${book.id}" aria-pressed="${book.isPublic}" title="${book.isPublic ? "Đang mở công khai trong Cộng đồng" : "Bật công khai để chia sẻ với cộng đồng"}">
            <span>${book.isPublic ? "◎" : "◉"}</span>${book.isPublic ? "Công khai" : "Riêng tư"}
          </button>
          <div class="my-book-actions">
            <button type="button" class="book-edit" data-book-edit="${book.id}" title="Sửa tên &amp; mô tả sổ từ" aria-label="Sửa sổ ${escapeHtml(book.name)}">✎</button>
            <button type="button" class="book-delete" data-book-delete="${book.id}" aria-label="Xóa sổ ${escapeHtml(book.name)}">×</button>
          </div>
        </div>
      </article>`;
  }).join("");

  $("#my-books-list").innerHTML = `
    <button type="button" class="my-book-card my-book-all ${allActive ? "is-selected" : ""}" data-select-book="">
      <div class="my-book-top">
        <strong class="my-book-title">Tất cả sổ từ</strong>
        <span class="my-book-meta">${totalStats.total} từ · ${state.vocabularyBooks.length} sổ · Thuộc ${totalStats.percent}%</span>
      </div>
      <div class="my-book-progress-track"><i style="width:${totalStats.percent}%"></i></div>
    </button>
    ${bookCards}
    <button type="button" class="my-book-card my-book-add-tile" data-open-new-book-add>
      <div class="my-book-top">
        <strong class="my-book-title">＋ Tạo sổ / Thêm từ</strong>
        <span class="my-book-meta">Thủ công, File hoặc AI</span>
      </div>
    </button>`;
}

async function updateVocabularyMastery(entryId, masteryStatus) {
  if (!entryId) return;
  if (window.kotobaVocabTextbooks?.isTextbookEntryId?.(entryId)) {
    window.kotobaVocabTextbooks.updateLocalMastery(entryId, masteryStatus);
    renderVocabulary();
    renderFlashcard();
    if (typeof updateSrsMasteryBar === "function") updateSrsMasteryBar();
    return;
  }
  if (!state.authenticated) return;
  try {
    const res = await api(`/api/vocabulary/${encodeURIComponent(entryId)}/mastery`, {
      method: "POST",
      body: JSON.stringify({ masteryStatus })
    });
    const entry = state.vocabulary.find((item) => String(item.id) === String(entryId));
    if (entry) entry.masteryStatus = res.entry?.masteryStatus || masteryStatus;
    const book = state.vocabularyBooks.find((item) => item.name === res.setName);
    if (book) {
      book.masteredCount = res.masteredCount;
      book.partialCount = res.partialCount;
      book.unlearnedCount = res.unlearnedCount;
      book.masteryPercent = res.masteryPercent;
    }
    renderVocabulary();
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
    toast(error.message, "error");
  }
}

function handleMyBooksClick(event) {
  if (event.target.closest("[data-book-visibility]")) {
    updateBookVisibility(event);
    return;
  }
  const editBookBtn = event.target.closest("[data-book-edit]");
  if (editBookBtn) {
    event.stopPropagation();
    openEditBookModal(editBookBtn.dataset.bookEdit);
    return;
  }
  if (event.target.closest("[data-book-delete]")) {
    deleteVocabularyBook(event);
    return;
  }
  if (event.target.closest("[data-open-new-book-add]")) {
    openVocabularyAdd("manual");
    setBookTargetMode("manual", "new");
    setTimeout(() => $("#manual-set-name")?.focus(), 40);
    return;
  }
  const selectCard = event.target.closest("[data-select-book]");
  if (selectCard) {
    setActiveVocabBook(selectCard.dataset.selectBook || "");
  }
}

async function createVocabularyBook(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form).entries());
  const btn = form.querySelector("button[type='submit']");
  await withButtonLoading(btn, "Đang tạo sổ…", async () => {
    try {
      const book = await api("/api/vocabulary/books", { method: "POST", body: JSON.stringify(values) });
      form.reset();
      state.deckFilter = book.name;
      state.studyBook = book.name;
      saveActiveVocabBook(book.name);
      await loadVocabulary(true);
      openVocabularyAdd("manual");
      toast("Đã tạo sổ từ mới.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function updateBookVisibility(event) {
  const button = event.target.closest("[data-book-visibility]");
  if (!button) return;
  const wasPublic = button.getAttribute("aria-pressed") === "true";
  await withButtonLoading(button, "Đang lưu…", async () => {
    try {
      await api(`/api/vocabulary/books/${encodeURIComponent(button.dataset.bookVisibility)}/visibility`, {
        method: "POST",
        body: JSON.stringify({ isPublic: !wasPublic })
      });
      window.invalidateCommunityBooksCache?.();
      await loadVocabulary(true);
      toast(wasPublic ? "Sổ từ đã chuyển sang riêng tư." : "Sổ từ đã được chia sẻ công khai.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function deleteVocabularyBook(event) {
  const button = event.target.closest("[data-book-delete]");
  if (!button) return;
  const book = state.vocabularyBooks.find((item) => String(item.id) === button.dataset.bookDelete);
  if (!book) return;
  const ok = await window.kotobaConfirm({
    eyebrow: "XÁC NHẬN XÓA SỔ TỪ",
    title: `Xóa sổ “${book.name}”?`,
    message: "Toàn bộ từ vựng trong sổ này sẽ bị xóa vĩnh viễn và không thể khôi phục.",
    confirmText: "Xóa sổ từ",
    cancelText: "Giữ lại",
    tone: "danger"
  });
  if (!ok) return;
  await withButtonLoading(button, "", async () => {
    try {
      await api(`/api/vocabulary/books/${encodeURIComponent(book.id)}`, { method: "DELETE" });
      if (typeof fcProgress !== "undefined" && book.name) {
        delete fcProgress.byBook[book.name];
        fcProgress.decidedInSession.delete(book.name);
        writeLocalFcProgressMap(fcProgress.byBook);
      }
      if (state.deckFilter === book.name) {
        state.deckFilter = "";
        saveActiveVocabBook("");
      }
      if (state.studyBook === book.name) {
        state.studyBook = "";
        saveActiveVocabBook("");
      }
      state.vocabPage = 1;
      window.invalidateCommunityBooksCache?.();
      await loadVocabulary(true);
      toast("Đã xóa sổ từ và các từ vựng trong sổ.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

function activeVocabulary() {
  if (window.kotobaVocabTextbooks?.isTextbookActive?.()) {
    return window.kotobaVocabTextbooks.getActiveEntries();
  }
  return state.deckFilter
    ? state.vocabulary.filter((entry) => (entry.setName || "Từ vựng của tôi") === state.deckFilter)
    : state.vocabulary;
}

function studyVocabulary() {
  if (window.kotobaVocabTextbooks?.isTextbookActive?.()) {
    return window.kotobaVocabTextbooks.getActiveEntries();
  }
  return state.studyBook
    ? state.vocabulary.filter((entry) => (entry.setName || "Từ vựng của tôi") === state.studyBook)
    : [];
}

/* ===== Option 1: Direct Manual Save ===== */
async function saveVocabulary(event) {
  event.preventDefault();
  const formElement = event.currentTarget;
  const body = Object.fromEntries(new FormData(formElement).entries());
  const setName = resolveTargetBookName("manual");
  if (!setName) {
    toast("Hãy chọn sổ có sẵn hoặc nhập tên sổ mới.", "error");
    return;
  }
  const japanese = (body.japanese || "").trim();
  if (!japanese) {
    toast("Hãy nhập từ tiếng Nhật.", "error");
    return;
  }

  const submitBtn = formElement.querySelector("button[type='submit']");
  await withButtonLoading(submitBtn, "Đang lưu từ…", async () => {
    try {
      await api("/api/vocabulary", {
        method: "POST",
        body: JSON.stringify({
          setName,
          japanese,
          reading: (body.reading || "").trim(),
          hanViet: (body.hanViet || "").trim(),
          vietnamese: (body.vietnamese || "").trim(),
          example: (body.example || "").trim()
        })
      });
      state.deckFilter = setName;
      state.studyBook = setName;
      saveActiveVocabBook(setName);
      state.vocabPage = 1;
      formElement.querySelector("[name='japanese']").value = "";
      formElement.querySelector("[name='reading']").value = "";
      if (formElement.querySelector("[name='hanViet']")) formElement.querySelector("[name='hanViet']").value = "";
      formElement.querySelector("[name='vietnamese']").value = "";
      formElement.querySelector("[name='example']").value = "";
      await loadVocabulary(true);
      setBookTargetMode("manual", "existing");
      const selectEl = document.querySelector('[data-book-target="manual"] .book-target-select');
      if (selectEl) selectEl.value = setName;
      formElement.querySelector("[name='japanese']").focus();
      window.refreshDashboardStats?.({ triggerCelebration: true });
      toast(`Đã thêm “${japanese}” vào sổ “${setName}”.`, "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function deleteVocabulary(id, triggerBtn = null) {
  const ok = await window.kotobaConfirm({
    eyebrow: "XÁC NHẬN XÓA TỪ VỰNG",
    title: "Xóa từ vựng này?",
    message: "Từ này sẽ bị xóa khỏi sổ từ cá nhân của bạn.",
    confirmText: "Xóa từ",
    cancelText: "Hủy",
    tone: "danger"
  });
  if (!ok) return;
  await withButtonLoading(triggerBtn, "", async () => {
    toast("Đang xóa từ vựng…", "info", 0);
    try {
      await api(`/api/vocabulary/${encodeURIComponent(id)}`, { method: "DELETE" });
      await loadVocabulary(true);
      toast("Đã xóa từ vựng.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

function setVocabTab(tab) {
  if (state.vocabTab === "cards" && tab !== "cards") {
    flushFlashcardProgressKeepalive();
  }
  state.vocabTab = tab;
  const isTb = Boolean(window.kotobaVocabTextbooks?.isTextbookActive?.());
  // Preserve active book context from Sổ từ into Flashcard, Học & Luyện thi, and Trò chơi!
  if (!isTb) {
    if (state.deckFilter && state.studyBook !== state.deckFilter) {
      state.studyBook = state.deckFilter;
      if (typeof fcSwipe !== "undefined") fcSwipe.bookKey = null;
      fcProgress.autoRestoredBooks.delete(getFcBookKey());
    } else if (!state.studyBook && (tab === "cards" || tab === "quiz") && state.vocabularyBooks.length) {
      const firstNonEmpty = state.vocabularyBooks.find((b) => Number(b.entryCount) > 0) || state.vocabularyBooks[0];
      if (firstNonEmpty) {
        state.studyBook = firstNonEmpty.name;
        state.deckFilter = firstNonEmpty.name;
        saveActiveVocabBook(firstNonEmpty.name);
        if (typeof fcSwipe !== "undefined") fcSwipe.bookKey = null;
        fcProgress.autoRestoredBooks.delete(getFcBookKey());
      }
    }
  }
  renderBookSelectors();
  $("#view-vocabulary").classList.toggle("flashcard-mode", tab === "cards");
  $("#view-vocabulary").classList.toggle("quiz-mode", tab === "quiz");
  $("#view-vocabulary").classList.toggle("study-mode", tab === "study");
  if (tab === "quiz") resetQuiz();
  document.querySelectorAll("[data-vocab-tab]").forEach((button) => button.classList.toggle("active", button.dataset.vocabTab === tab));
  $("#vocab-list-panel").hidden = tab !== "list";
  $("#book-management").hidden = isTb || tab !== "list";
  if ($("#vocab-textbook-hub")) $("#vocab-textbook-hub").hidden = !isTb || tab !== "list";
  $("#vocab-add-workspace").hidden = isTb || tab !== "list" || !state.vocabAddOpen;
  if (tab !== "list") $("#import-preview").hidden = true;
  $(".deck-filter-row").hidden = tab !== "list";
  $("#flashcard-panel").hidden = tab !== "cards";
  if ($("#study-studio-panel")) $("#study-studio-panel").hidden = tab !== "study";
  $("#quiz-panel").hidden = tab !== "quiz";
  if ($("#rewards-panel")) $("#rewards-panel").hidden = tab !== "rewards";
  if (tab === "rewards" && typeof loadRewardsSummary === "function") loadRewardsSummary();
  if (tab === "study" && typeof window.renderQuizletAnkiStudio === "function") window.renderQuizletAnkiStudio();
  if (tab === "list" && isTb) window.kotobaVocabTextbooks?.renderHub?.();
  window.kotobaSound?.syncButtons?.();
  renderFlashcard();
  renderQuiz();
}

function setVocabularyAddMode(mode) {
  state.vocabAddMode = mode;
  document.querySelectorAll("[data-add-mode]").forEach((button) => {
    const active = button.dataset.addMode === mode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("[data-add-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.addPanel !== mode;
  });
}

function openVocabularyAdd(defaultMode = "manual") {
  if (window.kotobaVocabTextbooks?.isTextbookActive?.()) {
    window.kotobaVocabTextbooks.setSourceMode("personal", { rerender: true });
  }
  state.vocabAddOpen = true;
  const mode = typeof defaultMode === "string" && defaultMode ? defaultMode : "manual";
  setVocabularyAddMode(mode);
  if (state.vocabTab !== "list") setVocabTab("list");
  renderBookSelectors();
  $("#vocab-add-workspace").hidden = state.vocabTab !== "list";
  $("#vocab-add-workspace").scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeVocabularyAdd() {
  state.vocabAddOpen = false;
  $("#vocab-add-workspace").hidden = true;
}

function bindVocabularyWorkspaceExtras() {
  if (bindVocabularyWorkspaceExtras._bound) return;
  bindVocabularyWorkspaceExtras._bound = true;

  document.addEventListener("click", (event) => {
    const modeBtn = event.target.closest("[data-book-mode-btn]");
    if (modeBtn) {
      const picker = modeBtn.closest("[data-book-target]");
      if (picker) setBookTargetMode(picker.dataset.bookTarget, modeBtn.dataset.bookModeBtn);
      return;
    }

    const delRow = event.target.closest("[data-remove-import-row]");
    if (delRow && state.pendingImport) {
      const idx = Number(delRow.dataset.removeImportRow);
      state.pendingImport.entries.splice(idx, 1);
      renderImportPreview();
      return;
    }

    const pageBtn = event.target.closest("[data-import-page]");
    if (pageBtn && state.pendingImport) {
      state.pendingImport.page = Math.max(1, Number(pageBtn.dataset.importPage) || 1);
      renderImportPreview();
      $("#import-preview-list")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }

    if (event.target.closest("[data-close-ai-summary]") && $("#ai-added-summary")) {
      $("#ai-added-summary").hidden = true;
      return;
    }

    const masteryFilterBtn = event.target.closest("[data-mastery-filter]");
    if (masteryFilterBtn) {
      state.masteryFilter = masteryFilterBtn.dataset.masteryFilter || "ALL";
      state.vocabPage = 1;
      renderVocabulary();
      return;
    }

    const wordMasteryBtn = event.target.closest("[data-set-mastery-id]");
    if (wordMasteryBtn) {
      updateVocabularyMastery(wordMasteryBtn.dataset.setMasteryId, wordMasteryBtn.dataset.masteryValue);
      return;
    }

    const cardMasteryBtn = event.target.closest("[data-flashcard-mastery]");
    if (cardMasteryBtn) {
      commitFlashcardSwipe(cardMasteryBtn.dataset.flashcardMastery);
      return;
    }

    const speakBtn = event.target.closest("[data-fc-speak]");
    if (speakBtn) {
      event.stopPropagation();
      const entries = getFlashcardDeck();
      const current = entries[state.cardIndex];
      if (current?.japanese && typeof speakJapaneseText === "function") {
        speakJapaneseText(current.japanese);
      }
      return;
    }

    const starListBtn = event.target.closest("[data-toggle-star-id]");
    if (starListBtn) {
      event.stopPropagation();
      window.kotobaToggleVocabStar?.(starListBtn.dataset.toggleStarId);
      return;
    }

    const fcStarBtn = event.target.closest("[data-fc-star]");
    if (fcStarBtn) {
      event.stopPropagation();
      const current = getFlashcardDeck()[state.cardIndex];
      if (current) window.kotobaToggleVocabStar?.(current.id);
      return;
    }

    const fcEditCardBtn = event.target.closest("[data-fc-edit-card]");
    if (fcEditCardBtn) {
      event.stopPropagation();
      const current = getFlashcardDeck()[state.cardIndex];
      if (current) openEditWordModal(current.id);
      return;
    }

    const editWordBtn = event.target.closest("[data-edit-word]");
    if (editWordBtn) {
      openEditWordModal(editWordBtn.dataset.editWord);
      return;
    }

    const bannerBookEditBtn = event.target.closest("#book-mastery-banner [data-book-edit]");
    if (bannerBookEditBtn) {
      openEditBookModal(bannerBookEditBtn.dataset.bookEdit);
      return;
    }

    const fcEditHvBtn = event.target.closest("[data-fc-edit-hanviet]");
    if (fcEditHvBtn) {
      event.stopPropagation();
      const current = getFlashcardDeck()[state.cardIndex];
      if (current) openEditWordModal(current.id, "hanViet");
      return;
    }

    const fcFilterBtn = event.target.closest("[data-fc-filter]");
    if (fcFilterBtn) {
      fcSwipe.filterMode = fcFilterBtn.dataset.fcFilter || "all";
      fcSwipe.roundFilterWeak = false;
      fcSwipe.shuffledActive = false;
      fcSwipe.bookKey = null;
      fcSwipe.roundCompleted = false;
      fcSwipe.history = [];
      state.cardIndex = 0;
      fcProgress.decidedInSession.add(getFcBookKey());
      renderFlashcard();
      scheduleSaveFlashcardProgress({ immediate: true });
      return;
    }

    const ankiBtn = event.target.closest("[data-anki-rate]");
    if (ankiBtn) {
      commitFlashcardAnkiRate(ankiBtn.dataset.ankiRate);
    }
  });

  document.addEventListener("click", (event) => {
    if (event.target.closest("#card-flip-btn")) {
      toggleFlashcardFlip();
    } else if (event.target.closest("#fc-checkpoint-pill") || event.target.closest("#fc-checkpoint-tail-btn")) {
      fcCheckpoint.launchQuiz();
    } else if (event.target.closest("#card-undo-btn")) {
      undoLastFlashcardSwipe();
    } else if (event.target.closest("#card-shuffle-btn")) {
      shuffleFlashcardDeck();
    } else if (event.target.closest("#flashcard-fullscreen-btn")) {
      toggleFlashcardFullscreen();
    } else if (event.target.closest("#fc-resume-continue-btn")) {
      resumeFlashcardFromSavedProgress();
    } else if (event.target.closest("#fc-resume-restart-btn") || event.target.closest("#card-restart-btn")) {
      restartFlashcardFromBeginning();
    } else if (event.target.closest("#fc-review-weak-btn")) {
      startFlashcardWeakRound();
    } else if (event.target.closest("#fc-restart-all-btn")) {
      restartFlashcardFullRound();
    } else if (event.target.closest("#fc-anki-toggle")) {
      const btn = $("#fc-anki-toggle");
      const bar = $("#fc-anki-actions");
      if (btn && bar) {
        const nextOpen = bar.hidden;
        bar.hidden = !nextOpen;
        btn.setAttribute("aria-expanded", String(nextOpen));
        btn.textContent = nextOpen ? "⏰ Anki ▴" : "⏰ Anki ▾";
      }
    } else if (event.target.closest("#vocab-book-edit-close") || event.target.closest("#vocab-book-edit-cancel")) {
      hideEditBookModal();
    } else if (event.target === $("#vocab-book-edit-modal")) {
      hideEditBookModal();
    } else if (event.target.closest("#vocab-entry-edit-close") || event.target.closest("#vocab-entry-edit-cancel") || event.target.closest("#edit-word-cancel")) {
      hideEditWordModal();
    } else if (event.target === $("#vocab-entry-edit-modal")) {
      hideEditWordModal();
    } else if (event.target.closest("#edit-word-hv-suggest")) {
      suggestEditWordHanViet();
    } else if (event.target.closest("#edit-word-ai-example-btn")) {
      generateAiExampleForEditModal();
    } else if (event.target.closest("#manual-ai-example-btn")) {
      generateAiExampleForManualAdd();
    }
  });

  document.addEventListener("submit", (event) => {
    if (event.target?.id === "vocab-book-edit-form") {
      saveEditedBook(event);
    } else if (event.target?.id === "vocab-entry-edit-form") {
      saveEditedWord(event);
    }
  });

  document.addEventListener("fullscreenchange", syncFlashcardFullscreenBtn);
  window.addEventListener("pagehide", flushFlashcardProgressKeepalive);
  window.addEventListener("beforeunload", flushFlashcardProgressKeepalive);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushFlashcardProgressKeepalive();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if ($("#vocab-book-edit-modal") && !$("#vocab-book-edit-modal").hidden) {
        hideEditBookModal();
        return;
      }
      if ($("#vocab-entry-edit-modal") && !$("#vocab-entry-edit-modal").hidden) {
        hideEditWordModal();
        return;
      }
      const panel = $("#flashcard-panel");
      if (panel?.classList.contains("is-flashcard-fullscreen")) {
        panel.classList.remove("is-flashcard-fullscreen");
        syncFlashcardFullscreenBtn();
      }
    }
  });

  document.addEventListener("keydown", (event) => {
    const vocabView = $("#view-vocabulary");
    if (!vocabView?.classList.contains("active") || state.vocabTab !== "cards") return;
    if ($("#auth-modal") && !$("#auth-modal").hidden) return;
    if ($("#kotoba-dialog-modal") && !$("#kotoba-dialog-modal").hidden) return;
    if (window.kotobaFocusQuiz?.isOpen?.()) return;
    if ($("#vocab-book-edit-modal") && !$("#vocab-book-edit-modal").hidden) return;
    if ($("#vocab-entry-edit-modal") && !$("#vocab-entry-edit-modal").hidden) return;
    const active = document.activeElement;
    if (active && (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable)) return;

    if (event.key === "ArrowLeft" || event.key === "1") {
      event.preventDefault();
      commitFlashcardSwipe("UNLEARNED");
    } else if (event.key === "ArrowRight" || event.key === "2") {
      event.preventDefault();
      commitFlashcardSwipe("MASTERED");
    } else if (event.key === "ArrowUp" || event.key === " " || event.code === "Space") {
      event.preventDefault();
      toggleFlashcardFlip();
    } else if (event.key === "z" || event.key === "Z" || event.key === "Backspace") {
      if (!fcSwipe.history.length) return;
      event.preventDefault();
      undoLastFlashcardSwipe();
    }
  });
  if (typeof bindVocabImportEvents === "function") {
    bindVocabImportEvents();
  }
}

// Bound from app-core.js -> bindEvents() after loadPageFragments() completes.

function renderQuiz() {
  const allEntries = state.quizEntries;
  const feedback = $("#quiz-feedback");
  const prompt = $("#quiz-prompt");
  const options = $("#quiz-options");
  const summary = $("#quiz-summary");
  const nextButton = $("#quiz-next");
  feedback.textContent = "";
  if (state.quizCompleted) {
    const total = allEntries.length;
    const correctPercent = total ? Math.round((state.quizCorrectCount / total) * 100) : 0;
    const wrongPercent = 100 - correctPercent;
    const mistakeRows = state.quizMistakeEntries.length
      ? `<ul class="quiz-review-list">${state.quizMistakeEntries.map((entry) => `
          <li><strong lang="ja">${escapeHtml(entry.japanese)}</strong><span>${escapeHtml(entry.reading || "Chưa có cách đọc")} · ${escapeHtml(entry.vietnamese || "Chưa có nghĩa")}</span></li>
        `).join("")}</ul>`
      : `<p class="quiz-no-mistakes">Không có câu sai ở lượt đầu. Làm tốt lắm!</p>`;
    $("#quiz-progress").textContent = "Hoàn tất";
    prompt.hidden = true;
    options.hidden = true;
    feedback.hidden = true;
    summary.hidden = false;
    summary.innerHTML = `
      <div class="quiz-result-heading"><p class="eyebrow">KẾT QUẢ LƯỢT ĐẦU</p><h3>Bạn đã hoàn thành bài quiz</h3></div>
      <div class="quiz-result-grid">
        <div class="quiz-result-stat is-correct"><span>Đúng</span><strong>${correctPercent}%</strong><small>${state.quizCorrectCount} / ${total} câu</small></div>
        <div class="quiz-result-stat is-wrong"><span>Sai</span><strong>${wrongPercent}%</strong><small>${state.quizMistakeEntries.length} / ${total} câu</small></div>
      </div>
      <section class="quiz-attention"><h4>Câu nên chú ý</h4>${mistakeRows}</section>
      <p class="quiz-retry-note">Tỉ lệ tính theo lượt đầu. Các câu sai đã được làm lại và trả lời đúng trước khi kết thúc.</p>`;
    nextButton.disabled = false;
    nextButton.textContent = "Làm lại bài kiểm tra";
    return;
  }
  prompt.hidden = false;
  options.hidden = false;
  feedback.hidden = false;
  summary.hidden = true;
  if (state.quizRound === "initial" && allEntries.length < 2) {
    $("#quiz-progress").textContent = "";
    $("#quiz-word").textContent = state.studyBook
      ? allEntries.length ? allEntries[0].japanese : "Sổ từ cần thêm nghĩa"
      : "Hãy chọn một sổ từ";
    $("#quiz-reading").textContent = state.studyBook
      ? "Thêm nghĩa tiếng Việt cho ít nhất 2 từ trong sổ đã chọn để bắt đầu trắc nghiệm."
      : "Chọn sổ từ bên trên để bắt đầu trắc nghiệm.";
    options.innerHTML = "";
    nextButton.disabled = true;
    return;
  }
  if (state.quizRound === "initial" && state.quizIndex >= allEntries.length) {
    if (state.quizMistakeEntries.length) {
      state.quizRound = "retry";
      state.quizRetryEntries = [...state.quizMistakeEntries];
      state.quizIndex = 0;
    } else {
      state.quizCompleted = true;
      renderQuiz();
      return;
    }
  }
  if (state.quizRound === "retry" && !state.quizRetryEntries.length) {
    state.quizCompleted = true;
    renderQuiz();
    return;
  }
  const entries = state.quizRound === "retry" ? state.quizRetryEntries : allEntries;
  state.quizIndex %= entries.length;
  state.quizAnswered = false;
  state.quizLastAnswerCorrect = false;
  nextButton.disabled = true;
  nextButton.textContent = state.quizRound === "retry"
    ? "Câu tiếp theo →"
    : state.quizIndex === entries.length - 1 ? "Hoàn thành lượt này" : "Câu tiếp theo →";
  const answer = entries[state.quizIndex];
  const distractors = shuffled(allEntries.filter((entry) => entry.id !== answer.id)).slice(0, 3);
  state.quizOptions = shuffled([{ entry: answer, correct: true }, ...distractors.map((entry) => ({ entry, correct: false }))]);
  $("#quiz-progress").textContent = state.quizRound === "retry"
    ? `Ôn câu sai ${state.quizIndex + 1} / ${entries.length}`
    : `${state.quizIndex + 1} / ${entries.length}`;
  $("#quiz-word").textContent = answer.japanese;
  $("#quiz-reading").textContent = answer.reading || "Chọn nghĩa tiếng Việt phù hợp";
  options.innerHTML = state.quizOptions.map((option, index) =>
    `<button class="quiz-option" type="button" data-option="${index}">${escapeHtml(option.entry.vietnamese || "Chưa có nghĩa")}</button>`
  ).join("");
}

function answerQuiz(event) {
  const button = event.target.closest("[data-option]");
  if (!button || button.disabled || state.quizAnswered || state.quizCompleted) return;
  state.quizAnswered = true;
  const option = state.quizOptions[Number(button.dataset.option)];
  if (!option) return;
  const correct = state.quizOptions.find((item) => item.correct)?.entry;
  if (!correct) return;
  state.quizLastAnswerCorrect = option.correct;
  state.quizStreak = option.correct ? (state.quizStreak || 0) + 1 : 0;
  window.kotobaSound?.playQuizOutcome(option.correct, state.quizStreak);
  const buttons = [...$("#quiz-options").querySelectorAll(".quiz-option")];
  buttons.forEach((item) => { item.disabled = true; });
  button.classList.add(option.correct ? "correct" : "incorrect");
  if (option.correct && state.quizRound === "initial") state.quizCorrectCount++;
  if (!option.correct) {
    const correctIndex = state.quizOptions.findIndex((item) => item.correct);
    buttons[correctIndex]?.classList.add("correct");
    if (state.quizRound === "initial" && !state.quizMistakeEntries.some((entry) => entry.id === correct.id)) {
      state.quizMistakeEntries.push(correct);
    }
  }
  $("#quiz-feedback").textContent = option.correct
    ? state.quizRound === "retry"
      ? `Chính xác! Đã hoàn thành câu cần ôn. ${correct.example || ""}`
      : `Chính xác! ${correct.example || "Tiếp tục ôn tập để ghi nhớ lâu hơn."}`
    : state.quizRound === "retry"
      ? `Chưa đúng — đáp án là: ${correct.vietnamese || correct.japanese}. Câu này vẫn cần làm lại.`
      : `Chưa đúng — đáp án là: ${correct.vietnamese || correct.japanese}. Câu này sẽ xuất hiện ở lượt ôn lại.`;
  if (state.quizRound === "initial" && state.quizIndex === state.quizEntries.length - 1) {
    $("#quiz-next").textContent = state.quizMistakeEntries.length ? "Làm lại câu sai" : "Xem kết quả";
  } else if (state.quizRound === "retry" && option.correct && state.quizRetryEntries.length === 1) {
    $("#quiz-next").textContent = "Xem kết quả";
  }
  $("#quiz-next").disabled = false;
}

function advanceQuiz() {
  if (state.quizCompleted) {
    resetQuiz();
  } else if (state.quizAnswered) {
    if (state.quizRound === "retry") {
      if (state.quizLastAnswerCorrect) {
        state.quizRetryEntries.splice(state.quizIndex, 1);
        if (!state.quizRetryEntries.length) state.quizCompleted = true;
        else if (state.quizIndex >= state.quizRetryEntries.length) state.quizIndex = 0;
      } else {
        state.quizIndex = (state.quizIndex + 1) % state.quizRetryEntries.length;
      }
    } else {
      state.quizIndex++;
    }
  } else {
    return;
  }
  renderQuiz();
}

function resetQuiz() {
  state.quizIndex = 0;
  state.quizCorrectCount = 0;
  state.quizAnswered = false;
  state.quizCompleted = false;
  state.quizRound = "initial";
  state.quizEntries = studyVocabulary().filter((entry) => entry.vietnamese?.trim());
  state.quizMistakeEntries = [];
  state.quizRetryEntries = [];
  state.quizLastAnswerCorrect = false;
}

async function analyzeVocabularyEntry(button) {
  const pool = [...state.vocabulary, ...(window.kotobaVocabTextbooks?.getActiveEntries?.() || [])];
  const entry = pool.find((item) => String(item.id) === button.dataset.analyzeWord);
  if (!entry) return toast("Không tìm thấy từ cần phân tích.", "error");
  const card = button.closest(".vocab-item");
  const result = card.querySelector("[data-ai-result]");
  result.hidden = false;
  result.innerHTML = inlineLoadingMarkup("Đang phân tích riêng từ này theo ngữ cảnh JLPT…");
  await withButtonLoading(button, "Đang phân tích…", async () => {
    try {
      const response = await api("/api/ai/analyze", {
        method: "POST",
        body: JSON.stringify({
          terms: [[entry.japanese, entry.reading, entry.vietnamese].filter(Boolean).join(" — ")]
        })
      });
      const item = response.items?.[0];
      if (!item) throw new Error("AI không trả về nội dung phân tích cho từ này.");
      result.innerHTML = `
        <strong lang="ja">${escapeHtml(item.term)} <span>${escapeHtml(item.reading)}</span></strong>
        <dl>
          <div><dt>Hán Việt</dt><dd>${escapeHtml(item.hanViet)}</dd></div>
          <div><dt>Âm On</dt><dd>${escapeHtml(item.onYomi)}</dd></div>
          <div><dt>Âm Kun</dt><dd>${escapeHtml(item.kunYomi)}</dd></div>
        </dl>
        <p lang="ja">${escapeHtml(item.exampleJa)}</p>
        <p>${escapeHtml(item.exampleVi)}</p>
        <small><b>Ngữ cảnh Mondai JLPT:</b> ${escapeHtml(item.jlptContext)}</small>`;
      toast(`Đã phân tích từ ${entry.japanese}.`, "success");
    } catch (error) {
      result.textContent = error.message;
      toast(error.message, "error");
    }
  });
}
