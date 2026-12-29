package com.example.it_jp_interview_server.vocabulary.persistence;

import com.example.it_jp_interview_server.vocabulary.domain.FlashcardProgress;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FlashcardProgressRepository extends JpaRepository<FlashcardProgress, Long> {
    List<FlashcardProgress> findAllByUserIdOrderByUpdatedAtDesc(Long userId);

    Optional<FlashcardProgress> findByUserIdAndBookKeyIgnoreCase(Long userId, String bookKey);

    void deleteByUserIdAndBookKeyIgnoreCase(Long userId, String bookKey);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update FlashcardProgress p set p.bookKey = :newKey where p.userId = :userId and lower(p.bookKey) = lower(:oldKey)")
    int renameBookKey(@Param("userId") Long userId, @Param("oldKey") String oldKey, @Param("newKey") String newKey);
}
