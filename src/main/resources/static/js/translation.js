const translationState = {
  month: "",
  today: "",
  level: "N2",
  passageType: "tanbun",
  cards: [],
  activeExercise: null,
  hintsVisible: true,
  resultOpen: false
};

function currentYearMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftYearMonth(monthKey, delta) {
  const [y, m] = (monthKey || currentYearMonthKey()).split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function bindTranslationEvents() {
  const view = $("#view-translation");
  if (!view) return;

  view.addEventListener("click", (event) => {
    const levelBtn = event.target.closest("[data-trans-level]");
    if (levelBtn) {
      translationState.level = levelBtn.dataset.transLevel;
      view.querySelectorAll("[data-trans-level]").forEach((btn) => {
        btn.classList.toggle("is-active", btn === levelBtn);
      });
      if ($("#translation-workspace").hidden) {
        loadTranslationMonth();
      }
      return;
    }

    const typeBtn = event.target.closest("[data-trans-type]");
    if (typeBtn) {
      const nextType = typeBtn.dataset.transType;
      translationState.passageType = nextType;
      view.querySelectorAll("[data-trans-type]").forEach((btn) => {
        btn.classList.toggle("is-active", btn === typeBtn);
      });
      // Choosing "Câu ngắn" immediately auto-generates 1 Japanese sentence to translate
      if (nextType === "short") {
        generateNewTranslationExercise("short", typeBtn);
      }
      return;
    }

    const cardEl = event.target.closest("[data-trans-card-id]");
    if (cardEl) {
      openTranslationExercise(Number(cardEl.dataset.transCardId), cardEl);
    }
  });

  $("#trans-generate-btn")?.addEventListener("click", (e) => generateNewTranslationExercise(translationState.passageType, e.currentTarget));
  $("#trans-regen-btn")?.addEventListener("click", (e) => generateNewTranslationExercise(translationState.passageType, e.currentTarget));
  $("#trans-prev-month")?.addEventListener("click", () => {
    translationState.month = shiftYearMonth(translationState.month, -1);
    showTranslationList();
    loadTranslationMonth();
  });
  $("#trans-next-month")?.addEventListener("click", () => {
    translationState.month = shiftYearMonth(translationState.month, 1);
    showTranslationList();
    loadTranslationMonth();
  });
  $("#trans-back-list")?.addEventListener("click", () => {
    showTranslationList();
    loadTranslationMonth();
  });
  $("#trans-speak-btn")?.addEventListener("click", () => {
    if (translationState.activeExercise?.japaneseText && typeof speakJapaneseText === "function") {
      speakJapaneseText(translationState.activeExercise.japaneseText);
    }
  });
  $("#trans-toggle-hints")?.addEventListener("click", () => {
    translationState.hintsVisible = !translationState.hintsVisible;
    const list = $("#trans-hints-list");
    const btn = $("#trans-toggle-hints");
    if (list) list.hidden = !translationState.hintsVisible;
    if (btn) btn.textContent = translationState.hintsVisible ? "Ẩn gợi ý" : "Hiện gợi ý";
  });
  $("#translation-user-input")?.addEventListener("input", () => {
    const len = ($("#translation-user-input")?.value || "").length;
    if ($("#trans-char-count")) $("#trans-char-count").textContent = `${len} ký tự`;
  });
  $("#translation-grade-btn")?.addEventListener("click", gradeActiveTranslation);
  $("#translation-review-btn")?.addEventListener("click", toggleTranslationReviewPanel);
}

function showTranslationList() {
  if ($("#translation-month-view")) $("#translation-month-view").hidden = false;
  if ($("#translation-workspace")) $("#translation-workspace").hidden = true;
}

async function loadTranslationMonth() {
  if (!state.authenticated) return;
  if (!translationState.month) translationState.month = currentYearMonthKey();
  const grid = $("#trans-month-grid");
  if (grid && !translationState.cards.length) {
    grid.innerHTML = inlineLoadingMarkup("Đang tải lộ trình luyện dịch…");
  } else {
    setBoxLoading(grid, true);
  }
  try {
    const data = await api(`/api/translation/month?month=${encodeURIComponent(translationState.month)}&level=${encodeURIComponent(translationState.level)}`);
    translationState.today = data.today || "";
    translationState.cards = Array.isArray(data.cards) ? data.cards : [];
    renderTranslationMonth(data);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBoxLoading(grid, false);
  }
}

function renderTranslationMonth(data) {
  const [y, m] = (data.month || currentYearMonthKey()).split("-");
  if ($("#trans-month-label")) $("#trans-month-label").textContent = `Tháng ${Number(m)} / ${y}`;
  if ($("#trans-month-stats")) {
    $("#trans-month-stats").innerHTML = `
      <span>📅 ${data.totalCards || 0} thẻ bài</span>
      <span>✓ Đã chấm: ${data.gradedCount || 0}</span>
      <span>⭐ Điểm TB: ${data.averageScore || 0}</span>`;
  }

  const grid = $("#translation-cards-grid");
  if (!grid) return;
  const cards = [...translationState.cards].reverse();
  if (!cards.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><span>訳</span><h3>Chưa có thẻ luyện dịch cho tháng này</h3><p>Nhấn "✨ Tạo bài dịch mới" hoặc "💬 Câu ngắn" để bắt đầu ngay.</p></div>`;
    return;
  }

  grid.innerHTML = cards.map((card) => {
    const isToday = card.exerciseDate === translationState.today;
    return `
      <button type="button" class="trans-day-card ${isToday ? "is-today" : ""} ${card.graded ? "is-graded" : ""}" data-trans-card-id="${card.id}">
        <div class="trans-day-card-head">
          <span class="trans-day-badge">${isToday ? "★ Hôm nay · " : ""}Ngày ${String(card.dayOfMonth).padStart(2, "0")}</span>
          <div class="trans-day-tags">
            <span class="trans-level-chip">${escapeHtml(card.jlptLevel)}</span>
            <span class="trans-type-chip">${escapeHtml(card.passageTypeLabel)}</span>
          </div>
        </div>
        <strong class="trans-card-title">${escapeHtml(card.title)}</strong>
        <p class="trans-card-preview" lang="ja">${escapeHtml(card.japanesePreview)}</p>
        <div class="trans-day-card-foot">
          <span class="${card.graded ? "is-done" : ""}">${card.graded ? `✓ Đã chấm · ${card.score}/100` : "○ Chưa làm — Bấm để dịch"}</span>
          <span>${card.autoDaily ? "Tác vụ ngày" : "Tự tạo"}</span>
        </div>
      </button>`;
  }).join("");
}

async function generateNewTranslationExercise(passageType, triggerBtn = $("#trans-generate-btn")) {
  if (!state.authenticated) return showAuth();
  const type = passageType || translationState.passageType || "tanbun";
  const genBtn = triggerBtn || $("#trans-generate-btn");
  toast(type === "short" ? "Đang tạo 1 câu tiếng Nhật để bạn dịch…" : "Đang tạo bài luyện dịch mới…", "info", 0);
  await withButtonLoading(genBtn, "Đang tạo bài dịch…", async () => {
    try {
      const exercise = await api("/api/translation/generate", {
        method: "POST",
        body: JSON.stringify({
          jlptLevel: translationState.level,
          passageType: type
        })
      });
      openTranslationWorkspaceWith(exercise);
      toast(type === "short" ? "Đã tạo câu ngắn! Hãy nhập bản dịch bên dưới." : "Đã tạo bài luyện dịch mới!", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function openTranslationExercise(id, cardBtn = null) {
  if (!id) return;
  setBoxLoading($("#trans-month-grid"), true);
  await withButtonLoading(cardBtn, "Đang mở bài dịch…", async () => {
    try {
      const exercise = await api(`/api/translation/exercises/${encodeURIComponent(id)}`);
      openTranslationWorkspaceWith(exercise);
    } catch (error) {
      toast(error.message, "error");
    } finally {
      setBoxLoading($("#trans-month-grid"), false);
    }
  });
}

function openTranslationWorkspaceWith(exercise) {
  translationState.activeExercise = exercise;
  translationState.hintsVisible = true;
  translationState.resultOpen = Boolean(exercise.graded);

  if ($("#translation-month-view")) $("#translation-month-view").hidden = true;
  if ($("#translation-workspace")) $("#translation-workspace").hidden = false;

  $("#trans-ws-meta").innerHTML = `
    <span class="trans-level-chip">${escapeHtml(exercise.jlptLevel)}</span>
    <span class="trans-type-chip">${escapeHtml(exercise.passageTypeLabel)}</span>
    <span class="trans-date-chip">${escapeHtml(exercise.exerciseDate)}</span>`;
  $("#trans-ws-title").textContent = exercise.title || "Bài luyện dịch";
  $("#trans-japanese-text").textContent = exercise.japaneseText || "";

  const hints = Array.isArray(exercise.hints) ? exercise.hints : [];
  $("#trans-hints-box").hidden = hints.length === 0;
  $("#trans-hints-list").hidden = false;
  $("#trans-toggle-hints").textContent = "Ẩn gợi ý";
  $("#trans-hints-list").innerHTML = hints.map((h) => `
    <div class="trans-hint-chip">
      <strong lang="ja">${escapeHtml(h.term)}</strong>
      ${h.reading ? `<small lang="ja">${escapeHtml(h.reading)}</small>` : ""}
      <span>${escapeHtml(h.meaning)}</span>
    </div>`).join("");

  const input = $("#translation-user-input");
  input.value = exercise.userTranslation || "";
  $("#trans-char-count").textContent = `${input.value.length} ký tự`;

  renderTranslationResultPanel(exercise);
  const reviewBtn = $("#translation-review-btn");
  if (reviewBtn) reviewBtn.disabled = !exercise.graded;
  $("#translation-result-panel").hidden = !exercise.graded;
}

async function gradeActiveTranslation() {
  const ex = translationState.activeExercise;
  if (!ex) return;
  const userTranslation = ($("#translation-user-input")?.value || "").trim();
  if (!userTranslation) {
    toast("Hãy nhập bài dịch tiếng Việt của bạn trước khi chấm điểm.", "error");
    $("#translation-user-input")?.focus();
    return;
  }
  const btn = $("#translation-grade-btn");
  toast("Đang chấm điểm và phân tích ngữ pháp…", "info", 0);
  await withButtonLoading(btn, "Đang chấm bài…", async () => {
    try {
      const updated = await api(`/api/translation/exercises/${encodeURIComponent(ex.id)}/grade`, {
        method: "POST",
        body: JSON.stringify({ userTranslation })
      });
      translationState.activeExercise = updated;
      translationState.resultOpen = true;
      renderTranslationResultPanel(updated);
      const reviewBtn = $("#translation-review-btn");
      if (reviewBtn) reviewBtn.disabled = false;
      $("#translation-result-panel").hidden = false;
      $("#translation-result-panel").scrollIntoView({ behavior: "smooth", block: "start" });
      window.refreshDashboardStats?.({ triggerCelebration: true });
      toast(`Đã chấm xong: ${updated.score}/100 điểm!`, "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

function toggleTranslationReviewPanel() {
  const ex = translationState.activeExercise;
  const panel = $("#translation-result-panel");
  if (!ex?.graded || !panel) {
    toast("Hãy bấm '🎯 Chấm điểm' trước để xem phần sửa bài.", "info");
    return;
  }
  translationState.resultOpen = !translationState.resultOpen;
  panel.hidden = !translationState.resultOpen;
  if (translationState.resultOpen) {
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderTranslationResultPanel(ex) {
  const panel = $("#translation-result-panel");
  if (!panel) return;
  if (!ex.graded) {
    panel.innerHTML = "";
    panel.hidden = true;
    return;
  }

  const corrections = Array.isArray(ex.corrections) ? ex.corrections : [];
  const grammarPoints = Array.isArray(ex.grammarPoints) ? ex.grammarPoints : [];

  panel.innerHTML = `
    <div class="trans-result-head">
      <div class="eval-score-row" style="margin:0">
        <div class="eval-score-badge">${Number(ex.score) || 0}</div>
        <div>
          <strong>Kết quả chấm bài (thang 100)</strong>
          <p class="trans-feedback-text">${escapeHtml(ex.overallFeedback || "")}</p>
        </div>
      </div>
    </div>

    <div class="trans-result-section">
      <h4>🔍 Sửa lỗi &amp; góp ý chi tiết</h4>
      ${corrections.length ? `
        <div class="trans-corrections-list">
          ${corrections.map((c) => `
            <div class="trans-correction-item">
              ${c.original ? `<div class="corr-original"><span>Chỗ dịch gốc:</span> <em>${escapeHtml(c.original)}</em></div>` : ""}
              <div class="corr-issue"><span>Nhận xét:</span> ${escapeHtml(c.issue)}</div>
              ${c.suggestion ? `<div class="corr-fix"><span>Sửa lại:</span> <strong>${escapeHtml(c.suggestion)}</strong></div>` : ""}
            </div>`).join("")}
        </div>` : `<p class="quiz-no-mistakes">Bản dịch rất tốt, không phát hiện lỗi sai nghiêm trọng!</p>`}
    </div>

    <div class="trans-result-section">
      <h4>✨ Bản dịch sửa chuẩn tham khảo</h4>
      <div class="trans-revised-box">${escapeHtml(ex.revisedTranslation || ex.modelTranslation || "")}</div>
    </div>

    ${grammarPoints.length ? `
      <div class="trans-result-section">
        <h4>📘 Cấu trúc ngữ pháp khó trong bài dịch</h4>
        <div class="trans-grammar-grid">
          ${grammarPoints.map((g) => `
            <article class="trans-grammar-card">
              <div class="trans-grammar-head">
                <strong lang="ja">${escapeHtml(g.pattern)}</strong>
                ${g.level ? `<span class="trans-level-chip">${escapeHtml(g.level)}</span>` : ""}
              </div>
              ${g.reading ? `<small lang="ja">${escapeHtml(g.reading)}</small>` : ""}
              <p><b>Nghĩa:</b> ${escapeHtml(g.meaning)}</p>
              ${g.usage ? `<p><b>Cách chia:</b> <span lang="ja">${escapeHtml(g.usage)}</span></p>` : ""}
              ${g.example ? `<p class="trans-grammar-ex" lang="ja"><b>Ví dụ:</b> ${escapeHtml(g.example)}</p>` : ""}
            </article>`).join("")}
        </div>
      </div>` : ""}`;
}
