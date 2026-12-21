package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.InterviewPracticeRecord;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface InterviewPracticeRecordRepository extends JpaRepository<InterviewPracticeRecord, Long> {
    List<InterviewPracticeRecord> findAllByUserId(Long userId);

    Optional<InterviewPracticeRecord> findByUserIdAndQuestionText(Long userId, String questionText);

    long countByUserId(Long userId);
}
