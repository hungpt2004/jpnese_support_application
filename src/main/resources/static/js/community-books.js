async function loadCommunityBooks(query = "") {
  if (!state.authenticated) return;
  $("#community-book-detail").hidden = true;
  $("#community-library").hidden = false;
  $("#community-book-grid").innerHTML = typeof inlineLoadingMarkup === "function"
    ? inlineLoadingMarkup("Đang tìm sổ từ công khai…")
    : `<div class="community-loading">Đang tìm sổ từ công khai…</div>`;
  $("#community-empty").hidden = true;
  try {
    const result = await api(`/api/community/books?q=${encodeURIComponent(query.trim())}`);
    state.communityBooks = result;
    $("#community-book-grid").innerHTML = result.map((book) => `
      <article class="community-book-card">
        <span class="community-book-mark">共</span><span class="community-book-tag">SỔ TỪ CÔNG KHAI</span>
        <h2>${escapeHtml(book.name)}</h2>
        <p>${escapeHtml(book.description || "Chia sẻ bởi cộng đồng người học Kotoba.")}</p>
        <div class="community-book-meta"><span>✎ ${escapeHtml(book.ownerName)}</span><span>${book.entryCount} từ</span></div>
        <button type="button" class="button button-outline" data-community-book="${book.id}">Xem sổ từ <span>→</span></button>
      </article>`).join("");
    $("#community-empty").hidden = result.length > 0;
  } catch (error) {
    $("#community-book-grid").textContent = "";
    toast(error.message, "error");
  }
}

async function openCommunityBook(bookId, triggerBtn = null) {
  await withButtonLoading(triggerBtn, "Đang mở…", async () => {
    try {
      const { book, entries } = await api(`/api/community/books/${encodeURIComponent(bookId)}`);
      $("#community-book-content").innerHTML = `
        <header class="community-detail-heading"><p class="eyebrow">SỔ TỪ CÔNG KHAI</p><h2>${escapeHtml(book.name)}</h2>
          <p>${escapeHtml(book.description || "Chia sẻ bởi cộng đồng người học Kotoba.")}</p>
          <span>Người tạo: ${escapeHtml(book.ownerName)} · ${entries.length} từ</span>
          <button type="button" class="button button-primary community-save-book" data-save-community-book="${book.id}">＋ Lưu bản sao vào sổ từ của tôi</button></header>
        <div class="community-entry-list">${entries.length ? entries.map((entry) => `
          <article class="community-entry"><strong lang="ja">${escapeHtml(entry.japanese)}</strong>
            ${entry.reading ? `<span class="word-reading">${escapeHtml(entry.reading)}</span>` : ""}
            <p>${escapeHtml(entry.vietnamese || "Chưa có nghĩa tiếng Việt.")}</p>
            ${entry.example ? `<small lang="ja">${escapeHtml(entry.example)}</small>` : ""}
          </article>`).join("") : `<p class="book-list-empty">Sổ từ này chưa có từ vựng.</p>`}</div>`;
      $("#community-library").hidden = true;
      $("#community-book-detail").hidden = false;
      $("#community-book-detail").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function saveCommunityBook(event) {
  const button = event.target.closest("[data-save-community-book]");
  if (!button) return;
  await withButtonLoading(button, "Đang lưu bản sao…", async () => {
    try {
      const result = await api(`/api/community/books/${encodeURIComponent(button.dataset.saveCommunityBook)}/save`, {
        method: "POST",
        body: JSON.stringify({})
      });
      state.deckFilter = result.book.name;
      await loadVocabulary();
      renderVocabulary();
      navigate("vocabulary");
      toast(`Đã lưu "${result.book.name}" vào sổ của bạn (${result.copiedCount} từ${result.duplicatesSkipped ? `, bỏ qua ${result.duplicatesSkipped} từ đã có` : ""}).`, "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}
