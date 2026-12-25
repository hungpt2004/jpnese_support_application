const communityBooksUi = {
  sort: "newest",
  activeAuthorId: null,
  activeAuthorName: "",
  activeAuthorData: null,
  returnView: "library",
  detailEntries: [],
  detailFilter: "",
  detailVisibleLimit: 60,
  cacheByKey: new Map(),
  lastRenderedKey: null
};

function invalidateCommunityBooksCache() {
  communityBooksUi.cacheByKey.clear();
  communityBooksUi.lastRenderedKey = null;
}

function resetCommunityBooksCache() {
  communityBooksUi.cacheByKey.clear();
  communityBooksUi.lastRenderedKey = null;
  communityBooksUi.activeAuthorId = null;
  communityBooksUi.activeAuthorName = "";
  communityBooksUi.activeAuthorData = null;
  communityBooksUi.returnView = "library";
  communityBooksUi.detailEntries = [];
  state.communityBooks = [];
}
window.invalidateCommunityBooksCache = invalidateCommunityBooksCache;
window.resetCommunityBooksCache = resetCommunityBooksCache;

function showCommunityBooksSubView(view) {
  const libraryEl = $("#community-library");
  const authorEl = $("#community-author-profile");
  const detailEl = $("#community-book-detail");
  if (libraryEl) libraryEl.hidden = view !== "library";
  if (authorEl) authorEl.hidden = view !== "author";
  if (detailEl) detailEl.hidden = view !== "detail";
}

function setCommunityBookSort(sort) {
  communityBooksUi.sort = sort === "popular" ? "popular" : "newest";
  document.querySelectorAll("[data-community-sort]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.communitySort === communityBooksUi.sort);
  });
}

function renderCommunityBookCard(book, options = {}) {
  const authorName = book.ownerName || "Người học Kotoba";
  const initial = escapeHtml(authorName.trim().charAt(0).toUpperCase() || "?");
  const usageCount = Number(book.usageCount) || 0;
  const entryCount = Number(book.entryCount) || 0;
  const otherBooksCount = Math.max(0, (Number(book.authorPublicBookCount) || 1) - 1);

  const statusBadge = book.mine
    ? `<span class="community-status-pill is-mine">Của bạn</span>`
    : book.savedByMe
      ? `<span class="community-status-pill is-saved">✓ Đã lưu</span>`
      : "";

  const authorControl = options.inAuthorProfile
    ? `<span class="community-author-static"><span class="community-author-mini-avatar">${initial}</span><span>${escapeHtml(authorName)}</span></span>`
    : `<button type="button" class="community-author-link" data-author-books="${book.ownerId}" title="Xem các sổ từ công khai của ${escapeHtml(authorName)}">
        <span class="community-author-mini-avatar">${initial}</span>
        <span class="community-author-link-text">
          <strong>${escapeHtml(authorName)}</strong>
          ${otherBooksCount > 0 ? `<small>+${otherBooksCount} sổ khác</small>` : `<small>Xem trang tác giả</small>`}
        </span>
      </button>`;

  const saveActionBtn = book.mine
    ? `<button type="button" class="button button-outline button-small" data-open-own-book="${escapeHtml(book.name)}">Mở sổ của bạn</button>`
    : `<button type="button" class="button button-outline button-small" data-save-community-book="${book.id}" title="Lưu bản sao về sổ từ của bạn">${book.savedByMe ? "＋ Lưu bản sao mới" : "＋ Lưu về sổ"}</button>`;

  return `
    <article class="community-book-card" data-community-card="${book.id}">
      <div class="community-book-top">
        <span class="community-book-mark" aria-hidden="true">共</span>
        <div class="community-book-badges">
          <span class="community-book-tag">CÔNG KHAI</span>
          ${statusBadge}
        </div>
      </div>
      <h2>${escapeHtml(book.name)}</h2>
      <p class="community-book-desc">${escapeHtml(book.description || "Bộ từ vựng chia sẻ bởi cộng đồng người học Kotoba.")}</p>
      <div class="community-book-author-row">${authorControl}</div>
      <div class="community-book-stats">
        <span class="community-stat-chip" title="Số từ trong sổ">言 ${entryCount} từ</span>
        <span class="community-stat-chip is-usage" data-usage-badge="${book.id}" title="Lượt người học khác đã lưu về">${usageCount} lượt dùng</span>
      </div>
      <div class="community-card-actions">
        <button type="button" class="button button-primary button-small" data-community-book="${book.id}">Xem sổ từ <span>→</span></button>
        ${saveActionBtn}
      </div>
    </article>`;
}

