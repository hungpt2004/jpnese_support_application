package com.example.it_jp_interview_server.vocabulary.service;

import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.vocabulary.domain.DictionaryCacheEntry;
import com.example.it_jp_interview_server.vocabulary.domain.ExternalSyncState;
import com.example.it_jp_interview_server.vocabulary.persistence.DictionaryCacheEntryRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.ExternalSyncStateRepository;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.net.http.HttpResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Incremental, cached, deduplicated dictionary fetcher backed by Jisho.org + DB + L1 TTL cache.
 * - L1 in-memory TTL cache (15 min, bounded 500 entries)
 * - L2 MySQL table (dictionary_cache_entries) with unique normalized_word key (UPSERT, zero duplicates)
 * - HTTP Conditional Requests (If-None-Match / If-Modified-Since / 304 Not Modified)
 * - SHA-256 contentHash change detection (skips unchanged rows on refresh)
 * - Stale-while-error fallback + scheduled non-overlapping incremental refresh
 */
@Service
public class DictionarySyncService {
    public static final String SOURCE_KEY = "jisho-dictionary";
    private static final Logger log = LoggerFactory.getLogger(DictionarySyncService.class);
    private static final int L1_MAX_ENTRIES = 500;
    private static final long L1_TTL_MS = 15L * 60 * 1000;
    private static final Duration FOUND_DB_TTL = Duration.ofDays(14);
    private static final Duration NOT_FOUND_DB_TTL = Duration.ofHours(6);
    private static final int INCREMENTAL_REFRESH_BATCH_SIZE = 15;

    public record LookupResponse(Map<String, Object> payload, String etag, boolean fromCache) {
    }

    public record SyncReport(
            int totalRequests,
            int newRecords,
            int updatedRecords,
            int unchangedSkipped,
            int failedRequests,
            int cacheHits,
            long durationMs,
            double cacheHitRatePercent
    ) {
    }

    private record L1Entry(DictionaryCacheEntry snapshot, long expiresAtMs) {
    }

    private final DictionaryCacheEntryRepository cacheRepository;
    private final ExternalSyncStateRepository syncStateRepository;
    private final ExternalHttpFetchService httpFetchService;
    private final AiAnalysisService aiAnalysisService;
    private final ObjectMapper objectMapper;

    private final ConcurrentHashMap<String, L1Entry> l1Cache = new ConcurrentHashMap<>();
    private final AtomicBoolean refreshJobRunning = new AtomicBoolean(false);
    private volatile String jishoBaseUrl;
    private volatile String maziiBaseUrl = "https://mazii.net";
    private volatile boolean useMaziiPrimary = true;

    public DictionarySyncService(
            DictionaryCacheEntryRepository cacheRepository,
            ExternalSyncStateRepository syncStateRepository,
            ExternalHttpFetchService httpFetchService,
            AiAnalysisService aiAnalysisService,
            ObjectMapper objectMapper,
            String jishoBaseUrl
    ) {
        this(cacheRepository, syncStateRepository, httpFetchService, aiAnalysisService, objectMapper, jishoBaseUrl, "https://mazii.net");
    }

    @Autowired
    public DictionarySyncService(
            DictionaryCacheEntryRepository cacheRepository,
            ExternalSyncStateRepository syncStateRepository,
            ExternalHttpFetchService httpFetchService,
            AiAnalysisService aiAnalysisService,
            ObjectMapper objectMapper,
            @Value("${app.dictionary.jisho-base-url:https://jisho.org}") String jishoBaseUrl,
            @Value("${app.dictionary.mazii-base-url:https://mazii.net}") String maziiBaseUrl
    ) {
        this.cacheRepository = cacheRepository;
        this.syncStateRepository = syncStateRepository;
        this.httpFetchService = httpFetchService;
        this.aiAnalysisService = aiAnalysisService;
        this.objectMapper = objectMapper;
        this.jishoBaseUrl = normalizeBaseUrl(jishoBaseUrl);
        this.maziiBaseUrl = (maziiBaseUrl == null || maziiBaseUrl.isBlank()) ? "https://mazii.net" : maziiBaseUrl.trim().replaceAll("/+$", "");
        this.useMaziiPrimary = "https://jisho.org".equals(this.jishoBaseUrl);
    }

    public void setJishoBaseUrlForTesting(String baseUrl) {
        this.jishoBaseUrl = normalizeBaseUrl(baseUrl);
        this.useMaziiPrimary = "https://jisho.org".equals(this.jishoBaseUrl);
        l1Cache.clear();
    }

