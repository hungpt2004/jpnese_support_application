function buildAiConversationListHtml(conversations) {
  if (!conversations.length) {
    return `<p class="ai-history-empty">Các cuộc trò chuyện của bạn sẽ hiện ở đây.</p>`;
  }
  return conversations.map((conversation) => `
    <div class="ai-conversation-item${conversation.id === state.aiConversationId ? " is-active" : ""}">
      <button type="button" class="ai-conversation-open" data-ai-conversation="${conversation.id}" title="${escapeHtml(conversation.title)}">
        <span aria-hidden="true">▤</span><span>${escapeHtml(conversation.title)}</span>
      </button>
      <button type="button" class="ai-conversation-delete" data-delete-ai-conversation="${conversation.id}" aria-label="Xóa ${escapeHtml(conversation.title)}" title="Xóa cuộc trò chuyện">×</button>
    </div>`).join("");
}

function renderAiConversationList(conversations) {
  const html = buildAiConversationListHtml(conversations);
  const pageList = $("#ai-conversation-list");
  if (pageList) pageList.innerHTML = html;
  const widgetList = $("#ai-widget-conversation-list");
  if (widgetList) widgetList.innerHTML = html;
}

async function loadAiConversations() {
  try {
    const conversations = await api("/api/ai/conversations");
    renderAiConversationList(conversations);
    const active = conversations.find((conversation) => conversation.id === state.aiConversationId);
    if (active && typeof syncAiTitleDisplays === "function") {
      syncAiTitleDisplays(active.title);
    } else if (active && $("#ai-current-title")) {
      $("#ai-current-title").textContent = active.title;
    }
    return conversations;
  } catch (error) {
    toast(error.message, "error");
    return [];
  }
}

async function createAiConversation(triggerBtn = $("#ai-new-chat")) {
  return withButtonLoading(triggerBtn, "Đang tạo…", async () => {
    try {
      const conversation = await api("/api/ai/conversations", { method: "POST", body: "{}" });
      resetAiChat(conversation.id, conversation.title);
      await loadAiConversations();
      (typeof aiWidgetState !== "undefined" && aiWidgetState.open ? $("#ai-widget-input") : $("#ai-chat-input"))?.focus();
      return conversation;
    } catch (error) {
      toast(error.message, "error");
      return null;
    }
  });
}

async function openAiConversation(conversationId, triggerBtn = null) {
  if (state.aiGenerating) await stopAiReply();
  const msgBox = typeof aiWidgetState !== "undefined" && aiWidgetState.open ? $("#ai-widget-messages") : $("#ai-chat-messages");
  setBoxLoading(msgBox, true);
  await withButtonLoading(triggerBtn, "", async () => {
    try {
      const conversation = await api(`/api/ai/conversations/${conversationId}`);
      resetAiChat(conversation.id, conversation.title, conversation.messages);
      await loadAiConversations();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      setBoxLoading($("#ai-chat-messages"), false);
      setBoxLoading($("#ai-widget-messages"), false);
    }
  });
}

async function deleteAiConversation(conversationId, triggerBtn = null) {
  if (state.aiGenerating && state.aiConversationId === conversationId) await stopAiReply();
  await withButtonLoading(triggerBtn, "", async () => {
    try {
      await api(`/api/ai/conversations/${conversationId}`, { method: "DELETE" });
      if (state.aiConversationId === conversationId) resetAiChat(null);
      await loadAiConversations();
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

function handleAiConversationListClick(event) {
  const remove = event.target.closest("[data-delete-ai-conversation]");
  if (remove) {
    deleteAiConversation(Number(remove.dataset.deleteAiConversation), remove);
    return;
  }
  const conversation = event.target.closest("[data-ai-conversation]");
  if (conversation) openAiConversation(Number(conversation.dataset.aiConversation), conversation);
}
