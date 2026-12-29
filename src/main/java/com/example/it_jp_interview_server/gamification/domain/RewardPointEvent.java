package com.example.it_jp_interview_server.gamification.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "reward_point_events", indexes = {
        @Index(name = "idx_reward_evt_user_date", columnList = "user_id,event_date")
})
public class RewardPointEvent {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    private Long vocabularyEntryId;

    @Column(nullable = false, length = 40)
    private String gameMode;

    @Column(nullable = false)
    private int points;

    @Column(nullable = false, length = 180)
    private String reason;

    @Column(nullable = false)
    private LocalDate eventDate;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    protected RewardPointEvent() {
    }

    public RewardPointEvent(Long userId, Long vocabularyEntryId, String gameMode, int points, String reason, LocalDate eventDate) {
        this.userId = userId;
        this.vocabularyEntryId = vocabularyEntryId;
        this.gameMode = gameMode;
        this.points = points;
        this.reason = reason;
        this.eventDate = eventDate;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public Long getVocabularyEntryId() {
        return vocabularyEntryId;
    }

    public String getGameMode() {
        return gameMode;
    }

    public int getPoints() {
        return points;
    }

    public String getReason() {
        return reason;
    }

    public LocalDate getEventDate() {
        return eventDate;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
