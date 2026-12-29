package com.example.it_jp_interview_server.vocabulary.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;

@Entity
@Table(
        name = "external_sync_states",
        uniqueConstraints = @UniqueConstraint(name = "uk_ext_sync_source_key", columnNames = "source_key")
)
public class ExternalSyncState {
    public static final String STATUS_IDLE = "IDLE";
    public static final String STATUS_SUCCESS = "SUCCESS";
    public static final String STATUS_PARTIAL = "PARTIAL";
    public static final String STATUS_FAILED = "FAILED";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "source_key", nullable = false, length = 100)
    private String sourceKey;

    @Column(name = "last_synced_at")
    private Instant lastSyncedAt;

    @Column(name = "last_cursor", length = 255)
    private String lastCursor;

    @Column(name = "etag", length = 255)
    private String etag;

    @Column(name = "last_modified", length = 128)
    private String lastModified;

    @Column(name = "last_status", nullable = false, length = 32)
    private String lastStatus = STATUS_IDLE;

    @Column(name = "last_error", length = 500)
    private String lastError;

    @Column(name = "total_requests", nullable = false)
    private long totalRequests = 0;

    @Column(name = "new_records", nullable = false)
    private long newRecords = 0;

    @Column(name = "updated_records", nullable = false)
    private long updatedRecords = 0;

    @Column(name = "unchanged_records", nullable = false)
    private long unchangedRecords = 0;

    @Column(name = "failed_requests", nullable = false)
    private long failedRequests = 0;

    @Column(name = "cache_hits", nullable = false)
    private long cacheHits = 0;

    @Column(name = "last_duration_ms", nullable = false)
    private long lastDurationMs = 0;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected ExternalSyncState() {
    }

    public ExternalSyncState(String sourceKey) {
        this.sourceKey = sourceKey;
    }

    /**
     * Records a sync run. Crucially, {@code lastSyncedAt} is ONLY advanced when
     * {@code markSynced == true} (no failures), preserving incremental watermarks on error.
     */
    public void recordRun(
            boolean markSynced,
            String cursor,
            String etag,
            String lastModified,
            long requests,
            long added,
            long updated,
            long unchanged,
            long failed,
            long hits,
            long durationMs,
            String error
    ) {
        Instant now = Instant.now();
        if (markSynced && failed == 0) {
            this.lastSyncedAt = now;
            this.lastStatus = STATUS_SUCCESS;
            this.lastError = null;
        } else if (failed > 0 && (added > 0 || updated > 0 || unchanged > 0 || hits > 0)) {
            this.lastStatus = STATUS_PARTIAL;
            this.lastError = trimTo(error, 500);
        } else if (failed > 0) {
            this.lastStatus = STATUS_FAILED;
            this.lastError = trimTo(error, 500);
        } else {
            this.lastStatus = STATUS_SUCCESS;
            this.lastError = null;
        }
        if (cursor != null && !cursor.isBlank()) {
            this.lastCursor = trimTo(cursor, 255);
        }
        if (etag != null && !etag.isBlank()) {
            this.etag = trimTo(etag, 255);
        }
        if (lastModified != null && !lastModified.isBlank()) {
            this.lastModified = trimTo(lastModified, 128);
        }
        this.totalRequests += Math.max(0, requests);
        this.newRecords += Math.max(0, added);
        this.updatedRecords += Math.max(0, updated);
        this.unchangedRecords += Math.max(0, unchanged);
        this.failedRequests += Math.max(0, failed);
        this.cacheHits += Math.max(0, hits);
        this.lastDurationMs = Math.max(0, durationMs);
        this.updatedAt = now;
    }

    private static String trimTo(String value, int max) {
        if (value == null) return null;
        String t = value.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    public Long getId() { return id; }
    public String getSourceKey() { return sourceKey; }
    public Instant getLastSyncedAt() { return lastSyncedAt; }
    public String getLastCursor() { return lastCursor; }
    public String getEtag() { return etag; }
    public String getLastModified() { return lastModified; }
    public String getLastStatus() { return lastStatus; }
    public String getLastError() { return lastError; }
    public long getTotalRequests() { return totalRequests; }
    public long getNewRecords() { return newRecords; }
    public long getUpdatedRecords() { return updatedRecords; }
    public long getUnchangedRecords() { return unchangedRecords; }
    public long getFailedRequests() { return failedRequests; }
    public long getCacheHits() { return cacheHits; }
    public long getLastDurationMs() { return lastDurationMs; }
    public Instant getUpdatedAt() { return updatedAt; }
}
