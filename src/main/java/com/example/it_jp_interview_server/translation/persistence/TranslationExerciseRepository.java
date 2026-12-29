package com.example.it_jp_interview_server.translation.persistence;

import com.example.it_jp_interview_server.translation.domain.TranslationExercise;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TranslationExerciseRepository extends JpaRepository<TranslationExercise, Long> {
    List<TranslationExercise> findAllByUserIdAndExerciseDateBetweenOrderByExerciseDateAscCreatedAtAsc(
            Long userId, LocalDate startDate, LocalDate endDate);

    List<TranslationExercise> findAllByUserIdAndExerciseDateBetweenOrderByExerciseDateDescCreatedAtDesc(
            Long userId, LocalDate startDate, LocalDate endDate);

    List<TranslationExercise> findAllByUserIdAndExerciseDateOrderByCreatedAtDesc(
            Long userId, LocalDate exerciseDate);

    List<TranslationExercise> findAllByUserIdOrderByExerciseDateDescCreatedAtDesc(Long userId);

    Optional<TranslationExercise> findByIdAndUserId(Long id, Long userId);

    long countByUserIdAndCreatedAtGreaterThanEqualAndAutoDailyFalse(Long userId, Instant createdAfterInclusive);

    @Query("select distinct e.sourceUrl from TranslationExercise e where e.userId = :userId and e.sourceUrl is not null and e.sourceUrl <> ''")
    Set<String> findUsedSourceUrlsByUserId(@Param("userId") Long userId);

    @Query("select e.title from TranslationExercise e where e.userId = :userId order by e.createdAt desc")
    List<String> findRecentTitlesByUserId(@Param("userId") Long userId, Pageable pageable);

    @Modifying
    @Query("delete from TranslationExercise e where e.userId = :userId and e.autoDaily = true and e.score is null and (e.userTranslation is null or e.userTranslation = '')")
    int deleteUntouchedLegacyAutoDaily(@Param("userId") Long userId);

    long countByUserId(Long userId);
}