function renderCommunityBooksLibrary(books, trimmedQuery) {
  const gridEl = $("#community-book-grid");
  const emptyEl = $("#community-empty");
  const totalEl = $("#community-books-total");
  const countPill = $("#community-books-count");

  state.communityBooks = books;
  if (totalEl) {
    totalEl.textContent = trimmedQuery
      ? `${books.length} kết quả cho “${trimmedQuery}”`
      : `${books.length} sổ từ đang mở công khai`;
  }
  if (countPill && !trimmedQuery) {
    countPill.textContent = String(books.length);
    countPill.hidden = books.length === 0;
  }
  if (gridEl) {
    gridEl.innerHTML = books.map((book) => renderCommunityBookCard(book)).join("");
  }
  if (emptyEl) emptyEl.hidden = books.length > 0;
}

async function loadCommunityBooks(query = "", force = false) {
  if (!state.authenticated) return;
  communityBooksUi.activeAuthorId = null;
  communityBooksUi.returnView = "library";
  showCommunityBooksSubView("library");

  const trimmedQuery = String(query || "").trim();
  const cacheKey = `${communityBooksUi.sort}|${trimmedQuery}`;
  const gridEl = $("#community-book-grid");
  const emptyEl = $("#community-empty");
  const totalEl = $("#community-books-total");

  if (!force && communityBooksUi.cacheByKey.has(cacheKey)) {
    const cachedBooks = communityBooksUi.cacheByKey.get(cacheKey);
    if (communityBooksUi.lastRenderedKey !== cacheKey || (gridEl && !gridEl.children.length && cachedBooks.length)) {
      renderCommunityBooksLibrary(cachedBooks, trimmedQuery);
      communityBooksUi.lastRenderedKey = cacheKey;
    }
    return;
  }

  if (gridEl) {
    if (!gridEl.children.length) {
      gridEl.innerHTML = typeof inlineLoadingMarkup === "function"
        ? inlineLoadingMarkup("Đang tìm sổ từ công khai…")
        : `<div class="community-loading">Đang tìm sổ từ công khai…</div>`;
    } else {
      setBoxLoading(gridEl, true);
    }
  }
  if (emptyEl) emptyEl.hidden = true;

  try {
    const params = new URLSearchParams();
    if (trimmedQuery) params.set("q", trimmedQuery);
    params.set("sort", communityBooksUi.sort);
    const result = await api(`/api/community/books?${params.toString()}`);
    const books = Array.isArray(result) ? result : [];
    communityBooksUi.cacheByKey.set(cacheKey, books);
    communityBooksUi.lastRenderedKey = cacheKey;
    renderCommunityBooksLibrary(books, trimmedQuery);
  } catch (error) {
    if (gridEl && !communityBooksUi.cacheByKey.has(cacheKey)) gridEl.textContent = "";
    if (totalEl) totalEl.textContent = "Không tải được danh sách";
    toast(error.message, "error");
  } finally {
    setBoxLoading(gridEl, false);
  }
}

async function openAuthorBooks(authorId, triggerBtn = null) {
  if (!state.authenticated || !authorId) return;
  await withButtonLoading(triggerBtn, "Đang tải…", async () => {
    const gridEl = $("#community-author-books-grid");
    const bannerEl = $("#community-author-banner");
    const emptyEl = $("#community-author-empty");
    communityBooksUi.activeAuthorId = Number(authorId);
    communityBooksUi.returnView = "author";
    showCommunityBooksSubView("author");
    if (gridEl) {
      gridEl.innerHTML = typeof inlineLoadingMarkup === "function"
        ? inlineLoadingMarkup("Đang tải các sổ từ công khai của tác giả…")
        : `<div class="community-loading">Đang tải…</div>`;
    }
    if (emptyEl) emptyEl.hidden = true;

    try {
      const data = await api(`/api/community/authors/${encodeURIComponent(authorId)}/books?sort=${encodeURIComponent(communityBooksUi.sort)}`);
      communityBooksUi.activeAuthorData = data;
      communityBooksUi.activeAuthorName = data.authorName || "Người học Kotoba";
      const authorInitial = escapeHtml(communityBooksUi.activeAuthorName.trim().charAt(0).toUpperCase() || "?");
      const books = Array.isArray(data.books) ? data.books : [];

      if (bannerEl) {
        bannerEl.innerHTML = `
          <div class="community-author-banner-main">
            <span class="community-author-avatar-lg">${authorInitial}</span>
            <div class="community-author-banner-copy">
              <p class="eyebrow">TÁC GIẢ CHIA SẺ</p>
              <h2>${escapeHtml(communityBooksUi.activeAuthorName)}</h2>
              <p>${books.length} sổ từ đang mở công khai · ${Number(data.totalWords) || 0} từ vựng · ${Number(data.totalUsageCount) || 0} lượt người khác sử dụng</p>
            </div>
          </div>
          <div class="community-author-metrics">
            <div class="author-metric-pill"><strong>${books.length}</strong><small>Sổ công khai</small></div>
            <div class="author-metric-pill"><strong>${Number(data.totalWords) || 0}</strong><small>Từ vựng</small></div>
            <div class="author-metric-pill"><strong>${Number(data.totalUsageCount) || 0}</strong><small>Lượt dùng</small></div>
          </div>`;
      }

      if (gridEl) {
        gridEl.innerHTML = books.map((book) => renderCommunityBookCard(book, { inAuthorProfile: true })).join("");
      }
      if (emptyEl) emptyEl.hidden = books.length > 0;
      $("#community-author-profile")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      if (gridEl) gridEl.textContent = "";
      toast(error.message, "error");
    }
  });
}

