package com.example.it_jp_interview_server.ai.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.Getter;

@Entity
@Table(name = "ai_conversations", indexes = {
        @Index(name = "idx_ai_conv_user_updated", columnList = "user_id,updated_at")
})
@Getter
public class AiConversation {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    protected AiConversation() {
    }

    public AiConversation(Long userId, Instant now) {
        this.userId = userId;
        this.title = "Cuộc trò chuyện mới";
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void addFirstMessage(String message, Instant now) {
        String titleSource = message == null || message.isBlank() ? "Học tiếng Nhật qua ảnh" : message.trim();
        this.title = titleSource.length() > 80 ? titleSource.substring(0, 77) + "..." : titleSource;
        this.updatedAt = now;
    }

    public void touch(Instant now) {
        this.updatedAt = now;
    }
}
