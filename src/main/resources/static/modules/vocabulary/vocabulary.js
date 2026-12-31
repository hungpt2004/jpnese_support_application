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
      if (showInline) listEl.innerHTML = inlineLoadingMarkup("Đang tải danh sách từ vựng…");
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
    if (showInline) listEl.innerHTML = inlineLoadingMarkup("Đang tải danh sách từ vựng…");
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
      if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(res.pointsBalance);
      if ($("#home-points-balance")) $("#home-points-balance").textContent = String(res.pointsBalance);
      if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = String(res.pointsBalance);
      if ($("#game-reward-points")) $("#game-reward-points").textContent = `🪙 ${res.pointsBalance}`;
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

/* ===== Option 2: File Import + Live Editable Preview ===== */
async function importVocabulary(event) {
  const fileInput = event.currentTarget || $("#file-input");
  const file = fileInput?.files?.[0];
  if (!file) return;
  await processVocabularyImportFile(file, fileInput);
}

const IMPORT_FIELD_OPTIONS = [
  { key: "japanese", label: "Từ tiếng Nhật * (bắt buộc)" },
  { key: "reading", label: "Cách đọc (Hiragana / Katakana)" },
  { key: "hanViet", label: "Âm Hán Việt" },
  { key: "vietnamese", label: "Nghĩa tiếng Việt" },
  { key: "example", label: "Câu ví dụ" },
  { key: "ignore", label: "⊘ Bỏ qua cột này" }
];

function formatImportDetectionLabel(source) {
  const map = {
    AI: "AI phân tích ngữ nghĩa",
    HEADER_AND_CONTENT: "Tiêu đề & nội dung cột",
    SMART_CONTENT: "Tự phân tích chữ Nhật / Việt",
    USER: "Người dùng tự chỉnh",
    EMPTY: "File trống"
  };
  return map[source] || "Tự động ghép cột";
}

function getAssignedFieldForColumn(mapping, colIdx) {
  if (!mapping) return "ignore";
  for (const field of ["japanese", "reading", "hanViet", "vietnamese", "example"]) {
    if (Number(mapping[field]) === colIdx) return field;
  }
  return "ignore";
}

function collectColumnSamples(rawRows, hasHeader, colIdx, limit = 2) {
  const start = hasHeader ? 1 : 0;
  const samples = [];
  for (let i = start; i < rawRows.length && samples.length < limit; i++) {
    const val = (rawRows[i]?.[colIdx] ?? "").trim();
    if (val) samples.push(val);
  }
  return samples;
}

function rebuildImportEntriesFromRaw(pending) {
  if (!pending || !Array.isArray(pending.rawRows)) return;
  const map = pending.columnMapping || {};
  const start = pending.hasHeader ? 1 : 0;
  const jpIdx = Number.isInteger(map.japanese) ? map.japanese : -1;
  const rdIdx = Number.isInteger(map.reading) ? map.reading : -1;
  const hvIdx = Number.isInteger(map.hanViet) ? map.hanViet : -1;
  const viIdx = Number.isInteger(map.vietnamese) ? map.vietnamese : -1;
  const exIdx = Number.isInteger(map.example) ? map.example : -1;
  const cell = (row, idx) => (idx >= 0 && idx < row.length ? (row[idx] || "").trim() : "");

  const targetBook = ($("#import-preview-set-name")?.value || "").trim().toLowerCase();
  const seen = new Set();
  if (targetBook && Array.isArray(state.vocabulary)) {
    for (const item of state.vocabulary) {
      if ((item.setName || "Từ vựng của tôi").trim().toLowerCase() === targetBook && item.japanese) {
        seen.add(String(item.japanese).trim().toLowerCase());
      }
    }
  }
  const entries = [];
  let dupes = 0;

  for (let i = start; i < pending.rawRows.length && entries.length < 20000; i++) {
    const row = pending.rawRows[i] || [];
    const japanese = jpIdx >= 0 ? cell(row, jpIdx).replace(/^[0-9０-９]+[.)．、\s]+/, "").trim() : "";
    if (!japanese) continue;
    const key = japanese.toLowerCase();
    if (seen.has(key)) {
      dupes++;
      continue;
    }
    seen.add(key);
    entries.push({
      japanese,
      reading: cell(row, rdIdx),
      hanViet: cell(row, hvIdx),
      vietnamese: cell(row, viIdx),
      example: cell(row, exIdx)
    });
  }
  pending.entries = entries;
  pending.duplicatesSkipped = dupes;
  pending.page = 1;
}

