package com.example.it_jp_interview_server.vocabulary.persistence;

import com.example.it_jp_interview_server.vocabulary.domain.ExternalSyncState;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExternalSyncStateRepository extends JpaRepository<ExternalSyncState, Long> {
    Optional<ExternalSyncState> findBySourceKey(String sourceKey);
}
