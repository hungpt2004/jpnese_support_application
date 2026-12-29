package com.example.it_jp_interview_server.jlpt.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "jlpt_mock_attempts", indexes = {
        @Index(name = "idx_jma_user_created", columnList = "user_id,created_at"),
        @Index(name = "idx_jma_user_exam_created", columnList = "user_id,exam_id,created_at")
})
@Getter
@Setter
public class JlptMockAttempt {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "exam_id", nullable = false, length = 80)
    private String examId;

    @Column(name = "jlpt_level", nullable = false, length = 10)
    private String jlptLevel;

    @Column(name = "book_source", nullable = false, length = 100)
    private String bookSource;

    @Column(name = "practice_mode", nullable = false, length = 20)
    private String practiceMode; // FULL | SECTION

    @Column(name = "selected_parts_json", nullable = false, length = 200)
    private String selectedPartsJson;

    @Column(name = "time_limit_minutes", nullable = false)
    private int timeLimitMinutes;

    @Column(name = "time_spent_seconds", nullable = false)
    private int timeSpentSeconds;

    @Column(name = "answers_json", nullable = false, columnDefinition = "LONGTEXT")
    private String answersJson;

    @Column(name = "highlights_json", nullable = false, columnDefinition = "LONGTEXT")
    private String highlightsJson;

    @Column(name = "notes_json", nullable = false, columnDefinition = "LONGTEXT")
    private String notesJson;

    @Column(name = "section_scores_json", nullable = false, columnDefinition = "LONGTEXT")
    private String sectionScoresJson;

    @Column(name = "correct_count", nullable = false)
    private int correctCount;

    @Column(name = "total_count", nullable = false)
    private int totalCount;

    @Column(name = "scaled_score", nullable = false)
    private int scaledScore;

    @Column(name = "passed", nullable = false)
    private boolean passed;

    @Column(name = "points_earned", nullable = false)
    private int pointsEarned;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected JlptMockAttempt() {
    }

    public JlptMockAttempt(
            Long userId,
            String examId,
            String jlptLevel,
            String bookSource,
            String practiceMode,
            String selectedPartsJson,
            int timeLimitMinutes,
            int timeSpentSeconds,
            String answersJson,
            String highlightsJson,
            String notesJson,
            String sectionScoresJson,
            int correctCount,
            int totalCount,
            int scaledScore,
            boolean passed,
            int pointsEarned,
            Instant now) {
        this.userId = userId;
        this.examId = examId;
        this.jlptLevel = jlptLevel;
        this.bookSource = bookSource;
        this.practiceMode = practiceMode;
        this.selectedPartsJson = selectedPartsJson;
        this.timeLimitMinutes = timeLimitMinutes;
        this.timeSpentSeconds = timeSpentSeconds;
        this.answersJson = answersJson;
        this.highlightsJson = highlightsJson;
        this.notesJson = notesJson;
        this.sectionScoresJson = sectionScoresJson;
        this.correctCount = correctCount;
        this.totalCount = totalCount;
        this.scaledScore = scaledScore;
        this.passed = passed;
        this.pointsEarned = pointsEarned;
        this.createdAt = now;
        this.updatedAt = now;
    }
}