function renderImportColumnMapper() {
  const mapperEl = $("#import-column-mapper");
  if (!mapperEl) return;
  const pending = state.pendingImport;
  if (!pending || pending.source !== "file" || !Array.isArray(pending.rawRows) || !pending.rawRows.length) {
    mapperEl.hidden = true;
    mapperEl.innerHTML = "";
    return;
  }

  const colCount = Math.max(
    pending.rawHeaders?.length || 0,
    ...pending.rawRows.slice(0, 15).map((r) => r.length)
  );
  const mapping = pending.columnMapping || {};
  const canSwapJpReading = (mapping.japanese ?? -1) >= 0 && (mapping.reading ?? -1) >= 0;
  const canSwapJpViet = (mapping.japanese ?? -1) >= 0 && (mapping.vietnamese ?? -1) >= 0;
  const missingJapaneseCol = !(Number.isInteger(mapping.japanese) && mapping.japanese >= 0);

  const cards = Array.from({ length: colCount }, (_, colIdx) => {
    const assigned = getAssignedFieldForColumn(mapping, colIdx);
    const headerTitle = pending.hasHeader && pending.rawRows[0]?.[colIdx]?.trim()
      ? pending.rawRows[0][colIdx].trim()
      : (pending.rawHeaders?.[colIdx] && pending.hasHeader ? pending.rawHeaders[colIdx] : `Cột ${colIdx + 1}`);
    const samples = collectColumnSamples(pending.rawRows, pending.hasHeader, colIdx, 2);
    const optionsHtml = IMPORT_FIELD_OPTIONS.map((opt) =>
      `<option value="${opt.key}" ${assigned === opt.key ? "selected" : ""}>${escapeHtml(opt.label)}</option>`
    ).join("");

    return `
      <div class="mapper-col-card ${assigned === "ignore" ? "is-ignored" : "is-mapped"} ${assigned === "japanese" ? "is-primary" : ""}">
        <div class="mapper-col-top">
          <span class="mapper-col-index">Cột ${colIdx + 1}</span>
          <strong class="mapper-col-name" title="${escapeHtml(headerTitle)}">${escapeHtml(headerTitle)}</strong>
        </div>
        <select class="mapper-field-select" data-map-col="${colIdx}" aria-label="Chọn dữ liệu cho cột ${colIdx + 1}">
          ${optionsHtml}
        </select>
        <div class="mapper-col-samples">
          ${samples.length
            ? samples.map((s) => `<span lang="ja" title="${escapeHtml(s)}">${escapeHtml(s)}</span>`).join("")
            : `<em class="mapper-sample-empty">(Cột trống ở các dòng đầu)</em>`}
        </div>
      </div>`;
  }).join("");

  mapperEl.hidden = false;
  mapperEl.innerHTML = `
    <div class="mapper-head">
      <div>
        <strong>🎛️ Ghép cột thông minh (Column Mapper)</strong>
        <p>${missingJapaneseCol
          ? "⚠️ Chưa chọn cột nào làm Từ tiếng Nhật * — hãy chọn lại cột bên dưới."
          : "Nếu file khác thứ tự hoặc thiếu tiêu đề, chọn lại đúng cột — bảng xem trước cập nhật tức thì."}</p>
      </div>
      <div class="mapper-controls">
        <label class="mapper-header-toggle">
          <input type="checkbox" id="import-has-header" ${pending.hasHeader ? "checked" : ""}>
          <span>Dòng đầu là tiêu đề</span>
        </label>
        ${canSwapJpReading ? `<button type="button" class="mini-action-btn" data-swap-cols="japanese,reading">⇄ Đổi Nhật ↔ Đọc</button>` : ""}
        ${canSwapJpViet ? `<button type="button" class="mini-action-btn" data-swap-cols="japanese,vietnamese">⇄ Đổi Nhật ↔ Việt</button>` : ""}
        <button type="button" class="mini-action-btn" id="import-reset-mapping">↻ Khôi phục mặc định</button>
      </div>
    </div>
    <div class="mapper-grid">${cards}</div>`;
}

