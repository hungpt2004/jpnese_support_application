const translationState = {
  // Generator selection
  level: "N2",
  passageType: "tanbun",
  // List filters
  scopeMode: "month", // month | date | all
  month: "",
  selectedDate: "",
  today: "",
  filterType: "ALL",
  filterLevel: "ALL",
  filterStatus: "ALL",
  // Quota
  dailyFreeLimit: 2,
  dailyUsedCount: 0,
  dailyFreeRemaining: 2,
  extraCostCoins: 100,
  nextRequiresCoins: false,
  pointsBalance: 0,
  // Data & workspace
  cards: [],
  availableDates: [],
  activeExercise: null,
  activeVocabList: [],
  activeVocabLevelFilter: "ALL",
  compareViewMode: "diff", // diff | side-by-side
  hintsVisible: true,
  resultOpen: false,
  cacheByKey: new Map(),
  lastRenderedKey: "",
  furiganaEnabled: (() => {
    try { return localStorage.getItem("kotoba_trans_furigana") !== "off"; } catch { return true; }
  })(),
  jlptColorsEnabled: (() => {
    try { return localStorage.getItem("kotoba_trans_jlpt_colors") !== "off"; } catch { return true; }
  })()
};

const JLPT_LEVEL_META = {
  N5: { code: "N5", label: "N5 · Cơ bản", short: "Cơ bản", cls: "jlpt-n5" },
  N4: { code: "N4", label: "N4 · Sơ cấp", short: "Sơ cấp", cls: "jlpt-n4" },
  N3: { code: "N3", label: "N3 · Trung cấp", short: "Trung cấp", cls: "jlpt-n3" },
  N2: { code: "N2", label: "N2 · Trung-cao", short: "Trung-cao", cls: "jlpt-n2" },
  N1: { code: "N1", label: "N1 · Cao cấp", short: "Cao cấp", cls: "jlpt-n1" }
};
const JLPT_LEVEL_ORDER = ["N5", "N4", "N3", "N2", "N1"];

function normalizeJlptTag(raw, fallback = "N2") {
  const upper = String(raw || "").trim().toUpperCase();
  return JLPT_LEVEL_META[upper] ? upper : (JLPT_LEVEL_META[fallback] ? fallback : "N2");
}

function currentYearMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function currentLocalDateKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function shiftYearMonth(monthKey, delta) {
  const [y, m] = (monthKey || currentYearMonthKey()).split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatShortViDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

function formatDayMonth(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
  const [, m, d] = isoDate.split("-");
  return `${d}/${m}`;
}

function hasFuriganaMarkup(text) {
  return /[\u4e00-\u9faf\u3400-\u4dbf々ヶヵ]+[\[［][\u3040-\u30ffー]+[\]］]/.test(String(text || ""));
}

function buildMergedExerciseVocabulary(exercise) {
  const map = new Map();
  const fallbackLvl = normalizeJlptTag(exercise?.jlptLevel, "N2");
  const rawVocab = Array.isArray(exercise?.vocabulary) ? exercise.vocabulary : [];
  const rawHints = Array.isArray(exercise?.hints) ? exercise.hints : [];

  rawVocab.forEach((v) => {
    const word = String(v?.word || "").trim();
    const meaningVi = String(v?.meaningVi || v?.meaning || "").trim();
    if (!word || !meaningVi || map.has(word)) return;
    const hasKanji = /[\u4e00-\u9faf\u3400-\u4dbf々]/.test(word);
    const hv = hasKanji ? (v.hanViet || (typeof window.kotobaLookupHanViet === "function" ? window.kotobaLookupHanViet(word) : "") || "") : "";
    map.set(word, {
      word,
      reading: String(v.reading || "").trim(),
      hanViet: String(hv).trim(),
      jlptLevel: normalizeJlptTag(v.jlptLevel || v.level, fallbackLvl),
      meaningVi,
      partOfSpeech: String(v.partOfSpeech || "").trim()
    });
  });

  rawHints.forEach((h) => {
    const word = String(h?.term || "").trim();
    const meaningVi = String(h?.meaning || "").trim();
    if (!word || !meaningVi || map.has(word)) return;
    const hasKanji = /[\u4e00-\u9faf\u3400-\u4dbf々]/.test(word);
    const hv = hasKanji ? (h.hanViet || (typeof window.kotobaLookupHanViet === "function" ? window.kotobaLookupHanViet(word) : "") || "") : "";
    map.set(word, {
      word,
      reading: String(h.reading || "").trim(),
      hanViet: String(hv).trim(),
      jlptLevel: normalizeJlptTag(h.jlptLevel || h.level, fallbackLvl),
      meaningVi,
      partOfSpeech: "Từ khóa"
    });
  });

  return Array.from(map.values());
}

/**
 * Composes Furigana <ruby><rt> annotations AND JLPT N5-N1 color highlights safely
 * without ever splitting a <ruby> tag or breaking XSS escaping.
 */
function renderJapaneseWithFuriganaHtml(rubyText, plainText, vocabList = []) {
  const source = String(rubyText || plainText || "").trim();
  if (!source) return "";

  const units = [];
  const tokenRegex = /([\u4e00-\u9faf\u3400-\u4dbf々ヶヵ]+)[\[［]([\u3040-\u30ffー]+)[\]］]|([\s\S])/g;
  let plainCursor = 0;
  let match;
  while ((match = tokenRegex.exec(source)) !== null) {
    if (match[1] !== undefined) {
      const base = match[1];
      const rt = match[2];
      units.push({
        text: base,
        html: `<ruby>${escapeHtml(base)}<rt>${escapeHtml(rt)}</rt></ruby>`,
        start: plainCursor,
        end: plainCursor + base.length
      });
      plainCursor += base.length;
    } else {
      const ch = match[3];
      units.push({
        text: ch,
        html: escapeHtml(ch),
        start: plainCursor,
        end: plainCursor + ch.length
      });
      plainCursor += ch.length;
    }
  }

  if (!Array.isArray(vocabList) || !vocabList.length) {
    return units.map((u) => u.html).join("");
  }

  const plainFull = units.map((u) => u.text).join("");
  const occupied = new Array(plainFull.length).fill(false);
  const indexedVocab = vocabList
    .map((v, idx) => ({ ...v, idx }))
    .filter((v) => v.word && v.word.length >= 1)
    .sort((a, b) => b.word.length - a.word.length);

  const spans = [];
  for (const item of indexedVocab) {
    let searchFrom = 0;
    while (searchFrom < plainFull.length) {
      const pos = plainFull.indexOf(item.word, searchFrom);
      if (pos === -1) break;
      const end = pos + item.word.length;
      let overlaps = false;
      for (let i = pos; i < end; i++) {
        if (occupied[i]) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        for (let i = pos; i < end; i++) occupied[i] = true;
        spans.push({ start: pos, end, item });
      }
      searchFrom = end;
    }
  }

  if (!spans.length) {
    return units.map((u) => u.html).join("");
  }
  spans.sort((a, b) => a.start - b.start);

  let html = "";
  let spanIdx = 0;
  for (let uIdx = 0; uIdx < units.length; ) {
    const unit = units[uIdx];
    while (spanIdx < spans.length && spans[spanIdx].end <= unit.start) {
      spanIdx++;
    }
    const curSpan = spans[spanIdx];
    if (curSpan && unit.start >= curSpan.start && unit.start < curSpan.end) {
      let groupHtml = "";
      while (uIdx < units.length && units[uIdx].start < curSpan.end) {
        groupHtml += units[uIdx].html;
        uIdx++;
      }
      const lvl = normalizeJlptTag(curSpan.item.jlptLevel);
      const cls = JLPT_LEVEL_META[lvl].cls;
      const tip = `${curSpan.item.word}${curSpan.item.reading ? ` (${curSpan.item.reading})` : ""} · ${lvl} · ${curSpan.item.meaningVi}`;
      html += `<span class="jlpt-hl ${cls}" data-trans-vocab-idx="${curSpan.item.idx}" tabindex="0" role="button" title="${escapeHtml(tip)}">${groupHtml}</span>`;
      spanIdx++;
    } else {
      html += unit.html;
      uIdx++;
    }
  }
  return html;
}

function syncTranslationQuotaFromPayload(data) {
  if (!data || typeof data !== "object") return;
  if (typeof data.dailyFreeLimit === "number") translationState.dailyFreeLimit = data.dailyFreeLimit;
  if (typeof data.dailyUsedCount === "number") translationState.dailyUsedCount = data.dailyUsedCount;
  if (typeof data.dailyFreeRemaining === "number") translationState.dailyFreeRemaining = data.dailyFreeRemaining;
  if (typeof data.extraCostCoins === "number") translationState.extraCostCoins = data.extraCostCoins;
  if (typeof data.nextRequiresCoins === "boolean") translationState.nextRequiresCoins = data.nextRequiresCoins;
  if (typeof data.pointsBalance === "number") {
    translationState.pointsBalance = data.pointsBalance;
    if (typeof syncWalletCoinsDisplay === "function") {
      syncWalletCoinsDisplay(data.pointsBalance);
    }
  }
  updateTranslationQuotaUI();
}

function updateTranslationQuotaUI() {
  const pill = $("#trans-quota-pill");
  const genBtn = $("#trans-generate-btn");
  const regenBtn = $("#trans-regen-btn");
  const cost = translationState.extraCostCoins || 100;
  const limit = translationState.dailyFreeLimit || 2;
  const used = translationState.dailyUsedCount || 0;
  const remaining = Math.max(0, translationState.dailyFreeRemaining ?? (limit - used));
  const needsCoins = Boolean(translationState.nextRequiresCoins || remaining <= 0);

  if (pill) {
    pill.classList.toggle("is-paid", needsCoins);
    pill.innerHTML = needsCoins
      ? `<span>Hôm nay: <strong>${used}/${limit}</strong> miễn phí · Tạo thêm <b>−${cost} xu</b> (Ví: ${translationState.pointsBalance} xu)</span>`
      : `<span>Hôm nay: <strong>${used}/${limit}</strong> bài · Còn <b>${remaining} lượt miễn phí</b></span>`;
  }

  if (genBtn && !genBtn.classList.contains("is-loading")) {
    genBtn.classList.toggle("is-coin-cost", needsCoins);
    genBtn.innerHTML = needsCoins
      ? `＋ Tạo bài dịch mới <span class="trans-coin-tag">−${cost} xu</span>`
      : `＋ Tạo bài dịch mới <span class="trans-free-tag">Miễn phí (${remaining}/${limit})</span>`;
  }

  if (regenBtn && !regenBtn.classList.contains("is-loading")) {
    regenBtn.innerHTML = needsCoins
      ? `↻ Tạo bài khác <span class="trans-coin-tag">−${cost} xu</span>`
      : `↻ Tạo bài khác`;
  }
}

function updateTranslationGenHint() {
  const hint = $("#trans-gen-hint");
  if (!hint) return;
  const cost = translationState.extraCostCoins || 100;
  const limit = translationState.dailyFreeLimit || 2;
  if (translationState.passageType === "news") {
    hint.innerHTML = `Lấy trực tiếp bản tin từ nguồn chính thức <strong>NHK NEWS WEB</strong> và biên tập theo cấp độ JLPT bạn chọn (tự động gắn Furigana + phân màu từ vựng N5–N1). Miễn phí <strong>${limit} bài/ngày</strong>; từ bài thứ ${limit + 1} tốn <strong>−${cost} xu</strong>.`;
  } else {
    hint.innerHTML = `AI tự chọn chủ đề thực tế đa dạng (xã hội, nghị luận, công việc, AI &amp; công nghệ…) đúng cấp độ JLPT, tự động gắn Furigana bằng Kuromoji + phân màu từ vựng N5–N1. Miễn phí <strong>${limit} bài/ngày</strong>; từ bài thứ ${limit + 1} tốn <strong>−${cost} xu</strong>.`;
  }
}

function syncScopeButtonsUI() {
  $("#trans-scope-today")?.classList.toggle("is-active", translationState.scopeMode === "date" && translationState.selectedDate === (translationState.today || currentLocalDateKey()));
  $("#trans-scope-month")?.classList.toggle("is-active", translationState.scopeMode === "month");
  $("#trans-scope-all")?.classList.toggle("is-active", translationState.scopeMode === "all");
  const dateInput = $("#trans-date-filter");
  if (dateInput) {
    dateInput.value = translationState.scopeMode === "date" ? (translationState.selectedDate || "") : "";
  }
  const monthNav = $("#trans-month-nav");
  if (monthNav) {
    monthNav.style.opacity = translationState.scopeMode === "all" ? "0.55" : "1";
  }
}

function syncFilterChipsUI() {
  const view = $("#view-translation");
  if (!view) return;
  view.querySelectorAll("[data-filter-type]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.filterType === translationState.filterType);
  });
  view.querySelectorAll("[data-filter-level]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.filterLevel === translationState.filterLevel);
  });
  view.querySelectorAll("[data-filter-status]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.filterStatus === translationState.filterStatus);
  });
  const anyFilter = translationState.filterType !== "ALL"
    || translationState.filterLevel !== "ALL"
    || translationState.filterStatus !== "ALL"
    || translationState.scopeMode === "date";
  const resetBtn = $("#trans-reset-filters");
  if (resetBtn) resetBtn.hidden = !anyFilter;
}

function updateFuriganaUI() {
  const textBox = $("#trans-japanese-text");
  const btn = $("#trans-toggle-furigana");
  const ex = translationState.activeExercise;
  const hasRuby = Boolean(ex && (ex.hasFurigana || hasFuriganaMarkup(ex.japaneseRubyText)));
  if (textBox) {
    textBox.classList.toggle("is-furigana-off", !translationState.furiganaEnabled);
  }
  if (btn) {
    btn.disabled = !hasRuby;
    btn.setAttribute("aria-pressed", String(translationState.furiganaEnabled && hasRuby));
    btn.classList.toggle("is-on", translationState.furiganaEnabled && hasRuby);
    btn.textContent = !hasRuby
      ? "あ Furigana: Không có"
      : (translationState.furiganaEnabled ? "あ Furigana: Bật" : "あ Furigana: Tắt");
  }
}

