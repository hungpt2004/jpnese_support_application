const nippoState = {
  currentYear: new Date().getFullYear(),
  currentMonth: new Date().getMonth() + 1,
  selectedDate: toLocalIsoDate(new Date()),
  monthReports: new Map(),
  monthCache: new Map(),
  dayCache: new Map(),
  loadedMonthKey: "",
  loadedDateKey: "",
  currentExists: false,
  teachers: [],
  teacherId: "katsumata",
  aiConfigured: false,
  aiModel: "command-a-plus-05-2026",
  hasNextDayPlan: true,
  savedProfile: {
    companyName: "",
    reporterName: "",
    studentCode: "",
    teacherId: "katsumata"
  }
};

function resetNippoUi() {
  nippoState.monthReports.clear();
  nippoState.monthCache.clear();
  nippoState.dayCache.clear();
  nippoState.loadedMonthKey = "";
  nippoState.loadedDateKey = "";
  nippoState.teachers = [];
  nippoState.currentExists = false;
  window.kotobaScrollLock?.unlock("nippo-rule-modal");
}
window.resetNippoUi = resetNippoUi;

const NIPPO_PROFILE_STORAGE_KEY = "kotoba_nippo_user_profile_v1";
const NIPPO_CUSTOM_PRESETS_KEY = "kotoba_nippo_custom_presets_v1";

const FALLBACK_NIPPO_TEACHERS = [
  {
    id: "katsumata",
    labelJa: "勝俣 先生",
    readingJa: "かつまた",
    romaji: "Katsumata",
    displayTitleJa: "勝俣 先生（かつまた・Katsumata）",
    shortRuleVi: "Đủ 7 bước logic (Việc chính → Người giao → Mục đích → Mục tiêu số → Kết quả % → Nguyên nhân/Điểm tốt → Hành động tiếp theo).",
    hasRuleFile: true
  },
  {
    id: "shiho",
    labelJa: "志保 先生",
    readingJa: "しほ",
    romaji: "Shiho",
    displayTitleJa: "志保 先生（しほ・Shiho）",
    shortRuleVi: "Gắn rõ việc làm với mục đích, nêu phản ứng/thay đổi của người học và hướng cải thiện cụ thể buổi tới.",
    hasRuleFile: true
  },
  {
    id: "itoga",
    labelJa: "糸賀 先生",
    readingJa: "いとが",
    romaji: "Itoga",
    displayTitleJa: "糸賀 先生（いとが・Itoga）",
    shortRuleVi: "Rõ phân bổ thời gian, mức độ hoàn thành so với kế hoạch và đầu mối báo cáo・trao đổi (報連相).",
    hasRuleFile: true
  },
  {
    id: "izokami",
    labelJa: "磯上 先生",
    readingJa: "いぞかみ",
    romaji: "Izokami",
    displayTitleJa: "磯上 先生（いぞかみ・Izokami）",
    shortRuleVi: "Đối chiếu mục tiêu định lượng ↔ kết quả thực tế, phân tích nguyên nhân cụ thể và kế hoạch hành động tiếp theo.",
    hasRuleFile: true
  },
  {
    id: "kubota",
    labelJa: "久保田 先生",
    readingJa: "くぼた",
    romaji: "Kubota",
    displayTitleJa: "久保田 先生（くぼた・Kubota）",
    shortRuleVi: "Bố cục 4 phần gọn gàng (Nội dung ・ Thành quả ・ Vấn đề ・ Việc ngày mai), chú trọng phối hợp tại hiện trường.",
    hasRuleFile: true
  }
];

const DEFAULT_NIPPO_RECURRING_TASKS = [
  { id: "day-tts", vi: "Dạy TTS", ja: "実習生への日本語指導（Dạy TTS）" },
  { id: "canh-test-tong", vi: "Canh test tổng", ja: "総合テストの試験監督（Canh test tổng）" },
  { id: "tan-lop-ks", vi: "Tan lớp KS", ja: "エンジニアクラスの終礼・片付け対応（Tan lớp KS）" },
  { id: "ho-tro-pv", vi: "Hỗ trợ PV", ja: "面接サポート対応（Hỗ trợ PV）" },
  { id: "giup-thay-co-sim", vi: "Giúp thầy cô SIM/ngân hàng", ja: "日本人講師のSIM・銀行手続きサポート（Giúp thầy cô SIM/ngân hàng）" },
  { id: "ho-tro-lau-5", vi: "Hỗ trợ lầu 5", ja: "5階フロアの業務サポート（Hỗ trợ lầu 5）" },
  { id: "ho-tro-chi-hieu", vi: "Hỗ trợ chị Hiếu", ja: "ヒエウさんの業務サポート（Hỗ trợ chị Hiếu）" }
];

function toLocalIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function monthKeyFromState() {
  return `${nippoState.currentYear}-${String(nippoState.currentMonth).padStart(2, "0")}`;
}

