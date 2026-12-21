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

function renderAiMessages() {
  const container = $("#ai-chat-messages");
  if (!state.aiMessages.length) {
    container.innerHTML = `<div class="ai-chat-welcome"><span>言</span><h2>Hôm nay bạn muốn học gì?</h2><p>Thử hỏi về ngữ pháp, cách dùng từ, dịch câu hoặc tải ảnh bài tập lên.</p><div class="ai-prompt-chips"><button type="button" data-ai-prompt="Phân biệt は và が bằng ví dụ đơn giản">Phân biệt は và が</button><button type="button" data-ai-prompt="Hãy sửa câu tiếng Nhật này và giải thích lỗi:">Sửa câu tiếng Nhật</button><button type="button" data-ai-prompt="Giải thích mẫu ngữ pháp N3 này bằng tiếng Việt, kèm ví dụ:">Ngữ pháp JLPT</button></div></div>`;
    return;
  }
  container.innerHTML = state.aiMessages.map((message, index) => {
    const user = message.role === "user";
    const attachment = message.imageUrl
      ? `<img class="ai-message-image" src="${escapeHtml(message.imageUrl)}" alt="Ảnh người học đính kèm">`
      : message.attachmentName ? `<span class="ai-message-file">▧ ${escapeHtml(message.attachmentName)}</span>` : "";
    const content = message.typing
      ? `<span class="ai-typing-dots" aria-label="AI đang trả lời"><i></i><i></i><i></i></span>`
      : message.stopped ? `<p class="ai-stopped-note">${escapeHtml(message.content)}</p>`
        : user ? `<p>${escapeHtml(message.content).replace(/\n/g, "<br>")}</p>` : renderChatMarkdown(message.content);
    return `<article class="ai-message ${user ? "ai-message-user" : "ai-message-assistant"}${message.error ? " ai-message-error" : ""}" data-ai-message="${index}">
      <div class="ai-message-avatar">${user ? escapeHtml(state.name.charAt(0).toUpperCase() || "B") : "言"}</div>
      <div class="ai-message-content"><span class="ai-message-author">${user ? "Bạn" : "Gia sư AI"}</span>${attachment}${content}${user ? `<button type="button" class="ai-edit-message" data-edit-ai-msg="${index}">Chỉnh sửa câu hỏi</button>` : ""}</div>
    </article>`;
  }).join("");
  container.scrollTop = container.scrollHeight;
}

function toggleAiAttachMenu() {
  const menu = $("#ai-attach-menu");
  menu.hidden = !menu.hidden;
  $("#ai-attach-toggle").setAttribute("aria-expanded", String(!menu.hidden));
}

function resizeAiComposer() {
  const input = $("#ai-chat-input");
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
  input.style.overflowY = input.scrollHeight > 180 ? "auto" : "hidden";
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
    $("#ai-image-thumb").hidden = false;
    $("#ai-image-thumb").src = state.aiImageUrl;
  } else {
    state.aiAttachmentText = file;
    $("#ai-image-thumb").hidden = true;
  }
  $("#ai-image-name").textContent = file.name;
  $("#ai-image-preview").hidden = false;
}

function removeAiImage() {
  if (state.aiImageUrl) URL.revokeObjectURL(state.aiImageUrl);
  state.aiImage = null;
  state.aiImageUrl = "";
  state.aiAttachmentName = "";
  state.aiAttachmentText = "";
  $("#ai-image-thumb").hidden = false;
  $("#ai-image-preview").hidden = true;
}

