package com.example.it_jp_interview_server.ai.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.Getter;

@Entity
@Table(name = "ai_chat_messages", indexes = {
        @Index(name = "idx_ai_msg_conv_created", columnList = "conversation_id,created_at")
})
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
