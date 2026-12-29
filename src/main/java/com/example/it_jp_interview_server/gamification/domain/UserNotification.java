package com.example.it_jp_interview_server.gamification.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "user_notifications", indexes = {
        @Index(name = "idx_unotif_recipient_created", columnList = "recipient_user_id,created_at"),
        @Index(name = "idx_unotif_recipient_read", columnList = "recipient_user_id,is_read")
})
public class UserNotification {
    public static final String TYPE_BOOK_SAVED = "BOOK_SAVED";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long recipientUserId;

    private Long actorUserId;

    @Column(nullable = false, length = 80)
    private String actorName = "";

    @Column(nullable = false, length = 40)
    private String type = TYPE_BOOK_SAVED;

    private Long referenceId;

    @Column(nullable = false, length = 120)
    private String referenceTitle = "";

    @Column(nullable = false, length = 160)
    private String title = "";

    @Column(nullable = false, length = 500)
    private String message = "";

    @Column(nullable = false)
    private boolean isRead = false;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    protected UserNotification() {
    }

    public UserNotification(
            Long recipientUserId,
            Long actorUserId,
            String actorName,
            String type,
            Long referenceId,
            String referenceTitle,
            String title,
            String message
    ) {
        this.recipientUserId = recipientUserId;
        this.actorUserId = actorUserId;
        this.actorName = actorName == null ? "" : actorName;
        this.type = type == null ? TYPE_BOOK_SAVED : type;
        this.referenceId = referenceId;
        this.referenceTitle = referenceTitle == null ? "" : referenceTitle;
        this.title = title == null ? "" : title;
        this.message = message == null ? "" : message;
    }

    public Long getId() {
        return id;
    }

    public Long getRecipientUserId() {
        return recipientUserId;
    }

    public Long getActorUserId() {
        return actorUserId;
    }

    public String getActorName() {
        return actorName;
    }

    public String getType() {
        return type;
    }

    public Long getReferenceId() {
        return referenceId;
    }

    public String getReferenceTitle() {
        return referenceTitle;
    }

    public String getTitle() {
        return title;
    }

    public String getMessage() {
        return message;
    }

    public boolean isRead() {
        return isRead;
    }

    public void markRead() {
        this.isRead = true;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
