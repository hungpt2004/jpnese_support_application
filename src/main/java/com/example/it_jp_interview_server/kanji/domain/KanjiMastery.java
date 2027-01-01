package com.example.it_jp_interview_server.kanji.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.util.Locale;

@Entity
@Table(
        name = "kanji_mastery",
        uniqueConstraints = @UniqueConstraint(name = "uk_kanji_mastery_user_char", columnNames = {"user_id", "kanji"}),
        indexes = {
                @Index(name = "idx_kanji_mastery_user_status", columnList = "user_id,status")
        }
)
public class KanjiMastery {
    public static final String STATUS_MASTERED = "MASTERED";
    public static final String STATUS_UNLEARNED = "UNLEARNED";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "kanji", nullable = false, length = 8)
    private String kanji;

    @Column(name = "status", nullable = false, length = 16)
    private String status = STATUS_UNLEARNED;

    @Column(name = "correct_count", nullable = false)
    private int correctCount = 0;

    @Column(name = "wrong_count", nullable = false)
    private int wrongCount = 0;

    @Column(name = "last_tested_at")
    private Instant lastTestedAt;

    @Column(name = "mastery_reward_claimed", nullable = false)
    private boolean masteryRewardClaimed = false;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected KanjiMastery() {
    }

    public KanjiMastery(Long userId, String kanji, String status) {
        this.userId = userId;
        this.kanji = kanji;
        this.status = normalizeStatus(status);
        this.updatedAt = Instant.now();
    }

    public static String normalizeStatus(String raw) {
        if (raw == null) return STATUS_UNLEARNED;
        return STATUS_MASTERED.equals(raw.trim().toUpperCase(Locale.ROOT))
                ? STATUS_MASTERED
                : STATUS_UNLEARNED;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public String getKanji() {
        return kanji;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = normalizeStatus(status);
        this.updatedAt = Instant.now();
    }

    public boolean isMastered() {
        return STATUS_MASTERED.equals(status);
    }

    public int getCorrectCount() {
        return correctCount;
    }

    public int getWrongCount() {
        return wrongCount;
    }

    public Instant getLastTestedAt() {
        return lastTestedAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public boolean isMasteryRewardClaimed() {
        return masteryRewardClaimed;
    }

    public void setMasteryRewardClaimed(boolean masteryRewardClaimed) {
        this.masteryRewardClaimed = masteryRewardClaimed;
        this.updatedAt = Instant.now();
    }

    public void recordTestOutcome(boolean correct, boolean demoteIfWrong) {
        recordTestOutcome(correct, demoteIfWrong, false);
    }

    public void recordTestOutcome(boolean correct, boolean demoteIfWrong, boolean promoteIfCorrect) {
        Instant now = Instant.now();
        if (correct) {
            this.correctCount++;
            if (promoteIfCorrect) {
                this.status = STATUS_MASTERED;
            }
        } else {
            this.wrongCount++;
            if (demoteIfWrong && isMastered()) {
                this.status = STATUS_UNLEARNED;
            }
        }
        this.lastTestedAt = now;
        this.updatedAt = now;
    }
}