function loadLocalNippoProfile() {
  try {
    const raw = localStorage.getItem(NIPPO_PROFILE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalNippoProfile(profile) {
  try {
    localStorage.setItem(NIPPO_PROFILE_STORAGE_KEY, JSON.stringify(profile || {}));
  } catch {
    // ignore storage quota errors
  }
}

function persistNippoInputsLocally() {
  const current = {
    companyName: $("#nippo-company-name")?.value.trim() || "",
    reporterName: $("#nippo-reporter-name")?.value.trim() || "",
    studentCode: $("#nippo-student-code")?.value.trim() || "",
    teacherId: nippoState.teacherId || "katsumata"
  };
  nippoState.savedProfile = current;
  saveLocalNippoProfile(current);
}

function getTeachersList() {
  return nippoState.teachers.length ? nippoState.teachers : FALLBACK_NIPPO_TEACHERS;
}

function findTeacherById(teacherId) {
  return getTeachersList().find((t) => t.id === teacherId) || getTeachersList()[0];
}

function renderTeacherSelector() {
  const chipsContainer = $("#nippo-teacher-chips");
  const selectEl = $("#nippo-teacher-select");
  const list = getTeachersList();

  if (selectEl) {
    selectEl.innerHTML = list.map((t) =>
      `<option value="${escapeHtml(t.id)}">${escapeHtml(t.displayTitleJa || t.labelJa)}</option>`
    ).join("");
    selectEl.value = nippoState.teacherId;
  }

  if (chipsContainer) {
    chipsContainer.innerHTML = list.map((t) => {
      const active = t.id === nippoState.teacherId;
      return `
        <button type="button"
                class="nippo-teacher-chip ${active ? "is-active" : ""}"
                data-nippo-teacher="${escapeHtml(t.id)}"
                role="radio"
                aria-checked="${active ? "true" : "false"}">
          <strong lang="ja">${escapeHtml(t.labelJa)}</strong>
          <small lang="ja">${escapeHtml(t.readingJa)} · ${escapeHtml(t.romaji)}</small>
        </button>`;
    }).join("");
  }

  updateTeacherBrief();
}

function updateTeacherBrief() {
  const teacher = findTeacherById(nippoState.teacherId);
  if (!teacher) return;
  if ($("#nippo-template-hint")) {
    $("#nippo-template-hint").textContent = teacher.shortRuleVi || "";
  }
  const badge = $("#nippo-teacher-rule-badge");
  if (badge) {
    badge.textContent = teacher.hasRuleFile ? `Đã nạp rule · ${teacher.labelJa}` : `Chưa có file rule · ${teacher.labelJa}`;
    badge.classList.toggle("is-ready", Boolean(teacher.hasRuleFile));
  }
  const aiBtn = $("#nippo-export-ai");
  if (aiBtn && aiBtn.dataset.loadingActive !== "1") {
    aiBtn.textContent = `✦ Viết Nippo cho ${teacher.labelJa} (Cohere)`;
  }
  updateNippoCompactSummaries();
}

function isNippoSectionOpen(key) {
  const btn = document.querySelector(`[data-nippo-toggle="${key}"]`);
  return btn ? btn.getAttribute("aria-expanded") === "true" : true;
}

function setNippoSectionOpen(key, open) {
  const isOpen = Boolean(open);
  const btn = document.querySelector(`[data-nippo-toggle="${key}"]`);
  const body = document.querySelector(`[data-nippo-body="${key}"]`);
  if (btn) btn.setAttribute("aria-expanded", String(isOpen));
  if (body) body.hidden = !isOpen;
}

function updateNippoCompactSummaries() {
  const teacher = findTeacherById(nippoState.teacherId);
  const taskRows = [...($("#nippo-task-list")?.querySelectorAll(".nippo-task-row") || [])];
  const filledCount = taskRows.filter((r) => r.querySelector("[data-task-field='task']")?.value.trim()).length;
  const createSummary = $("#nippo-create-summary");
  if (createSummary) {
    const countLabel = filledCount ? `${filledCount} công việc` : "Chưa nhập việc";
    createSummary.textContent = `${teacher?.labelJa || "勝俣 先生"} · ${countLabel}`;
  }

  const company = $("#nippo-company-name")?.value.trim() || "";
  const reporter = $("#nippo-reporter-name")?.value.trim() || "";
  const code = $("#nippo-student-code")?.value.trim() || "";
  const profileSummary = $("#nippo-profile-summary");
  if (profileSummary) {
    if (company || reporter) {
      const parts = [company, reporter, code].filter(Boolean);
      profileSummary.textContent = `${parts.join(" · ")} (chạm để sửa)`;
    } else {
      profileSummary.textContent = "Nhập tên công ty & họ tên tiếng Nhật";
    }
  }
}

function selectNippoTeacher(teacherId, shouldPersist = true) {
  const valid = getTeachersList().find((t) => t.id === teacherId);
  if (!valid) return;
  nippoState.teacherId = valid.id;
  if ($("#nippo-teacher-select")) $("#nippo-teacher-select").value = valid.id;
  renderTeacherSelector();
  if (shouldPersist) persistNippoInputsLocally();
}

function renderNippoAiStatusBadge() {
  const chip = $("#nippo-ai-badge");
  const textEl = $("#nippo-ai-badge-text");
  if (!chip || !textEl) return;
  chip.classList.toggle("is-online", Boolean(nippoState.aiConfigured));
  textEl.textContent = nippoState.aiConfigured
    ? `Cohere sẵn sàng (${nippoState.aiModel})`
    : "Chưa cài AI_API_KEY (vẫn dùng được Mẫu nhanh)";
}

async function loadNippoTeachers(force = false) {
  if (!state.authenticated) return;
  if (nippoState.teachers.length && !force) return;
  try {
    const data = await api("/api/nippo/teachers");
    if (Array.isArray(data?.teachers) && data.teachers.length) {
      nippoState.teachers = data.teachers;
    }
    nippoState.aiConfigured = Boolean(data?.aiConfigured);
    nippoState.aiModel = data?.aiModel || "command-a-plus-05-2026";

    const localProf = loadLocalNippoProfile();
    const serverProf = data?.profile || {};
    nippoState.savedProfile = {
      companyName: serverProf.companyName || localProf.companyName || "",
      reporterName: serverProf.reporterName || localProf.reporterName || "",
      studentCode: serverProf.studentCode || localProf.studentCode || "",
      teacherId: serverProf.teacherId || localProf.teacherId || "katsumata"
    };
    nippoState.teacherId = findTeacherById(nippoState.savedProfile.teacherId).id;
    renderTeacherSelector();
    renderNippoAiStatusBadge();
  } catch {
    renderTeacherSelector();
    renderNippoAiStatusBadge();
  }
}

async function openSelectedTeacherRuleModal() {
  const teacherId = nippoState.teacherId || "katsumata";
  const modal = $("#nippo-rule-modal");
  if (!modal) return;
  const titleEl = $("#nippo-rule-modal-title");
  const metaEl = $("#nippo-rule-files-meta");
  const ruleTextEl = $("#nippo-rule-modal-text");
  const sampleWrapEl = $("#nippo-sample-modal-wrap");
  const sampleTextEl = $("#nippo-sample-modal-text");

  const teacher = findTeacherById(teacherId);
  if (titleEl) titleEl.textContent = `Quy tắc của ${teacher?.displayTitleJa || teacherId}`;
  if (metaEl) metaEl.textContent = "Đang tải nội dung file quy tắc…";
  if (ruleTextEl) ruleTextEl.textContent = "";
  if (sampleWrapEl) sampleWrapEl.hidden = true;
  modal.hidden = false;
  window.kotobaScrollLock?.lock("nippo-rule-modal");

  try {
    const detail = await api(`/api/nippo/teachers/${encodeURIComponent(teacherId)}/rule`);
    const files = Array.isArray(detail.fileNames) && detail.fileNames.length
      ? `Thư mục: nippo_rule/${detail.id}/ (${detail.fileNames.join(", ")})`
      : `Thư mục: nippo_rule/${detail.id}/ (chưa có file .txt)`;
    if (metaEl) metaEl.textContent = files;
    if (ruleTextEl) {
      ruleTextEl.textContent = detail.ruleText || "Chưa có nội dung file *_rule.txt trong thư mục giáo viên này.";
    }
    if (detail.sampleText && sampleWrapEl && sampleTextEl) {
      sampleTextEl.textContent = detail.sampleText;
      sampleWrapEl.hidden = false;
    } else if (sampleWrapEl) {
      sampleWrapEl.hidden = true;
    }
  } catch (error) {
    if (metaEl) metaEl.textContent = error.message || "Không tải được file quy tắc.";
  }
}

function hideTeacherRuleModal() {
  const modal = $("#nippo-rule-modal");
  if (modal) modal.hidden = true;
  window.kotobaScrollLock?.unlock("nippo-rule-modal");
}

function loadCustomNippoPresets() {
  try {
    const raw = localStorage.getItem(NIPPO_CUSTOM_PRESETS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomNippoPresets(list) {
  try {
    localStorage.setItem(NIPPO_CUSTOM_PRESETS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function getAllNippoPresets() {
  return [...DEFAULT_NIPPO_RECURRING_TASKS, ...loadCustomNippoPresets()];
}

function presetTaskLabel(preset) {
  const useJp = $("#nippo-preset-jp-toggle") ? $("#nippo-preset-jp-toggle").checked : true;
  return useJp && preset.ja ? preset.ja : preset.vi;
}

function currentNippoTaskNames() {
  return [...($("#nippo-task-list")?.querySelectorAll("[data-task-field='task']") || [])]
    .map((inp) => inp.value.trim())
    .filter(Boolean);
}

function isPresetActiveInList(preset, activeNames) {
  return activeNames.some((name) => name === preset.vi || name === preset.ja);
}

function renderNippoRecurringChips() {
  const container = $("#nippo-recurring-chips");
  if (!container) return;
  const activeNames = currentNippoTaskNames();
  const presets = getAllNippoPresets();
  container.innerHTML = presets.map((preset) => {
    const active = isPresetActiveInList(preset, activeNames);
    return `
      <span class="nippo-preset-wrap">
        <button type="button" class="nippo-preset-chip ${active ? "is-active" : ""}" data-nippo-preset-id="${escapeHtml(preset.id)}">
          <span>${active ? "✓" : "＋"}</span> ${escapeHtml(preset.vi)}
        </button>
        ${preset.custom ? `<button type="button" class="nippo-preset-del" data-del-nippo-preset="${escapeHtml(preset.id)}" title="Xóa nút này">×</button>` : ""}
      </span>`;
  }).join("");
}

function stripDatesAndTimesNippo(text) {
  return String(text || "")
    .replace(/\b\d{1,2}\s*[:：]\s*\d{2}\b/g, " ")
    .replace(/(?:ngày|date)\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/gi, " ")
    .replace(/\b20\d{2}年\d{1,2}月\d{1,2}日\b/g, " ");
}

function extractPrimaryNippoMetric(text) {
  const clean = stripDatesAndTimesNippo(text);
  const unitMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:câu|bài|em|bạn|học viên|tts|người|điểm|mục|hồ sơ|case|file|phần|khách|lần|trang|問|名|人|点|件|枚|個|ページ|課|%)/iu);
  if (unitMatch) {
    return parseFloat(unitMatch[1].replace(",", "."));
  }
  const nums = clean.match(/(?<!\d)\d+(?:[.,]\d+)?(?!\d)/g) || [];
  for (const token of nums) {
    const val = parseFloat(token.replace(",", "."));
    if (Number.isFinite(val) && val >= 0 && val < 10000) return val;
  }
  return null;
}

function computeTaskAchievementPercent(goal, actual) {
  const cleanGoal = stripDatesAndTimesNippo(goal).trim();
  const cleanActual = stripDatesAndTimesNippo(actual).trim();
  if (!cleanGoal && !cleanActual) return "";

  const ratioMatch = cleanActual.match(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/);
  if (ratioMatch) {
    const num = parseFloat(ratioMatch[1].replace(",", "."));
    const den = parseFloat(ratioMatch[2].replace(",", "."));
    if (den > 0 && num >= 0 && num <= den * 2) {
      return `${Math.min(100, Math.max(0, Math.round((num * 100) / den)))}%`;
    }
  }

  const pctMatch = cleanActual.match(/(\d{1,3}(?:[.,]\d+)?)\s*[%％]/);
  if (pctMatch) {
    const val = parseFloat(pctMatch[1].replace(",", "."));
    if (val >= 0 && val <= 200) {
      return `${Math.min(100, Math.max(0, Math.round(val)))}%`;
    }
  }

  const goalNum = extractPrimaryNippoMetric(cleanGoal);
  const actualNum = extractPrimaryNippoMetric(cleanActual);
  if (goalNum != null && actualNum != null && goalNum > 0 && actualNum >= 0) {
    return `${Math.min(100, Math.max(0, Math.round((actualNum * 100) / goalNum)))}%`;
  }

  const lower = cleanActual.toLowerCase();
  if (["chưa làm", "chưa hoàn thành", "hủy", "bị hoãn", "未完了", "中止"].some((kw) => lower.includes(kw))) {
    return "0%";
  }
  if (["hoàn thành", "hoàn tất", "xong hết", "đạt hết", "đầy đủ", "tất cả", "完了", "達成", "問題なし", "順調"].some((kw) => lower.includes(kw))) {
    return "100%";
  }
  return "";
}

function updateTaskRowAutoProgress(row) {
  if (!row) return;
  const badge = row.querySelector("[data-auto-pct]");
  if (!badge) return;
  const goal = row.querySelector("[data-task-field='goal']")?.value || "";
  const note = row.querySelector("[data-task-field='note']")?.value || "";
  const pct = computeTaskAchievementPercent(goal, note) || row.dataset.savedProgress || "";

  badge.classList.remove("is-full", "is-partial", "is-zero");
  if (!pct) {
    badge.textContent = "Tự tính từ KQ";
    return;
  }
  const numeric = parseInt(pct, 10);
  if (numeric >= 100) {
    badge.textContent = `${pct} · Đạt đủ`;
    badge.classList.add("is-full");
  } else if (numeric > 0) {
    badge.textContent = `${pct} · Tự tính`;
    badge.classList.add("is-partial");
  } else {
    badge.textContent = `${pct} · Chưa đạt`;
    badge.classList.add("is-zero");
  }
}

function setNippoHasNextDayPlan(enabled) {
  nippoState.hasNextDayPlan = Boolean(enabled);
  document.querySelectorAll("[data-next-plan-choice]").forEach((btn) => {
    const isYes = btn.dataset.nextPlanChoice === "yes";
    const active = isYes === nippoState.hasNextDayPlan;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  const textarea = $("#nippo-next-plan");
  const noNote = $("#nippo-no-plan-note");
  if (textarea) textarea.hidden = !nippoState.hasNextDayPlan;
  if (noNote) noNote.hidden = nippoState.hasNextDayPlan;
}

function toggleNippoRecurringPreset(presetId) {
  const preset = getAllNippoPresets().find((item) => item.id === presetId);
  if (!preset) return;
  const list = $("#nippo-task-list");
  if (!list) return;

  const rows = [...list.querySelectorAll(".nippo-task-row")];
  const existingRow = rows.find((row) => {
    const val = row.querySelector("[data-task-field='task']")?.value.trim();
    return val === preset.vi || val === preset.ja;
  });

  if (existingRow) {
    if (rows.length <= 1) {
      existingRow.querySelectorAll("input, textarea").forEach((inp) => { inp.value = ""; });
      delete existingRow.dataset.savedProgress;
      updateTaskRowAutoProgress(existingRow);
    } else {
      existingRow.remove();
    }
    renderNippoRecurringChips();
    return;
  }

  const label = presetTaskLabel(preset);
  const blankRow = rows.find((row) => !row.querySelector("[data-task-field='task']")?.value.trim());
  if (blankRow) {
    blankRow.querySelector("[data-task-field='task']").value = label;
    updateTaskRowAutoProgress(blankRow);
  } else {
    appendNippoTaskRow({ timeSlot: "", task: label, assigner: "", goal: "", note: "" });
  }
  renderNippoRecurringChips();
  updateNippoCompactSummaries();
}

async function copyYesterdayNippoTasks() {
  if (!nippoState.selectedDate) return;
  const curr = new Date(`${nippoState.selectedDate}T12:00:00`);
  curr.setDate(curr.getDate() - 1);
  const prevIso = toLocalIsoDate(curr);
  try {
    const prev = await api(`/api/nippo/${encodeURIComponent(prevIso)}`);
    const prevTasks = Array.isArray(prev.tasks) ? prev.tasks.filter((t) => t.task?.trim()) : [];
    if (!prevTasks.length) {
      toast(`Ngày hôm qua (${prevIso}) chưa có công việc nào để sao chép.`, "info");
      return;
    }
    const list = $("#nippo-task-list");
    if (!list) return;
    list.innerHTML = "";
    prevTasks.forEach((task) => appendNippoTaskRow(task));
    renderNippoRecurringChips();
    updateNippoCompactSummaries();
    toast(`Đã sao chép ${prevTasks.length} công việc từ ngày ${prevIso}.`, "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

function bindNippoEvents() {
  renderTeacherSelector();
  renderNippoRecurringChips();

  $("#view-nippo")?.addEventListener("click", (event) => {
    const toggleBtn = event.target.closest("[data-nippo-toggle]");
    if (!toggleBtn) return;
    const key = toggleBtn.dataset.nippoToggle;
    if (key) {
      setNippoSectionOpen(key, !isNippoSectionOpen(key));
    }
  });

  $("#nippo-teacher-chips")?.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-nippo-teacher]");
    if (chip) selectNippoTeacher(chip.dataset.nippoTeacher);
  });
  $("#nippo-teacher-select")?.addEventListener("change", (event) => {
    selectNippoTeacher(event.target.value);
  });
  $("#nippo-view-rule-btn")?.addEventListener("click", openSelectedTeacherRuleModal);
  $("#nippo-rule-modal-close")?.addEventListener("click", hideTeacherRuleModal);
  $("#nippo-rule-modal")?.addEventListener("click", (event) => {
    if (event.target === $("#nippo-rule-modal")) hideTeacherRuleModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("#nippo-rule-modal")?.hidden) hideTeacherRuleModal();
  });

  ["#nippo-company-name", "#nippo-reporter-name", "#nippo-student-code"].forEach((sel) => {
    $(sel)?.addEventListener("input", updateNippoCompactSummaries);
    $(sel)?.addEventListener("change", () => {
      persistNippoInputsLocally();
      updateNippoCompactSummaries();
    });
    $(sel)?.addEventListener("blur", persistNippoInputsLocally);
  });

  $("#nippo-preset-jp-toggle")?.addEventListener("change", renderNippoRecurringChips);
  $("#nippo-recurring-chips")?.addEventListener("click", (event) => {
    const delBtn = event.target.closest("[data-del-nippo-preset]");
    if (delBtn) {
      const id = delBtn.dataset.delNippoPreset;
      saveCustomNippoPresets(loadCustomNippoPresets().filter((p) => p.id !== id));
      renderNippoRecurringChips();
      return;
    }
    const chip = event.target.closest("[data-nippo-preset-id]");
    if (chip) toggleNippoRecurringPreset(chip.dataset.nippoPresetId);
  });

  $("#nippo-add-custom-preset")?.addEventListener("click", () => {
    const input = $("#nippo-custom-preset-input");
    const val = input?.value.trim();
    if (!val) return toast("Hãy nhập tên công việc lặp lại muốn lưu.", "error");
    const custom = loadCustomNippoPresets();
    if (custom.some((p) => p.vi.toLowerCase() === val.toLowerCase()) || DEFAULT_NIPPO_RECURRING_TASKS.some((p) => p.vi.toLowerCase() === val.toLowerCase())) {
      return toast("Công việc này đã có trong danh sách nút nhanh.", "info");
    }
    custom.push({ id: `custom-${Date.now()}`, vi: val, ja: val, custom: true });
    saveCustomNippoPresets(custom);
    input.value = "";
    renderNippoRecurringChips();
    toast(`Đã lưu "${val}" vào nút chọn nhanh.`, "success");
  });

  $("#nippo-copy-yesterday")?.addEventListener("click", copyYesterdayNippoTasks);
  $("#nippo-task-list")?.addEventListener("input", (event) => {
    renderNippoRecurringChips();
    updateNippoCompactSummaries();
    const row = event.target.closest(".nippo-task-row");
    if (row) {
      delete row.dataset.savedProgress;
      updateTaskRowAutoProgress(row);
    }
  });
  document.querySelectorAll("[data-next-plan-choice]").forEach((btn) => {
    btn.addEventListener("click", () => setNippoHasNextDayPlan(btn.dataset.nextPlanChoice === "yes"));
  });
  $("#nippo-prev-month")?.addEventListener("click", () => shiftNippoMonth(-1));
  $("#nippo-next-month")?.addEventListener("click", () => shiftNippoMonth(1));
  $("#nippo-today-btn")?.addEventListener("click", () => {
    const now = new Date();
    nippoState.currentYear = now.getFullYear();
    nippoState.currentMonth = now.getMonth() + 1;
    nippoState.selectedDate = toLocalIsoDate(now);
    loadNippoMonth();
  });

  $("#nippo-cal-grid")?.addEventListener("click", (event) => {
    const dayBtn = event.target.closest("[data-nippo-date]");
    if (!dayBtn) return;
    nippoState.selectedDate = dayBtn.dataset.nippoDate;
    const [y, m] = nippoState.selectedDate.split("-").map(Number);
    if (y !== nippoState.currentYear || m !== nippoState.currentMonth) {
      nippoState.currentYear = y;
      nippoState.currentMonth = m;
      loadNippoMonth();
      return;
    }
    renderNippoCalendar();
    loadNippoDate(nippoState.selectedDate);
  });

  $("#nippo-add-task")?.addEventListener("click", () => {
    appendNippoTaskRow({ timeSlot: "", task: "", assigner: "", goal: "", note: "" });
    updateNippoCompactSummaries();
  });

  $("#nippo-task-list")?.addEventListener("click", (event) => {
    const removeBtn = event.target.closest("[data-remove-nippo-task]");
    if (!removeBtn) return;
    const rows = $("#nippo-task-list").querySelectorAll(".nippo-task-row");
    if (rows.length <= 1) {
      rows[0].querySelectorAll("input, textarea").forEach((inp) => { inp.value = ""; });
      delete rows[0].dataset.savedProgress;
      updateTaskRowAutoProgress(rows[0]);
      renderNippoRecurringChips();
      updateNippoCompactSummaries();
      return;
    }
    removeBtn.closest(".nippo-task-row")?.remove();
    renderNippoRecurringChips();
    updateNippoCompactSummaries();
  });

  $("#nippo-save-draft")?.addEventListener("click", () => saveOrExportNippo(false, false));
  $("#nippo-export-template")?.addEventListener("click", () => saveOrExportNippo(true, false));
  $("#nippo-export-ai")?.addEventListener("click", () => saveOrExportNippo(true, true));
  $("#nippo-delete-btn")?.addEventListener("click", deleteCurrentNippo);

  $("#nippo-copy-btn")?.addEventListener("click", () => {
    const text = $("#nippo-output-text")?.value || "";
    if (!text) return toast("Chưa có nội dung Nippo để sao chép.", "error");
    navigator.clipboard?.writeText(text)
      .then(() => toast("Đã sao chép bản Nippo tiếng Nhật!", "success"))
      .catch(() => toast("Không thể sao chép.", "error"));
  });

  $("#nippo-copy-all-btn")?.addEventListener("click", () => {
    const jp = $("#nippo-output-text")?.value || "";
    const vi = $("#nippo-output-translation")?.dataset.rawText || "";
    if (!jp) return toast("Chưa có nội dung Nippo để sao chép.", "error");
    const combined = vi ? `${jp}\n\n---\nBản dịch tiếng Việt đối chiếu:\n${vi}` : jp;
    navigator.clipboard?.writeText(combined)
      .then(() => toast("Đã sao chép cả bản Nhật và bản dịch Việt!", "success"))
      .catch(() => toast("Không thể sao chép.", "error"));
  });

  $("#nippo-download-btn")?.addEventListener("click", () => {
    const jp = $("#nippo-output-text")?.value || "";
    const vi = $("#nippo-output-translation")?.dataset.rawText || "";
    if (!jp) return toast("Chưa có nội dung Nippo để tải.", "error");
    const content = vi ? `${jp}\n\n---\nBản dịch tiếng Việt đối chiếu:\n${vi}` : jp;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `nippo-${nippoState.selectedDate}-${nippoState.teacherId}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  });
}

function shiftNippoMonth(delta) {
  const d = new Date(nippoState.currentYear, nippoState.currentMonth - 1 + delta, 1);
  nippoState.currentYear = d.getFullYear();
  nippoState.currentMonth = d.getMonth() + 1;
  loadNippoMonth();
}

async function loadNippoMonth(force = false) {
  if (!state.authenticated) return;
  const monthStr = monthKeyFromState();
  if (!force && nippoState.monthCache.has(monthStr)) {
    if (nippoState.loadedMonthKey === monthStr && nippoState.loadedDateKey === nippoState.selectedDate) {
      return;
    }
    nippoState.monthReports = new Map(nippoState.monthCache.get(monthStr));
    nippoState.loadedMonthKey = monthStr;
    renderNippoCalendar();
    await loadNippoDate(nippoState.selectedDate, false);
    return;
  }

  setBoxLoading($("#nippo-cal-grid"), true);
  try {
    await loadNippoTeachers();
    const data = await api(`/api/nippo?month=${encodeURIComponent(monthStr)}`);
    nippoState.monthReports = new Map();
    (data.reports || []).forEach((item) => {
      nippoState.monthReports.set(item.date, item);
    });
    nippoState.monthCache.set(monthStr, new Map(nippoState.monthReports));
    nippoState.loadedMonthKey = monthStr;
    renderNippoCalendar();
    await loadNippoDate(nippoState.selectedDate, force);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBoxLoading($("#nippo-cal-grid"), false);
  }
}

function renderNippoCalendar() {
  const year = nippoState.currentYear;
  const month = nippoState.currentMonth;
  $("#nippo-month-title").textContent = `Tháng ${String(month).padStart(2, "0")} / ${year}`;

  const reports = [...nippoState.monthReports.values()];
  $("#nippo-month-exported").textContent = reports.filter((r) => r.hasExported).length;
  $("#nippo-month-total").textContent = reports.length;

  const firstOfMonth = new Date(year, month - 1, 1);
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, month - 1, 1 - startOffset);
  const todayIso = toLocalIsoDate(new Date());

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const iso = toLocalIsoDate(date);
    const inMonth = date.getMonth() === month - 1;
    const summary = nippoState.monthReports.get(iso);
    const classes = ["nippo-day"];
    if (!inMonth) classes.push("is-outside");
    if (iso === todayIso) classes.push("is-today");
    if (iso === nippoState.selectedDate) classes.push("is-selected");
    if (summary) classes.push(summary.hasExported ? "has-nippo" : "has-draft");

    const title = summary
      ? `${iso}: ${summary.hasExported ? "Đã xuất Nippo" : "Bản nháp"} (${summary.taskCount} việc)`
      : `${iso}: Chưa có Nippo`;

    cells.push(`
      <button type="button" class="${classes.join(" ")}" data-nippo-date="${iso}" title="${escapeHtml(title)}">
        <span>${date.getDate()}</span>
        ${summary ? `<span class="nippo-day-dot" aria-hidden="true"></span>` : ""}
      </button>
    `);
  }
  $("#nippo-cal-grid").innerHTML = cells.join("");
}

function applyNippoDatePayload(dateIso, data) {
  nippoState.currentExists = Boolean(data.exists);
  nippoState.loadedDateKey = dateIso;

  const statusPill = $("#nippo-day-status");
  statusPill.classList.remove("is-exported", "is-draft");
  if (!data.exists) {
    statusPill.textContent = "Chưa viết";
  } else if (data.generatedNippo) {
    statusPill.textContent = "Đã viết xong";
    statusPill.classList.add("is-exported");
  } else {
    statusPill.textContent = "Đang nháp";
    statusPill.classList.add("is-draft");
  }

  const prof = nippoState.savedProfile || {};
  const localProf = loadLocalNippoProfile();

  $("#nippo-company-name").value = data.companyName || prof.companyName || localProf.companyName || "";
  $("#nippo-reporter-name").value = data.reporterName || prof.reporterName || localProf.reporterName || state.name || "";
  $("#nippo-student-code").value = data.studentCode || prof.studentCode || localProf.studentCode || "";
  $("#nippo-project-name").value = data.projectName || "";
  $("#nippo-work-location").value = data.workLocation || "出社";

  const chosenTeacher = data.teacherId || prof.teacherId || localProf.teacherId || "katsumata";
  selectNippoTeacher(findTeacherById(chosenTeacher).id, false);

  setNippoHasNextDayPlan(data.hasNextDayPlan !== false);
  $("#nippo-next-plan").value = data.nextDayPlan || "";
  $("#nippo-issues").value = data.issuesAndThoughts || "";
  $("#nippo-delete-btn").hidden = !data.exists;

  const taskList = $("#nippo-task-list");
  taskList.innerHTML = "";
  const tasks = Array.isArray(data.tasks) && data.tasks.length
    ? data.tasks
    : [{ timeSlot: "09:00～12:00", task: "", assigner: "", goal: "", note: "" }];
  tasks.forEach((task) => appendNippoTaskRow(task));
  renderNippoRecurringChips();

  const hasProfileComplete = Boolean($("#nippo-company-name").value.trim() && $("#nippo-reporter-name").value.trim());
  setNippoSectionOpen("profile", !hasProfileComplete);
  setNippoSectionOpen("recurring", false);

  renderNippoHints([]);
  const outputCard = $("#nippo-output-card");
  const transDrawer = $("#nippo-translation-drawer");
  if (data.generatedNippo) {
    $("#nippo-output-text").value = data.generatedNippo;
    $("#nippo-output-meta").textContent = `Đã lưu cho ngày ${dateIso}`;
    const transBox = $("#nippo-output-translation");
    if (data.generatedTranslation) {
      transBox.dataset.rawText = data.generatedTranslation;
      transBox.innerHTML = `<strong>Bản dịch tiếng Việt đối chiếu:</strong>\n${escapeHtml(data.generatedTranslation)}`;
      transBox.hidden = false;
      if (transDrawer) transDrawer.hidden = false;
      setNippoSectionOpen("translation", false);
    } else {
      transBox.dataset.rawText = "";
      transBox.hidden = true;
      if (transDrawer) transDrawer.hidden = true;
    }
    outputCard.hidden = false;
    setNippoSectionOpen("viewer", true);
    setNippoSectionOpen("create", false);
  } else {
    $("#nippo-output-text").value = "";
    outputCard.hidden = true;
    if (transDrawer) transDrawer.hidden = true;
    setNippoSectionOpen("create", true);
  }
  updateNippoCompactSummaries();
}

async function loadNippoDate(dateIso, force = false) {
  const dateObj = new Date(`${dateIso}T12:00:00`);
  const jpWeekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const viFormatter = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  $("#nippo-selected-date-title").textContent = `${viFormatter.format(dateObj)} (${dateObj.getFullYear()}年${String(dateObj.getMonth() + 1).padStart(2, "0")}月${String(dateObj.getDate()).padStart(2, "0")}日・${jpWeekdays[dateObj.getDay()]})`;

  if (!force && nippoState.dayCache.has(dateIso)) {
    if (nippoState.loadedDateKey !== dateIso) {
      applyNippoDatePayload(dateIso, nippoState.dayCache.get(dateIso));
    }
    return;
  }

  try {
    const data = await api(`/api/nippo/${encodeURIComponent(dateIso)}`);
    nippoState.dayCache.set(dateIso, data);
    applyNippoDatePayload(dateIso, data);
  } catch (error) {
    toast(error.message, "error");
  }
}

function appendNippoTaskRow(task = {}) {
  const container = $("#nippo-task-list");
  if (!container) return;
  const row = document.createElement("div");
  row.className = "nippo-task-row";
  if (task.progress) {
    row.dataset.savedProgress = task.progress;
  }
  row.innerHTML = `
    <div class="nippo-task-top">
      <label class="nippo-mini-field">
        <span>Khung giờ</span>
        <input type="text" data-task-field="timeSlot" maxlength="40" placeholder="09:00～12:00" value="${escapeHtml(task.timeSlot || "")}">
      </label>
      <label class="nippo-mini-field is-task-name">
        <span>Tên công việc đã làm</span>
        <input type="text" data-task-field="task" maxlength="300" placeholder="VD: Dạy thực tập sinh / Hỗ trợ PV..." value="${escapeHtml(task.task || "")}">
      </label>
      <label class="nippo-mini-field">
        <span>Người giao việc <small>(nếu có)</small></span>
        <input type="text" data-task-field="assigner" maxlength="80" placeholder="VD: 勝俣先生 / chị Hiếu" value="${escapeHtml(task.assigner || "")}">
      </label>
      <div class="nippo-auto-pct-box">
        <span>Tỷ lệ đạt (tự tính)</span>
        <strong class="nippo-auto-pct-badge" data-auto-pct>Tự tính từ KQ</strong>
      </div>
      <button type="button" class="nippo-task-remove" data-remove-nippo-task title="Xóa công việc này" aria-label="Xóa công việc này">×</button>
    </div>
    <div class="nippo-task-bottom">
      <label class="nippo-mini-field">
        <span>Mục tiêu ban đầu <small>(ghi số lượng để hệ thống tự tính %)</small></span>
        <input type="text" data-task-field="goal" maxlength="300" placeholder="VD: Học viên trả lời được 15 câu / Hoàn thành 5 hồ sơ" value="${escapeHtml(task.goal || "")}">
      </label>
      <label class="nippo-mini-field">
        <span>Kết quả thực tế &amp; chi tiết / lỗi sai cần chú ý</span>
        <textarea rows="2" data-task-field="note" maxlength="800" placeholder="VD: Đạt 12/15 câu (hoặc 12 câu), 3 em còn chậm phần nghe...">${escapeHtml(task.note || "")}</textarea>
      </label>
    </div>
  `;
  container.appendChild(row);
  updateTaskRowAutoProgress(row);
}

function renderNippoHints(hints) {
  const box = $("#nippo-hints-box");
  const list = $("#nippo-hints-list");
  if (!box || !list) return;
  const items = Array.isArray(hints) ? hints.filter((h) => String(h || "").trim()) : [];
  if (!items.length) {
    box.hidden = true;
    list.innerHTML = "";
    return;
  }
  list.innerHTML = items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  box.hidden = false;
}

function readNippoFormPayload(useAi) {
  const tasks = [...$("#nippo-task-list").querySelectorAll(".nippo-task-row")].map((row) => {
    const goal = row.querySelector("[data-task-field='goal']")?.value.trim() || "";
    const note = row.querySelector("[data-task-field='note']")?.value.trim() || "";
    return {
      timeSlot: row.querySelector("[data-task-field='timeSlot']").value.trim(),
      task: row.querySelector("[data-task-field='task']").value.trim(),
      assigner: row.querySelector("[data-task-field='assigner']")?.value.trim() || "",
      goal,
      note,
      progress: computeTaskAchievementPercent(goal, note) || row.dataset.savedProgress || ""
    };
  }).filter((item) => item.task || item.timeSlot || item.note || item.assigner || item.goal);

  return {
    teacherId: nippoState.teacherId || "katsumata",
    companyName: $("#nippo-company-name")?.value.trim() || "",
    reporterName: $("#nippo-reporter-name")?.value.trim() || "",
    studentCode: $("#nippo-student-code")?.value.trim() || "",
    projectName: $("#nippo-project-name")?.value.trim() || "",
    workLocation: $("#nippo-work-location")?.value || "出社",
    tasks,
    hasNextDayPlan: nippoState.hasNextDayPlan,
    nextDayPlan: nippoState.hasNextDayPlan ? ($("#nippo-next-plan")?.value.trim() || "") : "",
    issuesAndThoughts: $("#nippo-issues")?.value.trim() || "",
    useAi
  };
}

async function saveOrExportNippo(exportNow, useAi) {
  persistNippoInputsLocally();
  const payload = readNippoFormPayload(useAi);

  if (exportNow && !payload.reporterName) {
    toast("Vui lòng nhập Họ tên bằng tiếng Nhật (氏名) ở Bước 1.", "error");
    $("#nippo-reporter-name")?.focus();
    return;
  }
  if (exportNow && !payload.tasks.length) {
    toast("Hãy thêm ít nhất 1 công việc ở Bước 2 trước khi tạo Nippo.", "error");
    return;
  }
  if (payload.tasks.some((t) => !t.task)) {
    toast("Mỗi dòng công việc cần có tên công việc.", "error");
    return;
  }

  const targetBtn = exportNow
    ? (useAi ? $("#nippo-export-ai") : $("#nippo-export-template"))
    : $("#nippo-save-draft");
  const teacher = findTeacherById(payload.teacherId);
  const loadingText = exportNow
    ? (useAi ? `Cohere đang viết theo rule ${teacher?.labelJa || ""}…` : "Đang xuất Nippo…")
    : "Đang lưu nháp…";

  await withButtonLoading(targetBtn, loadingText, async () => {
    try {
      const endpoint = exportNow
        ? `/api/nippo/${encodeURIComponent(nippoState.selectedDate)}/export`
        : `/api/nippo/${encodeURIComponent(nippoState.selectedDate)}`;
      const method = exportNow ? "POST" : "PUT";
      const result = await api(endpoint, { method, body: JSON.stringify(payload) });

      nippoState.monthReports.set(result.date, {
        date: result.date,
        projectName: result.projectName,
        workLocation: result.workLocation,
        taskCount: (result.tasks || []).length,
        hasExported: Boolean(result.generatedNippo),
        updatedAt: result.updatedAt
      });
      nippoState.monthCache.set(monthKeyFromState(), new Map(nippoState.monthReports));
      nippoState.dayCache.delete(nippoState.selectedDate);
      renderNippoCalendar();
      await loadNippoDate(nippoState.selectedDate, true);

      if (exportNow) {
        renderNippoHints(result.missingHints || []);
        $("#nippo-output-meta").textContent = `${result.provider || "Mẫu chuẩn"} · ${result.date}`;
        $("#nippo-output-card")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        window.refreshDashboardStats?.({ triggerCelebration: true });
        toast("Đã tạo và lưu Nippo thành công!", "success");
      } else {
        window.refreshDashboardStats?.({ triggerCelebration: true });
        toast("Đã lưu bản nháp Nippo.", "success");
      }
    } catch (error) {
      toast(error.message, "error", 5200);
    }
  });
}

async function deleteCurrentNippo() {
  if (!nippoState.currentExists) return;
  const ok = await window.kotobaConfirm({
    eyebrow: "XÁC NHẬN XÓA NIPPO",
    title: `Xóa báo cáo ngày ${nippoState.selectedDate}?`,
    message: "Báo cáo Nippo của ngày này sẽ bị xóa khỏi lịch sử lưu trữ.",
    confirmText: "Xóa Nippo",
    cancelText: "Hủy",
    tone: "danger"
  });
  if (!ok) return;
  await withButtonLoading($("#nippo-delete-btn"), "Đang xóa…", async () => {
    try {
      await api(`/api/nippo/${encodeURIComponent(nippoState.selectedDate)}`, { method: "DELETE" });
      nippoState.monthReports.delete(nippoState.selectedDate);
      nippoState.monthCache.set(monthKeyFromState(), new Map(nippoState.monthReports));
      nippoState.dayCache.delete(nippoState.selectedDate);
      renderNippoCalendar();
      await loadNippoDate(nippoState.selectedDate, true);
      toast("Đã xóa Nippo.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}
