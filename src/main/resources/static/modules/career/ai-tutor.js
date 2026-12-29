/* =====================================================================
   AI TUTOR CHAT + DAILY 10/10 FREE QUOTA (-100 XU EXTRA) + FLOATING ORB
   ===================================================================== */

const aiChatQuotaState = {
  dailyFreeLimit: 10,
  dailyUsedCount: 0,
  dailyFreeRemaining: 10,
  extraCostCoins: 100,
  nextRequiresCoins: false,
  pointsBalance: 0,
  loaded: false
};

const aiWidgetState = {
  open: false,
  historyOpen: false,
  initialized: false,
  dragging: false,
  movedDuringDrag: false,
  pinnedPosition: null, // { left, top } once user manually drags the orb
  curX: null,
  curY: null,
  targetX: null,
  targetY: null,
  rafId: null
};

function renderChatMarkdown(source) {
  const lines = escapeHtml(source).replace(/\r/g, "").split("\n");
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index++;
      continue;
    }
    if (line.startsWith("```")) {
      const code = [];
      index++;
      while (index < lines.length && !lines[index].startsWith("```")) code.push(lines[index++]);
      if (index < lines.length) index++;
      blocks.push(`<pre><code>${code.join("\n")}</code></pre>`);
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length + 2;
      blocks.push(`<h${level}>${formatInlineMarkdown(heading[2])}</h${level}>`);
      index++;
      continue;
    }
    if (/^\|.*\|$/.test(line) && index + 1 < lines.length && /^\|?\s*:?-{3,}/.test(lines[index + 1])) {
      const cells = (row) => row.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
      const headings = cells(line);
      index += 2;
      let rows = "";
      while (index < lines.length && /^\|.*\|$/.test(lines[index])) {
        rows += `<tr>${cells(lines[index++]).map((cell) => `<td>${formatInlineMarkdown(cell)}</td>`).join("")}</tr>`;
      }
      blocks.push(`<div class="ai-chat-table-wrap"><table><thead><tr>${headings.map((cell) => `<th>${formatInlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) items.push(`<li>${formatInlineMarkdown(lines[index++].replace(/^\s*[-*+]\s+/, ""))}</li>`);
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) items.push(`<li>${formatInlineMarkdown(lines[index++].replace(/^\s*\d+[.)]\s+/, ""))}</li>`);
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }
    if (line.startsWith("> ")) {
      blocks.push(`<blockquote>${formatInlineMarkdown(line.slice(2))}</blockquote>`);
      index++;
      continue;
    }
    const paragraph = [line];
    index++;
    while (index < lines.length && lines[index].trim() && !/^(#{1,3}\s|```|\s*[-*+]\s+|\s*\d+[.)]\s+|> |\|.*\|$)/.test(lines[index])) paragraph.push(lines[index++]);
    blocks.push(`<p>${paragraph.map(formatInlineMarkdown).join("<br>")}</p>`);
  }
  return blocks.join("");
}

function formatInlineMarkdown(text) {
  return text.replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
}

function buildAiWelcomeMarkup(compact = false) {
  return `<div class="ai-chat-welcome ${compact ? "is-compact" : ""}">
    <span>師</span>
    <h2>${compact ? "Hỏi nhanh Gia sư AI" : "Hôm nay bạn muốn học gì?"}</h2>
    <p>Hỏi ngữ pháp JLPT, sửa câu tiếng Nhật, giải thích Kanji hoặc đính kèm ảnh bài tập.</p>
    <div class="ai-prompt-chips">
      <button type="button" data-ai-prompt="Phân biệt は và が bằng ví dụ đơn giản">Phân biệt は và が</button>
      <button type="button" data-ai-prompt="Hãy sửa câu tiếng Nhật này và giải thích lỗi: ">Sửa câu tiếng Nhật</button>
      <button type="button" data-ai-prompt="Giải thích mẫu ngữ pháp N2/N3 này bằng tiếng Việt, kèm ví dụ: ">Ngữ pháp JLPT</button>
      <button type="button" data-ai-prompt="Dịch tự nhiên sang tiếng Nhật công sở: ">Dịch câu công sở</button>
    </div>
  </div>`;
}

