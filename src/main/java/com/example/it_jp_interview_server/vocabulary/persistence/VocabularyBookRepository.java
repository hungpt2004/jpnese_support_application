package com.example.it_jp_interview_server.vocabulary.persistence;

import com.example.it_jp_interview_server.vocabulary.domain.VocabularyBook;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface VocabularyBookRepository extends JpaRepository<VocabularyBook, Long> {
    List<VocabularyBook> findAllByUserIdOrderByCreatedAtDesc(Long userId);

    List<VocabularyBook> findTop50ByIsPublicTrueOrderByCreatedAtDesc();

    List<VocabularyBook> findAllByIsPublicTrueOrderByCreatedAtDesc();

    List<VocabularyBook> findAllByUserIdAndIsPublicTrueOrderByCreatedAtDesc(Long userId);

    List<VocabularyBook> findAllByUserIdAndSourceBookIdIn(Long userId, Collection<Long> sourceBookIds);

    Optional<VocabularyBook> findByIdAndUserId(Long id, Long userId);

    Optional<VocabularyBook> findByUserIdAndNameIgnoreCase(Long userId, String name);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update VocabularyBook b set b.usageCount = coalesce(b.usageCount, 0) + 1 where b.id = :id")
    int incrementUsageCount(@Param("id") Long id);
}
