package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.TranslationExercise;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface TranslationExerciseRepository extends JpaRepository<TranslationExercise, Long> {
    List<TranslationExercise> findAllByUserIdAndExerciseDateBetweenOrderByExerciseDateAscCreatedAtAsc(
            Long userId, LocalDate startDate, LocalDate endDate);

    Optional<TranslationExercise> findByIdAndUserId(Long id, Long userId);

    boolean existsByUserIdAndExerciseDateAndAutoDailyTrue(Long userId, LocalDate exerciseDate);

    long countByUserId(Long userId);
}
