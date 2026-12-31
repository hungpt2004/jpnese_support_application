package com.example.it_jp_interview_server.vocabulary.service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Shared resilient HTTP fetcher for all external websites & APIs.
 * Enforces per-host concurrency limits, polite rate-limiting, robots.txt compliance,
 * HTTP Conditional Requests (If-None-Match / If-Modified-Since / 304),
 * exponential backoff with Retry-After on 429/5xx, single-flight coalescing, and metrics.
 */
@Service
public class ExternalHttpFetchService {
    private static final Logger log = LoggerFactory.getLogger(ExternalHttpFetchService.class);
    private static final String USER_AGENT = "KotobaLearningApp/1.0 (+polite-incremental-fetcher)";
    private static final long ROBOTS_TTL_MS = 24L * 60 * 60 * 1000;
    private static final long MAX_RETRY_AFTER_MS = 8_000L;

    public record HostPolicy(int maxConcurrent, long minDelayMs, boolean respectRobotsTxt) {
    }

    public record FetchResult(
            int statusCode,
            boolean notModified,
            String body,
            String etag,
            String lastModified,
            int attempts,
            long durationMs
    ) {
        public boolean isSuccess() {
            return notModified || (statusCode >= 200 && statusCode < 300);
        }
    }

    public static final class RobotsDisallowedException extends IOException {
        public RobotsDisallowedException(String message) {
            super(message);
        }
    }

    @FunctionalInterface
    public interface CheckedSupplier<T> {
        T get() throws Exception;
    }

    private record RobotsRules(List<String> disallowPrefixes, long crawlDelayMs, long expiresAtMs) {
        boolean isAllowed(String path) {
            String normalizedPath = (path == null || path.isBlank()) ? "/" : path;
            for (String prefix : disallowPrefixes) {
                if (!prefix.isBlank() && normalizedPath.startsWith(prefix)) {
                    return false;
                }
            }
            return true;
        }
    }

    private static final class HostThrottle {
        final Semaphore concurrency;
        final Object rateLock = new Object();
        long nextAllowedAtMs = 0L;

        HostThrottle(int maxConcurrent) {
            this.concurrency = new Semaphore(Math.max(1, maxConcurrent), true);
        }
    }

    private static final class SourceCounters {
        final AtomicLong totalRequests = new AtomicLong();
        final AtomicLong newRecords = new AtomicLong();
        final AtomicLong updatedRecords = new AtomicLong();
        final AtomicLong unchangedSkipped = new AtomicLong();
        final AtomicLong failedRequests = new AtomicLong();
        final AtomicLong cacheHits = new AtomicLong();
        final AtomicLong totalDurationMs = new AtomicLong();

