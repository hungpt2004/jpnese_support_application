package com.example.it_jp_interview_server.career.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "interview_practice_records", indexes = {
        @Index(name = "idx_ipractice_user_id", columnList = "user_id")
})
public class InterviewPracticeRecord {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Column(nullable = false, length = 500)
    private String questionText;

    @Column(length = 80)
    private String category;

    private Integer lastScore;

    @Column(columnDefinition = "TEXT")
    private String savedAnswerJapanese;

    @Column(columnDefinition = "TEXT")
    private String savedAnswerReading;

    @Column(columnDefinition = "TEXT")
    private String savedAnswerVietnamese;

    @Column(columnDefinition = "TEXT")
    private String savedFeedbackJson;

    @Column(length = 24)
    private String answerSource;

    @Column(nullable = false)
    private Instant practicedAt = Instant.now();

    private Instant updatedAt;

    protected InterviewPracticeRecord() {
    }

    public InterviewPracticeRecord(Long userId, String questionText, String category, Integer lastScore) {
        this.userId = userId;
        this.questionText = questionText;
        this.category = category;
        this.lastScore = lastScore;
        this.practicedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public String getQuestionText() {
        return questionText;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public Integer getLastScore() {
        return lastScore;
    }

    public void setLastScore(Integer lastScore) {
        this.lastScore = lastScore;
    }

    public Instant getPracticedAt() {
        return practicedAt;
    }

    public void setPracticedAt(Instant practicedAt) {
        this.practicedAt = practicedAt;
    }

    public String getSavedAnswerJapanese() {
        return savedAnswerJapanese;
    }

    public void setSavedAnswerJapanese(String savedAnswerJapanese) {
        this.savedAnswerJapanese = savedAnswerJapanese;
    }

    public String getSavedAnswerReading() {
        return savedAnswerReading;
    }

    public void setSavedAnswerReading(String savedAnswerReading) {
        this.savedAnswerReading = savedAnswerReading;
    }

    public String getSavedAnswerVietnamese() {
        return savedAnswerVietnamese;
    }

    public void setSavedAnswerVietnamese(String savedAnswerVietnamese) {
        this.savedAnswerVietnamese = savedAnswerVietnamese;
    }

    public String getSavedFeedbackJson() {
        return savedFeedbackJson;
    }

    public void setSavedFeedbackJson(String savedFeedbackJson) {
        this.savedFeedbackJson = savedFeedbackJson;
    }

    public String getAnswerSource() {
        return answerSource;
    }

    public void setAnswerSource(String answerSource) {
        this.answerSource = answerSource;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
