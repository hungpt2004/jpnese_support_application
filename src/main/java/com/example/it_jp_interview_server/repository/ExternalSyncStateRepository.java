package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.ExternalSyncState;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ExternalSyncStateRepository extends JpaRepository<ExternalSyncState, Long> {
    Optional<ExternalSyncState> findBySourceKey(String sourceKey);
}
