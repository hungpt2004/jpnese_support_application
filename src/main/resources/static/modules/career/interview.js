const interviewState = {
  selectedIndex: 0,
  searchQuery: "",
  mode: "evaluate",
  hintOpen: false,
  completedSet: new Set(),
  savedAnswers: {},
  editingQuestion: "",
  draftGenByQ: {},
  draftEvalByQ: {},
  draftUserAnswerByQ: {},
  draftAiEditByQ: {},
  draftAiViByQ: {},
  draftExpByQ: {},
  progress: null,
  aiStatusLoaded: false,
  progressLoaded: false
};

function resetInterviewUi() {
  interviewState.progress = null;
  interviewState.progressLoaded = false;
  interviewState.completedSet.clear();
  interviewState.savedAnswers = {};
  interviewState.editingQuestion = "";
  interviewState.draftGenByQ = {};
  interviewState.draftEvalByQ = {};
  interviewState.draftUserAnswerByQ = {};
  interviewState.draftAiEditByQ = {};
  interviewState.draftAiViByQ = {};
  interviewState.draftExpByQ = {};
}
window.resetInterviewUi = resetInterviewUi;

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

function getSavedAnswerFor(questionJa) {
  if (!questionJa) return null;
  const saved = interviewState.savedAnswers?.[questionJa];
  return saved && saved.answerJapanese ? saved : null;
}

function formatSavedTime(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return "";
  }
}

