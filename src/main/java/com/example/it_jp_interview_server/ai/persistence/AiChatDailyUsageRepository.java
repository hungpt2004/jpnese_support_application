package com.example.it_jp_interview_server.ai.persistence;

import com.example.it_jp_interview_server.ai.domain.AiChatDailyUsage;

import java.time.LocalDate;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiChatDailyUsageRepository extends JpaRepository<AiChatDailyUsage, Long> {
    Optional<AiChatDailyUsage> findByUserIdAndUsageDate(Long userId, LocalDate usageDate);
}
