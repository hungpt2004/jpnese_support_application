function renderAiConversationList(conversations) {
  const list = $("#ai-conversation-list");
  if (!conversations.length) {
    list.innerHTML = `<p class="ai-history-empty">Các cuộc trò chuyện của bạn sẽ hiện ở đây.</p>`;
    return;
  }
  list.innerHTML = conversations.map((conversation) => `
    <div class="ai-conversation-item${conversation.id === state.aiConversationId ? " is-active" : ""}">
      <button type="button" class="ai-conversation-open" data-ai-conversation="${conversation.id}" title="${escapeHtml(conversation.title)}">
        <span aria-hidden="true">▤</span><span>${escapeHtml(conversation.title)}</span>
      </button>
      <button type="button" class="ai-conversation-delete" data-delete-ai-conversation="${conversation.id}" aria-label="Xóa ${escapeHtml(conversation.title)}" title="Xóa cuộc trò chuyện">×</button>
    </div>`).join("");
}

async function loadAiConversations() {
  try {
    const conversations = await api("/api/ai/conversations");
    renderAiConversationList(conversations);
    const active = conversations.find((conversation) => conversation.id === state.aiConversationId);
    if (active) $("#ai-current-title").textContent = active.title;
    return conversations;
  } catch (error) {
    toast(error.message, "error");
    return [];
  }
}

async function createAiConversation() {
  try {
    const conversation = await api("/api/ai/conversations", { method: "POST", body: "{}" });
    resetAiChat(conversation.id, conversation.title);
    await loadAiConversations();
    $("#ai-chat-input").focus();
    return conversation;
  } catch (error) {
    toast(error.message, "error");
    return null;
  }
}

async function openAiConversation(conversationId) {
  if (state.aiGenerating) await stopAiReply();
  try {
    const conversation = await api(`/api/ai/conversations/${conversationId}`);
    resetAiChat(conversation.id, conversation.title, conversation.messages);
    await loadAiConversations();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function deleteAiConversation(conversationId) {
  if (state.aiGenerating && state.aiConversationId === conversationId) await stopAiReply();
  try {
    await api(`/api/ai/conversations/${conversationId}`, { method: "DELETE" });
    if (state.aiConversationId === conversationId) resetAiChat(null);
    await loadAiConversations();
  } catch (error) {
    toast(error.message, "error");
  }
}

function handleAiConversationListClick(event) {
  const remove = event.target.closest("[data-delete-ai-conversation]");
  if (remove) {
    deleteAiConversation(Number(remove.dataset.deleteAiConversation));
    return;
  }
  const conversation = event.target.closest("[data-ai-conversation]");
  if (conversation) openAiConversation(Number(conversation.dataset.aiConversation));
}
