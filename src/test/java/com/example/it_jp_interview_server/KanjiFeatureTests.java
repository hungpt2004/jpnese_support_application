package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.gamification.service.LeaderboardRealtimePublisher;
import com.example.it_jp_interview_server.gamification.service.RewardService;
import com.example.it_jp_interview_server.kanji.persistence.KanjiMasteryRepository;
import com.example.it_jp_interview_server.kanji.service.KanjiCatalogService;
import com.example.it_jp_interview_server.kanji.service.KanjiTestService;
import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class KanjiFeatureTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private KanjiCatalogService kanjiCatalogService;

    @Autowired
    private KanjiMasteryRepository kanjiMasteryRepository;

    @Autowired
    private RewardService rewardService;

    @Autowired
    private LeaderboardRealtimePublisher leaderboardRealtimePublisher;

    @Autowired
    private ProtectedDatasetService protectedDatasetService;

    @Value("${app.kanji.kanjivg-base-url:https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg@master/kanji}")
    private String defaultKanjivgBaseUrl;

    @Value("${app.kanji.handwriting-url:https://inputtools.google.com/request?itc=ja-t-i0-handwrit&app=translate}")
    private String defaultHandwritingUrl;

    @AfterEach
    void restoreUrls() {
        kanjiCatalogService.setKanjivgBaseUrlForTesting(defaultKanjivgBaseUrl);
        kanjiCatalogService.setHandwritingUrlForTesting(defaultHandwritingUrl);
    }

    @Test
    void sidebarReorganizationAndKanjiCatalogDetailSvgAndHandwritingWorkEndToEnd() throws Exception {
        // 1. Verify sidebar separates Hội thoại thực tế & Mẹo nhỏ thi JLPT out of Học tiếng Nhật and adds Học Kanji
        MvcResult indexRes = mockMvc.perform(get("/index.html"))
                .andExpect(status().isOk())
                .andReturn();
        String indexHtml = indexRes.getResponse().getContentAsString(StandardCharsets.UTF_8);
        int studyStart = indexHtml.indexOf("data-nav-group=\"study\"");
        int jlptPracticeStart = indexHtml.indexOf("data-nav-group=\"jlpt-practice\"");
        int careerStart = indexHtml.indexOf("data-nav-group=\"career\"");
        assertTrue(studyStart > 0 && jlptPracticeStart > studyStart && careerStart > jlptPracticeStart,
                "Sidebar must contain study group followed by dedicated jlpt-practice group");

        String studyGroupHtml = indexHtml.substring(studyStart, jlptPracticeStart);
        String jlptPracticeGroupHtml = indexHtml.substring(jlptPracticeStart, careerStart);
        assertTrue(studyGroupHtml.contains("data-view=\"vocabulary\""));
        assertTrue(studyGroupHtml.contains("data-view=\"kanji\""));
        assertTrue(studyGroupHtml.contains("data-view=\"translation\""));
        assertFalse(studyGroupHtml.contains("data-view=\"conversation\""),
                "Hội thoại thực tế must not remain inside Học tiếng Nhật");
        assertFalse(studyGroupHtml.contains("data-view=\"keigo\""),
                "Mẹo nhỏ thi JLPT must not remain inside Học tiếng Nhật");
        assertTrue(jlptPracticeGroupHtml.contains("data-view=\"jlpt-mock\""));
        assertFalse(jlptPracticeGroupHtml.contains("data-view=\"conversation\""),
                "Hội thoại thực tế was replaced with Thi thử JLPT");
        assertTrue(jlptPracticeGroupHtml.contains("data-view=\"keigo\""));
        assertTrue(indexHtml.contains("/js/kanji.js"));
        assertTrue(indexHtml.contains("/js/jlpt-mock.js"));

        // 2. Verify GET /api/kanji/catalog serves all 2,211 JLPT N5-N1 Kanji with ETag / 304 support
        MvcResult catalogRes = mockMvc.perform(get("/api/kanji/catalog"))
                .andExpect(status().isOk())
                .andExpect(header().exists("ETag"))
                .andExpect(jsonPath("$.total").value(2211))
                .andExpect(jsonPath("$.counts['5']").value(79))
                .andExpect(jsonPath("$.counts['4']").value(166))
                .andExpect(jsonPath("$.counts['3']").value(367))
                .andExpect(jsonPath("$.counts['2']").value(367))
                .andExpect(jsonPath("$.counts['1']").value(1232))
                .andReturn();
        String etag = catalogRes.getResponse().getHeader("ETag");

        mockMvc.perform(get("/api/kanji/catalog").header("If-None-Match", etag))
                .andExpect(status().isNotModified());

        // 3. Verify Kanji detail returns Uppercase Han-Viet, On'yomi, Kun'yomi, and Vietnamese compounds
        MvcResult detailRes = mockMvc.perform(get("/api/kanji/{kanji}", "学"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kanji").value("学"))
                .andExpect(jsonPath("$.level").value(5))
                .andExpect(jsonPath("$.hanViet").value("HỌC"))
                .andExpect(jsonPath("$.onyomi", Matchers.hasItem("ガク")))
                .andExpect(jsonPath("$.kunyomi", Matchers.hasItem("まな.ぶ")))
                .andExpect(jsonPath("$.svgHex").value("05b66"))
                .andExpect(jsonPath("$.compounds.length()").value(Matchers.greaterThanOrEqualTo(3)))
                .andReturn();
        JsonNode detailJson = objectMapper.readTree(detailRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        boolean hasSchoolCompound = false;
        for (JsonNode comp : detailJson.path("compounds")) {
            if ("学校".equals(comp.path("word").asString()) && !comp.path("vietnamese").asString().isBlank()) {
                hasSchoolCompound = true;
                assertEquals("HỌC HIỆU", comp.path("hanViet").asString());
                break;
            }
        }
        assertTrue(hasSchoolCompound, "Compounds for 学 must include 学校 with Vietnamese meaning and HỌC HIỆU");

        // 4. Verify KanjiVG SVG proxy caches official SVG + sanitizes script tags + serves 304 on ETag
        AtomicInteger svgUpstreamHits = new AtomicInteger(0);
        HttpServer mockUpstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockUpstream.createContext("/kanji/", exchange -> {
            svgUpstreamHits.incrementAndGet();
            String fakeSvg = """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 109 109">
                      <script>alert('xss')</script>
                      <g id="kvg:StrokePaths_05b66"><path id="kvg:05b66-s1" d="M20,20 L80,20"/></g>
                      <g id="kvg:StrokeNumbers_05b66"><text transform="matrix(1 0 0 1 18 18)">1</text></g>
                    </svg>
                    """;
            byte[] bytes = fakeSvg.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "image/svg+xml; charset=utf-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockUpstream.createContext("/recognize", exchange -> {
            String fakeGoogle = "[\"SUCCESS\",[[\"req1\",[\"学\",\"字\",\"子\",\"A\"],[],{}]]]";
            byte[] bytes = fakeGoogle.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockUpstream.start();

        try {
            int port = mockUpstream.getAddress().getPort();
            kanjiCatalogService.setKanjivgBaseUrlForTesting("http://127.0.0.1:" + port + "/kanji");
            kanjiCatalogService.setHandwritingUrlForTesting("http://127.0.0.1:" + port + "/recognize");

            MvcResult svg1 = mockMvc.perform(get("/api/kanji/{kanji}/svg", "学"))
                    .andExpect(status().isOk())
                    .andExpect(header().exists("ETag"))
                    .andExpect(content().string(Matchers.containsString("kvg:StrokePaths_05b66")))
                    .andExpect(content().string(Matchers.not(Matchers.containsString("<script>"))))
                    .andReturn();
            String svgEtag = svg1.getResponse().getHeader("ETag");

            // Second fetch hits L1 cache (still 1 upstream call) and honors 304 Not Modified
            mockMvc.perform(get("/api/kanji/{kanji}/svg", "学").header("If-None-Match", svgEtag))
                    .andExpect(status().isNotModified());
            assertEquals(1, svgUpstreamHits.get(), "KanjiVG SVG must be cached after first upstream fetch");

            // 5. Verify handwriting recognition endpoint enriches candidates with JLPT level & Han-Viet
            String email = "kanji-tester-" + System.nanoTime() + "@example.com";
            MvcResult reg = mockMvc.perform(post("/api/auth/register")
                            .contentType(APPLICATION_JSON)
                            .content("{\"email\":\"" + email + "\",\"name\":\"Kanji Learner\",\"password\":\"Password123!\"}"))
                    .andExpect(status().isOk())
                    .andReturn();
            MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
            String csrf = (String) session.getAttribute("csrfToken");

            String recognizeBody = objectMapper.writeValueAsString(Map.of(
                    "width", 280,
                    "height", 280,
                    "strokes", List.of(List.of(List.of(40, 120, 220), List.of(50, 110, 180), List.of(0, 45, 90)))
            ));
            mockMvc.perform(post("/api/kanji/recognize")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content(recognizeBody))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.engine").value("google-ja-handwrit"))
                    .andExpect(jsonPath("$.candidates[0].kanji").value("学"))
                    .andExpect(jsonPath("$.candidates[0].hanViet").value("HỌC"))
                    .andExpect(jsonPath("$.candidates[0].level").value(5))
                    .andExpect(jsonPath("$.candidates[0].inCatalog").value(true));

            // 6. Verify static HTML / JS / CSS assets expose Grid, Flashcard, Draw Canvas, and Stroke Order UI
            mockMvc.perform(get("/pages/kanji.html").session(session))
                    .andExpect(status().isOk())
                    .andExpect(content().string(Matchers.containsString("kanji-draw-canvas")))
                    .andExpect(content().string(Matchers.containsString("kanji-grid-panel")))
                    .andExpect(content().string(Matchers.containsString("kanji-flashcard-panel")))
                    .andExpect(content().string(Matchers.containsString("kanji-vg-stage")))
                    .andExpect(content().string(Matchers.containsString("kanji-compounds-list")));

            mockMvc.perform(get("/js/kanji-detail.js").session(session))
                    .andExpect(status().isOk())
                    .andExpect(content().string(Matchers.containsString("mountKanjiVgPlayer")))
                    .andExpect(content().string(Matchers.containsString("runHandwritingRecognize")))
                    .andExpect(content().string(Matchers.containsString("openKanjiDetail")));

            mockMvc.perform(get("/css/enhancements.css").session(session))
                    .andExpect(status().isOk())
                    .andExpect(content().string(Matchers.containsString(".kanji-square-card")))
                    .andExpect(content().string(Matchers.containsString(".kvg-stroke-path")));
        } finally {
            mockUpstream.stop(0);
        }
    }

    @Test
    void kanjiMasteryPersistenceContextualTestGenerationAndSubmissionWork() throws Exception {
        String email = "kanji-mastery-test-" + System.nanoTime() + "@example.com";
        String password = "Password123!";
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Kanji Master\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        // 1. Before mastering any Kanji, source=mastered test returns 400 with helpful Vietnamese message
        mockMvc.perform(post("/api/kanji/test/generate")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"source\":\"mastered\",\"questionCount\":5}"))
                .andExpect(status().isBadRequest());

        // 2. Mark 学, 青, 会 as MASTERED (as when swiping right on Kanji Flashcards)
        for (String ch : List.of("学", "青", "会")) {
            mockMvc.perform(post("/api/kanji/mastery")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of("kanji", ch, "status", "MASTERED"))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.kanji").value(ch))
                    .andExpect(jsonPath("$.mastered").value(true));
        }

        // Verify mastery snapshot returns all 3 mastered Kanji
        mockMvc.perform(get("/api/kanji/mastery").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.masteredCount").value(3))
                .andExpect(jsonPath("$.mastered", Matchers.containsInAnyOrder("学", "青", "会")));

        // 3. Generate contextual test from MASTERED Kanji
        MvcResult masteredTestRes = mockMvc.perform(post("/api/kanji/test/generate")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"source\":\"mastered\",\"questionCount\":6,\"readingScope\":\"mixed\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalQuestions").value(6))
                .andExpect(jsonPath("$.source").value("mastered"))
                .andReturn();
        JsonNode masteredTest = objectMapper.readTree(masteredTestRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        for (JsonNode q : masteredTest.path("questions")) {
            String k = q.path("kanji").asString();
            assertTrue(List.of("学", "青", "会").contains(k), "Question Kanji must come from mastered pool");
            String sentence = q.path("sentence").asString();
            String surface = q.path("targetSurface").asString();
            String correct = q.path("correctAnswer").asString();
            assertFalse(sentence.isBlank());
            assertTrue(sentence.contains(surface), "Example sentence must contain highlighted surface");
            assertEquals(4, q.path("options").size(), "Every question must provide 4 distinct options");
            boolean containsCorrect = false;
            java.util.Set<String> uniqueOpts = new java.util.HashSet<>();
            for (JsonNode opt : q.path("options")) {
                String v = opt.asString();
                uniqueOpts.add(v);
                if (v.equals(correct)) containsCorrect = true;
            }
            assertTrue(containsCorrect, "Options must contain the exact correct reading");
            assertEquals(4, uniqueOpts.size(), "All 4 options must be distinct");
            assertTrue(List.of("on", "kun", "single").contains(q.path("readingType").asString()));
        }

        // 4. Generate custom Kanji test targeting Kun'yomi reading explicitly
        MvcResult customTestRes = mockMvc.perform(post("/api/kanji/test/generate")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "source", "custom",
                                "kanjiList", List.of("学", "会"),
                                "questionCount", 4,
                                "readingScope", "kun"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalQuestions").value(4))
                .andReturn();
        JsonNode customTest = objectMapper.readTree(customTestRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        for (JsonNode q : customTest.path("questions")) {
            assertTrue(List.of("学", "会").contains(q.path("kanji").asString()));
            assertEquals("kun", q.path("readingType").asString());
        }

        // 5. Submit test results with demoteWrongMastered=true -> awards coins & demotes wrong mastered Kanji
        String submitBody = objectMapper.writeValueAsString(Map.of(
                "maxStreak", 2,
                "demoteWrongMastered", true,
                "results", List.of(
                        Map.of("kanji", "学", "correct", true),
                        Map.of("kanji", "青", "correct", true),
                        Map.of("kanji", "会", "correct", false)
                )
        ));
        mockMvc.perform(post("/api/kanji/test/submit")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(submitBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalQuestions").value(3))
                .andExpect(jsonPath("$.totalCorrect").value(2))
                .andExpect(jsonPath("$.pointsEarned").value(Matchers.greaterThan(0)))
                .andExpect(jsonPath("$.demotedKanji", Matchers.hasItem("会")))
                .andExpect(jsonPath("$.masteredCount").value(2));

        // 5b. Submitting JLPT random-level test results with autoPromoteCorrect=true auto-marks correct Kanji as MASTERED
        String autoPromoteBody = objectMapper.writeValueAsString(Map.of(
                "maxStreak", 1,
                "demoteWrongMastered", false,
                "autoPromoteCorrect", true,
                "results", List.of(
                        Map.of("kanji", "社", "correct", true),
                        Map.of("kanji", "年", "correct", false)
                )
        ));
        mockMvc.perform(post("/api/kanji/test/submit")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(autoPromoteBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.promotedKanji", Matchers.hasItem("社")))
                .andExpect(jsonPath("$.promotedKanji", Matchers.not(Matchers.hasItem("年"))))
                .andExpect(jsonPath("$.masteredCount").value(3));

        mockMvc.perform(get("/api/kanji/mastery").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mastered", Matchers.hasItem("社")))
                .andExpect(jsonPath("$.mastered", Matchers.not(Matchers.hasItem("年"))));

        // 6. Verify frontend assets include green mastered grid CSS, Kanji swipe, and timed test UI
        mockMvc.perform(get("/pages/kanji.html").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("kanji-fc-stamp")))
                .andExpect(content().string(Matchers.containsString("kanji-test-panel")))
                .andExpect(content().string(Matchers.containsString("kt-timer-pill")))
                .andExpect(content().string(Matchers.containsString("data-kanji-swipe=\"MASTERED\"")));

        mockMvc.perform(get("/js/kanji-flashcard-test.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("commitKanjiFlashcardSwipe")))
                .andExpect(content().string(Matchers.containsString("startKanjiQuestionTimer")))
                .andExpect(content().string(Matchers.containsString("startKanjiTest")));

        mockMvc.perform(get("/js/kanji.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("preloadKanjiCatalog")))
                .andExpect(content().string(Matchers.containsString("preloadKanjiWorkspace")));

        mockMvc.perform(get("/js/app-core.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("preloadKanjiCatalog")))
                .andExpect(content().string(Matchers.containsString("preloadKanjiWorkspace")))
                .andExpect(content().string(Matchers.containsString("yieldAnimationFrame")));

        mockMvc.perform(get("/index.html").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("@keyframes kotobaSpin")))
                .andExpect(content().string(Matchers.containsString("will-change:transform")));

        mockMvc.perform(get("/styles.css").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("*:not(.ui-spinner)")));

        mockMvc.perform(get("/css/enhancements.css").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString(".kanji-square-card.is-mastered")))
                .andExpect(content().string(Matchers.containsString(".kt-underline")))
                .andExpect(content().string(Matchers.containsString(".is-container-loading:not(.file-dropzone)::after")));
    }

    @Test
    void mobileScrollComplianceAndSectionCachingAreEnforced() throws Exception {
        // 1. Mobile scroll CSS rules: clip horizontal overflow, safe ref-counted scroll lock, pan-y flashcards, contained overlays
        mockMvc.perform(get("/css/enhancements.css"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("overflow-x: clip;")))
                .andExpect(content().string(Matchers.containsString("body.kotoba-scroll-locked")))
                .andExpect(content().string(Matchers.containsString("overscroll-behavior: contain;")))
                .andExpect(content().string(Matchers.containsString("height: 100dvh")))
                .andExpect(content().string(Matchers.not(Matchers.containsString("body.mobile-nav-open {\n    overflow: hidden;"))))
                .andExpect(content().string(Matchers.not(Matchers.containsString("body.kanji-modal-open {\n  overflow: hidden;"))));

        // 2. Unified scroll lock + per-view scroll preservation + cache resets on logout
        mockMvc.perform(get("/js/app-core.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("window.kotobaScrollLock = kotobaScrollLock")))
                .andExpect(content().string(Matchers.containsString("_scrollPosByView")))
                .andExpect(content().string(Matchers.containsString("scrollInstantTo")))
                .andExpect(content().string(Matchers.containsString("kotobaScrollLock.releaseAll()")));

        // 3. Touch-safe directional swipe lock & session-long caching on flashcards + section loaders
        mockMvc.perform(get("/js/shared-utils.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("kotobaBindSwipeCard")))
                .andExpect(content().string(Matchers.containsString("swipeState.gestureLock")))
                .andExpect(content().string(Matchers.containsString("kotobaPreserveScrollAround")));

        mockMvc.perform(get("/js/vocab-flashcards.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("kotobaBindSwipeCard")));

        mockMvc.perform(get("/js/vocabulary.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("let _vocabLoaded = false")))
                .andExpect(content().string(Matchers.containsString("resetVocabularyCache")));

        mockMvc.perform(get("/js/kanji-flashcard-test.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("kotobaBindSwipeCard")));

        mockMvc.perform(get("/js/kanji-detail.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("#kanji-detail-panel")))
                .andExpect(content().string(Matchers.containsString("syncKanjiCompoundBookSelect")));

        mockMvc.perform(get("/js/community.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("cacheByScope")))
                .andExpect(content().string(Matchers.containsString("resetCommunityCache")));

        mockMvc.perform(get("/js/community-books.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("cacheByKey")))
                .andExpect(content().string(Matchers.containsString("invalidateCommunityBooksCache")));

        mockMvc.perform(get("/js/nippo.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("monthCache")))
                .andExpect(content().string(Matchers.containsString("dayCache")))
                .andExpect(content().string(Matchers.containsString("resetNippoUi")));

        mockMvc.perform(get("/js/translation.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("cacheByKey")))
                .andExpect(content().string(Matchers.containsString("resetTranslationUi")));

        mockMvc.perform(get("/js/interview.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("progressLoaded")))
                .andExpect(content().string(Matchers.containsString("aiStatusLoaded")));

        mockMvc.perform(get("/js/rewards.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("markRewardsDirty")))
                .andExpect(content().string(Matchers.containsString("rewardState.dirty")));

        mockMvc.perform(get("/js/ai-conversations.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("_aiConversationsLoaded")));

        mockMvc.perform(get("/js/ai-tutor.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("aiChatQuotaState.loaded")));

        mockMvc.perform(get("/js/study-rooms.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("_studyRoomsLoaded")));

        mockMvc.perform(get("/js/kaiwa.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("resetKaiwaUi")));
    }

    @Test
    void kanjiTestSupportsBothBankAndAiGenerationModes() throws Exception {
        mockMvc.perform(get("/pages/kanji.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("data-kt-gen=\"ai\"")))
                .andExpect(content().string(Matchers.containsString("id=\"kt-ai-badge\"")));

        mockMvc.perform(get("/js/kanji.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("generationMode")));

        // Verify bank mode via HTTP endpoint
        String email = "kanji-ai-tester-" + System.nanoTime() + "@example.com";
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Kanji AI Tester\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        mockMvc.perform(post("/api/kanji/test/generate")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"source\":\"custom\",\"kanjiList\":[\"学\",\"語\"],\"questionCount\":2,\"readingScope\":\"mixed\",\"generationMode\":\"bank\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.generationMode").value("bank"))
                .andExpect(jsonPath("$.totalQuestions").value(2))
                .andExpect(jsonPath("$.questions[0].generatedBy").value("bank"))
                .andExpect(jsonPath("$.questions[0].options.length()").value(4));

        // Verify AI generation mode + validation + per-item bank fallback
        OpenAiService stubAi = new OpenAiService(objectMapper, null, "test-ai-key", "", "") {
            @Override
            public List<Map<String, Object>> generateKanjiTestQuestions(List<Map<String, Object>> targets, String readingScope) {
                Map<String, Object> gakuTarget = targets.stream()
                        .filter(t -> "学".equals(String.valueOf(t.get("kanji"))))
                        .findFirst()
                        .orElse(targets.get(0));
                String sid = String.valueOf(gakuTarget.get("id"));
                // Return 1 valid AI item for 学 (with only 1 distractor to also verify smart distractor top-up)
                return List.of(Map.of(
                        "id", sid,
                        "kanji", "学",
                        "readingType", "on",
                        "sentence", "大学で日本語を毎日勉強しています。",
                        "targetSurface", "大学",
                        "wordDictForm", "大学",
                        "wordMeaningVi", "đại học",
                        "sentenceTranslationVi", "Tôi học tiếng Nhật mỗi ngày ở trường đại học.",
                        "correctAnswer", "だいがく",
                        "distractors", List.of("たいがく")
                ));
            }
        };

        KanjiTestService aiEnabledService = new KanjiTestService(
                objectMapper,
                kanjiCatalogService,
                kanjiMasteryRepository,
                rewardService,
                leaderboardRealtimePublisher,
                protectedDatasetService,
                stubAi
        );

        Map<String, Object> aiTest = aiEnabledService.generateTest(
                1L, "custom", List.of("学", "語"), "5", 2, "mixed", "ai"
        );
        assertEquals("ai", aiTest.get("generationMode"));
        assertEquals(1, aiTest.get("aiGeneratedCount"));
        assertEquals(1, aiTest.get("bankFallbackCount"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> questions = (List<Map<String, Object>>) aiTest.get("questions");
        assertEquals(2, questions.size());
        Map<String, Object> gakuQ = questions.stream()
                .filter(q -> "学".equals(q.get("kanji")))
                .findFirst()
                .orElseThrow();
        Map<String, Object> goQ = questions.stream()
                .filter(q -> "語".equals(q.get("kanji")))
                .findFirst()
                .orElseThrow();
        assertEquals("ai", gakuQ.get("generatedBy"));
        assertEquals("だいがく", gakuQ.get("correctAnswer"));
        @SuppressWarnings("unchecked")
        List<String> opts = (List<String>) gakuQ.get("options");
        assertEquals(4, opts.size());
        assertTrue(opts.contains("だいがく"));
        assertEquals("bank", goQ.get("generatedBy"));
    }
}
