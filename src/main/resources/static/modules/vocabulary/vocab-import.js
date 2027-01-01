/* =====================================================================
   KOTOBA VOCABULARY IMPORT & AI BATCH GENERATION
   (Option 2: Excel/CSV/TXT/PDF File Import + Column Mapper + Preview;
    Option 3: AI Smart Auto-Translate & Batch Save)
   ===================================================================== */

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

function bindVocabImportEvents() {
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