async function sendAiMessage(event) {
  event.preventDefault();
  if (state.aiGenerating) return;
  const input = $("#ai-chat-input");
  const text = input.value.trim();
  if (!text && !state.aiImage && !state.aiAttachmentText) {
    input.focus();
    return;
  }
  if (!state.aiConversationId) {
    const conversation = await createAiConversation();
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
  input.value = "";
  resizeAiComposer();
  renderAiMessages();
  $("#ai-chat-send").hidden = true;
  $("#ai-chat-stop").hidden = false;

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
    await loadAiConversations();
  } catch (error) {
    if (error.name !== "AbortError") {
      const answerIndex = state.aiMessages.indexOf(pendingAnswer);
      if (answerIndex >= 0) state.aiMessages.splice(answerIndex, 1, {
        role: "assistant", content: error.message, error: true
      });
      toast(error.message, "error");
    } else {
      const answerIndex = state.aiMessages.indexOf(pendingAnswer);
      if (answerIndex >= 0) state.aiMessages.splice(answerIndex, 1, {
        role: "assistant",
        content: "Đã dừng câu trả lời. Bạn có thể sửa câu hỏi hoặc gửi câu mới.",
        stopped: true
      });
    }
    if (state.aiConversationId === conversationId) renderAiMessages();
  } finally {
    state.aiGenerating = false;
    state.aiRequestController = null;
    state.aiRequestId = null;
    resolveRequestCompletion();
    state.aiRequestCompletion = null;
    $("#ai-chat-send").hidden = false;
    $("#ai-chat-stop").hidden = true;
    if (state.aiConversationId === conversationId) input.focus();
  }
}

async function stopAiReply() {
  const controller = state.aiRequestController;
  const requestId = state.aiRequestId;
  const completion = state.aiRequestCompletion;
  if (!controller || !requestId) return;
  controller.abort();
  await withButtonLoading($("#ai-chat-stop"), "Đang dừng…", async () => {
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
    setBoxLoading($("#ai-chat-messages"), true);
    try {
      await api(`/api/ai/conversations/${state.aiConversationId}/messages/${message.id}`, { method: "DELETE" });
    } catch (error) {
      toast(error.message, "error");
      return;
    } finally {
      setBoxLoading($("#ai-chat-messages"), false);
    }
  }
  $("#ai-chat-input").value = message.content;
  if (message.imageFile || message.id && message.attachmentName && message.imageUrl) {
    try {
      if (message.imageFile) {
        state.aiImage = message.imageFile;
        state.aiAttachmentName = message.attachmentName;
        state.aiImageUrl = URL.createObjectURL(state.aiImage);
        $("#ai-image-thumb").hidden = false;
        $("#ai-image-thumb").src = state.aiImageUrl;
      } else {
        const response = await fetch(message.imageUrl);
        const blob = await response.blob();
        state.aiImage = new File([blob], message.attachmentName, { type: blob.type });
        state.aiAttachmentName = message.attachmentName;
        state.aiImageUrl = URL.createObjectURL(state.aiImage);
        $("#ai-image-thumb").hidden = false;
        $("#ai-image-thumb").src = state.aiImageUrl;
      }
      $("#ai-image-name").textContent = message.attachmentName;
      $("#ai-image-preview").hidden = false;
    } catch (error) {
      toast("Không thể khôi phục ảnh đính kèm để chỉnh sửa.", "error");
    }
  } else if (message.attachmentFile) {
    state.aiAttachmentText = message.attachmentFile;
    state.aiAttachmentName = message.attachmentName;
    $("#ai-image-thumb").hidden = true;
    $("#ai-image-name").textContent = message.attachmentName;
    $("#ai-image-preview").hidden = false;
  }
  if (message.imageUrl.startsWith("blob:")) URL.revokeObjectURL(message.imageUrl);
  state.aiMessages = state.aiMessages.slice(0, index);
  renderAiMessages();
  resizeAiComposer();
  $("#ai-chat-input").focus();
  loadAiConversations();
}

async function startNewAiChat() {
  if (state.aiGenerating) await stopAiReply();
  await createAiConversation();
}

function resetAiChat(conversationId, title = "Cuộc trò chuyện mới", messages = []) {
  state.aiConversationId = conversationId;
  state.aiMessages = messages.map((message) => ({
    ...message,
    imageUrl: message.imageDataUrl || "",
    attachmentName: message.attachmentName || ""
  }));
  $("#ai-current-title").textContent = title;
  removeAiImage();
  $("#ai-chat-input").value = "";
  resizeAiComposer();
  renderAiMessages();
}