function updateJlptColorsUI() {
  const textBox = $("#trans-japanese-text");
  const btn = $("#trans-toggle-jlpt-colors");
  const legend = $("#trans-jlpt-legend");
  const hasVocab = translationState.activeVocabList.length > 0;
  if (textBox) {
    textBox.classList.toggle("is-jlpt-colors-off", !translationState.jlptColorsEnabled);
  }
  if (btn) {
    btn.disabled = !hasVocab;
    btn.setAttribute("aria-pressed", String(translationState.jlptColorsEnabled && hasVocab));
    btn.classList.toggle("is-on", translationState.jlptColorsEnabled && hasVocab);
    btn.textContent = translationState.jlptColorsEnabled ? "🎨 Màu JLPT: Bật" : "🎨 Màu JLPT: Tắt";
  }
  if (legend) {
    legend.hidden = !hasVocab || !translationState.jlptColorsEnabled;
  }
}

function renderJlptLegendBar(vocabList) {
  const legend = $("#trans-jlpt-legend");
  if (!legend) return;
  if (!vocabList.length) {
    legend.hidden = true;
    legend.innerHTML = "";
    return;
  }
  const counts = { N5: 0, N4: 0, N3: 0, N2: 0, N1: 0 };
  vocabList.forEach((v) => {
    const lvl = normalizeJlptTag(v.jlptLevel);
    counts[lvl] = (counts[lvl] || 0) + 1;
  });
  legend.innerHTML = `
    <span class="jlpt-legend-title">Màu cấp độ từ vựng (bấm vào từ để xem nghĩa):</span>
    <div class="jlpt-legend-items">
      ${JLPT_LEVEL_ORDER.map((lvl) => {
        const meta = JLPT_LEVEL_META[lvl];
        const cnt = counts[lvl] || 0;
        return `<span class="jlpt-legend-pill ${meta.cls} ${cnt === 0 ? "is-empty" : ""}"><i></i>${lvl} <small>${meta.short}${cnt ? ` (${cnt})` : ""}</small></span>`;
      }).join("")}
    </div>`;
  legend.hidden = !translationState.jlptColorsEnabled;
}

function showWordInspector(vocabIdx) {
  const box = $("#trans-word-inspector");
  const item = translationState.activeVocabList[vocabIdx];
  if (!box || !item) return;
  const lvl = normalizeJlptTag(item.jlptLevel);
  const meta = JLPT_LEVEL_META[lvl];
  box.hidden = false;
  box.innerHTML = `
    <div class="trans-wi-main">
      <span class="jlpt-badge ${meta.cls}">${lvl}</span>
      <strong lang="ja">${escapeHtml(item.word)}</strong>
      ${item.reading ? `<span class="trans-wi-reading" lang="ja">(${escapeHtml(item.reading)})</span>` : ""}
      ${item.hanViet ? `<span class="studio-token-hv">漢 ${escapeHtml(item.hanViet)}</span>` : ""}
      ${item.partOfSpeech ? `<em class="trans-wi-pos">${escapeHtml(item.partOfSpeech)}</em>` : ""}
      <span class="trans-wi-meaning">— ${escapeHtml(item.meaningVi)}</span>
    </div>
    <div class="trans-wi-actions">
      <button type="button" class="mini-action-btn" data-trans-speak-word="${escapeHtml(item.word)}">🔊 Nghe</button>
      <button type="button" class="mini-action-btn" data-trans-close-inspector title="Đóng">✕</button>
    </div>`;
}

