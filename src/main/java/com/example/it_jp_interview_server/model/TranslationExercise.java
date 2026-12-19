package com.example.it_jp_interview_server.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "translation_exercises", indexes = {
        @Index(name = "idx_tex_user_date", columnList = "user_id,exercise_date")
})
public class TranslationExercise {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Column(nullable = false)
    private LocalDate exerciseDate;

    @Column(nullable = false, length = 10)
    private String jlptLevel;

    @Column(nullable = false, length = 20)
    private String passageType;

    @Column(nullable = false, length = 200)
    private String title;

    @Lob
    @Column(nullable = false, columnDefinition = "TEXT")
    private String japaneseText;

    @Lob
    @Column(nullable = false, columnDefinition = "TEXT")
    private String hintsJson = "[]";

    @Lob
    @Column(nullable = false, columnDefinition = "TEXT")
    private String modelTranslation = "";

    @Lob
    @Column(columnDefinition = "TEXT")
    private String userTranslation;

    private Integer score;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String overallFeedback;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String revisedTranslation;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String correctionsJson;

    @Lob
    @Column(nullable = false, columnDefinition = "TEXT")
    private String grammarPointsJson = "[]";

    @Column(nullable = false)
    private boolean autoDaily = false;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    private Instant gradedAt;

    protected TranslationExercise() {
    }

    public TranslationExercise(
            Long userId,
            LocalDate exerciseDate,
            String jlptLevel,
            String passageType,
            String title,
            String japaneseText,
            String hintsJson,
            String modelTranslation,
            String grammarPointsJson,
            boolean autoDaily
    ) {
        this.userId = userId;
        this.exerciseDate = exerciseDate;
        this.jlptLevel = jlptLevel;
        this.passageType = passageType;
        this.title = title;
        this.japaneseText = japaneseText;
        this.hintsJson = hintsJson;
        this.modelTranslation = modelTranslation;
        this.grammarPointsJson = grammarPointsJson;
        this.autoDaily = autoDaily;
        this.createdAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public LocalDate getExerciseDate() {
        return exerciseDate;
    }

    public String getJlptLevel() {
        return jlptLevel;
    }

    public String getPassageType() {
        return passageType;
    }

    public String getTitle() {
        return title;
    }

    public String getJapaneseText() {
        return japaneseText;
    }

    public String getHintsJson() {
        return hintsJson;
    }

    public String getModelTranslation() {
        return modelTranslation;
    }

    public String getUserTranslation() {
        return userTranslation;
    }

    public void setUserTranslation(String userTranslation) {
        this.userTranslation = userTranslation;
    }

    public Integer getScore() {
        return score;
    }

    public void setScore(Integer score) {
        this.score = score;
    }

    public String getOverallFeedback() {
        return overallFeedback;
    }

    public void setOverallFeedback(String overallFeedback) {
        this.overallFeedback = overallFeedback;
    }

    public String getRevisedTranslation() {
        return revisedTranslation;
    }

    public void setRevisedTranslation(String revisedTranslation) {
        this.revisedTranslation = revisedTranslation;
    }

    public String getCorrectionsJson() {
        return correctionsJson;
    }

    public void setCorrectionsJson(String correctionsJson) {
        this.correctionsJson = correctionsJson;
    }

    public String getGrammarPointsJson() {
        return grammarPointsJson;
    }

    public void setGrammarPointsJson(String grammarPointsJson) {
        this.grammarPointsJson = grammarPointsJson;
    }

    public boolean isAutoDaily() {
        return autoDaily;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getGradedAt() {
        return gradedAt;
    }

    public void setGradedAt(Instant gradedAt) {
        this.gradedAt = gradedAt;
    }
}
