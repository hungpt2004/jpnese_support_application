const nippoState = {
  currentYear: new Date().getFullYear(),
  currentMonth: new Date().getMonth() + 1,
  selectedDate: toLocalIsoDate(new Date()),
  monthReports: new Map(),
  currentExists: false
};

function toLocalIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function monthKeyFromState() {
  return `${nippoState.currentYear}-${String(nippoState.currentMonth).padStart(2, "0")}`;
}

const NIPPO_TEMPLATE_META = {
  "engineer-team": {
    hint: "Phù hợp gửi Leader/PM hằng ngày: liệt kê đầu việc, tiến độ %, vấn đề cần báo cáo và kế hoạch ngày mai.",
    issuesLabel: "Vấn đề / Cần trao đổi (課題・相談事項)",
    planLabel: "Kế hoạch ngày mai (翌営業日の予定)"
  },
  "sensei-training": {
    hint: "Phù hợp gửi Sensei / Giáo viên hướng dẫn: nhấn mạnh điều đã học, nhận thức mới và điểm muốn hỏi.",
    issuesLabel: "Điều đã hiểu & Câu hỏi gửi Sensei (気づき・質問)",
    planLabel: "Mục tiêu buổi học / thực tập tới (次回の目標)"
  },
  "kpt-retro": {
    hint: "Khung KPT (Keep / Problem / Try) rất phổ biến ở các team Agile & startup Nhật.",
    issuesLabel: "Problem — Khó khăn / điểm cần cải thiện",
    planLabel: "Try — Hành động cải thiện sẽ thử ngày mai"
  },
  "ywt-mentor": {
    hint: "Khung YWT (やったこと・わかったこと・つぎにやること) gọn nhẹ cho thực tập sinh và nhân viên mới.",
    issuesLabel: "W (わかったこと) — Bài học rút ra hôm nay",
    planLabel: "T (つぎにやること) — Việc tiếp theo sẽ làm"
  },
  "client-formal": {
    hint: "Mẫu trang trọng với kính ngữ chuẩn mực (いつも大変お世話になっております) để gửi khách hàng hoặc cấp trên.",
    issuesLabel: "Vấn đề & Tình trạng xử lý (課題および対応状況)",
    planLabel: "Dự kiến công việc ngày mai (翌営業日の予定)"
  }
};

function updateNippoTemplateMeta() {
  const style = $("#nippo-template-style")?.value || "engineer-team";
  const meta = NIPPO_TEMPLATE_META[style] || NIPPO_TEMPLATE_META["engineer-team"];
  if ($("#nippo-template-hint")) $("#nippo-template-hint").textContent = meta.hint;
  if ($("#nippo-issues-label")) $("#nippo-issues-label").textContent = meta.issuesLabel;
  if ($("#nippo-next-plan-label")) $("#nippo-next-plan-label").textContent = meta.planLabel;
}

const NIPPO_CUSTOM_PRESETS_KEY = "kotoba_nippo_custom_presets_v1";

