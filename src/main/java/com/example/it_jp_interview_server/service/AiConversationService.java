package com.example.it_jp_interview_server.service;

import com.example.it_jp_interview_server.exception.ApiException;
import com.example.it_jp_interview_server.model.AiChatMessage;
import com.example.it_jp_interview_server.model.AiConversation;
import com.example.it_jp_interview_server.repository.AiChatMessageRepository;
import com.example.it_jp_interview_server.repository.AiConversationRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class AiConversationService {
    private final AiConversationRepository conversationRepository;
    private final AiChatMessageRepository messageRepository;

    public AiConversationService(AiConversationRepository conversationRepository, AiChatMessageRepository messageRepository) {
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
    }

    @Transactional
    public Map<String, Object> create(Long userId) {
        AiConversation conversation = conversationRepository.save(new AiConversation(userId, Instant.now()));
        return summary(conversation);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(Long userId) {
        return conversationRepository.findAllByUserIdOrderByUpdatedAtDesc(userId).stream()
                .map(this::summary)
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(Long userId, Long conversationId) {
        AiConversation conversation = findOwned(userId, conversationId);
        Map<String, Object> result = new LinkedHashMap<>(summary(conversation));
        result.put("messages", messageRepository.findAllByConversationIdOrderByCreatedAtAscIdAsc(conversationId)
                .stream().map(this::messageView).toList());
        return result;
    }

    @Transactional
    public Map<String, Object> addUserMessage(Long userId, Long conversationId, String content,
                                               String attachmentName, String mimeType, byte[] imageBytes) {
        AiConversation conversation = findOwned(userId, conversationId);
        Instant now = Instant.now();
        boolean firstMessage = messageRepository.findAllByConversationIdOrderByCreatedAtAscIdAsc(conversationId).isEmpty();
        AiChatMessage message = messageRepository.save(new AiChatMessage(
                conversationId, "user", content, attachmentName, mimeType, imageBytes, now));
        if (firstMessage) conversation.addFirstMessage(content, now);
        else conversation.touch(now);
        conversationRepository.save(conversation);
        return messageView(message);
    }

    @Transactional(readOnly = true)
    public List<Map<String, String>> history(Long userId, Long conversationId, int limit) {
        findOwned(userId, conversationId);
        List<AiChatMessage> messages = messageRepository.findAllByConversationIdOrderByCreatedAtAscIdAsc(conversationId);
        int start = Math.max(0, messages.size() - limit);
        List<Map<String, String>> history = new ArrayList<>();
        for (AiChatMessage message : messages.subList(start, messages.size())) {
            if (!message.getContent().isBlank()) {
                history.add(Map.of("role", message.getRole(), "content", message.getContent()));
            }
        }
        return history;
    }

    @Transactional
    public Map<String, Object> addAssistantMessage(Long userId, Long conversationId, String content) {
        AiConversation conversation = findOwned(userId, conversationId);
        Instant now = Instant.now();
        AiChatMessage message = messageRepository.save(new AiChatMessage(
                conversationId, "assistant", content, null, null, null, now));
        conversation.touch(now);
        conversationRepository.save(conversation);
        return messageView(message);
    }

    @Transactional
    public void discardMessagesFrom(Long userId, Long conversationId, Long messageId) {
        findOwned(userId, conversationId);
        AiChatMessage message = messageRepository.findById(messageId)
                .filter(item -> item.getConversationId().equals(conversationId) && "user".equals(item.getRole()))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy câu hỏi cần chỉnh sửa."));
        messageRepository.deleteAllByConversationIdAndIdGreaterThanEqual(conversationId, message.getId());
    }

    @Transactional
    public void delete(Long userId, Long conversationId) {
        AiConversation conversation = findOwned(userId, conversationId);
        messageRepository.deleteAllByConversationId(conversation.getId());
        conversationRepository.delete(conversation);
    }

    private AiConversation findOwned(Long userId, Long conversationId) {
        return conversationRepository.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy cuộc trò chuyện."));
    }

    private Map<String, Object> summary(AiConversation conversation) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", conversation.getId());
        result.put("title", conversation.getTitle());
        result.put("createdAt", conversation.getCreatedAt());
        result.put("updatedAt", conversation.getUpdatedAt());
        return result;
    }

    private Map<String, Object> messageView(AiChatMessage message) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", message.getId());
        result.put("role", message.getRole());
        result.put("content", message.getContent());
        result.put("attachmentName", message.getAttachmentName());
        result.put("attachmentMimeType", message.getAttachmentMimeType());
        if (message.getAttachmentData() != null) {
            result.put("imageDataUrl", "data:" + message.getAttachmentMimeType()
                    + ";base64," + Base64.getEncoder().encodeToString(message.getAttachmentData()));
        }
        result.put("createdAt", message.getCreatedAt());
        return result;
    }
}
