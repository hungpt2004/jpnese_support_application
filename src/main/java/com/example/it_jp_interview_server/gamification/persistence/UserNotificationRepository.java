package com.example.it_jp_interview_server.gamification.persistence;

import com.example.it_jp_interview_server.gamification.domain.UserNotification;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserNotificationRepository extends JpaRepository<UserNotification, Long> {
    List<UserNotification> findTop40ByRecipientUserIdOrderByCreatedAtDesc(Long recipientUserId);

    List<UserNotification> findTop40ByRecipientUserIdAndIdGreaterThanOrderByCreatedAtDesc(Long recipientUserId, Long sinceId);

    long countByRecipientUserIdAndIsReadFalse(Long recipientUserId);

    long countByRecipientUserId(Long recipientUserId);

    @Query("select coalesce(max(n.id), 0) from UserNotification n where n.recipientUserId = :recipientUserId")
    long findMaxIdByRecipientUserId(@Param("recipientUserId") Long recipientUserId);

    Optional<UserNotification> findByIdAndRecipientUserId(Long id, Long recipientUserId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update UserNotification n set n.isRead = true where n.recipientUserId = :recipientUserId and n.isRead = false")
    int markAllReadByRecipientUserId(@Param("recipientUserId") Long recipientUserId);
}
