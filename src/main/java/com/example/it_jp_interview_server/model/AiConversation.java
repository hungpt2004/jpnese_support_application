package com.example.it_jp_interview_server.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;

import java.time.Instant;

@Entity
@Table(name = "ai_conversations")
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
