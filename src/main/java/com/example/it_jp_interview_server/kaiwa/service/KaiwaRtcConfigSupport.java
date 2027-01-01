package com.example.it_jp_interview_server.kaiwa.service;

import com.example.it_jp_interview_server.vocabulary.domain.ExternalSyncState;
import com.example.it_jp_interview_server.vocabulary.persistence.ExternalSyncStateRepository;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Resolves STUN/TURN WebRTC configuration with cached, ETag/cooldown-protected
 * dynamic TURN credential fetching.
 */
final class KaiwaRtcConfigSupport {
    private static final String TURN_SOURCE_KEY = "metered-turn-ice";

    private final tools.jackson.databind.ObjectMapper rtcObjectMapper = new tools.jackson.databind.ObjectMapper();
    private final String stunUrlsRaw;
    private final String turnUrl;
    private final String turnUsername;
    private final String turnCredential;
    private final String turnCredentialsUrl;
    private final String sfuMode;
    private final String sfuUrl;
    private final int maxP2pPeers;
    private final ExternalHttpFetchService httpFetchService;
    private final ExternalSyncStateRepository syncStateRepository;

    private volatile List<Map<String, Object>> cachedDynamicIceServers = List.of();
    private volatile long cachedDynamicIceExpiresAtMs = 0L;
    private volatile long dynamicIceFailureCooldownUntilMs = 0L;
    private volatile String cachedDynamicIceEtag = "";
    private volatile String cachedDynamicIceLastModified = "";

    KaiwaRtcConfigSupport(
            ExternalHttpFetchService httpFetchService,
            ExternalSyncStateRepository syncStateRepository,
            String stunUrlsRaw,
            String turnUrl,
            String turnUsername,
            String turnCredential,
            String turnCredentialsUrl,
            String sfuMode,
            String sfuUrl,
            int maxP2pPeers
    ) {
        this.httpFetchService = httpFetchService;
        this.syncStateRepository = syncStateRepository;
        this.stunUrlsRaw = stunUrlsRaw == null ? "" : stunUrlsRaw.trim();
        this.turnUrl = turnUrl == null ? "" : turnUrl.trim();
        this.turnUsername = turnUsername == null ? "" : turnUsername.trim();
        this.turnCredential = turnCredential == null ? "" : turnCredential.trim();
        this.turnCredentialsUrl = turnCredentialsUrl == null ? "" : turnCredentialsUrl.trim();
        this.sfuMode = sfuMode == null || sfuMode.isBlank() ? "auto" : sfuMode.trim().toLowerCase(Locale.ROOT);
        this.sfuUrl = sfuUrl == null ? "" : sfuUrl.trim();
        this.maxP2pPeers = Math.max(2, Math.min(8, maxP2pPeers));
    }

    boolean isTurnConfigured() {
        return !turnUrl.isBlank() || !turnCredentialsUrl.isBlank() || !cachedDynamicIceServers.isEmpty();
    }

    Map<String, Object> rtcConfig() {
        List<Map<String, Object>> iceServers = new ArrayList<>();
        List<String> stunList = new ArrayList<>();
        if (!stunUrlsRaw.isBlank()) {
            for (String item : stunUrlsRaw.split(",")) {
                String trimmed = item.trim();
                if (!trimmed.isBlank()) stunList.add(trimmed);
            }
        }
        if (stunList.isEmpty()) {
            stunList.add("stun:stun.l.google.com:19302");
            stunList.add("stun:stun1.l.google.com:19302");
        }
        iceServers.add(Map.of("urls", stunList));

        boolean turnConfigured = false;
        if (!turnCredentialsUrl.isBlank()) {
            List<Map<String, Object>> dynamicServers = fetchDynamicIceServers();
            if (!dynamicServers.isEmpty()) {
                iceServers.addAll(dynamicServers);
                turnConfigured = dynamicServers.stream().anyMatch(entry -> {
                    String txt = String.valueOf(entry.get("urls")).toLowerCase(Locale.ROOT);
                    return txt.contains("turn:") || txt.contains("turns:");
                });
            }
        }

        if (!turnUrl.isBlank()) {
            List<String> turnUrls = new ArrayList<>();
            for (String item : turnUrl.split(",")) {
                String trimmed = item.trim();
                if (!trimmed.isBlank()) turnUrls.add(trimmed);
            }
            if (!turnUrls.isEmpty()) {
                Map<String, Object> turnEntry = new LinkedHashMap<>();
                turnEntry.put("urls", turnUrls.size() == 1 ? turnUrls.get(0) : turnUrls);
                if (!turnUsername.isBlank()) turnEntry.put("username", turnUsername);
                if (!turnCredential.isBlank()) turnEntry.put("credential", turnCredential);
                iceServers.add(turnEntry);
                turnConfigured = true;
            }
        }

        Map<String, Object> config = new LinkedHashMap<>();
        config.put("iceServers", iceServers);
        config.put("iceCandidatePoolSize", 6);
        config.put("turnConfigured", turnConfigured);
        config.put("sfuMode", sfuMode);
        config.put("sfuConfigured", !sfuUrl.isBlank());
        config.put("sfuUrl", sfuUrl);
        config.put("maxP2pPeers", maxP2pPeers);
        config.put("adaptiveProfiles", Map.of(
                "duo", Map.of("width", 1280, "height", 720, "fps", 30, "maxVideoKbps", 1200, "maxAudioKbps", 48),
                "smallGroup", Map.of("width", 640, "height", 480, "fps", 24, "maxVideoKbps", 500, "maxAudioKbps", 36),
                "largeGroup", Map.of("width", 480, "height", 360, "fps", 15, "maxVideoKbps", 250, "maxAudioKbps", 28),
                "saver", Map.of("width", 480, "height", 270, "fps", 15, "maxVideoKbps", 220, "maxAudioKbps", 24)
        ));
        return config;
    }

