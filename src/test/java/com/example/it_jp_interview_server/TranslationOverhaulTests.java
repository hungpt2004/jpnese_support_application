package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.ai.domain.AiChatDailyUsage;
import com.example.it_jp_interview_server.ai.persistence.AiChatDailyUsageRepository;
import com.example.it_jp_interview_server.ai.persistence.AiChatMessageRepository;
import com.example.it_jp_interview_server.ai.persistence.AiConversationRepository;
import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.gamification.domain.UserRewardWallet;
import com.example.it_jp_interview_server.gamification.persistence.RewardPointEventRepository;
import com.example.it_jp_interview_server.gamification.persistence.UserRewardWalletRepository;
import com.example.it_jp_interview_server.translation.domain.TranslationExercise;
import com.example.it_jp_interview_server.translation.persistence.TranslationExerciseRepository;
import com.example.it_jp_interview_server.translation.service.FuriganaService;
import com.example.it_jp_interview_server.translation.service.JapaneseNewsService;
import com.example.it_jp_interview_server.vocabulary.persistence.ExternalSyncStateRepository;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class TranslationOverhaulTests {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private TranslationExerciseRepository translationExerciseRepository;

    @Autowired
    private UserRewardWalletRepository walletRepository;

    @Autowired
    private RewardPointEventRepository rewardPointEventRepository;

    @Autowired
    private ExternalSyncStateRepository syncStateRepository;

    @Autowired
    private AiAnalysisService aiAnalysisService;

    @Autowired
    private JapaneseNewsService japaneseNewsService;

    @Autowired
    private ExternalHttpFetchService externalHttpFetchService;

    @Autowired
    private FuriganaService furiganaService;

    @Autowired
    private AiChatDailyUsageRepository aiChatDailyUsageRepository;

    @Autowired
    private AiChatMessageRepository aiChatMessageRepository;

    @Autowired
    private AiConversationRepository aiConversationRepository;

    private String originalBaseUrl;
    private String originalModel;

    @BeforeEach
    void setup() {
        originalBaseUrl = aiAnalysisService.getBaseUrl();
        originalModel = aiAnalysisService.getModel();
        rewardPointEventRepository.deleteAll();
        walletRepository.deleteAll();
        aiChatDailyUsageRepository.deleteAll();
        aiChatMessageRepository.deleteAll();
        aiConversationRepository.deleteAll();
        translationExerciseRepository.deleteAll();
        syncStateRepository.deleteAll();
        appUserRepository.deleteAll();
        japaneseNewsService.clearCacheForTesting();
        externalHttpFetchService.clearRuntimeCachesForTesting();
        externalHttpFetchService.setBaseBackoffMsForTesting(0L);
    }

    @AfterEach
    void teardown() {
        aiAnalysisService.setApiKeyForTesting("");
        aiAnalysisService.setBaseUrlForTesting(originalBaseUrl);
        aiAnalysisService.setModelForTesting(originalModel);
        japaneseNewsService.setFeedSourcesForTesting(null);
        japaneseNewsService.clearCacheForTesting();
    }

    private MvcResult register(String email, String name) throws Exception {
        return mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "name", name,
                                "password", "safe-password-123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
    }

    @Test
    void zeroFakeDataLegacyCleanupNhkOfficialNewsFuriganaFiltersAndDailyCoinQuotaWork() throws Exception {
        MvcResult reg = register("trans-overhaul@example.com", "Hùng");
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(reg.getResponse().getContentAsString()).path("csrfToken").asString();
        AppUser user = appUserRepository.findByEmail("trans-overhaul@example.com").orElseThrow();

        // Seed 1 untouched legacy fake autoDaily row and 1 graded legacy row:
        // untouched fake row MUST be purged; graded row MUST be preserved!
        LocalDate yesterday = LocalDate.now().minusDays(1);
        TranslationExercise untouchedFake = new TranslationExercise(
                user.getId(), yesterday, "N2", "tanbun", "Fake legacy untouched",
                "古いダミーデータです。", "[]", "Fake translation", "[]", true);
        translationExerciseRepository.save(untouchedFake);

        TranslationExercise gradedHistory = new TranslationExercise(
                user.getId(), yesterday, "N3", "chubun", "Bài lịch sử đã chấm",
                "昨日の練習問題です。", "[]", "Bài luyện tập hôm qua.", "[]", true);
        gradedHistory.setUserTranslation("Bài luyện tập ngày hôm qua.");
        gradedHistory.setScore(90);
        translationExerciseRepository.save(gradedHistory);

        // 1. Listing purges untouched fake row, preserves graded row, never backfills fake cards
        mockMvc.perform(get("/api/translation/month").param("month", "ALL").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cards.length()").value(1))
                .andExpect(jsonPath("$.cards[0].title").value("Bài lịch sử đã chấm"))
                .andExpect(jsonPath("$.dailyFreeLimit").value(2))
                .andExpect(jsonPath("$.dailyUsedCount").value(0))
                .andExpect(jsonPath("$.dailyFreeRemaining").value(2))
                .andExpect(jsonPath("$.nextRequiresCoins").value(false));

        // 2. Without Cohere AI configured, generate MUST fail with 503 (never fall back to fake bank!)
        aiAnalysisService.setApiKeyForTesting("");
        mockMvc.perform(post("/api/translation/generate")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("{\"jlptLevel\":\"N2\",\"passageType\":\"tanbun\"}"))
                .andExpect(status().isServiceUnavailable());

        // 3. Spin up local NHK RSS mock server + local Cohere AI mock server
        AtomicInteger nhkHits = new AtomicInteger();
        HttpServer mockNhk = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockNhk.createContext("/rss/news/cat0.xml", exchange -> {
            nhkHits.incrementAndGet();
            String ifNoneMatch = exchange.getRequestHeaders().getFirst("If-None-Match");
            if ("\"nhk-v1\"".equals(ifNoneMatch)) {
                exchange.getResponseHeaders().set("ETag", "\"nhk-v1\"");
                exchange.sendResponseHeaders(304, -1);
                exchange.close();
                return;
            }
            String rssXml = """
                    <?xml version="1.0" encoding="UTF-8"?>
                    <rss version="2.0">
                      <channel>
                        <title>NHKニュース</title>
                        <item>
                          <title>生成AIの業務活用 日本企業で導入広がる</title>
                          <link>https://www3.nhk.or.jp/news/html/20261223/k10014999991000.html</link>
                          <pubDate>Wed, 23 Dec 2026 09:00:00 +0900</pubDate>
                          <description>日本国内の企業で、生成AIを日報作成や翻訳業務に活用する動きが広がっています。</description>
                        </item>
                      </channel>
                    </rss>
                    """;
            byte[] bytes = rssXml.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/rss+xml; charset=UTF-8");
            exchange.getResponseHeaders().set("ETag", "\"nhk-v1\"");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockNhk.start();

        AtomicBoolean failCohere = new AtomicBoolean(false);
        AtomicReference<String> lastCohereBody = new AtomicReference<>();
        HttpServer mockCohere = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            lastCohereBody.set(reqBody);
            if (failCohere.get()) {
                byte[] err = "{\"error\":\"upstream overloaded\"}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(500, err.length);
                exchange.getResponseBody().write(err);
                exchange.close();
                return;
            }

            String innerJson;
            if (reqBody.contains("officialNewsSource")) {
                innerJson = objectMapper.writeValueAsString(Map.of(
                        "title", "Doanh nghiệp Nhật mở rộng ứng dụng AI tạo sinh",
                        "topic", "NHK · 経済・AI",
                        "japaneseText", "日本国内の企業で生成AIを翻訳や日報作成に活用する動きが広がっています。",
                        "japaneseRuby", "日本国内[にほんこくない]の企業[きぎょう]で生成[せいせい]AIを翻訳[ほんやく]や日報作成[にっぽうさくせい]に活用[かつよう]する動[うご]きが広[ひろ]がっています。",
                        "modelTranslation", "Tại các doanh nghiệp Nhật Bản, xu hướng ứng dụng AI tạo sinh vào dịch thuật và viết báo cáo ngày đang lan rộng.",
                        "hints", List.of(Map.of("term", "生成AI", "reading", "せいせいエーアイ", "meaning", "AI tạo sinh")),
                        "grammarPoints", List.of(Map.of(
                                "pattern", "〜動きが広がっている",
                                "reading", "うごきがひろがっている",
                                "level", "N3",
                                "meaning", "Xu hướng/phong trào ... đang lan rộng",
                                "usage", "V辞書形 + 動きが広がっている",
                                "example", "リモートワークを導入する動きが広がっている。"
                        ))
                ));
            } else {
                innerJson = objectMapper.writeValueAsString(Map.of(
                        "title", "Tác động của văn hóa làm việc linh hoạt",
                        "topic", "Xã hội & Công việc",
                        "japaneseText", "柔軟な働き方は生産性を高める一方で、チーム内の連携方法を見直す必要がある。",
                        "japaneseRuby", "柔軟[じゅうなん]な働[はたら]き方[かた]は生産性[せいさんせい]を高[たか]める一方[いっぽう]で、チーム内[ない]の連携方法[れんけいほうほう]を見直[みなお]す必要[ひつよう]がある。",
                        "modelTranslation", "Cách làm việc linh hoạt giúp nâng cao năng suất, mặt khác cần xem xét lại phương thức phối hợp trong nhóm.",
                        "hints", List.of(Map.of("term", "柔軟", "reading", "じゅうなん", "meaning", "linh hoạt")),
                        "grammarPoints", List.of(Map.of(
                                "pattern", "〜一方で",
                                "reading", "いっぽうで",
                                "level", "N3",
                                "meaning", "Mặt khác thì...",
                                "usage", "V辞書形 + 一方で",
                                "example", "便利な一方で課題もある。"
                        ))
                ));
            }

            byte[] bytes = objectMapper.writeValueAsBytes(Map.of(
                    "choices", List.of(Map.of("message", Map.of("content", innerJson)))
            ));
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockCohere.start();

        try {
            int nhkPort = mockNhk.getAddress().getPort();
            japaneseNewsService.setFeedSourcesForTesting(List.of(
                    new JapaneseNewsService.FeedSource("nhk-test", "NHK NEWS WEB", "主要ニュース",
                            "http://127.0.0.1:" + nhkPort + "/rss/news/cat0.xml")
            ));

            aiAnalysisService.setApiKeyForTesting("cohere-trans-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + mockCohere.getAddress().getPort() + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            // 4. 1st exercise today (tanbun, N2) -> FREE
            mockMvc.perform(post("/api/translation/generate")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("{\"jlptLevel\":\"N2\",\"passageType\":\"tanbun\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.passageType").value("tanbun"))
                    .andExpect(jsonPath("$.topic").value("Xã hội & Công việc"))
                    .andExpect(jsonPath("$.hasFurigana").value(true))
                    .andExpect(jsonPath("$.japaneseRubyText").value(Matchers.containsString("柔軟[じゅうなん]")))
                    .andExpect(jsonPath("$.coinsSpent").value(0))
                    .andExpect(jsonPath("$.dailyUsedCount").value(1))
                    .andExpect(jsonPath("$.dailyFreeRemaining").value(1))
                    .andExpect(jsonPath("$.nextRequiresCoins").value(false));

            // 5. 2nd exercise today (news, N3) -> fetches official NHK RSS + FREE (uses last free slot)
            mockMvc.perform(post("/api/translation/generate")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("{\"jlptLevel\":\"N3\",\"passageType\":\"news\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.passageType").value("news"))
                    .andExpect(jsonPath("$.passageTypeLabel").value("Bài báo Nhật"))
                    .andExpect(jsonPath("$.sourceName").value("NHK NEWS WEB"))
                    .andExpect(jsonPath("$.sourceUrl").value("https://www3.nhk.or.jp/news/html/20261223/k10014999991000.html"))
                    .andExpect(jsonPath("$.hasFurigana").value(true))
                    .andExpect(jsonPath("$.coinsSpent").value(0))
                    .andExpect(jsonPath("$.dailyUsedCount").value(2))
                    .andExpect(jsonPath("$.dailyFreeRemaining").value(0))
                    .andExpect(jsonPath("$.nextRequiresCoins").value(true));

            assertEquals(1, nhkHits.get(), "NHK official RSS feed must be fetched");
            assertTrue(lastCohereBody.get().contains("officialNewsSource"), "Cohere prompt must include real NHK news source");

            // 6. 3rd exercise today with 0 xu -> rejected with 400 BEFORE calling AI
            mockMvc.perform(post("/api/translation/generate")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("{\"jlptLevel\":\"N1\",\"passageType\":\"chobun\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value(Matchers.containsString("100 xu")));

            // 7. Credit 150 xu -> if AI fails (HTTP 500), coins MUST NOT be deducted!
            UserRewardWallet wallet = walletRepository.findByUserId(user.getId())
                    .orElseGet(() -> new UserRewardWallet(user.getId()));
            wallet.addPoints(150, false);
            walletRepository.save(wallet);

            failCohere.set(true);
            mockMvc.perform(post("/api/translation/generate")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("{\"jlptLevel\":\"N1\",\"passageType\":\"chobun\"}"))
                    .andExpect(status().isBadGateway());
            assertEquals(150, walletRepository.findByUserId(user.getId()).orElseThrow().getPointsBalance(),
                    "Coins must NOT be deducted when AI generation fails");

            // 8. When AI succeeds on 3rd exercise -> deducts 100 xu (150 -> 50)
            failCohere.set(false);
            mockMvc.perform(post("/api/translation/generate")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("{\"jlptLevel\":\"N1\",\"passageType\":\"chobun\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.passageType").value("chobun"))
                    .andExpect(jsonPath("$.jlptLevel").value("N1"))
                    .andExpect(jsonPath("$.coinsSpent").value(100))
                    .andExpect(jsonPath("$.pointsBalance").value(50))
                    .andExpect(jsonPath("$.dailyUsedCount").value(3))
                    .andExpect(jsonPath("$.nextRequiresCoins").value(true));

            // 9. Verify all filter combinations: date, type, level, status
            String todayStr = LocalDate.now().toString();
            mockMvc.perform(get("/api/translation/month")
                            .param("date", todayStr).session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.cards.length()").value(3));

            mockMvc.perform(get("/api/translation/month")
                            .param("date", yesterday.toString()).session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.cards.length()").value(1))
                    .andExpect(jsonPath("$.cards[0].title").value("Bài lịch sử đã chấm"));

            mockMvc.perform(get("/api/translation/month")
                            .param("month", "ALL").param("type", "news").session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.cards.length()").value(1))
                    .andExpect(jsonPath("$.cards[0].sourceName").value("NHK NEWS WEB"));

            mockMvc.perform(get("/api/translation/month")
                            .param("month", "ALL").param("level", "N1").session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.cards.length()").value(1))
                    .andExpect(jsonPath("$.cards[0].passageType").value("chobun"));

            mockMvc.perform(get("/api/translation/month")
                            .param("month", "ALL").param("status", "graded").session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.cards.length()").value(1))
                    .andExpect(jsonPath("$.cards[0].graded").value(true));

            mockMvc.perform(get("/api/translation/month")
                            .param("month", "ALL").param("status", "ungraded").session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.cards.length()").value(3));
        } finally {
            mockNhk.stop(0);
            mockCohere.stop(0);
        }
    }

    @Test
    void fastBreakdownUsesNonReasoningModelAndStaticAssetsExposeNewControls() throws Exception {
        MvcResult reg = register("fast-breakdown@example.com", "Lan");
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(reg.getResponse().getContentAsString()).path("csrfToken").asString();

        AtomicReference<String> requestedModel = new AtomicReference<>();
        HttpServer mockCohere = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            JsonNode reqNode = objectMapper.readTree(body);
            requestedModel.set(reqNode.path("model").asString(""));

            String innerJson = objectMapper.writeValueAsString(Map.of(
                    "translationVi", "Tôi thấy một đứa trẻ bò trên mặt đất trong công viên.",
                    "tokens", List.of(
                            Map.of("word", "地面", "reading", "じめん", "hanViet", "ĐỊA DIỆN", "meaningVi", "mặt đất", "partOfSpeech", "Danh từ"),
                            Map.of("word", "はう", "reading", "はう", "hanViet", "BÒ TRƯỜN", "meaningVi", "bò, trườn", "partOfSpeech", "Động từ")
                    )
            ));
            byte[] bytes = objectMapper.writeValueAsBytes(Map.of(
                    "choices", List.of(Map.of("message", Map.of("content", innerJson)))
            ));
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockCohere.start();

        try {
            aiAnalysisService.setApiKeyForTesting("cohere-fast-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + mockCohere.getAddress().getPort() + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            mockMvc.perform(post("/api/vocabulary/sentence-breakdown")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("{\"sentenceJa\":\"公園で地面をはう子供の姿を見ました。\",\"targetWord\":\"はう\",\"targetMeaningVi\":\"bò\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.source").value("Cohere (command-a-03-2025)"))
                    .andExpect(jsonPath("$.tokens[0].reading").value("じめん"))
                    .andExpect(jsonPath("$.tokens[0].hanViet").value("ĐỊA DIỆN"))
                    // Non-Kanji word MUST have hanViet stripped to empty string
                    .andExpect(jsonPath("$.tokens[1].hanViet").value(""));

            assertEquals("command-a-03-2025", requestedModel.get(),
                    "Sentence breakdown should use fast non-reasoning Cohere model first");
        } finally {
            mockCohere.stop(0);
        }

        // Verify updated static UI assets contain Furigana toggle, NHK news type, date picker, quota pill & smart 3s toggle
        mockMvc.perform(get("/pages/translation.html").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("trans-toggle-furigana")))
                .andExpect(content().string(Matchers.containsString("data-trans-type=\"news\"")))
                .andExpect(content().string(Matchers.containsString("trans-date-filter")))
                .andExpect(content().string(Matchers.containsString("trans-quota-pill")))
                .andExpect(content().string(Matchers.containsString("data-filter-type=\"news\"")))
                .andExpect(content().string(Matchers.containsString("data-filter-status=\"graded\"")));

        mockMvc.perform(get("/js/translation.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("renderJapaneseWithFuriganaHtml")))
                .andExpect(content().string(Matchers.containsString("kotoba_trans_furigana")))
                .andExpect(content().string(Matchers.containsString("syncTranslationQuotaFromPayload")));

        mockMvc.perform(get("/js/quizlet-anki-studio.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("prefetchCurrentStudioBreakdown")))
                .andExpect(content().string(Matchers.containsString("data-learn-auto-toggle")))
                .andExpect(content().string(Matchers.containsString("learnAutoWaitingBreakdown")));
    }

    @Test
    void kuromojiAnnotatesFuriganaAutomaticallyAndPedagogicalGradingWithJlptColorsWorks() throws Exception {
        // 1. Direct Kuromoji Furigana unit checks (okurigana alignment + line breaks + non-Kanji preservation)
        String annotated = furiganaService.annotateRuby("新しいシステムで障害を切り分ける。\nAIを活用する働き方。");
        assertTrue(annotated.contains("新[あたら]しい"), "Okurigana on adjective should stay outside brackets: " + annotated);
        assertTrue(annotated.contains("切[き]り分[わ]ける") || (annotated.contains("切[き]り") && annotated.contains("分[わ]ける")),
                "Compound verb okurigana should align cleanly: " + annotated);
        assertTrue(annotated.contains("AI"), "Latin letters must stay untouched: " + annotated);
        assertTrue(annotated.contains("\n"), "Line breaks must be preserved");
        assertTrue(annotated.contains("働[はたら]き"), "Working noun okurigana should align cleanly: " + annotated);

        // 2. Old DB exercise with NULL japaneseRubyText still gets Kuromoji Furigana automatically on GET
        MvcResult reg = register("pedagogy-jlpt@example.com", "Minh");
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(reg.getResponse().getContentAsString()).path("csrfToken").asString();
        AppUser user = appUserRepository.findByEmail("pedagogy-jlpt@example.com").orElseThrow();

        TranslationExercise legacy = new TranslationExercise(
                user.getId(), LocalDate.now(), "N2", "short", "Ứng phó sự cố hệ thống",
                "本番環境で障害が発生した際は、推測に頼らずログを基に原因を切り分けるべきだ。",
                "[]", "Khi xảy ra sự cố trên môi trường production, cần khoanh vùng nguyên nhân dựa trên log thay vì suy đoán.",
                "[]", false
        );
        legacy = translationExerciseRepository.save(legacy);

        mockMvc.perform(get("/api/translation/exercises/" + legacy.getId()).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasFurigana").value(true))
                .andExpect(jsonPath("$.japaneseRubyText").value(Matchers.containsString("障害[しょうがい]")));

        // 3. Pedagogical grading: 4-criteria rubric, praisePoints, keyTakeaway, severity ordering, JLPT N5-N1 vocab
        HttpServer mockCohere = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            String innerJson = objectMapper.writeValueAsString(Map.of(
                    "score", 86,
                    "rubric", Map.of("accuracy", 90, "grammar", 84, "naturalness", 82, "terminology", 88),
                    "overallFeedback", "Bạn đã truyền đạt đúng ý cốt lõi, chỉ cần đổi sang thể chủ động để câu tự nhiên hơn.",
                    "praisePoints", List.of("Hiểu chính xác quan hệ đối lập giữa 'dựa vào log' và 'suy đoán'."),
                    "keyTakeaway", "Khi dịch 〜べきだ sang tiếng Việt công sở/IT, ưu tiên cấu trúc chủ động 'cần / nên...' thay vì bị động 'phải được...'.",
                    "revisedTranslation", "Khi sự cố xảy ra trên môi trường production, cần khoanh vùng nguyên nhân dựa trên log thay vì suy đoán.",
                    // Intentionally out-of-order severities to verify backend sorts error -> naturalness -> tip
                    "corrections", List.of(
                            Map.of("severity", "tip", "category", "Thuật ngữ IT", "japaneseAnchor", "ログ",
                                    "original", "nhật ký", "replacement", "log", "reason", "Trong môi trường IT, giữ nguyên từ 'log' tự nhiên và chính xác hơn."),
                            Map.of("severity", "error", "category", "Sắc thái từ vựng", "japaneseAnchor", "障害",
                                    "original", "lỗi", "replacement", "sự cố", "reason", "障害 chỉ sự cố hệ thống mức vận hành, nặng hơn 'lỗi' thông thường."),
                            Map.of("severity", "naturalness", "category", "Ngữ pháp & sắc thái", "japaneseAnchor", "切り分けるべきだ",
                                    "original", "phải được tách biệt", "replacement", "cần khoanh vùng", "reason", "Thể chủ động giúp truyền tải sắc thái khuyến nghị của 〜べきだ mượt hơn.")
                    ),
                    "vocabulary", List.of(
                            Map.of("word", "障害", "reading", "しょうがい", "hanViet", "CHƯỚNG HẠI", "jlptLevel", "N2", "meaningVi", "sự cố hệ thống", "partOfSpeech", "Danh từ"),
                            Map.of("word", "原因", "reading", "げんいん", "hanViet", "NGUYÊN NHÂN", "jlptLevel", "N4", "meaningVi", "nguyên nhân", "partOfSpeech", "Danh từ"),
                            Map.of("word", "推測", "reading", "すいそく", "hanViet", "SUY TRẮC", "jlptLevel", "N1", "meaningVi", "suy đoán", "partOfSpeech", "Danh từ"),
                            Map.of("word", "ログ", "reading", "ろぐ", "hanViet", "NHẬT KÝ", "jlptLevel", "N3", "meaningVi", "nhật ký hệ thống (log)", "partOfSpeech", "Danh từ")
                    ),
                    "grammarPoints", List.of(
                            Map.of("pattern", "〜を基に", "reading", "をもとに", "level", "N2", "meaning", "Dựa trên cơ sở...", "usage", "N + を基に", "example", "ログを基に調べる。")
                    )
            ));
            byte[] bytes = objectMapper.writeValueAsBytes(Map.of(
                    "choices", List.of(Map.of("message", Map.of("content", innerJson)))
            ));
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockCohere.start();

        try {
            aiAnalysisService.setApiKeyForTesting("cohere-pedagogy-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + mockCohere.getAddress().getPort() + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            mockMvc.perform(post("/api/translation/exercises/" + legacy.getId() + "/grade")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("{\"userTranslation\":\"Khi lỗi xảy ra trên production, nguyên nhân phải được tách biệt dựa trên nhật ký thay vì phỏng đoán.\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.score").value(86))
                    .andExpect(jsonPath("$.rubric.accuracy").value(90))
                    .andExpect(jsonPath("$.rubric.naturalness").value(82))
                    .andExpect(jsonPath("$.praisePoints.length()").value(1))
                    .andExpect(jsonPath("$.keyTakeaway").value(Matchers.containsString("〜べきだ")))
                    // Sorted: error first, naturalness second, tip third
                    .andExpect(jsonPath("$.corrections[0].severity").value("error"))
                    .andExpect(jsonPath("$.corrections[0].japaneseAnchor").value("障害"))
                    .andExpect(jsonPath("$.corrections[0].replacement").value("sự cố"))
                    .andExpect(jsonPath("$.corrections[1].severity").value("naturalness"))
                    .andExpect(jsonPath("$.corrections[2].severity").value("tip"))
                    // Multi-level JLPT vocabulary with non-Kanji hanViet stripped cleanly
                    .andExpect(jsonPath("$.vocabulary.length()").value(4))
                    .andExpect(jsonPath("$.vocabulary[0].jlptLevel").value("N2"))
                    .andExpect(jsonPath("$.vocabulary[1].jlptLevel").value("N4"))
                    .andExpect(jsonPath("$.vocabulary[2].jlptLevel").value("N1"))
                    .andExpect(jsonPath("$.vocabulary[3].jlptLevel").value("N3"))
                    .andExpect(jsonPath("$.vocabulary[3].hanViet").value(""));
        } finally {
            mockCohere.stop(0);
        }

        // 4. Static UI verification for JLPT colors & inline diff controls
        mockMvc.perform(get("/pages/translation.html").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("trans-toggle-jlpt-colors")))
                .andExpect(content().string(Matchers.containsString("trans-jlpt-legend")))
                .andExpect(content().string(Matchers.containsString("trans-word-inspector")));

        mockMvc.perform(get("/js/translation.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("JLPT_LEVEL_META")))
                .andExpect(content().string(Matchers.containsString("buildInlineDiffHtml")))
                .andExpect(content().string(Matchers.containsString("trans-takeaway-card")));
    }

    @Test
    void aiChatEnforcesTenFreePromptsPerDayAndCharges100CoinsThereafterAndFloatingWidgetAssetsExist() throws Exception {
        MvcResult reg = register("ai-quota@example.com", "Khánh");
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(reg.getResponse().getContentAsString()).path("csrfToken").asString();
        AppUser user = appUserRepository.findByEmail("ai-quota@example.com").orElseThrow();

        // 1. Fresh daily quota starts at 0/10 free
        mockMvc.perform(get("/api/ai/chat/quota").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dailyFreeLimit").value(10))
                .andExpect(jsonPath("$.dailyUsedCount").value(0))
                .andExpect(jsonPath("$.dailyFreeRemaining").value(10))
                .andExpect(jsonPath("$.extraCostCoins").value(100))
                .andExpect(jsonPath("$.nextRequiresCoins").value(false));

        // Seed 9 prompts already used today so next prompt is the 10th (last free)
        AiChatDailyUsage usage = new AiChatDailyUsage(user.getId(), LocalDate.now());
        for (int i = 0; i < 9; i++) {
            usage.increment(false);
        }
        aiChatDailyUsageRepository.save(usage);

        MvcResult convRes = mockMvc.perform(post("/api/ai/conversations")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON).content("{}"))
                .andExpect(status().isOk())
                .andReturn();
        long convId = objectMapper.readTree(convRes.getResponse().getContentAsString()).path("id").asLong();

        AtomicBoolean failCohere = new AtomicBoolean(false);
        AtomicInteger cohereCalls = new AtomicInteger();
        HttpServer mockCohere = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            cohereCalls.incrementAndGet();
            if (failCohere.get()) {
                byte[] err = "{\"error\":\"temp error\"}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(500, err.length);
                exchange.getResponseBody().write(err);
                exchange.close();
                return;
            }
            byte[] bytes = objectMapper.writeValueAsBytes(Map.of(
                    "choices", List.of(Map.of("message", Map.of("content", "は là trợ từ chỉ chủ đề, còn が nhấn mạnh chủ ngữ.")))
            ));
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockCohere.start();

        try {
            aiAnalysisService.setApiKeyForTesting("cohere-chat-quota-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + mockCohere.getAddress().getPort() + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            // 2. 10th prompt today -> FREE (coinsSpent=0, nextRequiresCoins=true)
            mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .multipart("/api/ai/conversations/" + convId + "/messages")
                            .param("message", "Phân biệt は và が")
                            .param("requestId", java.util.UUID.randomUUID().toString())
                            .session(session).header("X-CSRF-TOKEN", csrf))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.coinsSpent").value(0))
                    .andExpect(jsonPath("$.quota.dailyUsedCount").value(10))
                    .andExpect(jsonPath("$.quota.dailyFreeRemaining").value(0))
                    .andExpect(jsonPath("$.quota.nextRequiresCoins").value(true));

            // 3. Deleting conversation does NOT reset daily quota!
            mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .delete("/api/ai/conversations/" + convId)
                            .session(session).header("X-CSRF-TOKEN", csrf))
                    .andExpect(status().isOk());

            mockMvc.perform(get("/api/ai/chat/quota").session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.dailyUsedCount").value(10))
                    .andExpect(jsonPath("$.nextRequiresCoins").value(true));

            MvcResult convRes2 = mockMvc.perform(post("/api/ai/conversations")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON).content("{}"))
                    .andExpect(status().isOk())
                    .andReturn();
            long convId2 = objectMapper.readTree(convRes2.getResponse().getContentAsString()).path("id").asLong();

            // 4. 11th prompt with 0 xu -> rejected 400 BEFORE calling Cohere AI
            int callsBeforeReject = cohereCalls.get();
            mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .multipart("/api/ai/conversations/" + convId2 + "/messages")
                            .param("message", "Hỏi lượt thứ 11")
                            .param("requestId", java.util.UUID.randomUUID().toString())
                            .session(session).header("X-CSRF-TOKEN", csrf))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value(Matchers.containsString("10/10")))
                    .andExpect(jsonPath("$.error").value(Matchers.containsString("100 xu")));
            assertEquals(callsBeforeReject, cohereCalls.get(), "Must not call Cohere when coins insufficient");

            // 5. Credit 150 xu -> if Cohere fails (HTTP 500), coins MUST NOT be deducted and count stays 10
            UserRewardWallet wallet = walletRepository.findByUserId(user.getId())
                    .orElseGet(() -> new UserRewardWallet(user.getId()));
            wallet.addPoints(150, false);
            walletRepository.save(wallet);

            failCohere.set(true);
            mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .multipart("/api/ai/conversations/" + convId2 + "/messages")
                            .param("message", "Hỏi lúc AI lỗi")
                            .param("requestId", java.util.UUID.randomUUID().toString())
                            .session(session).header("X-CSRF-TOKEN", csrf))
                    .andExpect(status().isServiceUnavailable());
            assertEquals(150, walletRepository.findByUserId(user.getId()).orElseThrow().getPointsBalance(),
                    "Coins must not be deducted on AI chat failure");

            // 6. When Cohere succeeds on 11th prompt -> deducts 100 xu (150 -> 50)
            failCohere.set(false);
            mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .multipart("/api/ai/conversations/" + convId2 + "/messages")
                            .param("message", "Hỏi lượt 11 có đủ xu")
                            .param("requestId", java.util.UUID.randomUUID().toString())
                            .session(session).header("X-CSRF-TOKEN", csrf))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.coinsSpent").value(100))
                    .andExpect(jsonPath("$.pointsBalance").value(50))
                    .andExpect(jsonPath("$.quota.dailyUsedCount").value(11))
                    .andExpect(jsonPath("$.quota.nextRequiresCoins").value(true));
        } finally {
            mockCohere.stop(0);
        }

        // 7. Static floating widget & quota UI verification
        mockMvc.perform(get("/pages/shared-ui.html").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("ai-floating-widget")))
                .andExpect(content().string(Matchers.containsString("ai-fab-btn")))
                .andExpect(content().string(Matchers.containsString("ai-floating-panel")))
                .andExpect(content().string(Matchers.containsString("ai-fab-quota-badge")))
                .andExpect(content().string(Matchers.containsString("ai-widget-quota-pill")));

        mockMvc.perform(get("/pages/ai-tutor.html").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("ai-page-quota-pill")));

        mockMvc.perform(get("/js/ai-tutor.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("loadAiChatQuota")))
                .andExpect(content().string(Matchers.containsString("bindFloatingAiWidgetEvents")))
                .andExpect(content().string(Matchers.containsString("startFloatingOrbFollowLoop")));
    }
}