function buildAiMessagesMarkup(compact = false) {
  if (!state.aiMessages.length) {
    return buildAiWelcomeMarkup(compact);
  }
  return state.aiMessages.map((message, index) => {
    const user = message.role === "user";
    const attachment = message.imageUrl
      ? `<img class="ai-message-image" src="${escapeHtml(message.imageUrl)}" alt="Ảnh người học đính kèm">`
      : message.attachmentName ? `<span class="ai-message-file">▧ ${escapeHtml(message.attachmentName)}</span>` : "";
    const content = message.typing
      ? `<span class="ai-typing-dots" aria-label="AI đang trả lời"><i></i><i></i><i></i></span>`
      : message.stopped ? `<p class="ai-stopped-note">${escapeHtml(message.content)}</p>`
        : user ? `<p>${escapeHtml(message.content).replace(/\n/g, "<br>")}</p>` : renderChatMarkdown(message.content);
    return `<article class="ai-message ${user ? "ai-message-user" : "ai-message-assistant"}${message.error ? " ai-message-error" : ""}" data-ai-message="${index}">
      <div class="ai-message-avatar">${user ? escapeHtml(state.name.charAt(0).toUpperCase() || "B") : "師"}</div>
      <div class="ai-message-content"><span class="ai-message-author">${user ? "Bạn" : "Gia sư AI"}</span>${attachment}${content}${user ? `<button type="button" class="ai-edit-message" data-edit-ai-msg="${index}">Sửa câu hỏi</button>` : ""}</div>
    </article>`;
  }).join("");
}

function renderAiMessages() {
  const pageBox = $("#ai-chat-messages");
  if (pageBox) {
    pageBox.innerHTML = buildAiMessagesMarkup(false);
    pageBox.scrollTop = pageBox.scrollHeight;
  }
  const widgetBox = $("#ai-widget-messages");
  if (widgetBox) {
    widgetBox.innerHTML = buildAiMessagesMarkup(true);
    widgetBox.scrollTop = widgetBox.scrollHeight;
  }
}

/* =====================================================================
   DAILY 10/10 QUOTA SYNC & UI
   ===================================================================== */
function syncAiQuotaFromPayload(quota) {
  if (!quota || typeof quota !== "object") return;
  if (typeof quota.dailyFreeLimit === "number") aiChatQuotaState.dailyFreeLimit = quota.dailyFreeLimit;
  if (typeof quota.dailyUsedCount === "number") aiChatQuotaState.dailyUsedCount = quota.dailyUsedCount;
  if (typeof quota.dailyFreeRemaining === "number") aiChatQuotaState.dailyFreeRemaining = quota.dailyFreeRemaining;
  if (typeof quota.extraCostCoins === "number") aiChatQuotaState.extraCostCoins = quota.extraCostCoins;
  if (typeof quota.nextRequiresCoins === "boolean") aiChatQuotaState.nextRequiresCoins = quota.nextRequiresCoins;
  if (typeof quota.pointsBalance === "number") {
    aiChatQuotaState.pointsBalance = quota.pointsBalance;
    if (typeof syncWalletCoinsDisplay === "function") {
      syncWalletCoinsDisplay(quota.pointsBalance);
    }
  }
  aiChatQuotaState.loaded = true;
  updateAiQuotaUI();
}

