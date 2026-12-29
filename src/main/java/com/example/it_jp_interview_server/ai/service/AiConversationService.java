package com.example.it_jp_interview_server.ai.service;

import com.example.it_jp_interview_server.ai.domain.AiChatDailyUsage;
import com.example.it_jp_interview_server.ai.domain.AiChatMessage;
import com.example.it_jp_interview_server.ai.domain.AiConversation;
import com.example.it_jp_interview_server.ai.persistence.AiChatDailyUsageRepository;
import com.example.it_jp_interview_server.ai.persistence.AiChatMessageRepository;
import com.example.it_jp_interview_server.ai.persistence.AiConversationRepository;
import com.example.it_jp_interview_server.gamification.service.RewardService;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiConversationService {
    public static final int DAILY_FREE_PROMPTS = 10;
    public static final int EXTRA_PROMPT_COST_COINS = RewardService.AI_CHAT_EXTRA_COST_COINS;

    private final AiConversationRepository conversationRepository;
    private final AiChatMessageRepository messageRepository;
    private final AiChatDailyUsageRepository dailyUsageRepository;
    private final RewardService rewardService;
    private final ZoneId zoneId;

    public AiConversationService(
            AiConversationRepository conversationRepository,
            AiChatMessageRepository messageRepository,
            AiChatDailyUsageRepository dailyUsageRepository,
            RewardService rewardService,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone
    ) {
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
        this.dailyUsageRepository = dailyUsageRepository;
        this.rewardService = rewardService;
        this.zoneId = ZoneId.of(zone);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getDailyQuota(Long userId) {
        LocalDate today = LocalDate.now(zoneId);
        int usedToday = dailyUsageRepository.findByUserIdAndUsageDate(userId, today)
                .map(AiChatDailyUsage::getPromptCount)
                .orElse(0);
        int pointsBalance = rewardService.getPointsBalance(userId);
        return buildQuotaPayload(usedToday, 0, pointsBalance, today);
    }

    @Transactional
    public boolean requireQuotaBeforePrompt(Long userId) {
        LocalDate today = LocalDate.now(zoneId);
        int usedToday = dailyUsageRepository.findByUserIdAndUsageDate(userId, today)
                .map(AiChatDailyUsage::getPromptCount)
                .orElse(0);
        boolean requiresCoins = usedToday >= DAILY_FREE_PROMPTS;
        if (requiresCoins) {
            int balance = rewardService.getPointsBalance(userId);
            if (balance < EXTRA_PROMPT_COST_COINS) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "Bạn đã dùng hết " + DAILY_FREE_PROMPTS + "/" + DAILY_FREE_PROMPTS
                                + " lượt hỏi AI miễn phí hôm nay. Mỗi lượt hỏi thêm cần " + EXTRA_PROMPT_COST_COINS
                                + " xu (hiện có " + balance + " xu). Hãy ôn tập từ vựng để kiếm thêm xu!"
                );
            }
        }
        return requiresCoins;
    }

    @Transactional
    public Map<String, Object> recordPromptCompleted(Long userId, boolean requiresCoins) {
        LocalDate today = LocalDate.now(zoneId);
        AiChatDailyUsage usage = dailyUsageRepository.findByUserIdAndUsageDate(userId, today)
                .orElseGet(() -> new AiChatDailyUsage(userId, today));
        boolean shouldCharge = requiresCoins || usage.getPromptCount() >= DAILY_FREE_PROMPTS;
        int coinsSpent = 0;
        int balance;
        if (shouldCharge) {
            balance = rewardService.spendCoins(
                    userId,
                    EXTRA_PROMPT_COST_COINS,
                    null,
                    "ai-chat-extra",
                    "Hỏi Gia sư AI lượt thứ " + (usage.getPromptCount() + 1) + " (-" + EXTRA_PROMPT_COST_COINS + " xu)"
            );
            coinsSpent = EXTRA_PROMPT_COST_COINS;
        } else {
            balance = rewardService.getPointsBalance(userId);
        }
        usage.increment(shouldCharge);
        dailyUsageRepository.save(usage);
        return buildQuotaPayload(usage.getPromptCount(), coinsSpent, balance, today);
    }

    private static Map<String, Object> buildQuotaPayload(int usedToday, int coinsSpent, int pointsBalance, LocalDate today) {
        int remaining = Math.max(0, DAILY_FREE_PROMPTS - usedToday);
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("date", today.toString());
        map.put("dailyFreeLimit", DAILY_FREE_PROMPTS);
        map.put("dailyUsedCount", usedToday);
        map.put("dailyFreeRemaining", remaining);
        map.put("extraCostCoins", EXTRA_PROMPT_COST_COINS);
        map.put("nextRequiresCoins", usedToday >= DAILY_FREE_PROMPTS);
        map.put("coinsSpent", coinsSpent);
        map.put("pointsBalance", pointsBalance);
        return map;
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
