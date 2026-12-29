package com.example.it_jp_interview_server.jlpt.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "jlpt_exam_comments", indexes = {
        @Index(name = "idx_jec_exam_q_created", columnList = "exam_id,question_id,created_at")
})
@Getter
@Setter
public class JlptExamComment {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "exam_id", nullable = false, length = 80)
    private String examId;

    @Column(name = "question_id", nullable = false, length = 80)
    private String questionId; // "__EXAM__" for overall exam comments, or question id

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "author_name", nullable = false, length = 100)
    private String authorName;

    @Column(name = "author_avatar", length = 400)
    private String authorAvatar;

    @Column(name = "parent_id")
    private Long parentId;

    @Column(name = "content", nullable = false, columnDefinition = "TEXT")
    private String content;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected JlptExamComment() {
    }

    public JlptExamComment(
            String examId,
            String questionId,
            Long userId,
            String authorName,
            String authorAvatar,
            Long parentId,
            String content,
            Instant now) {
        this.examId = examId;
        this.questionId = questionId;
        this.userId = userId;
        this.authorName = authorName;
        this.authorAvatar = authorAvatar;
        this.parentId = parentId;
        this.content = content;
        this.createdAt = now;
    }
}
