package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.UserNotification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface UserNotificationRepository extends JpaRepository<UserNotification, Long> {
    List<UserNotification> findTop40ByRecipientUserIdOrderByCreatedAtDesc(Long recipientUserId);

    long countByRecipientUserIdAndIsReadFalse(Long recipientUserId);

    Optional<UserNotification> findByIdAndRecipientUserId(Long id, Long recipientUserId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update UserNotification n set n.isRead = true where n.recipientUserId = :recipientUserId and n.isRead = false")
    int markAllReadByRecipientUserId(@Param("recipientUserId") Long recipientUserId);
}
