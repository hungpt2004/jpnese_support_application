package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.JlptMockAttempt;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface JlptMockAttemptRepository extends JpaRepository<JlptMockAttempt, Long> {
    List<JlptMockAttempt> findTop30ByUserIdOrderByCreatedAtDesc(Long userId);

    List<JlptMockAttempt> findTop15ByUserIdAndExamIdOrderByCreatedAtDesc(Long userId, String examId);

    Optional<JlptMockAttempt> findTopByUserIdAndExamIdOrderByCreatedAtDesc(Long userId, String examId);

    Optional<JlptMockAttempt> findByIdAndUserId(Long id, Long userId);
}
