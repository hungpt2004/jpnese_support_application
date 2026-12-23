package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.RewardPointEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;

public interface RewardPointEventRepository extends JpaRepository<RewardPointEvent, Long> {
    List<RewardPointEvent> findTop20ByUserIdOrderByCreatedAtDesc(Long userId);

    @Query("select coalesce(sum(e.points), 0) from RewardPointEvent e where e.userId = :userId and e.eventDate = :date and e.points > 0")
    int sumPointsForDay(@Param("userId") Long userId, @Param("date") LocalDate date);

    long countByUserIdAndVocabularyEntryIdAndEventDate(Long userId, Long vocabularyEntryId, LocalDate eventDate);

    @Query("select e.eventDate, coalesce(sum(e.points), 0) from RewardPointEvent e " +
            "where e.userId = :userId and e.eventDate >= :since and e.points > 0 group by e.eventDate")
    List<Object[]> sumDailyPointsSince(@Param("userId") Long userId, @Param("since") LocalDate since);
}