        Map<String, Object> snapshot() {
            long reqs = totalRequests.get();
            long hits = cacheHits.get();
            long totalOps = reqs + hits;
            double hitRate = totalOps == 0 ? 0.0 : Math.round((hits * 1000.0) / totalOps) / 10.0;
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("totalRequests", reqs);
            out.put("newRecords", newRecords.get());
            out.put("updatedRecords", updatedRecords.get());
            out.put("unchangedSkipped", unchangedSkipped.get());
            out.put("failedRequests", failedRequests.get());
            out.put("cacheHits", hits);
            out.put("cacheHitRatePercent", hitRate);
            out.put("totalExecutionTimeMs", totalDurationMs.get());
            return out;
        }
    }

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(6))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private final ConcurrentHashMap<String, HostThrottle> throttlesByHost = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, RobotsRules> robotsCacheByOrigin = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, CompletableFuture<Object>> inFlightByKey = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, SourceCounters> countersBySource = new ConcurrentHashMap<>();

    private volatile long baseBackoffMs = 350L;
    private volatile boolean checkRobotsOnLoopbackForTesting = false;

    public HttpClient sharedClient() {
        return httpClient;
    }

    public void setBaseBackoffMsForTesting(long baseBackoffMs) {
        this.baseBackoffMs = Math.max(0L, baseBackoffMs);
    }

    public void setCheckRobotsOnLoopbackForTesting(boolean enabled) {
        this.checkRobotsOnLoopbackForTesting = enabled;
        robotsCacheByOrigin.clear();
    }

    public void clearRuntimeCachesForTesting() {
        robotsCacheByOrigin.clear();
        throttlesByHost.clear();
        countersBySource.clear();
    }

    /**
     * Single-flight request deduplication: concurrent callers requesting the same key
     * wait on a single shared execution instead of multiplying upstream requests.
     */
    @SuppressWarnings("unchecked")
    public <T> T coalesce(String key, CheckedSupplier<T> supplier) throws Exception {
        CompletableFuture<Object> created = new CompletableFuture<>();
        CompletableFuture<Object> existing = inFlightByKey.putIfAbsent(key, created);
        if (existing != null) {
            try {
                return (T) existing.join();
            } catch (CompletionException ex) {
                if (ex.getCause() instanceof Exception checked) throw checked;
                if (ex.getCause() instanceof Error err) throw err;
                throw ex;
            }
        }
        try {
            T result = supplier.get();
            created.complete(result);
            return result;
        } catch (Throwable ex) {
            created.completeExceptionally(ex);
            if (ex instanceof Exception checked) throw checked;
            if (ex instanceof Error err) throw err;
            throw new RuntimeException(ex);
        } finally {
            inFlightByKey.remove(key, created);
        }
    }

    public FetchResult getWithRetry(
            String sourceKey,
            String url,
            String etag,
            String lastModified,
            Duration timeout,
            int maxAttempts,
            Map<String, String> extraHeaders
    ) throws IOException, InterruptedException {
        URI uri = URI.create(url);
        HostPolicy policy = resolveHostPolicy(uri);
        long effectiveMinDelayMs = policy.minDelayMs();

        if (shouldCheckRobots(uri, policy)) {
            RobotsRules rules = getOrFetchRobotsRules(uri);
            if (!rules.isAllowed(uri.getRawPath())) {
                recordFailure(sourceKey, 0L);
                throw new RobotsDisallowedException("Blocked by robots.txt policy for " + uri.getHost() + uri.getRawPath());
            }
            if (rules.crawlDelayMs() > effectiveMinDelayMs) {
                effectiveMinDelayMs = Math.min(3_000L, rules.crawlDelayMs());
            }
        }

        int allowedAttempts = Math.max(1, Math.min(4, maxAttempts));
        long startedAt = System.nanoTime();
        HostThrottle throttle = throttleForHost(uri.getHost(), policy);

        IOException lastIo = null;
        FetchResult lastResult = null;

        for (int attempt = 1; attempt <= allowedAttempts; attempt++) {
            throttle.concurrency.acquire();
            try {
                waitForHostSlot(throttle, effectiveMinDelayMs);

                HttpRequest.Builder reqBuilder = HttpRequest.newBuilder(uri)
                        .timeout(timeout == null ? Duration.ofSeconds(10) : timeout)
                        .header("User-Agent", USER_AGENT)
                        .header("Accept", "application/json");
                if (etag != null && !etag.isBlank()) {
                    reqBuilder.header("If-None-Match", etag.trim());
                }
                if (lastModified != null && !lastModified.isBlank()) {
                    reqBuilder.header("If-Modified-Since", lastModified.trim());
                }
                if (extraHeaders != null) {
                    extraHeaders.forEach((k, v) -> {
                        if (k != null && v != null && !v.isBlank()) reqBuilder.setHeader(k, v);
                    });
                }

                HttpResponse<String> response = httpClient.send(
                        reqBuilder.GET().build(),
                        HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)
                );

                countersFor(sourceKey).totalRequests.incrementAndGet();
                int status = response.statusCode();
                String respEtag = response.headers().firstValue("etag").orElse("");
                String respLastMod = response.headers().firstValue("last-modified").orElse("");
                long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000L;

                if (status == 304) {
                    countersFor(sourceKey).cacheHits.incrementAndGet();
                    countersFor(sourceKey).totalDurationMs.addAndGet(elapsedMs);
                    return new FetchResult(304, true, "", respEtag.isBlank() ? etag : respEtag,
                            respLastMod.isBlank() ? lastModified : respLastMod, attempt, elapsedMs);
                }

                lastResult = new FetchResult(status, false, response.body(), respEtag, respLastMod, attempt, elapsedMs);
                if (!isRetryableStatus(status) || attempt == allowedAttempts) {
                    countersFor(sourceKey).totalDurationMs.addAndGet(elapsedMs);
                    if (status < 200 || status >= 300) {
                        countersFor(sourceKey).failedRequests.incrementAndGet();
                    }
                    return lastResult;
                }

                long retryAfterMs = parseRetryAfterMs(response.headers().firstValue("retry-after"));
                long backoffMs = computeBackoffMs(attempt, retryAfterMs);
                log.warn("HTTP {} from {} (source={}, attempt={}/{}), backing off {}ms",
                        status, uri.getHost(), sourceKey, attempt, allowedAttempts, backoffMs);
                if (backoffMs > 0) {
                    Thread.sleep(backoffMs);
                }
            } catch (IOException ex) {
                countersFor(sourceKey).totalRequests.incrementAndGet();
                lastIo = ex;
                if (attempt == allowedAttempts) {
                    long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000L;
                    recordFailure(sourceKey, elapsedMs);
                    throw ex;
                }
                long backoffMs = computeBackoffMs(attempt, -1L);
                log.warn("I/O error contacting {} (source={}, attempt={}/{}): {} — retrying in {}ms",
                        uri.getHost(), sourceKey, attempt, allowedAttempts, ex.getMessage(), backoffMs);
                if (backoffMs > 0) {
                    Thread.sleep(backoffMs);
                }
            } finally {
                throttle.concurrency.release();
            }
        }

        if (lastResult != null) return lastResult;
        throw lastIo != null ? lastIo : new IOException("External fetch failed for " + url);
    }

    /**
     * Executes a POST JSON request with per-host concurrency limit and exponential backoff on 429/5xx.
     */
    public HttpResponse<String> postJsonWithRetry(
            String sourceKey,
            String url,
            String jsonBody,
            Duration timeout,
            int maxAttempts,
            Map<String, String> extraHeaders
    ) throws IOException, InterruptedException {
        URI uri = URI.create(url);
        HostPolicy policy = resolveHostPolicy(uri);
        HostThrottle throttle = throttleForHost(uri.getHost(), policy);
        int allowedAttempts = Math.max(1, Math.min(3, maxAttempts));
        long startedAt = System.nanoTime();

        HttpResponse<String> lastResponse = null;
        for (int attempt = 1; attempt <= allowedAttempts; attempt++) {
            throttle.concurrency.acquire();
            try {
                waitForHostSlot(throttle, policy.minDelayMs());
                HttpRequest.Builder builder = HttpRequest.newBuilder(uri)
                        .timeout(timeout == null ? Duration.ofSeconds(45) : timeout)
                        .header("User-Agent", USER_AGENT)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8));
                if (extraHeaders != null) {
                    extraHeaders.forEach((k, v) -> {
                        if (k != null && v != null && !v.isBlank()) builder.header(k, v);
                    });
                }
                HttpResponse<String> response = httpClient.send(
                        builder.build(),
                        HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)
                );
                countersFor(sourceKey).totalRequests.incrementAndGet();
                lastResponse = response;
                int status = response.statusCode();
                if (!isRetryableStatus(status) || attempt == allowedAttempts) {
                    long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000L;
                    countersFor(sourceKey).totalDurationMs.addAndGet(elapsedMs);
                    if (status < 200 || status >= 300) {
                        countersFor(sourceKey).failedRequests.incrementAndGet();
                    }
                    return response;
                }
                long retryAfterMs = parseRetryAfterMs(response.headers().firstValue("retry-after"));
                long backoffMs = computeBackoffMs(attempt, retryAfterMs);
                log.warn("POST HTTP {} from {} (source={}, attempt={}/{}), backing off {}ms",
                        status, uri.getHost(), sourceKey, attempt, allowedAttempts, backoffMs);
                if (backoffMs > 0) {
                    Thread.sleep(backoffMs);
                }
            } catch (IOException ex) {
                countersFor(sourceKey).totalRequests.incrementAndGet();
                if (attempt == allowedAttempts) {
                    recordFailure(sourceKey, (System.nanoTime() - startedAt) / 1_000_000L);
                    throw ex;
                }
                long backoffMs = computeBackoffMs(attempt, -1L);
                if (backoffMs > 0) {
                    Thread.sleep(backoffMs);
                }
            } finally {
                throttle.concurrency.release();
            }
        }
        return lastResponse;
    }

    public void recordCacheHit(String sourceKey) {
        countersFor(sourceKey).cacheHits.incrementAndGet();
    }

    public void recordSyncOutcomes(String sourceKey, long newCount, long updatedCount, long unchangedCount) {
        SourceCounters c = countersFor(sourceKey);
        if (newCount > 0) c.newRecords.addAndGet(newCount);
        if (updatedCount > 0) c.updatedRecords.addAndGet(updatedCount);
        if (unchangedCount > 0) c.unchangedSkipped.addAndGet(unchangedCount);
    }

    public void recordFailure(String sourceKey, long durationMs) {
        SourceCounters c = countersFor(sourceKey);
        c.failedRequests.incrementAndGet();
        if (durationMs > 0) c.totalDurationMs.addAndGet(durationMs);
    }

    public Map<String, Map<String, Object>> getMetricsSnapshot() {
        Map<String, Map<String, Object>> result = new LinkedHashMap<>();
        countersBySource.forEach((key, counters) -> result.put(key, counters.snapshot()));
        return result;
    }

    private SourceCounters countersFor(String sourceKey) {
        String key = (sourceKey == null || sourceKey.isBlank()) ? "external-default" : sourceKey.trim();
        return countersBySource.computeIfAbsent(key, ignored -> new SourceCounters());
    }

    private HostThrottle throttleForHost(String host, HostPolicy policy) {
        String key = (host == null ? "unknown" : host.toLowerCase(Locale.ROOT));
        return throttlesByHost.computeIfAbsent(key, ignored -> new HostThrottle(policy.maxConcurrent()));
    }

    private HostPolicy resolveHostPolicy(URI uri) {
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (isLoopbackHost(host)) {
            return new HostPolicy(4, 0L, checkRobotsOnLoopbackForTesting);
        }
        if (host.endsWith("jisho.org")) {
            return new HostPolicy(2, 350L, true);
        }
        if (host.endsWith("mazii.net")) {
            return new HostPolicy(2, 300L, false);
        }
        if (host.endsWith("nhk.or.jp")) {
            return new HostPolicy(1, 450L, true);
        }
        if (host.endsWith("metered.live")) {
            return new HostPolicy(1, 2_000L, false);
        }
        if (host.endsWith("cohere.ai") || host.endsWith("cohere.com")) {
            return new HostPolicy(4, 150L, false);
        }
        if (host.endsWith("googleapis.com")) {
            return new HostPolicy(4, 100L, false);
        }
        if (host.endsWith("jsdelivr.net")) {
            return new HostPolicy(4, 50L, false);
        }
        return new HostPolicy(2, 250L, true);
    }

    private boolean shouldCheckRobots(URI uri, HostPolicy policy) {
        if (!policy.respectRobotsTxt()) return false;
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (isLoopbackHost(host) && !checkRobotsOnLoopbackForTesting) return false;
        return !"/robots.txt".equalsIgnoreCase(uri.getRawPath());
    }

    private static boolean isLoopbackHost(String host) {
        return "localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host);
    }

    private RobotsRules getOrFetchRobotsRules(URI uri) {
        String origin = uri.getScheme() + "://" + uri.getAuthority();
        long now = System.currentTimeMillis();
        RobotsRules cached = robotsCacheByOrigin.get(origin);
        if (cached != null && now < cached.expiresAtMs()) {
            return cached;
        }
        RobotsRules fetched = fetchRobotsRules(origin, now);
        robotsCacheByOrigin.put(origin, fetched);
        return fetched;
    }

    private RobotsRules fetchRobotsRules(String origin, long now) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(origin + "/robots.txt"))
                    .timeout(Duration.ofSeconds(4))
                    .header("User-Agent", USER_AGENT)
                    .GET()
                    .build();
            HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (res.statusCode() >= 200 && res.statusCode() < 300 && res.body() != null) {
                return parseRobotsTxt(res.body(), now + ROBOTS_TTL_MS);
            }
        } catch (Exception ex) {
            log.debug("Could not load robots.txt from {} ({}); defaulting to polite allow", origin, ex.getMessage());
        }
        return new RobotsRules(List.of(), 0L, now + ROBOTS_TTL_MS);
    }

    static RobotsRules parseRobotsTxt(String body, long expiresAtMs) {
        List<String> disallows = new ArrayList<>();
        long crawlDelayMs = 0L;
        boolean applicableAgent = false;
        for (String rawLine : body.split("\\r?\\n")) {
            String line = rawLine.replaceFirst("#.*$", "").trim();
            if (line.isEmpty()) continue;
            int colon = line.indexOf(':');
            if (colon <= 0) continue;
            String key = line.substring(0, colon).trim().toLowerCase(Locale.ROOT);
            String value = line.substring(colon + 1).trim();
            if ("user-agent".equals(key)) {
                String lowerVal = value.toLowerCase(Locale.ROOT);
                applicableAgent = "*".equals(lowerVal) || lowerVal.contains("kotoba");
            } else if (applicableAgent && "disallow".equals(key) && !value.isEmpty()) {
                disallows.add(value);
            } else if (applicableAgent && "crawl-delay".equals(key)) {
                try {
                    double sec = Double.parseDouble(value);
                    if (sec > 0) crawlDelayMs = Math.max(crawlDelayMs, Math.round(sec * 1000.0));
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return new RobotsRules(List.copyOf(disallows), crawlDelayMs, expiresAtMs);
    }

    private static void waitForHostSlot(HostThrottle throttle, long minDelayMs) throws InterruptedException {
        if (minDelayMs <= 0) return;
        long waitMs = 0L;
        synchronized (throttle.rateLock) {
            long now = System.currentTimeMillis();
            if (now < throttle.nextAllowedAtMs) {
                waitMs = throttle.nextAllowedAtMs - now;
                throttle.nextAllowedAtMs += minDelayMs;
            } else {
                throttle.nextAllowedAtMs = now + minDelayMs;
            }
        }
        if (waitMs > 0) {
            Thread.sleep(waitMs);
        }
    }

    private static boolean isRetryableStatus(int status) {
        return status == 429 || status == 500 || status == 502 || status == 503 || status == 504;
    }

    private long computeBackoffMs(int attempt, long retryAfterMs) {
        if (retryAfterMs >= 0) {
            return Math.min(MAX_RETRY_AFTER_MS, retryAfterMs);
        }
        if (baseBackoffMs <= 0) return 0L;
        long exp = baseBackoffMs * (1L << Math.min(4, attempt - 1));
        long jitter = ThreadLocalRandom.current().nextLong(0, Math.max(1L, baseBackoffMs / 2 + 1));
        return Math.min(MAX_RETRY_AFTER_MS, exp + jitter);
    }

    static long parseRetryAfterMs(Optional<String> header) {
        if (header == null || header.isEmpty()) return -1L;
        String raw = header.get().trim();
        if (raw.isEmpty()) return -1L;
        try {
            long seconds = Long.parseLong(raw);
            return Math.max(0L, seconds * 1000L);
        } catch (NumberFormatException ignored) {
        }
        try {
            Instant target = ZonedDateTime.parse(raw, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
            return Math.max(0L, Duration.between(Instant.now(), target).toMillis());
        } catch (Exception ignored) {
            return -1L;
        }
    }
}
