package com.example.it_jp_interview_server.kanji.persistence;

import com.example.it_jp_interview_server.kanji.domain.KanjiMastery;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface KanjiMasteryRepository extends JpaRepository<KanjiMastery, Long> {
    List<KanjiMastery> findAllByUserId(Long userId);

    List<KanjiMastery> findAllByUserIdAndStatus(Long userId, String status);

    Optional<KanjiMastery> findByUserIdAndKanji(Long userId, String kanji);

    long countByUserIdAndStatus(Long userId, String status);

    @Query("select m.userId, count(m) from KanjiMastery m where m.status = :status group by m.userId")
    List<Object[]> countAllUsersByStatus(@Param("status") String status);
}