async function downloadVocabularyTemplate() {
  const btn = $("#download-import-template");
  await withButtonLoading(btn, "Đang tải mẫu…", async () => {
    try {
      const response = await fetch("/api/vocabulary/import/template", { credentials: "same-origin" });
      if (!response.ok) throw new Error("Không thể tải file mẫu.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "kotobapilot-vocab-template.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast("Đã tải file mẫu CSV chuẩn (hỗ trợ tiếng Nhật & Việt).", "success");
    } catch (error) {
      toast(error.message || "Không thể tải file mẫu.", "error");
    }
  });
}

async function processVocabularyImportFile(file, fileInput = $("#file-input")) {
  const setName = resolveTargetBookName("file") || "Từ vựng đã nhập";
  const form = new FormData();
  form.append("file", file);
  form.append("setName", setName);
  form.append("useAi", String(Boolean($("#file-ai")?.checked)));
  const dropzone = $("#file-dropzone");
  setBoxLoading(dropzone, true);
  toast("Đang phân tích cấu trúc cột & đọc file…", "info", 0);
  try {
    const result = await api("/api/vocabulary/import/preview", { method: "POST", body: form });
    state.pendingImport = {
      ...result,
      source: "file",
      page: 1,
      pageSize: 50,
      search: "",
      onlyMissing: false,
      columnMapping: { ...(result.columnMapping || {}) },
      initialMapping: { ...(result.columnMapping || {}) },
      initialHasHeader: Boolean(result.hasHeader)
    };
    if ($("#import-preview-search")) $("#import-preview-search").value = "";
    if ($("#import-preview-missing-only")) $("#import-preview-missing-only").checked = false;
    $("#import-preview-set-name").value = setName;
    renderImportPreview();
    $("#import-preview").hidden = false;
    $("#import-preview").scrollIntoView({ behavior: "smooth", block: "start" });
    const detectedBy = formatImportDetectionLabel(result.detectionSource);
    toast(result.entries.length
      ? `Đã nhận diện (${detectedBy}) và đọc ${result.entries.length.toLocaleString("vi-VN")} từ. Kiểm tra trước khi lưu.`
      : "Không tìm thấy từ trong file; hãy kiểm tra lại bảng ghép cột hoặc thêm dòng thủ công.", "info", 3600);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBoxLoading(dropzone, false);
    if (fileInput) fileInput.value = "";
  }
}

function renderImportPreview() {
  if (!state.pendingImport) return;
  const pending = state.pendingImport;
  const { entries = [], duplicatesSkipped = 0, source, rawRows, columnMapping, delimiterLabel, detectionSource } = pending;
  const showHanViet = entries.some((e) => e.hanViet?.trim()) || Number(columnMapping?.hanViet ?? -1) >= 0;
  const missingCount = entries.filter((e) => !e.reading?.trim() || !e.vietnamese?.trim() || !e.example?.trim()).length;
  const sourceLabel = source === "ai"
    ? "từ AI"
    : source === "manual"
      ? "thủ công"
      : "từ file";

  $("#import-preview-summary").textContent = `Kiểm tra trước khi lưu: bảng hỗ trợ phân trang 50 từ/trang để chỉnh sửa nhanh dù file có hàng chục nghìn dòng.`;
  $("#import-preview-title").textContent = `Bảng xem trước (${sourceLabel})`;

  const badgesEl = $("#import-preview-badges");
  if (badgesEl) {
    badgesEl.innerHTML = `
      <span class="preview-stat-chip">Tổng: <strong>${entries.length.toLocaleString("vi-VN")}</strong> từ</span>
      ${source === "file" && delimiterLabel ? `<span class="preview-stat-chip">Định dạng: <strong>${escapeHtml(delimiterLabel)}</strong></span>` : ""}
      ${source === "file" && rawRows?.length ? `<span class="preview-stat-chip is-ok">✨ Nhận diện: <strong>${escapeHtml(formatImportDetectionLabel(detectionSource))}</strong></span>` : ""}
      ${duplicatesSkipped ? `<span class="preview-stat-chip is-muted">Trùng đã bỏ qua: <strong>${duplicatesSkipped.toLocaleString("vi-VN")}</strong></span>` : ""}
      ${missingCount ? `<span class="preview-stat-chip is-warn">⚠ <strong>${missingCount.toLocaleString("vi-VN")}</strong> dòng còn thiếu ô</span>` : `<span class="preview-stat-chip is-ok">✓ Đầy đủ thông tin</span>`}`;
  }

  renderImportColumnMapper();

  const q = (pending.search || "").trim().toLowerCase();
  const onlyMissing = Boolean(pending.onlyMissing);
  const indexed = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (onlyMissing && e.japanese?.trim() && e.reading?.trim() && e.vietnamese?.trim() && e.example?.trim()) {
      continue;
    }
    if (q) {
      const hay = `${e.japanese || ""} ${e.reading || ""} ${e.hanViet || ""} ${e.vietnamese || ""} ${e.example || ""}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    indexed.push({ origIdx: i, entry: e });
  }

  const pageSize = Math.max(10, Number(pending.pageSize) || 50);
  const totalPages = Math.max(1, Math.ceil(indexed.length / pageSize));
  pending.page = Math.max(1, Math.min(Number(pending.page) || 1, totalPages));
  const startIdx = (pending.page - 1) * pageSize;
  const pageItems = indexed.slice(startIdx, startIdx + pageSize);

  const toolbarEl = $("#import-preview-toolbar");
  if (toolbarEl) toolbarEl.hidden = entries.length === 0;
  const paginationEl = $("#import-preview-pagination");
  if (paginationEl) {
    if (indexed.length > pageSize || totalPages > 1) {
      const shownFrom = indexed.length ? startIdx + 1 : 0;
      const shownTo = Math.min(indexed.length, startIdx + pageSize);
      paginationEl.hidden = false;
      paginationEl.innerHTML = `
        <span class="preview-page-info">Hiển thị <b>${shownFrom}–${shownTo}</b> / ${indexed.length.toLocaleString("vi-VN")}</span>
        <button type="button" class="mini-action-btn" data-import-page="${pending.page - 1}" ${pending.page <= 1 ? "disabled" : ""}>← Trước</button>
        <span class="preview-page-num">Trang ${pending.page} / ${totalPages}</span>
        <button type="button" class="mini-action-btn" data-import-page="${pending.page + 1}" ${pending.page >= totalPages ? "disabled" : ""}>Sau →</button>`;
    } else {
      paginationEl.hidden = true;
      paginationEl.innerHTML = "";
    }
  }

  $("#import-preview-list").innerHTML = pageItems.length ? `
    <table class="review-sheet">
      <thead>
        <tr>
          <th scope="col" class="review-row-number">#</th>
          <th scope="col">Tiếng Nhật *</th>
          <th scope="col">Cách đọc</th>
          ${showHanViet ? `<th scope="col">Âm Hán Việt</th>` : ""}
          <th scope="col">Nghĩa tiếng Việt</th>
          <th scope="col">Câu ví dụ</th>
          <th scope="col" class="review-row-action">Xóa</th>
        </tr>
      </thead>
      <tbody>${pageItems.map(({ origIdx, entry }) => `
        <tr data-import-row="${origIdx}">
          <th scope="row" class="review-row-number">${origIdx + 1}</th>
          <td><input data-import-field="japanese" class="${!entry.japanese?.trim() ? "cell-missing" : ""}" aria-label="Tiếng Nhật, dòng ${origIdx + 1}" value="${escapeHtml(entry.japanese || "")}" maxlength="200" required spellcheck="false"></td>
          <td><input data-import-field="reading" class="${!entry.reading?.trim() ? "cell-missing" : ""}" aria-label="Cách đọc, dòng ${origIdx + 1}" value="${escapeHtml(entry.reading || "")}" maxlength="200" spellcheck="false"></td>
          ${showHanViet ? `<td><input data-import-field="hanViet" aria-label="Âm Hán Việt, dòng ${origIdx + 1}" value="${escapeHtml(entry.hanViet || "")}" maxlength="200"></td>` : ""}
          <td><input data-import-field="vietnamese" class="${!entry.vietnamese?.trim() ? "cell-missing" : ""}" aria-label="Nghĩa tiếng Việt, dòng ${origIdx + 1}" value="${escapeHtml(entry.vietnamese || "")}" maxlength="500"></td>
          <td><input data-import-field="example" class="${!entry.example?.trim() ? "cell-missing" : ""}" aria-label="Câu ví dụ, dòng ${origIdx + 1}" value="${escapeHtml(entry.example || "")}" maxlength="600" spellcheck="false"></td>
          <td class="review-row-action"><button type="button" class="preview-row-delete" data-remove-import-row="${origIdx}" aria-label="Xóa dòng ${origIdx + 1}">×</button></td>
        </tr>`).join("")}</tbody>
    </table>` : `<p class="book-list-empty">${entries.length ? "Không có dòng nào khớp bộ lọc hiện tại." : "Chưa có mục nào khớp với cấu hình cột hiện tại. Hãy chọn lại cột “Từ tiếng Nhật *” ở bảng ghép cột phía trên hoặc thêm một dòng thủ công."}</p>`;

  $("#import-ai-enrich").disabled = entries.length === 0;
  $("#import-confirm").disabled = entries.length === 0;
}

function readImportPreviewEntries() {
  if (!state.pendingImport?.entries) return [];
  return state.pendingImport.entries.map((entry) => ({
    japanese: (entry.japanese || "").trim(),
    reading: (entry.reading || "").trim(),
    hanViet: (entry.hanViet || "").trim(),
    vietnamese: (entry.vietnamese || "").trim(),
    example: (entry.example || "").trim()
  }));
}

function closeImportPreview() {
  state.pendingImport = null;
  $("#import-preview").hidden = true;
  if ($("#import-column-mapper")) {
    $("#import-column-mapper").hidden = true;
    $("#import-column-mapper").innerHTML = "";
  }
  if ($("#file-input")) $("#file-input").value = "";
  if ($("#import-preview-set-name")) $("#import-preview-set-name").value = "";
}

async function enrichImportPreview() {
  const allEntries = state.pendingImport?.entries || [];
  const missingIndices = [];
  allEntries.forEach((values, index) => {
    if (values.japanese?.trim() && (!values.reading?.trim() || !values.vietnamese?.trim() || !values.example?.trim())) {
      missingIndices.push(index);
    }
  });
  if (!missingIndices.length) {
    toast("Các mục đều đã có đủ cách đọc, nghĩa và ví dụ.", "info");
    return;
  }
  const targetIndices = missingIndices.slice(0, 120);
  if (missingIndices.length > 120) {
    toast(`AI sẽ bổ sung trước 120 / ${missingIndices.length} dòng đầu còn thiếu để tránh quá tải.`, "info", 3200);
  }
  const button = $("#import-ai-enrich");
  await withButtonLoading(button, "AI đang bổ sung…", async () => {
    try {
      for (let start = 0; start < targetIndices.length; start += 20) {
        const batchIdx = targetIndices.slice(start, start + 20);
        setButtonLoading(button, true, `AI đang bổ sung ${Math.min(start + 20, targetIndices.length)}/${targetIndices.length}…`);
        const result = await api("/api/ai/vocabulary/enrich", {
          method: "POST",
          body: JSON.stringify({ entries: batchIdx.map((idx) => allEntries[idx]) })
        });
        batchIdx.forEach((entryIdx, bi) => {
          const item = allEntries[entryIdx];
          const fields = result.entries?.[bi] || {};
          for (const field of ["reading", "vietnamese", "example"]) {
            if (!item[field]?.trim() && fields[field]) {
              item[field] = fields[field];
            }
          }
        });
      }
      renderImportPreview();
      toast("AI đã bổ sung các ô còn thiếu. Hãy kiểm tra lại trước khi lưu.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function confirmVocabularyImport() {
  const entries = readImportPreviewEntries();
  if (!entries.length || entries.some((entry) => !entry.japanese)) {
    toast("Hãy kiểm tra lại: có dòng đang bị trống cột Từ tiếng Nhật *.", "error");
    return;
  }
  const setName = $("#import-preview-set-name").value.trim();
  if (!setName) {
    toast("Vui lòng nhập tên sổ từ trước khi lưu.", "error");
    return;
  }
  const button = $("#import-confirm");
  const BATCH_SIZE = 1500;
  await withButtonLoading(button, "Đang lưu vào sổ…", async () => {
    try {
      let totalImported = 0;
      let totalSkipped = 0;
      for (let start = 0; start < entries.length; start += BATCH_SIZE) {
        const chunk = entries.slice(start, start + BATCH_SIZE);
        const doneCount = Math.min(entries.length, start + chunk.length);
        if (entries.length > BATCH_SIZE) {
          setButtonLoading(button, true, `Đang lưu ${doneCount.toLocaleString("vi-VN")} / ${entries.length.toLocaleString("vi-VN")} từ…`);
        }
        const result = await api("/api/vocabulary/import/confirm", {
          method: "POST",
          body: JSON.stringify({ setName, entries: chunk, compact: true })
        });
        totalImported += Number(result.imported) || 0;
        totalSkipped += Number(result.duplicatesSkipped) || 0;
      }
      state.deckFilter = setName;
      state.studyBook = setName;
      saveActiveVocabBook(setName);
      state.vocabPage = 1;
      closeImportPreview();
      $("#vocabulary-form")?.reset();
      $("#vocabulary-ai-form")?.reset();
      updateAiDetectedTermsPreview();
      await loadVocabulary(true);
      closeVocabularyAdd();
      window.refreshDashboardStats?.({ triggerCelebration: true });
      toast(`Đã lưu ${totalImported.toLocaleString("vi-VN")} từ vào sổ “${setName}”${totalSkipped ? ` (bỏ qua ${totalSkipped.toLocaleString("vi-VN")} từ trùng)` : ""}.`, "success", 4200);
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

/* ===== Option 3: AI Smart Auto-Translate, Example Generation & Direct Save ===== */
function parseJapaneseInputTerms(rawText) {
  const cleaned = String(rawText || "")
    .replace(/[•・●▪\-–—]/g, "\n")
    .replace(/^\s*\d+[.)、]\s*/gm, "");
  const parts = cleaned
    .split(/[\r\n,;、；\t]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const tokens = [];
  parts.forEach((part) => {
    if (/\s+/.test(part) && !/[a-zA-Z]/.test(part)) {
      part.split(/\s+/).forEach((sub) => {
        const s = sub.trim();
        if (s) tokens.push(s);
      });
    } else {
      tokens.push(part);
    }
  });
  return [...new Set(tokens)];
}

function updateAiDetectedTermsPreview() {
  const input = $("#ai-vocab-input");
  const pill = $("#ai-term-count-pill");
  const chips = $("#ai-term-chips");
  if (!input || !pill || !chips) return;
  const terms = parseJapaneseInputTerms(input.value);
  if (!terms.length) {
    pill.textContent = "Chưa có từ nào";
    chips.hidden = true;
    chips.innerHTML = "";
    return;
  }
  pill.textContent = `Đã nhận diện ${terms.length} từ tiếng Nhật`;
  chips.hidden = false;
  chips.innerHTML = terms.slice(0, 24).map((term) => `<span class="ai-term-chip" lang="ja">${escapeHtml(term)}</span>`).join("")
    + (terms.length > 24 ? `<span class="ai-term-chip is-more">+${terms.length - 24} từ nữa</span>` : "");
}

async function buildAiPreview(event) {
  event.preventDefault();
  const setName = resolveTargetBookName("ai");
  if (!setName) {
    toast("Hãy chọn sổ có sẵn hoặc nhập tên sổ mới cho danh sách AI.", "error");
    return;
  }
  const uniqueTerms = parseJapaneseInputTerms($("#ai-vocab-input").value);
  if (!uniqueTerms.length) {
    toast("Hãy nhập ít nhất 1 từ tiếng Nhật để AI tự dịch và thêm ví dụ.", "error");
    return;
  }
  if (uniqueTerms.length > 100) {
    toast("Mỗi lần gửi tối đa 100 từ. Hãy chia danh sách thành nhiều lần.", "error");
    return;
  }

  const previewOnly = Boolean($("#ai-preview-only")?.checked);
  const submitButton = event.currentTarget.querySelector("button[type='submit'], button:not([type])");
  const enrichedEntries = [];
  toast("AI đang tự động dịch nghĩa, lấy cách đọc và tạo câu ví dụ…", "info", 0);
  await withButtonLoading(submitButton, "AI đang dịch nghĩa & tạo ví dụ…", async () => {
    try {
      for (let start = 0; start < uniqueTerms.length; start += 20) {
        const terms = uniqueTerms.slice(start, start + 20);
        setButtonLoading(submitButton, true, `AI đang xử lý ${Math.min(start + terms.length, uniqueTerms.length)} / ${uniqueTerms.length}…`);
        const result = await api("/api/ai/vocabulary/enrich", {
          method: "POST",
          body: JSON.stringify({
            entries: terms.map((term) => ({ japanese: term, reading: "", vietnamese: "", example: "" }))
          })
        });
        if (!Array.isArray(result.entries) || result.entries.length !== terms.length) {
          throw new Error("AI chưa trả về đủ từ vựng. Hãy thử lại.");
        }
        enrichedEntries.push(...terms.map((term, index) => ({
          japanese: term,
          reading: result.entries[index].reading || "",
          vietnamese: result.entries[index].vietnamese || "",
          example: result.entries[index].example || ""
        })));
      }

      if (previewOnly) {
        state.pendingImport = { source: "ai", entries: enrichedEntries, duplicatesSkipped: 0 };
        $("#import-preview-set-name").value = setName;
        renderImportPreview();
        $("#import-preview").hidden = false;
        $("#import-preview").scrollIntoView({ behavior: "smooth", block: "start" });
        toast("AI đã dịch xong. Kiểm tra bảng xem trước rồi bấm Lưu.", "success");
        return;
      }

      setButtonLoading(submitButton, true, "Đang lưu vào sổ từ…");
      const saved = await api("/api/vocabulary/import/confirm", {
        method: "POST",
        body: JSON.stringify({ setName, entries: enrichedEntries })
      });

      state.deckFilter = setName;
      state.studyBook = setName;
      saveActiveVocabBook(setName);
      state.vocabPage = 1;
      $("#ai-vocab-input").value = "";
      updateAiDetectedTermsPreview();

      const summaryBox = $("#ai-added-summary");
      if (summaryBox) {
        const items = saved.entries || enrichedEntries;
        summaryBox.hidden = false;
        summaryBox.innerHTML = `
          <div class="ai-added-head">
            <strong>✨ AI đã tự dịch &amp; thêm ${saved.imported} từ vào sổ “${escapeHtml(setName)}”</strong>
            <button type="button" class="mini-action-btn" data-close-ai-summary>Ẩn</button>
          </div>
          <div class="ai-added-list">
            ${items.map((item) => `
              <div class="ai-added-row">
                <div><strong lang="ja">${escapeHtml(item.japanese)}</strong> <small lang="ja">${escapeHtml(item.reading || "")}</small></div>
                <span>${escapeHtml(item.vietnamese || "")}</span>
                ${item.example ? `<em lang="ja">${escapeHtml(item.example)}</em>` : ""}
              </div>
            `).join("")}
          </div>`;
      }

      await loadVocabulary(true);
      const skipped = saved.duplicatesSkipped || 0;
      toast(`✨ AI đã tự dịch & thêm ${saved.imported} từ vào sổ “${setName}”${skipped ? ` (bỏ qua ${skipped} từ trùng)` : ""}!`, "success", 4200);
    } catch (error) {
      toast(error.message, "error");
    }
  });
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

  $("#import-preview-list")?.addEventListener("input", (event) => {
    const input = event.target.closest("[data-import-field]");
    if (!input) return;
    input.classList.toggle("cell-missing", !input.value.trim());
    const row = input.closest("[data-import-row]");
    const idx = row ? Number(row.dataset.importRow) : -1;
    if (idx >= 0 && state.pendingImport?.entries?.[idx]) {
      state.pendingImport.entries[idx][input.dataset.importField] = input.value;
    }
  });

  $("#import-preview-search")?.addEventListener("input", (event) => {
    if (!state.pendingImport) return;
    state.pendingImport.search = event.target.value || "";
    state.pendingImport.page = 1;
    renderImportPreview();
  });

  $("#import-preview-missing-only")?.addEventListener("change", (event) => {
    if (!state.pendingImport) return;
    state.pendingImport.onlyMissing = Boolean(event.target.checked);
    state.pendingImport.page = 1;
    renderImportPreview();
  });

  $("#download-import-template")?.addEventListener("click", downloadVocabularyTemplate);

  $("#import-column-mapper")?.addEventListener("change", (event) => {
    const pending = state.pendingImport;
    if (!pending) return;

    if (event.target.id === "import-has-header") {
      pending.hasHeader = Boolean(event.target.checked);
      pending.detectionSource = "USER";
      rebuildImportEntriesFromRaw(pending);
      renderImportPreview();
      return;
    }

    const select = event.target.closest("[data-map-col]");
    if (!select) return;
    const colIdx = Number(select.dataset.mapCol);
    const nextField = select.value;
    const mapping = pending.columnMapping || (pending.columnMapping = {});
    const prevField = getAssignedFieldForColumn(mapping, colIdx);

    if (prevField !== "ignore") {
      mapping[prevField] = -1;
    }
    if (nextField !== "ignore") {
      const displacedCol = Number.isInteger(mapping[nextField]) ? mapping[nextField] : -1;
      if (displacedCol >= 0 && displacedCol !== colIdx && prevField !== "ignore") {
        mapping[prevField] = displacedCol;
      }
      mapping[nextField] = colIdx;
    }
    pending.detectionSource = "USER";
    rebuildImportEntriesFromRaw(pending);
    renderImportPreview();
  });

  $("#import-column-mapper")?.addEventListener("click", (event) => {
    const pending = state.pendingImport;
    if (!pending) return;

    const swapBtn = event.target.closest("[data-swap-cols]");
    if (swapBtn) {
      const [a, b] = swapBtn.dataset.swapCols.split(",");
      const map = pending.columnMapping || (pending.columnMapping = {});
      const temp = map[a] ?? -1;
      map[a] = map[b] ?? -1;
      map[b] = temp;
      pending.detectionSource = "USER";
      rebuildImportEntriesFromRaw(pending);
      renderImportPreview();
      return;
    }

    if (event.target.closest("#import-reset-mapping")) {
      pending.columnMapping = { ...(pending.initialMapping || {}) };
      pending.hasHeader = Boolean(pending.initialHasHeader);
      pending.detectionSource = "HEADER_AND_CONTENT";
      rebuildImportEntriesFromRaw(pending);
      renderImportPreview();
      toast("Đã khôi phục cấu hình ghép cột tự động.", "info");
    }
  });

  $("#import-preview-set-name")?.addEventListener("input", () => {
    if (state.pendingImport?.source === "file" && Array.isArray(state.pendingImport.rawRows)) {
      rebuildImportEntriesFromRaw(state.pendingImport);
      renderImportPreview();
    }
  });

  $("#ai-vocab-input")?.addEventListener("input", updateAiDetectedTermsPreview);

  const dropzone = $("#file-dropzone");
  if (dropzone) {
    ["dragenter", "dragover"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove("is-dragover");
      });
    });
    dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) processVocabularyImportFile(file, $("#file-input"));
    });
  }
}

// Bound from app-core.js -> bindEvents() after loadPageFragments() completes.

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
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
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
  try {
    localStorage.setItem(getFcLocalStorageKey(), JSON.stringify(map || {}));
  } catch {
    // ignore storage quota errors
  }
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
  if (!card || fcSwipe.boundEl === card) return;
  fcSwipe.boundEl = card;

  const stamp = () => $("#fc-stamp");
  const nextCard = () => $("#fc-next-card");
  const gLeft = () => $("#fc-guide-left");
  const gRight = () => $("#fc-guide-right");
  const gDown = () => $("#fc-guide-down");

  const clearFeedback = () => {
    const st = stamp();
    if (st) {
      st.style.opacity = "0";
      st.textContent = "";
      st.classList.remove("is-mastered", "is-unlearned", "is-partial");
    }
    const nx = nextCard();
    if (nx) {
      nx.style.transform = "";
      nx.style.opacity = "";
    }
    gLeft()?.classList.remove("is-lit");
    gRight()?.classList.remove("is-lit");
    gDown()?.classList.remove("is-lit");
  };

  const detectIntent = (dx, dy) => {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (absX < 20 || absX <= absY * 0.7) return null;
    return dx > 0 ? "MASTERED" : "UNLEARNED";
  };

  const paintDragFrame = () => {
    fcSwipe.rafId = null;
    if (!fcSwipe.dragging) return;
    const dx = fcSwipe.dx;
    const dy = fcSwipe.dy * 0.25;
    const rot = Math.max(-16, Math.min(16, dx * 0.05));
    card.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot.toFixed(2)}deg)`;

    const dist = Math.abs(dx);
    const progress = Math.max(0, Math.min(1, dist / 95));
    const intent = detectIntent(dx, fcSwipe.dy);

    const st = stamp();
    if (st) {
      st.classList.remove("is-mastered", "is-unlearned", "is-partial");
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
    if (fcSwipe.animating || fcSwipe.roundCompleted) return;
    if (e.target.closest("[data-fc-speak], [data-fc-star], [data-fc-edit-hanviet], [data-fc-edit-card]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const entries = getFlashcardDeck();
    if (!entries.length) return;

    fcSwipe.dragging = true;
    fcSwipe.pointerId = e.pointerId;
    fcSwipe.pointerType = e.pointerType || "mouse";
    fcSwipe.gestureLock = fcSwipe.pointerType === "mouse" ? "horizontal" : null;
    fcSwipe.captured = false;
    fcSwipe.startX = e.clientX;
    fcSwipe.startY = e.clientY;
    fcSwipe.startTs = performance.now();
    fcSwipe.dx = 0;
    fcSwipe.dy = 0;
    if (fcSwipe.pointerType === "mouse") {
      card.classList.add("is-dragging");
      try {
        card.setPointerCapture(e.pointerId);
        fcSwipe.captured = true;
      } catch { /* ignore */ }
    }
  });

  card.addEventListener("pointermove", (e) => {
    if (!fcSwipe.dragging || e.pointerId !== fcSwipe.pointerId) return;
    fcSwipe.dx = e.clientX - fcSwipe.startX;
    fcSwipe.dy = e.clientY - fcSwipe.startY;

    if (fcSwipe.gestureLock === null) {
      const absX = Math.abs(fcSwipe.dx);
      const absY = Math.abs(fcSwipe.dy);
      if (absY > 10 && absY > absX * 1.15) {
        // Yield immediately to native vertical page scrolling on touch devices
        fcSwipe.gestureLock = "vertical";
        fcSwipe.dragging = false;
        card.classList.remove("is-dragging");
        card.style.transform = "";
        clearFeedback();
        return;
      }
      if (absX > 10 && absX > absY * 1.15) {
        fcSwipe.gestureLock = "horizontal";
        card.classList.add("is-dragging");
        try {
          card.setPointerCapture(e.pointerId);
          fcSwipe.captured = true;
        } catch { /* ignore */ }
      } else {
        return;
      }
    }

    if (!fcSwipe.rafId) {
      fcSwipe.rafId = requestAnimationFrame(paintDragFrame);
    }
  });

  const cancelDrag = (e) => {
    if (!fcSwipe.dragging || e.pointerId !== fcSwipe.pointerId) return;
    fcSwipe.dragging = false;
    fcSwipe.gestureLock = null;
    if (fcSwipe.rafId) {
      cancelAnimationFrame(fcSwipe.rafId);
      fcSwipe.rafId = null;
    }
    card.classList.remove("is-dragging");
    if (fcSwipe.captured) {
      try { card.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      fcSwipe.captured = false;
    }
    card.style.transform = "";
    clearFeedback();
  };

  const endDrag = (e) => {
    if (!fcSwipe.dragging || e.pointerId !== fcSwipe.pointerId) return;
    const locked = fcSwipe.gestureLock;
    fcSwipe.dragging = false;
    fcSwipe.gestureLock = null;
    if (fcSwipe.rafId) {
      cancelAnimationFrame(fcSwipe.rafId);
      fcSwipe.rafId = null;
    }
    card.classList.remove("is-dragging");
    if (fcSwipe.captured) {
      try { card.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      fcSwipe.captured = false;
    }

    const dx = fcSwipe.dx;
    const dy = fcSwipe.dy;
    const elapsed = Math.max(1, performance.now() - fcSwipe.startTs);
    const totalMove = Math.hypot(dx, dy);

    // Clean tap -> 3D flip
    if (totalMove < 8 && elapsed < 350) {
      card.style.transform = "";
      clearFeedback();
      toggleFlashcardFlip();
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
      commitFlashcardSwipe(intent);
    } else {
      // Smooth spring snap-back
      card.style.transform = "";
      clearFeedback();
    }
  };

  card.addEventListener("pointerup", endDrag);
  card.addEventListener("pointercancel", cancelDrag);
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

  // Light up stamp immediately (for button / keyboard triggers too)
  const st = $("#fc-stamp");
  if (st) {
    st.classList.remove("is-mastered", "is-unlearned", "is-partial");
    st.classList.add(targetStatus === "MASTERED" ? "is-mastered" : "is-unlearned");
    st.textContent = targetStatus === "MASTERED" ? "✓ THUỘC" : "✕ CHƯA THUỘC";
    st.style.opacity = "1";
  }

  // Record undo entry & optimistic local update (zero UI lag!)
  fcSwipe.history.push({ entryId: entry.id, prevIndex: idx, prevStatus, newStatus: targetStatus });
  entry.masteryStatus = targetStatus;
  bumpCounterPill(targetStatus);
  syncFlashcardUndoButton();

  let triggeredCheckpoint = false;
  if (targetStatus === "MASTERED") {
    triggeredCheckpoint = fcCheckpoint.recordMastered(entry.id);
  } else {
    fcCheckpoint.removeEntry(entry.id);
  }
  fcCheckpoint.renderPill();

  // Persist target next card IMMEDIATELY before the 280ms swipe animation so closing tab never loses progress!
  const willComplete = idx + 1 >= entries.length;
  const nextIdx = willComplete ? entries.length : idx + 1;
  fcProgress.decidedInSession.add(getFcBookKey());
  fcProgress.autoRestoredBooks.add(getFcBookKey());
  scheduleSaveFlashcardProgress({ immediate: willComplete, overrideIndex: nextIdx, overrideCompleted: willComplete });

  // Persist to backend asynchronously without blocking card transition
  persistMasteryOptimistic(entry.id, targetStatus, prevStatus);

  fcSwipe.animating = true;
  card.style.transform = "";
  card.classList.add(exitClass);

  setTimeout(() => {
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

    if (willComplete) {
      fcSwipe.roundCompleted = true;
    } else {
      state.cardIndex = nextIdx;
    }
    renderFlashcard();
    if (!fcSwipe.roundCompleted) {
      card.classList.add("is-entering");
      setTimeout(() => card.classList.remove("is-entering"), 300);
    }
    fcSwipe.animating = false;
    if (triggeredCheckpoint) {
      fcCheckpoint.launchQuiz();
    }
  }, 280);
}

/* =====================================================================
   CUMULATIVE 10-WORD FLASHCARD CHECKPOINT ENGINE (10 -> 20 -> 30 -> ...)
   ===================================================================== */
const FC_CHECKPOINT_BATCH_SIZE = 10;
const FC_CHECKPOINT_STORAGE_PREFIX = "kotoba_fc_checkpoint_v1:";

const fcCheckpoint = {
  getStorageKey() {
    const identity = String(state.email || state.name || "guest").trim().toLowerCase() || "guest";
    return `${FC_CHECKPOINT_STORAGE_PREFIX}${identity}`;
  },
  readMap() {
    try {
      const raw = localStorage.getItem(this.getStorageKey());
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  },
  writeMap(map) {
    try {
      localStorage.setItem(this.getStorageKey(), JSON.stringify(map || {}));
    } catch { /* ignore */ }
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
      if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(res.pointsBalance);
      if ($("#home-points-balance")) $("#home-points-balance").textContent = String(res.pointsBalance);
      if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = String(res.pointsBalance);
      if ($("#game-reward-points")) $("#game-reward-points").textContent = `🪙 ${res.pointsBalance}`;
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

  const st = $("#fc-stamp");
  if (st) {
    st.classList.remove("is-mastered", "is-unlearned", "is-partial");
    st.classList.add(targetStatus === "MASTERED" ? "is-mastered" : "is-unlearned");
    st.textContent = normalized === "AGAIN" ? "↺ LẠI" : normalized === "HARD" ? "✕ KHÓ" : normalized === "EASY" ? "⚡ DỄ" : "✓ TỐT";
    st.style.opacity = "1";
  }

  fcSwipe.history.push({ entryId: entry.id, prevIndex: idx, prevStatus, newStatus: targetStatus });
  entry.masteryStatus = targetStatus;
  bumpCounterPill(targetStatus);
  syncFlashcardUndoButton();

  let triggeredCheckpoint = false;
  if (targetStatus === "MASTERED") {
    triggeredCheckpoint = fcCheckpoint.recordMastered(entry.id);
  } else {
    fcCheckpoint.removeEntry(entry.id);
  }
  fcCheckpoint.renderPill();

  // Persist target next card IMMEDIATELY before the 280ms swipe animation
  const willComplete = idx + 1 >= entries.length;
  const nextIdx = willComplete ? entries.length : idx + 1;
  fcProgress.decidedInSession.add(getFcBookKey());
  fcProgress.autoRestoredBooks.add(getFcBookKey());
  scheduleSaveFlashcardProgress({ immediate: willComplete, overrideIndex: nextIdx, overrideCompleted: willComplete });

  if (typeof window.kotobaSubmitAnkiReview === "function") {
    window.kotobaSubmitAnkiReview(entry.id, normalized, { silent: false });
  } else {
    persistMasteryOptimistic(entry.id, targetStatus, prevStatus);
  }

  fcSwipe.animating = true;
  card.style.transform = "";
  card.classList.add(exitClass);

  setTimeout(() => {
    card.classList.remove(exitClass, "flipped");
    if (st) { st.style.opacity = "0"; st.textContent = ""; st.classList.remove("is-mastered", "is-unlearned", "is-partial"); }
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
    fcSwipe.animating = false;
    if (triggeredCheckpoint) {
      fcCheckpoint.launchQuiz();
    }
  }, 280);
}

function renderFlashcard() {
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
  if (typeof pointsBalance !== "number" || Number.isNaN(pointsBalance)) return;
  if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(pointsBalance);
  if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = String(pointsBalance);
  if ($("#game-reward-points")) $("#game-reward-points").textContent = `🪙 ${pointsBalance}`;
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
