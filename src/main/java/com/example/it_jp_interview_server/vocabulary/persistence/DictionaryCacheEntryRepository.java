package com.example.it_jp_interview_server.vocabulary.persistence;

import com.example.it_jp_interview_server.vocabulary.domain.DictionaryCacheEntry;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DictionaryCacheEntryRepository extends JpaRepository<DictionaryCacheEntry, Long> {
    Optional<DictionaryCacheEntry> findByNormalizedWord(String normalizedWord);

    @Query("""
            select e from DictionaryCacheEntry e
            where e.expiresAt <= :now
               or (e.nextRetryAt is not null and e.nextRetryAt <= :now)
            order by e.expiresAt asc, e.id asc
            """)
    List<DictionaryCacheEntry> findDueForIncrementalRefresh(@Param("now") Instant now, Pageable pageable);
}
