package com.example.it_jp_interview_server.vocabulary.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "vocabulary_books", indexes = {
        @Index(name = "idx_vbook_user_created", columnList = "user_id,created_at"),
        @Index(name = "idx_vbook_public_created", columnList = "is_public,created_at")
})
public class VocabularyBook {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(nullable = false, length = 500)
    private String description = "";

    @Column(nullable = false)
    private boolean isPublic;

    @Column(nullable = true)
    private Long usageCount = 0L;

    @Column(nullable = true)
    private Long sourceBookId;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    protected VocabularyBook() {
    }

    public VocabularyBook(Long userId, String name) {
        this.userId = userId;
        this.name = name;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getDescription() {
        return description;
    }

    public boolean isPublic() {
        return isPublic;
    }

    public long getUsageCount() {
        return usageCount == null ? 0L : Math.max(0L, usageCount);
    }

    public void setUsageCount(Long usageCount) {
        this.usageCount = usageCount == null ? 0L : Math.max(0L, usageCount);
    }

    public Long getSourceBookId() {
        return sourceBookId;
    }

    public void setSourceBookId(Long sourceBookId) {
        this.sourceBookId = sourceBookId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setPublic(boolean isPublic) {
        this.isPublic = isPublic;
    }

    public void setDescription(String description) {
        this.description = description;
    }
}