    private List<Map<String, Object>> fetchDynamicIceServers() {
        long now = System.currentTimeMillis();
        if (now < cachedDynamicIceExpiresAtMs && !cachedDynamicIceServers.isEmpty()) {
            httpFetchService.recordCacheHit(TURN_SOURCE_KEY);
            return cachedDynamicIceServers;
        }
        if (now < dynamicIceFailureCooldownUntilMs) {
            return cachedDynamicIceServers;
        }
        try {
            return httpFetchService.coalesce(TURN_SOURCE_KEY, () -> {
                long innerNow = System.currentTimeMillis();
                if (innerNow < cachedDynamicIceExpiresAtMs && !cachedDynamicIceServers.isEmpty()) {
                    httpFetchService.recordCacheHit(TURN_SOURCE_KEY);
                    return cachedDynamicIceServers;
                }
                ExternalHttpFetchService.FetchResult res = httpFetchService.getWithRetry(
                        TURN_SOURCE_KEY,
                        turnCredentialsUrl,
                        cachedDynamicIceEtag,
                        cachedDynamicIceLastModified,
                        Duration.ofSeconds(5),
                        2,
                        Map.of("Accept", "application/json")
                );
                if (res.notModified() && !cachedDynamicIceServers.isEmpty()) {
                    cachedDynamicIceExpiresAtMs = innerNow + 5 * 60_000L;
                    recordTurnSyncState(true, res.etag(), res.lastModified(), res.attempts(), 0, 1, 0, 1, res.durationMs(), null);
                    return cachedDynamicIceServers;
                }
                if (res.statusCode() >= 200 && res.statusCode() < 300 && res.body() != null) {
                    Object parsed = rtcObjectMapper.readValue(res.body(), Object.class);
                    List<?> rawList = parsed instanceof List<?> list
                            ? list
                            : (parsed instanceof Map<?, ?> map && map.get("iceServers") instanceof List<?> nested ? nested : null);
                    if (rawList != null) {
                        List<Map<String, Object>> cleaned = new ArrayList<>();
                        for (Object item : rawList) {
                            if (item instanceof Map<?, ?> m && m.containsKey("urls")) {
                                Map<String, Object> copy = new LinkedHashMap<>();
                                copy.put("urls", m.get("urls"));
                                if (m.get("username") != null) copy.put("username", String.valueOf(m.get("username")));
                                if (m.get("credential") != null) copy.put("credential", String.valueOf(m.get("credential")));
                                cleaned.add(copy);
                            }
                        }
                        if (!cleaned.isEmpty()) {
                            boolean changed = !cleaned.equals(cachedDynamicIceServers);
                            cachedDynamicIceServers = List.copyOf(cleaned);
                            cachedDynamicIceExpiresAtMs = innerNow + 5 * 60_000L;
                            dynamicIceFailureCooldownUntilMs = 0L;
                            if (res.etag() != null && !res.etag().isBlank()) cachedDynamicIceEtag = res.etag();
                            if (res.lastModified() != null && !res.lastModified().isBlank()) cachedDynamicIceLastModified = res.lastModified();
                            httpFetchService.recordSyncOutcomes(TURN_SOURCE_KEY, 0, changed ? 1 : 0, changed ? 0 : 1);
                            recordTurnSyncState(true, res.etag(), res.lastModified(), res.attempts(),
                                    changed ? 1 : 0, changed ? 0 : 1, 0, 0, res.durationMs(), null);
                            return cachedDynamicIceServers;
                        }
                    }
                }
                dynamicIceFailureCooldownUntilMs = innerNow + 30_000L;
                recordTurnSyncState(false, null, null, res.attempts(), 0, 0, 1, 0, res.durationMs(), "HTTP " + res.statusCode());
                return cachedDynamicIceServers;
            });
        } catch (Exception ex) {
            dynamicIceFailureCooldownUntilMs = System.currentTimeMillis() + 30_000L;
            recordTurnSyncState(false, null, null, 1, 0, 0, 1, 0, 0L, ex.getMessage());
            return cachedDynamicIceServers;
        }
    }

    private void recordTurnSyncState(
            boolean markSynced, String etag, String lastModified,
            int requests, int updated, int unchanged, int failed, int hits, long durationMs, String error
    ) {
        try {
            ExternalSyncState state = syncStateRepository.findBySourceKey(TURN_SOURCE_KEY)
                    .orElseGet(() -> new ExternalSyncState(TURN_SOURCE_KEY));
            state.recordRun(markSynced, null, etag, lastModified, requests, 0, updated, unchanged, failed, hits, durationMs, error);
            syncStateRepository.save(state);
        } catch (Exception ignored) {
        }
    }
}