function bindTranslationEvents() {
  const view = $("#view-translation");
  if (!view) return;

  view.addEventListener("click", (event) => {
    // Generator JLPT level pills
    const levelBtn = event.target.closest("[data-trans-level]");
    if (levelBtn) {
      translationState.level = levelBtn.dataset.transLevel;
      view.querySelectorAll("[data-trans-level]").forEach((btn) => {
        btn.classList.toggle("is-active", btn === levelBtn);
      });
      return;
    }

    // Generator passage type pills
    const typeBtn = event.target.closest("[data-trans-type]");
    if (typeBtn) {
      translationState.passageType = typeBtn.dataset.transType;
      view.querySelectorAll("[data-trans-type]").forEach((btn) => {
        btn.classList.toggle("is-active", btn === typeBtn);
      });
      updateTranslationGenHint();
      return;
    }

    // Filter pills: type / level / status
    const filterTypeBtn = event.target.closest("[data-filter-type]");
    if (filterTypeBtn) {
      translationState.filterType = filterTypeBtn.dataset.filterType || "ALL";
      syncFilterChipsUI();
      loadTranslationMonth();
      return;
    }

    const filterLevelBtn = event.target.closest("[data-filter-level]");
    if (filterLevelBtn) {
      translationState.filterLevel = filterLevelBtn.dataset.filterLevel || "ALL";
      syncFilterChipsUI();
      loadTranslationMonth();
      return;
    }

    const filterStatusBtn = event.target.closest("[data-filter-status]");
    if (filterStatusBtn) {
      translationState.filterStatus = filterStatusBtn.dataset.filterStatus || "ALL";
      syncFilterChipsUI();
      loadTranslationMonth();
      return;
    }

    // Quick available-date chip
    const dateChip = event.target.closest("[data-pick-date]");
    if (dateChip) {
      const picked = dateChip.dataset.pickDate;
      if (translationState.scopeMode === "date" && translationState.selectedDate === picked) {
        translationState.scopeMode = "month";
        translationState.selectedDate = "";
      } else {
        translationState.scopeMode = "date";
        translationState.selectedDate = picked;
        translationState.month = picked.slice(0, 7);
      }
      syncScopeButtonsUI();
      syncFilterChipsUI();
      loadTranslationMonth();
      return;
    }

    // Clickable JLPT color word inside Japanese passage
    const vocabSpan = event.target.closest("[data-trans-vocab-idx]");
    if (vocabSpan) {
      showWordInspector(Number(vocabSpan.dataset.transVocabIdx));
      return;
    }

    if (event.target.closest("[data-trans-close-inspector]")) {
      const box = $("#trans-word-inspector");
      if (box) box.hidden = true;
      return;
    }

    const speakWordBtn = event.target.closest("[data-trans-speak-word]");
    if (speakWordBtn && typeof speakJapaneseText === "function") {
      speakJapaneseText(speakWordBtn.dataset.transSpeakWord);
      return;
    }

    // Result panel: Diff vs Side-by-side compare toggle
    const compareTab = event.target.closest("[data-trans-compare-mode]");
    if (compareTab && translationState.activeExercise) {
      translationState.compareViewMode = compareTab.dataset.transCompareMode === "side-by-side" ? "side-by-side" : "diff";
      renderTranslationResultPanel(translationState.activeExercise);
      return;
    }

    // Result panel: JLPT vocabulary breakdown filter pills
    const vocabLvlFilter = event.target.closest("[data-result-vocab-lvl]");
    if (vocabLvlFilter && translationState.activeExercise) {
      translationState.activeVocabLevelFilter = vocabLvlFilter.dataset.resultVocabLvl || "ALL";
      renderTranslationResultPanel(translationState.activeExercise);
      return;
    }

    // Copy revised translation button
    const copyBtn = event.target.closest("[data-trans-copy-revised]");
    if (copyBtn && translationState.activeExercise) {
      const text = translationState.activeExercise.revisedTranslation || translationState.activeExercise.modelTranslation || "";
      if (text && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(() => toast("Đã sao chép bản dịch chuẩn tham khảo!", "success", 2000));
      }
      return;
    }

    // Empty-state quick generate / clear filters
    const quickGen = event.target.closest("[data-trans-empty-gen]");
    if (quickGen) {
      generateNewTranslationExercise(translationState.passageType, quickGen);
      return;
    }

    if (event.target.closest("[data-trans-empty-reset]")) {
      resetTranslationFilters();
      return;
    }

    // Open exercise card
    const cardEl = event.target.closest("[data-trans-card-id]");
    if (cardEl) {
      openTranslationExercise(Number(cardEl.dataset.transCardId), cardEl);
    }
  });

  $("#trans-generate-btn")?.addEventListener("click", (e) =>
    generateNewTranslationExercise(translationState.passageType, e.currentTarget)
  );
  $("#trans-regen-btn")?.addEventListener("click", (e) =>
    generateNewTranslationExercise(translationState.passageType, e.currentTarget)
  );

  $("#trans-prev-month")?.addEventListener("click", () => {
    translationState.scopeMode = "month";
    translationState.selectedDate = "";
    translationState.month = shiftYearMonth(translationState.month, -1);
    showTranslationList();
    syncScopeButtonsUI();
    syncFilterChipsUI();
    loadTranslationMonth();
  });

  $("#trans-next-month")?.addEventListener("click", () => {
    translationState.scopeMode = "month";
    translationState.selectedDate = "";
    translationState.month = shiftYearMonth(translationState.month, 1);
    showTranslationList();
    syncScopeButtonsUI();
    syncFilterChipsUI();
    loadTranslationMonth();
  });

  $("#trans-date-filter")?.addEventListener("change", (e) => {
    const val = (e.target.value || "").trim();
    if (val) {
      translationState.scopeMode = "date";
      translationState.selectedDate = val;
      translationState.month = val.slice(0, 7);
    } else {
      translationState.scopeMode = "month";
      translationState.selectedDate = "";
    }
    syncScopeButtonsUI();
    syncFilterChipsUI();
    loadTranslationMonth();
  });

  $("#trans-scope-today")?.addEventListener("click", () => {
    const today = translationState.today || currentLocalDateKey();
    translationState.scopeMode = "date";
    translationState.selectedDate = today;
    translationState.month = today.slice(0, 7);
    syncScopeButtonsUI();
    syncFilterChipsUI();
    loadTranslationMonth();
  });

  $("#trans-scope-month")?.addEventListener("click", () => {
    translationState.scopeMode = "month";
    translationState.selectedDate = "";
    if (!translationState.month) translationState.month = currentYearMonthKey();
    syncScopeButtonsUI();
    syncFilterChipsUI();
    loadTranslationMonth();
  });

  $("#trans-scope-all")?.addEventListener("click", () => {
    translationState.scopeMode = "all";
    translationState.selectedDate = "";
    syncScopeButtonsUI();
    syncFilterChipsUI();
    loadTranslationMonth();
  });

  $("#trans-reset-filters")?.addEventListener("click", resetTranslationFilters);

  $("#trans-back-list")?.addEventListener("click", () => {
    showTranslationList();
    loadTranslationMonth();
  });

  $("#trans-toggle-furigana")?.addEventListener("click", () => {
    translationState.furiganaEnabled = !translationState.furiganaEnabled;
    try {
      localStorage.setItem("kotoba_trans_furigana", translationState.furiganaEnabled ? "on" : "off");
    } catch {}
    updateFuriganaUI();
  });

  $("#trans-toggle-jlpt-colors")?.addEventListener("click", () => {
    translationState.jlptColorsEnabled = !translationState.jlptColorsEnabled;
    try {
      localStorage.setItem("kotoba_trans_jlpt_colors", translationState.jlptColorsEnabled ? "on" : "off");
    } catch {}
    updateJlptColorsUI();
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

  updateTranslationGenHint();
  updateTranslationQuotaUI();
}

function resetTranslationFilters() {
  translationState.scopeMode = "month";
  translationState.selectedDate = "";
  translationState.filterType = "ALL";
  translationState.filterLevel = "ALL";
  translationState.filterStatus = "ALL";
  syncScopeButtonsUI();
  syncFilterChipsUI();
  loadTranslationMonth();
}

function invalidateTranslationCache() {
  translationState.cacheByKey.clear();
  translationState.lastRenderedKey = "";
}

function resetTranslationUi() {
  translationState.cacheByKey.clear();
  translationState.lastRenderedKey = "";
  translationState.cards = [];
  translationState.availableDates = [];
  translationState.activeExercise = null;
  translationState.activeVocabList = [];
}
window.resetTranslationUi = resetTranslationUi;

function showTranslationList() {
  if ($("#translation-month-view")) $("#translation-month-view").hidden = false;
  if ($("#translation-workspace")) $("#translation-workspace").hidden = true;
}

function buildTranslationFetchKey() {
  const scopePart = translationState.scopeMode === "date" && translationState.selectedDate
    ? `date:${translationState.selectedDate}`
    : (translationState.scopeMode === "all" ? "all" : `month:${translationState.month}`);
  return `${scopePart}|${translationState.filterLevel || "ALL"}|${translationState.filterType || "ALL"}|${translationState.filterStatus || "ALL"}`;
}

function applyTranslationMonthPayload(data) {
  translationState.today = data.today || currentLocalDateKey();
  translationState.cards = Array.isArray(data.cards) ? data.cards : [];
  translationState.availableDates = Array.isArray(data.availableDates) ? data.availableDates : [];
  syncTranslationQuotaFromPayload(data);
  syncScopeButtonsUI();
  syncFilterChipsUI();
  renderTranslationMonth(data);
}

async function loadTranslationMonth(force = false) {
  if (!state.authenticated) return;
  if (!translationState.month) translationState.month = currentYearMonthKey();
  const fetchKey = buildTranslationFetchKey();
  const grid = $("#translation-cards-grid");

  if (!force && translationState.cacheByKey.has(fetchKey)) {
    const cachedData = translationState.cacheByKey.get(fetchKey);
    if (translationState.lastRenderedKey !== fetchKey || (grid && !grid.children.length)) {
      applyTranslationMonthPayload(cachedData);
      translationState.lastRenderedKey = fetchKey;
    }
    return;
  }

  if (grid && !translationState.cards.length) {
    grid.innerHTML = inlineLoadingMarkup("Đang tải danh sách bài luyện dịch…");
  } else {
    setBoxLoading(grid, true);
  }
  try {
    const params = new URLSearchParams();
    if (translationState.scopeMode === "date" && translationState.selectedDate) {
      params.set("date", translationState.selectedDate);
    } else if (translationState.scopeMode === "all") {
      params.set("month", "ALL");
    } else {
      params.set("month", translationState.month);
    }
    params.set("level", translationState.filterLevel || "ALL");
    params.set("type", translationState.filterType || "ALL");
    params.set("status", translationState.filterStatus || "ALL");

    const data = await api(`/api/translation/month?${params.toString()}`);
    translationState.cacheByKey.set(fetchKey, data);
    translationState.lastRenderedKey = fetchKey;
    applyTranslationMonthPayload(data);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBoxLoading(grid, false);
  }
}

function renderTranslationDateChips() {
  const wrap = $("#trans-date-chips");
  if (!wrap) return;
  const dates = translationState.availableDates || [];
  if (!dates.length) {
    wrap.hidden = true;
    wrap.innerHTML = "";
    return;
  }
  wrap.hidden = false;
  wrap.innerHTML = `<span class="trans-date-chips-label">Ngày đã tạo bài:</span>` + dates.map((d) => {
    const active = translationState.scopeMode === "date" && translationState.selectedDate === d.date;
    const isToday = d.date === translationState.today;
    return `<button type="button" class="trans-date-quick-chip ${active ? "is-active" : ""}" data-pick-date="${escapeHtml(d.date)}">
      ${isToday ? "★ Hôm nay" : formatDayMonth(d.date)} <small>(${d.count})</small>
    </button>`;
  }).join("");
}

function renderTranslationMonth(data) {
  const monthLabelEl = $("#trans-month-label");
  if (monthLabelEl) {
    if (translationState.scopeMode === "all") {
      monthLabelEl.textContent = "Tất cả thời gian";
    } else if (translationState.scopeMode === "date" && translationState.selectedDate) {
      monthLabelEl.textContent = `Ngày ${formatShortViDate(translationState.selectedDate)}`;
    } else {
      const [y, m] = (data.month && data.month !== "ALL" ? data.month : currentYearMonthKey()).split("-");
      monthLabelEl.textContent = `Tháng ${Number(m)} / ${y}`;
    }
  }

  if ($("#trans-month-stats")) {
    $("#trans-month-stats").innerHTML = `
      <span>📅 ${data.totalCards || 0} bài</span>
      <span>✓ Đã chấm: ${data.gradedCount || 0}</span>
      <span>⭐ Điểm TB: ${data.averageScore || 0}</span>`;
  }

  renderTranslationDateChips();

  const grid = $("#translation-cards-grid");
  if (!grid) return;
  const cards = translationState.cards;
  if (!cards.length) {
    const hasFilters = translationState.filterType !== "ALL"
      || translationState.filterLevel !== "ALL"
      || translationState.filterStatus !== "ALL"
      || translationState.scopeMode === "date";
    const cost = translationState.extraCostCoins || 100;
    const genCtaLabel = translationState.nextRequiresCoins
      ? `＋ Tạo bài dịch ngay (−${cost} xu)`
      : `＋ Tạo bài dịch ngay (Miễn phí · còn ${translationState.dailyFreeRemaining}/${translationState.dailyFreeLimit})`;
    grid.innerHTML = hasFilters
      ? `<div class="empty-state" style="grid-column:1/-1">
           <span>訳</span>
           <h3>Không có bài dịch khớp bộ lọc hiện tại</h3>
           <p>Hãy đổi ngày/thể loại/cấp độ khác hoặc tạo bài luyện dịch mới ngay.</p>
           <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:8px">
             <button type="button" class="button button-outline" data-trans-empty-reset>↺ Xem tất cả bài trong tháng</button>
             <button type="button" class="button button-primary" data-trans-empty-gen>${genCtaLabel}</button>
           </div>
         </div>`
      : `<div class="empty-state" style="grid-column:1/-1">
           <span>訳</span>
           <h3>Chưa có bài luyện dịch nào trong giai đoạn này</h3>
           <p>Chọn trình độ JLPT và thể loại (Đoản văn, Trung văn, Trường văn hoặc Bài báo NHK chính thức) rồi bấm tạo để bắt đầu luyện dịch!</p>
           <button type="button" class="button button-primary" data-trans-empty-gen style="margin-top:8px">${genCtaLabel}</button>
         </div>`;
    return;
  }

  grid.innerHTML = cards.map((card) => {
    const isToday = card.exerciseDate === translationState.today;
    const isNews = card.passageType === "news" || Boolean(card.sourceName);
    const lvlCls = JLPT_LEVEL_META[normalizeJlptTag(card.jlptLevel)].cls;
    return `
      <button type="button" class="trans-day-card ${isToday ? "is-today" : ""} ${card.graded ? "is-graded" : ""} ${isNews ? "is-news" : ""}" data-trans-card-id="${card.id}">
        <div class="trans-day-card-head">
          <span class="trans-day-badge">${isToday ? "★ Hôm nay · " : ""}${formatShortViDate(card.exerciseDate)}</span>
          <div class="trans-day-tags">
            <span class="jlpt-badge ${lvlCls}">${escapeHtml(card.jlptLevel)}</span>
            <span class="trans-type-chip ${isNews ? "is-news" : ""}">${isNews ? "🗞️ " : ""}${escapeHtml(card.passageTypeLabel)}</span>
          </div>
        </div>
        ${card.topic ? `<span class="trans-topic-chip">${escapeHtml(card.topic)}</span>` : ""}
        <strong class="trans-card-title">${escapeHtml(card.title)}</strong>
        <p class="trans-card-preview" lang="ja">${escapeHtml(card.japanesePreview)}</p>
        <div class="trans-day-card-foot">
          <span class="${card.graded ? "is-done" : ""}">${card.graded ? `✓ Đã chấm · ${card.score}/100` : "○ Chưa dịch — Bấm để làm"}</span>
          <span>${card.sourceName ? escapeHtml(card.sourceName) : (card.coinsSpent > 0 ? `−${card.coinsSpent} xu` : "Miễn phí")}</span>
        </div>
      </button>`;
  }).join("");
}

async function generateNewTranslationExercise(passageType, triggerBtn = $("#trans-generate-btn")) {
  if (!state.authenticated) return showAuth();
  const type = passageType || translationState.passageType || "tanbun";
  const genBtn = triggerBtn || $("#trans-generate-btn");

  if (translationState.nextRequiresCoins) {
    const cost = translationState.extraCostCoins || 100;
    if (translationState.pointsBalance < cost) {
      toast(`Bạn đã hết ${translationState.dailyFreeLimit} lượt miễn phí hôm nay và cần ${cost} xu để tạo thêm (hiện có ${translationState.pointsBalance} xu).`, "error", 4500);
      return;
    }
  }

  const loadingMsg = type === "news"
    ? "Đang lấy bản tin chính thức từ NHK NEWS WEB & gắn Furigana…"
    : "Đang tạo bài luyện dịch mới & phân màu từ vựng JLPT…";
  toast(loadingMsg, "info", 0);

  await withButtonLoading(genBtn, type === "news" ? "Đang tải tin NHK…" : "Đang tạo bài…", async () => {
    try {
      const exercise = await api("/api/translation/generate", {
        method: "POST",
        body: JSON.stringify({
          jlptLevel: translationState.level,
          passageType: type
        })
      });
      invalidateTranslationCache();
      if (exercise.coinsSpent > 0) window.markRewardsDirty?.();
      syncTranslationQuotaFromPayload(exercise);
      openTranslationWorkspaceWith(exercise);
      const coinNotice = exercise.coinsSpent > 0
        ? ` (−${exercise.coinsSpent} xu · Còn ${exercise.pointsBalance} xu)`
        : ` (Miễn phí · Còn ${exercise.dailyFreeRemaining}/${exercise.dailyFreeLimit} lượt hôm nay)`;
      toast(`Đã tạo bài dịch ${exercise.passageTypeLabel} ${exercise.jlptLevel}!${coinNotice}`, "success", 4200);
    } catch (error) {
      toast(error.message, "error", 4500);
    }
  });
  updateTranslationQuotaUI();
}

async function openTranslationExercise(id, cardBtn = null) {
  if (!id) return;
  setBoxLoading($("#translation-cards-grid"), true);
  await withButtonLoading(cardBtn, "Đang mở bài dịch…", async () => {
    try {
      const exercise = await api(`/api/translation/exercises/${encodeURIComponent(id)}`);
      invalidateTranslationCache();
      if (exercise.coinsSpent > 0) window.markRewardsDirty?.();
      syncTranslationQuotaFromPayload(exercise);
      openTranslationWorkspaceWith(exercise);
    } catch (error) {
      toast(error.message, "error");
    } finally {
      setBoxLoading($("#translation-cards-grid"), false);
    }
  });
}

function renderActiveJapanesePassage(exercise) {
  const vocabList = buildMergedExerciseVocabulary(exercise);
  translationState.activeVocabList = vocabList;
  renderJlptLegendBar(vocabList);

  const jpBox = $("#trans-japanese-text");
  if (jpBox) {
    jpBox.innerHTML = renderJapaneseWithFuriganaHtml(exercise.japaneseRubyText, exercise.japaneseText, vocabList);
  }
  const inspector = $("#trans-word-inspector");
  if (inspector) inspector.hidden = true;

  updateFuriganaUI();
  updateJlptColorsUI();
}

function openTranslationWorkspaceWith(exercise) {
  translationState.activeExercise = exercise;
  translationState.activeVocabLevelFilter = "ALL";
  translationState.compareViewMode = "diff";
  translationState.hintsVisible = true;
  translationState.resultOpen = Boolean(exercise.graded);

  if ($("#translation-month-view")) $("#translation-month-view").hidden = true;
  if ($("#translation-workspace")) $("#translation-workspace").hidden = false;

  const lvlCls = JLPT_LEVEL_META[normalizeJlptTag(exercise.jlptLevel)].cls;
  $("#trans-ws-meta").innerHTML = `
    <span class="jlpt-badge ${lvlCls}">${escapeHtml(exercise.jlptLevel)}</span>
    <span class="trans-type-chip ${exercise.passageType === "news" ? "is-news" : ""}">${escapeHtml(exercise.passageTypeLabel)}</span>
    <span class="trans-date-chip">📅 ${escapeHtml(formatShortViDate(exercise.exerciseDate))}</span>
    ${exercise.topic ? `<span class="trans-topic-chip">${escapeHtml(exercise.topic)}</span>` : ""}`;

  $("#trans-ws-kicker").textContent = exercise.sourceName
    ? `BÀI BÁO CHÍNH THỨC · ${exercise.sourceName}`
    : "BÀI TIẾNG NHẬT GỐC";
  $("#trans-ws-title").textContent = exercise.title || "Bài luyện dịch";

  const sourceBanner = $("#trans-source-banner");
  if (sourceBanner) {
    if (exercise.sourceName || exercise.sourceUrl) {
      sourceBanner.hidden = false;
      sourceBanner.innerHTML = `
        <span>🗞️ Nguồn tin chính thức: <strong>${escapeHtml(exercise.sourceName || "NHK NEWS WEB")}</strong>${exercise.sourcePublishedAt ? ` · <small>${escapeHtml(exercise.sourcePublishedAt)}</small>` : ""}</span>
        ${exercise.sourceUrl ? `<a href="${escapeHtml(exercise.sourceUrl)}" target="_blank" rel="noopener noreferrer">Đọc bài gốc ↗</a>` : ""}`;
    } else {
      sourceBanner.hidden = true;
      sourceBanner.innerHTML = "";
    }
  }

  renderActiveJapanesePassage(exercise);
  updateTranslationQuotaUI();

  const hints = Array.isArray(exercise.hints) ? exercise.hints : [];
  $("#trans-hints-box").hidden = hints.length === 0;
  $("#trans-hints-list").hidden = false;
  $("#trans-toggle-hints").textContent = "Ẩn gợi ý";
  $("#trans-hints-list").innerHTML = hints.map((h) => {
    const hLvl = normalizeJlptTag(h.jlptLevel || h.level, exercise.jlptLevel);
    const hCls = JLPT_LEVEL_META[hLvl].cls;
    return `
      <div class="trans-hint-chip">
        <div class="trans-hint-chip-top">
          <strong lang="ja">${escapeHtml(h.term)}</strong>
          <span class="jlpt-badge is-xs ${hCls}">${hLvl}</span>
        </div>
        ${h.reading ? `<small lang="ja">${escapeHtml(h.reading)}</small>` : ""}
        <span>${escapeHtml(h.meaning)}</span>
      </div>`;
  }).join("");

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
  toast("Đang chấm điểm, tạo Diff sửa trực quan & phân cấp từ vựng JLPT…", "info", 0);
  await withButtonLoading(btn, "Đang chấm bài…", async () => {
    try {
      const updated = await api(`/api/translation/exercises/${encodeURIComponent(ex.id)}/grade`, {
        method: "POST",
        body: JSON.stringify({ userTranslation })
      });
      translationState.activeExercise = updated;
      translationState.resultOpen = true;
      invalidateTranslationCache();
      syncTranslationQuotaFromPayload(updated);
      if (typeof updated.pointsBalance === "number") {
        if ($("#topbar-points-value")) $("#topbar-points-value").textContent = String(updated.pointsBalance);
        if ($("#home-points-balance")) $("#home-points-balance").textContent = String(updated.pointsBalance);
        if ($("#rewards-tab-points")) $("#rewards-tab-points").textContent = String(updated.pointsBalance);
        if ($("#game-reward-points")) $("#game-reward-points").textContent = `🪙 ${updated.pointsBalance}`;
      }
      // Re-render passage immediately with any newly enriched JLPT vocabulary colors & Kuromoji furigana!
      renderActiveJapanesePassage(updated);
      renderTranslationResultPanel(updated);
      const reviewBtn = $("#translation-review-btn");
      if (reviewBtn) reviewBtn.disabled = false;
      $("#translation-result-panel").hidden = false;
      $("#translation-result-panel").scrollIntoView({ behavior: "smooth", block: "start" });
      const earnedCoins = Number(updated.pointsEarned) || 0;
      if (earnedCoins > 0) {
        window.markRewardsDirty?.();
        window.refreshDashboardStats?.({ triggerCelebration: true, force: true });
        toast(`Đã chấm xong: ${updated.score}/100 điểm · 🪙 +${earnedCoins} xu!`, "reward", 3600);
      } else {
        window.refreshDashboardStats?.({ triggerCelebration: true });
        toast(`Đã chấm xong: ${updated.score}/100 điểm!`, "success");
      }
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

function normalizeCorrectionItem(c) {
  const severity = ["error", "naturalness", "tip"].includes(String(c?.severity || "").toLowerCase())
    ? String(c.severity).toLowerCase()
    : "naturalness";
  const replacement = String(c?.replacement || c?.suggestion || "").trim();
  const reason = String(c?.reason || c?.issue || "").trim();
  const category = String(c?.category || "").trim() || (
    severity === "error" ? "Sai nghĩa / Ngữ pháp"
      : severity === "tip" ? "Mẹo nâng cấp từ vựng"
        : "Diễn đạt tự nhiên"
  );
  return {
    severity,
    category,
    japaneseAnchor: String(c?.japaneseAnchor || "").trim(),
    original: String(c?.original || "").trim(),
    replacement,
    reason
  };
}

function severityMeta(severity) {
  if (severity === "error") {
    return { cls: "is-error", icon: "🔴", label: "Lỗi cần sửa" };
  }
  if (severity === "tip") {
    return { cls: "is-tip", icon: "🔵", label: "Mẹo nâng cấp" };
  }
  return { cls: "is-naturalness", icon: "🟠", label: "Diễn đạt tự nhiên" };
}

/**
 * LangCorrect / DeepL Write-style inline diff: highlights every corrected phrase
 * directly inside the learner's own Vietnamese translation with strikethrough -> replacement.
 */
function buildInlineDiffHtml(userText, normalizedCorrections) {
  const text = String(userText || "").trim();
  if (!text) return "";
  const lowerText = text.toLowerCase();
  const occupied = new Array(text.length).fill(false);
  const matches = [];

  normalizedCorrections.forEach((corr, idx) => {
    const orig = corr.original;
    const repl = corr.replacement;
    if (!orig || orig.startsWith("(") || orig.length < 2 || !repl) return;
    const lowerOrig = orig.toLowerCase();
    let from = 0;
    while (from < lowerText.length) {
      const pos = lowerText.indexOf(lowerOrig, from);
      if (pos === -1) break;
      const end = pos + orig.length;
      let conflict = false;
      for (let i = pos; i < end; i++) {
        if (occupied[i]) { conflict = true; break; }
      }
      if (!conflict) {
        for (let i = pos; i < end; i++) occupied[i] = true;
        matches.push({ start: pos, end, corr, num: idx + 1 });
        break;
      }
      from = end;
    }
  });

  if (!matches.length) {
    return `<p class="trans-diff-plain">${escapeHtml(text)}</p>`;
  }

  matches.sort((a, b) => a.start - b.start);
  let out = "";
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) {
      out += escapeHtml(text.slice(cursor, m.start));
    }
    const meta = severityMeta(m.corr.severity);
    out += `<span class="trans-diff-chunk ${meta.cls}" title="${escapeHtml(m.corr.reason)}">`
      + `<sup class="trans-diff-num">${m.num}</sup>`
      + `<del class="trans-diff-del">${escapeHtml(text.slice(m.start, m.end))}</del>`
      + `<span class="trans-diff-arrow">→</span>`
      + `<ins class="trans-diff-ins">${escapeHtml(m.corr.replacement)}</ins>`
      + `</span>`;
    cursor = m.end;
  }
  if (cursor < text.length) {
    out += escapeHtml(text.slice(cursor));
  }
  return `<div class="trans-diff-prose">${out}</div>`;
}

function renderTranslationResultPanel(ex) {
  const panel = $("#translation-result-panel");
  if (!panel) return;
  if (!ex.graded) {
    panel.innerHTML = "";
    panel.hidden = true;
    return;
  }

  const score = Number(ex.score) || 0;
  const scoreTier = score >= 85 ? { cls: "is-high", label: "Xuất sắc" }
    : score >= 70 ? { cls: "is-good", label: "Khá tốt" }
      : score >= 50 ? { cls: "is-mid", label: "Đạt yêu cầu" }
        : { cls: "is-low", label: "Cần rèn thêm" };

  const rubric = ex.rubric && typeof ex.rubric === "object" ? ex.rubric : {};
  const rubricItems = [
    { key: "accuracy", label: "Chính xác ý nghĩa", val: Number(rubric.accuracy ?? score) },
    { key: "grammar", label: "Ngữ pháp & sắc thái", val: Number(rubric.grammar ?? score) },
    { key: "naturalness", label: "Độ tự nhiên tiếng Việt", val: Number(rubric.naturalness ?? score) },
    { key: "terminology", label: "Thuật ngữ & ngữ cảnh", val: Number(rubric.terminology ?? score) }
  ];

  const praisePoints = Array.isArray(ex.praisePoints) ? ex.praisePoints.filter(Boolean) : [];
  const keyTakeaway = String(ex.keyTakeaway || "").trim();
  const corrections = (Array.isArray(ex.corrections) ? ex.corrections : []).map(normalizeCorrectionItem);
  const grammarPoints = Array.isArray(ex.grammarPoints) ? ex.grammarPoints : [];
  const vocabList = buildMergedExerciseVocabulary(ex);

  const errCount = corrections.filter((c) => c.severity === "error").length;
  const natCount = corrections.filter((c) => c.severity === "naturalness").length;
  const tipCount = corrections.filter((c) => c.severity === "tip").length;

  const revisedText = ex.revisedTranslation || ex.modelTranslation || "";
  const compareBodyHtml = translationState.compareViewMode === "side-by-side"
    ? `<div class="trans-compare-grid">
         <div class="trans-compare-col is-yours">
           <span class="trans-compare-tag">✍️ Bài bạn đã dịch</span>
           <p>${escapeHtml(ex.userTranslation || "")}</p>
         </div>
         <div class="trans-compare-col is-revised">
           <div class="trans-compare-col-head">
             <span class="trans-compare-tag">✨ Bản dịch mượt &amp; sát nghĩa</span>
             <button type="button" class="mini-action-btn" data-trans-copy-revised>📋 Chép</button>
           </div>
           <p>${escapeHtml(revisedText)}</p>
         </div>
       </div>`
    : `<div class="trans-diff-card">
         <div class="trans-diff-caption">
           <span>Đọc trực tiếp trên câu bạn đã viết (<del>gạch đỏ</del> là chỗ cũ → <ins>in xanh</ins> là cách sửa mượt hơn):</span>
         </div>
         ${buildInlineDiffHtml(ex.userTranslation || "", corrections)}
         <div class="trans-revised-compact">
           <div class="trans-compare-col-head">
             <strong>✨ Bản dịch hoàn chỉnh sau khi sửa</strong>
             <button type="button" class="mini-action-btn" data-trans-copy-revised>📋 Sao chép</button>
           </div>
           <p>${escapeHtml(revisedText)}</p>
         </div>
       </div>`;

  // JLPT Color-coded Vocabulary Section
  const vocabCounts = { N5: 0, N4: 0, N3: 0, N2: 0, N1: 0 };
  vocabList.forEach((v) => {
    const lvl = normalizeJlptTag(v.jlptLevel);
    vocabCounts[lvl] = (vocabCounts[lvl] || 0) + 1;
  });
  const activeLvlFilter = translationState.activeVocabLevelFilter || "ALL";
  const filteredVocab = activeLvlFilter === "ALL"
    ? vocabList
    : vocabList.filter((v) => normalizeJlptTag(v.jlptLevel) === activeLvlFilter);

  panel.innerHTML = `
    <!-- 1. Score + 4-Criteria Rubric + Praise -->
    <div class="trans-result-hero">
      <div class="trans-score-overview">
        <div class="eval-score-badge ${scoreTier.cls}">
          <strong>${score}</strong>
          <small>/100</small>
        </div>
        <div class="trans-score-copy">
          <div class="trans-score-title-row">
            <strong>Đánh giá tổng quan</strong>
            <span class="trans-score-tier ${scoreTier.cls}">${scoreTier.label}</span>
            ${Number(ex.pointsEarned) > 0 ? `<span class="trans-reward-chip">🪙 +${Number(ex.pointsEarned)} xu</span>` : ""}
          </div>
          <p class="trans-feedback-text">${escapeHtml(ex.overallFeedback || "")}</p>
        </div>
      </div>

      <div class="trans-rubric-grid">
        ${rubricItems.map((r) => `
          <div class="trans-rubric-item">
            <div class="trans-rubric-head">
              <span>${r.label}</span>
              <b>${r.val}/100</b>
            </div>
            <div class="trans-rubric-track"><div class="trans-rubric-fill" style="width:${Math.max(0, Math.min(100, r.val))}%"></div></div>
          </div>`).join("")}
      </div>

      ${praisePoints.length ? `
        <div class="trans-praise-strip">
          <strong>🌟 Điểm bạn làm tốt:</strong>
          <ul>${praisePoints.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>
        </div>` : ""}
    </div>

    <!-- 2. Inline Visual Diff / Side-by-Side Comparison -->
    <div class="trans-result-section">
      <div class="trans-section-head">
        <h4>📝 Sửa trực quan trên bài dịch của bạn</h4>
        <div class="trans-compare-tabs" role="tablist">
          <button type="button" class="trans-compare-tab ${translationState.compareViewMode === "diff" ? "is-active" : ""}" data-trans-compare-mode="diff">✨ Diff từng cụm</button>
          <button type="button" class="trans-compare-tab ${translationState.compareViewMode === "side-by-side" ? "is-active" : ""}" data-trans-compare-mode="side-by-side">⚖️ So sánh 2 cột</button>
        </div>
      </div>
      ${compareBodyHtml}
    </div>

    <!-- 3. Pedagogical Grouped Corrections (3 Clear Severity Levels) -->
    <div class="trans-result-section">
      <div class="trans-section-head">
        <h4>🔍 Phân tích chi tiết từng điểm sửa</h4>
        <div class="trans-sev-summary">
          ${errCount ? `<span class="trans-sev-pill is-error">🔴 ${errCount} lỗi cần sửa</span>` : ""}
          ${natCount ? `<span class="trans-sev-pill is-naturalness">🟠 ${natCount} diễn đạt tự nhiên</span>` : ""}
          ${tipCount ? `<span class="trans-sev-pill is-tip">🔵 ${tipCount} mẹo nâng cấp</span>` : ""}
        </div>
      </div>

      ${corrections.length ? `
        <div class="trans-corrections-list">
          ${corrections.map((c, idx) => {
            const meta = severityMeta(c.severity);
            return `
              <article class="trans-corr-card ${meta.cls}">
                <div class="trans-corr-top">
                  <span class="trans-corr-index">${idx + 1}</span>
                  <span class="trans-sev-pill ${meta.cls}">${meta.icon} ${escapeHtml(c.category)}</span>
                  ${c.japaneseAnchor ? `<span class="trans-corr-jp-anchor" lang="ja">🇯🇵 ${escapeHtml(c.japaneseAnchor)}</span>` : ""}
                </div>
                ${(c.original || c.replacement) ? `
                  <div class="trans-corr-flow">
                    ${c.original ? `<span class="trans-corr-old"><del>${escapeHtml(c.original)}</del></span>` : ""}
                    ${(c.original && c.replacement) ? `<span class="trans-corr-arrow">→</span>` : ""}
                    ${c.replacement ? `<span class="trans-corr-new">${escapeHtml(c.replacement)}</span>` : ""}
                  </div>` : ""}
                ${c.reason ? `<p class="trans-corr-reason"><b>Vì sao:</b> ${escapeHtml(c.reason)}</p>` : ""}
              </article>`;
          }).join("")}
        </div>` : `<p class="quiz-no-mistakes">🌟 Bản dịch chính xác và rất tự nhiên, không phát hiện lỗi cần chỉnh sửa!</p>`}
    </div>

    <!-- 4. Single Memorable Key Takeaway -->
    ${keyTakeaway ? `
      <div class="trans-takeaway-card">
        <span class="trans-takeaway-icon">💡</span>
        <div>
          <strong>Ghi nhớ cốt lõi cho lần dịch tới</strong>
          <p>${escapeHtml(keyTakeaway)}</p>
        </div>
      </div>` : ""}

    <!-- 5. Color-Coded JLPT N5-N1 Vocabulary Map -->
    ${vocabList.length ? `
      <div class="trans-result-section">
        <div class="trans-section-head">
          <h4>🎨 Từ vựng trong bài phân màu theo cấp độ JLPT (N5–N1)</h4>
          <div class="trans-vocab-lvl-filters" role="group" aria-label="Lọc từ vựng theo cấp JLPT">
            <button type="button" class="jlpt-filter-pill ${activeLvlFilter === "ALL" ? "is-active" : ""}" data-result-vocab-lvl="ALL">Tất cả (${vocabList.length})</button>
            ${JLPT_LEVEL_ORDER.map((lvl) => {
              const cnt = vocabCounts[lvl] || 0;
              if (!cnt) return "";
              const cls = JLPT_LEVEL_META[lvl].cls;
              return `<button type="button" class="jlpt-filter-pill ${cls} ${activeLvlFilter === lvl ? "is-active" : ""}" data-result-vocab-lvl="${lvl}">${lvl} (${cnt})</button>`;
            }).join("")}
          </div>
        </div>
        <div class="trans-jlpt-vocab-grid">
          ${filteredVocab.map((v) => {
            const lvl = normalizeJlptTag(v.jlptLevel);
            const meta = JLPT_LEVEL_META[lvl];
            return `
              <article class="trans-jlpt-vocab-card ${meta.cls}">
                <div class="trans-jv-head">
                  <span class="jlpt-badge ${meta.cls}">${lvl}</span>
                  <strong lang="ja">${escapeHtml(v.word)}</strong>
                  <button type="button" class="trans-jv-speak" data-trans-speak-word="${escapeHtml(v.word)}" title="Nghe phát âm">🔊</button>
                </div>
                <div class="trans-jv-meta">
                  ${v.reading ? `<span lang="ja">${escapeHtml(v.reading)}</span>` : ""}
                  ${v.hanViet ? `<b class="studio-token-hv">漢 ${escapeHtml(v.hanViet)}</b>` : ""}
                  ${v.partOfSpeech ? `<em>${escapeHtml(v.partOfSpeech)}</em>` : ""}
                </div>
                <p class="trans-jv-meaning">${escapeHtml(v.meaningVi)}</p>
              </article>`;
          }).join("")}
        </div>
      </div>` : ""}

    <!-- 6. Difficult Grammar Points -->
    ${grammarPoints.length ? `
      <div class="trans-result-section">
        <h4>📘 Cấu trúc ngữ pháp trọng tâm trong bài</h4>
        <div class="trans-grammar-grid">
          ${grammarPoints.map((g) => {
            const gLvl = normalizeJlptTag(g.level, ex.jlptLevel);
            const gCls = JLPT_LEVEL_META[gLvl].cls;
            return `
              <article class="trans-grammar-card">
                <div class="trans-grammar-head">
                  <strong lang="ja">${escapeHtml(g.pattern)}</strong>
                  <span class="jlpt-badge ${gCls}">${escapeHtml(g.level || gLvl)}</span>
                </div>
                ${g.reading ? `<small lang="ja">${escapeHtml(g.reading)}</small>` : ""}
                <p><b>Nghĩa:</b> ${escapeHtml(g.meaning)}</p>
                ${g.usage ? `<p><b>Cách chia:</b> <span lang="ja">${escapeHtml(g.usage)}</span></p>` : ""}
                ${g.example ? `<p class="trans-grammar-ex" lang="ja"><b>Ví dụ:</b> ${escapeHtml(g.example)}</p>` : ""}
              </article>`;
          }).join("")}
        </div>
      </div>` : ""}`;
}
