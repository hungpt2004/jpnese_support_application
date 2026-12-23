const interviewState = {
  selectedIndex: 0,
  searchQuery: "",
  mode: "generate",
  hintOpen: false,
  completedSet: new Set(),
  progress: null
};

const HOME_DAILY_WORDS = [
  { ja: "継続は力なり", reading: "けいぞくはちからなり", vi: "Kiên trì mỗi ngày chính là sức mạnh bền vững nhất." },
  { ja: "報連相", reading: "ほうれんそう", vi: "Báo cáo · Liên lạc · Thảo luận — nguyên tắc cốt lõi khi làm việc tại Nhật." },
  { ja: "要件定義", reading: "ようけんていぎ", vi: "Định nghĩa yêu cầu — bước đầu tiên quyết định chất lượng hệ thống." },
  { ja: "一期一会", reading: "いちごいちえ", vi: "Trân trọng từng cơ hội và cuộc gặp gỡ như lần duy nhất." },
  { ja: "改善", reading: "かいぜん", vi: "Cải tiến liên tục — tinh thần làm việc tinh gọn của kỹ sư Nhật." }
];
let homeQuoteIdx = 0;

function initHomeQuoteCard() {
  const jaEl = $("#home-quote-ja");
  const readEl = $("#home-quote-reading");
  const viEl = $("#home-quote-vi");
  if (!jaEl || !readEl || !viEl) return;
  const item = HOME_DAILY_WORDS[homeQuoteIdx % HOME_DAILY_WORDS.length];
  jaEl.textContent = item.ja;
  readEl.textContent = item.reading;
  viEl.textContent = item.vi;
}

function bindInterviewExtras() {
  const listPane = $("#question-grid");
  const studio = $("#interview-studio");
  const searchInput = $("#interview-search");
  const randomBtn = $("#interview-random-btn");

  $("#home-quote-next")?.addEventListener("click", () => {
    homeQuoteIdx = (homeQuoteIdx + 1) % HOME_DAILY_WORDS.length;
    const card = $("#home-quote-card");
    if (card) {
      card.classList.remove("is-flipping");
      void card.offsetWidth;
      card.classList.add("is-flipping");
    }
    initHomeQuoteCard();
  });

  $("#home-quote-speak")?.addEventListener("click", () => {
    const item = HOME_DAILY_WORDS[homeQuoteIdx % HOME_DAILY_WORDS.length];
    speakJapaneseText(item.ja);
  });

  document.querySelectorAll("[data-open-rewards]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.authenticated) {
        navigate("vocabulary");
        setVocabTab("rewards");
      }
    });
  });

  initHomeQuoteCard();

  searchInput?.addEventListener("input", () => {
    interviewState.searchQuery = searchInput.value.trim().toLowerCase();
    interviewState.selectedIndex = 0;
    renderQuestions();
  });

  randomBtn?.addEventListener("click", () => {
    const visible = filteredInterviewQuestions();
    if (!visible.length) return;
    const nextIdx = visible.length > 1
      ? (interviewState.selectedIndex + 1 + Math.floor(Math.random() * (visible.length - 1))) % visible.length
      : 0;
    interviewState.selectedIndex = nextIdx;
    interviewState.hintOpen = false;
    renderQuestions();
  });

  listPane?.addEventListener("click", (event) => {
    const item = event.target.closest("[data-q-index]");
    if (!item) return;
    interviewState.selectedIndex = Number(item.dataset.qIndex) || 0;
    interviewState.hintOpen = false;
    renderQuestions();
  });

  studio?.addEventListener("click", (event) => {
    const tabBtn = event.target.closest("[data-interview-tab]");
    if (tabBtn) {
      interviewState.mode = tabBtn.dataset.interviewTab;
      studio.querySelectorAll("[data-interview-tab]").forEach((btn) => {
        btn.classList.toggle("is-active", btn === tabBtn);
      });
      const genForm = studio.querySelector("[data-answer-form]");
      const evalForm = studio.querySelector("[data-eval-form]");
      if (genForm) genForm.hidden = interviewState.mode !== "generate";
      if (evalForm) evalForm.hidden = interviewState.mode !== "evaluate";
      return;
    }

    const hintBtn = event.target.closest("[data-toggle-hint]");
    if (hintBtn) {
      interviewState.hintOpen = !interviewState.hintOpen;
      const hintBox = studio.querySelector(".answer-hint");
      if (hintBox) hintBox.hidden = !interviewState.hintOpen;
      hintBtn.textContent = interviewState.hintOpen ? "Ẩn gợi ý ↑" : "💡 Xem gợi ý trả lời";
      return;
    }

    const speakBtn = event.target.closest("[data-speak-ja]");
    if (speakBtn) {
      speakJapaneseText(speakBtn.dataset.speakJa);
      return;
    }

    const copyBtn = event.target.closest("[data-copy-ja]");
    if (copyBtn) {
      navigator.clipboard?.writeText(copyBtn.dataset.copyJa)
        .then(() => toast("Đã sao chép câu tiếng Nhật.", "success"))
        .catch(() => toast("Không thể sao chép.", "error"));
      return;
    }

    const practicedBtn = event.target.closest("[data-toggle-practiced]");
    if (practicedBtn) {
      toggleInterviewQuestionPracticed(
        practicedBtn.dataset.togglePracticed,
        practicedBtn.dataset.questionCategory || "",
        practicedBtn
      );
    }
  });

  studio?.addEventListener("submit", (event) => {
    if (event.target.closest("[data-answer-form]")) {
      generateInterviewAnswer(event);
    } else if (event.target.closest("[data-eval-form]")) {
      evaluateUserInterviewAnswer(event);
    }
  });
}

