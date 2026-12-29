package com.example.it_jp_interview_server.vocabulary.persistence;

import com.example.it_jp_interview_server.vocabulary.domain.VocabularyEntry;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface VocabularyEntryRepository extends JpaRepository<VocabularyEntry, Long> {
    List<VocabularyEntry> findAllByUserIdOrderByCreatedAtDesc(Long userId);

    List<VocabularyEntry> findTop20ByUserIdAndJapaneseContainingOrderByCreatedAtDesc(Long userId, String fragment);

    List<VocabularyEntry> findAllByUserIdAndSetNameOrderByCreatedAtDesc(Long userId, String setName);

    List<VocabularyEntry> findAllByUserIdAndSetNameIgnoreCaseOrderByCreatedAtDesc(Long userId, String setName);

    Optional<VocabularyEntry> findByIdAndUserId(Long id, Long userId);

    boolean existsByUserIdAndJapaneseIgnoreCase(Long userId, String japanese);

    boolean existsByUserIdAndJapaneseIgnoreCaseAndIdNot(Long userId, String japanese, Long id);

    boolean existsByUserIdAndSetNameIgnoreCaseAndJapaneseIgnoreCase(Long userId, String setName, String japanese);

    boolean existsByUserIdAndSetNameIgnoreCaseAndJapaneseIgnoreCaseAndIdNot(Long userId, String setName, String japanese, Long id);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update VocabularyEntry entry set entry.setName = :newName where entry.userId = :userId and lower(entry.setName) = lower(:oldName)")
    int renameSetEntries(@Param("userId") Long userId, @Param("oldName") String oldName, @Param("newName") String newName);

    long countByUserId(Long userId);

    long countByUserIdAndMasteryStatus(Long userId, String masteryStatus);

    long countByUserIdAndSetName(Long userId, String setName);

    long countByUserIdAndSetNameIgnoreCase(Long userId, String setName);

    long deleteByUserIdAndSetNameIgnoreCase(Long userId, String setName);

    @Query("select distinct entry.setName from VocabularyEntry entry where entry.userId = :userId")
    Set<String> findDistinctSetNamesByUserId(@Param("userId") Long userId);

    @Query("select lower(trim(entry.japanese)) from VocabularyEntry entry where entry.userId = :userId")
    Set<String> findNormalizedJapaneseByUserId(@Param("userId") Long userId);

    @Query("select lower(trim(entry.japanese)) from VocabularyEntry entry where entry.userId = :userId and lower(trim(entry.setName)) = lower(trim(:setName))")
    Set<String> findNormalizedJapaneseByUserIdAndSetName(@Param("userId") Long userId, @Param("setName") String setName);

    @Query("select entry.setName, entry.masteryStatus, count(entry) from VocabularyEntry entry " +
            "where entry.userId = :userId group by entry.setName, entry.masteryStatus")
    List<Object[]> countMasteryByUserId(@Param("userId") Long userId);

    @Query("select entry.userId, entry.setName, count(entry) from VocabularyEntry entry " +
            "where entry.userId in :userIds group by entry.userId, entry.setName")
    List<Object[]> countGroupedByUserIdsAndSetName(@Param("userIds") java.util.Collection<Long> userIds);

    @Query("select entry.userId, count(entry) from VocabularyEntry entry " +
            "where entry.masteryStatus = :status group by entry.userId")
    List<Object[]> countAllUsersByMasteryStatus(@Param("status") String status);
}
