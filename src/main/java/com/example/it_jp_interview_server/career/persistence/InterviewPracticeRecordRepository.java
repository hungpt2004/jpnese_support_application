package com.example.it_jp_interview_server.career.persistence;

import com.example.it_jp_interview_server.career.domain.InterviewPracticeRecord;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InterviewPracticeRecordRepository extends JpaRepository<InterviewPracticeRecord, Long> {
    List<InterviewPracticeRecord> findAllByUserId(Long userId);

    Optional<InterviewPracticeRecord> findByUserIdAndQuestionText(Long userId, String questionText);

    long countByUserId(Long userId);
}