async function loadInterviewAiStatus() {
  try {
    const status = await api("/api/interview/ai-status");
    const badge = $("#interview-ai-badge");
    if (!badge) return;
    if (status.cohereConfigured || status.configured) {
      badge.textContent = `✦ Cohere (${status.defaultModel || "command-a-plus-05-2026"})`;
    } else {
      badge.textContent = "⚠ Chưa cấu hình AI_API_KEY";
    }
  } catch {
    // Ignore status probe error when unauthenticated
  }
}

function speakJapaneseText(text) {
  if (!text || !("speechSynthesis" in window)) {
    toast("Trình duyệt không hỗ trợ đọc giọng nói.", "error");
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ja-JP";
  utterance.rate = 0.94;
  window.speechSynthesis.speak(utterance);
}

async function loadQuestions() {
  try {
    state.questions = await api("/api/questions", {
      etagCacheKey: "interview-questions",
      ttlMs: 30 * 60 * 1000
    });
    $("#question-count").textContent = state.questions.length;
    $("#interview-count").textContent = state.questions.length;
    renderCategoryChips();
    renderInterviewProgress();
    renderQuestions();
    if (state.authenticated) {
      await loadInterviewProgress();
    }
  } catch (error) {
    toast(error.message);
  }
}

function renderCategoryChips() {
  const wrap = $("#question-categories");
  if (!wrap) return;
  const categories = [...new Set(state.questions.map((question) => question.category))];
  const completedSet = interviewState.completedSet;
  const allTotal = state.questions.length;
  const allDone = state.questions.filter((q) => completedSet.has(q.japanese)).length;
  wrap.innerHTML = `<button class="filter-chip ${state.category === "all" ? "active" : ""}" data-category="all">Tất cả (${allDone}/${allTotal})</button>${categories.map((category) => {
    const items = state.questions.filter((q) => q.category === category);
    const done = items.filter((q) => completedSet.has(q.japanese)).length;
    return `<button class="filter-chip ${state.category === category ? "active" : ""}" data-category="${escapeHtml(category)}">${escapeHtml(category)} (${done}/${items.length})</button>`;
  }).join("")}`;
}

async function loadInterviewProgress() {
  if (!state.authenticated) return;
  try {
    const progress = await api("/api/interview/progress");
    interviewState.progress = progress;
    interviewState.completedSet = new Set(progress.completedQuestions || []);
    renderCategoryChips();
    renderInterviewProgress();
    renderQuestions();
  } catch {
    // Ignore when unauthenticated
  }
}

async function toggleInterviewQuestionPracticed(questionText, category, triggerBtn = null) {
  if (!state.authenticated || !questionText) return;
  const wasDone = interviewState.completedSet.has(questionText);
  await withButtonLoading(triggerBtn, "", async () => {
    try {
      const progress = await api("/api/interview/progress/toggle", {
        method: "POST",
        body: JSON.stringify({ question: questionText, category, completed: !wasDone })
      });
      interviewState.progress = progress;
      interviewState.completedSet = new Set(progress.completedQuestions || []);
      renderCategoryChips();
      renderInterviewProgress();
      renderQuestions();
      window.refreshDashboardStats?.({ triggerCelebration: true });
      toast(!wasDone ? "✓ Đã cộng tiến độ hoàn thành câu hỏi!" : "Đã bỏ đánh dấu câu hỏi.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

function renderInterviewProgress() {
  const card = $("#interview-progress-card");
  if (!card) return;
  const activeList = state.category === "all"
    ? state.questions
    : state.questions.filter((q) => q.category === state.category);
  const completedSet = interviewState.completedSet;
  const listTotal = activeList.length;
  const listDone = activeList.filter((q) => completedSet.has(q.japanese)).length;
  const pct = listTotal ? Math.round((listDone * 1000) / listTotal) / 10 : 0;
  const step = listTotal ? Math.round(1000 / listTotal) / 10 : 0;

  const overallTotal = state.questions.length;
  const overallDone = state.questions.filter((q) => completedSet.has(q.japanese)).length;
  const overallPct = overallTotal ? Math.round((overallDone * 1000) / overallTotal) / 10 : 0;

  const label = state.category === "all" ? "Tiến độ toàn bộ bộ câu hỏi" : `Tiến độ chủ đề “${state.category}”`;
  $("#interview-progress-title").textContent = label;
  $("#interview-progress-sub").textContent = `${listDone} / ${listTotal} câu đã thực hiện · mỗi câu +${step}% (chia đều 100%)`;
  $("#interview-progress-overall").textContent = `Tổng thể: ${overallDone}/${overallTotal} (${overallPct}%)`;
  $("#interview-progress-pct").textContent = `${pct}%`;
  const fill = $("#interview-progress-fill");
  if (fill) fill.style.width = `${Math.min(100, pct)}%`;
  const bar = card.querySelector("[role='progressbar']");
  if (bar) bar.setAttribute("aria-valuenow", String(Math.round(pct)));
}

function filteredInterviewQuestions() {
  const byCategory = state.category === "all"
    ? state.questions
    : state.questions.filter((question) => question.category === state.category);
  const q = interviewState.searchQuery;
  if (!q) return byCategory;
  return byCategory.filter((item) =>
    (item.japanese || "").toLowerCase().includes(q)
    || (item.vietnamese || "").toLowerCase().includes(q)
    || (item.category || "").toLowerCase().includes(q)
  );
}

function renderQuestions() {
  const listPane = $("#question-grid");
  const studio = $("#interview-studio");
  if (!listPane || !studio) return;

  const questions = filteredInterviewQuestions();
  if (!questions.length) {
    listPane.innerHTML = `<div class="no-results">Không tìm thấy câu hỏi phù hợp.</div>`;
    studio.innerHTML = `<div class="no-results">Hãy chọn chủ đề khác hoặc xóa từ khóa tìm kiếm.</div>`;
    return;
  }

  if (interviewState.selectedIndex >= questions.length) {
    interviewState.selectedIndex = 0;
  }

  listPane.innerHTML = questions.map((question, index) => {
    const active = index === interviewState.selectedIndex;
    const isDone = interviewState.completedSet.has(question.japanese);
    return `
      <button type="button" class="interview-list-item ${active ? "is-active" : ""} ${isDone ? "is-completed" : ""}" data-q-index="${index}" role="option" aria-selected="${active}">
        <div class="interview-item-top">
          <span class="category-tag">${escapeHtml(question.category)}</span>
          <span class="interview-item-badges">
            ${isDone ? `<span class="interview-done-badge">✓ Đã làm</span>` : ""}
            <span class="question-number">Q.${String(index + 1).padStart(2, "0")}</span>
          </span>
        </div>
        <strong lang="ja">${escapeHtml(question.japanese)}</strong>
        <small>${escapeHtml(question.vietnamese)}</small>
      </button>`;
  }).join("");

  const activeQuestion = questions[interviewState.selectedIndex];
  const isEval = interviewState.mode === "evaluate";
  const activeDone = interviewState.completedSet.has(activeQuestion.japanese);
  studio.innerHTML = `
    <article class="question-card interview-focus-card" data-question-text="${escapeHtml(activeQuestion.japanese)}" data-question-category="${escapeHtml(activeQuestion.category)}">
      <div class="question-card-top">
        <span class="category-tag">${escapeHtml(activeQuestion.category)}</span>
        <span class="question-number">Câu ${String(interviewState.selectedIndex + 1).padStart(2, "0")} / ${questions.length}</span>
      </div>
      <h2 class="interview-focus-ja" lang="ja">${escapeHtml(activeQuestion.japanese)}</h2>
      <p class="question-meaning">${escapeHtml(activeQuestion.vietnamese)}</p>

      <div class="interview-focus-actions">
        <button type="button" class="mini-action-btn" data-speak-ja="${escapeHtml(activeQuestion.japanese)}">🔊 Nghe câu hỏi</button>
        <button type="button" class="mini-action-btn" data-toggle-hint>${interviewState.hintOpen ? "Ẩn gợi ý ↑" : "💡 Xem gợi ý trả lời"}</button>
        <button type="button" class="mini-action-btn ${activeDone ? "is-done" : ""}" data-toggle-practiced="${escapeHtml(activeQuestion.japanese)}" data-question-category="${escapeHtml(activeQuestion.category)}">${activeDone ? "✓ Đã hoàn thành (+%)" : "○ Đánh dấu đã trả lời"}</button>
      </div>
      <div class="answer-hint" ${interviewState.hintOpen ? "" : "hidden"}>${escapeHtml(activeQuestion.tip)}</div>

      <div class="interview-mode-tabs">
        <button type="button" class="interview-mode-tab ${!isEval ? "is-active" : ""}" data-interview-tab="generate">✦ AI soạn câu trả lời</button>
        <button type="button" class="interview-mode-tab ${isEval ? "is-active" : ""}" data-interview-tab="evaluate">🎯 Tự trả lời &amp; Chấm điểm</button>
      </div>

      <form class="answer-generator" data-answer-form ${isEval ? "hidden" : ""}>
        <label>Kinh nghiệm thực tế của bạn (không bắt buộc)
          <textarea name="experience" rows="3" maxlength="2500" placeholder="Mô tả tình huống, vai trò, hành động và kết quả. Nếu để trống, AI sẽ tạo câu trả lời mẫu phù hợp."></textarea>
        </label>
        <button class="button button-primary button-full" type="submit">✦ Soạn câu trả lời</button>
        <div class="generated-answer" data-answer-result hidden></div>
      </form>

      <form class="answer-generator" data-eval-form ${!isEval ? "hidden" : ""}>
        <label>Câu trả lời tiếng Nhật của bạn
          <textarea name="userAnswer" rows="4" maxlength="2500" required placeholder="Nhập câu trả lời tiếng Nhật bạn tự viết hoặc chuẩn bị nói..."></textarea>
        </label>
        <button class="button button-primary button-full" type="submit">🎯 Chấm điểm &amp; Sửa tự nhiên hơn</button>
        <div class="generated-answer" data-eval-result hidden></div>
      </form>
    </article>`;
}

async function generateInterviewAnswer(event) {
  const formElement = event.target.closest("[data-answer-form]");
  if (!formElement) return;
  event.preventDefault();
  const card = formElement.closest(".question-card");
  const button = formElement.querySelector("button[type='submit']");
  const output = formElement.querySelector("[data-answer-result]");
  const experience = new FormData(formElement).get("experience").toString().trim();
  const model = $("#interview-ai-model")?.value || "command-a-plus-05-2026";
  const level = $("#interview-ai-level")?.value || "N2";
  const tone = $("#interview-ai-tone")?.value || "standard";

  output.hidden = true;
  toast(experience ? "Đang soạn câu trả lời từ kinh nghiệm của bạn…" : "Đang tạo câu trả lời mẫu…", "info", 0);

  await withButtonLoading(button, "Đang soạn câu trả lời…", async () => {
    try {
      const answer = await api("/api/interview/answer", {
        method: "POST",
        body: JSON.stringify({
          question: card.dataset.questionText || card.querySelector("h2")?.textContent || "",
          category: card.dataset.questionCategory || card.querySelector(".category-tag")?.textContent || "",
          experience,
          level,
          tone,
          model
        })
      });
      const phrases = Array.isArray(answer.keyPhrases) ? answer.keyPhrases : [];
      output.innerHTML = `
        ${answer.sampleExperience === "true" ? `<p class="answer-sample-note">Đây là tình huống giả định để tham khảo, không phải trải nghiệm thực tế của bạn.</p>` : ""}
        <div class="answer-toolbar">
          <span class="ai-provider-badge">${escapeHtml(answer.provider || "AI")}</span>
          <div class="answer-mini-actions">
            <button type="button" class="mini-action-btn" data-speak-ja="${escapeHtml(answer.answerJapanese)}">🔊 Nghe</button>
            <button type="button" class="mini-action-btn" data-copy-ja="${escapeHtml(answer.answerJapanese)}">📋 Copy</button>
          </div>
        </div>
        <span class="answer-label">CÂU TRẢ LỜI TIẾNG NHẬT</span>
        <p class="answer-japanese" lang="ja">${escapeHtml(answer.answerJapanese)}</p>
        ${answer.answerReading ? `<p class="answer-reading" lang="ja"><strong>Cách đọc:</strong> ${escapeHtml(answer.answerReading)}</p>` : ""}
        <p class="answer-translation"><strong>Dịch nghĩa:</strong> ${escapeHtml(answer.answerVietnamese)}</p>
        <div class="answer-breakdown">
          <p><strong>Nguyên nhân / lý do</strong>${escapeHtml(answer.reason)}</p>
          <p><strong>Cách xử lý</strong>${escapeHtml(answer.handling)}</p>
          <p><strong>${answer.sampleExperience === "true" ? "Câu chuyện minh họa" : "Câu chuyện thực tế"}</strong>${escapeHtml(answer.story)}</p>
        </div>
        ${phrases.length ? `<div class="phrase-chip-list" style="margin-top:10px">${phrases.map((p) => `<div class="phrase-chip"><strong lang="ja">${escapeHtml(p.ja)}</strong><small lang="ja">${escapeHtml(p.reading || "")}</small><span>${escapeHtml(p.vi)}</span></div>`).join("")}</div>` : ""}
        ${answer.followUpQuestion ? `<div class="followup-box"><strong>Câu hỏi đào sâu có thể gặp:</strong><br><span lang="ja">${escapeHtml(answer.followUpQuestion)}</span></div>` : ""}`;
      output.hidden = false;
      toast("Đã soạn xong câu trả lời.", "success");
      if (typeof loadInterviewProgress === "function") loadInterviewProgress();
      window.refreshDashboardStats?.({ triggerCelebration: true });
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function evaluateUserInterviewAnswer(event) {
  event.preventDefault();
  const formElement = event.target.closest("[data-eval-form]");
  if (!formElement) return;
  const card = formElement.closest(".question-card");
  const button = formElement.querySelector("button[type='submit']");
  const output = formElement.querySelector("[data-eval-result]");
  const userAnswer = new FormData(formElement).get("userAnswer").toString().trim();
  if (!userAnswer) return;

  const model = $("#interview-ai-model")?.value || "command-a-plus-05-2026";
  const level = $("#interview-ai-level")?.value || "N2";

  output.hidden = true;
  toast("Đang đánh giá câu trả lời của bạn…", "info", 0);

  await withButtonLoading(button, "Đang chấm điểm…", async () => {
    try {
      const res = await api("/api/interview/evaluate", {
        method: "POST",
        body: JSON.stringify({
          question: card.dataset.questionText || card.querySelector("h2")?.textContent || "",
          category: card.dataset.questionCategory || card.querySelector(".category-tag")?.textContent || "",
          userAnswer,
          level,
          model
        })
      });
      output.innerHTML = `
        <div class="answer-toolbar">
          <span class="ai-provider-badge">${escapeHtml(res.provider || "AI")}</span>
          <div class="answer-mini-actions">
            <button type="button" class="mini-action-btn" data-speak-ja="${escapeHtml(res.naturalVersionJa)}">🔊 Nghe bản sửa</button>
            <button type="button" class="mini-action-btn" data-copy-ja="${escapeHtml(res.naturalVersionJa)}">📋 Copy bản sửa</button>
          </div>
        </div>
        <div class="eval-score-row">
          <div class="eval-score-badge">${Number(res.score) || 0}</div>
          <div>
            <strong>Điểm đánh giá (thang 100)</strong>
            <div style="font-size:12px;color:#383c52">Trình độ mục tiêu: JLPT ${escapeHtml(level)}</div>
          </div>
        </div>
        <div class="answer-breakdown">
          <p><strong>Điểm tốt</strong>${escapeHtml(res.strengths)}</p>
          <p><strong>Cần cải thiện</strong>${escapeHtml(res.improvements)}</p>
          ${res.keigoFeedback ? `<p><strong>Nhận xét kính ngữ &amp; văn phong</strong>${escapeHtml(res.keigoFeedback)}</p>` : ""}
        </div>
        <span class="answer-label" style="margin-top:10px;display:block">PHIÊN BẢN TỰ NHIÊN HƠN</span>
        <p class="answer-japanese" lang="ja">${escapeHtml(res.naturalVersionJa)}</p>
        ${res.naturalVersionReading ? `<p class="answer-reading" lang="ja"><strong>Cách đọc:</strong> ${escapeHtml(res.naturalVersionReading)}</p>` : ""}
        ${res.naturalVersionVi ? `<p class="answer-translation"><strong>Dịch nghĩa:</strong> ${escapeHtml(res.naturalVersionVi)}</p>` : ""}`;
      output.hidden = false;
      toast("Đã hoàn thành chấm điểm!", "success");
      if (typeof loadInterviewProgress === "function") loadInterviewProgress();
      window.refreshDashboardStats?.({ triggerCelebration: true });
    } catch (error) {
      toast(error.message, "error");
    }
  });
}
