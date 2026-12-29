package com.example.it_jp_interview_server.vocabulary.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;

@Entity
@Table(
        name = "flashcard_progress",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_fc_progress_user_book",
                columnNames = {"user_id", "book_key"}
        )
)
public class FlashcardProgress {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "book_key", nullable = false, length = 120)
    private String bookKey;

    @Column(name = "filter_mode", nullable = false, length = 30)
    private String filterMode = "all";

    @Column(name = "current_index", nullable = false)
    private int currentIndex = 0;

    @Column(name = "current_entry_id")
    private Long currentEntryId;

    @Column(name = "total_cards", nullable = false)
    private int totalCards = 0;

    @Lob
    @Column(name = "order_ids_json", columnDefinition = "TEXT")
    private String orderIdsJson;

    @Column(name = "completed", nullable = false)
    private boolean completed = false;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected FlashcardProgress() {
    }

    public FlashcardProgress(Long userId, String bookKey) {
        this.userId = userId;
        this.bookKey = bookKey;
        this.updatedAt = Instant.now();
    }

    public void updateState(
            String filterMode,
            int currentIndex,
            Long currentEntryId,
            int totalCards,
            String orderIdsJson,
            boolean completed
    ) {
        this.filterMode = (filterMode == null || filterMode.isBlank()) ? "all" : filterMode.trim();
        this.currentIndex = Math.max(0, currentIndex);
        this.currentEntryId = currentEntryId;
        this.totalCards = Math.max(0, totalCards);
        this.orderIdsJson = orderIdsJson;
        this.completed = completed;
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public String getBookKey() { return bookKey; }
    public void setBookKey(String bookKey) { this.bookKey = bookKey; }
    public String getFilterMode() { return filterMode; }
    public int getCurrentIndex() { return currentIndex; }
    public Long getCurrentEntryId() { return currentEntryId; }
    public int getTotalCards() { return totalCards; }
    public String getOrderIdsJson() { return orderIdsJson; }
    public boolean isCompleted() { return completed; }
    public Instant getUpdatedAt() { return updatedAt; }
}
