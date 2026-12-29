package com.example.it_jp_interview_server.jlpt.persistence;

import com.example.it_jp_interview_server.jlpt.domain.JlptExamComment;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface JlptExamCommentRepository extends JpaRepository<JlptExamComment, Long> {
    List<JlptExamComment> findTop100ByExamIdAndQuestionIdOrderByCreatedAtAsc(String examId, String questionId);

    List<JlptExamComment> findTop200ByExamIdOrderByCreatedAtDesc(String examId);

    long countByExamId(String examId);

    Optional<JlptExamComment> findByIdAndUserId(Long id, Long userId);
}
