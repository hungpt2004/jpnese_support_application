package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.JlptExamComment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface JlptExamCommentRepository extends JpaRepository<JlptExamComment, Long> {
    List<JlptExamComment> findTop100ByExamIdAndQuestionIdOrderByCreatedAtAsc(String examId, String questionId);

    List<JlptExamComment> findTop200ByExamIdOrderByCreatedAtDesc(String examId);

    long countByExamId(String examId);

    Optional<JlptExamComment> findByIdAndUserId(Long id, Long userId);
}
