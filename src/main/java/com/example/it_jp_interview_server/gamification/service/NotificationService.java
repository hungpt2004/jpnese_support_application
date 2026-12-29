package com.example.it_jp_interview_server.gamification.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.gamification.domain.UserNotification;
import com.example.it_jp_interview_server.gamification.persistence.UserNotificationRepository;
import com.example.it_jp_interview_server.kaiwa.realtime.RealtimeSessionRegistry;
import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.vocabulary.domain.VocabularyBook;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {
    private final UserNotificationRepository notificationRepository;
    private final RealtimeSessionRegistry realtimeRegistry;

    public NotificationService(
            UserNotificationRepository notificationRepository,
            RealtimeSessionRegistry realtimeRegistry) {
        this.notificationRepository = notificationRepository;
        this.realtimeRegistry = realtimeRegistry;
    }

    @Transactional
    public void notifyBookSaved(VocabularyBook sourceBook, AppUser actor, int copiedCount, long updatedUsageCount) {
        if (sourceBook == null || actor == null || sourceBook.getUserId().equals(actor.getId())) {
            return;
        }
        String actorName = truncate(actor.getDisplayName(), 80);
        String bookName = truncate(sourceBook.getName(), 120);
        String title = "Sổ từ công khai của bạn vừa được lưu";
        String message = truncate(
                String.format("%s đã lưu bản sao sổ từ \"%s\" (%d từ · tổng %d lượt dùng).",
                        actorName.isBlank() ? "Một người học" : actorName,
                        bookName,
                        copiedCount,
                        updatedUsageCount),
                500);

        UserNotification notification = notificationRepository.save(new UserNotification(
                sourceBook.getUserId(),
                actor.getId(),
                actorName,
                UserNotification.TYPE_BOOK_SAVED,
                sourceBook.getId(),
                bookName,
                title,
                message
        ));

        long unreadCount = notificationRepository.countByRecipientUserIdAndIsReadFalse(sourceBook.getUserId());
        realtimeRegistry.sendToUser(sourceBook.getUserId(), Map.of(
                "type", "notification",
                "unreadCount", unreadCount,
                "notification", toView(notification)
        ));
    }

    @Transactional(readOnly = true)
    public String computeEtagForUser(Long userId) {
        long total = notificationRepository.countByRecipientUserId(userId);
        long unread = notificationRepository.countByRecipientUserIdAndIsReadFalse(userId);
        long maxId = notificationRepository.findMaxIdByRecipientUserId(userId);
        return "W/\"notif-" + total + "-" + unread + "-" + maxId + "\"";
    }

    @Transactional(readOnly = true)
    public Map<String, Object> listForUser(Long userId) {
        return listForUserSince(userId, null);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> listForUserSince(Long userId, Long sinceId) {
        List<UserNotification> rows = (sinceId != null && sinceId > 0)
                ? notificationRepository.findTop40ByRecipientUserIdAndIdGreaterThanOrderByCreatedAtDesc(userId, sinceId)
                : notificationRepository.findTop40ByRecipientUserIdOrderByCreatedAtDesc(userId);
        List<Map<String, Object>> items = rows.stream()
                .map(this::toView)
                .toList();
        long unreadCount = notificationRepository.countByRecipientUserIdAndIsReadFalse(userId);
        long maxId = rows.stream().mapToLong(UserNotification::getId).max().orElse(sinceId != null ? sinceId : 0L);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("unreadCount", unreadCount);
        payload.put("items", items);
        payload.put("lastId", maxId);
        if (sinceId != null && sinceId > 0) {
            payload.put("incremental", true);
        }
        return payload;
    }

    @Transactional(readOnly = true)
    public long unreadCount(Long userId) {
        return notificationRepository.countByRecipientUserIdAndIsReadFalse(userId);
    }

    @Transactional
    public Map<String, Object> markRead(Long userId, Long notificationId) {
        UserNotification notification = notificationRepository
                .findByIdAndRecipientUserId(notificationId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy thông báo."));
        if (!notification.isRead()) {
            notification.markRead();
            notificationRepository.save(notification);
        }
        long unreadCount = notificationRepository.countByRecipientUserIdAndIsReadFalse(userId);
        return Map.of(
                "id", notification.getId(),
                "isRead", true,
                "unreadCount", unreadCount
        );
    }

    @Transactional
    public Map<String, Object> markAllRead(Long userId) {
        notificationRepository.markAllReadByRecipientUserId(userId);
        return Map.of("unreadCount", 0L);
    }

    private Map<String, Object> toView(UserNotification notification) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", notification.getId());
        view.put("type", notification.getType());
        view.put("actorId", notification.getActorUserId());
        view.put("actorName", notification.getActorName());
        view.put("referenceId", notification.getReferenceId());
        view.put("referenceTitle", notification.getReferenceTitle());
        view.put("title", notification.getTitle());
        view.put("message", notification.getMessage());
        view.put("isRead", notification.isRead());
        view.put("createdAt", notification.getCreatedAt());
        return view;
    }

    private static String truncate(String raw, int max) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }
}
