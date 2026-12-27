package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.ProtectedDataset;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ProtectedDatasetRepository extends JpaRepository<ProtectedDataset, Long> {
    Optional<ProtectedDataset> findByDatasetKey(String datasetKey);

    List<ProtectedDataset> findByCategoryOrderByDatasetKeyAsc(String category);
}
