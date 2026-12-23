package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.AiChatDailyUsage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Optional;

public interface AiChatDailyUsageRepository extends JpaRepository<AiChatDailyUsage, Long> {
    Optional<AiChatDailyUsage> findByUserIdAndUsageDate(Long userId, LocalDate usageDate);
}
