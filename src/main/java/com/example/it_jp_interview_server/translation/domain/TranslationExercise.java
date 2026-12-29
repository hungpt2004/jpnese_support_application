package com.example.it_jp_interview_server.translation.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Lob;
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
    @Column(columnDefinition = "TEXT")
    private String japaneseRubyText;

    @Column(length = 120)
    private String topic;

    @Column(length = 120)
    private String sourceName;

    @Column(length = 500)
    private String sourceUrl;

    @Column(length = 80)
    private String sourcePublishedAt;

    private Integer coinsSpent = 0;

    private Integer rewardCoinsAwarded = 0;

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

    @Lob
    @Column(columnDefinition = "TEXT")
    private String vocabularyJson;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String gradingMetaJson;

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

    public String getJapaneseRubyText() {
        return japaneseRubyText;
    }

    public void setJapaneseRubyText(String japaneseRubyText) {
        this.japaneseRubyText = japaneseRubyText;
    }

    public String getTopic() {
        return topic;
    }

    public void setTopic(String topic) {
        this.topic = topic;
    }

    public String getSourceName() {
        return sourceName;
    }

    public void setSourceName(String sourceName) {
        this.sourceName = sourceName;
    }

    public String getSourceUrl() {
        return sourceUrl;
    }

    public void setSourceUrl(String sourceUrl) {
        this.sourceUrl = sourceUrl;
    }

    public String getSourcePublishedAt() {
        return sourcePublishedAt;
    }

    public void setSourcePublishedAt(String sourcePublishedAt) {
        this.sourcePublishedAt = sourcePublishedAt;
    }

    public int getCoinsSpent() {
        return coinsSpent == null ? 0 : coinsSpent;
    }

    public void setCoinsSpent(int coinsSpent) {
        this.coinsSpent = Math.max(0, coinsSpent);
    }

    public int getRewardCoinsAwarded() {
        return rewardCoinsAwarded == null ? 0 : rewardCoinsAwarded;
    }

    public void setRewardCoinsAwarded(int rewardCoinsAwarded) {
        this.rewardCoinsAwarded = Math.max(0, rewardCoinsAwarded);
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

    public String getVocabularyJson() {
        return vocabularyJson;
    }

    public void setVocabularyJson(String vocabularyJson) {
        this.vocabularyJson = vocabularyJson;
    }

    public String getGradingMetaJson() {
        return gradingMetaJson;
    }

    public void setGradingMetaJson(String gradingMetaJson) {
        this.gradingMetaJson = gradingMetaJson;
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
