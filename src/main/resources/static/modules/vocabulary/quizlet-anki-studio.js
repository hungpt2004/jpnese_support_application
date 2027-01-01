/* =====================================================================
   KOTOBA QUIZLET PLUS + ANKI STUDIO
   Features:
   - Built-in Kanji -> Han Viet dictionary (500+ JLPT & IT Kanji)
   - Anki SM-2 Spaced Repetition helpers & live interval predictor
   - Star/Bookmark hard words & inline Han Viet editor
   - Mode 1: Learn (Adaptive Quizlet Plus: Unseen -> MCQ -> Write -> Mastered)
   - Mode 2: Listening Dictation (Nghe chep chinh ta, TTS speed 0.75x/1x/1.25x)
   - Mode 3: Kanji -> Hiragana Typing (with optional Han Viet + meaning hint)
   - Mode 4: Test Generator (MCQ / True-False / Dictation / Kanji->Hira / Meaning)
   ===================================================================== */

(function () {
  "use strict";
  const {
    isKanjiChar,
    hasKanji,
    lookupHanViet,
    normalizeToHiragana,
    normalizeLoose,
    stripViAccents,
    canonicalizeViPhrase,
    extractCoreTokens,
    levenshteinDistance,
    tokenPairMatches,
    evaluateMeaningAnswer,
    detectInputScriptMismatch,
    verifyMeaningsWithAi,
    buildCharDiffHtml,
    speakWithRate,
    predictAnkiIntervals,
    ankiBucket,
    getHanVietDisplay,
    submitAnkiReview,
    toggleVocabStar,
    editVocabHanViet
  } = window.kotobaStudioEval;

  function refreshAllVocabViews() {
    if (typeof renderVocabulary === "function") renderVocabulary();
    if (typeof renderFlashcard === "function") renderFlashcard();
    if (typeof state !== "undefined" && state.vocabTab === "study") renderStudio();
  }

  /* =================================================================
     STUDIO STATE
     ================================================================= */
  function readLearnPref(key, fallback) {
    try {
      const val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function writeLearnPref(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {}
  }

  const studio = {
    mode: "learn", // learn | dictation | kanji-hira | test
    learnModeType: readLearnPref("kotoba_learn_type", "mixed"), // mixed | mcq-only | write-only
    learnCount: (() => {
      const raw = readLearnPref("kotoba_learn_count", "15");
      return raw === "all" ? "all" : (Number(raw) || 15);
    })(),
    learnTimePerQ: Number(readLearnPref("kotoba_learn_time", "0")) || 0, // 0 = unlimited
    learnStrategy: readLearnPref("kotoba_learn_strategy", "smart"), // smart | unlearned | weakest | random
    learnAutoSpeak: readLearnPref("kotoba_learn_autospeak_v2", "off") === "on",
    learnSettingsOpen: false,
    learnQTimerId: null,
    learnQRemainingMs: 0,
    learnQItemToken: "",
    scope: "all",  // all | starred | due
    rate: 1.0,
    // Learn mode
    learnQueue: [], // [{ entry, stage: 'mcq' | 'write', mastered: false }]
    learnActive: null,
    learnAnswered: false,
    learnLastCorrect: false,
    learnTimedOut: false,
    learnMatchNote: "",
    learnCheckingMeaning: false,
    learnPendingInput: "",
    learnOptions: [],
    learnChosenOptionId: null,
    learnCorrect: 0,
    learnWrong: 0,
    learnStreak: 0,
    learnKey: "",
    learnHistory: [],
    learnReviewIndex: -1,
    learnAutoTimerId: null,
    learnAutoWaitFallbackId: null,
    learnAutoRemaining: 0,
    learnAutoPaused: false,
    learnAutoHoverPaused: false,
    learnAutoWaitingBreakdown: false,
    learnAutoEnabled: readLearnPref("kotoba_learn_auto_advance", "on") !== "off",
    // Dictation mode
    dictList: [],
    dictIndex: 0,
    dictAnswered: false,
    dictLastCorrect: false,
    dictCorrect: 0,
    dictKey: "",
    dictUserInput: "",
    // Sentence breakdown cache & meaning check cache
    breakdownCache: new Map(),
    breakdownInFlight: new Set(),
    breakdownPrefetchTimerId: null,
    meaningCheckCache: new Map(),
    // Kanji -> Hiragana mode
    khMode: "type", // type | mcq
    khList: [],
    khIndex: 0,
    khAnswered: false,
    khLastCorrect: false,
    khShowHint: false,
    khStreak: 0,
    khCorrect: 0,
    khOnlyKanjiFallback: false,
    khKey: "",
    khOptions: [],
    khPickedReading: "",
    // Test mode
    testConfig: {
      count: 10,
      types: { mcq: true, tf: true, dictation: true, kh: true, write: true }
    },
    testQuestions: [],
    testAnswers: {},
    testVerdicts: {},
    testSubmitted: false,
    testSubmitting: false,
    testScore: 0
  };

  function getStudioBaseEntries() {
    if (window.kotobaVocabTextbooks?.isTextbookActive?.()) {
      return window.kotobaVocabTextbooks.getActiveEntries();
    }
    if (state.studyBook) {
      return state.vocabulary.filter((e) => (e.setName || "Từ vựng của tôi") === state.studyBook);
    }
    return state.vocabulary;
  }

  function getStudioEntries() {
    const base = getStudioBaseEntries();
    if (studio.scope === "starred") return base.filter((e) => Boolean(e.starred));
    if (studio.scope === "due") return base.filter((e) => ankiBucket(e) === "due");
    return base;
  }

  function studioKey() {
    const activeKey = window.kotobaVocabTextbooks?.isTextbookActive?.()
      ? (window.kotobaVocabTextbooks.getActiveDeckKey() || "__TB_NONE__")
      : (state.studyBook || "__ALL__");
    return `${activeKey}:${studio.scope}:${getStudioEntries().length}`;
  }

  function renderStudio() {
    const panel = $("#study-studio-panel");
    if (!panel) return;

    const books = state.vocabularyBooks || [];
    const baseEntries = getStudioBaseEntries();
    const scopedEntries = getStudioEntries();

    let ankiNew = 0;
    let ankiDue = 0;
    let ankiLearned = 0;
    let starCount = 0;
    baseEntries.forEach((e) => {
      if (e.starred) starCount++;
      const b = ankiBucket(e);
      if (b === "due") ankiDue++;
      else if (b === "learned") ankiLearned++;
      else ankiNew++;
    });

    const bookOpts = [
      `<option value="">Tất cả sổ từ (${state.vocabulary.length} từ)</option>`,
      ...books.map((b) => `<option value="${escapeHtml(b.name)}" ${b.name === state.studyBook ? "selected" : ""}>${escapeHtml(b.name)} (${b.entryCount})</option>`)
    ].join("");

    let bodyHtml = "";
    if (!scopedEntries.length) {
      bodyHtml = `
        <div class="studio-empty">
          <span class="studio-empty-icon">${studio.scope === "starred" ? "★" : studio.scope === "due" ? "⏰" : "📚"}</span>
          <h3>${studio.scope === "starred" ? "Chưa có từ khó ★ nào trong phạm vi này" : studio.scope === "due" ? "Tuyệt vời! Bạn không có từ nào đến hạn Anki" : "Hãy chọn sổ từ hoặc thêm từ vựng trước"}</h3>
          <p>${studio.scope !== "all" ? "Chuyển sang phạm vi “Tất cả” để tiếp tục học ngay." : "Vào tab Sổ từ để thêm từ thủ công, tải file hoặc dùng AI."}</p>
          ${studio.scope !== "all" ? `<button type="button" class="button button-primary" data-studio-scope="all">Xem tất cả từ (${baseEntries.length})</button>` : ""}
        </div>`;
    } else if (studio.mode === "learn") {
      bodyHtml = renderLearnMode(scopedEntries, baseEntries);
    } else if (studio.mode === "dictation") {
      bodyHtml = renderDictationMode(scopedEntries);
    } else if (studio.mode === "kanji-hira") {
      bodyHtml = renderKanjiHiraMode(scopedEntries, baseEntries);
    } else if (studio.mode === "test") {
      bodyHtml = renderTestMode(scopedEntries, baseEntries);
    }

    panel.innerHTML = `
      <div class="studio-shell">
        <div class="studio-topbar">
          <button type="button" class="flashcard-exit" data-vocab-back>← Quay lại sổ từ</button>
          <div class="studio-topbar-right">
            <button type="button" class="button button-outline button-small js-sound-toggle" aria-pressed="true" title="Bật hoặc tắt âm thanh hiệu ứng đúng sai">🔊 Âm thanh: Bật</button>
            <div class="studio-anki-summary" aria-label="Thống kê Anki SM-2">
              <span class="anki-pill is-new">Mới: <b>${ankiNew}</b></span>
              <span class="anki-pill is-due">Đến hạn: <b>${ankiDue}</b></span>
              <span class="anki-pill is-learned">Đã thuộc: <b>${ankiLearned}</b></span>
            </div>
          </div>
        </div>

        <div class="studio-header">
          <div>
            <p class="eyebrow">QUIZLET PLUS × ANKI SM-2</p>
            <h2>Trung tâm học &amp; luyện thi từ vựng</h2>
            <p class="studio-sub">Học thích ứng, nghe chép chính tả, gõ Kanji → Hiragana và tạo đề kiểm tra tự chấm điểm.</p>
          </div>
          <div class="studio-controls">
            <label class="study-book-select" style="margin:0">Bộ từ ôn tập
              <select id="studio-book-select" class="deck-filter">${bookOpts}</select>
            </label>
          </div>
        </div>

        <div class="studio-scope-row" role="group" aria-label="Phạm vi từ vựng">
          <button type="button" class="fc-filter-chip ${studio.scope === "all" ? "is-active" : ""}" data-studio-scope="all">Tất cả (${baseEntries.length})</button>
          <button type="button" class="fc-filter-chip ${studio.scope === "starred" ? "is-active" : ""}" data-studio-scope="starred">★ Từ khó (${starCount})</button>
          <button type="button" class="fc-filter-chip ${studio.scope === "due" ? "is-active" : ""}" data-studio-scope="due">⏰ Đến hạn Anki (${ankiDue})</button>
        </div>

        <div class="studio-mode-grid" role="tablist" aria-label="Chế độ học Quizlet Plus và Anki">
          <button type="button" class="studio-mode-card ${studio.mode === "learn" ? "is-active" : ""}" data-studio-mode="learn" role="tab" aria-selected="${studio.mode === "learn"}">
            <span class="studio-mode-icon">🎯</span>
            <div><strong>Học thích ứng (Learn)</strong><small>Trắc nghiệm → Tự gõ nghĩa</small></div>
          </button>
          <button type="button" class="studio-mode-card ${studio.mode === "dictation" ? "is-active" : ""}" data-studio-mode="dictation" role="tab" aria-selected="${studio.mode === "dictation"}">
            <span class="studio-mode-icon">🎧</span>
            <div><strong>Nghe chép &amp; Điền từ</strong><small>Nghe câu ví dụ · Che từ để gõ</small></div>
          </button>
          <button type="button" class="studio-mode-card ${studio.mode === "kanji-hira" ? "is-active" : ""}" data-studio-mode="kanji-hira" role="tab" aria-selected="${studio.mode === "kanji-hira"}">
            <span class="studio-mode-icon">漢→あ</span>
            <div><strong>Kanji → Hiragana</strong><small>Luyện gõ cách đọc chuẩn</small></div>
          </button>
          <button type="button" class="studio-mode-card ${studio.mode === "test" ? "is-active" : ""}" data-studio-mode="test" role="tab" aria-selected="${studio.mode === "test"}">
            <span class="studio-mode-icon">📝</span>
            <div><strong>Kiểm tra (Test)</strong><small>Đề trộn đa dạng · Chấm ngay</small></div>
          </button>
        </div>

        <div class="studio-stage">${bodyHtml}</div>
      </div>`;

      queueMicrotask(() => {
        if (window.kotobaVocabTextbooks?.isTextbookActive?.()) {
          window.kotobaVocabTextbooks.syncSelectInputs();
        }
        window.kotobaSound?.syncButtons?.();
      });
  }

  /* ---------------- SENTENCE PARSING, CLOZE MASKING & BREAKDOWN ---------------- */
  function parseExampleSentence(rawExample) {
    const raw = String(rawExample || "").trim();
    if (!raw) return { ja: "", vi: "" };

    // Format 1: "日本語の例文。(Nghĩa tiếng Việt.)"
    const parenIdx = raw.lastIndexOf("(");
    if (parenIdx > 2 && raw.endsWith(")")) {
      const inside = raw.slice(parenIdx + 1, -1).trim();
      const before = raw.slice(0, parenIdx).trim();
      if (inside && !/[\u3040-\u30ff\u4e00-\u9faf]/.test(inside) && /[\u3040-\u30ff\u4e00-\u9faf]/.test(before)) {
        return { ja: before, vi: inside };
      }
    }

    // Format 2: newline or " — " separator
    const sepMatch = raw.match(/^(.+?)(?:\r?\n|\s+[—–-]\s+)(.+)$/);
    if (sepMatch && /[\u3040-\u30ff\u4e00-\u9faf]/.test(sepMatch[1]) && !/[\u3040-\u30ff\u4e00-\u9faf]/.test(sepMatch[2])) {
      return { ja: sepMatch[1].trim(), vi: sepMatch[2].trim() };
    }

    if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(raw)) {
      return { ja: raw, vi: "" };
    }
    return { ja: "", vi: raw };
  }

  function stripParentheticalNotes(text) {
    return String(text || "")
      .replace(/[（(][^）)]*[）)]/g, "")
      .replace(/[～〜~・\s]+/g, " ")
      .trim();
  }

  function buildExampleCloze(entry) {
    const parsed = parseExampleSentence(entry?.example);
    if (!parsed.ja) return null;

    const fullJa = parsed.ja;
    const rawJp = String(entry.japanese || "").trim();
    const coreJp = stripParentheticalNotes(rawJp);
    const reading = stripParentheticalNotes(entry.reading || "");

    const candidates = [];
    if (rawJp) candidates.push(rawJp);
    if (coreJp && coreJp !== rawJp) candidates.push(coreJp);
    // Split multi-part core like "ウイルスに感染する" -> try full and stem without trailing する/る/う/い
    const stems = [coreJp, rawJp].filter(Boolean).flatMap((w) => {
      const out = [];
      if (w.endsWith("する") && w.length > 3) out.push(w.slice(0, -2));
      if (w.length > 2 && /[るうくぐすつぬぶむい]$/.test(w)) out.push(w.slice(0, -1));
      const kanjiChunk = w.match(/[\u4e00-\u9faf]{2,}/);
      if (kanjiChunk) out.push(kanjiChunk[0]);
      return out;
    });
    candidates.push(...stems);
    if (reading) candidates.push(reading);

    let matchedText = "";
    let matchIndex = -1;
    for (const cand of candidates) {
      if (!cand || cand.length < 1) continue;
      const idx = fullJa.indexOf(cand);
      if (idx >= 0) {
        matchedText = cand;
        matchIndex = idx;
        break;
      }
    }

    let maskedHtml;
    let revealedHtml;
    if (matchIndex >= 0 && matchedText) {
      const before = fullJa.slice(0, matchIndex);
      const after = fullJa.slice(matchIndex + matchedText.length);
      maskedHtml = `${escapeHtml(before)}<span class="dict-cloze-blank" aria-label="Từ bị che">＿＿＿＿</span>${escapeHtml(after)}`;
      revealedHtml = `${escapeHtml(before)}<mark class="dict-cloze-revealed">${escapeHtml(matchedText)}</mark>${escapeHtml(after)}`;
    } else {
      maskedHtml = `${escapeHtml(fullJa)} <span class="dict-cloze-blank">［＿＿＿］</span>`;
      revealedHtml = escapeHtml(fullJa);
    }

    return {
      fullJa,
      meaningVi: parsed.vi,
      matchedText: matchedText || coreJp || rawJp,
      maskedHtml,
      revealedHtml
    };
  }

  function breakdownKeyForEntry(entry) {
    const parsed = parseExampleSentence(entry?.example);
    const sentenceJa = parsed.ja || String(entry?.japanese || "").trim();
    return `${sentenceJa}|${String(entry?.japanese || "").trim()}`.toLowerCase();
  }

  function queueNextBreakdownPrefetch() {
    if (studio.breakdownPrefetchTimerId) {
      clearTimeout(studio.breakdownPrefetchTimerId);
      studio.breakdownPrefetchTimerId = null;
    }
    if (!state.authenticated || state.vocabTab !== "study") return;
    studio.breakdownPrefetchTimerId = setTimeout(() => {
      studio.breakdownPrefetchTimerId = null;
      if (!state.authenticated || state.vocabTab !== "study") return;
      if (studio.mode === "learn") {
        const upcoming = studio.learnQueue.filter((it) => !it.mastered && it !== studio.learnActive);
        if (upcoming[0]?.entry) {
          ensureSentenceBreakdown(upcoming[0].entry, { silent: true });
        }
      } else if (studio.mode === "dictation") {
        const nextDict = studio.dictList[studio.dictIndex + 1];
        if (nextDict) {
          ensureSentenceBreakdown(nextDict, { silent: true });
        }
      }
    }, 280);
  }

  function prefetchCurrentStudioBreakdown() {
    if (!state.authenticated || state.vocabTab !== "study") return;
    if (studio.mode === "learn" && studio.learnActive?.entry) {
      ensureSentenceBreakdown(studio.learnActive.entry, { silent: true, prefetchNext: true });
    } else if (studio.mode === "dictation" && studio.dictList[studio.dictIndex]) {
      ensureSentenceBreakdown(studio.dictList[studio.dictIndex], { silent: true, prefetchNext: true });
    }
  }

  async function ensureSentenceBreakdown(entry, options = {}) {
    if (!entry || !state.authenticated) return;
    const key = breakdownKeyForEntry(entry);
    if (!key) return;
    if (studio.breakdownCache.has(key)) {
      if (options.prefetchNext) queueNextBreakdownPrefetch();
      return;
    }
    if (studio.breakdownInFlight.has(key)) return;
    const parsed = parseExampleSentence(entry.example);
    const sentenceJa = parsed.ja || String(entry.japanese || "").trim();
    if (!sentenceJa) return;

    studio.breakdownInFlight.add(key);
    try {
      const data = await api("/api/vocabulary/sentence-breakdown", {
        method: "POST",
        background: true,
        body: JSON.stringify({
          sentenceJa,
          targetWord: entry.japanese || "",
          targetMeaningVi: entry.vietnamese || "",
          reading: entry.reading || ""
        })
      });
      studio.breakdownCache.set(key, data);
    } catch {
      studio.breakdownCache.set(key, {
        sentenceJa,
        translationVi: parsed.vi || entry.vietnamese || "",
        tokens: [{
          word: entry.japanese || "",
          reading: entry.reading || "",
          hanViet: getHanVietDisplay(entry),
          meaningVi: entry.vietnamese || "",
          partOfSpeech: "Từ vựng"
        }],
        source: "Thẻ từ"
      });
    } finally {
      studio.breakdownInFlight.delete(key);
      // If Learn auto-advance was waiting for this breakdown to finish, begin the full 3s countdown now
      if (
        studio.learnAutoWaitingBreakdown
        && studio.learnAnswered
        && studio.learnLastCorrect
        && studio.learnActive?.entry
        && breakdownKeyForEntry(studio.learnActive.entry) === key
      ) {
        studio.learnAutoWaitingBreakdown = false;
        if (studio.learnAutoWaitFallbackId) {
          clearTimeout(studio.learnAutoWaitFallbackId);
          studio.learnAutoWaitFallbackId = null;
        }
        if (studio.learnAutoEnabled && !studio.learnAutoPaused) {
          startLearnAutoCountdown(3);
        }
      }
      // Only re-render when the breakdown panel is actually visible so background prefetch never disturbs typing/focus
      const breakdownVisible = state.vocabTab === "study" && (
        (studio.mode === "learn" && (studio.learnAnswered || studio.learnReviewIndex >= 0))
        || (studio.mode === "dictation" && studio.dictAnswered)
      );
      if (breakdownVisible) {
        renderStudio();
      }
      if (options.prefetchNext) {
        queueNextBreakdownPrefetch();
      }
    }
  }

  function renderBreakdownBox(entry) {
    if (!entry) return "";
    const parsed = parseExampleSentence(entry.example);
    if (!parsed.ja) return "";
    const key = breakdownKeyForEntry(entry);
    const data = studio.breakdownCache.get(key);
    const loading = studio.breakdownInFlight.has(key);

    if (!data) {
      if (loading) {
        return `<div class="studio-breakdown-box is-loading"><div class="studio-breakdown-loading"><span class="ui-spinner" aria-hidden="true"></span><span>Đang phân tích câu ví dụ…</span></div></div>`;
      }
      return "";
    }

    const tokens = Array.isArray(data.tokens) ? data.tokens : [];
    const tokensHtml = tokens.length ? `
      <div class="studio-token-list">
        ${tokens.map((tok) => {
          const wordText = String(tok.word || "");
          const hv = hasKanji(wordText) ? (tok.hanViet || lookupHanViet(wordText) || "").trim() : "";
          return `
            <div class="studio-token-chip">
              <div class="studio-token-top">
                <strong lang="ja">${escapeHtml(wordText)}</strong>
                ${tok.reading ? `<span lang="ja">${escapeHtml(tok.reading)}</span>` : ""}
                ${hv ? `<b class="studio-token-hv">${escapeHtml(hv)}</b>` : ""}
                ${tok.partOfSpeech ? `<em>${escapeHtml(tok.partOfSpeech)}</em>` : ""}
              </div>
              <p>${escapeHtml(tok.meaningVi || "")}</p>
            </div>`;
        }).join("")}
      </div>` : "";

    return `
      <div class="studio-breakdown-box">
        <div class="studio-breakdown-head">
          <strong>Dịch câu &amp; từ vựng trong câu</strong>
        </div>
        ${data.translationVi ? `<p class="studio-breakdown-trans">${escapeHtml(data.translationVi)}</p>` : ""}
        ${tokensHtml}
      </div>`;
  }

  function renderLearnFourOptionsExplain(targetEntry, optionsList, isCorrect, chosenId) {
    if (!targetEntry) return "";
    const opts = Array.isArray(optionsList) && optionsList.length ? optionsList : [];
    const correctCallout = !isCorrect
      ? `<div class="learn-correct-callout">Đáp án đúng: <span lang="ja">${escapeHtml(targetEntry.japanese)}</span>${targetEntry.reading ? ` (${escapeHtml(targetEntry.reading)})` : ""} — ${escapeHtml(targetEntry.vietnamese || "Chưa có nghĩa")}</div>`
      : "";
    if (!opts.length) return correctCallout;

    const rowsHtml = opts.map((opt, idx) => {
      const isRight = String(opt.id) === String(targetEntry.id);
      const isPickedWrong = !isCorrect && chosenId != null && String(opt.id) === String(chosenId) && !isRight;
      const cls = isRight ? "is-correct" : (isPickedWrong ? "is-picked-wrong" : "");
      const mark = isRight ? "✓" : (isPickedWrong ? "✕" : `${idx + 1}.`);
      const hv = getHanVietDisplay(opt);
      return `
        <div class="learn-opt-explain-row ${cls}">
          <div class="learn-opt-explain-top">
            <span>${mark}</span>
            <strong lang="ja">${escapeHtml(opt.japanese || "")}</strong>
            ${opt.reading ? `<span lang="ja">${escapeHtml(opt.reading)}</span>` : ""}
            ${hv ? `<span class="learn-opt-explain-hv">${escapeHtml(hv)}</span>` : ""}
          </div>
          <div class="learn-opt-explain-vi">${escapeHtml(opt.vietnamese || "Chưa có nghĩa")}</div>
        </div>`;
    }).join("");

    return `
      <div class="learn-options-explain">
        ${correctCallout}
        <div class="learn-options-explain-head"><span>Giải thích 4 đáp án</span></div>
        <div class="learn-4opts-grid">${rowsHtml}</div>
      </div>`;
  }

  /* ---------------- MODE 1: QUIZLET PLUS ADAPTIVE LEARN ---------------- */
  function stopLearnQuestionTimer() {
    if (studio.learnQTimerId) {
      clearInterval(studio.learnQTimerId);
      studio.learnQTimerId = null;
    }
    studio.learnQRemainingMs = 0;
  }

  function clearLearnAutoTimer() {
    stopLearnQuestionTimer();
    if (studio.learnAutoTimerId) {
      clearInterval(studio.learnAutoTimerId);
      studio.learnAutoTimerId = null;
    }
    if (studio.learnAutoWaitFallbackId) {
      clearTimeout(studio.learnAutoWaitFallbackId);
      studio.learnAutoWaitFallbackId = null;
    }
    studio.learnAutoRemaining = 0;
    studio.learnAutoWaitingBreakdown = false;
    studio.learnAutoHoverPaused = false;
  }

  function updateLearnQuestionTimerDom() {
    const totalMs = (Number(studio.learnTimePerQ) || 0) * 1000;
    const fill = $("#learn-timer-bar-fill");
    const pill = $("#learn-timer-pill");
    if (!totalMs || !fill || !pill) return;
    const pct = Math.max(0, Math.min(100, (studio.learnQRemainingMs / totalMs) * 100));
    const sec = Math.max(0, Math.ceil(studio.learnQRemainingMs / 1000));
    const danger = sec <= 3;
    fill.style.width = `${pct}%`;
    fill.classList.toggle("is-danger", danger);
    pill.textContent = `⏳ ${sec}s`;
    pill.classList.toggle("is-danger", danger);
  }

  function handleLearnTimeout() {
    stopLearnQuestionTimer();
    if (!studio.learnActive || studio.learnAnswered || state.vocabTab !== "study" || studio.mode !== "learn") return;
    const item = studio.learnActive;
    const e = item.entry;
    studio.learnAnswered = true;
    studio.learnLastCorrect = false;
    studio.learnTimedOut = true;
    studio.learnWrong++;
    studio.learnStreak = 0;
    const stage = studio.learnModeType === "mcq-only"
      ? "mcq"
      : (studio.learnModeType === "write-only" ? "write" : item.stage);
    studio.learnHistory.push({ entry: e, stage, isCorrect: false, timedOut: true });
    requeueLearnItemAfterTwo(item);
    submitAnkiReview(e.id, "AGAIN", { silent: true });
    window.kotobaSound?.playQuizOutcome(false, 0);
    if (studio.learnAutoSpeak) speakWithRate(e.japanese, studio.rate);
    ensureSentenceBreakdown(e);
    renderStudio();
  }

  function ensureLearnQuestionTimer(itemToken) {
    if (!studio.learnTimePerQ || studio.learnTimePerQ <= 0 || !studio.learnActive || studio.learnAnswered || studio.learnReviewIndex >= 0) {
      stopLearnQuestionTimer();
      return;
    }
    if (studio.learnQTimerId && studio.learnQItemToken === itemToken) {
      updateLearnQuestionTimerDom();
      return;
    }
    stopLearnQuestionTimer();
    studio.learnQItemToken = itemToken;
    studio.learnQRemainingMs = studio.learnTimePerQ * 1000;
    updateLearnQuestionTimerDom();
    studio.learnQTimerId = setInterval(() => {
      if (state.vocabTab !== "study" || studio.mode !== "learn" || studio.learnAnswered || studio.learnReviewIndex >= 0 || !studio.learnActive) {
        stopLearnQuestionTimer();
        return;
      }
      studio.learnQRemainingMs = Math.max(0, studio.learnQRemainingMs - 100);
      updateLearnQuestionTimerDom();
      if (studio.learnQRemainingMs <= 0) {
        handleLearnTimeout();
      }
    }, 100);
  }

  function selectLearnEntries(entries) {
    const list = [...entries];
    let ordered;
    if (studio.learnStrategy === "unlearned") {
      const notMastered = list.filter((e) => ankiBucket(e) !== "mastered");
      ordered = shuffled(notMastered.length ? notMastered : list);
    } else if (studio.learnStrategy === "weakest") {
      ordered = shuffled(list).sort((a, b) => {
        const wa = (a.starred ? 6 : 0) + Math.min(Number(a.srsLapses) || 0, 5) * 2 + (ankiBucket(a) === "due" ? 3 : 0) - (ankiBucket(a) === "mastered" ? 4 : 0);
        const wb = (b.starred ? 6 : 0) + Math.min(Number(b.srsLapses) || 0, 5) * 2 + (ankiBucket(b) === "due" ? 3 : 0) - (ankiBucket(b) === "mastered" ? 4 : 0);
        return wb - wa;
      });
    } else if (studio.learnStrategy === "random") {
      ordered = shuffled(list);
    } else {
      // smart: Due / Unlearned / Starred first while keeping variation via initial shuffle
      ordered = shuffled(list).sort((a, b) => {
        const ba = ankiBucket(a);
        const bb = ankiBucket(b);
        const sa = (ba === "due" ? 5 : ba === "mastered" ? 0 : 3) + (a.starred ? 2 : 0) + Math.min(Number(a.srsLapses) || 0, 4);
        const sb = (bb === "due" ? 5 : bb === "mastered" ? 0 : 3) + (b.starred ? 2 : 0) + Math.min(Number(b.srsLapses) || 0, 4);
        return sb - sa;
      });
    }
    if (studio.learnCount === "all") return ordered;
    const limit = Math.max(1, Number(studio.learnCount) || 15);
    return ordered.slice(0, Math.min(limit, ordered.length));
  }

  function updateLearnAutoCountdownLabel() {
    // Auto-advance runs silently in background for 3s without displaying noisy countdown text
  }

  function advanceLearnQuestion() {
    clearLearnAutoTimer();
    studio.learnReviewIndex = -1;
    pickNextLearnItem(getStudioBaseEntries());
    renderStudio();
    if (!studio.learnActive) {
      const total = studio.learnQueue.length;
      const okCount = studio.learnQueue.filter((it) => it.mastered).length;
      finishStudioActivity({
        gameMode: "adaptive-learn",
        title: "Hoàn thành Học thích ứng!",
        correctCount: okCount,
        totalCount: total,
        onRestart: () => {
          initLearnQueue(getStudioEntries());
          renderStudio();
        }
      });
    } else {
      prefetchCurrentStudioBreakdown();
      setTimeout(() => $("#studio-learn-input")?.focus(), 40);
    }
  }

  function startLearnAutoCountdown(seconds = 3) {
    if (studio.learnAutoTimerId) {
      clearInterval(studio.learnAutoTimerId);
      studio.learnAutoTimerId = null;
    }
    studio.learnAutoRemaining = seconds;
    studio.learnAutoWaitingBreakdown = false;
    updateLearnAutoCountdownLabel();
    studio.learnAutoTimerId = setInterval(() => {
      if (state.vocabTab !== "study" || studio.mode !== "learn" || !studio.learnAnswered || studio.learnReviewIndex >= 0 || !studio.learnAutoEnabled) {
        clearLearnAutoTimer();
        return;
      }
      if (studio.learnAutoPaused || studio.learnAutoHoverPaused) return;
      studio.learnAutoRemaining--;
      if (studio.learnAutoRemaining <= 0) {
        advanceLearnQuestion();
      } else {
        updateLearnAutoCountdownLabel();
      }
    }, 1000);
  }

  function startLearnAutoAdvance(seconds = 3) {
    clearLearnAutoTimer();
    studio.learnAutoPaused = false;
    studio.learnAutoWaitingBreakdown = false;
    if (!studio.learnAutoEnabled) return;
    startLearnAutoCountdown(seconds);
  }

  function initLearnQueue(entries) {
    clearLearnAutoTimer();
    studio.learnKey = `${studioKey()}:${studio.learnCount}:${studio.learnStrategy}:${studio.learnModeType}`;
    const selected = selectLearnEntries(entries);
    const initialStage = studio.learnModeType === "write-only" ? "write" : "mcq";
    studio.learnQueue = selected.map((e) => ({ entry: e, stage: initialStage, mastered: false }));
    studio.learnCorrect = 0;
    studio.learnWrong = 0;
    studio.learnStreak = 0;
    studio.learnAnswered = false;
    studio.learnLastCorrect = false;
    studio.learnTimedOut = false;
    studio.learnMatchNote = "";
    studio.learnCheckingMeaning = false;
    studio.learnPendingInput = "";
    studio.learnHistory = [];
    studio.learnReviewIndex = -1;
    studio.learnAutoPaused = false;
    studio.learnQItemToken = "";
    pickNextLearnItem(entries);
  }

  function finishStudioActivity({ gameMode, title, correctCount, totalCount, onRestart }) {
    if (typeof recordGameSessionBonus === "function" && totalCount >= 1) {
      recordGameSessionBonus({
        gameMode,
        correctCount: Math.min(correctCount, totalCount),
        totalCount
      }).then((res) => {
        window.refreshDashboardStats?.({ triggerCelebration: true });
        if (typeof window.showQuizCompletionCelebration === "function") {
          window.showQuizCompletionCelebration({
            eyebrow: "HOÀN THÀNH PHIÊN LUYỆN TẬP",
            title,
            correctCount,
            totalCount,
            xpEarned: correctCount * 12 + (Number(res?.awardedPoints) || 0),
            pointsEarned: Number(res?.awardedPoints) || 0,
            primaryLabel: "↻ Luyện tiếp vòng mới",
            onPrimary: onRestart,
            secondaryLabel: "Xem tổng kết"
          });
        }
      });
    } else if (typeof window.showQuizCompletionCelebration === "function") {
      window.showQuizCompletionCelebration({
        eyebrow: "HOÀN THÀNH PHIÊN LUYỆN TẬP",
        title,
        correctCount,
        totalCount,
        primaryLabel: "↻ Luyện tiếp vòng mới",
        onPrimary: onRestart,
        secondaryLabel: "Xem tổng kết"
      });
    }
  }

  function pickNextLearnItem(pool) {
    const next = studio.learnQueue.find((it) => !it.mastered);
    studio.learnActive = next || null;
    studio.learnAnswered = false;
    studio.learnLastCorrect = false;
    studio.learnTimedOut = false;
    studio.learnMatchNote = "";
    studio.learnCheckingMeaning = false;
    studio.learnPendingInput = "";
    studio.learnQItemToken = "";
    studio.learnChosenOptionId = null;
    const needMcq = next && (studio.learnModeType === "mcq-only" || (studio.learnModeType === "mixed" && next.stage === "mcq"));
    if (needMcq) {
      const distractors = shuffled(pool.filter((x) => x.id !== next.entry.id)).slice(0, 3);
      studio.learnOptions = shuffled([next.entry, ...distractors]);
    } else {
      studio.learnOptions = [];
    }
  }

  function renderLearnMode(entries, allPool) {
    const expectedKey = `${studioKey()}:${studio.learnCount}:${studio.learnStrategy}:${studio.learnModeType}`;
    if (studio.learnKey !== expectedKey || !studio.learnQueue.length) {
      initLearnQueue(entries);
    }
    const total = studio.learnQueue.length;
    const masteredCount = studio.learnQueue.filter((it) => it.mastered).length;
    const writeCount = studio.learnQueue.filter((it) => !it.mastered && it.stage === "write").length;
    const pct = total ? Math.round(((masteredCount + writeCount * 0.5) / total) * 100) : 0;

    const countSummary = studio.learnCount === "all" ? `Tất cả (${entries.length} từ)` : `${Math.min(Number(studio.learnCount) || 15, entries.length)} từ`;
    const timeSummary = studio.learnTimePerQ > 0 ? `${studio.learnTimePerQ}s/câu` : "Không giới hạn giờ";

    const settingsDrawerHtml = studio.learnSettingsOpen ? `
      <div class="learn-settings-drawer" id="learn-settings-drawer">
        <div class="learn-settings-grid">
          <label class="learn-setting-field">
            <span>Số lượng từ mỗi vòng</span>
            <select id="learn-cfg-count">
              <option value="10" ${String(studio.learnCount) === "10" ? "selected" : ""}>10 từ (Nhanh)</option>
              <option value="15" ${String(studio.learnCount) === "15" ? "selected" : ""}>15 từ (Khuyên dùng)</option>
              <option value="20" ${String(studio.learnCount) === "20" ? "selected" : ""}>20 từ (Tiêu chuẩn)</option>
              <option value="30" ${String(studio.learnCount) === "30" ? "selected" : ""}>30 từ (Chuyên sâu)</option>
              <option value="all" ${studio.learnCount === "all" ? "selected" : ""}>Tất cả (${entries.length} từ)</option>
            </select>
          </label>
          <label class="learn-setting-field">
            <span>Thời gian mỗi câu</span>
            <select id="learn-cfg-time">
              <option value="0" ${studio.learnTimePerQ === 0 ? "selected" : ""}>Không giới hạn</option>
              <option value="8" ${studio.learnTimePerQ === 8 ? "selected" : ""}>8 giây (Phản xạ nhanh)</option>
              <option value="12" ${studio.learnTimePerQ === 12 ? "selected" : ""}>12 giây (Vừa phải)</option>
              <option value="20" ${studio.learnTimePerQ === 20 ? "selected" : ""}>20 giây (Thong thả)</option>
              <option value="30" ${studio.learnTimePerQ === 30 ? "selected" : ""}>30 giây (Đọc kỹ)</option>
            </select>
          </label>
          <label class="learn-setting-field">
            <span>Chiến lược chọn từ</span>
            <select id="learn-cfg-strategy">
              <option value="smart" ${studio.learnStrategy === "smart" ? "selected" : ""}>Thông minh (Ưu tiên đến hạn &amp; ★)</option>
              <option value="unlearned" ${studio.learnStrategy === "unlearned" ? "selected" : ""}>Chỉ từ chưa thuộc</option>
              <option value="weakest" ${studio.learnStrategy === "weakest" ? "selected" : ""}>Từ hay sai &amp; Từ khó ★</option>
              <option value="random" ${studio.learnStrategy === "random" ? "selected" : ""}>Trộn ngẫu nhiên hoàn toàn</option>
            </select>
          </label>
          <label class="learn-setting-field">
            <span>Âm thanh khi trả lời</span>
            <select id="learn-cfg-autospeak">
              <option value="off" ${!studio.learnAutoSpeak ? "selected" : ""}>🔇 Chỉ bấm loa mới đọc (Mặc định)</option>
              <option value="on" ${studio.learnAutoSpeak ? "selected" : ""}>🔊 Tự đọc tiếng Nhật</option>
            </select>
          </label>
        </div>
        <div class="learn-settings-foot">
          <small>Từ sai sẽ tự lặp lại sau 2 lượt (Active Recall + Spaced Repetition) để ghi nhớ sâu.</small>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="button button-outline button-small" data-learn-settings-toggle>Đóng</button>
            <button type="button" class="button button-primary button-small" data-learn-apply-settings>✓ Áp dụng &amp; Bắt đầu vòng mới</button>
          </div>
        </div>
      </div>` : "";

    const modeSwitchHtml = `
      <div class="studio-learn-mode-switch" role="group" aria-label="Chế độ Học thích ứng">
        <span class="learn-switch-label">Hình thức:</span>
        <button type="button" class="learn-mode-pill ${studio.learnModeType === "mixed" ? "is-active" : ""}" data-learn-type="mixed">✍ Trắc nghiệm + Tự gõ</button>
        <button type="button" class="learn-mode-pill ${studio.learnModeType === "mcq-only" ? "is-active" : ""}" data-learn-type="mcq-only">☑ Chỉ trắc nghiệm</button>
        <button type="button" class="learn-mode-pill ${studio.learnModeType === "write-only" ? "is-active" : ""}" data-learn-type="write-only">⌨ Chỉ tự gõ</button>
        <button type="button" class="learn-mode-pill learn-auto-toggle ${studio.learnAutoEnabled ? "is-active" : ""}" data-learn-auto-toggle title="Bật/tắt tự chuyển sau 3 giây khi trả lời đúng">${studio.learnAutoEnabled ? "⏱ Tự chuyển 3s: Bật" : "⏱ Tự chuyển 3s: Tắt"}</button>
        <button type="button" class="learn-mode-pill ${studio.learnSettingsOpen ? "is-active" : ""}" data-learn-settings-toggle title="Cấu hình số câu, thời gian & chiến lược học">⚙ Tùy chỉnh (${countSummary} · ${timeSummary})</button>
      </div>
      ${settingsDrawerHtml}`;

    if (!studio.learnActive && studio.learnReviewIndex < 0) {
      stopLearnQuestionTimer();
      return `
        <div class="studio-complete-card">
          ${modeSwitchHtml}
          <p class="eyebrow">HOÀN THÀNH PHIÊN HỌC THÍCH ỨNG 🎉</p>
          <h3>Bạn đã nắm chắc toàn bộ ${total} từ!</h3>
          <div class="fc-summary-stats">
            <div class="fc-sum-stat is-mastered"><strong>${masteredCount}</strong><span>Thuộc sâu</span></div>
            <div class="fc-sum-stat is-unlearned"><strong>${studio.learnWrong}</strong><span>Lượt sai</span></div>
          </div>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
            ${studio.learnHistory.length ? `<button type="button" class="button button-outline" data-learn-review-prev>← Xem lại các câu đã làm (${studio.learnHistory.length})</button>` : ""}
            <button type="button" class="button button-primary" data-learn-restart>↺ Học lại vòng mới</button>
          </div>
        </div>`;
    }

    // Reviewing a previous answered question
    if (studio.learnReviewIndex >= 0 && studio.learnHistory[studio.learnReviewIndex]) {
      stopLearnQuestionTimer();
      const rec = studio.learnHistory[studio.learnReviewIndex];
      const re = rec.entry;
      const rhv = getHanVietDisplay(re);
      const revParsed = parseExampleSentence(re.example);
      return `
        <div class="studio-card is-reviewing">
          ${modeSwitchHtml}
          <div class="studio-card-meta">
            <span class="studio-stage-pill is-review">📜 Xem lại câu ${studio.learnReviewIndex + 1} / ${studio.learnHistory.length}</span>
            <div class="learn-review-nav">
              <button type="button" class="button button-outline button-small" data-learn-review-step="-1" ${studio.learnReviewIndex === 0 ? "disabled" : ""}>← Trước</button>
              <button type="button" class="button button-outline button-small" data-learn-review-step="1" ${studio.learnReviewIndex >= studio.learnHistory.length - 1 ? "disabled" : ""}>Sau →</button>
              <button type="button" class="button button-primary button-small" data-learn-review-exit>▶ Về câu đang học</button>
            </div>
          </div>
          <div class="studio-feedback ${rec.isCorrect ? "is-ok" : "is-err"}" style="margin-top:0">
            <div class="studio-feedback-head">
              <strong>${rec.isCorrect ? "Chính xác" : (rec.timedOut ? "Hết thời gian" : "Chưa đúng")}</strong>
              <button type="button" class="fc-speak-btn" data-studio-speak="${escapeHtml(revParsed.ja || re.japanese)}" title="Nghe phát âm">Nghe</button>
            </div>
            <div class="studio-answer-reveal">
              <strong lang="ja">${escapeHtml(re.japanese)}</strong>
              ${re.reading ? `<span lang="ja">(${escapeHtml(re.reading)})</span>` : ""}
              ${rhv ? `<span class="fc-hanviet-badge">${escapeHtml(rhv)}</span>` : ""}
              <p>${escapeHtml(re.vietnamese || "Chưa có nghĩa")}</p>
              ${re.example ? `<small lang="ja">${escapeHtml(re.example)}</small>` : ""}
            </div>
            ${renderLearnFourOptionsExplain(re, rec.options, rec.isCorrect, rec.chosenId)}
            ${renderBreakdownBox(re)}
          </div>
        </div>`;
    }

    const item = studio.learnActive;
    const e = item.entry;
    const hv = getHanVietDisplay(e);
    const isMcq = studio.learnModeType === "mcq-only" || (studio.learnModeType === "mixed" && item.stage === "mcq");
    const stageBadge = studio.learnModeType === "mcq-only"
      ? "Chỉ trắc nghiệm · Chọn đáp án đúng"
      : (studio.learnModeType === "write-only"
        ? "Chỉ tự gõ · Ghi nhớ chủ động (Active Recall)"
        : (isMcq ? "Bước 1/2 · Trắc nghiệm" : "Bước 2/2 · Tự gõ nghĩa"));

    const itemToken = `${studio.learnKey}:${e.id}:${item.stage}:${studio.learnHistory.length}`;
    const hasPerQTimer = studio.learnTimePerQ > 0;
    const timerRowHtml = hasPerQTimer
      ? `<div class="learn-timer-row">
           <div class="learn-timer-bar-track"><div class="learn-timer-bar-fill" id="learn-timer-bar-fill" style="width:${studio.learnAnswered ? 0 : 100}%"></div></div>
           <span class="learn-timer-pill" id="learn-timer-pill">${studio.learnAnswered ? "✓ Đã chốt" : `⏳ ${studio.learnTimePerQ}s`}</span>
         </div>`
      : "";

    let interactionHtml = "";
    if (isMcq) {
      const pool = allPool.length >= 2 ? allPool : entries;
      if (!studio.learnOptions.length) {
        const distractors = shuffled(pool.filter((x) => x.id !== e.id)).slice(0, 3);
        studio.learnOptions = shuffled([e, ...distractors]);
      }
      interactionHtml = `
        <div class="studio-mcq-grid">
          ${studio.learnOptions.map((opt, idx) => {
            const isTarget = String(opt.id) === String(e.id);
            const cls = studio.learnAnswered
              ? (isTarget ? "is-correct" : "is-dim")
              : "";
            return `<button type="button" class="studio-mcq-btn ${cls}" data-learn-mcq="${opt.id}" ${studio.learnAnswered ? "disabled" : ""}>
              <span class="mcq-num">${idx + 1}</span>
              <span>${escapeHtml(opt.vietnamese || opt.reading || opt.japanese)}</span>
            </button>`;
          }).join("")}
        </div>`;
    } else {
      interactionHtml = `
        <form class="studio-input-form" id="studio-learn-write-form">
          <input type="text" id="studio-learn-input" autocomplete="off" placeholder="Gõ nghĩa tiếng Việt hoặc cách đọc Hiragana..." value="${escapeHtml(studio.learnPendingInput || "")}" ${studio.learnAnswered || studio.learnCheckingMeaning ? "disabled" : ""}>
          <button type="submit" class="button button-primary" ${studio.learnAnswered || studio.learnCheckingMeaning ? "disabled" : ""}>${studio.learnCheckingMeaning ? "Đang chấm gần nghĩa..." : "Kiểm tra"}</button>
        </form>`;
    }

    const autoControlsHtml = (studio.learnAnswered && studio.learnLastCorrect)
      ? `<div class="learn-auto-bar">
           ${studio.learnAutoEnabled ? `<button type="button" class="button button-outline button-small" data-learn-pause-auto>${studio.learnAutoPaused ? "Tiếp tục" : "Giữ lại"}</button>` : ""}
           <button type="button" class="button button-primary button-small" data-learn-next>Tiếp theo →</button>
         </div>`
      : `<button type="button" class="button button-primary button-small" data-learn-next>Tiếp theo →</button>`;

    if (!studio.learnAnswered && e) {
      queueMicrotask(() => {
        prefetchCurrentStudioBreakdown();
        ensureLearnQuestionTimer(itemToken);
      });
    } else {
      stopLearnQuestionTimer();
    }

    const feedbackHeadline = studio.learnLastCorrect
      ? (studio.learnMatchNote ? studio.learnMatchNote : "Chính xác")
      : (studio.learnTimedOut ? "Hết thời gian — từ này sẽ lặp lại" : "Chưa đúng");

    const canOverrideLearn = studio.learnAnswered && !studio.learnLastCorrect && !studio.learnTimedOut && !isMcq;
    const overrideLearnBtnHtml = canOverrideLearn
      ? `<button type="button" class="button button-outline button-small learn-override-btn" data-learn-override title="Ghi nhận đáp án vừa gõ là đúng">Đáp án tôi đúng</button>`
      : "";

    const fourOptionsExplainHtml = (studio.learnAnswered && isMcq)
      ? renderLearnFourOptionsExplain(e, studio.learnOptions, studio.learnLastCorrect, studio.learnChosenOptionId)
      : "";

    const feedbackHtml = studio.learnAnswered ? `
      <div class="studio-feedback ${studio.learnLastCorrect ? "is-ok" : "is-err"}">
        <div class="studio-feedback-head">
          <strong>${feedbackHeadline}</strong>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${overrideLearnBtnHtml}
            ${autoControlsHtml}
          </div>
        </div>
        ${!isMcq ? `
          <div class="studio-answer-reveal">
            <strong lang="ja">${escapeHtml(e.japanese)}</strong>
            ${e.reading ? `<span lang="ja">(${escapeHtml(e.reading)})</span>` : ""}
            ${hv ? `<span class="fc-hanviet-badge">${escapeHtml(hv)}</span>` : ""}
            <p>${escapeHtml(e.vietnamese || "Chưa có nghĩa")}</p>
            ${e.example ? `<small lang="ja">${escapeHtml(e.example)}</small>` : ""}
          </div>` : ""}
        ${fourOptionsExplainHtml}
        ${!isMcq ? renderBreakdownBox(e) : ""}
      </div>` : "";

    return `
      <div class="studio-card">
        ${modeSwitchHtml}
        <div class="studio-card-meta">
          <span class="studio-stage-pill">${stageBadge}</span>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${studio.learnHistory.length ? `<button type="button" class="button button-outline button-small" data-learn-review-prev>← Xem lại câu trước (${studio.learnHistory.length})</button>` : ""}
            <span>${masteredCount} / ${total} thuộc (${pct}%) · Chuỗi ${studio.learnStreak || 0}</span>
          </div>
        </div>
        <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${pct}%"></div></div>
        ${timerRowHtml}
        <div class="studio-prompt-box">
          <div class="studio-prompt-actions">
            <button type="button" class="fc-edit-card-btn" data-edit-word="${e.id}" title="Sửa card từ vựng này">✎</button>
            <button type="button" class="fc-star-btn ${e.starred ? "is-active" : ""}" data-studio-star="${e.id}" title="Đánh dấu từ khó">${e.starred ? "★" : "☆"}</button>
            <button type="button" class="fc-speak-btn" data-studio-speak="${escapeHtml(e.japanese)}" title="Nghe phát âm">🔊</button>
          </div>
          <strong class="studio-big-word" lang="ja">${escapeHtml(e.japanese)}</strong>
        </div>
        ${interactionHtml}
        ${feedbackHtml}
      </div>`;
  }

  /* ---------------- MODE 2: LISTENING DICTATION & EXAMPLE CLOZE ---------------- */
  function initDictation(entries) {
    studio.dictKey = studioKey();
    // Prioritize entries with example sentences first so Cloze Dictation shines immediately!
    const withEx = shuffled(entries.filter((e) => Boolean(parseExampleSentence(e.example).ja)));
    const withoutEx = shuffled(entries.filter((e) => !parseExampleSentence(e.example).ja));
    studio.dictList = [...withEx, ...withoutEx];
    studio.dictIndex = 0;
    studio.dictAnswered = false;
    studio.dictLastCorrect = false;
    studio.dictCorrect = 0;
    studio.dictUserInput = "";
  }

  function currentDictAudioText(entry) {
    if (!entry) return "";
    const cloze = buildExampleCloze(entry);
    return cloze ? cloze.fullJa : (entry.japanese || "");
  }

  function renderDictationMode(entries) {
    if (studio.dictKey !== studioKey() || !studio.dictList.length) {
      initDictation(entries);
    }
    if (studio.dictIndex >= studio.dictList.length) {
      const pct = Math.round((studio.dictCorrect / studio.dictList.length) * 100);
      return `
        <div class="studio-complete-card">
          <p class="eyebrow">HOÀN THÀNH NGHE CHÉP CHÍNH TẢ 🎧</p>
          <h3>Bạn làm đúng ${studio.dictCorrect} / ${studio.dictList.length} câu (${pct}%)</h3>
          <button type="button" class="button button-primary" data-dict-restart>↺ Luyện nghe lại vòng mới</button>
        </div>`;
    }

    const e = studio.dictList[studio.dictIndex];
    const hv = getHanVietDisplay(e);
    const cloze = buildExampleCloze(e);
    const pct = Math.round(((studio.dictIndex + 1) / studio.dictList.length) * 100);
    if (!studio.dictAnswered && e) {
      queueMicrotask(() => prefetchCurrentStudioBreakdown());
    }

    let feedbackHtml = "";
    if (studio.dictAnswered) {
      const expectedCompare = (cloze && cloze.matchedText) || e.reading || e.japanese;
      const diffHtml = studio.dictLastCorrect ? "" : `<div class="char-diff-box"><span>So sánh ký tự:</span> ${buildCharDiffHtml(expectedCompare, studio.dictUserInput)}</div>`;
      const iv = predictAnkiIntervals(e);
      feedbackHtml = `
        <div class="studio-feedback ${studio.dictLastCorrect ? "is-ok" : "is-err"}">
          <div class="studio-feedback-head">
            <strong>${studio.dictLastCorrect ? (cloze ? "✓ Chính xác! Đã mở đáp án câu ví dụ" : "✓ Nghe chuẩn xác!") : "✕ Chưa khớp — xem đáp án & phân tích bên dưới"}</strong>
            <button type="button" class="button button-primary button-small" data-dict-next>Câu tiếp theo →</button>
          </div>
          ${diffHtml}
          ${cloze ? `
            <div class="dict-cloze-reveal-card">
              <p class="dict-cloze-sentence is-revealed" lang="ja">${cloze.revealedHtml}</p>
              ${cloze.meaningVi ? `<p class="dict-cloze-vi">🇻🇳 <b>Nghĩa câu ví dụ:</b> ${escapeHtml(cloze.meaningVi)}</p>` : ""}
            </div>` : ""}
          <div class="studio-answer-reveal">
            <strong lang="ja">${escapeHtml(e.japanese)}</strong>
            ${e.reading ? `<span lang="ja">(${escapeHtml(e.reading)})</span>` : ""}
            ${hv ? `<span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
            <p>${escapeHtml(e.vietnamese || "")}</p>
          </div>
          ${renderBreakdownBox(e)}
          <div class="studio-anki-inline">
            <small>Đánh giá Anki:</small>
            <button type="button" class="anki-mini-btn is-again" data-studio-anki="${e.id}" data-rate="AGAIN">Lại (${iv.AGAIN})</button>
            <button type="button" class="anki-mini-btn is-hard" data-studio-anki="${e.id}" data-rate="HARD">Khó (${iv.HARD})</button>
            <button type="button" class="anki-mini-btn is-good" data-studio-anki="${e.id}" data-rate="GOOD">Tốt (${iv.GOOD})</button>
            <button type="button" class="anki-mini-btn is-easy" data-studio-anki="${e.id}" data-rate="EASY">Dễ (${iv.EASY})</button>
          </div>
        </div>`;
    }

    const clozeStageHtml = cloze
      ? `<div class="dict-cloze-prompt">
           <span class="dict-cloze-tag">🧩 NGHE CÂU VÍ DỤ &amp; GÕ TỪ BỊ CHE</span>
           <p class="dict-cloze-sentence" lang="ja">${studio.dictAnswered ? cloze.revealedHtml : cloze.maskedHtml}</p>
         </div>`
      : `<div class="dict-no-example-tip">
           <span>Chưa có câu ví dụ — đang nghe trực tiếp từ vựng.</span>
           <button type="button" class="mini-action-btn" data-edit-word="${e.id}">✎ Thêm câu ví dụ</button>
         </div>`;

    return `
      <div class="studio-card">
        <div class="studio-card-meta">
          <span class="studio-stage-pill">${cloze ? "🎧 Nghe điền từ vào câu ví dụ" : "🎧 Nghe chép chính tả từ vựng"}</span>
          <span>${studio.dictIndex + 1} / ${studio.dictList.length} · Đúng: ${studio.dictCorrect}</span>
        </div>
        <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${pct}%"></div></div>
        <div class="studio-dictation-box">
          <div class="studio-prompt-actions">
            <button type="button" class="fc-edit-card-btn" data-edit-word="${e.id}" title="Sửa / thêm câu ví dụ">✎</button>
            <button type="button" class="fc-star-btn ${e.starred ? "is-active" : ""}" data-studio-star="${e.id}" title="Đánh dấu từ khó">${e.starred ? "★" : "☆"}</button>
          </div>
          <button type="button" class="studio-audio-orb" data-dict-play="${studio.rate}" aria-label="Nghe câu tiếng Nhật">🔊</button>
          ${clozeStageHtml}
          <p class="studio-audio-hint">Bấm loa (<kbd>R</kbd>) để nghe · Chậm (<kbd>S</kbd>) · Nhập từ <b>Kanji</b> hoặc <b>Hiragana</b></p>
          <div class="studio-speed-row">
            ${[0.75, 1.0, 1.25].map((r) => `<button type="button" class="preset-chip ${studio.rate === r ? "is-active" : ""}" data-studio-rate="${r}">${r}×</button>`).join("")}
            <button type="button" class="button button-outline button-small" data-dict-play="0.75">🐢 Nghe chậm</button>
          </div>
        </div>
        <form class="studio-input-form" id="studio-dict-form">
          <input type="text" id="studio-dict-input" autocomplete="off" lang="ja" placeholder="${cloze ? "Gõ từ còn thiếu trong câu ví dụ (Kanji hoặc Hiragana)..." : "Gõ lại từ bạn vừa nghe (Kanji hoặc Hiragana)..."}" value="${escapeHtml(studio.dictUserInput || "")}" ${studio.dictAnswered ? "disabled" : ""}>
          <button type="submit" class="button button-primary" ${studio.dictAnswered ? "disabled" : ""}>Kiểm tra</button>
        </form>
        ${feedbackHtml}
      </div>`;
  }

  /* ---------------- MODE 3: KANJI -> HIRAGANA (TYPE OR MCQ) ---------------- */
  function initKanjiHira(entries) {
    studio.khKey = studioKey();
    const withKanji = entries.filter((e) => hasKanji(e.japanese) && (e.reading || "").trim());
    if (withKanji.length) {
      studio.khList = shuffled(withKanji);
      studio.khOnlyKanjiFallback = false;
    } else {
      studio.khList = shuffled(entries.filter((e) => (e.reading || e.japanese || "").trim()));
      studio.khOnlyKanjiFallback = true;
    }
    studio.khIndex = 0;
    studio.khAnswered = false;
    studio.khLastCorrect = false;
    studio.khStreak = 0;
    studio.khCorrect = 0;
    studio.khUserInput = "";
    studio.khOptions = [];
    studio.khPickedReading = "";
  }

  function buildKanjiHiraOptions(entry, pool) {
    const target = (entry.reading || entry.japanese || "").trim();
    const targetNorm = normalizeToHiragana(target);
    const seen = new Set([targetNorm]);
    const distractors = [];
    const candidatePool = shuffled((pool && pool.length ? pool : state.vocabulary).filter((x) => x.id !== entry.id));
    for (const item of candidatePool) {
      const r = (item.reading || "").trim();
      const rn = normalizeToHiragana(r);
      if (r && rn && !seen.has(rn)) {
        seen.add(rn);
        distractors.push(r);
        if (distractors.length >= 3) break;
      }
    }
    // Fallback plausible reading variations if custom deck has < 4 words
    const chars = [...target];
    const swapPairs = [["う","く"],["き","ぎ"],["し","じ"],["つ","づ"],["は","ば"],["か","が"],["ん","う"],["い","え"],["よ","ゆ"]];
    for (const [a, b] of swapPairs) {
      if (distractors.length >= 3) break;
      let candidate = "";
      if (target.includes(a)) candidate = target.replace(a, b);
      else if (target.includes(b)) candidate = target.replace(b, a);
      else if (chars.length >= 2) candidate = target + (target.endsWith("う") ? "" : "う");
      const cn = normalizeToHiragana(candidate);
      if (candidate && cn && !seen.has(cn)) {
        seen.add(cn);
        distractors.push(candidate);
      }
    }
    return shuffled([target, ...distractors.slice(0, 3)]);
  }

  function renderKanjiHiraMode(entries, allPool = []) {
    if (studio.khKey !== studioKey() || !studio.khList.length) {
      initKanjiHira(entries);
    }
    if (!studio.khList.length) {
      return `<div class="studio-empty"><h3>Sổ từ chưa có cách đọc Hiragana</h3><p>Hãy bổ sung cách đọc (reading) cho các từ để luyện cách đọc Kanji → Hiragana.</p></div>`;
    }
    if (studio.khIndex >= studio.khList.length) {
      const pct = Math.round((studio.khCorrect / studio.khList.length) * 100);
      return `
        <div class="studio-complete-card">
          <p class="eyebrow">HOÀN THÀNH KANJI → HIRAGANA 漢→あ</p>
          <h3>Bạn làm đúng ${studio.khCorrect} / ${studio.khList.length} từ (${pct}%)</h3>
          <button type="button" class="button button-primary" data-kh-restart>↺ Luyện lại vòng mới</button>
        </div>`;
    }

    const e = studio.khList[studio.khIndex];
    const hv = getHanVietDisplay(e);
    const pct = Math.round(((studio.khIndex + 1) / studio.khList.length) * 100);
    const targetReading = (e.reading || e.japanese || "").trim();

    const khModeSwitchHtml = `
      <div class="studio-learn-mode-switch" role="group" aria-label="Chế độ Kanji sang Hiragana">
        <span class="learn-switch-label">Hình thức kiểm tra:</span>
        <button type="button" class="learn-mode-pill ${studio.khMode === "type" ? "is-active" : ""}" data-kh-mode="type">⌨ Tự gõ Hiragana</button>
        <button type="button" class="learn-mode-pill ${studio.khMode === "mcq" ? "is-active" : ""}" data-kh-mode="mcq">☑ Trắc nghiệm cách đọc</button>
      </div>`;

    let interactionHtml = "";
    if (studio.khMode === "mcq") {
      if (!studio.khOptions.length) {
        const pool = allPool.length >= 2 ? allPool : entries;
        studio.khOptions = buildKanjiHiraOptions(e, pool);
      }
      interactionHtml = `
        <div class="studio-mcq-grid">
          ${studio.khOptions.map((opt, idx) => {
            const isTarget = normalizeToHiragana(opt) === normalizeToHiragana(targetReading);
            const isPicked = studio.khPickedReading === opt;
            let cls = "";
            if (studio.khAnswered) {
              if (isTarget) cls = "is-correct";
              else if (isPicked) cls = "is-wrong";
              else cls = "is-dim";
            }
            return `<button type="button" class="studio-mcq-btn ${cls}" data-kh-mcq="${escapeHtml(opt)}" ${studio.khAnswered ? "disabled" : ""}>
              <span class="mcq-num">${idx + 1}</span>
              <span lang="ja">${escapeHtml(opt)}</span>
            </button>`;
          }).join("")}
        </div>`;
    } else {
      interactionHtml = `
        <form class="studio-input-form" id="studio-kh-form">
          <input type="text" id="studio-kh-input" autocomplete="off" lang="ja" placeholder="Gõ cách đọc bằng Hiragana (VD: ようけんていぎ)..." value="${escapeHtml(studio.khUserInput || "")}" ${studio.khAnswered ? "disabled" : ""}>
          <button type="submit" class="button button-primary" ${studio.khAnswered ? "disabled" : ""}>Kiểm tra</button>
        </form>
        <p class="test-input-script-warn" id="kh-script-warn" ${detectInputScriptMismatch("kh", studio.khUserInput) ? "" : "hidden"}>${escapeHtml(detectInputScriptMismatch("kh", studio.khUserInput))}</p>`;
    }

    let feedbackHtml = "";
    if (studio.khAnswered) {
      const diffHtml = studio.khLastCorrect || studio.khMode === "mcq"
        ? ""
        : `<div class="char-diff-box"><span>Kiểm tra từng chữ:</span> ${buildCharDiffHtml(targetReading, studio.khUserInput)}</div>`;
      const iv = predictAnkiIntervals(e);
      feedbackHtml = `
        <div class="studio-feedback ${studio.khLastCorrect ? "is-ok" : "is-err"}">
          <div class="studio-feedback-head">
            <strong>${studio.khLastCorrect ? `✓ Chính xác! Chuỗi đúng: ${studio.khStreak} 🔥` : (studio.khMode === "mcq" ? `✕ Chưa đúng — đáp án đúng là ${escapeHtml(targetReading)}` : "✕ Chưa đúng — xem chỗ sai bên dưới")}</strong>
            <button type="button" class="button button-primary button-small" data-kh-next>Từ tiếp theo →</button>
          </div>
          ${diffHtml}
          <div class="studio-answer-reveal">
            <strong lang="ja">${escapeHtml(e.japanese)}</strong>
            <span lang="ja">→ <b>${escapeHtml(targetReading)}</b></span>
            ${hv ? `<span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
            <p>${escapeHtml(e.vietnamese || "")}</p>
          </div>
          <div class="studio-anki-inline">
            <small>Đánh giá Anki:</small>
            <button type="button" class="anki-mini-btn is-again" data-studio-anki="${e.id}" data-rate="AGAIN">Lại (${iv.AGAIN})</button>
            <button type="button" class="anki-mini-btn is-hard" data-studio-anki="${e.id}" data-rate="HARD">Khó (${iv.HARD})</button>
            <button type="button" class="anki-mini-btn is-good" data-studio-anki="${e.id}" data-rate="GOOD">Tốt (${iv.GOOD})</button>
            <button type="button" class="anki-mini-btn is-easy" data-studio-anki="${e.id}" data-rate="EASY">Dễ (${iv.EASY})</button>
          </div>
        </div>`;
    }

    return `
      <div class="studio-card">
        ${khModeSwitchHtml}
        <div class="studio-card-meta">
          <span class="studio-stage-pill">漢→あ ${studio.khMode === "mcq" ? "Chọn cách đọc đúng (Kanji → Hiragana)" : "Gõ Kanji sang Hiragana"}${studio.khOnlyKanjiFallback ? " (cả bộ)" : ""}</span>
          <span>${studio.khIndex + 1} / ${studio.khList.length} · 🔥 Chuỗi ${studio.khStreak}</span>
        </div>
        <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${pct}%"></div></div>
        <div class="studio-prompt-box">
          <div class="studio-prompt-actions">
            <button type="button" class="fc-star-btn ${e.starred ? "is-active" : ""}" data-studio-star="${e.id}" title="Đánh dấu từ khó">${e.starred ? "★" : "☆"}</button>
            <button type="button" class="preset-chip ${studio.khShowHint ? "is-active" : ""}" data-kh-hint-toggle>💡 Gợi ý</button>
          </div>
          <strong class="studio-big-word" lang="ja">${escapeHtml(e.japanese)}</strong>
          ${studio.khShowHint ? `<div class="studio-hint-box">
            ${hv ? `<span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
            <span>${escapeHtml(e.vietnamese || "Chưa có nghĩa")}</span>
          </div>` : ""}
        </div>
        ${interactionHtml}
        ${feedbackHtml}
      </div>`;
  }

  /* ---------------- MODE 4: QUIZLET PLUS TEST GENERATOR ---------------- */
  function buildTestQuestions(entries, allPool, onlyEntries = null) {
    const src = onlyEntries && onlyEntries.length ? shuffled(onlyEntries) : shuffled(entries);
    const maxCount = studio.testConfig.count === "all" ? src.length : Math.min(src.length, Number(studio.testConfig.count) || 10);
    const selected = src.slice(0, maxCount);
    const pool = allPool.length >= 2 ? allPool : entries;

    const enabledTypes = Object.entries(studio.testConfig.types).filter(([, on]) => on).map(([k]) => k);
    if (!enabledTypes.length) enabledTypes.push("mcq");

    const questions = selected.map((entry, idx) => {
      let qType = enabledTypes[idx % enabledTypes.length];
      if (qType === "kh" && !entry.reading) qType = "write";
      if (qType === "mcq" || qType === "tf") {
        const others = shuffled(pool.filter((x) => x.id !== entry.id));
        if (qType === "tf") {
          const isTrue = Math.random() >= 0.5 || !others.length;
          const shownMeaning = isTrue ? (entry.vietnamese || entry.reading) : (others[0].vietnamese || others[0].reading);
          return { id: `q-${idx}`, type: "tf", entry, shownMeaning, isTrue };
        }
        const opts = shuffled([entry, ...others.slice(0, 3)]).map((x) => ({
          id: String(x.id),
          label: x.vietnamese || x.reading || x.japanese
        }));
        return { id: `q-${idx}`, type: "mcq", entry, options: opts };
      }
      return { id: `q-${idx}`, type: qType, entry };
    });

    studio.testQuestions = questions;
    studio.testAnswers = {};
    studio.testVerdicts = {};
    studio.testSubmitted = false;
    studio.testSubmitting = false;
    studio.testScore = 0;
  }

  function evaluateTestQuestionLocal(q, ans) {
    const a = String(ans || "").trim();
    if (!a) return { correct: false, exact: false, method: "none" };
    const e = q.entry;
    if (q.type === "mcq") return { correct: a === String(e.id), exact: true, method: "exact" };
    if (q.type === "tf") return { correct: a === String(q.isTrue), exact: true, method: "exact" };
    if (q.type === "dictation") {
      const n = normalizeToHiragana(a);
      const ok = n === normalizeToHiragana(e.japanese) || Boolean(e.reading && n === normalizeToHiragana(e.reading));
      return { correct: ok, exact: ok, method: ok ? "exact" : "none" };
    }
    if (q.type === "kh") {
      const target = e.reading || e.japanese;
      const ok = normalizeToHiragana(a) === normalizeToHiragana(target);
      return { correct: ok, exact: ok, method: ok ? "exact" : "none" };
    }
    if (q.type === "write") {
      const ev = evaluateMeaningAnswer(e.vietnamese, a);
      return { correct: ev.matched, exact: ev.exact, method: ev.method, reason: ev.reason };
    }
    return { correct: false, exact: false, method: "none" };
  }

  function isTestQuestionCorrect(q, ans) {
    if (studio.testSubmitted && studio.testVerdicts[q.id]) {
      return Boolean(studio.testVerdicts[q.id].correct);
    }
    return evaluateTestQuestionLocal(q, ans).correct;
  }

  function renderTestMode(entries, allPool) {
    const cfg = studio.testConfig;
    if (!studio.testQuestions.length) {
      return `
        <div class="studio-card studio-test-setup">
          <div class="studio-card-meta">
            <span class="studio-stage-pill">📝 Tạo đề kiểm tra tự chấm (Quizlet Plus Test)</span>
            <span>Có ${entries.length} từ trong phạm vi hiện tại</span>
          </div>
          <div class="test-config-grid">
            <label>Số lượng câu hỏi
              <select id="test-count-select" class="deck-filter">
                ${[5, 10, 20, "all"].map((v) => `<option value="${v}" ${String(cfg.count) === String(v) ? "selected" : ""}>${v === "all" ? `Tất cả (${entries.length} câu)` : `${v} câu`}</option>`).join("")}
              </select>
            </label>
            <div class="test-type-group">
              <span>Dạng câu hỏi đưa vào đề:</span>
              <div class="test-type-checks">
                <label><input type="checkbox" data-test-type="mcq" ${cfg.types.mcq ? "checked" : ""}> Trắc nghiệm</label>
                <label><input type="checkbox" data-test-type="tf" ${cfg.types.tf ? "checked" : ""}> Đúng / Sai</label>
                <label><input type="checkbox" data-test-type="dictation" ${cfg.types.dictation ? "checked" : ""}> Nghe chép chính tả</label>
                <label><input type="checkbox" data-test-type="kh" ${cfg.types.kh ? "checked" : ""}> Kanji → Hiragana</label>
                <label><input type="checkbox" data-test-type="write" ${cfg.types.write ? "checked" : ""}> Gõ nghĩa Việt</label>
              </div>
            </div>
          </div>
          <button type="button" class="button button-primary button-full" data-test-generate>🚀 Bắt đầu làm bài kiểm tra</button>
        </div>`;
    }

    const total = studio.testQuestions.length;
    const wrongQuestions = studio.testSubmitted
      ? studio.testQuestions.filter((q) => !isTestQuestionCorrect(q, studio.testAnswers[q.id]))
      : [];
    const pct = total ? Math.round((studio.testScore / total) * 100) : 0;

    const resultBanner = studio.testSubmitted ? `
      <div class="test-result-banner ${pct >= 80 ? "is-great" : pct >= 50 ? "is-mid" : "is-low"}">
        <div>
          <p class="eyebrow">KẾT QUẢ BÀI KIỂM TRA</p>
          <h3>${studio.testScore} / ${total} câu đúng (${pct}%)</h3>
        </div>
        <div class="test-result-actions">
          ${wrongQuestions.length ? `<button type="button" class="button button-primary" data-test-retry-wrong>↻ Làm lại ${wrongQuestions.length} câu sai</button>` : ""}
          <button type="button" class="button button-outline" data-test-new>＋ Tạo đề mới</button>
        </div>
      </div>` : "";

    const itemsHtml = studio.testQuestions.map((q, idx) => {
      const e = q.entry;
      const ans = studio.testAnswers[q.id] || "";
      const verdict = studio.testSubmitted ? (studio.testVerdicts[q.id] || evaluateTestQuestionLocal(q, ans)) : null;
      const correct = studio.testSubmitted ? Boolean(verdict?.correct) : null;
      const hv = getHanVietDisplay(e);
      const typeLabel = q.type === "mcq"
        ? "Trắc nghiệm"
        : q.type === "tf"
          ? "Đúng / Sai"
          : q.type === "dictation"
            ? "🎧 Nghe chép chính tả"
            : q.type === "kh"
              ? "あ Kanji → Hiragana (Gõ cách đọc)"
              : "🇻🇳 Gõ nghĩa tiếng Việt";
      const typeBadgeCls = q.type === "kh" ? "is-kh" : q.type === "write" ? "is-write" : q.type === "dictation" ? "is-dict" : "";

      let controlHtml = "";
      if (q.type === "mcq") {
        controlHtml = `<div class="test-mcq-grid">${q.options.map((opt) => {
          const picked = ans === opt.id;
          let cls = picked ? "is-picked" : "";
          if (studio.testSubmitted) {
            if (opt.id === String(e.id)) cls = "is-correct";
            else if (picked) cls = "is-wrong";
          }
          return `<button type="button" class="test-opt-btn ${cls}" data-test-pick="${q.id}" data-value="${escapeHtml(opt.id)}" ${studio.testSubmitted ? "disabled" : ""}>${escapeHtml(opt.label)}</button>`;
        }).join("")}</div>`;
      } else if (q.type === "tf") {
        controlHtml = `<div class="test-tf-row">
          ${[["true", "✓ Đúng"], ["false", "✕ Sai"]].map(([val, lbl]) => {
            const picked = ans === val;
            let cls = picked ? "is-picked" : "";
            if (studio.testSubmitted) {
              if (val === String(q.isTrue)) cls = "is-correct";
              else if (picked) cls = "is-wrong";
            }
            return `<button type="button" class="test-opt-btn ${cls}" data-test-pick="${q.id}" data-value="${val}" ${studio.testSubmitted ? "disabled" : ""}>${lbl}</button>`;
          }).join("")}
        </div>`;
      } else {
        const placeholder = q.type === "dictation"
          ? "Nghe và gõ Kanji hoặc Hiragana..."
          : q.type === "kh"
            ? "Gõ cách đọc Hiragana (VD: みなおす)..."
            : "Gõ nghĩa tiếng Việt (chấp nhận gần nghĩa)...";
        const warnText = !studio.testSubmitted ? detectInputScriptMismatch(q.type, ans) : "";
        controlHtml = `
          <input type="text" class="test-text-input" data-test-input="${q.id}" value="${escapeHtml(ans)}" placeholder="${placeholder}" ${studio.testSubmitted || studio.testSubmitting ? "disabled" : ""}>
          <p class="test-input-script-warn" data-test-warn="${q.id}" ${warnText ? "" : "hidden"}>${escapeHtml(warnText)}</p>`;
      }

      const promptHtml = q.type === "dictation"
        ? `<div class="test-audio-row"><button type="button" class="button button-outline button-small" data-studio-speak="${escapeHtml(e.japanese)}">🔊 Nghe từ câu ${idx + 1}</button><button type="button" class="preset-chip" data-test-play-slow="${escapeHtml(e.japanese)}">0.75×</button></div>`
        : q.type === "tf"
          ? `<div class="test-prompt-line"><strong lang="ja">${escapeHtml(e.japanese)}</strong> <span class="test-eq">＝</span> <em>${escapeHtml(q.shownMeaning)}</em></div>`
          : `<div class="test-prompt-line"><strong lang="ja">${escapeHtml(e.japanese)}</strong>${q.type !== "kh" && e.reading ? ` <small lang="ja">(${escapeHtml(e.reading)})</small>` : ""}</div>`;

      const statusText = correct
        ? (verdict?.exact === false
            ? `✓ Gần đúng · Chấp nhận${verdict.reason ? ` (${escapeHtml(verdict.reason)})` : ""}`
            : "✓ Đúng")
        : "✕ Sai";
      const overrideBtnHtml = studio.testSubmitted && !correct && q.type === "write"
        ? `<button type="button" class="button button-outline button-small test-override-btn" data-test-override="${q.id}" title="Tự xác nhận đáp án của bạn đúng nghĩa">✓ Tôi đã trả lời đúng</button>`
        : "";

      const keyHtml = studio.testSubmitted ? `
        <div class="test-answer-key ${correct ? (verdict?.exact === false ? "is-near" : "is-ok") : "is-err"}">
          <div class="test-answer-key-main">
            <strong>${statusText}</strong> ·
            <span lang="ja">${escapeHtml(e.japanese)}</span>
            ${e.reading ? `(<span lang="ja">${escapeHtml(e.reading)}</span>)` : ""}
            ${hv ? `· <span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
            · ${escapeHtml(e.vietnamese || "")}
          </div>
          ${overrideBtnHtml}
        </div>` : "";

      return `
        <article class="test-q-card ${studio.testSubmitted ? (correct ? "is-ok" : "is-err") : ""}">
          <div class="test-q-head"><span class="test-type-badge ${typeBadgeCls}">Câu ${idx + 1} · ${typeLabel}</span><button type="button" class="fc-star-btn ${e.starred ? "is-active" : ""}" data-studio-star="${e.id}">${e.starred ? "★" : "☆"}</button></div>
          ${promptHtml}
          ${controlHtml}
          ${keyHtml}
        </article>`;
    }).join("");

    return `
      <div class="test-sheet">
        ${resultBanner}
        <div class="test-sheet-list">${itemsHtml}</div>
        ${!studio.testSubmitted ? `<div class="test-submit-bar">
          <button type="button" class="button button-outline" data-test-new ${studio.testSubmitting ? "disabled" : ""}>Đổi cấu hình đề</button>
          <button type="button" class="button button-primary" data-test-submit ${studio.testSubmitting ? "disabled" : ""}>${studio.testSubmitting ? `<span class="ui-spinner" aria-hidden="true"></span><span>Đang chấm &amp; kiểm tra gần nghĩa…</span>` : "✓ Nộp bài &amp; Chấm điểm"}</button>
        </div>` : ""}
      </div>`;
  }

  /* =================================================================
     EVENT DELEGATION
     ================================================================= */
  function handleClick(event) {
    const modeBtn = event.target.closest("[data-studio-mode]");
    if (modeBtn) {
      clearLearnAutoTimer();
      studio.mode = modeBtn.dataset.studioMode;
      renderStudio();
      return;
    }

    const scopeBtn = event.target.closest("[data-studio-scope]");
    if (scopeBtn) {
      clearLearnAutoTimer();
      studio.scope = scopeBtn.dataset.studioScope;
      studio.learnKey = "";
      studio.dictKey = "";
      studio.khKey = "";
      studio.testQuestions = [];
      renderStudio();
      return;
    }

    const starBtn = event.target.closest("[data-studio-star]");
    if (starBtn) {
      event.stopPropagation();
      toggleVocabStar(starBtn.dataset.studioStar);
      return;
    }

    const speakBtn = event.target.closest("[data-studio-speak]");
    if (speakBtn) {
      speakWithRate(speakBtn.dataset.studioSpeak, studio.rate);
      return;
    }

    const rateBtn = event.target.closest("[data-studio-rate]");
    if (rateBtn) {
      studio.rate = Number(rateBtn.dataset.studioRate) || 1.0;
      renderStudio();
      return;
    }

    const ankiBtn = event.target.closest("[data-studio-anki]");
    if (ankiBtn) {
      submitAnkiReview(ankiBtn.dataset.studioAnki, ankiBtn.dataset.rate);
      return;
    }

    // LEARN MODE SETTINGS DRAWER & TYPE SWITCH
    if (event.target.closest("[data-learn-settings-toggle]")) {
      studio.learnSettingsOpen = !studio.learnSettingsOpen;
      renderStudio();
      return;
    }

    if (event.target.closest("[data-learn-apply-settings]")) {
      const countEl = $("#learn-cfg-count");
      const timeEl = $("#learn-cfg-time");
      const stratEl = $("#learn-cfg-strategy");
      const speakEl = $("#learn-cfg-autospeak");
      if (countEl) {
        studio.learnCount = countEl.value === "all" ? "all" : (Number(countEl.value) || 15);
        writeLearnPref("kotoba_learn_count", studio.learnCount);
      }
      if (timeEl) {
        studio.learnTimePerQ = Number(timeEl.value) || 0;
        writeLearnPref("kotoba_learn_time", studio.learnTimePerQ);
      }
      if (stratEl) {
        studio.learnStrategy = stratEl.value || "smart";
        writeLearnPref("kotoba_learn_strategy", studio.learnStrategy);
      }
      if (speakEl) {
        studio.learnAutoSpeak = speakEl.value === "on";
        writeLearnPref("kotoba_learn_autospeak_v2", studio.learnAutoSpeak ? "on" : "off");
      }
      studio.learnSettingsOpen = false;
      initLearnQueue(getStudioEntries());
      renderStudio();
      toast("Đã áp dụng cấu hình Học thích ứng mới.", "success", 2200);
      return;
    }

    const learnTypeBtn = event.target.closest("[data-learn-type]");
    if (learnTypeBtn) {
      const rawType = learnTypeBtn.dataset.learnType;
      const nextType = (rawType === "mcq-only" || rawType === "write-only") ? rawType : "mixed";
      if (studio.learnModeType !== nextType) {
        studio.learnModeType = nextType;
        writeLearnPref("kotoba_learn_type", nextType);
        initLearnQueue(getStudioEntries());
        renderStudio();
        toast(nextType === "mcq-only"
          ? "Đã chuyển sang chế độ Chỉ trắc nghiệm."
          : (nextType === "write-only"
              ? "Đã chuyển sang chế độ Chỉ tự gõ nghĩa (nhớ chủ động)."
              : "Đã chuyển sang chế độ Trắc nghiệm + Tự gõ nghĩa."), "info", 2000);
      }
      return;
    }

    // LEARN REVIEW HISTORY NAVIGATION
    if (event.target.closest("[data-learn-review-prev]")) {
      clearLearnAutoTimer();
      if (studio.learnHistory.length) {
        studio.learnReviewIndex = studio.learnHistory.length - 1;
        ensureSentenceBreakdown(studio.learnHistory[studio.learnReviewIndex].entry);
        renderStudio();
      }
      return;
    }

    const revStep = event.target.closest("[data-learn-review-step]");
    if (revStep && studio.learnReviewIndex >= 0) {
      const delta = Number(revStep.dataset.learnReviewStep) || 0;
      const nextIdx = Math.max(0, Math.min(studio.learnHistory.length - 1, studio.learnReviewIndex + delta));
      studio.learnReviewIndex = nextIdx;
      ensureSentenceBreakdown(studio.learnHistory[nextIdx].entry);
      renderStudio();
      return;
    }

    if (event.target.closest("[data-learn-review-exit]")) {
      studio.learnReviewIndex = -1;
      renderStudio();
      return;
    }

    if (event.target.closest("[data-learn-auto-toggle]")) {
      studio.learnAutoEnabled = !studio.learnAutoEnabled;
      try {
        localStorage.setItem("kotoba_learn_auto_advance", studio.learnAutoEnabled ? "on" : "off");
      } catch {}
      if (!studio.learnAutoEnabled) {
        clearLearnAutoTimer();
      } else if (studio.learnAnswered && studio.learnLastCorrect && studio.learnReviewIndex < 0) {
        startLearnAutoAdvance(3);
      }
      renderStudio();
      toast(studio.learnAutoEnabled
        ? "Đã bật tự chuyển sau 3 giây (tự chờ tải giải thích xong)."
        : "Đã tắt tự chuyển 3s — bạn chủ động bấm Tiếp theo hoặc nhấn Enter.", "info", 2400);
      return;
    }

    if (event.target.closest("[data-learn-pause-auto]")) {
      studio.learnAutoPaused = !studio.learnAutoPaused;
      if (!studio.learnAutoPaused && !studio.learnAutoTimerId && !studio.learnAutoWaitingBreakdown && studio.learnAutoEnabled) {
        startLearnAutoCountdown(Math.max(1, studio.learnAutoRemaining || 3));
      }
      renderStudio();
      return;
    }

    // LEARN MODE
    const learnMcq = event.target.closest("[data-learn-mcq]");
    if (learnMcq && studio.learnActive && !studio.learnAnswered) {
      stopLearnQuestionTimer();
      const e = studio.learnActive.entry;
      const chosenId = learnMcq.dataset.learnMcq;
      const ok = String(chosenId) === String(e.id);
      studio.learnAnswered = true;
      studio.learnLastCorrect = ok;
      studio.learnTimedOut = false;
      studio.learnChosenOptionId = chosenId;
      studio.learnHistory.push({
        entry: e,
        stage: "mcq",
        isCorrect: ok,
        chosenId,
        options: [...studio.learnOptions]
      });
      if (ok) {
        studio.learnCorrect++;
        studio.learnStreak = (studio.learnStreak || 0) + 1;
        if (studio.learnModeType === "mcq-only") {
          studio.learnActive.mastered = true;
          submitAnkiReview(e.id, "GOOD", { silent: true });
          window.recordVocabReward?.({ entryId: e.id, gameMode: "adaptive-learn", combo: studio.learnCorrect });
        } else {
          studio.learnActive.stage = "write";
        }
        startLearnAutoAdvance(3);
      } else {
        studio.learnWrong++;
        studio.learnStreak = 0;
        requeueLearnItemAfterTwo(studio.learnActive);
        submitAnkiReview(e.id, "AGAIN", { silent: true });
      }
      window.kotobaSound?.playQuizOutcome(ok, studio.learnStreak);
      if (studio.learnAutoSpeak) {
        const delayMs = window.kotobaSound?.isEnabled?.() ? 240 : 0;
        setTimeout(() => speakWithRate(e.japanese, studio.rate), delayMs);
      }
      renderStudio();
      ensureSentenceBreakdown(e);
      return;
    }

    if (event.target.closest("[data-learn-override]")) {
      if (studio.learnActive && studio.learnAnswered && !studio.learnLastCorrect) {
        const e = studio.learnActive.entry;
        studio.learnLastCorrect = true;
        studio.learnMatchNote = "✓ Đã ghi nhận đúng theo tự chấm";
        studio.learnActive.mastered = true;
        studio.learnCorrect++;
        studio.learnWrong = Math.max(0, studio.learnWrong - 1);
        studio.learnStreak = (studio.learnStreak || 0) + 1;
        const lastHist = studio.learnHistory[studio.learnHistory.length - 1];
        if (lastHist && String(lastHist.entry.id) === String(e.id)) {
          lastHist.isCorrect = true;
          lastHist.overridden = true;
        }
        submitAnkiReview(e.id, "GOOD", { silent: true });
        window.kotobaSound?.playQuizOutcome(true, studio.learnStreak);
        startLearnAutoAdvance(3);
        renderStudio();
        toast("Đã ghi nhận câu trả lời là Đúng.", "success", 2000);
      }
      return;
    }

    if (event.target.closest("[data-learn-next]")) {
      advanceLearnQuestion();
      return;
    }

    if (event.target.closest("[data-learn-restart]")) {
      initLearnQueue(getStudioEntries());
      renderStudio();
      return;
    }

    // DICTATION MODE
    const dictPlay = event.target.closest("[data-dict-play]");
    if (dictPlay && studio.dictList[studio.dictIndex]) {
      speakWithRate(currentDictAudioText(studio.dictList[studio.dictIndex]), Number(dictPlay.dataset.dictPlay) || studio.rate);
      return;
    }

    if (event.target.closest("[data-dict-next]")) {
      studio.dictIndex++;
      studio.dictAnswered = false;
      studio.dictUserInput = "";
      renderStudio();
      if (studio.dictIndex >= studio.dictList.length) {
        finishStudioActivity({
          gameMode: "dictation",
          title: "Hoàn thành Nghe chép chính tả!",
          correctCount: studio.dictCorrect,
          totalCount: studio.dictList.length,
          onRestart: () => {
            initDictation(getStudioEntries());
            renderStudio();
          }
        });
      } else {
        setTimeout(() => $("#studio-dict-input")?.focus(), 40);
      }
      return;
    }

    if (event.target.closest("[data-dict-restart]")) {
      initDictation(getStudioEntries());
      renderStudio();
      return;
    }

    // KANJI -> HIRAGANA MODE
    const khModeBtn = event.target.closest("[data-kh-mode]");
    if (khModeBtn) {
      const nextMode = khModeBtn.dataset.khMode === "mcq" ? "mcq" : "type";
      if (studio.khMode !== nextMode) {
        studio.khMode = nextMode;
        studio.khOptions = [];
        studio.khPickedReading = "";
        renderStudio();
      }
      return;
    }

    const khMcqBtn = event.target.closest("[data-kh-mcq]");
    if (khMcqBtn && !studio.khAnswered && studio.khList[studio.khIndex]) {
      const e = studio.khList[studio.khIndex];
      const picked = khMcqBtn.dataset.khMcq || "";
      const target = (e.reading || e.japanese || "").trim();
      const ok = Boolean(picked) && normalizeToHiragana(picked) === normalizeToHiragana(target);
      studio.khAnswered = true;
      studio.khLastCorrect = ok;
      studio.khPickedReading = picked;
      if (ok) {
        studio.khCorrect++;
        studio.khStreak++;
        window.recordVocabReward?.({ entryId: e.id, gameMode: "kanji-hira", combo: studio.khStreak });
      } else {
        studio.khStreak = 0;
      }
      window.kotobaSound?.playQuizOutcome(ok, studio.khStreak);
      if (studio.learnAutoSpeak) speakWithRate(e.japanese, studio.rate);
      submitAnkiReview(e.id, ok ? "GOOD" : "AGAIN", { silent: true });
      renderStudio();
      return;
    }

    if (event.target.closest("[data-kh-hint-toggle]")) {
      studio.khShowHint = !studio.khShowHint;
      renderStudio();
      return;
    }

    if (event.target.closest("[data-kh-next]")) {
      studio.khIndex++;
      studio.khAnswered = false;
      studio.khUserInput = "";
      studio.khOptions = [];
      studio.khPickedReading = "";
      renderStudio();
      if (studio.khIndex >= studio.khList.length) {
        finishStudioActivity({
          gameMode: "kanji-hira",
          title: "Hoàn thành luyện Kanji → Hiragana!",
          correctCount: studio.khCorrect,
          totalCount: studio.khList.length,
          onRestart: () => {
            initKanjiHira(getStudioEntries());
            renderStudio();
          }
        });
      } else if (studio.khMode === "type") {
        setTimeout(() => $("#studio-kh-input")?.focus(), 40);
      }
      return;
    }

    if (event.target.closest("[data-kh-restart]")) {
      initKanjiHira(getStudioEntries());
      renderStudio();
      return;
    }

    // TEST MODE -> Launch unified Focus Quiz UI (matching Quizlet/Mazii focus layout)
    if (event.target.closest("[data-test-generate]")) {
      const entries = getStudioEntries();
      const basePool = getStudioBaseEntries();
      buildTestQuestions(entries, basePool);
      if (window.kotobaFocusQuiz && typeof window.kotobaFocusQuiz.open === "function" && studio.testQuestions.length) {
        const launchStudioFocusQuiz = (questionsList, titleText) => {
          const allStudy = typeof studyVocabulary === "function" ? studyVocabulary() : basePool;
          window.kotobaFocusQuiz.open({
            title: titleText,
            bookName: state.studyBook || "Sổ từ của bạn",
            mode: "test",
            questions: questionsList,
            pool: basePool.length >= 2 ? basePool : allStudy,
            onAnswer: ({ entry, isCorrect }) => {
              if (!entry) return;
              submitAnkiReview(entry.id, isCorrect ? "GOOD" : "AGAIN", { silent: true });
              if (!isCorrect && (entry.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED") {
                entry.masteryStatus = "UNLEARNED";
                api(`/api/vocabulary/${encodeURIComponent(entry.id)}/mastery`, {
                  method: "POST",
                  background: true,
                  body: JSON.stringify({ masteryStatus: "UNLEARNED" })
                }).catch(() => {});
              }
            },
            onRetryWrong: (wrongEntries) => {
              buildTestQuestions(entries, basePool, wrongEntries);
              launchStudioFocusQuiz(studio.testQuestions, `Làm lại ${wrongEntries.length} từ sai · ${state.studyBook || "Kiểm tra"}`);
            },
            onContinueStudy: () => {
              if (typeof setVocabTab === "function") setVocabTab("cards");
            },
            onReviewUnlearned: () => {
              if (typeof setVocabTab === "function") setVocabTab("cards");
              $("#fc-review-weak-btn")?.click();
            },
            getBookStats: () => {
              const bookEntries = allStudy.length ? allStudy : entries;
              const mastered = bookEntries.filter((x) => (x.masteryStatus || "UNLEARNED").toUpperCase() === "MASTERED").length;
              const unlearned = Math.max(0, bookEntries.length - mastered);
              return { total: bookEntries.length, mastered, unlearned, unseen: 0 };
            }
          });
        };
        launchStudioFocusQuiz(studio.testQuestions, `Kiểm tra · ${state.studyBook || "Từ vựng"}`);
        studio.testQuestions = [];
      } else {
        renderStudio();
      }
      return;
    }

    if (event.target.closest("[data-test-new]")) {
      studio.testQuestions = [];
      studio.testSubmitted = false;
      renderStudio();
      return;
    }

    const playSlow = event.target.closest("[data-test-play-slow]");
    if (playSlow) {
      speakWithRate(playSlow.dataset.testPlaySlow, 0.75);
      return;
    }

    const pick = event.target.closest("[data-test-pick]");
    if (pick && !studio.testSubmitted) {
      studio.testAnswers[pick.dataset.testPick] = pick.dataset.value;
      window.kotobaSound?.play("click");
      renderStudio();
      return;
    }

    const overrideTestBtn = event.target.closest("[data-test-override]");
    if (overrideTestBtn && studio.testSubmitted) {
      const qId = overrideTestBtn.dataset.testOverride;
      const q = studio.testQuestions.find((item) => item.id === qId);
      if (q && studio.testVerdicts[qId] && !studio.testVerdicts[qId].correct) {
        studio.testVerdicts[qId] = {
          correct: true,
          exact: false,
          method: "override",
          reason: "Bạn ghi nhận đúng"
        };
        studio.testScore = studio.testQuestions.filter((item) => isTestQuestionCorrect(item, studio.testAnswers[item.id])).length;
        submitAnkiReview(q.entry.id, "GOOD", { silent: true });
        window.kotobaSound?.playQuizOutcome(true, 1);
        renderStudio();
        toast("Đã cập nhật câu hỏi thành Đúng.", "success", 1800);
      }
      return;
    }

    if (event.target.closest("[data-test-submit]")) {
      if (studio.testSubmitting || studio.testSubmitted) return;
      const finalizeTestGrading = () => {
        let score = 0;
        const correctEntries = [];
        studio.testQuestions.forEach((q) => {
          const ok = Boolean(studio.testVerdicts[q.id]?.correct);
          if (ok) {
            score++;
            correctEntries.push(q.entry);
          }
          submitAnkiReview(q.entry.id, ok ? "GOOD" : "AGAIN", { silent: true });
        });
        studio.testScore = score;
        studio.testSubmitting = false;
        studio.testSubmitted = true;
        renderStudio();
        const total = studio.testQuestions.length;
        if (total > 0) {
          window.kotobaSound?.play(score / total >= 0.5 ? "victory" : "wrong");
        }
        const rewardCalls = correctEntries.slice(0, 10).map((entry, idx) =>
          window.recordVocabReward?.({ entryId: entry.id, gameMode: "quizlet-test", combo: idx + 1 })
        );
        Promise.all(rewardCalls).then(async (rewards) => {
          const ptsFromAnswers = rewards.reduce((sum, r) => sum + (Number(r?.awardedPoints) || 0), 0);
          const bonusRes = typeof recordGameSessionBonus === "function"
            ? await recordGameSessionBonus({ gameMode: "quizlet-test", correctCount: score, totalCount: total })
            : null;
          const totalPts = ptsFromAnswers + (Number(bonusRes?.awardedPoints) || 0);
          window.refreshDashboardStats?.({ triggerCelebration: true });
          if (typeof window.showQuizCompletionCelebration === "function") {
            window.showQuizCompletionCelebration({
              eyebrow: "QUIZLET TEST · HOÀN THÀNH",
              title: "Đã hoàn thành bài kiểm tra!",
              correctCount: score,
              totalCount: total,
              xpEarned: totalPts,
              pointsEarned: totalPts,
              primaryLabel: "＋ Tạo đề mới",
              onPrimary: () => {
                studio.testQuestions = [];
                studio.testVerdicts = {};
                studio.testSubmitted = false;
                renderStudio();
              },
              secondaryLabel: "Xem chi tiết đáp án"
            });
          }
        });
        toast(`Đã chấm xong: ${score}/${total} câu đúng!`, score / total >= 0.7 ? "success" : "info");
      };

      studio.testVerdicts = {};
      const aiPending = [];
      studio.testQuestions.forEach((q) => {
        const rawAns = String(studio.testAnswers[q.id] || "").trim();
        const localVerdict = evaluateTestQuestionLocal(q, rawAns);
        studio.testVerdicts[q.id] = localVerdict;
        if (!localVerdict.correct && q.type === "write" && rawAns.length >= 2 && (q.entry.vietnamese || "").trim() && !/[\u3040-\u30ff\u4e00-\u9faf]/.test(rawAns)) {
          aiPending.push({
            id: q.id,
            japanese: q.entry.japanese || "",
            expectedMeaning: q.entry.vietnamese || "",
            userAnswer: rawAns
          });
        }
      });

      if (!aiPending.length) {
        finalizeTestGrading();
        return;
      }

      studio.testSubmitting = true;
      renderStudio();
      verifyMeaningsWithAi(aiPending).then((aiMap) => {
        aiMap.forEach((v, qId) => {
          if (v && v.correct) {
            studio.testVerdicts[qId] = v;
          }
        });
      }).finally(() => {
        finalizeTestGrading();
      });
      return;
    }

    if (event.target.closest("[data-test-retry-wrong]")) {
      const wrongEntries = studio.testQuestions
        .filter((q) => !isTestQuestionCorrect(q, studio.testAnswers[q.id]))
        .map((q) => q.entry);
      if (wrongEntries.length) {
        buildTestQuestions(getStudioEntries(), getStudioBaseEntries(), wrongEntries);
        renderStudio();
      }
    }
  }

  function requeueLearnItemAfterTwo(item) {
    const idx = studio.learnQueue.indexOf(item);
    if (idx === -1) return;
    studio.learnQueue.splice(idx, 1);
    const insertAt = Math.min(studio.learnQueue.length, idx + 2);
    studio.learnQueue.splice(insertAt, 0, item);
  }

  function handleSubmit(event) {
    if (event.target.id === "studio-learn-write-form") {
      event.preventDefault();
      if (!studio.learnActive || studio.learnAnswered || studio.learnCheckingMeaning) return;
      stopLearnQuestionTimer();
      const val = ($("#studio-learn-input")?.value || "").trim();
      studio.learnPendingInput = val;
      const item = studio.learnActive;
      const e = item.entry;
      const meaningEval = evaluateMeaningAnswer(e.vietnamese, val);
      const readingMatch = Boolean(val) && (
        normalizeToHiragana(val) === normalizeToHiragana(e.reading || "")
        || normalizeToHiragana(val) === normalizeToHiragana(e.japanese || "")
      );

      const finishLearnWrite = (ok, matchNote = "") => {
        studio.learnCheckingMeaning = false;
        studio.learnAnswered = true;
        studio.learnLastCorrect = ok;
        studio.learnTimedOut = false;
        studio.learnMatchNote = matchNote;
        studio.learnHistory.push({ entry: e, stage: "write", isCorrect: ok, userAnswer: val });
        if (ok) {
          studio.learnCorrect++;
          studio.learnStreak = (studio.learnStreak || 0) + 1;
          item.mastered = true;
          submitAnkiReview(e.id, "GOOD", { silent: true });
          window.recordVocabReward?.({ entryId: e.id, gameMode: "adaptive-learn", combo: studio.learnCorrect });
          startLearnAutoAdvance(3);
        } else {
          studio.learnWrong++;
          studio.learnStreak = 0;
          requeueLearnItemAfterTwo(item);
          submitAnkiReview(e.id, "AGAIN", { silent: true });
        }
        window.kotobaSound?.playQuizOutcome(ok, studio.learnStreak);
        if (studio.learnAutoSpeak) {
          const delayMs = window.kotobaSound?.isEnabled?.() ? 240 : 0;
          setTimeout(() => speakWithRate(e.japanese, studio.rate), delayMs);
        }
        renderStudio();
        ensureSentenceBreakdown(e);
      };

      if (readingMatch || meaningEval.matched) {
        const note = !readingMatch && meaningEval.matched && !meaningEval.exact
          ? `✓ Gần đúng · Chấp nhận${meaningEval.reason ? ` (${meaningEval.reason})` : ""}`
          : "";
        finishLearnWrite(true, note);
        return;
      }

      if (val.length >= 2 && (e.vietnamese || "").trim() && !/[\u3040-\u30ff\u4e00-\u9faf]/.test(val)) {
        studio.learnCheckingMeaning = true;
        renderStudio();
        verifyMeaningsWithAi([{
          id: String(e.id),
          japanese: e.japanese || "",
          expectedMeaning: e.vietnamese || "",
          userAnswer: val
        }]).then((aiMap) => {
          if (studio.learnActive !== item || studio.learnAnswered) return;
          const verdict = aiMap.get(String(e.id));
          if (verdict?.correct) {
            finishLearnWrite(true, `✓ Chấp nhận đồng nghĩa${verdict.reason ? ` (${verdict.reason})` : ""}`);
          } else {
            finishLearnWrite(false, "");
          }
        }).catch(() => {
          if (studio.learnActive === item && !studio.learnAnswered) {
            finishLearnWrite(false, "");
          }
        });
        return;
      }

      finishLearnWrite(false, "");
      return;
    }

    if (event.target.id === "studio-dict-form") {
      event.preventDefault();
      if (studio.dictAnswered || !studio.dictList[studio.dictIndex]) return;
      const e = studio.dictList[studio.dictIndex];
      const cloze = buildExampleCloze(e);
      const raw = ($("#studio-dict-input")?.value || "").trim();
      studio.dictUserInput = raw;
      const normIn = normalizeToHiragana(raw);
      const coreJp = stripParentheticalNotes(e.japanese);
      const ok = Boolean(normIn) && (
        normIn === normalizeToHiragana(e.japanese)
        || (Boolean(coreJp) && normIn === normalizeToHiragana(coreJp))
        || (Boolean(e.reading) && normIn === normalizeToHiragana(e.reading))
        || (Boolean(cloze?.matchedText) && normIn === normalizeToHiragana(cloze.matchedText))
        || (Boolean(cloze?.fullJa) && normIn === normalizeToHiragana(cloze.fullJa))
      );
      studio.dictAnswered = true;
      studio.dictLastCorrect = ok;
      if (ok) {
        studio.dictCorrect++;
        studio.dictStreak = (studio.dictStreak || 0) + 1;
        window.recordVocabReward?.({ entryId: e.id, gameMode: "dictation", combo: studio.dictCorrect });
      } else {
        studio.dictStreak = 0;
      }
      window.kotobaSound?.playQuizOutcome(ok, studio.dictStreak);
      submitAnkiReview(e.id, ok ? "GOOD" : "AGAIN", { silent: true });
      ensureSentenceBreakdown(e);
      renderStudio();
      return;
    }

    if (event.target.id === "studio-kh-form") {
      event.preventDefault();
      if (studio.khAnswered || !studio.khList[studio.khIndex]) return;
      const e = studio.khList[studio.khIndex];
      const raw = ($("#studio-kh-input")?.value || "").trim();
      studio.khUserInput = raw;
      const target = (e.reading || e.japanese || "").trim();
      const ok = Boolean(raw) && normalizeToHiragana(raw) === normalizeToHiragana(target);
      studio.khAnswered = true;
      studio.khLastCorrect = ok;
      if (ok) {
        studio.khCorrect++;
        studio.khStreak++;
        window.recordVocabReward?.({ entryId: e.id, gameMode: "kanji-hira", combo: studio.khStreak });
      } else {
        studio.khStreak = 0;
      }
      window.kotobaSound?.playQuizOutcome(ok, studio.khStreak);
      if (studio.learnAutoSpeak) speakWithRate(e.japanese, studio.rate);
      submitAnkiReview(e.id, ok ? "GOOD" : "AGAIN", { silent: true });
      renderStudio();
    }
  }

  function handleChange(event) {
    if (event.target.id === "studio-book-select") {
      clearLearnAutoTimer();
      studio.learnKey = "";
      studio.dictKey = "";
      studio.khKey = "";
      studio.testQuestions = [];
      if (window.kotobaVocabTextbooks?.handleSelectChangeValue?.(event.target.value)) {
        renderStudio();
        return;
      }
      if (typeof window.kotobaSetActiveVocabBook === "function") {
        window.kotobaSetActiveVocabBook(event.target.value);
      } else {
        state.studyBook = event.target.value;
        state.deckFilter = event.target.value;
        renderStudio();
      }
      return;
    }
    if (event.target.id === "learn-cfg-autospeak") {
      studio.learnAutoSpeak = event.target.value === "on";
      writeLearnPref("kotoba_learn_autospeak_v2", studio.learnAutoSpeak ? "on" : "off");
      return;
    }
    if (event.target.id === "test-count-select") {
      studio.testConfig.count = event.target.value === "all" ? "all" : Number(event.target.value) || 10;
      return;
    }
    const typeCb = event.target.closest("[data-test-type]");
    if (typeCb) {
      studio.testConfig.types[typeCb.dataset.testType] = typeCb.checked;
    }
  }

  function handleInput(event) {
    const ti = event.target.closest("[data-test-input]");
    if (ti && !studio.testSubmitted) {
      const qId = ti.dataset.testInput;
      studio.testAnswers[qId] = ti.value;
      const q = studio.testQuestions.find((item) => item.id === qId);
      const warnEl = document.querySelector(`[data-test-warn="${qId}"]`);
      if (q && warnEl) {
        const msg = detectInputScriptMismatch(q.type, ti.value);
        warnEl.textContent = msg;
        warnEl.hidden = !msg;
      }
      return;
    }
    if (event.target.id === "studio-kh-input") {
      studio.khUserInput = event.target.value;
      const warnEl = $("#kh-script-warn");
      if (warnEl) {
        const msg = detectInputScriptMismatch("kh", event.target.value);
        warnEl.textContent = msg;
        warnEl.hidden = !msg;
      }
    }
  }

  function handleKeydown(event) {
    const vocabView = $("#view-vocabulary");
    if (!vocabView?.classList.contains("active") || state.vocabTab !== "study") return;
    const active = document.activeElement;
    const typing = active && (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable);

    if (studio.mode === "dictation" && !typing) {
      const cur = studio.dictList[studio.dictIndex];
      if (!cur) return;
      if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        speakWithRate(currentDictAudioText(cur), studio.rate);
      } else if (event.key === "s" || event.key === "S") {
        event.preventDefault();
        speakWithRate(currentDictAudioText(cur), 0.75);
      }
    }

    if (studio.mode === "learn" && studio.learnAnswered && studio.learnReviewIndex < 0 && !typing) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        advanceLearnQuestion();
        return;
      }
    }

    if (studio.mode === "learn" && studio.learnActive?.stage === "mcq" && !studio.learnAnswered && !typing) {
      const idx = Number(event.key) - 1;
      if (idx >= 0 && idx < studio.learnOptions.length) {
        const opt = studio.learnOptions[idx];
        const btn = document.querySelector(`[data-learn-mcq="${opt.id}"]`);
        btn?.click();
      }
    }

    if (studio.mode === "kanji-hira" && !typing) {
      if (studio.khAnswered && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        document.querySelector("[data-kh-next]")?.click();
        return;
      }
      if (studio.khMode === "mcq" && !studio.khAnswered) {
        const idx = Number(event.key) - 1;
        if (idx >= 0 && idx < studio.khOptions.length) {
          document.querySelectorAll("[data-kh-mcq]")[idx]?.click();
        }
      }
    }
  }

  function handleBreakdownHover(event) {
    if (studio.mode !== "learn" || !studio.learnAnswered || !studio.learnAutoEnabled || studio.learnAutoPaused) return;
    const inside = Boolean(event.target.closest(".studio-breakdown-box"));
    if (inside && !studio.learnAutoHoverPaused) {
      studio.learnAutoHoverPaused = true;
      updateLearnAutoCountdownLabel();
    } else if (!inside && studio.learnAutoHoverPaused) {
      const related = event.relatedTarget;
      if (!related || !related.closest || !related.closest(".studio-breakdown-box")) {
        studio.learnAutoHoverPaused = false;
        updateLearnAutoCountdownLabel();
      }
    }
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("submit", handleSubmit);
  document.addEventListener("change", handleChange);
  document.addEventListener("input", handleInput);
  document.addEventListener("keydown", handleKeydown);
  document.addEventListener("mouseover", handleBreakdownHover);
  document.addEventListener("mouseout", (event) => {
    if (!studio.learnAutoHoverPaused) return;
    const fromBox = event.target.closest?.(".studio-breakdown-box");
    const toBox = event.relatedTarget?.closest?.(".studio-breakdown-box");
    if (fromBox && !toBox) {
      studio.learnAutoHoverPaused = false;
      updateLearnAutoCountdownLabel();
    }
  });

  window.renderQuizletAnkiStudio = renderStudio;
})();