async function openCommunityBook(bookId, triggerBtn = null) {
  await withButtonLoading(triggerBtn, "Đang mở…", async () => {
    try {
      const wasInAuthor = !$("#community-author-profile")?.hidden;
      communityBooksUi.returnView = wasInAuthor ? "author" : "library";

      const { book, entries } = await api(`/api/community/books/${encodeURIComponent(bookId)}`);
      const authorName = book.ownerName || "Người học Kotoba";
      const authorInitial = escapeHtml(authorName.trim().charAt(0).toUpperCase() || "?");
      const usageCount = Number(book.usageCount) || 0;
      const authorTotalPublic = Number(book.authorPublicBookCount) || 1;
      const safeEntries = Array.isArray(entries) ? entries : [];

      const backBtn = $("#community-back");
      if (backBtn) {
        backBtn.textContent = communityBooksUi.returnView === "author"
          ? `← Sổ của ${authorName}`
          : "← Danh sách sổ từ công khai";
      }

      communityBooksUi.detailEntries = safeEntries;
      communityBooksUi.detailFilter = "";
      communityBooksUi.detailVisibleLimit = 60;

      $("#community-book-content").innerHTML = `
        <header class="community-detail-heading">
          <div class="community-detail-top">
            <div>
              <p class="eyebrow">SỔ TỪ CÔNG KHAI</p>
              <h2>${escapeHtml(book.name)}</h2>
              <p class="community-detail-desc">${escapeHtml(book.description || "Chia sẻ bởi cộng đồng người học Kotoba.")}</p>
            </div>
            <div class="community-detail-actions">
              ${book.mine
                ? `<button type="button" class="button button-outline" data-open-own-book="${escapeHtml(book.name)}">Mở trong sổ của tôi →</button>`
                : `<button type="button" class="button button-primary community-save-book" data-save-community-book="${book.id}">${book.savedByMe ? "＋ Lưu thêm bản sao mới" : "＋ Lưu bản sao vào sổ từ của tôi"}</button>`}
            </div>
          </div>

          <div class="community-detail-meta-bar">
            <button type="button" class="community-author-link" data-author-books="${book.ownerId}" title="Xem tất cả sổ từ công khai của ${escapeHtml(authorName)}">
              <span class="community-author-mini-avatar">${authorInitial}</span>
              <span class="community-author-link-text">
                <strong>Tác giả: ${escapeHtml(authorName)}</strong>
                <small>${authorTotalPublic > 1 ? `Xem cả ${authorTotalPublic} sổ công khai của tác giả →` : "Xem trang tác giả →"}</small>
              </span>
            </button>
            <div class="community-detail-stats">
              <span class="community-stat-chip">言 ${safeEntries.length.toLocaleString("vi-VN")} từ vựng</span>
              <span class="community-stat-chip is-usage" data-usage-badge="${book.id}">${usageCount} lượt dùng</span>
            </div>
          </div>
          ${safeEntries.length > 20 ? `
          <div style="margin-top:12px">
            <input type="search" id="community-detail-search" class="book-filter-input" placeholder="Tìm nhanh trong ${safeEntries.length.toLocaleString("vi-VN")} từ của sổ này..." style="width:100%;max-width:420px;padding:9px 12px;border-radius:10px;border:1px solid #d9d6cc">
          </div>` : ""}
        </header>
        <div class="community-entry-list" id="community-detail-entry-list"></div>
        <div id="community-detail-load-more" style="margin-top:14px;text-align:center"></div>`;

      renderCommunityDetailEntriesSlice();
      $("#community-detail-search")?.addEventListener("input", (ev) => {
        communityBooksUi.detailFilter = ev.target.value.trim().toLowerCase();
        communityBooksUi.detailVisibleLimit = 60;
        renderCommunityDetailEntriesSlice();
      });

      showCommunityBooksSubView("detail");
      $("#community-book-detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

function renderCommunityDetailEntriesSlice() {
  const listEl = $("#community-detail-entry-list");
  const moreEl = $("#community-detail-load-more");
  if (!listEl) return;

  const q = communityBooksUi.detailFilter || "";
  const all = communityBooksUi.detailEntries || [];
  const filtered = q
    ? all.filter((entry) => `${entry.japanese || ""} ${entry.reading || ""} ${entry.hanViet || ""} ${entry.vietnamese || ""}`.toLowerCase().includes(q))
    : all;

  const shown = filtered.slice(0, communityBooksUi.detailVisibleLimit);
  listEl.innerHTML = shown.length ? shown.map((entry) => `
    <article class="community-entry">
      <div class="community-entry-head">
        <strong lang="ja">${escapeHtml(entry.japanese)}</strong>
        ${entry.reading ? `<span class="word-reading" lang="ja">${escapeHtml(entry.reading)}</span>` : ""}
      </div>
      ${entry.hanViet ? `<span class="word-hanviet-pill">漢 ${escapeHtml(entry.hanViet)}</span>` : ""}
      <p>${escapeHtml(entry.vietnamese || "Chưa có nghĩa tiếng Việt.")}</p>
      ${entry.example ? `<small lang="ja"><span class="example-tag">例</span> ${escapeHtml(entry.example)}</small>` : ""}
    </article>`).join("") : `<p class="book-list-empty">${all.length ? "Không tìm thấy từ nào khớp từ khóa." : "Sổ từ này chưa có từ vựng."}</p>`;

  if (moreEl) {
    const remaining = filtered.length - shown.length;
    if (remaining > 0) {
      moreEl.innerHTML = `<button type="button" class="button button-outline button-small" data-community-load-more>Xem thêm ${Math.min(100, remaining)} từ (còn ${remaining.toLocaleString("vi-VN")} từ)</button>`;
    } else {
      moreEl.innerHTML = "";
    }
  }
}

function goBackFromCommunityBookDetail() {
  if (communityBooksUi.returnView === "author" && communityBooksUi.activeAuthorId) {
    showCommunityBooksSubView("author");
    return;
  }
  showCommunityBooksSubView("library");
}

async function saveCommunityBook(button) {
  if (!button) return;
  const bookId = button.dataset.saveCommunityBook;
  if (!bookId) return;

  await withButtonLoading(button, "Đang lưu bản sao…", async () => {
    try {
      const result = await api(`/api/community/books/${encodeURIComponent(bookId)}/save`, {
        method: "POST",
        body: JSON.stringify({})
      });
      const updatedUsage = result.sourceUsageCount;
      if (updatedUsage !== undefined) {
        document.querySelectorAll(`[data-usage-badge="${bookId}"]`).forEach((badge) => {
          badge.textContent = `${updatedUsage} lượt dùng`;
        });
        const syncEntry = (list) => {
          const hit = (list || []).find((item) => String(item.id) === String(bookId));
          if (hit) {
            hit.usageCount = updatedUsage;
            hit.savedByMe = true;
          }
        };
        syncEntry(state.communityBooks);
        communityBooksUi.cacheByKey.forEach((cachedList) => syncEntry(cachedList));
      }
      state.deckFilter = result.book.name;
      await loadVocabulary(true);
      renderVocabulary();
      navigate("vocabulary");
      toast(`Đã lưu "${result.book.name}" vào sổ của bạn (${result.copiedCount} từ${result.duplicatesSkipped ? `, bỏ qua ${result.duplicatesSkipped} từ đã có` : ""}).`, "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

function handleCommunityBooksClick(event) {
  const authorBtn = event.target.closest("[data-author-books]");
  if (authorBtn) {
    openAuthorBooks(authorBtn.dataset.authorBooks, authorBtn);
    return;
  }
  const openOwnBtn = event.target.closest("[data-open-own-book]");
  if (openOwnBtn) {
    state.deckFilter = openOwnBtn.dataset.openOwnBook || "";
    navigate("vocabulary");
    if (typeof setVocabTab === "function") setVocabTab("list");
    return;
  }
  const saveBtn = event.target.closest("[data-save-community-book]");
  if (saveBtn) {
    saveCommunityBook(saveBtn);
    return;
  }
  const openBtn = event.target.closest("[data-community-book]");
  if (openBtn) {
    openCommunityBook(openBtn.dataset.communityBook, openBtn);
    return;
  }
  if (event.target.closest("[data-community-load-more]")) {
    communityBooksUi.detailVisibleLimit += 100;
    renderCommunityDetailEntriesSlice();
  }
}

window.loadCommunityBooks = loadCommunityBooks;
window.openAuthorBooks = openAuthorBooks;
window.openCommunityBook = openCommunityBook;
window.goBackFromCommunityBookDetail = goBackFromCommunityBookDetail;
window.setCommunityBookSort = setCommunityBookSort;
window.handleCommunityBooksClick = handleCommunityBooksClick;