function sourceLabelVi(source) {
  switch (String(source || "").toUpperCase()) {
    case "AI_EDITED": return "✦ AI soạn (đã chỉnh sửa tay)";
    case "AI_GENERATED": return "✦ AI soạn mẫu";
    case "MANUAL": return "✍ Tự soạn";
    default: return "🎯 Câu trả lời của bạn";
  }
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
    interviewState.editingQuestion = "";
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
    interviewState.editingQuestion = "";
    renderQuestions();
  });

  listPane?.addEventListener("click", (event) => {
    const item = event.target.closest("[data-q-index]");
    if (!item) return;
    interviewState.selectedIndex = Number(item.dataset.qIndex) || 0;
    interviewState.hintOpen = false;
    interviewState.editingQuestion = "";
    renderQuestions();
  });

  studio?.addEventListener("input", (event) => {
    const card = event.target.closest(".question-card");
    const q = card?.dataset.questionText || "";
    if (!q) return;
    if (event.target.matches("[name='userAnswer']")) {
      interviewState.draftUserAnswerByQ[q] = event.target.value;
    } else if (event.target.matches("[name='experience']")) {
      interviewState.draftExpByQ[q] = event.target.value;
    } else if (event.target.matches("[data-ai-edit-ja]")) {
      interviewState.draftAiEditByQ[q] = event.target.value;
    } else if (event.target.matches("[data-ai-edit-vi]")) {
      interviewState.draftAiViByQ[q] = event.target.value;
    }
  });

  studio?.addEventListener("click", (event) => {
    const card = event.target.closest(".question-card");
    const qText = card?.dataset.questionText || "";
    const qCat = card?.dataset.questionCategory || "";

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

    const startEditBtn = event.target.closest("[data-start-edit-answer]");
    if (startEditBtn && qText) {
      const saved = getSavedAnswerFor(qText);
      const targetTab = startEditBtn.dataset.startEditAnswer || "evaluate";
      interviewState.editingQuestion = qText;
      interviewState.mode = targetTab;
      if (saved) {
        if (!interviewState.draftUserAnswerByQ[qText]) {
          interviewState.draftUserAnswerByQ[qText] = saved.answerJapanese || "";
        }
        if (targetTab === "generate" && !interviewState.draftAiEditByQ[qText]) {
          interviewState.draftAiEditByQ[qText] = saved.answerJapanese || "";
          interviewState.draftAiViByQ[qText] = saved.answerVietnamese || "";
        }
      }
      renderQuestions();
      return;
    }

    if (event.target.closest("[data-cancel-edit-answer]")) {
      interviewState.editingQuestion = "";
      renderQuestions();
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
      const dynamicTarget = speakBtn.dataset.speakFromSelector
        ? studio.querySelector(speakBtn.dataset.speakFromSelector)?.value
        : speakBtn.dataset.speakJa;
      speakJapaneseText(dynamicTarget || speakBtn.dataset.speakJa);
      return;
    }

    const copyBtn = event.target.closest("[data-copy-ja]");
    if (copyBtn) {
      const dynamicTarget = copyBtn.dataset.copyFromSelector
        ? studio.querySelector(copyBtn.dataset.copyFromSelector)?.value
        : copyBtn.dataset.copyJa;
      navigator.clipboard?.writeText(dynamicTarget || copyBtn.dataset.copyJa || "")
        .then(() => toast("Đã sao chép câu tiếng Nhật.", "success"))
        .catch(() => toast("Không thể sao chép.", "error"));
      return;
    }

    const applyEvalBtn = event.target.closest("[data-apply-eval-ja]");
    if (applyEvalBtn && qText) {
      const evalData = interviewState.draftEvalByQ[qText];
      if (evalData?.naturalVersionJa) {
        interviewState.draftUserAnswerByQ[qText] = evalData.naturalVersionJa;
        const ta = studio.querySelector("[data-eval-form] [name='userAnswer']");
        if (ta) {
          ta.value = evalData.naturalVersionJa;
          ta.focus();
        }
        toast("Đã đưa bản sửa tự nhiên của AI vào ô câu trả lời. Bạn có thể sửa thêm rồi bấm Lưu!", "success", 3200);
      }
      return;
    }

    const saveUserBtn = event.target.closest("[data-save-user-answer]");
    if (saveUserBtn && qText) {
      const ta = studio.querySelector("[data-eval-form] [name='userAnswer']");
      const answerJa = (ta?.value || interviewState.draftUserAnswerByQ[qText] || "").trim();
      if (!answerJa) {
        toast("Hãy nhập câu trả lời tiếng Nhật trước khi lưu.", "error");
        ta?.focus();
        return;
      }
      const evalData = interviewState.draftEvalByQ[qText] || null;
      const savedExisting = getSavedAnswerFor(qText);
      const feedbackPayload = evalData ? {
        score: Number(evalData.score) || 0,
        strengths: evalData.strengths || "",
        improvements: evalData.improvements || "",
        keigoFeedback: evalData.keigoFeedback || "",
        naturalVersionJa: evalData.naturalVersionJa || "",
        naturalVersionReading: evalData.naturalVersionReading || "",
        naturalVersionVi: evalData.naturalVersionVi || ""
      } : (savedExisting?.feedback || null);
      saveInterviewAnswerToServer({
        question: qText,
        category: qCat,
        answerJapanese: answerJa,
        answerReading: evalData?.naturalVersionReading || savedExisting?.answerReading || "",
        answerVietnamese: evalData?.naturalVersionVi || savedExisting?.answerVietnamese || "",
        source: "USER",
        score: evalData ? (Number(evalData.score) || null) : (savedExisting?.lastScore ?? null),
        feedback: feedbackPayload
      }, saveUserBtn);
      return;
    }

    const saveAiBtn = event.target.closest("[data-save-ai-answer]");
    if (saveAiBtn && qText) {
      const jaInput = studio.querySelector("[data-ai-edit-ja]");
      const viInput = studio.querySelector("[data-ai-edit-vi]");
      const answerJa = (jaInput?.value || interviewState.draftAiEditByQ[qText] || "").trim();
      if (!answerJa) {
        toast("Câu trả lời tiếng Nhật đang trống, không thể lưu.", "error");
        jaInput?.focus();
        return;
      }
      const genData = interviewState.draftGenByQ[qText] || null;
      const wasEdited = Boolean(genData?.answerJapanese && answerJa !== genData.answerJapanese.trim());
      saveInterviewAnswerToServer({
        question: qText,
        category: qCat,
        answerJapanese: answerJa,
        answerReading: genData?.answerReading || "",
        answerVietnamese: (viInput?.value || interviewState.draftAiViByQ[qText] || genData?.answerVietnamese || "").trim(),
        source: wasEdited ? "AI_EDITED" : "AI_GENERATED",
        score: null,
        feedback: null
      }, saveAiBtn);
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

async function loadInterviewAiStatus(force = false) {
  if (!force && interviewState.aiStatusLoaded) return;
  try {
    const status = await api("/api/interview/ai-status");
    interviewState.aiStatusLoaded = true;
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
      await loadInterviewProgress(false);
    }
  } catch (error) {
    toast(error.message);
  }
}

function applyProgressPayload(progress, { rerenderStudio = true } = {}) {
  if (!progress || typeof progress !== "object") return;
  interviewState.progress = progress;
  interviewState.completedSet = new Set(progress.completedQuestions || []);
  interviewState.savedAnswers = progress.savedAnswers && typeof progress.savedAnswers === "object"
    ? progress.savedAnswers
    : {};
  interviewState.progressLoaded = true;
  renderCategoryChips();
  renderInterviewProgress();
  if (rerenderStudio) {
    renderQuestions();
  } else {
    renderQuestionListOnly();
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

async function loadInterviewProgress(force = false) {
  if (!state.authenticated) return;
  if (!force && interviewState.progressLoaded) return;
  try {
    const progress = await api("/api/interview/progress");
    applyProgressPayload(progress, { rerenderStudio: true });
  } catch {
    // Ignore when unauthenticated
  }
}

async function saveInterviewAnswerToServer(payload, triggerBtn = null) {
  if (!state.authenticated) return showAuth();
  await withButtonLoading(triggerBtn, "Đang lưu…", async () => {
    try {
      const res = await api("/api/interview/save-answer", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      interviewState.editingQuestion = "";
      delete interviewState.draftGenByQ[payload.question];
      delete interviewState.draftEvalByQ[payload.question];
      delete interviewState.draftUserAnswerByQ[payload.question];
      delete interviewState.draftAiEditByQ[payload.question];
      delete interviewState.draftAiViByQ[payload.question];

      if (res.progress) {
        applyProgressPayload(res.progress, { rerenderStudio: true });
      }
      if (Number(res.pointsEarned) > 0) {
        if (typeof res.pointsBalance === "number") {
          if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(res.pointsBalance);
          if ($("#home-points-balance")) $("#home-points-balance").textContent = String(res.pointsBalance);
        }
        window.markRewardsDirty?.();
        toast(`✓ Đã lưu câu trả lời! (+${res.pointsEarned} xu vào ví thưởng)`, "reward", 3600);
      } else {
        toast("✓ Đã lưu câu trả lời phỏng vấn của bạn!", "success", 2800);
      }
      window.refreshDashboardStats?.({ triggerCelebration: true });
    } catch (error) {
      toast(error.message || "Không lưu được câu trả lời.", "error");
    }
  });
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
      applyProgressPayload(progress, { rerenderStudio: true });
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

function renderQuestionListOnly() {
  const listPane = $("#question-grid");
  if (!listPane) return;
  const questions = filteredInterviewQuestions();
  if (!questions.length) {
    listPane.innerHTML = `<div class="no-results">Không tìm thấy câu hỏi phù hợp.</div>`;
    return;
  }
  if (interviewState.selectedIndex >= questions.length) {
    interviewState.selectedIndex = 0;
  }
  listPane.innerHTML = questions.map((question, index) => {
    const active = index === interviewState.selectedIndex;
    const isDone = interviewState.completedSet.has(question.japanese);
    const saved = getSavedAnswerFor(question.japanese);
    return `
      <button type="button" class="interview-list-item ${active ? "is-active" : ""} ${isDone ? "is-completed" : ""}" data-q-index="${index}" role="option" aria-selected="${active}">
        <div class="interview-item-top">
          <span class="category-tag">${escapeHtml(question.category)}</span>
          <span class="interview-item-badges">
            ${saved ? `<span class="interview-done-badge">💾 Đã lưu</span>` : (isDone ? `<span class="interview-done-badge">✓ Đã làm</span>` : "")}
            <span class="question-number">Q.${String(index + 1).padStart(2, "0")}</span>
          </span>
        </div>
        <strong lang="ja">${escapeHtml(question.japanese)}</strong>
        <small>${escapeHtml(question.vietnamese)}</small>
      </button>`;
  }).join("");
}

function buildGeneratedAnswerMarkup(qText, answer) {
  if (!answer) return "";
  const phrases = Array.isArray(answer.keyPhrases) ? answer.keyPhrases : [];
  const editableJa = interviewState.draftAiEditByQ[qText] ?? answer.answerJapanese ?? "";
  const editableVi = interviewState.draftAiViByQ[qText] ?? answer.answerVietnamese ?? "";

  return `
    ${answer.sampleExperience === "true" ? `<p class="answer-sample-note">Đây là tình huống giả định để tham khảo — bạn hãy sửa tay bên dưới cho khớp với trải nghiệm thật của mình trước khi lưu nhé.</p>` : ""}
    <div class="answer-toolbar">
      <span class="ai-provider-badge">${escapeHtml(answer.provider || "Cohere AI")}</span>
      <div class="answer-mini-actions">
        <button type="button" class="mini-action-btn" data-speak-ja="${escapeHtml(editableJa)}" data-speak-from-selector="[data-ai-edit-ja]">🔊 Nghe</button>
        <button type="button" class="mini-action-btn" data-copy-ja="${escapeHtml(editableJa)}" data-copy-from-selector="[data-ai-edit-ja]">📋 Copy</button>
      </div>
    </div>

    <div class="interview-ai-edit-box">
      <label class="interview-edit-label">
        <span>CÂU TRẢ LỜI TIẾNG NHẬT CỦA AI — <b>CÓ THỂ SỬA TAY TRỰC TIẾP TRƯỚC KHI LƯU</b></span>
        <textarea data-ai-edit-ja rows="5" maxlength="4000" lang="ja">${escapeHtml(editableJa)}</textarea>
      </label>
      <label class="interview-edit-label">
        <span>Ghi chú / Dịch nghĩa tiếng Việt (tuỳ chọn)</span>
        <textarea data-ai-edit-vi rows="2" maxlength="4000">${escapeHtml(editableVi)}</textarea>
      </label>
      <div class="interview-save-bar">
        <button type="button" class="button button-primary" data-save-ai-answer>💾 Lưu câu trả lời này</button>
        <small>Sau khi lưu, lần tới mở câu này bạn sẽ xem ngay câu trả lời đã lưu (và có thể cập nhật bất cứ lúc nào).</small>
      </div>
    </div>

    ${answer.answerReading ? `<p class="answer-reading" lang="ja"><strong>Cách đọc:</strong> ${escapeHtml(answer.answerReading)}</p>` : ""}
    ${(answer.reason || answer.handling || answer.story) ? `
      <div class="answer-breakdown">
        ${answer.reason ? `<p><strong>Nguyên nhân / lý do</strong>${escapeHtml(answer.reason)}</p>` : ""}
        ${answer.handling ? `<p><strong>Cách xử lý</strong>${escapeHtml(answer.handling)}</p>` : ""}
        ${answer.story ? `<p><strong>${answer.sampleExperience === "true" ? "Câu chuyện minh họa" : "Câu chuyện thực tế"}</strong>${escapeHtml(answer.story)}</p>` : ""}
      </div>` : ""}
    ${phrases.length ? `<div class="phrase-chip-list" style="margin-top:10px">${phrases.map((p) => `<div class="phrase-chip"><strong lang="ja">${escapeHtml(p.ja)}</strong><small lang="ja">${escapeHtml(p.reading || "")}</small><span>${escapeHtml(p.vi)}</span></div>`).join("")}</div>` : ""}
    ${answer.followUpQuestion ? `<div class="followup-box"><strong>Câu hỏi đào sâu có thể gặp:</strong><br><span lang="ja">${escapeHtml(answer.followUpQuestion)}</span></div>` : ""}`;
}

function buildEvaluationMarkup(res, level) {
  if (!res) return "";
  const score = Number(res.score) || 0;
  const naturalJa = res.naturalVersionJa || "";
  return `
    <div class="answer-toolbar">
      <span class="ai-provider-badge">${escapeHtml(res.provider || "Cohere AI")}</span>
      <div class="answer-mini-actions">
        ${naturalJa ? `<button type="button" class="mini-action-btn" data-speak-ja="${escapeHtml(naturalJa)}">🔊 Nghe bản sửa</button>` : ""}
        ${naturalJa ? `<button type="button" class="mini-action-btn" data-copy-ja="${escapeHtml(naturalJa)}">📋 Copy bản sửa</button>` : ""}
      </div>
    </div>
    <div class="eval-score-row">
      <div class="eval-score-badge">${score}</div>
      <div>
        <strong>Điểm đánh giá AI (thang 100)</strong>
        <div style="font-size:12px;color:var(--ink-secondary, #383c52)">Trình độ mục tiêu: JLPT ${escapeHtml(level || "N2")}</div>
      </div>
    </div>
    <div class="answer-breakdown">
      ${res.strengths ? `<p><strong>✓ Điểm làm tốt</strong>${escapeHtml(res.strengths)}</p>` : ""}
      ${res.improvements ? `<p><strong>⚠ Cần cải thiện</strong>${escapeHtml(res.improvements)}</p>` : ""}
      ${res.keigoFeedback ? `<p><strong>🎎 Nhận xét kính ngữ &amp; văn phong</strong>${escapeHtml(res.keigoFeedback)}</p>` : ""}
    </div>
    ${naturalJa ? `
      <div class="interview-natural-suggest">
        <span class="answer-label">BẢN GỢI Ý TỰ NHIÊN HƠN TỪ AI</span>
        <p class="answer-japanese" lang="ja">${escapeHtml(naturalJa)}</p>
        ${res.naturalVersionReading ? `<p class="answer-reading" lang="ja"><strong>Cách đọc:</strong> ${escapeHtml(res.naturalVersionReading)}</p>` : ""}
        ${res.naturalVersionVi ? `<p class="answer-translation"><strong>Dịch nghĩa:</strong> ${escapeHtml(res.naturalVersionVi)}</p>` : ""}
      </div>` : ""}
    <div class="interview-save-bar">
      ${naturalJa ? `<button type="button" class="button button-outline button-small" data-apply-eval-ja>✦ Chép bản sửa AI lên ô trả lời</button>` : ""}
      <button type="button" class="button button-primary" data-save-user-answer>💾 Lưu câu trả lời của tôi</button>
    </div>`;
}

function buildSavedAnswerViewMarkup(saved) {
  const fb = saved.feedback && typeof saved.feedback === "object" ? saved.feedback : null;
  const updatedStr = formatSavedTime(saved.updatedAt || saved.practicedAt);
  const score = saved.lastScore ?? (fb ? fb.score : null);
  return `
    <div class="interview-saved-card">
      <div class="interview-saved-head">
        <div class="interview-saved-badges">
          <span class="interview-saved-pill">✓ Câu trả lời đã lưu của bạn</span>
          <span class="interview-source-pill">${escapeHtml(sourceLabelVi(saved.answerSource))}</span>
          ${score != null ? `<span class="interview-score-pill">AI chấm: ${Number(score)}/100</span>` : ""}
        </div>
        ${updatedStr ? `<small class="interview-saved-time">Cập nhật: ${escapeHtml(updatedStr)}</small>` : ""}
      </div>

      <div class="answer-toolbar" style="margin-top:10px">
        <span class="answer-label" style="margin:0">CÂU TRẢ LỜI TIẾNG NHẬT CỦA BẠN</span>
        <div class="answer-mini-actions">
          <button type="button" class="mini-action-btn" data-speak-ja="${escapeHtml(saved.answerJapanese)}">🔊 Nghe</button>
          <button type="button" class="mini-action-btn" data-copy-ja="${escapeHtml(saved.answerJapanese)}">📋 Copy</button>
        </div>
      </div>

      <div class="interview-saved-body" lang="ja">${escapeHtml(saved.answerJapanese).replace(/\n/g, "<br>")}</div>

      ${saved.answerReading ? `<p class="answer-reading" lang="ja"><strong>Cách đọc:</strong> ${escapeHtml(saved.answerReading)}</p>` : ""}
      ${saved.answerVietnamese ? `<p class="answer-translation"><strong>Dịch nghĩa / Ghi chú:</strong> ${escapeHtml(saved.answerVietnamese)}</p>` : ""}

      ${fb && (fb.strengths || fb.improvements || fb.keigoFeedback) ? `
        <details class="interview-saved-feedback">
          <summary>📝 Xem nhận xét của AI (${score != null ? `${Number(score)}/100 điểm` : "Đã đánh giá"})</summary>
          <div class="answer-breakdown" style="margin-top:8px">
            ${fb.strengths ? `<p><strong>✓ Điểm tốt</strong>${escapeHtml(fb.strengths)}</p>` : ""}
            ${fb.improvements ? `<p><strong>⚠ Cần cải thiện</strong>${escapeHtml(fb.improvements)}</p>` : ""}
            ${fb.keigoFeedback ? `<p><strong>🎎 Kính ngữ &amp; văn phong</strong>${escapeHtml(fb.keigoFeedback)}</p>` : ""}
          </div>
        </details>` : ""}

      <div class="interview-saved-actions">
        <button type="button" class="button button-primary" data-start-edit-answer="evaluate">✏️ Cập nhật câu trả lời</button>
        <button type="button" class="button button-outline" data-start-edit-answer="generate">✦ Soạn bản khác với AI</button>
      </div>
    </div>`;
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

  renderQuestionListOnly();

  const activeQuestion = questions[interviewState.selectedIndex];
  const qText = activeQuestion.japanese;
  const saved = getSavedAnswerFor(qText);
  const isEditing = interviewState.editingQuestion === qText;
  const showSavedOnly = Boolean(saved && !isEditing);
  const isEval = interviewState.mode === "evaluate";
  const activeDone = interviewState.completedSet.has(qText);

  const draftUserVal = interviewState.draftUserAnswerByQ[qText] ?? (saved ? saved.answerJapanese : "");
  const draftExpVal = interviewState.draftExpByQ[qText] ?? "";
  const draftGen = interviewState.draftGenByQ[qText] || null;
  const draftEval = interviewState.draftEvalByQ[qText] || null;
  const currentLevel = $("#interview-ai-level")?.value || "N2";

  studio.innerHTML = `
    <article class="question-card interview-focus-card" data-question-text="${escapeHtml(qText)}" data-question-category="${escapeHtml(activeQuestion.category)}">
      <div class="question-card-top">
        <span class="category-tag">${escapeHtml(activeQuestion.category)}</span>
        <span class="question-number">Câu ${String(interviewState.selectedIndex + 1).padStart(2, "0")} / ${questions.length}</span>
      </div>
      <h2 class="interview-focus-ja" lang="ja">${escapeHtml(qText)}</h2>
      <p class="question-meaning">${escapeHtml(activeQuestion.vietnamese)}</p>

      <div class="interview-focus-actions">
        <button type="button" class="mini-action-btn" data-speak-ja="${escapeHtml(qText)}">🔊 Nghe câu hỏi</button>
        <button type="button" class="mini-action-btn" data-toggle-hint>${interviewState.hintOpen ? "Ẩn gợi ý ↑" : "💡 Xem gợi ý trả lời"}</button>
        <button type="button" class="mini-action-btn ${activeDone ? "is-done" : ""}" data-toggle-practiced="${escapeHtml(qText)}" data-question-category="${escapeHtml(activeQuestion.category)}">${activeDone ? "✓ Đã hoàn thành (+%)" : "○ Đánh dấu đã trả lời"}</button>
      </div>
      <div class="answer-hint" ${interviewState.hintOpen ? "" : "hidden"}>${escapeHtml(activeQuestion.tip)}</div>

      ${showSavedOnly ? buildSavedAnswerViewMarkup(saved) : `
        ${saved ? `
          <div class="interview-editing-banner">
            <span>✏️ Bạn đang cập nhật câu trả lời đã lưu cho câu hỏi này.</span>
            <button type="button" class="mini-action-btn" data-cancel-edit-answer>← Quay lại xem bản đã lưu</button>
          </div>` : ""}

        <div class="interview-mode-tabs">
          <button type="button" class="interview-mode-tab ${isEval ? "is-active" : ""}" data-interview-tab="evaluate">🎯 Tự trả lời → AI chấm &amp; Lưu</button>
          <button type="button" class="interview-mode-tab ${!isEval ? "is-active" : ""}" data-interview-tab="generate">✦ AI soạn mẫu → Sửa tay &amp; Lưu</button>
        </div>

        <form class="answer-generator" data-eval-form ${!isEval ? "hidden" : ""}>
          <label>Câu trả lời tiếng Nhật của bạn
            <textarea name="userAnswer" rows="5" maxlength="2500" required lang="ja" placeholder="Nhập câu trả lời tiếng Nhật của bạn — bấm AI chấm để nhận nhận xét, sau đó bấm Lưu...">${escapeHtml(draftUserVal)}</textarea>
          </label>
          <div class="interview-form-action-row">
            <button class="button button-primary" type="submit">🎯 Chấm điểm &amp; Nhận xét (AI)</button>
            <button class="button button-outline" type="button" data-save-user-answer>💾 Lưu câu trả lời</button>
          </div>
          <div class="generated-answer" data-eval-result ${draftEval ? "" : "hidden"}>${draftEval ? buildEvaluationMarkup(draftEval, currentLevel) : ""}</div>
        </form>

        <form class="answer-generator" data-answer-form ${isEval ? "hidden" : ""}>
          <label>Kinh nghiệm / ý chính của bạn (không bắt buộc)
            <textarea name="experience" rows="3" maxlength="2500" placeholder="Mô tả tình huống, vai trò, hành động và kết quả. Nếu để trống, AI sẽ soạn mẫu chuẩn để bạn tự sửa lại và lưu.">${escapeHtml(draftExpVal)}</textarea>
          </label>
          <button class="button button-primary button-full" type="submit">✦ Soạn câu trả lời với AI</button>
          <div class="generated-answer" data-answer-result ${draftGen ? "" : "hidden"}>${draftGen ? buildGeneratedAnswerMarkup(qText, draftGen) : ""}</div>
        </form>
      `}
    </article>`;
}

async function generateInterviewAnswer(event) {
  const formElement = event.target.closest("[data-answer-form]");
  if (!formElement) return;
  event.preventDefault();
  const card = formElement.closest(".question-card");
  const button = formElement.querySelector("button[type='submit']");
  const output = formElement.querySelector("[data-answer-result]");
  const qText = card.dataset.questionText || card.querySelector("h2")?.textContent || "";
  const qCat = card.dataset.questionCategory || card.querySelector(".category-tag")?.textContent || "";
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
          question: qText,
          category: qCat,
          experience,
          level,
          tone,
          model
        })
      });
      interviewState.draftGenByQ[qText] = answer;
      interviewState.draftAiEditByQ[qText] = answer.answerJapanese || "";
      interviewState.draftAiViByQ[qText] = answer.answerVietnamese || "";
      output.innerHTML = buildGeneratedAnswerMarkup(qText, answer);
      output.hidden = false;
      output.scrollIntoView({ behavior: "smooth", block: "nearest" });
      toast("✓ AI đã soạn xong! Bạn có thể sửa tay trực tiếp rồi bấm Lưu.", "success", 3600);
    } catch (error) {
      toast(error.message, "error", 4500);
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
  const qText = card.dataset.questionText || card.querySelector("h2")?.textContent || "";
  const qCat = card.dataset.questionCategory || card.querySelector(".category-tag")?.textContent || "";
  const userAnswer = new FormData(formElement).get("userAnswer").toString().trim();
  if (!userAnswer) return;

  const model = $("#interview-ai-model")?.value || "command-a-plus-05-2026";
  const level = $("#interview-ai-level")?.value || "N2";

  output.hidden = true;
  toast("Đang chấm điểm và phân tích câu trả lời của bạn…", "info", 0);

  await withButtonLoading(button, "Đang chấm điểm…", async () => {
    try {
      const res = await api("/api/interview/evaluate", {
        method: "POST",
        body: JSON.stringify({
          question: qText,
          category: qCat,
          userAnswer,
          level,
          model
        })
      });
      interviewState.draftEvalByQ[qText] = res;
      interviewState.draftUserAnswerByQ[qText] = userAnswer;
      output.innerHTML = buildEvaluationMarkup(res, level);
      output.hidden = false;
      output.scrollIntoView({ behavior: "smooth", block: "nearest" });
      toast(`✓ AI đã chấm xong: ${Number(res.score) || 0}/100 điểm! Bấm Lưu để lưu câu trả lời.`, "success", 3800);
    } catch (error) {
      toast(error.message, "error", 4500);
    }
  });
}
