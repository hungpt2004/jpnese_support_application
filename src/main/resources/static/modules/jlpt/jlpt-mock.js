/* =====================================================================
   KOTOBA JLPT MOCK EXAM MODULE (STUDY4 STYLE · N5–N1)
   - Authentic N5–N1 level structures (3 booklets N5/N4/N3 vs 2 combined N2/N1)
   - Exam sources inspired by PowerDrill (パワードリル) & 20日で合格
   - STUDY4 tools: Full vs Part practice (Goi / Bunpou / Dokkai / Choukai),
     4-color Text Highlighter, Per-Question Notes, Community Comments, Flagging,
     Choukai Dialogue Speech Player, 0–180 Scaled Grading & Review Mode
   ===================================================================== */
(function () {
  "use strict";

  const PART_LABELS = {
    goi: "文字・語彙 (GOI)",
    bunpou: "文法 (NGỮ PHÁP)",
    dokkai: "読解 (ĐỌC HIỂU)",
    choukai: "聴解 (NGHE HIỂU)"
  };

  const mockState = {
    loaded: false,
    levelStructures: {},
    bookSeriesCatalog: [],
    exams: [],
    recentAttempts: [],
    department: "PAST_EXAM", // "PAST_EXAM" | "BOOK_DRILL"
    bookSeriesFilter: "ALL",
    filterLevel: "ALL",
    phase: "lobby", // "lobby" | "config" | "runner"
    selectedExamSummary: null,
    cfgMode: "SECTION", // "SECTION" | "FULL"
    cfgParts: new Set(["goi", "bunpou", "dokkai", "choukai"]),
    cfgTimeLimit: "default",

    // Active / Review runner
    reviewMode: false,
    attemptId: null,
    examData: null,
    activePartFilter: "all",
    reviewQuestionFilter: "all", // "all" | "wrong" | "flagged" | "noted"
    answers: {}, // { qId: optionIndex }
    flags: new Set(),
    notes: {}, // { qId: text }
    highlights: {}, // { targetKey: [{ text, color }] }
    hlColor: "yellow",
    lastHlTargetKey: "",
    openNotes: new Set(),
    openComments: new Set(),
    openScripts: new Set(),
    commentsByThread: {}, // { questionId: [...] }
    submitting: false,

    // Timers & Speech
    timeLimitSec: 0,
    remainingSec: 0,
    elapsedSec: 0,
    timerId: null,
    speechRate: 1,
    speakingQId: "",
    speechAborted: false,

    // Result payload
    attemptResult: null,
    lastReward: null
  };

  let initialized = false;

  function rootEl() {
    return document.getElementById("view-jlpt-mock");
  }

  function escapeSafe(val) {
    if (typeof escapeHtml === "function") return escapeHtml(val);
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function levelBadgeClass(lv) {
    const k = String(lv || "N3").toLowerCase();
    return `jlpt-lv-badge is-${k}`;
  }

  function formatDurationMMSS(totalSec) {
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  }

  function stopRunnerTimersAndAudio() {
    if (mockState.timerId) {
      clearInterval(mockState.timerId);
      mockState.timerId = null;
    }
    stopChoukaiAudio();
  }

  function stopChoukaiAudio() {
    mockState.speechAborted = true;
    mockState.speakingQId = "";
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    document.querySelectorAll("[data-choukai-play]").forEach((btn) => {
      btn.textContent = "▶ Nghe hội thoại";
      btn.classList.remove("is-playing");
    });
  }

  function playChoukaiScript(questionId, scriptText) {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      toast("Trình duyệt của bạn chưa hỗ trợ Web Speech TTS.", "info");
      return;
    }
    if (mockState.speakingQId === questionId) {
      stopChoukaiAudio();
      return;
    }
    stopChoukaiAudio();
    mockState.speechAborted = false;
    mockState.speakingQId = questionId;

    const btn = document.querySelector(`[data-choukai-play="${CSS.escape(questionId)}"]`);
    if (btn) {
      btn.textContent = "⏹ Dừng phát";
      btn.classList.add("is-playing");
    }

    const lines = String(scriptText || "")
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    const voices = window.speechSynthesis.getVoices?.() || [];
    const jaVoice = voices.find((v) => String(v.lang || "").toLowerCase().startsWith("ja")) || null;
    let idx = 0;

    const speakNext = () => {
      if (mockState.speechAborted || mockState.speakingQId !== questionId) return;
      if (idx >= lines.length) {
        stopChoukaiAudio();
        return;
      }
      const rawLine = lines[idx++];
      const speakerMatch = rawLine.match(/^(男|女|司会|アナウンサー|店員|先生|学生)[：:](.*)$/);
      const speaker = speakerMatch ? speakerMatch[1] : "";
      const spokenText = speakerMatch ? speakerMatch[2].trim() : rawLine;
      if (!spokenText) {
        speakNext();
        return;
      }
      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.lang = "ja-JP";
      if (jaVoice) utter.voice = jaVoice;
      utter.rate = mockState.speechRate || 1;
      utter.pitch = speaker === "女" ? 1.15 : speaker === "男" ? 0.88 : 1.0;
      utter.onend = () => {
        if (!mockState.speechAborted) setTimeout(speakNext, 260);
      };
      utter.onerror = () => stopChoukaiAudio();
      window.speechSynthesis.speak(utter);
    };

    speakNext();
  }

  // Safely render Japanese passage / prompt HTML + user highlights without breaking <u> tags
  function renderHighlightedHtml(rawHtmlOrText, targetKey, allowBasicUnderline = false) {
    const raw = String(rawHtmlOrText || "");
    const uTokens = [];
    let safe = raw;
    if (allowBasicUnderline) {
      safe = safe.replace(/<u>([\s\S]*?)<\/u>/gi, (_, inner) => {
        const idx = uTokens.length;
        uTokens.push(escapeSafe(inner));
        return `@@U_TOKEN_${idx}@@`;
      });
    }
    safe = escapeSafe(safe);
    uTokens.forEach((innerEsc, idx) => {
      safe = safe.replace(`@@U_TOKEN_${idx}@@`, `<u>${innerEsc}</u>`);
    });

    const list = Array.isArray(mockState.highlights[targetKey]) ? mockState.highlights[targetKey] : [];
    for (const item of list) {
      const needle = escapeSafe(item.text || "").trim();
      const color = ["yellow", "green", "pink", "blue"].includes(item.color) ? item.color : "yellow";
      if (!needle || needle.length < 2) continue;
      // Avoid replacing inside existing <mark ...> attributes
      const escapedRegex = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?![^<]*>)${escapedRegex}`, "g");
      safe = safe.replace(re, `<mark class="jlpt-hl is-${color}">${needle}</mark>`);
    }
    return safe;
  }

  function applySelectionHighlight() {
    const sel = window.getSelection?.();
    const rawText = sel ? String(sel.toString() || "").trim() : "";
    if (!rawText || rawText.length < 2) {
      toast("Hãy quét bôi đen một đoạn chữ tiếng Nhật/Việt rồi bấm màu highlight.", "info", 2400);
      return;
    }
    if (rawText.length > 260) {
      toast("Đoạn bôi đen hơi dài (tối đa 260 ký tự mỗi highlight).", "info", 2400);
      return;
    }
    let anchorNode = sel.anchorNode;
    if (anchorNode && anchorNode.nodeType === 3) anchorNode = anchorNode.parentElement;
    const holder = anchorNode?.closest?.("[data-hl-target]");
    if (!holder) {
      toast("Chỉ hỗ trợ highlight bên trong đoạn văn, câu hỏi hoặc script nghe JLPT.", "info", 2400);
      return;
    }
    const targetKey = holder.dataset.hlTarget;
    mockState.lastHlTargetKey = targetKey;
    const existing = Array.isArray(mockState.highlights[targetKey]) ? mockState.highlights[targetKey] : [];
    const filtered = existing.filter((x) => x.text !== rawText);
    filtered.push({ text: rawText, color: mockState.hlColor || "yellow" });
    mockState.highlights[targetKey] = filtered;
    sel.removeAllRanges?.();
    window.kotobaSound?.play("note");
    renderRunnerWorkspace();
    if (mockState.reviewMode && mockState.attemptId) {
      saveStudyToolsToServer(true);
    }
  }

  function clearHighlightsOnTarget(targetKey) {
    if (!targetKey) {
      if (mockState.lastHlTargetKey && mockState.highlights[mockState.lastHlTargetKey]) {
        delete mockState.highlights[mockState.lastHlTargetKey];
        toast("Đã xóa highlight ở đoạn vừa chọn.", "info", 1800);
      } else {
        const count = Object.keys(mockState.highlights).length;
        if (!count) {
          toast("Chưa có highlight nào để xóa.", "info", 1800);
          return;
        }
        mockState.highlights = {};
        toast("Đã xóa toàn bộ highlight trong bài làm này.", "info", 1800);
      }
    } else {
      delete mockState.highlights[targetKey];
    }
    renderRunnerWorkspace();
    if (mockState.reviewMode && mockState.attemptId) {
      saveStudyToolsToServer(true);
    }
  }

  function setPhase(phase) {
    mockState.phase = phase;
    const lobby = document.getElementById("jlpt-lobby-panel");
    const cfg = document.getElementById("jlpt-config-panel");
    const runner = document.getElementById("jlpt-runner-panel");
    if (lobby) lobby.hidden = phase !== "lobby";
    if (cfg) cfg.hidden = phase !== "config";
    if (runner) runner.hidden = phase !== "runner";
    if (phase !== "runner") stopRunnerTimersAndAudio();
  }

  function renderStructureCard() {
    const card = document.getElementById("jlpt-structure-card");
    if (!card) return;
    const activeLv = mockState.filterLevel === "ALL" ? "N3" : mockState.filterLevel;
    const st = mockState.levelStructures[activeLv];
    if (!st) {
      card.innerHTML = "";
      return;
    }
    const booklets = Array.isArray(st.booklets) ? st.booklets : [];
    const modeLabel = st.bookletMode === "COMBINED_2"
      ? "Cấu trúc GỘP 2 CA (N2 / N1)"
      : "Cấu trúc TÁCH 3 CA (N5 / N4 / N3)";
    card.innerHTML = `
      <div class="jlpt-struct-head">
        <h3>📋 ${escapeSafe(st.label || `JLPT ${activeLv}`)} — Tổng thời gian chuẩn: ${escapeSafe(st.totalMinutes)} phút</h3>
        <span class="jlpt-struct-pill">${escapeSafe(modeLabel)} · Đỗ ≥ ${escapeSafe(st.passTotalScore)}/${escapeSafe(st.maxScore)}</span>
      </div>
      <p class="jlpt-struct-summary">${escapeSafe(st.summary || "")}</p>
      <div class="jlpt-booklets-row">
        ${booklets.map((b, idx) => `
          <div class="jlpt-booklet-item">
            <strong>Ca ${idx + 1}: ${escapeSafe(b.name)}</strong>
            <small>${escapeSafe(b.viName)}</small>
            <span class="jlpt-booklet-time">⏱ ${escapeSafe(b.minutes)} phút · Phần: ${escapeSafe((b.parts || []).map((p) => p.toUpperCase()).join(" + "))}</span>
          </div>
        `).join("")}
      </div>
    `;
  }

  function renderBookSeriesGrid() {
    const row = document.getElementById("jlpt-book-series-grid");
    if (!row) return;
    row.hidden = mockState.department !== "BOOK_DRILL";
    if (row.hidden) return;
    const series = mockState.bookSeriesCatalog || [];
    row.innerHTML = [
      `<button type="button" class="jlpt-book-series-card ${mockState.bookSeriesFilter === "ALL" ? "is-active" : ""}" data-jlpt-series="ALL">
        <strong>📚 Tất cả đầu sách</strong>
        <small>Hiển thị toàn bộ bài luyện sách đã nạp</small>
      </button>`,
      ...series.map((s) => {
        const isWaiting = s.status === "WAITING_DATA";
        const badge = isWaiting
          ? `<span class="jlpt-series-pill is-waiting">⏳ Chờ dữ liệu</span>`
          : `<span class="jlpt-series-pill is-ready">✓ ${s.setCount} bộ · ${s.questionCount} câu</span>`;
        return `
          <button type="button" class="jlpt-book-series-card ${mockState.bookSeriesFilter === s.key ? "is-active" : ""} ${isWaiting ? "is-waiting" : ""}" data-jlpt-series="${escapeSafe(s.key)}">
            <div class="jlpt-series-top"><strong>${escapeSafe(s.title)}</strong>${badge}</div>
            <small>${escapeSafe(s.subtitle)}</small>
          </button>
        `;
      })
    ].join("");
  }

  function renderLobby() {
    setPhase("lobby");

    document.querySelectorAll("[data-jlpt-dept]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.jlptDept === mockState.department);
    });

    const structCard = document.getElementById("jlpt-structure-card");
    if (structCard) structCard.hidden = mockState.department !== "PAST_EXAM";
    if (mockState.department === "PAST_EXAM") renderStructureCard();
    renderBookSeriesGrid();

    document.querySelectorAll("[data-jlpt-level]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.jlptLevel === mockState.filterLevel);
    });

    const grid = document.getElementById("jlpt-exam-grid");
    if (grid) {
      const visible = mockState.exams.filter((ex) => {
        const cat = (ex.category || "PAST_EXAM").toUpperCase();
        if (cat !== mockState.department) return false;
        if (mockState.filterLevel !== "ALL" && ex.level !== mockState.filterLevel) return false;
        if (mockState.department === "BOOK_DRILL" && mockState.bookSeriesFilter !== "ALL") {
          return ex.bookSeries === mockState.bookSeriesFilter;
        }
        return true;
      });
      if (!visible.length) {
        const selectedSeries = (mockState.bookSeriesCatalog || []).find((s) => s.key === mockState.bookSeriesFilter);
        const emptyMsg = mockState.department === "BOOK_DRILL" && selectedSeries?.status === "WAITING_DATA"
          ? `Bộ sách "${escapeSafe(selectedSeries.title)}" đang chờ bạn gửi file để nạp vào hệ thống.`
          : `Chưa có đề thi cho bộ lọc hiện tại (${escapeSafe(mockState.filterLevel)}).`;
        grid.innerHTML = `<div class="no-results">${emptyMsg}</div>`;
      } else {
        grid.innerHTML = visible.map((ex) => {
          const bestText = ex.bestScore != null ? `Điểm cao nhất: <b>${ex.bestScore}/180</b>` : "Chưa làm lần nào";
          return `
            <article class="jlpt-exam-card">
              <div>
                <div class="jlpt-exam-card-top">
                  <span class="${levelBadgeClass(ex.level)}">${escapeSafe(ex.level)}</span>
                  <span class="jlpt-book-badge">📘 ${escapeSafe(ex.bookSource)}</span>
                </div>
                <h3>${escapeSafe(ex.title)}</h3>
                <p class="jlpt-exam-desc">${escapeSafe(ex.description)}</p>
              </div>
              <div class="jlpt-exam-card-foot">
                <div class="jlpt-exam-meta">
                  <span>⏱ ${escapeSafe(ex.defaultMinutes)} phút · ${escapeSafe(ex.questionCount)} câu</span>
                  <span>${bestText} · 💬 ${ex.commentCount || 0}</span>
                </div>
                <button type="button" class="button button-primary button-small" data-jlpt-open-exam="${escapeSafe(ex.id)}">▶ Luyện đề</button>
              </div>
            </article>
          `;
        }).join("");
      }
    }

    const histCard = document.getElementById("jlpt-history-card");
    const histList = document.getElementById("jlpt-history-list");
    if (histCard && histList) {
      if (!mockState.recentAttempts.length) {
        histCard.hidden = true;
      } else {
        histCard.hidden = false;
        histList.innerHTML = mockState.recentAttempts.map((a) => {
          const exam = mockState.exams.find((x) => x.id === a.examId);
          const title = exam ? exam.title : a.examId;
          const partsLabel = a.practiceMode === "FULL" ? "FULL ĐỀ" : (a.selectedParts || []).map((p) => p.toUpperCase()).join("+");
          return `
            <button type="button" class="jlpt-history-row" data-jlpt-open-attempt="${a.id}">
              <div>
                <span class="${levelBadgeClass(a.jlptLevel)}">${escapeSafe(a.jlptLevel)}</span>
                <strong style="margin-left:8px">${escapeSafe(title)}</strong>
                <small style="margin-left:8px;color:var(--muted, #6b7280)">[${escapeSafe(partsLabel)}]</small>
              </div>
              <div style="display:flex;align-items:center;gap:10px">
                <span>Đúng <b>${a.correctCount}/${a.totalCount}</b></span>
                <span class="jlpt-pass-pill ${a.passed ? "is-pass" : "is-fail"}">${a.scaledScore}/180 · ${a.passed ? "Đạt" : "Cần ôn"}</span>
                <span style="font-size:12px;color:var(--jp-ai, #1d4ed8);font-weight:700">Xem chi tiết →</span>
              </div>
            </button>
          `;
        }).join("");
      }
    }
  }

  function openExamConfig(examId) {
    const ex = mockState.exams.find((x) => x.id === examId);
    if (!ex) return;
    mockState.selectedExamSummary = ex;
    mockState.cfgMode = "SECTION";
    mockState.cfgParts = new Set(["goi", "bunpou", "dokkai", "choukai"]);
    mockState.cfgTimeLimit = "default";
    setPhase("config");

    document.getElementById("jlpt-config-book-pill").textContent = `📘 ${ex.bookSource}`;
    const lvEl = document.getElementById("jlpt-config-lv");
    lvEl.textContent = ex.level;
    lvEl.className = levelBadgeClass(ex.level);
    document.getElementById("jlpt-config-title").textContent = ex.title;
    document.getElementById("jlpt-config-desc").textContent = ex.description;

    const st = ex.levelStructure || mockState.levelStructures[ex.level];
    const bp = document.getElementById("jlpt-config-blueprint");
    if (bp && st) {
      bp.innerHTML = `<div class="jlpt-struct-summary" style="margin:0 0 8px"><b>Cấu trúc ${escapeSafe(ex.level)}:</b> ${escapeSafe(st.summary || "")}</div>`;
    }

    const pc = ex.partCounts || {};
    ["goi", "bunpou", "dokkai", "choukai"].forEach((p) => {
      const cntEl = document.getElementById(`jlpt-part-cnt-${p}`);
      if (cntEl) cntEl.textContent = `${pc[p] || 0} câu`;
      const cb = document.querySelector(`#jlpt-parts-checkboxes input[value="${p}"]`);
      if (cb) {
        const hasPart = (pc[p] || 0) > 0;
        const wrap = cb.closest(".jlpt-part-check");
        if (wrap) wrap.hidden = !hasPart;
        cb.disabled = !hasPart;
        cb.checked = hasPart;
        if (!hasPart) mockState.cfgParts.delete(p);
      }
    });

    document.getElementById("jlpt-time-limit-select").value = "default";
    syncConfigModeUi();
  }

  function syncConfigModeUi() {
    document.querySelectorAll("[data-jlpt-cfg-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.jlptCfgMode === mockState.cfgMode);
    });
    const secBox = document.getElementById("jlpt-cfg-section-box");
    const fullBox = document.getElementById("jlpt-cfg-full-box");
    if (secBox) secBox.hidden = mockState.cfgMode !== "SECTION";
    if (fullBox) fullBox.hidden = mockState.cfgMode !== "FULL";
    const ex = mockState.selectedExamSummary;
    const notice = document.getElementById("jlpt-full-notice-text");
    if (notice && ex) {
      notice.textContent = `Thi toàn bộ ${ex.questionCount} câu của đề ${ex.level} (${ex.defaultMinutes} phút chuẩn kỳ thi JLPT). Điểm tính theo thang 0–180 và kiểm tra ngưỡng điểm liệt từng phần.`;
    }
  }

  function computeConfiguredMinutes(exam) {
    if (mockState.cfgMode === "FULL") {
      return Number(exam.defaultMinutes) || 90;
    }
    const val = document.getElementById("jlpt-time-limit-select")?.value || "default";
    if (val !== "default") return Math.max(0, Number(val) || 0);
    // Estimate realistic time per selected part
    const ratio = Math.max(1, mockState.cfgParts.size) / 4;
    return Math.max(15, Math.round((Number(exam.defaultMinutes) || 90) * ratio));
  }

  async function startConfiguredExam() {
    const summary = mockState.selectedExamSummary;
    if (!summary) return;
    const parts = mockState.cfgMode === "FULL"
      ? ["goi", "bunpou", "dokkai", "choukai"]
      : [...mockState.cfgParts];
    if (!parts.length) {
      toast("Vui lòng chọn ít nhất 1 phần thi (GOI, NGỮ PHÁP, ĐỌC HIỂU hoặc NGHE HIỂU).", "error");
      return;
    }

    const minutes = computeConfiguredMinutes(summary);
    const startBtn = document.getElementById("jlpt-start-exam-btn");
    if (startBtn) startBtn.disabled = true;

    try {
      const data = await api(`/api/jlpt-mock/exams/${encodeURIComponent(summary.id)}?parts=${encodeURIComponent(parts.join(","))}`);
      mockState.reviewMode = false;
      mockState.attemptId = null;
      mockState.examData = data;
      mockState.activePartFilter = "all";
      mockState.reviewQuestionFilter = "all";
      mockState.answers = {};
      mockState.flags = new Set();
      mockState.notes = Object.assign({}, data.savedNotes || {});
      mockState.highlights = Object.assign({}, data.savedHighlights || {});
      mockState.openNotes = new Set();
      mockState.openComments = new Set();
      mockState.openScripts = new Set();
      mockState.commentsByThread = {};
      mockState.attemptResult = null;
      mockState.lastReward = null;
      mockState.timeLimitSec = minutes * 60;
      mockState.remainingSec = minutes * 60;
      mockState.elapsedSec = 0;

      setPhase("runner");
      startExamCountdown();
      renderRunnerWorkspace();
      loadExamComments("__EXAM__");
    } catch (err) {
      toast(err.message || "Không thể tải đề thi.", "error");
    } finally {
      if (startBtn) startBtn.disabled = false;
    }
  }

  function startExamCountdown() {
    stopRunnerTimersAndAudio();
    updateTimerDisplay();
    mockState.timerId = setInterval(() => {
      if (mockState.phase !== "runner" || mockState.reviewMode) {
        clearInterval(mockState.timerId);
        mockState.timerId = null;
        return;
      }
      mockState.elapsedSec++;
      if (mockState.timeLimitSec > 0) {
        mockState.remainingSec = Math.max(0, mockState.remainingSec - 1);
        updateTimerDisplay();
        if (mockState.remainingSec === 0) {
          clearInterval(mockState.timerId);
          mockState.timerId = null;
          toast("⏱ Hết giờ! Hệ thống tự động nộp bài và chấm điểm.", "info");
          submitCurrentExam(true);
        }
      } else {
        updateTimerDisplay();
      }
    }, 1000);
  }

  function updateTimerDisplay() {
    const pill = document.getElementById("jlpt-timer-pill");
    if (!pill) return;
    if (mockState.reviewMode) {
      const spent = mockState.attemptResult?.timeSpentSeconds || mockState.elapsedSec;
      pill.textContent = `✓ Thời gian làm: ${formatDurationMMSS(spent)}`;
      pill.classList.remove("is-warning");
      return;
    }
    if (mockState.timeLimitSec > 0) {
      pill.textContent = `⏱ ${formatDurationMMSS(mockState.remainingSec)}`;
      pill.classList.toggle("is-warning", mockState.remainingSec <= 120);
    } else {
      pill.textContent = `⏱ Đã làm: ${formatDurationMMSS(mockState.elapsedSec)}`;
      pill.classList.remove("is-warning");
    }
  }

  function renderRunnerWorkspace() {
    const data = mockState.examData;
    if (!data) return;

    const lvEl = document.getElementById("jlpt-runner-lv");
    lvEl.textContent = data.level;
    lvEl.className = levelBadgeClass(data.level);
    document.getElementById("jlpt-runner-title").textContent = data.title || data.examTitle || "Đề thi JLPT";
    const modeTag = document.getElementById("jlpt-runner-mode-tag");
    if (modeTag) {
      const modeName = mockState.reviewMode ? "CHẾ ĐỘ XEM LẠI & GIẢI THÍCH" : (data.practiceMode === "FULL" ? "FULL ĐỀ CHUẨN JLPT" : "LUYỆN TỪNG PHẦN (STUDY4)");
      modeTag.textContent = `${data.bookSource || ""} · ${modeName}`;
    }

    const submitBtn = document.getElementById("jlpt-submit-btn");
    const saveToolsBtn = document.getElementById("jlpt-save-tools-btn");
    const reviewFilters = document.getElementById("jlpt-review-filters");
    if (submitBtn) submitBtn.hidden = mockState.reviewMode;
    if (saveToolsBtn) saveToolsBtn.hidden = !mockState.reviewMode;
    if (reviewFilters) reviewFilters.hidden = !mockState.reviewMode;

    updateTimerDisplay();
    renderResultBanner();
    renderPartTabs();
    renderQuestionsAndPassages();
    renderPalette();
  }

  function renderResultBanner() {
    const banner = document.getElementById("jlpt-result-banner");
    if (!banner) return;
    if (!mockState.reviewMode || !mockState.attemptResult) {
      banner.hidden = true;
      banner.innerHTML = "";
      return;
    }
    const r = mockState.attemptResult;
    const pts = Number(mockState.lastReward?.pointsEarned ?? r.pointsEarned ?? 0);
    const sections = Array.isArray(r.sectionScores) ? r.sectionScores : [];
    banner.hidden = false;
    banner.innerHTML = `
      <div class="jlpt-result-top">
        <div>
          <span class="jlpt-pass-pill ${r.passed ? "is-pass" : "is-fail"}">${r.passed ? "🎉 ĐẠT CHUẨN JLPT (合格)" : "📚 CHƯA ĐẠT CHUẨN — CẦN ÔN THÊM"}</span>
          <div style="margin-top:6px;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap">
            <span class="jlpt-score-big">${r.scaledScore} / 180 điểm</span>
            <span>Đúng <b>${r.correctCount}/${r.totalCount}</b> câu · Thời gian: <b>${formatDurationMMSS(r.timeSpentSeconds)}</b></span>
            ${pts > 0 ? `<span class="trans-reward-chip">🪙 +${pts} xu XP</span>` : ""}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="button button-outline button-small" id="jlpt-retake-same">↻ Làm lại đề này</button>
        </div>
      </div>
      <div class="jlpt-section-bars">
        ${sections.filter((s) => s.active).map((s) => `
          <div class="jlpt-sec-bar-card">
            <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px">
              <strong>${escapeSafe(s.label)}</strong>
              <b>${s.scaled}/${s.maxScore}</b>
            </div>
            <div style="font-size:12px;color:${s.scaled >= s.passMin ? "var(--ok, #15803d)" : "var(--err, #b91c1c)"}">
              Đúng ${s.correct}/${s.total} câu · Điểm liệt ≥ ${s.passMin}/${s.maxScore} (${s.scaled >= s.passMin ? "Đạt phần" : "Dưới điểm liệt"})
            </div>
          </div>
        `).join("")}
      </div>
    `;
  }

  function renderPartTabs() {
    const tabsEl = document.getElementById("jlpt-part-tabs");
    if (!tabsEl || !mockState.examData) return;
    const questions = mockState.examData.questions || [];
    const presentParts = ["goi", "bunpou", "dokkai", "choukai"].filter((p) =>
      questions.some((q) => q.part === p)
    );
    const tabs = [
      { key: "all", label: `Tất cả (${questions.length})` },
      ...presentParts.map((p) => ({
        key: p,
        label: `${PART_LABELS[p] || p.toUpperCase()} (${questions.filter((q) => q.part === p).length})`
      }))
    ];
    tabsEl.innerHTML = tabs.map((t) => `
      <button type="button" class="jlpt-part-tab ${mockState.activePartFilter === t.key ? "is-active" : ""}" data-jlpt-part-tab="${escapeSafe(t.key)}">
        ${escapeSafe(t.label)}
      </button>
    `).join("");
  }

  function filteredQuestionsList() {
    const all = mockState.examData?.questions || [];
    return all.filter((q) => {
      if (mockState.activePartFilter !== "all" && q.part !== mockState.activePartFilter) return false;
      if (mockState.reviewMode) {
        if (mockState.reviewQuestionFilter === "wrong" && q.isCorrect) return false;
        if (mockState.reviewQuestionFilter === "flagged" && !mockState.flags.has(q.id)) return false;
        if (mockState.reviewQuestionFilter === "noted" && !(mockState.notes[q.id] || "").trim()) return false;
      }
      return true;
    });
  }

  function renderQuestionsAndPassages() {
    const stack = document.getElementById("jlpt-questions-stack");
    if (!stack || !mockState.examData) return;

    const list = filteredQuestionsList();
    if (!list.length) {
      stack.innerHTML = `<div class="no-results">Không có câu hỏi nào khớp với bộ lọc hiện tại.</div>`;
      return;
    }

    const passagesById = Object.fromEntries((mockState.examData.passages || []).map((p) => [p.id, p]));
    const renderedPassages = new Set();
    const chunks = [];

    for (const q of list) {
      if (q.passageId && passagesById[q.passageId] && !renderedPassages.has(q.passageId)) {
        renderedPassages.add(q.passageId);
        const p = passagesById[q.passageId];
        const hlKey = `passage:${p.id}`;
        const hasHl = (mockState.highlights[hlKey] || []).length > 0;
        chunks.push(`
          <div class="jlpt-passage-card">
            <div class="jlpt-passage-card-head">
              <div>
                <span class="jlpt-q-mondai">${escapeSafe(p.mondai || "Đoạn văn")}</span>
                <strong style="margin-left:8px">${escapeSafe(p.title || "")}</strong>
              </div>
              ${hasHl ? `<button type="button" class="jlpt-q-tool-btn" data-clear-hl-target="${escapeSafe(hlKey)}">🧹 Xóa highlight đoạn</button>` : ""}
            </div>
            <div class="jlpt-passage-body jlpt-highlightable" lang="ja" data-hl-target="${escapeSafe(hlKey)}">${renderHighlightedHtml(p.body, hlKey, false)}</div>
          </div>
        `);
      }

      const qId = q.id;
      const selectedIdx = mockState.reviewMode ? q.selectedIndex : mockState.answers[qId];
      const hasNote = Boolean((mockState.notes[qId] || "").trim());
      const isFlagged = mockState.flags.has(qId);
      const isNoteOpen = mockState.openNotes.has(qId);
      const isCommentOpen = mockState.openComments.has(qId);
      const isScriptOpen = mockState.openScripts.has(qId);
      const promptHlKey = `prompt:${qId}`;
      const scriptHlKey = `script:${qId}`;

      let cardStateClass = "";
      if (mockState.reviewMode) {
        cardStateClass = q.isCorrect ? "is-correct" : "is-wrong";
      }

      const starHtml = Array.isArray(q.starSlots) && q.starSlots.length
        ? `<div class="jlpt-star-slots" lang="ja">${q.starSlots.map((s) => `<span>${escapeSafe(s)}</span>`).join("")}</div>`
        : "";

      const audioHtml = q.audioScript ? `
        <div class="jlpt-audio-box">
          <div class="jlpt-audio-controls">
            <button type="button" class="button button-primary button-small" data-choukai-play="${escapeSafe(qId)}">${mockState.speakingQId === qId ? "⏹ Dừng phát" : "▶ Nghe hội thoại"}</button>
            <label style="font-size:12px;font-weight:700">Tốc độ:
              <select class="deck-filter" data-choukai-rate style="padding:3px 7px;font-size:12px">
                <option value="0.85" ${mockState.speechRate === 0.85 ? "selected" : ""}>0.85×</option>
                <option value="1" ${mockState.speechRate === 1 ? "selected" : ""}>1.0×</option>
                <option value="1.15" ${mockState.speechRate === 1.15 ? "selected" : ""}>1.15×</option>
              </select>
            </label>
            ${mockState.reviewMode
              ? `<button type="button" class="jlpt-q-tool-btn ${isScriptOpen ? "is-active" : ""}" data-toggle-script="${escapeSafe(qId)}">📜 ${isScriptOpen ? "Ẩn Script" : "Xem Script nghe"}</button>`
              : `<span style="font-size:12px;color:var(--jp-ai, #1e40af)">🔒 Script sẽ mở khóa sau khi nộp bài</span>`}
          </div>
          ${mockState.reviewMode && isScriptOpen
            ? `<div class="jlpt-audio-script jlpt-highlightable" lang="ja" data-hl-target="${escapeSafe(scriptHlKey)}">${renderHighlightedHtml(q.audioScript, scriptHlKey, false)}</div>`
            : ""}
        </div>
      ` : "";

      const optionsHtml = (q.options || []).map((opt, idx) => {
        const isSel = selectedIdx === idx;
        let cls = "jlpt-option-btn";
        if (mockState.reviewMode) {
          if (idx === q.correctIndex) cls += " is-correct";
          else if (isSel && idx !== q.correctIndex) cls += " is-wrong";
        } else if (isSel) {
          cls += " is-selected";
        }
        return `
          <button type="button" class="${cls}" data-pick-q="${escapeSafe(qId)}" data-pick-idx="${idx}" ${mockState.reviewMode ? "disabled" : ""}>
            <span class="jlpt-opt-num">${idx + 1}</span>
            <span lang="ja">${escapeSafe(opt)}</span>
          </button>
        `;
      }).join("");

      const expHtml = mockState.reviewMode && q.explanation
        ? renderQuestionExplanation(q)
        : "";

      const noteDrawer = isNoteOpen ? `
        <div class="jlpt-note-drawer">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <strong style="font-size:12.5px">📝 Ghi chú cá nhân câu ${q.number}</strong>
            ${mockState.reviewMode ? `<button type="button" class="button button-outline button-small" data-save-note-now>💾 Lưu ngay</button>` : `<small style="color:var(--muted, #6b7280)">Tự động lưu khi nộp bài</small>`}
          </div>
          <textarea data-note-input="${escapeSafe(qId)}" maxlength="1200" placeholder="Ghi chú công thức ngữ pháp, từ vựng bẫy hoặc lý do sai...">${escapeSafe(mockState.notes[qId] || "")}</textarea>
        </div>
      ` : "";

      const qComments = mockState.commentsByThread[qId] || [];
      const commentDrawer = isCommentOpen ? `
        <div class="jlpt-comment-drawer">
          <strong style="font-size:12.5px">💬 Thảo luận câu ${q.number}</strong>
          <form class="jlpt-comment-form" data-q-comment-form="${escapeSafe(qId)}">
            <input type="text" maxlength="1000" placeholder="Hỏi cách dịch hoặc bẫy của câu này...">
            <button type="submit" class="button button-primary button-small">Gửi</button>
          </form>
          <div class="jlpt-comment-list">
            ${qComments.length ? qComments.map(renderCommentItem).join("") : `<small style="color:var(--muted, #6b7280)">Chưa có bình luận nào cho câu này.</small>`}
          </div>
        </div>
      ` : "";

      chunks.push(`
        <article class="jlpt-q-card ${cardStateClass}" id="jlpt-q-card-${escapeSafe(qId)}">
          <div class="jlpt-q-head">
            <div class="jlpt-q-badge-row">
              <span class="jlpt-q-num">Câu ${q.number}</span>
              <span class="jlpt-q-mondai">${escapeSafe(q.mondai || PART_LABELS[q.part] || q.part)}</span>
            </div>
            <div class="jlpt-q-actions">
              <button type="button" class="jlpt-q-tool-btn ${isFlagged ? "is-active" : ""}" data-toggle-flag="${escapeSafe(qId)}">⚑ ${isFlagged ? "Đã cắm cờ" : "Cắm cờ"}</button>
              <button type="button" class="jlpt-q-tool-btn ${hasNote || isNoteOpen ? "is-active" : ""}" data-toggle-note="${escapeSafe(qId)}">📝 Note${hasNote ? " ●" : ""}</button>
              <button type="button" class="jlpt-q-tool-btn ${isCommentOpen ? "is-active" : ""}" data-toggle-comment="${escapeSafe(qId)}">💬 Hỏi đáp</button>
            </div>
          </div>
          ${audioHtml}
          <div class="jlpt-q-prompt jlpt-highlightable" lang="ja" data-hl-target="${escapeSafe(promptHlKey)}">${renderHighlightedHtml(q.prompt, promptHlKey, true)}</div>
          ${starHtml}
          <div class="jlpt-options-list">${optionsHtml}</div>
          ${expHtml}
          ${noteDrawer}
          ${commentDrawer}
        </article>
      `);
    }

    stack.innerHTML = chunks.join("");
  }

  function renderQuestionExplanation(q) {
    const exp = q.explanation;
    const ansNum = Number(q.correctIndex) + 1;
    const ansText = Array.isArray(q.options) && q.options[q.correctIndex] != null
      ? q.options[q.correctIndex]
      : "";
    if (!exp || typeof exp === "string") {
      return `
        <div class="jlpt-q-explanation">
          <div class="jlpt-exp-row"><strong class="jlpt-exp-key">Đáp án đúng:</strong> <span>${ansNum} - <span lang="ja">${escapeSafe(ansText)}</span></span></div>
          <div class="jlpt-exp-row"><strong class="jlpt-exp-key">Giải thích:</strong> <span>${escapeSafe(exp || "")}</span></div>
        </div>
      `;
    }
    const focusLabel = exp.focusLabel || "Từ vựng";
    const refs = Array.isArray(exp.optionsDetail) ? exp.optionsDetail : [];
    return `
      <div class="jlpt-q-explanation">
        <div class="jlpt-exp-row"><strong class="jlpt-exp-key">Đáp án đúng:</strong> <span lang="ja">${ansNum} - ${escapeSafe(ansText)}</span></div>
        ${exp.focusTerm ? `<div class="jlpt-exp-row"><strong class="jlpt-exp-key">${escapeSafe(focusLabel)}:</strong> <span lang="ja">${escapeSafe(exp.focusTerm)}</span></div>` : ""}
        ${exp.sentenceTranslation ? `<div class="jlpt-exp-row"><strong class="jlpt-exp-key">Dịch câu:</strong> <span>${escapeSafe(exp.sentenceTranslation)}</span></div>` : ""}
        ${refs.length ? `
          <div class="jlpt-exp-ref-wrap">
            <strong class="jlpt-exp-key">Tham khảo:</strong>
            <ul class="jlpt-exp-ref-list">
              ${refs.map((item) => `<li lang="ja">${escapeSafe(item)}</li>`).join("")}
            </ul>
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderCommentItem(c) {
    const canDelete = state.user && Number(state.user.id) === Number(c.userId);
    const when = c.createdAt ? new Date(c.createdAt).toLocaleString("vi-VN") : "";
    return `
      <div class="jlpt-comment-item">
        <div class="jlpt-comment-meta">
          <span><b>${escapeSafe(c.authorName || "Học viên")}</b> · ${escapeSafe(when)}</span>
          ${canDelete ? `<button type="button" class="jlpt-q-tool-btn" data-delete-jlpt-comment="${c.id}">Xóa</button>` : ""}
        </div>
        <div style="font-size:13.5px;color:var(--ink, #111827)">${escapeSafe(c.content)}</div>
      </div>
    `;
  }

  function renderPalette() {
    const grid = document.getElementById("jlpt-palette-grid");
    const prog = document.getElementById("jlpt-palette-progress");
    const all = mockState.examData?.questions || [];
    const answeredCount = mockState.reviewMode
      ? all.filter((q) => q.selectedIndex != null).length
      : Object.keys(mockState.answers).length;
    if (prog) prog.textContent = `${answeredCount}/${all.length}`;
    if (!grid) return;

    grid.innerHTML = all.map((q) => {
      let cls = "jlpt-pal-btn";
      if (mockState.reviewMode) {
        cls += q.isCorrect ? " is-correct" : " is-wrong";
      } else if (mockState.answers[q.id] != null) {
        cls += " is-answered";
      }
      if (mockState.flags.has(q.id)) cls += " is-flagged";
      if ((mockState.notes[q.id] || "").trim()) cls += " has-note";
      return `<button type="button" class="${cls}" data-jump-q="${escapeSafe(q.id)}" data-jump-part="${escapeSafe(q.part)}">${q.number}</button>`;
    }).join("");
  }

  async function submitCurrentExam(autoTimedOut = false) {
    if (mockState.submitting || !mockState.examData || mockState.reviewMode) return;
    if (!autoTimedOut) {
      const total = (mockState.examData.questions || []).length;
      const ans = Object.keys(mockState.answers).length;
      if (ans < total) {
        const ok = await window.kotobaConfirm({
          eyebrow: "NỘP BÀI THI JLPT",
          title: `Nộp bài sớm (${ans}/${total} câu)?`,
          message: `Bạn mới trả lời ${ans}/${total} câu hỏi. Xác nhận nộp bài và chấm điểm ngay bây giờ?`,
          confirmText: "Nộp bài ngay",
          cancelText: "Làm tiếp",
          tone: "primary"
        });
        if (!ok) return;
      }
    }
    mockState.submitting = true;
    const submitBtn = document.getElementById("jlpt-submit-btn");
    if (submitBtn) submitBtn.disabled = true;

    try {
      const payload = {
        selectedParts: mockState.examData.selectedParts || ["goi", "bunpou", "dokkai", "choukai"],
        timeLimitMinutes: Math.round((mockState.timeLimitSec || 0) / 60),
        timeSpentSeconds: mockState.elapsedSec,
        answers: mockState.answers,
        highlights: mockState.highlights,
        notes: mockState.notes
      };
      const res = await api(`/api/jlpt-mock/exams/${encodeURIComponent(mockState.examData.id)}/submit`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
      applyReviewAttempt(res.attempt, res.reward);
      if (res.attempt?.passed || (res.attempt?.totalCount > 0 && res.attempt.correctCount / res.attempt.totalCount >= 0.6)) {
        window.kotobaSound?.play("victory");
        if (typeof launchGameConfetti === "function") launchGameConfetti();
      } else {
        window.kotobaSound?.play("correct");
      }
      window.refreshDashboardStats?.({ triggerCelebration: true });
      loadCatalogData(true);
      toast(`Đã chấm xong: ${res.attempt.correctCount}/${res.attempt.totalCount} câu (${res.attempt.scaledScore}/180 điểm)!`, "success");
    } catch (err) {
      toast(err.message || "Không thể nộp bài thi.", "error");
    } finally {
      mockState.submitting = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  function applyReviewAttempt(attempt, reward = null) {
    stopRunnerTimersAndAudio();
    mockState.reviewMode = true;
    mockState.attemptId = attempt.id;
    mockState.attemptResult = attempt;
    mockState.lastReward = reward;
    mockState.examData = {
      id: attempt.examId,
      title: attempt.examTitle || attempt.examId,
      level: attempt.jlptLevel,
      bookSource: attempt.bookSource,
      practiceMode: attempt.practiceMode,
      selectedParts: attempt.selectedParts,
      levelStructure: attempt.levelStructure,
      passages: attempt.passages || [],
      questions: attempt.questions || []
    };
    mockState.notes = Object.assign({}, attempt.notes || {});
    mockState.highlights = Object.assign({}, attempt.highlights || {});
    mockState.activePartFilter = "all";
    mockState.reviewQuestionFilter = "all";
    setPhase("runner");
    renderRunnerWorkspace();
    loadExamComments("__EXAM__");
  }

  async function openSavedAttempt(attemptId) {
    try {
      const detail = await api(`/api/jlpt-mock/attempts/${attemptId}`);
      applyReviewAttempt(detail, null);
    } catch (err) {
      toast(err.message || "Không thể mở lại bài làm.", "error");
    }
  }

  async function saveStudyToolsToServer(silent = false) {
    if (!mockState.attemptId) return;
    try {
      await api(`/api/jlpt-mock/attempts/${mockState.attemptId}/study-tools`, {
        method: "PUT",
        body: JSON.stringify({
          highlights: mockState.highlights,
          notes: mockState.notes
        })
      });
      if (!silent) toast("Đã lưu ghi chú & highlight vào lịch sử bài thi!", "success");
    } catch (err) {
      if (!silent) toast(err.message || "Không lưu được ghi chú.", "error");
    }
  }

  async function loadExamComments(questionId = "__EXAM__") {
    const examId = mockState.examData?.id;
    if (!examId) return;
    try {
      const rows = await api(`/api/jlpt-mock/exams/${encodeURIComponent(examId)}/comments?questionId=${encodeURIComponent(questionId)}`);
      mockState.commentsByThread[questionId] = Array.isArray(rows) ? rows : [];
      if (questionId === "__EXAM__") {
        const listEl = document.getElementById("jlpt-exam-comment-list");
        if (listEl) {
          listEl.innerHTML = mockState.commentsByThread["__EXAM__"].length
            ? mockState.commentsByThread["__EXAM__"].map(renderCommentItem).join("")
            : `<small style="color:var(--muted, #6b7280)">Chưa có bình luận chung nào. Hãy mở đầu cuộc thảo luận!</small>`;
        }
      } else {
        renderQuestionsAndPassages();
      }
    } catch {}
  }

  async function loadCatalogData(force = false) {
    if (mockState.loaded && !force) {
      renderLobby();
      return;
    }
    try {
      if (force) window.invalidateApiCache?.("jlpt-mock-catalog");
      const data = await api("/api/jlpt-mock/exams", {
        background: !force && !document.getElementById("view-jlpt-mock")?.classList.contains("active"),
        etagCacheKey: "jlpt-mock-catalog",
        persistCache: true,
        ttlMs: 120_000
      });
      mockState.levelStructures = data.levelStructures || {};
      mockState.bookSeriesCatalog = Array.isArray(data.bookSeriesCatalog) ? data.bookSeriesCatalog : [];
      mockState.exams = Array.isArray(data.exams) ? data.exams : [];
      mockState.recentAttempts = Array.isArray(data.recentAttempts) ? data.recentAttempts : [];
      mockState.loaded = true;
      if (mockState.phase === "lobby") renderLobby();
    } catch (err) {
      const grid = document.getElementById("jlpt-exam-grid");
      if (grid) grid.innerHTML = `<div class="no-results">${escapeSafe(err.message || "Lỗi tải kho đề JLPT.")}</div>`;
    }
  }

  function bindEvents() {
    if (initialized) return;
    const root = rootEl();
    if (!root) return;
    initialized = true;

    root.addEventListener("click", async (event) => {
      const deptBtn = event.target.closest("[data-jlpt-dept]");
      if (deptBtn) {
        mockState.department = deptBtn.dataset.jlptDept || "PAST_EXAM";
        mockState.bookSeriesFilter = "ALL";
        renderLobby();
        return;
      }

      const seriesBtn = event.target.closest("[data-jlpt-series]");
      if (seriesBtn) {
        mockState.bookSeriesFilter = seriesBtn.dataset.jlptSeries || "ALL";
        renderLobby();
        return;
      }

      const lvBtn = event.target.closest("[data-jlpt-level]");
      if (lvBtn) {
        mockState.filterLevel = lvBtn.dataset.jlptLevel || "ALL";
        renderLobby();
        return;
      }

      const openBtn = event.target.closest("[data-jlpt-open-exam]");
      if (openBtn) {
        openExamConfig(openBtn.dataset.jlptOpenExam);
        return;
      }

      const histBtn = event.target.closest("[data-jlpt-open-attempt]");
      if (histBtn) {
        openSavedAttempt(Number(histBtn.dataset.jlptOpenAttempt));
        return;
      }

      if (event.target.closest("#jlpt-config-back")) {
        setPhase("lobby");
        renderLobby();
        return;
      }

      const cfgModeBtn = event.target.closest("[data-jlpt-cfg-mode]");
      if (cfgModeBtn) {
        mockState.cfgMode = cfgModeBtn.dataset.jlptCfgMode;
        syncConfigModeUi();
        return;
      }

      if (event.target.closest("#jlpt-start-exam-btn")) {
        startConfiguredExam();
        return;
      }

      if (event.target.closest("#jlpt-runner-exit")) {
        setPhase("lobby");
        loadCatalogData(true);
        return;
      }

      if (event.target.closest("#jlpt-retake-same") && mockState.examData?.id) {
        openExamConfig(mockState.examData.id);
        return;
      }

      if (event.target.closest("#jlpt-submit-btn")) {
        submitCurrentExam(false);
        return;
      }

      if (event.target.closest("#jlpt-save-tools-btn")) {
        saveStudyToolsToServer(false);
        return;
      }

      const swatch = event.target.closest("[data-hl-color]");
      if (swatch) {
        mockState.hlColor = swatch.dataset.hlColor;
        document.querySelectorAll("[data-hl-color]").forEach((b) =>
          b.classList.toggle("is-active", b.dataset.hlColor === mockState.hlColor)
        );
        const sel = window.getSelection?.();
        if (sel && String(sel.toString() || "").trim().length >= 2) {
          applySelectionHighlight();
        }
        return;
      }

      if (event.target.closest("#jlpt-apply-hl-btn")) {
        applySelectionHighlight();
        return;
      }

      if (event.target.closest("#jlpt-clear-hl-btn")) {
        clearHighlightsOnTarget("");
        return;
      }

      const clearTargetBtn = event.target.closest("[data-clear-hl-target]");
      if (clearTargetBtn) {
        clearHighlightsOnTarget(clearTargetBtn.dataset.clearHlTarget);
        return;
      }

      const partTab = event.target.closest("[data-jlpt-part-tab]");
      if (partTab) {
        mockState.activePartFilter = partTab.dataset.jlptPartTab;
        renderPartTabs();
        renderQuestionsAndPassages();
        return;
      }

      const rfBtn = event.target.closest("[data-review-filter]");
      if (rfBtn) {
        mockState.reviewQuestionFilter = rfBtn.dataset.reviewFilter;
        document.querySelectorAll("[data-review-filter]").forEach((b) =>
          b.classList.toggle("is-active", b.dataset.reviewFilter === mockState.reviewQuestionFilter)
        );
        renderQuestionsAndPassages();
        return;
      }

      const pickBtn = event.target.closest("[data-pick-q]");
      if (pickBtn && !mockState.reviewMode) {
        const qId = pickBtn.dataset.pickQ;
        const idx = Number(pickBtn.dataset.pickIdx);
        mockState.answers[qId] = idx;
        window.kotobaSound?.play("click");
        renderQuestionsAndPassages();
        renderPalette();
        return;
      }

      const flagBtn = event.target.closest("[data-toggle-flag]");
      if (flagBtn) {
        const qId = flagBtn.dataset.toggleFlag;
        if (mockState.flags.has(qId)) mockState.flags.delete(qId);
        else mockState.flags.add(qId);
        window.kotobaSound?.play("flag");
        renderQuestionsAndPassages();
        renderPalette();
        return;
      }

      const noteBtn = event.target.closest("[data-toggle-note]");
      if (noteBtn) {
        const qId = noteBtn.dataset.toggleNote;
        if (mockState.openNotes.has(qId)) mockState.openNotes.delete(qId);
        else mockState.openNotes.add(qId);
        renderQuestionsAndPassages();
        return;
      }

      if (event.target.closest("[data-save-note-now]")) {
        saveStudyToolsToServer(false);
        return;
      }

      const cmtBtn = event.target.closest("[data-toggle-comment]");
      if (cmtBtn) {
        const qId = cmtBtn.dataset.toggleComment;
        if (mockState.openComments.has(qId)) mockState.openComments.delete(qId);
        else {
          mockState.openComments.add(qId);
          loadExamComments(qId);
        }
        renderQuestionsAndPassages();
        return;
      }

      const scriptBtn = event.target.closest("[data-toggle-script]");
      if (scriptBtn) {
        const qId = scriptBtn.dataset.toggleScript;
        if (mockState.openScripts.has(qId)) mockState.openScripts.delete(qId);
        else mockState.openScripts.add(qId);
        renderQuestionsAndPassages();
        return;
      }

      const playBtn = event.target.closest("[data-choukai-play]");
      if (playBtn) {
        const qId = playBtn.dataset.choukaiPlay;
        const q = (mockState.examData?.questions || []).find((x) => x.id === qId);
        if (q?.audioScript) playChoukaiScript(qId, q.audioScript);
        return;
      }

      const jumpBtn = event.target.closest("[data-jump-q]");
      if (jumpBtn) {
        const qId = jumpBtn.dataset.jumpQ;
        const qPart = jumpBtn.dataset.jumpPart;
        if (mockState.activePartFilter !== "all" && mockState.activePartFilter !== qPart) {
          mockState.activePartFilter = "all";
          renderPartTabs();
          renderQuestionsAndPassages();
        }
        requestAnimationFrame(() => {
          document.getElementById(`jlpt-q-card-${qId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        return;
      }

      if (event.target.closest("#jlpt-refresh-exam-comments")) {
        loadExamComments("__EXAM__");
        return;
      }

      const delBtn = event.target.closest("[data-delete-jlpt-comment]");
      if (delBtn) {
        const cId = Number(delBtn.dataset.deleteJlptComment);
        try {
          await api(`/api/jlpt-mock/comments/${cId}`, { method: "DELETE" });
          Object.keys(mockState.commentsByThread).forEach((k) => {
            mockState.commentsByThread[k] = (mockState.commentsByThread[k] || []).filter((x) => Number(x.id) !== cId);
          });
          loadExamComments("__EXAM__");
          renderQuestionsAndPassages();
        } catch (err) {
          toast(err.message || "Không xóa được bình luận.", "error");
        }
      }
    });

    root.addEventListener("change", (event) => {
      const partCb = event.target.closest("#jlpt-parts-checkboxes input[type='checkbox']");
      if (partCb) {
        if (partCb.checked) mockState.cfgParts.add(partCb.value);
        else mockState.cfgParts.delete(partCb.value);
        return;
      }
      if (event.target.matches("[data-choukai-rate]")) {
        mockState.speechRate = Number(event.target.value) || 1;
      }
    });

    root.addEventListener("input", (event) => {
      const noteInput = event.target.closest("[data-note-input]");
      if (noteInput) {
        const qId = noteInput.dataset.noteInput;
        mockState.notes[qId] = noteInput.value;
      }
    });

    root.addEventListener("submit", async (event) => {
      const qForm = event.target.closest("[data-q-comment-form]");
      const isExamForm = event.target.id === "jlpt-exam-comment-form";
      if (!qForm && !isExamForm) return;
      event.preventDefault();
      const examId = mockState.examData?.id;
      if (!examId) return;
      const questionId = qForm ? qForm.dataset.qCommentForm : "__EXAM__";
      const input = isExamForm
        ? document.getElementById("jlpt-exam-comment-input")
        : qForm.querySelector("input");
      const content = (input?.value || "").trim();
      if (content.length < 2) {
        toast("Nhập nội dung bình luận ít nhất 2 ký tự.", "info");
        return;
      }
      try {
        const created = await api(`/api/jlpt-mock/exams/${encodeURIComponent(examId)}/comments`, {
          method: "POST",
          body: JSON.stringify({ questionId, content })
        });
        if (input) input.value = "";
        if (!mockState.commentsByThread[questionId]) mockState.commentsByThread[questionId] = [];
        mockState.commentsByThread[questionId].push(created);
        loadExamComments(questionId);
        toast("Đã đăng bình luận!", "success", 1800);
      } catch (err) {
        toast(err.message || "Không thể gửi bình luận.", "error");
      }
    });
  }

  window.preloadJlptMockCatalog = function preloadJlptMockCatalog() {
    if (mockState.loaded) return Promise.resolve();
    return loadCatalogData(false);
  };

  window.loadJlptMockWorkspace = function loadJlptMockWorkspace(force = false) {
    bindEvents();
    loadCatalogData(force);
  };
})();
