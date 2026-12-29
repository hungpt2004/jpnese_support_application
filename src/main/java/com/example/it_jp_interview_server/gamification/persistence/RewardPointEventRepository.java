package com.example.it_jp_interview_server.gamification.persistence;

import com.example.it_jp_interview_server.gamification.domain.RewardPointEvent;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RewardPointEventRepository extends JpaRepository<RewardPointEvent, Long> {
    List<RewardPointEvent> findTop20ByUserIdOrderByCreatedAtDesc(Long userId);

    @Query("select coalesce(sum(e.points), 0) from RewardPointEvent e where e.userId = :userId and e.eventDate = :date and e.points > 0")
    int sumPointsForDay(@Param("userId") Long userId, @Param("date") LocalDate date);

    @Query("select coalesce(sum(e.points), 0) from RewardPointEvent e where e.userId = :userId and e.eventDate = :date and e.gameMode = :gameMode and e.points > 0")
    int sumPointsForDayByGameMode(@Param("userId") Long userId, @Param("date") LocalDate date, @Param("gameMode") String gameMode);

    @Query("select coalesce(sum(e.points), 0) from RewardPointEvent e where e.userId = :userId and e.eventDate = :date and e.gameMode in :gameModes and e.points > 0")
    int sumPointsForDayByGameModes(@Param("userId") Long userId, @Param("date") LocalDate date, @Param("gameModes") Collection<String> gameModes);

    long countByUserIdAndVocabularyEntryIdAndEventDate(Long userId, Long vocabularyEntryId, LocalDate eventDate);

    long countByUserIdAndGameModeAndEventDate(Long userId, String gameMode, LocalDate eventDate);

    long countByUserIdAndEventDateAndGameModeInAndPointsGreaterThan(
            Long userId, LocalDate eventDate, Collection<String> gameModes, int minPoints);

    Optional<RewardPointEvent> findTopByUserIdAndGameModeOrderByCreatedAtDesc(Long userId, String gameMode);

    boolean existsByUserIdAndGameModeAndEventDateAndReasonContaining(Long userId, String gameMode, LocalDate eventDate, String reasonPart);

    boolean existsByUserIdAndGameModeAndReason(Long userId, String gameMode, String reason);

    @Query("select e.eventDate, coalesce(sum(e.points), 0) from RewardPointEvent e " +
            "where e.userId = :userId and e.eventDate >= :since and e.points > 0 group by e.eventDate")
    List<Object[]> sumDailyPointsSince(@Param("userId") Long userId, @Param("since") LocalDate since);
}