function updateAiQuotaUI() {
  const limit = aiChatQuotaState.dailyFreeLimit || 10;
  const used = aiChatQuotaState.dailyUsedCount || 0;
  const remaining = Math.max(0, aiChatQuotaState.dailyFreeRemaining ?? (limit - used));
  const cost = aiChatQuotaState.extraCostCoins || 100;
  const paid = Boolean(aiChatQuotaState.nextRequiresCoins || remaining <= 0);
  const balance = aiChatQuotaState.pointsBalance || 0;

  const fabBadge = $("#ai-fab-quota-badge");
  if (fabBadge) {
    fabBadge.classList.toggle("is-paid", paid);
    fabBadge.textContent = paid ? `-${cost}` : `${remaining}/${limit}`;
  }

  const widgetPill = $("#ai-widget-quota-pill");
  if (widgetPill) {
    widgetPill.classList.toggle("is-paid", paid);
    widgetPill.innerHTML = paid
      ? `<span>Đã dùng <strong>${used}/${limit}</strong> miễn phí · Gửi tiếp <b>−${cost} xu</b> (Ví: ${balance} xu)</span>`
      : `<span>Hôm nay: <strong>${used}/${limit}</strong> lượt · Còn <b>${remaining} lượt miễn phí</b></span>`;
  }

  const pagePill = $("#ai-page-quota-pill");
  if (pagePill) {
    pagePill.classList.toggle("is-paid", paid);
    pagePill.innerHTML = paid
      ? `<span>Hôm nay: <strong>${used}/${limit}</strong> miễn phí · Lượt tiếp theo <b>−${cost} xu</b> (Ví: ${balance} xu)</span>`
      : `<span>Hôm nay: <strong>${used}/${limit}</strong> lượt · Còn <b>${remaining} lượt miễn phí</b></span>`;
  }

  const widgetNote = $("#ai-widget-quota-note");
  if (widgetNote) {
    widgetNote.textContent = paid
      ? `Đã hết ${limit}/${limit} lượt miễn phí hôm nay · Mỗi lượt hỏi thêm tốn ${cost} xu (Ví: ${balance} xu).`
      : `Còn ${remaining}/${limit} lượt hỏi miễn phí hôm nay · Sau đó ${cost} xu/lượt.`;
  }

  const pageNote = $("#ai-page-quota-note");
  if (pageNote) {
    pageNote.textContent = paid
      ? `Đã hết ${limit}/${limit} lượt miễn phí hôm nay · Gửi tiếp tốn ${cost} xu/lượt (Ví hiện có: ${balance} xu).`
      : `Còn ${remaining}/${limit} lượt hỏi miễn phí hôm nay · Lượt thứ ${limit + 1} trở đi tốn ${cost} xu · Hỗ trợ ảnh ≤ 4 MB, TXT/MD/CSV ≤ 1 MB.`;
  }

  ["#ai-chat-send", "#ai-widget-send"].forEach((sel) => {
    const btn = $(sel);
    if (!btn) return;
    btn.classList.toggle("is-coin-send", paid);
    btn.innerHTML = paid ? `<span class="ai-send-cost">−${cost}</span>↑` : "↑";
    btn.title = paid ? `Gửi tin nhắn (−${cost} xu)` : `Gửi tin nhắn (còn ${remaining}/${limit} miễn phí)`;
  });
}

async function loadAiChatQuota(force = false) {
  if (!state.authenticated) return null;
  if (!force && aiChatQuotaState.loaded) {
    updateAiQuotaUI();
    return aiChatQuotaState;
  }
  try {
    const quota = await api("/api/ai/chat/quota", { background: true });
    syncAiQuotaFromPayload(quota);
    return quota;
  } catch {
    return null;
  }
}

function resetAiQuotaUi() {
  aiChatQuotaState.dailyUsedCount = 0;
  aiChatQuotaState.dailyFreeRemaining = 10;
  aiChatQuotaState.nextRequiresCoins = false;
  aiChatQuotaState.pointsBalance = 0;
  aiChatQuotaState.loaded = false;
  updateAiQuotaUI();
  if (typeof renderAiConversationList === "function") renderAiConversationList([]);
}

/* =====================================================================
   COMPOSER & ATTACHMENTS (SHARED BETWEEN FULL PAGE & FLOATING WIDGET)
   ===================================================================== */
function toggleAiAttachMenu() {
  const menu = $("#ai-attach-menu");
  if (!menu) return;
  menu.hidden = !menu.hidden;
  $("#ai-attach-toggle")?.setAttribute("aria-expanded", String(!menu.hidden));
}

