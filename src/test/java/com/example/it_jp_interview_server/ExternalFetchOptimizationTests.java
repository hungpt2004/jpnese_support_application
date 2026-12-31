package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.vocabulary.domain.DictionaryCacheEntry;
import com.example.it_jp_interview_server.vocabulary.domain.ExternalSyncState;
import com.example.it_jp_interview_server.vocabulary.persistence.DictionaryCacheEntryRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.ExternalSyncStateRepository;
import com.example.it_jp_interview_server.vocabulary.service.DictionarySyncService;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class ExternalFetchOptimizationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ExternalHttpFetchService httpFetchService;

    @Autowired
    private DictionarySyncService dictionarySyncService;

    @Autowired
    private DictionaryCacheEntryRepository dictionaryCacheRepository;

    @Autowired
    private ExternalSyncStateRepository syncStateRepository;

    @Autowired
    private AiAnalysisService aiAnalysisService;

    @Value("${app.ai.api-key:}")
    private String configuredApiKey;

    @BeforeEach
    void setup() {
        httpFetchService.setBaseBackoffMsForTesting(15L);
        httpFetchService.setCheckRobotsOnLoopbackForTesting(false);
        httpFetchService.clearRuntimeCachesForTesting();
        dictionarySyncService.clearMemoryCacheForTesting();
        dictionaryCacheRepository.deleteAll();
        syncStateRepository.deleteAll();
        aiAnalysisService.setApiKeyForTesting("");
    }

    @AfterEach
    void teardown() {
        dictionarySyncService.setJishoBaseUrlForTesting("https://jisho.org");
        dictionarySyncService.setMaziiBaseUrlForTesting("https://mazii.net");
        dictionarySyncService.clearMemoryCacheForTesting();
        httpFetchService.setBaseBackoffMsForTesting(350L);
        httpFetchService.setCheckRobotsOnLoopbackForTesting(false);
        aiAnalysisService.setApiKeyForTesting(configuredApiKey);
    }

    @Test
    void dictionaryCachingConditionalRequestsDeduplicationAndErrorIntegrityWork() throws Exception {
        AtomicInteger jishoRequests = new AtomicInteger(0);
        AtomicReference<String> serverMode = new AtomicReference<>("v1");
        AtomicReference<String> lastIfNoneMatch = new AtomicReference<>("");

        HttpServer mockJisho = HttpServer.create(new InetSocketAddress(0), 0);
        mockJisho.createContext("/api/v1/search/words", exchange -> {
            jishoRequests.incrementAndGet();
            String inm = exchange.getRequestHeaders().getFirst("If-None-Match");
            lastIfNoneMatch.set(inm == null ? "" : inm);
            String mode = serverMode.get();

            if ("fail".equals(mode)) {
                byte[] err = "{\"error\":\"unavailable\"}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(503, err.length);
                exchange.getResponseBody().write(err);
                exchange.close();
                return;
            }
            if ("not-modified".equals(mode) && "\"jisho-etag-v1\"".equals(inm)) {
                exchange.getResponseHeaders().set("ETag", "\"jisho-etag-v1\"");
                exchange.sendResponseHeaders(304, -1);
                exchange.close();
                return;
            }

            String defText = "v2".equals(mode) ? "continuous improvement; optimization" : "improvement; kaizen";
            String etag = "v2".equals(mode) ? "\"jisho-etag-v2\"" : "\"jisho-etag-v1\"";
            String payload = objectMapper.writeValueAsString(Map.of(
                    "data", List.of(Map.of(
                            "is_common", true,
                            "jlpt", List.of("jlpt-n3"),
                            "japanese", List.of(Map.of("word", "改善", "reading", "かいぜん")),
                            "senses", List.of(Map.of(
                                    "english_definitions", List.of(defText),
                                    "parts_of_speech", List.of("Noun", "Suru verb")
                            ))
                    ))
            ));
            byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
            exchange.getResponseHeaders().set("ETag", etag);
            exchange.getResponseHeaders().set("Last-Modified", "Wed, 23 Dec 2026 00:00:00 GMT");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockJisho.start();

        try {
            int port = mockJisho.getAddress().getPort();
            dictionarySyncService.setJishoBaseUrlForTesting("http://127.0.0.1:" + port);

            // 1. 5 lookups for the same word (including spacing variation) -> ONLY 1 outbound HTTP call!
            MvcResult firstRes = mockMvc.perform(get("/api/dictionary").param("word", "改善").param("quick", "true"))
                    .andExpect(status().isOk())
                    .andExpect(header().exists(HttpHeaders.ETAG))
                    .andExpect(jsonPath("$.found").value(true))
                    .andExpect(jsonPath("$.word").value("改善"))
                    .andExpect(jsonPath("$.cached").value(false))
                    .andReturn();
            String clientEtag = firstRes.getResponse().getHeader(HttpHeaders.ETAG);

            for (int i = 0; i < 4; i++) {
                mockMvc.perform(get("/api/dictionary").param("word", i % 2 == 0 ? " 改善 " : "改善").param("quick", "true"))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.cached").value(true));
            }
            assertEquals(1, jishoRequests.get(), "Repeated lookups must hit L1/L2 cache with 0 extra outbound requests");
            assertEquals(1, dictionaryCacheRepository.count(), "Deduplication must keep exactly 1 row per normalized word");

            // 2. Client conditional request (If-None-Match) -> 304 Not Modified!
            mockMvc.perform(get("/api/dictionary")
                            .param("word", "改善")
                            .param("quick", "true")
                            .header(HttpHeaders.IF_NONE_MATCH, clientEtag))
                    .andExpect(status().isNotModified());

            // 3. Expire DB row -> incremental background sync sends If-None-Match -> 304 Not Modified!
            DictionaryCacheEntry stored = dictionaryCacheRepository.findByNormalizedWord("改善").orElseThrow();
            stored.markRefreshSucceeded(Instant.now().minusSeconds(3600), Instant.now().minusSeconds(60),
                    stored.getEtag(), stored.getLastModified());
            dictionaryCacheRepository.save(stored);
            dictionarySyncService.clearMemoryCacheForTesting();

            serverMode.set("not-modified");
            DictionarySyncService.SyncReport report304 = dictionarySyncService.refreshExpiredEntriesIncremental();
            assertEquals("\"jisho-etag-v1\"", lastIfNoneMatch.get());
            assertEquals(1, report304.unchangedSkipped());
            assertEquals(1, report304.cacheHits());
            assertEquals(0, report304.failedRequests());
            ExternalSyncState stateAfter304 = syncStateRepository.findBySourceKey(DictionarySyncService.SOURCE_KEY).orElseThrow();
            assertNotNull(stateAfter304.getLastSyncedAt());

            // 4. Expire DB row & upstream changes -> UPSERT updates existing row (no duplicate)
            DictionaryCacheEntry beforeV2 = dictionaryCacheRepository.findByNormalizedWord("改善").orElseThrow();
            String hashV1 = beforeV2.getContentHash();
            beforeV2.markRefreshSucceeded(Instant.now().minusSeconds(3600), Instant.now().minusSeconds(60),
                    beforeV2.getEtag(), beforeV2.getLastModified());
            dictionaryCacheRepository.save(beforeV2);
            dictionarySyncService.clearMemoryCacheForTesting();

            serverMode.set("v2");
            DictionarySyncService.SyncReport reportV2 = dictionarySyncService.refreshExpiredEntriesIncremental();
            assertEquals(1, reportV2.updatedRecords());
            assertEquals(1, dictionaryCacheRepository.count());
            DictionaryCacheEntry afterV2 = dictionaryCacheRepository.findByNormalizedWord("改善").orElseThrow();
            assertNotEquals(hashV1, afterV2.getContentHash());
            assertTrue(afterV2.getMeaning().contains("optimization"));

            // 5. Error integrity: upstream fails -> last_synced_at MUST NOT advance, retry scheduled, stale entry still served!
            Instant syncedBeforeFailure = syncStateRepository.findBySourceKey(DictionarySyncService.SOURCE_KEY)
                    .orElseThrow().getLastSyncedAt();
            afterV2.markRefreshSucceeded(Instant.now().minusSeconds(3600), Instant.now().minusSeconds(60),
                    afterV2.getEtag(), afterV2.getLastModified());
            dictionaryCacheRepository.save(afterV2);
            dictionarySyncService.clearMemoryCacheForTesting();

            serverMode.set("fail");
            DictionarySyncService.SyncReport reportFail = dictionarySyncService.refreshExpiredEntriesIncremental();
            assertEquals(1, reportFail.failedRequests());
            ExternalSyncState stateAfterFail = syncStateRepository.findBySourceKey(DictionarySyncService.SOURCE_KEY).orElseThrow();
            assertEquals(syncedBeforeFailure, stateAfterFail.getLastSyncedAt(),
                    "last_synced_at must NEVER advance when sync fails");
            DictionaryCacheEntry failedRow = dictionaryCacheRepository.findByNormalizedWord("改善").orElseThrow();
            assertTrue(failedRow.getRetryCount() >= 1);
            assertNotNull(failedRow.getNextRetryAt());

            // Stale-while-error fallback keeps user lookups working without data loss
            mockMvc.perform(get("/api/dictionary").param("word", "改善").param("quick", "true"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.found").value(true))
                    .andExpect(jsonPath("$.word").value("改善"));
        } finally {
            mockJisho.stop(0);
        }
    }

    @Test
    void exponentialBackoffRetryAfterRobotsTxtAndSingleFlightCoalescingWork() throws Exception {
        AtomicInteger flakyAttempts = new AtomicInteger(0);
        AtomicInteger robotsFetches = new AtomicInteger(0);
        AtomicInteger slowJishoHits = new AtomicInteger(0);

        HttpServer server = HttpServer.create(new InetSocketAddress(0), 0);
        server.createContext("/robots.txt", exchange -> {
            robotsFetches.incrementAndGet();
            byte[] body = "User-agent: *\nDisallow: /private/\nCrawl-delay: 0.01\n".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.createContext("/flaky", exchange -> {
            int n = flakyAttempts.incrementAndGet();
            if (n == 1) {
                exchange.getResponseHeaders().set("Retry-After", "0");
                exchange.sendResponseHeaders(429, -1);
                exchange.close();
            } else if (n == 2) {
                exchange.sendResponseHeaders(503, -1);
                exchange.close();
            } else {
                byte[] ok = "{\"ok\":true}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, ok.length);
                exchange.getResponseBody().write(ok);
                exchange.close();
            }
        });
        server.createContext("/private/secret", exchange -> {
            byte[] ok = "{\"secret\":true}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, ok.length);
            exchange.getResponseBody().write(ok);
            exchange.close();
        });
        server.createContext("/api/v1/search/words", exchange -> {
            slowJishoHits.incrementAndGet();
            try { Thread.sleep(120); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
            String payload = objectMapper.writeValueAsString(Map.of(
                    "data", List.of(Map.of(
                            "is_common", true,
                            "jlpt", List.of("jlpt-n2"),
                            "japanese", List.of(Map.of("word", "仕様書", "reading", "しようしょ")),
                            "senses", List.of(Map.of(
                                    "english_definitions", List.of("specification document"),
                                    "parts_of_speech", List.of("Noun")
                            ))
                    ))
            ));
            byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();

        try {
            int port = server.getAddress().getPort();
            String base = "http://127.0.0.1:" + port;

            // 1. robots.txt compliance + caching (fetched only once across multiple requests)
            httpFetchService.setCheckRobotsOnLoopbackForTesting(true);
            assertThrows(ExternalHttpFetchService.RobotsDisallowedException.class, () ->
                    httpFetchService.getWithRetry("robots-test", base + "/private/secret", null, null, Duration.ofSeconds(3), 2, null));

            // 2. Exponential backoff + Retry-After on 429 -> 503 -> 200
            ExternalHttpFetchService.FetchResult flakyRes = httpFetchService.getWithRetry(
                    "backoff-test", base + "/flaky", null, null, Duration.ofSeconds(5), 3, null);
            assertEquals(200, flakyRes.statusCode());
            assertEquals(3, flakyRes.attempts());
            assertEquals(3, flakyAttempts.get());
            assertEquals(1, robotsFetches.get(), "robots.txt must be cached per origin");

            // 3. Single-flight coalescing: 6 concurrent lookups for the same word fire ONLY 1 upstream request!
            httpFetchService.setCheckRobotsOnLoopbackForTesting(false);
            dictionarySyncService.setJishoBaseUrlForTesting(base);
            ExecutorService pool = Executors.newFixedThreadPool(6);
            try {
                List<Callable<DictionarySyncService.LookupResponse>> tasks = new ArrayList<>();
                for (int i = 0; i < 6; i++) {
                    tasks.add(() -> dictionarySyncService.lookup("仕様書", true));
                }
                List<Future<DictionarySyncService.LookupResponse>> futures = pool.invokeAll(tasks);
                for (Future<DictionarySyncService.LookupResponse> f : futures) {
                    assertEquals("仕様書", f.get().payload().get("word"));
                }
            } finally {
                pool.shutdownNow();
            }
            assertEquals(1, slowJishoHits.get(), "6 concurrent identical requests must coalesce into 1 upstream call");
        } finally {
            server.stop(0);
        }
    }

    @Test
    void internalReadEndpointsSupportEtag304IncrementalDeltaAndHealthMetrics() throws Exception {
        String email = "etag-inc-" + System.nanoTime() + "@example.com";
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Perf User\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        // 1. /api/questions supports ETag -> 304 Not Modified
        MvcResult q1 = mockMvc.perform(get("/api/questions"))
                .andExpect(status().isOk())
                .andExpect(header().exists(HttpHeaders.ETAG))
                .andReturn();
        String qEtag = q1.getResponse().getHeader(HttpHeaders.ETAG);
        mockMvc.perform(get("/api/questions").header(HttpHeaders.IF_NONE_MATCH, qEtag))
                .andExpect(status().isNotModified());

        // 2. /api/vocabulary supports ETag -> 304 Not Modified, invalidates on mutation, and supports incremental ?since=
        mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"setName\":\"N2\",\"japanese\":\"要件定義\",\"reading\":\"ようけんていぎ\",\"vietnamese\":\"Định nghĩa yêu cầu\"}"))
                .andExpect(status().isOk());

        MvcResult v1 = mockMvc.perform(get("/api/vocabulary").session(session))
                .andExpect(status().isOk())
                .andExpect(header().exists(HttpHeaders.ETAG))
                .andReturn();
        String vEtag1 = v1.getResponse().getHeader(HttpHeaders.ETAG);

        mockMvc.perform(get("/api/vocabulary").session(session).header(HttpHeaders.IF_NONE_MATCH, vEtag1))
                .andExpect(status().isNotModified());

        long watermarkMs = System.currentTimeMillis();
        Thread.sleep(20);
        mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"setName\":\"N2\",\"japanese\":\"障害対応\",\"reading\":\"しょうがいたいおう\",\"vietnamese\":\"Xử lý sự cố\"}"))
                .andExpect(status().isOk());

        // Old ETag invalidated -> 200 OK with new ETag
        MvcResult v2 = mockMvc.perform(get("/api/vocabulary").session(session).header(HttpHeaders.IF_NONE_MATCH, vEtag1))
                .andExpect(status().isOk())
                .andReturn();
        assertNotEquals(vEtag1, v2.getResponse().getHeader(HttpHeaders.ETAG));

        // Incremental ?since= returns ONLY the newly created entry!
        mockMvc.perform(get("/api/vocabulary").session(session).param("since", String.valueOf(watermarkMs)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.incremental").value(true))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].japanese").value("障害対応"));

        // 3. /api/notifications supports ETag -> 304 Not Modified
        MvcResult n1 = mockMvc.perform(get("/api/notifications").session(session))
                .andExpect(status().isOk())
                .andExpect(header().exists(HttpHeaders.ETAG))
                .andReturn();
        mockMvc.perform(get("/api/notifications").session(session)
                        .header(HttpHeaders.IF_NONE_MATCH, n1.getResponse().getHeader(HttpHeaders.ETAG)))
                .andExpect(status().isNotModified());

        // 4. /api/health returns UP with externalFetchMetrics
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.externalFetchMetrics").exists());
    }

    @Test
    void maziiVietnameseDictionaryReturnsMeaningHanVietAndQuickLookup() throws Exception {
        AtomicInteger maziiHits = new AtomicInteger(0);
        HttpServer mockMazii = HttpServer.create(new InetSocketAddress(0), 0);
        mockMazii.createContext("/api/search", exchange -> {
            maziiHits.incrementAndGet();
            String payload = objectMapper.writeValueAsString(Map.of(
                    "status", 200,
                    "found", true,
                    "data", List.of(Map.of(
                            "word", "支出",
                            "phonetic", "ししゅつ",
                            "han", "CHI XUẤT",
                            "level", List.of("N3"),
                            "short_mean", "sự chi ra; sự xuất ra; mức chi ra",
                            "means", List.of(Map.of(
                                    "mean", "sự chi ra; sự xuất ra; mức chi ra",
                                    "kind", "n, vs",
                                    "examples", List.of(Map.of(
                                            "content", "支出を減らす。",
                                            "mean", "Giảm khoản chi tiêu."
                                    ))
                            ))
                    ))
            ));
            byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockMazii.start();

        try {
            int port = mockMazii.getAddress().getPort();
            dictionarySyncService.setJishoBaseUrlForTesting("https://jisho.org");
            dictionarySyncService.setMaziiBaseUrlForTesting("http://127.0.0.1:" + port);

            mockMvc.perform(get("/api/dictionary").param("word", "支出").param("quick", "true"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.found").value(true))
                    .andExpect(jsonPath("$.word").value("支出"))
                    .andExpect(jsonPath("$.reading").value("ししゅつ"))
                    .andExpect(jsonPath("$.hanViet").value("CHI XUẤT"))
                    .andExpect(jsonPath("$.meaningVi").value("sự chi ra; sự xuất ra; mức chi ra"))
                    .andExpect(jsonPath("$.exampleJa").value("支出を減らす。"))
                    .andExpect(jsonPath("$.exampleVi").value("Giảm khoản chi tiêu."))
                    .andExpect(jsonPath("$.source").value("Mazii (Từ điển Nhật - Việt)"));

            // Second lookup hits cache with 0 extra HTTP requests
            mockMvc.perform(get("/api/dictionary").param("word", "支出").param("quick", "true"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.cached").value(true));
            assertEquals(1, maziiHits.get());
        } finally {
            mockMazii.stop(0);
        }
    }
}
