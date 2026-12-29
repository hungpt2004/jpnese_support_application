package com.example.it_jp_interview_server.ai.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(
        name = "ai_chat_daily_usage",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_ai_chat_usage_user_date",
                columnNames = {"user_id", "usage_date"}
        )
)
public class AiChatDailyUsage {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "usage_date", nullable = false)
    private LocalDate usageDate;

    @Column(name = "prompt_count", nullable = false)
    private int promptCount = 0;

    @Column(name = "paid_prompt_count", nullable = false)
    private int paidPromptCount = 0;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected AiChatDailyUsage() {
    }

    public AiChatDailyUsage(Long userId, LocalDate usageDate) {
        this.userId = userId;
        this.usageDate = usageDate;
        this.promptCount = 0;
        this.paidPromptCount = 0;
        this.updatedAt = Instant.now();
    }

    public void increment(boolean paid) {
        this.promptCount++;
        if (paid) {
            this.paidPromptCount++;
        }
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public LocalDate getUsageDate() { return usageDate; }
    public int getPromptCount() { return promptCount; }
    public int getPaidPromptCount() { return paidPromptCount; }
    public Instant getUpdatedAt() { return updatedAt; }
}
