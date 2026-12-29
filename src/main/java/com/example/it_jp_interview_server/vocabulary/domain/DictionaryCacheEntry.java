package com.example.it_jp_interview_server.vocabulary.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;

@Entity
@Table(
        name = "dictionary_cache_entries",
        uniqueConstraints = @UniqueConstraint(name = "uk_dict_normalized_word", columnNames = "normalized_word"),
        indexes = {
                @Index(name = "idx_dict_expires_retry", columnList = "expires_at,next_retry_at")
        }
)
public class DictionaryCacheEntry {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "normalized_word", nullable = false, length = 120)
    private String normalizedWord;

    @Column(name = "source_url", length = 255)
    private String sourceUrl;

    @Column(nullable = false)
    private boolean found = false;

    @Column(length = 120)
    private String word;

    @Column(length = 200)
    private String reading;

    @Column(length = 1000)
    private String meaning;

    @Column(name = "definitions_json", length = 2000)
    private String definitionsJson;

    @Column(name = "parts_of_speech_json", length = 500)
    private String partsOfSpeechJson;

    @Column(name = "jlpt_json", length = 200)
    private String jlptJson;

    @Column(name = "common_word", nullable = false)
    private boolean commonWord = false;

    @Column(name = "ai_enriched", nullable = false)
    private boolean aiEnriched = false;

    @Column(name = "meaning_vi", length = 500)
    private String meaningVi;

    @Column(name = "han_viet", length = 200)
    private String hanViet;

    @Column(name = "example_ja", length = 400)
    private String exampleJa;

    @Column(name = "example_vi", length = 400)
    private String exampleVi;

    @Column(length = 255)
    private String etag;

    @Column(name = "last_modified", length = 128)
    private String lastModified;

    @Column(name = "content_hash", length = 64)
    private String contentHash;

    @Column(name = "fetched_at", nullable = false)
    private Instant fetchedAt = Instant.now();

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt = Instant.now();

    @Column(name = "retry_count", nullable = false)
    private int retryCount = 0;

    @Column(name = "next_retry_at")
    private Instant nextRetryAt;

    @Column(name = "last_error", length = 500)
    private String lastError;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected DictionaryCacheEntry() {
    }

    public DictionaryCacheEntry(String normalizedWord) {
        this.normalizedWord = normalizedWord;
    }

    public boolean isFresh(Instant now) {
        return expiresAt != null && now.isBefore(expiresAt);
    }

    public void markRefreshSucceeded(Instant now, Instant newExpiresAt, String newEtag, String newLastModified) {
        this.fetchedAt = now;
        this.expiresAt = newExpiresAt;
        if (newEtag != null && !newEtag.isBlank()) this.etag = trimTo(newEtag, 255);
        if (newLastModified != null && !newLastModified.isBlank()) this.lastModified = trimTo(newLastModified, 128);
        this.retryCount = 0;
        this.nextRetryAt = null;
        this.lastError = null;
        this.updatedAt = now;
    }

    public void markRefreshFailed(Instant now, String errorMessage) {
        this.retryCount = Math.min(8, this.retryCount + 1);
        long delayMinutes = Math.min(24L * 60L, 15L * (1L << Math.min(5, this.retryCount - 1)));
        this.nextRetryAt = now.plusSeconds(delayMinutes * 60L);
        this.lastError = trimTo(errorMessage, 500);
        this.updatedAt = now;
    }

    public void applyAiEnrichment(String meaningVi, String hanViet, String exampleJa, String exampleVi, Instant now) {
        this.meaningVi = trimTo(meaningVi, 500);
        this.hanViet = trimTo(hanViet, 200);
        this.exampleJa = trimTo(exampleJa, 400);
        this.exampleVi = trimTo(exampleVi, 400);
        this.aiEnriched = true;
        this.updatedAt = now;
    }

    private static String trimTo(String value, int max) {
        if (value == null) return "";
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }

    public Long getId() { return id; }
    public String getNormalizedWord() { return normalizedWord; }
    public String getSourceUrl() { return sourceUrl; }
    public void setSourceUrl(String sourceUrl) { this.sourceUrl = trimTo(sourceUrl, 255); }
    public boolean isFound() { return found; }
    public void setFound(boolean found) { this.found = found; }
    public String getWord() { return word; }
    public void setWord(String word) { this.word = trimTo(word, 120); }
    public String getReading() { return reading; }
    public void setReading(String reading) { this.reading = trimTo(reading, 200); }
    public String getMeaning() { return meaning; }
    public void setMeaning(String meaning) { this.meaning = trimTo(meaning, 1000); }
    public String getDefinitionsJson() { return definitionsJson; }
    public void setDefinitionsJson(String definitionsJson) { this.definitionsJson = trimTo(definitionsJson, 2000); }
    public String getPartsOfSpeechJson() { return partsOfSpeechJson; }
    public void setPartsOfSpeechJson(String partsOfSpeechJson) { this.partsOfSpeechJson = trimTo(partsOfSpeechJson, 500); }
    public String getJlptJson() { return jlptJson; }
    public void setJlptJson(String jlptJson) { this.jlptJson = trimTo(jlptJson, 200); }
    public boolean isCommonWord() { return commonWord; }
    public void setCommonWord(boolean commonWord) { this.commonWord = commonWord; }
    public boolean isAiEnriched() { return aiEnriched; }
    public void setAiEnriched(boolean aiEnriched) { this.aiEnriched = aiEnriched; }
    public String getMeaningVi() { return meaningVi; }
    public String getHanViet() { return hanViet; }
    public String getExampleJa() { return exampleJa; }
    public String getExampleVi() { return exampleVi; }
    public String getEtag() { return etag; }
    public String getLastModified() { return lastModified; }
    public String getContentHash() { return contentHash; }
    public void setContentHash(String contentHash) { this.contentHash = trimTo(contentHash, 64); }
    public Instant getFetchedAt() { return fetchedAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public int getRetryCount() { return retryCount; }
    public Instant getNextRetryAt() { return nextRetryAt; }
    public String getLastError() { return lastError; }
    public Instant getUpdatedAt() { return updatedAt; }
}
