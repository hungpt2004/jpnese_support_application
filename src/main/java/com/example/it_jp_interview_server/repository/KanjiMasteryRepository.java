package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.KanjiMastery;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface KanjiMasteryRepository extends JpaRepository<KanjiMastery, Long> {
    List<KanjiMastery> findAllByUserId(Long userId);

    List<KanjiMastery> findAllByUserIdAndStatus(Long userId, String status);

    Optional<KanjiMastery> findByUserIdAndKanji(Long userId, String kanji);

    long countByUserIdAndStatus(Long userId, String status);
}