function resizeAiComposer(targetInput) {
  const inputs = targetInput ? [targetInput] : [$("#ai-chat-input"), $("#ai-widget-input")];
  inputs.forEach((input) => {
    if (!input) return;
    const maxH = input.id === "ai-widget-input" ? 110 : 180;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, maxH)}px`;
    input.style.overflowY = input.scrollHeight > maxH ? "auto" : "hidden";
  });
}

function syncAiAttachmentPreviewUI() {
  const hasFile = Boolean(state.aiAttachmentName);
  const isImage = Boolean(state.aiImageUrl);
  [
    { wrap: "#ai-image-preview", thumb: "#ai-image-thumb", name: "#ai-image-name" },
    { wrap: "#ai-widget-image-preview", thumb: "#ai-widget-image-thumb", name: "#ai-widget-image-name" }
  ].forEach(({ wrap, thumb, name }) => {
    const w = $(wrap);
    const t = $(thumb);
    const n = $(name);
    if (!w) return;
    w.hidden = !hasFile;
    if (t) {
      t.hidden = !isImage;
      if (isImage) t.src = state.aiImageUrl;
    }
    if (n) n.textContent = state.aiAttachmentName || "";
  });
}

function selectAiAttachment(event) {
  const file = event.currentTarget.files[0];
  event.currentTarget.value = "";
  if (!file) return;
  const imageTypes = ["image/jpeg", "image/png", "image/webp"];
  const textFile = /\.(txt|md|csv)$/i.test(file.name)
    || ["text/plain", "text/markdown", "text/csv"].includes(file.type);
  if ((imageTypes.includes(file.type) && file.size > 4 * 1024 * 1024)
      || (textFile && file.size > 1024 * 1024)
      || (!imageTypes.includes(file.type) && !textFile)) {
    toast("Chọn ảnh JPEG/PNG/WebP tối đa 4 MB hoặc tệp TXT/MD/CSV tối đa 1 MB.", "error");
    return;
  }
  removeAiImage();
  state.aiAttachmentName = file.name;
  if (imageTypes.includes(file.type)) {
    state.aiImage = file;
    state.aiImageUrl = URL.createObjectURL(file);
  } else {
    state.aiAttachmentText = file;
  }
  syncAiAttachmentPreviewUI();
}

function removeAiImage() {
  if (state.aiImageUrl) URL.revokeObjectURL(state.aiImageUrl);
  state.aiImage = null;
  state.aiImageUrl = "";
  state.aiAttachmentName = "";
  state.aiAttachmentText = "";
  syncAiAttachmentPreviewUI();
}

function setAiSendingButtonsState(generating) {
  ["#ai-chat-send", "#ai-widget-send"].forEach((sel) => {
    const el = $(sel);
    if (el) el.hidden = generating;
  });
  ["#ai-chat-stop", "#ai-widget-stop"].forEach((sel) => {
    const el = $(sel);
    if (el) el.hidden = !generating;
  });
}

async function sendAiMessage(event, source = "page") {
  event.preventDefault();
  if (state.aiGenerating) return;
  if (!state.authenticated) return showAuth();

  const isWidget = source === "widget" || event.currentTarget?.id === "ai-widget-form";
  const input = isWidget ? $("#ai-widget-input") : $("#ai-chat-input");
  const text = (input?.value || "").trim();
  if (!text && !state.aiImage && !state.aiAttachmentText) {
    input?.focus();
    return;
  }

  // Friendly upfront check when daily 10/10 free quota is exhausted
  if (aiChatQuotaState.nextRequiresCoins) {
    const cost = aiChatQuotaState.extraCostCoins || 100;
    if (aiChatQuotaState.pointsBalance < cost) {
      toast(
        `Bạn đã hết ${aiChatQuotaState.dailyFreeLimit}/${aiChatQuotaState.dailyFreeLimit} lượt hỏi AI miễn phí hôm nay và cần ${cost} xu cho lượt tiếp theo (hiện có ${aiChatQuotaState.pointsBalance} xu).`,
        "error",
        4500
      );
      return;
    }
  }

  if (!state.aiConversationId) {
    const conversation = await createAiConversation(isWidget ? $("#ai-widget-new-chat") : $("#ai-new-chat"));
    if (!conversation) return;
  }

  const conversationId = state.aiConversationId;
  const attachment = state.aiImage || state.aiAttachmentText;
  const userMessage = {
    role: "user",
    content: text,
    imageUrl: state.aiImage ? URL.createObjectURL(state.aiImage) : "",
    imageFile: state.aiImage,
    attachmentFile: state.aiAttachmentText,
    attachmentName: state.aiAttachmentName
  };
  const pendingAnswer = { role: "assistant", content: "", typing: true };
  const requestId = crypto.randomUUID();
  const controller = new AbortController();
  let resolveRequestCompletion;
  state.aiRequestCompletion = new Promise((resolve) => {
    resolveRequestCompletion = resolve;
  });
  state.aiMessages.push(userMessage, pendingAnswer);
  state.aiGenerating = true;
  state.aiRequestController = controller;
  state.aiRequestId = requestId;
  removeAiImage();
  if (input) input.value = "";
  resizeAiComposer(input);
  renderAiMessages();
  setAiSendingButtonsState(true);

  try {
    const form = new FormData();
    form.append("message", text);
    form.append("requestId", requestId);
    if (attachment) form.append("attachment", attachment);
    const result = await api(`/api/ai/conversations/${conversationId}/messages`, {
      method: "POST",
      body: form,
      signal: controller.signal
    });
    const temporaryImageUrl = userMessage.imageUrl;
    Object.assign(userMessage, result.userMessage, {
      imageUrl: result.userMessage.imageDataUrl || userMessage.imageUrl
    });
    if (temporaryImageUrl.startsWith("blob:")) URL.revokeObjectURL(temporaryImageUrl);
    if (state.aiConversationId === conversationId) {
      const answerIndex = state.aiMessages.indexOf(pendingAnswer);
      if (answerIndex >= 0) state.aiMessages.splice(answerIndex, 1, { ...result.message, role: "assistant" });
      renderAiMessages();
    }
    if (result.quota) {
      syncAiQuotaFromPayload(result.quota);
      if (result.coinsSpent > 0) {
        window.markRewardsDirty?.();
        window.markDashboardDirty?.();
        toast(`Đã dùng −${result.coinsSpent} xu cho lượt hỏi vượt mức (Còn ${result.pointsBalance} xu).`, "info", 3200);
      }
    } else {
      loadAiChatQuota(true);
    }
    await loadAiConversations(true);
  } catch (error) {
    if (error.name !== "AbortError") {
      const answerIndex = state.aiMessages.indexOf(pendingAnswer);
      if (answerIndex >= 0) {
        state.aiMessages.splice(answerIndex, 1, { role: "assistant", content: error.message, error: true });
      }
      toast(error.message, "error", 4200);
      loadAiChatQuota(true);
    } else {
      const answerIndex = state.aiMessages.indexOf(pendingAnswer);
      if (answerIndex >= 0) {
        state.aiMessages.splice(answerIndex, 1, {
          role: "assistant",
          content: "Đã dừng câu trả lời. Bạn có thể sửa câu hỏi hoặc gửi câu mới.",
          stopped: true
        });
      }
    }
    if (state.aiConversationId === conversationId) renderAiMessages();
  } finally {
    state.aiGenerating = false;
    state.aiRequestController = null;
    state.aiRequestId = null;
    resolveRequestCompletion();
    state.aiRequestCompletion = null;
    setAiSendingButtonsState(false);
    if (state.aiConversationId === conversationId) input?.focus();
  }
}

async function stopAiReply() {
  const controller = state.aiRequestController;
  const requestId = state.aiRequestId;
  const completion = state.aiRequestCompletion;
  if (!controller || !requestId) return;
  controller.abort();
  const stopBtn = aiWidgetState.open ? $("#ai-widget-stop") : $("#ai-chat-stop");
  await withButtonLoading(stopBtn, "Đang dừng…", async () => {
    try {
      await api(`/api/ai/chat/stop/${requestId}`, { method: "POST" });
    } catch (error) {
      if (!controller.signal.aborted) toast(error.message, "error");
    }
    if (completion) await completion;
  });
}

async function editAiMessage(index) {
  const message = state.aiMessages[index];
  if (!message || message.role !== "user" || state.aiGenerating) return;
  if (message.id && state.aiConversationId) {
    setBoxLoading(aiWidgetState.open ? $("#ai-widget-messages") : $("#ai-chat-messages"), true);
    try {
      await api(`/api/ai/conversations/${state.aiConversationId}/messages/${message.id}`, { method: "DELETE" });
    } catch (error) {
      toast(error.message, "error");
      return;
    } finally {
      setBoxLoading($("#ai-chat-messages"), false);
      setBoxLoading($("#ai-widget-messages"), false);
    }
  }
  const activeInput = aiWidgetState.open ? $("#ai-widget-input") : $("#ai-chat-input");
  if (activeInput) activeInput.value = message.content;
  if (message.imageFile || (message.id && message.attachmentName && message.imageUrl)) {
    try {
      if (message.imageFile) {
        state.aiImage = message.imageFile;
        state.aiAttachmentName = message.attachmentName;
        state.aiImageUrl = URL.createObjectURL(state.aiImage);
      } else {
        const response = await fetch(message.imageUrl);
        const blob = await response.blob();
        state.aiImage = new File([blob], message.attachmentName, { type: blob.type });
        state.aiAttachmentName = message.attachmentName;
        state.aiImageUrl = URL.createObjectURL(state.aiImage);
      }
      syncAiAttachmentPreviewUI();
    } catch {
      toast("Không thể khôi phục ảnh đính kèm để chỉnh sửa.", "error");
    }
  } else if (message.attachmentFile) {
    state.aiAttachmentText = message.attachmentFile;
    state.aiAttachmentName = message.attachmentName;
    syncAiAttachmentPreviewUI();
  }
  if (message.imageUrl && message.imageUrl.startsWith("blob:")) URL.revokeObjectURL(message.imageUrl);
  state.aiMessages = state.aiMessages.slice(0, index);
  renderAiMessages();
  resizeAiComposer(activeInput);
  activeInput?.focus();
  loadAiConversations(false);
}

async function startNewAiChat() {
  if (state.aiGenerating) await stopAiReply();
  await createAiConversation();
}

function syncAiTitleDisplays(title) {
  const safeTitle = title || "Cuộc trò chuyện mới";
  if ($("#ai-current-title")) $("#ai-current-title").textContent = safeTitle;
  if ($("#ai-widget-current-title")) $("#ai-widget-current-title").textContent = safeTitle;
}

function resetAiChat(conversationId, title = "Cuộc trò chuyện mới", messages = []) {
  state.aiConversationId = conversationId;
  state.aiMessages = messages.map((message) => ({
    ...message,
    imageUrl: message.imageDataUrl || "",
    attachmentName: message.attachmentName || ""
  }));
  syncAiTitleDisplays(title);
  removeAiImage();
  if ($("#ai-chat-input")) $("#ai-chat-input").value = "";
  if ($("#ai-widget-input")) $("#ai-widget-input").value = "";
  resizeAiComposer();
  renderAiMessages();
}

/* =====================================================================
   GLOBAL FLOATING CIRCULAR AI ORB (ALL SECTIONS + CURSOR FOLLOW + DRAG)
   ===================================================================== */
function clampFloatingOrb(x, y) {
  const size = 60;
  const pad = 16;
  const maxX = Math.max(pad, window.innerWidth - size - pad);
  const maxY = Math.max(pad + 56, window.innerHeight - size - pad);
  return {
    x: Math.max(pad, Math.min(maxX, x)),
    y: Math.max(pad + 56, Math.min(maxY, y))
  };
}

function applyFloatingOrbCoords(x, y) {
  const fab = $("#ai-fab-btn");
  if (!fab) return;
  const clamped = clampFloatingOrb(x, y);
  aiWidgetState.curX = clamped.x;
  aiWidgetState.curY = clamped.y;
  fab.style.left = `${Math.round(clamped.x)}px`;
  fab.style.top = `${Math.round(clamped.y)}px`;
  fab.style.right = "auto";
  fab.style.bottom = "auto";
  positionFloatingPanelNearOrb();
}

function positionFloatingPanelNearOrb() {
  const panel = $("#ai-floating-panel");
  if (!panel || panel.hidden) return;
  const panelW = Math.min(410, window.innerWidth - 24);
  const panelH = Math.min(580, window.innerHeight - 104);
  const orbX = aiWidgetState.curX ?? (window.innerWidth - 84);
  const orbY = aiWidgetState.curY ?? (window.innerHeight - 84);

  // Place popup cleanly right above or beside the circular orb while staying fully on screen
  let left = orbX + 60 - panelW;
  if (left < 12) left = 12;
  if (left + panelW > window.innerWidth - 12) left = window.innerWidth - panelW - 12;

  let top = orbY - panelH - 14;
  if (top < 14) {
    top = Math.min(window.innerHeight - panelH - 14, orbY + 72);
    if (top < 14) top = 14;
  }
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
  panel.style.right = "auto";
  panel.style.bottom = "auto";
}

function defaultOrbCoords() {
  return clampFloatingOrb(window.innerWidth - 84, window.innerHeight - 84);
}

function startFloatingOrbFollowLoop() {
  if (aiWidgetState.rafId) return;
  const widget = $("#ai-floating-widget");
  if (!widget || widget.hidden) return;
  const step = () => {
    const curWidget = $("#ai-floating-widget");
    if (!curWidget || curWidget.hidden || aiWidgetState.dragging || aiWidgetState.open) {
      aiWidgetState.rafId = null;
      return;
    }
    if (aiWidgetState.targetX == null || aiWidgetState.targetY == null) {
      aiWidgetState.rafId = null;
      return;
    }
    const curX = aiWidgetState.curX ?? aiWidgetState.targetX;
    const curY = aiWidgetState.curY ?? aiWidgetState.targetY;
    const dx = aiWidgetState.targetX - curX;
    const dy = aiWidgetState.targetY - curY;
    if (Math.abs(dx) <= 0.4 && Math.abs(dy) <= 0.4) {
      applyFloatingOrbCoords(aiWidgetState.targetX, aiWidgetState.targetY);
      aiWidgetState.rafId = null;
      return;
    }
    applyFloatingOrbCoords(curX + dx * 0.14, curY + dy * 0.14);
    aiWidgetState.rafId = requestAnimationFrame(step);
  };
  aiWidgetState.rafId = requestAnimationFrame(step);
}

function setFloatingAiWidgetOpen(open) {
  const panel = $("#ai-floating-panel");
  const fab = $("#ai-fab-btn");
  if (!panel || !fab) return;
  aiWidgetState.open = Boolean(open);
  panel.hidden = !aiWidgetState.open;
  fab.setAttribute("aria-expanded", String(aiWidgetState.open));
  fab.classList.toggle("is-open", aiWidgetState.open);
  if (aiWidgetState.open) {
    positionFloatingPanelNearOrb();
    renderAiMessages();
    updateAiQuotaUI();
    loadAiChatQuota(false);
    loadAiConversations(false);
    setTimeout(() => $("#ai-widget-input")?.focus(), 40);
  } else {
    aiWidgetState.historyOpen = false;
    if ($("#ai-widget-history-drawer")) $("#ai-widget-history-drawer").hidden = true;
  }
}

function setFloatingAiWidgetVisibility(visible) {
  const widget = $("#ai-floating-widget");
  if (!widget) return;
  widget.hidden = !visible;
  if (!visible) {
    setFloatingAiWidgetOpen(false);
    return;
  }
  if (aiWidgetState.curX == null || aiWidgetState.curY == null) {
    const def = defaultOrbCoords();
    aiWidgetState.targetX = def.x;
    aiWidgetState.targetY = def.y;
    applyFloatingOrbCoords(def.x, def.y);
  }
  startFloatingOrbFollowLoop();
}

function bindFloatingAiWidgetEvents() {
  if (aiWidgetState.initialized) return;
  const fab = $("#ai-fab-btn");
  const panel = $("#ai-floating-panel");
  if (!fab || !panel) return;
  aiWidgetState.initialized = true;

  // Restore user-pinned drag spot if saved
  try {
    const saved = JSON.parse(localStorage.getItem("kotoba_ai_fab_pos") || "null");
    if (saved && typeof saved.x === "number" && typeof saved.y === "number") {
      aiWidgetState.pinnedPosition = saved;
      applyFloatingOrbCoords(saved.x, saved.y);
    } else {
      const def = defaultOrbCoords();
      aiWidgetState.targetX = def.x;
      aiWidgetState.targetY = def.y;
      applyFloatingOrbCoords(def.x, def.y);
    }
  } catch {
    const def = defaultOrbCoords();
    aiWidgetState.targetX = def.x;
    aiWidgetState.targetY = def.y;
    applyFloatingOrbCoords(def.x, def.y);
  }

  // Smooth cursor-following along right rail when closed (locks steady within 115px so clicking is effortless!)
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  document.addEventListener("pointermove", (e) => {
    if (reducedMotion || aiWidgetState.dragging || aiWidgetState.open || aiWidgetState.pinnedPosition) return;
    if (e.pointerType !== "mouse") return;
    const widget = $("#ai-floating-widget");
    if (!widget || widget.hidden) return;
    const orbCx = (aiWidgetState.curX ?? (window.innerWidth - 84)) + 30;
    const orbCy = (aiWidgetState.curY ?? (window.innerHeight - 84)) + 30;
    const dist = Math.hypot(e.clientX - orbCx, e.clientY - orbCy);
    if (dist <= 115) {
      // Lock steady so user never has to chase the button when clicking it
      aiWidgetState.targetX = aiWidgetState.curX;
      aiWidgetState.targetY = aiWidgetState.curY;
      return;
    }
    const minBandY = Math.max(88, window.innerHeight * 0.42);
    const maxBandY = Math.max(minBandY, window.innerHeight - 84);
    const desiredY = Math.max(minBandY, Math.min(maxBandY, e.clientY - 30));
    aiWidgetState.targetX = window.innerWidth - 84;
    aiWidgetState.targetY = desiredY;
    startFloatingOrbFollowLoop();
  }, { passive: true });

  // Pointer drag to move the circular orb anywhere on screen (click < 6px opens popup)
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;
  fab.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    aiWidgetState.dragging = true;
    aiWidgetState.movedDuringDrag = false;
    startX = e.clientX;
    startY = e.clientY;
    originX = aiWidgetState.curX ?? (window.innerWidth - 84);
    originY = aiWidgetState.curY ?? (window.innerHeight - 84);
    fab.classList.add("is-dragging");
    fab.setPointerCapture?.(e.pointerId);
  });

  fab.addEventListener("pointermove", (e) => {
    if (!aiWidgetState.dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 6) {
      aiWidgetState.movedDuringDrag = true;
    }
    if (aiWidgetState.movedDuringDrag) {
      applyFloatingOrbCoords(originX + dx, originY + dy);
    }
  });

  const finishDrag = (e) => {
    if (!aiWidgetState.dragging) return;
    aiWidgetState.dragging = false;
    fab.classList.remove("is-dragging");
    fab.releasePointerCapture?.(e.pointerId);
    if (aiWidgetState.movedDuringDrag) {
      aiWidgetState.pinnedPosition = { x: aiWidgetState.curX, y: aiWidgetState.curY };
      try {
        localStorage.setItem("kotoba_ai_fab_pos", JSON.stringify(aiWidgetState.pinnedPosition));
      } catch {}
    }
  };
  fab.addEventListener("pointerup", finishDrag);
  fab.addEventListener("pointercancel", finishDrag);

  fab.addEventListener("click", () => {
    if (aiWidgetState.movedDuringDrag) {
      aiWidgetState.movedDuringDrag = false;
      return;
    }
    const aiPageActive = $("#view-ai-tutor")?.classList.contains("active");
    if (aiPageActive) {
      $("#ai-chat-input")?.focus();
      return;
    }
    setFloatingAiWidgetOpen(!aiWidgetState.open);
  });

  // Double-click orb while closed to reset pinned position back to auto-follow right edge
  fab.addEventListener("dblclick", () => {
    aiWidgetState.pinnedPosition = null;
    try { localStorage.removeItem("kotoba_ai_fab_pos"); } catch {}
    const def = defaultOrbCoords();
    aiWidgetState.targetX = def.x;
    aiWidgetState.targetY = def.y;
    applyFloatingOrbCoords(def.x, def.y);
  });

  window.addEventListener("resize", () => {
    const target = aiWidgetState.pinnedPosition
      ? clampFloatingOrb(aiWidgetState.pinnedPosition.x, aiWidgetState.pinnedPosition.y)
      : defaultOrbCoords();
    aiWidgetState.targetX = target.x;
    aiWidgetState.targetY = target.y;
    applyFloatingOrbCoords(target.x, target.y);
  });

  // Widget header & composer controls
  $("#ai-widget-close")?.addEventListener("click", () => setFloatingAiWidgetOpen(false));
  $("#ai-widget-expand")?.addEventListener("click", () => {
    setFloatingAiWidgetOpen(false);
    navigate("ai-tutor");
  });
  $("#ai-widget-new-chat")?.addEventListener("click", () => {
    if ($("#ai-widget-history-drawer")) $("#ai-widget-history-drawer").hidden = true;
    startNewAiChat();
  });
  $("#ai-widget-history-toggle")?.addEventListener("click", () => {
    const drawer = $("#ai-widget-history-drawer");
    if (!drawer) return;
    drawer.hidden = !drawer.hidden;
    aiWidgetState.historyOpen = !drawer.hidden;
    if (!drawer.hidden) loadAiConversations(false);
  });
  $("#ai-widget-history-close")?.addEventListener("click", () => {
    if ($("#ai-widget-history-drawer")) $("#ai-widget-history-drawer").hidden = true;
    aiWidgetState.historyOpen = false;
  });
  $("#ai-widget-conversation-list")?.addEventListener("click", (event) => {
    handleAiConversationListClick(event);
    if (event.target.closest("[data-ai-conversation]") && $("#ai-widget-history-drawer")) {
      $("#ai-widget-history-drawer").hidden = true;
      aiWidgetState.historyOpen = false;
    }
  });
  $("#ai-widget-attach-btn")?.addEventListener("click", () => $("#ai-chat-file")?.click());
  $("#ai-widget-image-remove")?.addEventListener("click", removeAiImage);
  $("#ai-widget-form")?.addEventListener("submit", (e) => sendAiMessage(e, "widget"));
  $("#ai-widget-input")?.addEventListener("input", (e) => resizeAiComposer(e.currentTarget));
  $("#ai-widget-input")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("#ai-widget-form")?.requestSubmit();
    }
  });
  $("#ai-widget-stop")?.addEventListener("click", stopAiReply);
  $("#ai-widget-messages")?.addEventListener("click", (event) => {
    const prompt = event.target.closest("[data-ai-prompt]");
    if (prompt) {
      const inp = $("#ai-widget-input");
      if (inp) {
        inp.value = prompt.dataset.aiPrompt;
        resizeAiComposer(inp);
        inp.focus();
      }
      return;
    }
    const edit = event.target.closest("[data-edit-ai-msg]");
    if (edit) editAiMessage(Number(edit.dataset.editAiMsg));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && aiWidgetState.open) {
      setFloatingAiWidgetOpen(false);
    }
  });

  renderAiMessages();
  updateAiQuotaUI();
}
