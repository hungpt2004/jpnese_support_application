/* =====================================================================
   KOTOBA TEXTBOOK VOCABULARY MODULE
   (Mimikara Oboeru, Shin Soumatome, Shin Kanzen Master, Tango)
   - Loads curriculum manifest & per-book JSON from static/modules/vocabulary/
   - Persists per-lesson mastery, stars, Anki intervals & active context locally
   - Feeds seamlessly into Flashcard, Học & Luyện thi, Trò chơi & Word List
   ===================================================================== */
(function () {
  "use strict";

  const MANIFEST_URL = "/modules/vocabulary/textbooks-manifest.json";
  const SOURCE_PREF_KEY = "kotoba_vocab_source_mode_v1";
  const ACTIVE_TB_PREF_PREFIX = "kotoba_vocab_active_tb_v1:";
  const TB_PROGRESS_PREFIX = "kotoba_vocab_tb_progress_v1:";
  const ANKI_INTERVALS = { AGAIN: 0, HARD: 1, GOOD: 3, EASY: 7 };

  const tbState = {
    sourceMode: loadInitialSourceMode(), // "textbook" | "personal"
    manifest: null,
    manifestLoading: null,
    bookDataById: new Map(),
    bookLoadPromises: new Map(),
    selectedBookId: "mimikara",
    selectedLevel: "N2",
    selectedLessonId: "",
    activeBookId: "",
    activeLevel: "",
    activeLessonId: "",
    hydratedUserKey: "",
    savingLesson: false
  };

  function userKey() {
    const raw = (typeof state !== "undefined" && (state.email || state.name)) || "guest";
    return String(raw).trim().toLowerCase() || "guest";
  }

  function loadInitialSourceMode() {
    try {
      const saved = localStorage.getItem(SOURCE_PREF_KEY);
      return saved === "personal" ? "personal" : "textbook";
    } catch {
      return "textbook";
    }
  }

  function saveSourceMode(mode) {
    try {
      localStorage.setItem(SOURCE_PREF_KEY, mode);
    } catch { /* ignore */ }
  }

  function loadSelectionPref() {
    try {
      const raw = localStorage.getItem(`${ACTIVE_TB_PREF_PREFIX}${userKey()}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSelectionPref() {
    try {
      localStorage.setItem(`${ACTIVE_TB_PREF_PREFIX}${userKey()}`, JSON.stringify({
        selectedBookId: tbState.selectedBookId,
        selectedLevel: tbState.selectedLevel,
        selectedLessonId: tbState.selectedLessonId,
        activeBookId: tbState.activeBookId,
        activeLevel: tbState.activeLevel,
        activeLessonId: tbState.activeLessonId
      }));
    } catch { /* ignore */ }
  }

  function readProgressMap() {
    try {
      const raw = localStorage.getItem(`${TB_PROGRESS_PREFIX}${userKey()}`);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeProgressMap(map) {
    try {
      localStorage.setItem(`${TB_PROGRESS_PREFIX}${userKey()}`, JSON.stringify(map || {}));
    } catch { /* ignore */ }
  }

  function isTextbookEntryId(id) {
    return typeof id === "string"
      ? id.startsWith("tb:")
      : String(id || "").startsWith("tb:");
  }

  function hydrateForCurrentUser() {
    const key = userKey();
    if (tbState.hydratedUserKey === key) return;
    tbState.hydratedUserKey = key;
    const saved = loadSelectionPref();
    if (saved && typeof saved === "object") {
      if (saved.selectedBookId) tbState.selectedBookId = saved.selectedBookId;
      if (saved.selectedLevel) tbState.selectedLevel = saved.selectedLevel;
      if (saved.selectedLessonId) tbState.selectedLessonId = saved.selectedLessonId;
      if (saved.activeBookId) tbState.activeBookId = saved.activeBookId;
      if (saved.activeLevel) tbState.activeLevel = saved.activeLevel;
      if (saved.activeLessonId) tbState.activeLessonId = saved.activeLessonId;
    }
  }

  async function ensureManifest() {
    if (tbState.manifest) return tbState.manifest;
    if (tbState.manifestLoading) return tbState.manifestLoading;
    tbState.manifestLoading = fetch(MANIFEST_URL, { credentials: "same-origin" })
      .then((res) => {
        if (!res.ok) throw new Error("Không tải được danh mục giáo trình từ vựng.");
        return res.json();
      })
      .then((json) => {
        tbState.manifest = json;
        return json;
      })
      .finally(() => {
        tbState.manifestLoading = null;
      });
    return tbState.manifestLoading;
  }

  async function loadBookData(bookId, { rerender = true } = {}) {
    await ensureManifest();
    const meta = (tbState.manifest?.books || []).find((b) => b.id === bookId);
    if (!meta) return null;
    if (tbState.bookDataById.has(bookId)) {
      const existing = tbState.bookDataById.get(bookId);
      ensureValidSelectionForBook(existing, meta);
      return existing;
    }
    if (tbState.bookLoadPromises.has(bookId)) {
      return tbState.bookLoadPromises.get(bookId);
    }
    const promise = fetch(meta.dataUrl, { credentials: "same-origin" })
      .then((res) => {
        if (!res.ok) throw new Error(`Không tải được dữ liệu giáo trình ${meta.title}.`);
        return res.json();
      })
      .then((data) => {
        tbState.bookDataById.set(bookId, data);
        ensureValidSelectionForBook(data, meta);
        if (rerender) renderTextbookHub();
        return data;
      })
      .catch((err) => {
        if (typeof toast === "function") toast(err.message || "Lỗi tải giáo trình.", "error");
        return null;
      })
      .finally(() => {
        tbState.bookLoadPromises.delete(bookId);
      });
    tbState.bookLoadPromises.set(bookId, promise);
    return promise;
  }

  function getBookMeta(bookId) {
    return (tbState.manifest?.books || []).find((b) => b.id === bookId) || null;
  }

  function getLessonsFor(bookId, level) {
    const data = tbState.bookDataById.get(bookId);
    const list = data?.levels?.[level]?.lessons;
    return Array.isArray(list) ? list : [];
  }

  function findFirstNonEmptyLevel(bookId, preferredLevels = []) {
    const data = tbState.bookDataById.get(bookId);
    if (!data?.levels) return preferredLevels[0] || "N2";
    for (const lv of preferredLevels) {
      if (Array.isArray(data.levels[lv]?.lessons) && data.levels[lv].lessons.length > 0) {
        return lv;
      }
    }
    return preferredLevels[0] || Object.keys(data.levels)[0] || "N2";
  }

  function ensureValidSelectionForBook(data, meta) {
    const allowedLevels = meta?.levels || Object.keys(data?.levels || {});
    if (!allowedLevels.includes(tbState.selectedLevel)) {
      const defLv = meta?.defaultLevel && allowedLevels.includes(meta.defaultLevel)
        ? meta.defaultLevel
        : allowedLevels[0];
      tbState.selectedLevel = findFirstNonEmptyLevel(meta.id, [defLv, ...allowedLevels]);
    }
    let lessons = getLessonsFor(meta.id, tbState.selectedLevel);
    if (!lessons.length) {
      const nonEmptyLv = findFirstNonEmptyLevel(meta.id, allowedLevels);
      if (getLessonsFor(meta.id, nonEmptyLv).length) {
        tbState.selectedLevel = nonEmptyLv;
        lessons = getLessonsFor(meta.id, nonEmptyLv);
      }
    }
    if (lessons.length && !lessons.some((l) => l.lessonId === tbState.selectedLessonId)) {
      tbState.selectedLessonId = lessons[0].lessonId;
    } else if (!lessons.length) {
      tbState.selectedLessonId = "";
    }

    // Initialize an active deck automatically on first visit if selected lesson has words
    if (!tbState.activeLessonId && lessons.length) {
      tbState.activeBookId = meta.id;
      tbState.activeLevel = tbState.selectedLevel;
      tbState.activeLessonId = lessons[0].lessonId;
      saveSelectionPref();
    }
  }

  function buildLessonEntries(bookId, level, lessonId) {
    if (!bookId || !level || !lessonId) return [];
    const data = tbState.bookDataById.get(bookId);
    const meta = getBookMeta(bookId);
    const lessons = data?.levels?.[level]?.lessons || [];
    const lesson = lessons.find((l) => l.lessonId === lessonId);
    if (!lesson || !Array.isArray(lesson.words)) return [];
    const bookTitle = meta?.title || data?.title || bookId;
    const setName = `${bookTitle} ${level} · ${lesson.title}`;
    const progMap = readProgressMap();

    return lesson.words.map((w, idx) => {
      const entryId = `tb:${bookId}:${level}:${lessonId}:${idx}`;
      const p = progMap[entryId] || {};
      return {
        id: entryId,
        isTextbook: true,
        textbookBookId: bookId,
        textbookLevel: level,
        textbookLessonId: lessonId,
        japanese: w.japanese || "",
        reading: w.reading || "",
        hanViet: w.hanViet || "",
        vietnamese: w.vietnamese || "",
        example: w.example || "",
        setName,
        masteryStatus: (p.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED" ? "MASTERED" : "UNLEARNED",
        starred: Boolean(p.starred),
        srsIntervalDays: Number(p.srsIntervalDays) || 0,
        srsEase: Number(p.srsEase) || 2.5,
        srsReps: Number(p.srsReps) || 0,
        srsLapses: Number(p.srsLapses) || 0,
        srsNextReviewAt: p.srsNextReviewAt || null
      };
    });
  }

  function getActiveEntries() {
    hydrateForCurrentUser();
    if (!tbState.activeBookId || !tbState.activeLevel || !tbState.activeLessonId) return [];
    return buildLessonEntries(tbState.activeBookId, tbState.activeLevel, tbState.activeLessonId);
  }

  function getActiveDeckKey() {
    if (!tbState.activeBookId || !tbState.activeLevel || !tbState.activeLessonId) return "";
    return `tb:${tbState.activeBookId}:${tbState.activeLevel}:${tbState.activeLessonId}`;
  }

  function getActiveDeckLabel() {
    if (!tbState.activeBookId || !tbState.activeLessonId) return "";
    const meta = getBookMeta(tbState.activeBookId);
    const lessons = getLessonsFor(tbState.activeBookId, tbState.activeLevel);
    const lesson = lessons.find((l) => l.lessonId === tbState.activeLessonId);
    if (!lesson) return meta ? `${meta.title} (${tbState.activeLevel})` : "";
    return `${meta?.title || tbState.activeBookId} ${tbState.activeLevel} · ${lesson.title}`;
  }

  function getLessonOptionsForActiveBook() {
    const bookId = tbState.activeBookId || tbState.selectedBookId;
    const level = tbState.activeLevel || tbState.selectedLevel;
    const meta = getBookMeta(bookId);
    const lessons = getLessonsFor(bookId, level);
    return lessons.map((l) => ({
      value: `tb::${bookId}::${level}::${l.lessonId}`,
      bookId,
      level,
      lessonId: l.lessonId,
      label: `${meta?.title || bookId} ${level} — ${l.title} (${(l.words || []).length} từ)`
    }));
  }

  function getActiveSelectValue() {
    if (!tbState.activeBookId || !tbState.activeLevel || !tbState.activeLessonId) return "";
    return `tb::${tbState.activeBookId}::${tbState.activeLevel}::${tbState.activeLessonId}`;
  }

  function syncTextbookSelectInputs() {
    const options = getLessonOptionsForActiveBook();
    const curVal = getActiveSelectValue();
    const optionsHtml = options.length
      ? options.map((opt) => `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`).join("")
      : `<option value="">Chưa có bài học cho cấp độ này</option>`;

    ["#deck-filter", "#flashcard-book-select", "#quiz-book-select", "#studio-book-select"].forEach((sel) => {
      const el = document.querySelector(sel);
      if (!el) return;
      el.innerHTML = optionsHtml;
      if (options.some((o) => o.value === curVal)) el.value = curVal;
    });
  }

  function computeLessonStats(bookId, level, lesson) {
    const words = Array.isArray(lesson?.words) ? lesson.words : [];
    const total = words.length;
    if (!total) return { total: 0, mastered: 0, percent: 0 };
    const progMap = readProgressMap();
    let mastered = 0;
    words.forEach((_, idx) => {
      const key = `tb:${bookId}:${level}:${lesson.lessonId}:${idx}`;
      if ((progMap[key]?.masteryStatus || "").toUpperCase() === "MASTERED") mastered++;
    });
    return { total, mastered, percent: Math.round((mastered * 100) / total) };
  }

  function computeBookSummary(bookMeta) {
    const data = tbState.bookDataById.get(bookMeta.id);
    if (!data?.levels) return { totalLessons: 0, totalWords: 0 };
    let totalLessons = 0;
    let totalWords = 0;
    Object.values(data.levels).forEach((lvObj) => {
      const lessons = Array.isArray(lvObj?.lessons) ? lvObj.lessons : [];
      totalLessons += lessons.length;
      lessons.forEach((l) => {
        totalWords += Array.isArray(l?.words) ? l.words.length : 0;
      });
    });
    return { totalLessons, totalWords };
  }

  async function selectBook(bookId) {
    tbState.selectedBookId = bookId;
    saveSelectionPref();
    renderTextbookHub();
    await loadBookData(bookId, { rerender: true });
    renderTextbookHub();
  }

  function selectLevel(level) {
    tbState.selectedLevel = level;
    const lessons = getLessonsFor(tbState.selectedBookId, level);
    tbState.selectedLessonId = lessons.length ? lessons[0].lessonId : "";
    saveSelectionPref();
    renderTextbookHub();
  }

  function activateLesson(bookId, level, lessonId, { openFlashcard = false, openTab = "" } = {}) {
    if (!bookId || !level || !lessonId) return;
    tbState.selectedBookId = bookId;
    tbState.selectedLevel = level;
    tbState.selectedLessonId = lessonId;
    tbState.activeBookId = bookId;
    tbState.activeLevel = level;
    tbState.activeLessonId = lessonId;
    tbState.sourceMode = "textbook";
    saveSourceMode("textbook");
    saveSelectionPref();

    if (typeof window.kotobaResetActiveStudyContext === "function") {
      window.kotobaResetActiveStudyContext();
    }
    syncSourceModeUi({ rerender: false });
    renderTextbookHub();

    if (openFlashcard && typeof setVocabTab === "function") {
      setVocabTab("cards");
    } else if (openTab && typeof setVocabTab === "function") {
      setVocabTab(openTab);
    } else {
      window.renderVocabulary?.();
      window.renderFlashcard?.();
      window.renderQuiz?.();
      window.renderQuizletAnkiStudio?.();
    }
  }

  function setSourceMode(nextMode, { rerender = true } = {}) {
    const resolved = nextMode === "personal" ? "personal" : "textbook";
    const changed = tbState.sourceMode !== resolved;
    tbState.sourceMode = resolved;
    saveSourceMode(resolved);
    if (changed && typeof window.kotobaResetActiveStudyContext === "function") {
      window.kotobaResetActiveStudyContext();
    }
    syncSourceModeUi({ rerender });
  }

  function syncSourceModeUi({ rerender = true } = {}) {
    const isTb = tbState.sourceMode === "textbook";
    document.querySelectorAll("[data-vocab-source]").forEach((btn) => {
      const active = btn.dataset.vocabSource === tbState.sourceMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    const personalSection = document.getElementById("book-management");
    const tbSection = document.getElementById("vocab-textbook-hub");
    const addWorkspace = document.getElementById("vocab-add-workspace");
    const listTab = (typeof state !== "undefined" ? state.vocabTab : "list") === "list";

    if (personalSection) personalSection.hidden = isTb || !listTab;
    if (tbSection) tbSection.hidden = !isTb || !listTab;
    if (addWorkspace && isTb) {
      addWorkspace.hidden = true;
      if (typeof state !== "undefined") state.vocabAddOpen = false;
    }

    if (isTb) {
      ensureManifest().then(() => loadBookData(tbState.selectedBookId, { rerender: true })).then(() => {
        if (rerender) {
          renderTextbookHub();
          syncTextbookSelectInputs();
          window.renderVocabulary?.();
          window.renderFlashcard?.();
          window.renderQuiz?.();
          if (typeof state !== "undefined" && state.vocabTab === "study") {
            window.renderQuizletAnkiStudio?.();
          }
        }
      });
    } else if (rerender) {
      window.renderBookSelectors?.();
      window.renderVocabulary?.();
      window.renderVocabularyBooks?.();
      window.renderFlashcard?.();
      window.renderQuiz?.();
      if (typeof state !== "undefined" && state.vocabTab === "study") {
        window.renderQuizletAnkiStudio?.();
      }
    }
  }

  function renderTextbookHub() {
    hydrateForCurrentUser();
    const hub = document.getElementById("vocab-textbook-hub");
    if (!hub) return;

    const booksGrid = document.getElementById("tb-books-grid");
    const levelPillsEl = document.getElementById("tb-level-pills");
    const lessonsGrid = document.getElementById("tb-lessons-grid");
    const activeHeadEl = document.getElementById("tb-active-book-head");
    if (!booksGrid || !levelPillsEl || !lessonsGrid || !activeHeadEl) return;

    const books = tbState.manifest?.books || [];
    if (!books.length) {
      booksGrid.innerHTML = `<div class="inline-loading-box" role="status"><span class="ui-spinner" aria-hidden="true"></span><span>Đang tải danh mục giáo trình JLPT…</span></div>`;
      return;
    }

    booksGrid.innerHTML = books.map((book) => {
      const isSelected = book.id === tbState.selectedBookId;
      const summary = computeBookSummary(book);
      const countText = summary.totalWords > 0
        ? `${summary.totalLessons} bài · ${summary.totalWords} từ`
        : "Sẵn sàng nhập từ";
      return `
        <button type="button" class="tb-book-card ${isSelected ? "is-selected" : ""}" data-tb-book="${escapeHtml(book.id)}">
          <div class="tb-book-top">
            <span class="tb-kanji-badge" aria-hidden="true">${escapeHtml(book.kanjiBadge || "言")}</span>
            <div class="tb-book-titles">
              <strong>${escapeHtml(book.title)}</strong>
              <small lang="ja">${escapeHtml(book.titleJa)}</small>
            </div>
            ${isSelected ? `<span class="tb-active-check">Đang chọn</span>` : ""}
          </div>
          <p class="tb-book-desc">${escapeHtml(book.subtitle)}</p>
          <div class="tb-book-foot">
            <div class="tb-level-tags">${(book.levels || []).map((lv) => `<span>${escapeHtml(lv)}</span>`).join("")}</div>
            <span class="tb-book-count">${escapeHtml(countText)}</span>
          </div>
        </button>`;
    }).join("");

    const selectedBook = getBookMeta(tbState.selectedBookId) || books[0];
    const data = tbState.bookDataById.get(selectedBook.id);
    const activeLessonEntries = getActiveEntries();
    const activeLabel = getActiveDeckLabel();

    activeHeadEl.innerHTML = `
      <div class="tb-detail-title">
        <span class="tb-detail-kanji" aria-hidden="true">${escapeHtml(selectedBook.kanjiBadge || "言")}</span>
        <div>
          <h3>${escapeHtml(selectedBook.title)} <small lang="ja">(${escapeHtml(selectedBook.titleJa)})</small></h3>
          <p>${escapeHtml(selectedBook.description)}</p>
        </div>
      </div>
      ${activeLabel ? `
        <div class="tb-active-pill-bar">
          <span class="tb-active-pill">📖 Đang học: <b>${escapeHtml(activeLabel)}</b> (${activeLessonEntries.length} từ)</span>
          <div class="tb-active-quick-actions">
            <button type="button" class="button button-primary button-small" data-tb-open-cards>▶ Vào Flashcard</button>
            <button type="button" class="button button-outline button-small" data-tb-open-study>🎓 Học &amp; Luyện thi</button>
            <button type="button" class="button button-outline button-small" data-tb-save-personal title="Sao chép toàn bộ bài học này sang Sổ từ cá nhân để đồng bộ đám mây">💾 Lưu về sổ cá nhân</button>
          </div>
        </div>` : ""}`;

    const levels = selectedBook.levels || [];
    levelPillsEl.innerHTML = levels.map((lv) => {
      const count = getLessonsFor(selectedBook.id, lv).reduce((acc, l) => acc + (l.words?.length || 0), 0);
      const isSelected = lv === tbState.selectedLevel;
      return `
        <button type="button" class="tb-level-pill ${isSelected ? "is-active" : ""}" data-tb-level="${escapeHtml(lv)}">
          <b>${escapeHtml(lv)}</b>
          <span>${count > 0 ? `${count} từ` : "Chờ file"}</span>
        </button>`;
    }).join("");

    if (!data) {
      lessonsGrid.innerHTML = `<div class="inline-loading-box" role="status"><span class="ui-spinner" aria-hidden="true"></span><span>Đang tải danh sách bài của ${escapeHtml(selectedBook.title)}…</span></div>`;
      return;
    }

    const lessons = getLessonsFor(selectedBook.id, tbState.selectedLevel);
    if (!lessons.length) {
      lessonsGrid.innerHTML = `
        <div class="tb-empty-lesson-card">
          <span class="tb-empty-badge" aria-hidden="true">${escapeHtml(selectedBook.kanjiBadge || "本")}</span>
          <div>
            <strong>${escapeHtml(selectedBook.title)} (${escapeHtml(tbState.selectedLevel)}) đang sẵn sàng nhận dữ liệu bài học</strong>
            <p>Khi bạn gửi file từ vựng cho cấp độ <b>${escapeHtml(tbState.selectedLevel)}</b>, từng bài sẽ xuất hiện ở đây để học bằng Flashcard, Học thích ứng và Mini-game. Hiện bạn có thể chọn cấp độ có từ mẫu hoặc tải file trực tiếp vào Sổ từ cá nhân.</p>
          </div>
          <button type="button" class="button button-outline button-small" data-tb-import-file>📄 Tải file từ vựng ngay</button>
        </div>`;
      return;
    }

    lessonsGrid.innerHTML = lessons.map((lesson) => {
      const isCurrentActive = tbState.activeBookId === selectedBook.id
        && tbState.activeLevel === tbState.selectedLevel
        && tbState.activeLessonId === lesson.lessonId;
      const stats = computeLessonStats(selectedBook.id, tbState.selectedLevel, lesson);
      return `
        <article class="tb-lesson-card ${isCurrentActive ? "is-active" : ""}">
          <div class="tb-lesson-head">
            <div>
              <strong>${escapeHtml(lesson.title)}</strong>
              ${lesson.description ? `<small>${escapeHtml(lesson.description)}</small>` : ""}
            </div>
            <span class="tb-lesson-count">${stats.total} từ</span>
          </div>
          <div class="tb-lesson-progress">
            <div class="my-book-progress-track"><i style="width:${stats.percent}%"></i></div>
            <small>Thuộc ${stats.mastered}/${stats.total} (${stats.percent}%)</small>
          </div>
          <div class="tb-lesson-actions">
            <button type="button" class="button button-outline button-small" data-tb-select-lesson="${escapeHtml(lesson.lessonId)}">${isCurrentActive ? "✓ Đang xem danh sách" : "Xem danh sách từ"}</button>
            <button type="button" class="button button-primary button-small" data-tb-study-lesson="${escapeHtml(lesson.lessonId)}">▶ Học Flashcard</button>
          </div>
        </article>`;
    }).join("");
  }

  function updateLocalMastery(entryId, status) {
    if (!isTextbookEntryId(entryId)) return null;
    const normalized = String(status || "UNLEARNED").toUpperCase() === "MASTERED" ? "MASTERED" : "UNLEARNED";
    const map = readProgressMap();
    const cur = map[entryId] || {};
    cur.masteryStatus = normalized;
    cur.updatedAt = Date.now();
    map[entryId] = cur;
    writeProgressMap(map);
    renderTextbookHub();
    return { entryId, masteryStatus: normalized };
  }

  function updateLocalAnki(entryId, rating) {
    if (!isTextbookEntryId(entryId)) return null;
    const normalized = String(rating || "GOOD").toUpperCase();
    const days = ANKI_INTERVALS[normalized] ?? 1;
    const nextMs = days === 0 ? Date.now() + 60_000 : Date.now() + days * 86_400_000;
    const masteryStatus = (normalized === "GOOD" || normalized === "EASY") ? "MASTERED" : "UNLEARNED";
    const map = readProgressMap();
    const cur = map[entryId] || {};
    cur.masteryStatus = masteryStatus;
    cur.srsIntervalDays = days;
    cur.srsReps = (Number(cur.srsReps) || 0) + (days > 0 ? 1 : 0);
    cur.srsLapses = (Number(cur.srsLapses) || 0) + (days === 0 ? 1 : 0);
    cur.srsNextReviewAt = new Date(nextMs).toISOString();
    cur.updatedAt = Date.now();
    map[entryId] = cur;
    writeProgressMap(map);
    renderTextbookHub();
    return {
      masteryStatus,
      nextIntervalLabel: days === 0 ? "1 phút" : `${days} ngày`
    };
  }

  function toggleLocalStar(entryId) {
    if (!isTextbookEntryId(entryId)) return null;
    const map = readProgressMap();
    const cur = map[entryId] || {};
    cur.starred = !cur.starred;
    cur.updatedAt = Date.now();
    map[entryId] = cur;
    writeProgressMap(map);
    return { starred: cur.starred };
  }

  async function saveActiveLessonToPersonalBook() {
    if (tbState.savingLesson) return;
    const entries = getActiveEntries();
    if (!entries.length) {
      toast("Hãy chọn một bài học có từ vựng trước khi lưu.", "info");
      return;
    }
    const targetName = getActiveDeckLabel().slice(0, 100);
    const confirmed = typeof window.kotobaConfirm === "function"
      ? await window.kotobaConfirm({
          eyebrow: "LƯU BÀI GIÁO TRÌNH",
          title: `Lưu “${targetName}” vào Sổ từ cá nhân?`,
          message: `Hệ thống sẽ sao chép ${entries.length} từ vựng (kèm cách đọc, âm Hán Việt, nghĩa và ví dụ) vào Sổ từ cá nhân để đồng bộ tài khoản và tích xu khi ôn tập.`,
          confirmText: `Lưu ${entries.length} từ`,
          cancelText: "Để sau"
        })
      : window.confirm(`Lưu ${entries.length} từ vào Sổ từ cá nhân “${targetName}”?`);
    if (!confirmed) return;

    tbState.savingLesson = true;
    try {
      const payload = {
        setName: targetName,
        entries: entries.map((e) => ({
          japanese: e.japanese,
          reading: e.reading,
          hanViet: e.hanViet,
          vietnamese: e.vietnamese,
          example: e.example
        }))
      };
      const res = await api("/api/vocabulary/import/confirm", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      setSourceMode("personal", { rerender: false });
      if (typeof window.kotobaSetActiveVocabBook === "function") {
        window.kotobaSetActiveVocabBook(targetName, { persist: true, rerender: false });
      }
      await window.loadVocabulary?.(true);
      toast(`Đã lưu ${res?.importedCount ?? entries.length} từ vào Sổ từ cá nhân “${targetName}”!`, "success", 3200);
    } catch (error) {
      toast(error?.message || "Không thể lưu bài học vào Sổ từ cá nhân.", "error");
    } finally {
      tbState.savingLesson = false;
    }
  }

  function handleSelectChangeValue(rawVal) {
    if (!String(rawVal || "").startsWith("tb::")) return false;
    const [, bookId, level, lessonId] = String(rawVal).split("::");
    if (bookId && level && lessonId) {
      activateLesson(bookId, level, lessonId, { openFlashcard: false });
      return true;
    }
    return false;
  }

  function bindTextbookEvents() {
    const view = document.getElementById("view-vocabulary");
    if (!view || view.dataset.tbBound === "true") return;
    view.dataset.tbBound = "true";

    view.addEventListener("click", (event) => {
      const srcBtn = event.target.closest("[data-vocab-source]");
      if (srcBtn) {
        setSourceMode(srcBtn.dataset.vocabSource, { rerender: true });
        return;
      }

      const bookBtn = event.target.closest("[data-tb-book]");
      if (bookBtn) {
        selectBook(bookBtn.dataset.tbBook);
        return;
      }

      const lvBtn = event.target.closest("[data-tb-level]");
      if (lvBtn) {
        selectLevel(lvBtn.dataset.tbLevel);
        return;
      }

      const studyBtn = event.target.closest("[data-tb-study-lesson]");
      if (studyBtn) {
        activateLesson(tbState.selectedBookId, tbState.selectedLevel, studyBtn.dataset.tbStudyLesson, { openFlashcard: true });
        return;
      }

      const listBtn = event.target.closest("[data-tb-select-lesson]");
      if (listBtn) {
        activateLesson(tbState.selectedBookId, tbState.selectedLevel, listBtn.dataset.tbSelectLesson, { openFlashcard: false });
        return;
      }

      if (event.target.closest("[data-tb-open-cards]")) {
        if (typeof setVocabTab === "function") setVocabTab("cards");
        return;
      }

      if (event.target.closest("[data-tb-open-study]")) {
        if (typeof setVocabTab === "function") setVocabTab("study");
        return;
      }

      if (event.target.closest("[data-tb-save-personal]")) {
        saveActiveLessonToPersonalBook();
        return;
      }

      if (event.target.closest("[data-tb-import-file]")) {
        setSourceMode("personal", { rerender: true });
        window.openVocabularyAdd?.("file");
      }
    });
  }

  window.kotobaVocabTextbooks = {
    init: () => {
      hydrateForCurrentUser();
      bindTextbookEvents();
      syncSourceModeUi({ rerender: false });
      return ensureManifest().then(() => loadBookData(tbState.selectedBookId, { rerender: true })).then(() => {
        renderTextbookHub();
        syncTextbookSelectInputs();
      });
    },
    isTextbookActive: () => tbState.sourceMode === "textbook",
    isTextbookEntryId,
    setSourceMode,
    syncSourceModeUi,
    renderHub: renderTextbookHub,
    syncSelectInputs: syncTextbookSelectInputs,
    handleSelectChangeValue,
    getActiveEntries,
    getActiveDeckKey,
    getActiveDeckLabel,
    updateLocalMastery,
    updateLocalAnki,
    toggleLocalStar,
    saveActiveLessonToPersonalBook
  };
})();
