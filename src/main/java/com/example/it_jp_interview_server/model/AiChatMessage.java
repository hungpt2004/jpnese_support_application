package com.example.it_jp_interview_server.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import lombok.Getter;

import java.time.Instant;

@Entity
@Table(name = "ai_chat_messages")
@Getter
public class AiChatMessage {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "conversation_id", nullable = false)
    private Long conversationId;

    @Column(nullable = false, length = 16)
    private String role;

    @Lob
    @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String content;

    @Column
    private String attachmentName;

    @Column(length = 80)
    private String attachmentMimeType;

    @Lob
    private byte[] attachmentData;

    @Column(nullable = false)
    private Instant createdAt;

    protected AiChatMessage() {
    }

    public AiChatMessage(Long conversationId, String role, String content, String attachmentName,
                         String attachmentMimeType, byte[] attachmentData, Instant createdAt) {
        this.conversationId = conversationId;
        this.role = role;
        this.content = content;
        this.attachmentName = attachmentName;
        this.attachmentMimeType = attachmentMimeType;
        this.attachmentData = attachmentData;
        this.createdAt = createdAt;
    }
}
