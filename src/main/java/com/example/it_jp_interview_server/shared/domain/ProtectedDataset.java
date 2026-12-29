package com.example.it_jp_interview_server.shared.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "protected_datasets", indexes = {
        @Index(name = "idx_protected_dataset_cat", columnList = "category")
}, uniqueConstraints = {
        @UniqueConstraint(name = "uk_protected_dataset_key", columnNames = "dataset_key")
})
@Getter
@Setter
public class ProtectedDataset {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "dataset_key", nullable = false, length = 160)
    private String datasetKey;

    @Column(name = "category", nullable = false, length = 32)
    private String category;

    @Column(name = "content_type", nullable = false, length = 64)
    private String contentType;

    @Lob
    @Column(name = "content_text", nullable = false, columnDefinition = "LONGTEXT")
    private String contentText;

    @Column(name = "content_sha256", nullable = false, length = 64)
    private String contentSha256;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
