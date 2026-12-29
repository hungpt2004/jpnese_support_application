package com.example.it_jp_interview_server.vocabulary.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Locale;

@Entity
@Table(name = "vocabulary_entries", indexes = {
        @Index(name = "idx_vocab_user_created", columnList = "user_id,created_at"),
        @Index(name = "idx_vocab_user_set_mastery", columnList = "user_id,set_name,mastery_status"),
        @Index(name = "idx_vocab_user_japanese", columnList = "user_id,japanese")
})
public class VocabularyEntry {
    public static final String MASTERY_UNLEARNED = "UNLEARNED";
    public static final String MASTERY_PARTIAL = "PARTIAL";
    public static final String MASTERY_MASTERED = "MASTERED";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Column(nullable = false, length = 200)
    private String japanese;

    @Column(nullable = false, length = 100)
    private String setName;

    @Column(length = 200)
    private String reading;

    @Column(length = 500)
    private String vietnamese;

    @Column(length = 600)
    private String example;

    @Column(length = 200)
    private String hanViet;

    @Column(nullable = false)
    private boolean starred = false;

    @Column(nullable = false)
    private int srsIntervalDays = 0;

    @Column(nullable = false)
    private double srsEaseFactor = 2.5;

    @Column(nullable = false)
    private int srsReps = 0;

    @Column(nullable = false)
    private int srsLapses = 0;

    private Instant srsDueAt;

    @Column(length = 20)
    private String masteryStatus = MASTERY_UNLEARNED;

    @Column(name = "mastery_reward_claimed")
    private Boolean masteryRewardClaimed = false;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    protected VocabularyEntry() {
    }

    public VocabularyEntry(Long userId, String japanese, String reading, String vietnamese, String example) {
        this(userId, japanese, "Từ vựng của tôi", reading, vietnamese, example);
    }

    public VocabularyEntry(Long userId, String japanese, String setName, String reading, String vietnamese, String example) {
        this.userId = userId;
        this.japanese = japanese;
        this.setName = setName;
        this.reading = reading;
        this.vietnamese = vietnamese;
        this.example = example;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public String getJapanese() {
        return japanese;
    }

    public void setJapanese(String japanese) {
        this.japanese = japanese;
    }

    public String getSetName() {
        return setName;
    }

    public void setSetName(String setName) {
        this.setName = setName;
    }

    public String getReading() {
        return reading;
    }

    public void setReading(String reading) {
        this.reading = reading;
    }

    public String getVietnamese() {
        return vietnamese;
    }

    public void setVietnamese(String vietnamese) {
        this.vietnamese = vietnamese;
    }

    public String getExample() {
        return example;
    }

    public void setExample(String example) {
        this.example = example;
    }

    public String getMasteryStatus() {
        String normalized = normalizeMasteryStatus(masteryStatus);
        return normalized != null ? normalized : MASTERY_UNLEARNED;
    }

    public void setMasteryStatus(String masteryStatus) {
        String normalized = normalizeMasteryStatus(masteryStatus);
        this.masteryStatus = normalized != null ? normalized : MASTERY_UNLEARNED;
    }

    public boolean isMasteryRewardClaimed() {
        return Boolean.TRUE.equals(masteryRewardClaimed);
    }

    public void setMasteryRewardClaimed(boolean masteryRewardClaimed) {
        this.masteryRewardClaimed = masteryRewardClaimed;
    }

    public String getHanViet() {
        return hanViet;
    }

    public void setHanViet(String hanViet) {
        this.hanViet = hanViet;
    }

    public boolean isStarred() {
        return starred;
    }

    public void setStarred(boolean starred) {
        this.starred = starred;
    }

    public int getSrsIntervalDays() {
        return srsIntervalDays;
    }

    public double getSrsEaseFactor() {
        return srsEaseFactor <= 0 ? 2.5 : srsEaseFactor;
    }

    public int getSrsReps() {
        return srsReps;
    }

    public int getSrsLapses() {
        return srsLapses;
    }

    public Instant getSrsDueAt() {
        return srsDueAt;
    }

    /**
     * Applies Anki SM-2 spaced repetition algorithm for a review rating.
     * Returns a human-friendly Vietnamese interval label (e.g. "1 phút", "6 ngày").
     */
    public String applyAnkiReview(String rawRating, Instant now) {
        String rating = rawRating == null ? "GOOD" : rawRating.trim().toUpperCase(Locale.ROOT);
        double ease = getSrsEaseFactor();
        int interval = Math.max(0, srsIntervalDays);
        int reps = Math.max(0, srsReps);

        switch (rating) {
            case "AGAIN" -> {
                srsReps = 0;
                srsLapses = Math.max(0, srsLapses) + 1;
                srsIntervalDays = 0;
                srsEaseFactor = Math.max(1.3, round2(ease - 0.20));
                srsDueAt = now.plusSeconds(60);
                masteryStatus = MASTERY_UNLEARNED;
                return "1 phút";
            }
            case "HARD" -> {
                int nextDays = reps == 0 ? 1 : Math.max(1, (int) Math.round(Math.max(1, interval) * 1.2));
                srsReps = Math.max(1, reps);
                srsIntervalDays = nextDays;
                srsEaseFactor = Math.max(1.3, round2(ease - 0.15));
                srsDueAt = now.plusSeconds(nextDays * 86_400L);
                masteryStatus = MASTERY_PARTIAL;
                return nextDays + " ngày";
            }
            case "EASY" -> {
                int nextReps = reps + 1;
                int nextDays = switch (nextReps) {
                    case 1 -> 4;
                    case 2 -> 10;
                    default -> Math.max(2, (int) Math.round(Math.max(1, interval) * ease * 1.3));
                };
                srsReps = nextReps;
                srsIntervalDays = nextDays;
                srsEaseFactor = Math.min(3.2, round2(ease + 0.15));
                srsDueAt = now.plusSeconds(nextDays * 86_400L);
                masteryStatus = MASTERY_MASTERED;
                return nextDays + " ngày";
            }
            default -> { // GOOD
                int nextReps = reps + 1;
                int nextDays = switch (nextReps) {
                    case 1 -> 1;
                    case 2 -> 6;
                    default -> Math.max(1, (int) Math.round(Math.max(1, interval) * ease));
                };
                srsReps = nextReps;
                srsIntervalDays = nextDays;
                srsEaseFactor = ease;
                srsDueAt = now.plusSeconds(nextDays * 86_400L);
                masteryStatus = nextReps >= 2 ? MASTERY_MASTERED : MASTERY_PARTIAL;
                return nextDays + " ngày";
            }
        }
    }

    private static double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    public static String normalizeMasteryStatus(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return switch (raw.trim().toUpperCase(Locale.ROOT)) {
            case MASTERY_UNLEARNED -> MASTERY_UNLEARNED;
            case MASTERY_PARTIAL -> MASTERY_PARTIAL;
            case MASTERY_MASTERED -> MASTERY_MASTERED;
            default -> null;
        };
    }
}
