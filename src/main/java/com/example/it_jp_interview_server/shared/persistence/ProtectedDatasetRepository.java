package com.example.it_jp_interview_server.shared.persistence;

import com.example.it_jp_interview_server.shared.domain.ProtectedDataset;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProtectedDatasetRepository extends JpaRepository<ProtectedDataset, Long> {
    Optional<ProtectedDataset> findByDatasetKey(String datasetKey);

    List<ProtectedDataset> findByCategoryOrderByDatasetKeyAsc(String category);
}
