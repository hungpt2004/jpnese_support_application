package com.example.it_jp_interview_server.model;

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
        @Index(name = "idx_vocab_user_set_mastery", columnList = "user_id,set_name,mastery_status")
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

    @Column(length = 20)
    private String masteryStatus = MASTERY_UNLEARNED;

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

    public String getJapanese() {
        return japanese;
    }

    public String getSetName() {
        return setName;
    }

    public String getReading() {
        return reading;
    }

    public String getVietnamese() {
        return vietnamese;
    }

    public String getExample() {
        return example;
    }

    public String getMasteryStatus() {
        String normalized = normalizeMasteryStatus(masteryStatus);
        return normalized != null ? normalized : MASTERY_UNLEARNED;
    }

    public void setMasteryStatus(String masteryStatus) {
        String normalized = normalizeMasteryStatus(masteryStatus);
        this.masteryStatus = normalized != null ? normalized : MASTERY_UNLEARNED;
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