    public void setMaziiBaseUrlForTesting(String baseUrl) {
        this.maziiBaseUrl = (baseUrl == null || baseUrl.isBlank()) ? "https://mazii.net" : baseUrl.trim().replaceAll("/+$", "");
        this.useMaziiPrimary = true;
        l1Cache.clear();
    }

    public void clearMemoryCacheForTesting() {
        l1Cache.clear();
    }

    public static String normalizeWordKey(String rawWord) {
        if (rawWord == null) return "";
        String nfkc = Normalizer.normalize(rawWord, Normalizer.Form.NFKC).trim();
        return nfkc.replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    public LookupResponse lookup(String rawWord, boolean quick) throws Exception {
        String normalizedKey = normalizeWordKey(rawWord);
        if (normalizedKey.isBlank()) {
            throw new IllegalArgumentException("Từ cần tra cứu không hợp lệ.");
        }

        // 1. L1 in-memory TTL cache (0 DB, 0 HTTP)
        L1Entry l1 = l1Cache.get(normalizedKey);
        long nowMs = System.currentTimeMillis();
        if (l1 != null && nowMs < l1.expiresAtMs()) {
            DictionaryCacheEntry entry = l1.snapshot();
            if (isReadyForMode(entry, quick)) {
                httpFetchService.recordCacheHit(SOURCE_KEY);
                return toLookupResponse(entry, quick, true);
            }
        }

        // 2. Single-flight deduplication per normalized word + mode
        String flightKey = SOURCE_KEY + ":" + normalizedKey + ":" + (quick ? "q" : "f");
        return httpFetchService.coalesce(flightKey, () -> resolveFromDbOrFetch(rawWord.trim(), normalizedKey, quick));
    }

    private LookupResponse resolveFromDbOrFetch(String displayWord, String normalizedKey, boolean quick) throws Exception {
        Instant now = Instant.now();
        DictionaryCacheEntry existing = cacheRepository.findByNormalizedWord(normalizedKey).orElse(null);

        // L2 DB cache hit: fresh entry -> 0 external HTTP calls to Jisho
        if (existing != null && existing.isFresh(now)) {
            if (isReadyForMode(existing, quick)) {
                httpFetchService.recordCacheHit(SOURCE_KEY);
                putL1(normalizedKey, existing);
                return toLookupResponse(existing, quick, true);
            }
            // Entry already has fresh Jisho payload; only run AI Vietnamese enrichment once if needed
            if (!quick && existing.isFound() && !existing.isAiEnriched() && aiAnalysisService.isConfigured()) {
                enrichEntryInPlace(existing, now);
            }
            httpFetchService.recordCacheHit(SOURCE_KEY);
            putL1(normalizedKey, existing);
            return toLookupResponse(existing, quick, true);
        }

        // Cache miss or stale entry -> prefer Mazii Japanese-Vietnamese dictionary when enabled
        long startedAt = System.nanoTime();
        String encoded = URLEncoder.encode(displayWord, StandardCharsets.UTF_8);

        if (useMaziiPrimary) {
            try {
                DictionaryCacheEntry maziiSaved = tryFetchAndUpsertFromMazii(existing, displayWord, normalizedKey, encoded, now);
                if (maziiSaved != null) {
                    if (!quick && maziiSaved.isFound() && (maziiSaved.getMeaningVi() == null || maziiSaved.getMeaningVi().isBlank()) && aiAnalysisService.isConfigured()) {
                        enrichEntryInPlace(maziiSaved, now);
                    }
                    putL1(normalizedKey, maziiSaved);
                    return toLookupResponse(maziiSaved, quick, false);
                }
            } catch (Exception ex) {
                log.debug("Mazii lookup fallback to Jisho for '{}': {}", displayWord, ex.getMessage());
            }
        }

        String apiUrl = jishoBaseUrl + "/api/v1/search/words?keyword=" + encoded;
        String sourceUrl = "https://jisho.org/search/" + encoded;

        try {
            ExternalHttpFetchService.FetchResult fetch = httpFetchService.getWithRetry(
                    SOURCE_KEY,
                    apiUrl,
                    existing != null ? existing.getEtag() : null,
                    existing != null ? existing.getLastModified() : null,
                    Duration.ofSeconds(10),
                    3,
                    Map.of("Accept", "application/json")
            );

            if (fetch.notModified() && existing != null) {
                Instant nextExpiry = existing.isFound() ? now.plus(FOUND_DB_TTL) : now.plus(NOT_FOUND_DB_TTL);
                existing.markRefreshSucceeded(now, nextExpiry, fetch.etag(), fetch.lastModified());
                existing = cacheRepository.save(existing);
                httpFetchService.recordSyncOutcomes(SOURCE_KEY, 0, 0, 1);
                recordSyncState(true, normalizedKey, fetch.etag(), fetch.lastModified(),
                        fetch.attempts(), 0, 0, 1, 0, 1, fetch.durationMs(), null);
                if (!quick && existing.isFound() && !existing.isAiEnriched() && aiAnalysisService.isConfigured()) {
                    enrichEntryInPlace(existing, now);
                }
                putL1(normalizedKey, existing);
                return toLookupResponse(existing, quick, true);
            }

            if (fetch.statusCode() != 200 || fetch.body() == null) {
                return handleFetchFailure(existing, normalizedKey, quick, now,
                        "Jisho HTTP " + fetch.statusCode(), fetch.attempts(), fetch.durationMs());
            }

            DictionaryCacheEntry saved = upsertFromJishoPayload(
                    existing, displayWord, normalizedKey, sourceUrl, fetch, now
            );
            if (!quick && saved.isFound() && !saved.isAiEnriched() && aiAnalysisService.isConfigured()) {
                enrichEntryInPlace(saved, now);
            }
            putL1(normalizedKey, saved);
            return toLookupResponse(saved, quick, false);
        } catch (Exception ex) {
            long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000L;
            return handleFetchFailure(existing, normalizedKey, quick, now, ex.getMessage(), 1, elapsedMs);
        }
    }

    /**
     * Background incremental refresh job: runs hourly, non-overlapping, refreshes ONLY expired or
     * retry-due dictionary records using conditional HTTP headers and SHA-256 change detection.
     */
    @Scheduled(fixedDelay = 3_600_000L, initialDelay = 120_000L)
    public SyncReport refreshExpiredEntriesIncremental() {
        if (!refreshJobRunning.compareAndSet(false, true)) {
            log.debug("Skipping {} incremental refresh because another run is already in progress", SOURCE_KEY);
            return new SyncReport(0, 0, 0, 0, 0, 0, 0, 0.0);
        }
        long startedAt = System.nanoTime();
        int requests = 0;
        int newRecords = 0;
        int updatedRecords = 0;
        int unchangedSkipped = 0;
        int failedRequests = 0;
        int cacheHits = 0;
        String lastCursor = null;
        String lastError = null;
        String lastEtag = null;
        String lastMod = null;

        try {
            Instant now = Instant.now();
            List<DictionaryCacheEntry> due = cacheRepository.findDueForIncrementalRefresh(
                    now, PageRequest.of(0, INCREMENTAL_REFRESH_BATCH_SIZE));
            if (due.isEmpty()) {
                return new SyncReport(0, 0, 0, 0, 0, 0, 0, 100.0);
            }

            for (DictionaryCacheEntry entry : due) {
                lastCursor = entry.getNormalizedWord();
                String queryWord = (entry.getWord() != null && !entry.getWord().isBlank())
                        ? entry.getWord()
                        : entry.getNormalizedWord();
                String encoded = URLEncoder.encode(queryWord, StandardCharsets.UTF_8);

                if (useMaziiPrimary && entry.getSourceUrl() != null && entry.getSourceUrl().contains("mazii.net")) {
                    try {
                        String prevHash = entry.getContentHash();
                        DictionaryCacheEntry updated = tryFetchAndUpsertFromMazii(entry, queryWord, entry.getNormalizedWord(), encoded, now);
                        requests++;
                        if (updated != null) {
                            putL1(updated.getNormalizedWord(), updated);
                            if (prevHash != null && prevHash.equals(updated.getContentHash())) {
                                unchangedSkipped++;
                            } else {
                                updatedRecords++;
                            }
                            continue;
                        }
                    } catch (Exception ex) {
                        failedRequests++;
                        lastError = ex.getMessage();
                        entry.markRefreshFailed(now, lastError);
                        cacheRepository.save(entry);
                        continue;
                    }
                }

                String apiUrl = jishoBaseUrl + "/api/v1/search/words?keyword=" + encoded;
                String sourceUrl = "https://jisho.org/search/" + encoded;

                try {
                    ExternalHttpFetchService.FetchResult fetch = httpFetchService.getWithRetry(
                            SOURCE_KEY,
                            apiUrl,
                            entry.getEtag(),
                            entry.getLastModified(),
                            Duration.ofSeconds(10),
                            2,
                            Map.of("Accept", "application/json")
                    );
                    requests += fetch.attempts();
                    if (fetch.etag() != null && !fetch.etag().isBlank()) lastEtag = fetch.etag();
                    if (fetch.lastModified() != null && !fetch.lastModified().isBlank()) lastMod = fetch.lastModified();

                    if (fetch.notModified()) {
                        Instant nextExpiry = entry.isFound() ? now.plus(FOUND_DB_TTL) : now.plus(NOT_FOUND_DB_TTL);
                        entry.markRefreshSucceeded(now, nextExpiry, fetch.etag(), fetch.lastModified());
                        cacheRepository.save(entry);
                        putL1(entry.getNormalizedWord(), entry);
                        unchangedSkipped++;
                        cacheHits++;
                        continue;
                    }
                    if (fetch.statusCode() != 200 || fetch.body() == null) {
                        failedRequests++;
                        lastError = "HTTP " + fetch.statusCode();
                        entry.markRefreshFailed(now, lastError);
                        cacheRepository.save(entry);
                        continue;
                    }

                    String prevHash = entry.getContentHash();
                    DictionaryCacheEntry updated = upsertFromJishoPayload(
                            entry, queryWord, entry.getNormalizedWord(), sourceUrl, fetch, now);
                    putL1(updated.getNormalizedWord(), updated);
                    if (prevHash != null && prevHash.equals(updated.getContentHash())) {
                        unchangedSkipped++;
                    } else {
                        updatedRecords++;
                    }
                } catch (Exception ex) {
                    failedRequests++;
                    lastError = ex.getMessage();
                    entry.markRefreshFailed(now, lastError);
                    cacheRepository.save(entry);
                }
            }

            long durationMs = (System.nanoTime() - startedAt) / 1_000_000L;
            boolean cleanSuccess = failedRequests == 0;
            recordSyncState(cleanSuccess, lastCursor, lastEtag, lastMod,
                    requests, newRecords, updatedRecords, unchangedSkipped, failedRequests, cacheHits, durationMs, lastError);

            long totalOps = requests + cacheHits;
            double hitRate = totalOps == 0 ? 0.0 : Math.round((cacheHits * 1000.0) / totalOps) / 10.0;
            log.info("SYNC [{}] completed status={} requests={} new={} updated={} unchanged={} failed={} cacheHits={} hitRate={}% duration={}ms",
                    SOURCE_KEY, cleanSuccess ? "SUCCESS" : "PARTIAL",
                    requests, newRecords, updatedRecords, unchangedSkipped, failedRequests, cacheHits, hitRate, durationMs);
            return new SyncReport(requests, newRecords, updatedRecords, unchangedSkipped, failedRequests, cacheHits, durationMs, hitRate);
        } finally {
            refreshJobRunning.set(false);
        }
    }

    private LookupResponse handleFetchFailure(
            DictionaryCacheEntry existing,
            String normalizedKey,
            boolean quick,
            Instant now,
            String errorMsg,
            int attempts,
            long elapsedMs
    ) {
        recordSyncState(false, normalizedKey, null, null, attempts, 0, 0, 0, 1, 0, elapsedMs, errorMsg);
        if (existing != null) {
            existing.markRefreshFailed(now, errorMsg);
            cacheRepository.save(existing);
            putL1(normalizedKey, existing);
            log.warn("Serving stale cached dictionary entry for '{}' after upstream error: {}", normalizedKey, errorMsg);
            return toLookupResponse(existing, quick, true);
        }
        throw new IllegalStateException("Không thể kết nối từ điển Nhật. Vui lòng thử lại.");
    }

    private DictionaryCacheEntry upsertFromJishoPayload(
            DictionaryCacheEntry existing,
            String queryWord,
            String normalizedKey,
            String sourceUrl,
            ExternalHttpFetchService.FetchResult fetch,
            Instant now
    ) throws Exception {
        JsonNode data = objectMapper.readTree(fetch.body()).path("data");
        boolean found = data.isArray() && !data.isEmpty();

        String word = queryWord;
        String reading = "";
        String meaning = "";
        List<String> definitions = new ArrayList<>();
        List<String> partsOfSpeech = new ArrayList<>();
        List<String> jlpt = new ArrayList<>();
        boolean isCommon = false;

        if (found) {
            JsonNode first = bestDictionaryMatch(data, queryWord);
            JsonNode senses = first.path("senses");
            if (senses.isArray()) {
                for (JsonNode sense : senses) {
                    JsonNode glosses = sense.path("english_definitions");
                    if (glosses.isArray()) {
                        for (JsonNode gloss : glosses) {
                            if (gloss.isString() && definitions.size() < 12) definitions.add(gloss.asString());
                        }
                    }
                    JsonNode speech = sense.path("parts_of_speech");
                    if (speech.isArray()) {
                        for (JsonNode part : speech) {
                            if (part.isString() && !partsOfSpeech.contains(part.asString())) {
                                partsOfSpeech.add(part.asString());
                            }
                        }
                    }
                }
            }
            meaning = String.join("; ", definitions);
            reading = first.path("japanese").path(0).path("reading").asString("");
            word = first.path("japanese").path(0).path("word").asString(queryWord);
            if (first.path("jlpt").isArray()) {
                for (JsonNode tag : first.path("jlpt")) {
                    if (tag.isString()) jlpt.add(tag.asString());
                }
            }
            isCommon = first.path("is_common").asBoolean(false);
        }

        String defsJson = objectMapper.writeValueAsString(definitions);
        String posJson = objectMapper.writeValueAsString(partsOfSpeech);
        String jlptJson = objectMapper.writeValueAsString(jlpt);
        String newHash = sha256(found + "|" + word + "|" + reading + "|" + meaning + "|" + posJson + "|" + jlptJson + "|" + isCommon);
        Instant nextExpiry = found ? now.plus(FOUND_DB_TTL) : now.plus(NOT_FOUND_DB_TTL);

        boolean isNew = existing == null;
        DictionaryCacheEntry target = isNew ? new DictionaryCacheEntry(normalizedKey) : existing;
        boolean contentChanged = isNew || !newHash.equals(target.getContentHash());

        if (contentChanged) {
            target.setSourceUrl(sourceUrl);
            target.setFound(found);
            target.setWord(word);
            target.setReading(reading);
            target.setMeaning(meaning);
            target.setDefinitionsJson(defsJson);
            target.setPartsOfSpeechJson(posJson);
            target.setJlptJson(jlptJson);
            target.setCommonWord(isCommon);
            target.setContentHash(newHash);
            if (!isNew) {
                // Reset AI enrichment only if upstream meaning genuinely changed
                target.setAiEnriched(false);
            }
        }
        target.markRefreshSucceeded(now, nextExpiry, fetch.etag(), fetch.lastModified());

        DictionaryCacheEntry saved;
        try {
            saved = cacheRepository.save(target);
        } catch (DataIntegrityViolationException raceEx) {
            // Concurrent insert race -> reload & update cleanly (idempotent UPSERT)
            DictionaryCacheEntry raced = cacheRepository.findByNormalizedWord(normalizedKey).orElseThrow(() -> raceEx);
            raced.setSourceUrl(sourceUrl);
            raced.setFound(found);
            raced.setWord(word);
            raced.setReading(reading);
            raced.setMeaning(meaning);
            raced.setDefinitionsJson(defsJson);
            raced.setPartsOfSpeechJson(posJson);
            raced.setJlptJson(jlptJson);
            raced.setCommonWord(isCommon);
            raced.setContentHash(newHash);
            raced.markRefreshSucceeded(now, nextExpiry, fetch.etag(), fetch.lastModified());
            saved = cacheRepository.save(raced);
        }

        int added = isNew ? 1 : 0;
        int updated = (!isNew && contentChanged) ? 1 : 0;
        int unchanged = (!isNew && !contentChanged) ? 1 : 0;
        httpFetchService.recordSyncOutcomes(SOURCE_KEY, added, updated, unchanged);
        recordSyncState(true, normalizedKey, fetch.etag(), fetch.lastModified(),
                fetch.attempts(), added, updated, unchanged, 0, 0, fetch.durationMs(), null);
        return saved;
    }

    private void enrichEntryInPlace(DictionaryCacheEntry entry, Instant now) {
        try {
            Map<String, String> enriched = aiAnalysisService.enrichDictionary(
                    entry.getWord(), entry.getReading(), entry.getMeaning());
            entry.applyAiEnrichment(
                    enriched.getOrDefault("meaningVi", ""),
                    enriched.getOrDefault("hanViet", "—"),
                    enriched.getOrDefault("exampleJa", ""),
                    enriched.getOrDefault("exampleVi", ""),
                    now
            );
            cacheRepository.save(entry);
            httpFetchService.recordSyncOutcomes(SOURCE_KEY, 0, 1, 0);
        } catch (Exception ex) {
            log.warn("AI dictionary enrichment failed for '{}': {}", entry.getNormalizedWord(), ex.getMessage());
        }
    }

    private boolean isReadyForMode(DictionaryCacheEntry entry, boolean quick) {
        if (!entry.isFound()) return true;
        if (quick) return true;
        return entry.isAiEnriched() || !aiAnalysisService.isConfigured();
    }

    private void putL1(String key, DictionaryCacheEntry entry) {
        if (l1Cache.size() >= L1_MAX_ENTRIES) {
            long now = System.currentTimeMillis();
            l1Cache.entrySet().removeIf(e -> now >= e.getValue().expiresAtMs());
            if (l1Cache.size() >= L1_MAX_ENTRIES) {
                l1Cache.clear();
            }
        }
        l1Cache.put(key, new L1Entry(entry, System.currentTimeMillis() + L1_TTL_MS));
    }

    private LookupResponse toLookupResponse(DictionaryCacheEntry entry, boolean quick, boolean fromCache) {
        if (!entry.isFound()) {
            Map<String, Object> notFound = new LinkedHashMap<>();
            notFound.put("found", false);
            notFound.put("message", "Chưa tìm thấy từ này trong từ điển.");
            notFound.put("cached", fromCache);
            String etag = "W/\"dict-nf-" + (entry.getContentHash() == null ? "0" : entry.getContentHash().substring(0, 12)) + "\"";
            return new LookupResponse(notFound, etag, fromCache);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("found", true);
        result.put("word", entry.getWord());
        result.put("reading", entry.getReading() == null ? "" : entry.getReading());
        result.put("meaning", entry.getMeaning() == null ? "" : entry.getMeaning());
        result.put("definitions", readStringList(entry.getDefinitionsJson()));
        result.put("partsOfSpeech", readStringList(entry.getPartsOfSpeechJson()));
        result.put("jlpt", readStringList(entry.getJlptJson()));
        result.put("isCommon", entry.isCommonWord());
        boolean isMazii = entry.getSourceUrl() != null && entry.getSourceUrl().contains("mazii.net");
        result.put("source", isMazii ? "Mazii (Từ điển Nhật - Việt)" : "Jisho.org / JMdict");
        result.put("sourceUrl", entry.getSourceUrl() == null ? "" : entry.getSourceUrl());
        result.put("attribution", isMazii
                ? "Từ điển Nhật - Việt Mazii (nghĩa tiếng Việt, Hán Việt & ví dụ)."
                : "Từ điển Jisho sử dụng dữ liệu JMdict (Electronic Dictionary Research and Development Group).");
        result.put("cached", fromCache);

        if (entry.isAiEnriched()) {
            result.put("meaningVi", entry.getMeaningVi() == null ? "" : entry.getMeaningVi());
            result.put("hanViet", entry.getHanViet() == null ? "—" : entry.getHanViet());
            result.put("exampleJa", entry.getExampleJa() == null ? "" : entry.getExampleJa());
            result.put("exampleVi", entry.getExampleVi() == null ? "" : entry.getExampleVi());
        } else if (!quick && aiAnalysisService.isConfigured()) {
            result.put("translationNote", "Chưa dịch được sang tiếng Việt; nghĩa tiếng Anh vẫn được hiển thị.");
        } else if (!quick) {
            result.put("translationNote", "Thiết lập AI_API_KEY để xem nghĩa tiếng Việt, âm Hán Việt và câu ví dụ.");
        }

        String hashPart = entry.getContentHash() == null ? "0" : entry.getContentHash().substring(0, Math.min(16, entry.getContentHash().length()));
        String etag = "W/\"dict-" + hashPart + "-" + (entry.isAiEnriched() ? "ai" : "raw") + "\"";
        return new LookupResponse(result, etag, fromCache);
    }

    private List<String> readStringList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            JsonNode arr = objectMapper.readTree(json);
            if (!arr.isArray()) return List.of();
            List<String> out = new ArrayList<>();
            for (JsonNode n : arr) {
                if (n.isString()) out.add(n.asString());
            }
            return out;
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private void recordSyncState(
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
        try {
            ExternalSyncState state = syncStateRepository.findBySourceKey(SOURCE_KEY)
                    .orElseGet(() -> new ExternalSyncState(SOURCE_KEY));
            state.recordRun(markSynced, cursor, etag, lastModified, requests, added, updated, unchanged, failed, hits, durationMs, error);
            syncStateRepository.save(state);
        } catch (Exception ex) {
            log.debug("Could not persist sync state for {}: {}", SOURCE_KEY, ex.getMessage());
        }
    }

    private DictionaryCacheEntry tryFetchAndUpsertFromMazii(
            DictionaryCacheEntry existing,
            String queryWord,
            String normalizedKey,
            String encodedQuery,
            Instant now
    ) throws Exception {
        String apiUrl = maziiBaseUrl + "/api/search";
        String reqBody = objectMapper.writeValueAsString(Map.of(
                "dict", "javi",
                "type", "word",
                "query", queryWord,
                "limit", 5,
                "page", 1
        ));
        long startedAt = System.nanoTime();
        HttpResponse<String> response = httpFetchService.postJsonWithRetry(
                "mazii-dictionary",
                apiUrl,
                reqBody,
                Duration.ofSeconds(10),
                2,
                Map.of(
                        "Accept", "application/json, text/plain, */*",
                        "Origin", "https://mazii.net",
                        "Referer", "https://mazii.net/"
                )
        );
        long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000L;
        if (response == null || response.statusCode() != 200 || response.body() == null) {
            return null;
        }
        JsonNode root = objectMapper.readTree(response.body());
        JsonNode data = root.path("data");
        if (!root.path("found").asBoolean(false) || !data.isArray() || data.isEmpty()) {
            return null;
        }

        JsonNode best = bestMaziiMatch(data, queryWord);
        String word = best.path("word").asString(queryWord).trim();
        if (word.isEmpty()) word = queryWord;

        String reading = best.path("phonetic").asString("").trim();
        if (reading.isEmpty() && best.path("pronunciation").isArray() && !best.path("pronunciation").isEmpty()) {
            reading = best.path("pronunciation").get(0).path("kana").asString("").trim();
        }
        String hanViet = best.path("han").asString("").trim();

        List<String> viDefinitions = new ArrayList<>();
        List<String> partsOfSpeech = new ArrayList<>();
        String exampleJa = "";
        String exampleVi = "";

        JsonNode means = best.path("means");
        if (means.isArray()) {
            for (JsonNode m : means) {
                String meanText = m.path("mean").asString("").trim();
                if (!meanText.isEmpty() && viDefinitions.size() < 12 && !viDefinitions.contains(meanText)) {
                    viDefinitions.add(meanText);
                }
                String kindRaw = m.path("kind").asString("").trim();
                if (!kindRaw.isEmpty()) {
                    for (String k : kindRaw.split("[,;/]+")) {
                        String mappedPos = mapMaziiKindToVi(k.trim());
                        if (!mappedPos.isEmpty() && !partsOfSpeech.contains(mappedPos)) {
                            partsOfSpeech.add(mappedPos);
                        }
                    }
                }
                if (exampleJa.isEmpty() && m.path("examples").isArray() && !m.path("examples").isEmpty()) {
                    JsonNode ex = m.path("examples").get(0);
                    exampleJa = ex.path("content").asString("").trim();
                    exampleVi = ex.path("mean").asString("").trim();
                }
            }
        }
        String shortMean = best.path("short_mean").asString("").trim();
        if (viDefinitions.isEmpty() && !shortMean.isEmpty()) {
            viDefinitions.add(shortMean);
        }
        String meaningVi = !viDefinitions.isEmpty() ? String.join("; ", viDefinitions) : shortMean;
        if (meaningVi.isBlank()) {
            return null;
        }

        List<String> jlpt = new ArrayList<>();
        if (best.path("level").isArray()) {
            for (JsonNode lv : best.path("level")) {
                if (lv.isString() && !lv.asString().isBlank()) jlpt.add(lv.asString().trim());
            }
        }

        String sourceUrl = "https://mazii.net/vi-VN/search/word/javi/" + encodedQuery;
        String defsJson = objectMapper.writeValueAsString(viDefinitions);
        String posJson = objectMapper.writeValueAsString(partsOfSpeech);
        String jlptJson = objectMapper.writeValueAsString(jlpt);
        String newHash = sha256("mazii|" + word + "|" + reading + "|" + meaningVi + "|" + hanViet + "|" + posJson + "|" + jlptJson);
        Instant nextExpiry = now.plus(FOUND_DB_TTL);

        boolean isNew = existing == null;
        DictionaryCacheEntry target = isNew ? new DictionaryCacheEntry(normalizedKey) : existing;
        target.setSourceUrl(sourceUrl);
        target.setFound(true);
        target.setWord(word);
        target.setReading(reading);
        target.setMeaning(meaningVi);
        target.setDefinitionsJson(defsJson);
        target.setPartsOfSpeechJson(posJson);
        target.setJlptJson(jlptJson);
        target.setCommonWord(!jlpt.isEmpty());
        target.setContentHash(newHash);
        target.applyAiEnrichment(
                meaningVi.length() > 490 ? meaningVi.substring(0, 490) : meaningVi,
                hanViet.isEmpty() ? "—" : hanViet,
                exampleJa.length() > 390 ? exampleJa.substring(0, 390) : exampleJa,
                exampleVi.length() > 390 ? exampleVi.substring(0, 390) : exampleVi,
                now
        );
        target.markRefreshSucceeded(now, nextExpiry, "", "");

        DictionaryCacheEntry saved;
        try {
            saved = cacheRepository.save(target);
        } catch (DataIntegrityViolationException raceEx) {
            DictionaryCacheEntry raced = cacheRepository.findByNormalizedWord(normalizedKey).orElseThrow(() -> raceEx);
            raced.setSourceUrl(sourceUrl);
            raced.setFound(true);
            raced.setWord(word);
            raced.setReading(reading);
            raced.setMeaning(meaningVi);
            raced.setDefinitionsJson(defsJson);
            raced.setPartsOfSpeechJson(posJson);
            raced.setJlptJson(jlptJson);
            raced.setCommonWord(!jlpt.isEmpty());
            raced.setContentHash(newHash);
            raced.applyAiEnrichment(
                    meaningVi.length() > 490 ? meaningVi.substring(0, 490) : meaningVi,
                    hanViet.isEmpty() ? "—" : hanViet,
                    exampleJa.length() > 390 ? exampleJa.substring(0, 390) : exampleJa,
                    exampleVi.length() > 390 ? exampleVi.substring(0, 390) : exampleVi,
                    now
            );
            raced.markRefreshSucceeded(now, nextExpiry, "", "");
            saved = cacheRepository.save(raced);
        }

        httpFetchService.recordSyncOutcomes(SOURCE_KEY, isNew ? 1 : 0, isNew ? 0 : 1, 0);
        recordSyncState(true, normalizedKey, "", "", 1, isNew ? 1 : 0, isNew ? 0 : 1, 0, 0, 0, elapsedMs, null);
        return saved;
    }

    private static JsonNode bestMaziiMatch(JsonNode entries, String query) {
        for (JsonNode item : entries) {
            String w = item.path("word").asString("").trim();
            String p = item.path("phonetic").asString("").trim();
            if (query.equals(w) || query.equals(p)) {
                return item;
            }
        }
        return entries.get(0);
    }

    private static String mapMaziiKindToVi(String tag) {
        if (tag == null || tag.isBlank()) return "";
        return switch (tag.toLowerCase(Locale.ROOT)) {
            case "n" -> "Danh từ";
            case "vs" -> "Danh động từ (する)";
            case "vi" -> "Tự động từ";
            case "vt" -> "Tha động từ";
            case "v1" -> "Động từ nhóm II";
            case "v5", "v5u", "v5k", "v5s", "v5t", "v5n", "v5m", "v5r", "v5g", "v5b" -> "Động từ nhóm I";
            case "adj-i" -> "Tính từ -i";
            case "adj-na" -> "Tính từ -na";
            case "adj-no" -> "Tính từ の";
            case "adv" -> "Phó từ";
            case "exp" -> "Cụm từ / Thành ngữ";
            case "conj" -> "Liên từ";
            case "prt" -> "Trợ từ";
            default -> tag;
        };
    }

    private static JsonNode bestDictionaryMatch(JsonNode entries, String query) {
        for (JsonNode entry : entries) {
            JsonNode spellings = entry.path("japanese");
            if (!spellings.isArray()) continue;
            for (JsonNode spelling : spellings) {
                if (query.equals(spelling.path("word").asString(""))
                        || query.equals(spelling.path("reading").asString(""))) {
                    return entry;
                }
            }
        }
        return entries.get(0);
    }

    private static String normalizeBaseUrl(String raw) {
        if (raw == null || raw.isBlank()) return "https://jisho.org";
        return raw.trim().replaceAll("/+$", "");
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