const DEFAULT_NIPPO_RECURRING_TASKS = [
  { id: "day-tts", vi: "Dạy TTS", ja: "実習生への日本語指導（Dạy TTS）" },
  { id: "canh-test-tong", vi: "Canh test tổng", ja: "総合テストの試験監督（Canh test tổng）" },
  { id: "tan-lop-ks", vi: "Tan lớp KS", ja: "エンジニアクラスの終礼・片付け対応（Tan lớp KS）" },
  { id: "ho-tro-pv", vi: "Hỗ trợ PV", ja: "面接サポート対応（Hỗ trợ PV）" },
  { id: "giup-thay-co-sim", vi: "Giúp đỡ thầy cô về SIM/ngân hàng", ja: "日本人講師のSIM・銀行手続きサポート（Giúp thầy cô SIM/ngân hàng）" },
  { id: "ho-tro-lau-5", vi: "Hỗ trợ lầu 5", ja: "5階フロアの業務サポート（Hỗ trợ lầu 5）" },
  { id: "ho-tro-chi-hieu", vi: "Hỗ trợ chị Hiếu", ja: "ヒエウさんの業務サポート（Hỗ trợ chị Hiếu）" }
];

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
        ${preset.custom ? `<button type="button" class="nippo-preset-del" data-del-nippo-preset="${escapeHtml(preset.id)}" title="Xóa mẫu này">×</button>` : ""}
      </span>`;
  }).join("");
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
      existingRow.querySelectorAll("input").forEach((inp) => { inp.value = ""; });
      existingRow.querySelector("[data-task-field='progress']").value = "100%";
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
    if (!blankRow.querySelector("[data-task-field='progress']").value.trim()) {
      blankRow.querySelector("[data-task-field='progress']").value = "100%";
    }
  } else {
    appendNippoTaskRow({ timeSlot: "", task: label, progress: "100%", note: "" });
  }
  renderNippoRecurringChips();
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
    toast(`Đã sao chép ${prevTasks.length} đầu việc từ ngày ${prevIso}.`, "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

function bindNippoEvents() {
  renderNippoRecurringChips();
  $("#nippo-template-style")?.addEventListener("change", updateNippoTemplateMeta);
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
      return toast("Công việc này đã có trong danh sách mẫu nhanh.", "info");
    }
    custom.push({ id: `custom-${Date.now()}`, vi: val, ja: val, custom: true });
    saveCustomNippoPresets(custom);
    input.value = "";
    renderNippoRecurringChips();
    toast(`Đã lưu "${val}" vào danh sách việc lặp lại.`, "success");
  });
  $("#nippo-copy-yesterday")?.addEventListener("click", copyYesterdayNippoTasks);
  $("#nippo-task-list")?.addEventListener("input", renderNippoRecurringChips);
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
    appendNippoTaskRow({ timeSlot: "", task: "", progress: "100%", note: "" });
  });

  $("#nippo-task-list")?.addEventListener("click", (event) => {
    const removeBtn = event.target.closest("[data-remove-nippo-task]");
    if (!removeBtn) return;
    const rows = $("#nippo-task-list").querySelectorAll(".nippo-task-row");
    if (rows.length <= 1) {
      rows[0].querySelectorAll("input").forEach((inp) => { inp.value = ""; });
      rows[0].querySelector("[data-task-field='progress']").value = "100%";
      renderNippoRecurringChips();
      return;
    }
    removeBtn.closest(".nippo-task-row")?.remove();
    renderNippoRecurringChips();
  });

  $("#nippo-save-draft")?.addEventListener("click", () => saveOrExportNippo(false, false));
  $("#nippo-export-template")?.addEventListener("click", () => saveOrExportNippo(true, false));
  $("#nippo-export-ai")?.addEventListener("click", () => saveOrExportNippo(true, true));
  $("#nippo-delete-btn")?.addEventListener("click", deleteCurrentNippo);

  $("#nippo-copy-btn")?.addEventListener("click", () => {
    const text = $("#nippo-output-text")?.value || "";
    if (!text) return toast("Chưa có nội dung Nippo để sao chép.", "error");
    navigator.clipboard?.writeText(text)
      .then(() => toast("Đã sao chép Nippo!", "success"))
      .catch(() => toast("Không thể sao chép.", "error"));
  });

  $("#nippo-download-btn")?.addEventListener("click", () => {
    const text = $("#nippo-output-text")?.value || "";
    if (!text) return toast("Chưa có nội dung Nippo để tải.", "error");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `nippo-${nippoState.selectedDate}.txt`;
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

async function loadNippoMonth() {
  if (!state.authenticated) return;
  setBoxLoading($("#nippo-calendar-grid"), true);
  try {
    const monthStr = monthKeyFromState();
    const data = await api(`/api/nippo?month=${encodeURIComponent(monthStr)}`);
    nippoState.monthReports = new Map();
    (data.reports || []).forEach((item) => {
      nippoState.monthReports.set(item.date, item);
    });
    renderNippoCalendar();
    await loadNippoDate(nippoState.selectedDate);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    setBoxLoading($("#nippo-calendar-grid"), false);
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
  const startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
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

async function loadNippoDate(dateIso) {
  const dateObj = new Date(`${dateIso}T12:00:00`);
  const jpWeekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const viFormatter = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  $("#nippo-selected-date-title").textContent = `${viFormatter.format(dateObj)} (${dateObj.getFullYear()}年${String(dateObj.getMonth() + 1).padStart(2, "0")}月${String(dateObj.getDate()).padStart(2, "0")}日・${jpWeekdays[dateObj.getDay()]})`;

  try {
    const data = await api(`/api/nippo/${encodeURIComponent(dateIso)}`);
    nippoState.currentExists = Boolean(data.exists);

    const statusPill = $("#nippo-day-status");
    statusPill.classList.remove("is-exported", "is-draft");
    if (!data.exists) {
      statusPill.textContent = "Chưa tạo";
    } else if (data.generatedNippo) {
      statusPill.textContent = "Đã xuất Nippo";
      statusPill.classList.add("is-exported");
    } else {
      statusPill.textContent = "Bản nháp";
      statusPill.classList.add("is-draft");
    }

    $("#nippo-reporter-name").value = data.reporterName || state.name || "";
    $("#nippo-project-name").value = data.projectName || "";
    $("#nippo-work-location").value = data.workLocation || "リモート";
    if ($("#nippo-template-style")) {
      $("#nippo-template-style").value = data.templateStyle || "engineer-team";
      updateNippoTemplateMeta();
    }
    $("#nippo-next-plan").value = data.nextDayPlan || "";
    $("#nippo-issues").value = data.issuesAndThoughts || "";
    $("#nippo-delete-btn").hidden = !data.exists;

    const taskList = $("#nippo-task-list");
    taskList.innerHTML = "";
    const tasks = Array.isArray(data.tasks) && data.tasks.length
      ? data.tasks
      : [{ timeSlot: "09:00-12:00", task: "", progress: "100%", note: "" }];
    tasks.forEach((task) => appendNippoTaskRow(task));
    renderNippoRecurringChips();

    const outputCard = $("#nippo-output-card");
    if (data.generatedNippo) {
      $("#nippo-output-text").value = data.generatedNippo;
      $("#nippo-output-meta").textContent = `Đã lưu cho ngày ${dateIso}`;
      const transBox = $("#nippo-output-translation");
      if (data.generatedTranslation) {
        transBox.innerHTML = `<strong>Tóm tắt tiếng Việt:</strong>\n${escapeHtml(data.generatedTranslation)}`;
        transBox.hidden = false;
      } else {
        transBox.hidden = true;
      }
      outputCard.hidden = false;
    } else {
      $("#nippo-output-text").value = "";
      outputCard.hidden = true;
    }
  } catch (error) {
    toast(error.message, "error");
  }
}

function appendNippoTaskRow(task = {}) {
  const container = $("#nippo-task-list");
  if (!container) return;
  const row = document.createElement("div");
  row.className = "nippo-task-row";
  row.innerHTML = `
    <input type="text" data-task-field="timeSlot" maxlength="40" placeholder="09:00-12:00" value="${escapeHtml(task.timeSlot || "")}" aria-label="Khung giờ">
    <input type="text" data-task-field="task" maxlength="300" placeholder="Nội dung công việc đã làm..." value="${escapeHtml(task.task || "")}" aria-label="Nội dung công việc">
    <input type="text" data-task-field="progress" maxlength="20" placeholder="100%" value="${escapeHtml(task.progress || "100%")}" aria-label="Tiến độ">
    <input type="text" data-task-field="note" maxlength="400" placeholder="Ghi chú (nếu có)" value="${escapeHtml(task.note || "")}" aria-label="Ghi chú">
    <button type="button" class="nippo-task-remove" data-remove-nippo-task title="Xóa dòng">×</button>
  `;
  container.appendChild(row);
}

function readNippoFormPayload(useAi) {
  const tasks = [...$("#nippo-task-list").querySelectorAll(".nippo-task-row")].map((row) => ({
    timeSlot: row.querySelector("[data-task-field='timeSlot']").value.trim(),
    task: row.querySelector("[data-task-field='task']").value.trim(),
    progress: row.querySelector("[data-task-field='progress']").value.trim(),
    note: row.querySelector("[data-task-field='note']").value.trim()
  })).filter((item) => item.task || item.timeSlot || item.note);

  return {
    reporterName: $("#nippo-reporter-name").value.trim(),
    projectName: $("#nippo-project-name").value.trim(),
    workLocation: $("#nippo-work-location").value,
    templateStyle: $("#nippo-template-style")?.value || "engineer-team",
    tasks,
    nextDayPlan: $("#nippo-next-plan").value.trim(),
    issuesAndThoughts: $("#nippo-issues").value.trim(),
    useAi
  };
}

async function saveOrExportNippo(exportNow, useAi) {
  const payload = readNippoFormPayload(useAi);
  if (exportNow && !payload.tasks.length) {
    toast("Hãy nhập ít nhất 1 công việc trước khi xuất Nippo.", "error");
    return;
  }
  if (payload.tasks.some((t) => !t.task)) {
    toast("Mỗi dòng công việc cần có tên công việc.", "error");
    return;
  }

  const targetBtn = exportNow
    ? (useAi ? $("#nippo-export-ai") : $("#nippo-export-template"))
    : $("#nippo-save-draft");
  const loadingText = exportNow ? (useAi ? "OpenAI đang xuất Nippo…" : "Đang xuất Nippo…") : "Đang lưu…";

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
      renderNippoCalendar();
      await loadNippoDate(nippoState.selectedDate);

      if (exportNow) {
        $("#nippo-output-meta").textContent = `${result.provider || "Mẫu chuẩn"} · ${result.date}`;
        $("#nippo-output-card").scrollIntoView({ behavior: "smooth", block: "nearest" });
        window.refreshDashboardStats?.({ triggerCelebration: true });
        toast("Đã xuất và lưu Nippo vào lịch!", "success");
      } else {
        window.refreshDashboardStats?.({ triggerCelebration: true });
        toast("Đã lưu bản nháp Nippo.", "success");
      }
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function deleteCurrentNippo() {
  if (!nippoState.currentExists) return;
  if (!confirm(`Xóa Nippo ngày ${nippoState.selectedDate}?`)) return;
  await withButtonLoading($("#nippo-delete-btn"), "Đang xóa…", async () => {
    try {
      await api(`/api/nippo/${encodeURIComponent(nippoState.selectedDate)}`, { method: "DELETE" });
      nippoState.monthReports.delete(nippoState.selectedDate);
      renderNippoCalendar();
      await loadNippoDate(nippoState.selectedDate);
      toast("Đã xóa Nippo.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}
