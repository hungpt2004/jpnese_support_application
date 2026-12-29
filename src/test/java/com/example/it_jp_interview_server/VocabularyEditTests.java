package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.gamification.domain.UserRewardWallet;
import com.example.it_jp_interview_server.gamification.persistence.UserRewardWalletRepository;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class VocabularyEditTests {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AiAnalysisService aiAnalysisService;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private UserRewardWalletRepository walletRepository;

    @Value("${app.ai.api-key:}")
    private String configuredApiKey;

    private String originalBaseUrl;
    private String originalModel;

    @BeforeEach
    void captureAiConfig() {
        originalBaseUrl = aiAnalysisService.getBaseUrl();
        originalModel = aiAnalysisService.getModel();
    }

    @AfterEach
    void restoreAiConfig() {
        aiAnalysisService.setBaseUrlForTesting(originalBaseUrl);
        aiAnalysisService.setModelForTesting(originalModel);
        aiAnalysisService.setApiKeyForTesting(configuredApiKey);
    }

    @Test
    void renameVocabularyBookAndEditVocabularyCardWorkWithOwnershipAndValidation() throws Exception {
        String ownerEmail = "vocab-edit-owner-" + System.nanoTime() + "@example.com";
        MvcResult ownerReg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + ownerEmail + "\",\"name\":\"Owner\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession ownerSession = (MockHttpSession) ownerReg.getRequest().getSession(false);
        String ownerCsrf = (String) ownerSession.getAttribute("csrfToken");

        String otherEmail = "vocab-edit-other-" + System.nanoTime() + "@example.com";
        MvcResult otherReg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + otherEmail + "\",\"name\":\"Other\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession otherSession = (MockHttpSession) otherReg.getRequest().getSession(false);
        String otherCsrf = (String) otherSession.getAttribute("csrfToken");

        // Create two books
        MvcResult book1Res = mockMvc.perform(post("/api/vocabulary/books")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"Sổ N3 Cũ\",\"description\":\"Mô tả ban đầu\"}"))
                .andExpect(status().isOk())
                .andReturn();
        long book1Id = objectMapper.readTree(book1Res.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(post("/api/vocabulary/books")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"Sổ Giữ Chỗ\"}"))
                .andExpect(status().isOk());

        // Add two words into book1
        MvcResult word1Res = mockMvc.perform(post("/api/vocabulary")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "setName": "Sổ N3 Cũ",
                                  "japanese": "改善",
                                  "reading": "かいぜん",
                                  "vietnamese": "Cải tiến"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();
        long word1Id = objectMapper.readTree(word1Res.getResponse().getContentAsString()).path("id").asLong();

        MvcResult word2Res = mockMvc.perform(post("/api/vocabulary")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "setName": "Sổ N3 Cũ",
                                  "japanese": "仕様書",
                                  "reading": "しようしょ",
                                  "vietnamese": "Tài liệu đặc tả"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();
        long word2Id = objectMapper.readTree(word2Res.getResponse().getContentAsString()).path("id").asLong();

        // Rename book1 -> updates book record AND all 2 entries in it
        mockMvc.perform(put("/api/vocabulary/books/" + book1Id)
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"Sổ N3 IT Mới\",\"description\":\"Từ vựng cốt lõi dự án IT\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Sổ N3 IT Mới"))
                .andExpect(jsonPath("$.description").value("Từ vựng cốt lõi dự án IT"))
                .andExpect(jsonPath("$.oldName").value("Sổ N3 Cũ"))
                .andExpect(jsonPath("$.updatedEntries").value(2))
                .andExpect(jsonPath("$.entryCount").value(2));

        // Duplicate / blank / cross-user book rename validation
        mockMvc.perform(put("/api/vocabulary/books/" + book1Id)
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"Sổ Giữ Chỗ\"}"))
                .andExpect(status().isConflict());

        mockMvc.perform(put("/api/vocabulary/books/" + book1Id)
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"   \"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/vocabulary/books/" + book1Id)
                        .session(otherSession)
                        .header("X-CSRF-TOKEN", otherCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"Hack Name\"}"))
                .andExpect(status().isNotFound());

        // Edit word1: supplement Vietnamese meaning, Han-Viet, example sentence, and move book optionally
        mockMvc.perform(put("/api/vocabulary/" + word1Id)
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "japanese": "改善",
                                  "reading": "かいぜん",
                                  "hanViet": "CẢI THIỆN",
                                  "vietnamese": "Cải tiến, tối ưu quy trình",
                                  "example": "業務フローを改善します。(Cải thiện luồng công việc.)",
                                  "setName": "Sổ N3 IT Mới"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hanViet").value("CẢI THIỆN"))
                .andExpect(jsonPath("$.vietnamese").value("Cải tiến, tối ưu quy trình"))
                .andExpect(jsonPath("$.example").value("業務フローを改善します。(Cải thiện luồng công việc.)"))
                .andExpect(jsonPath("$.setName").value("Sổ N3 IT Mới"));

        // Verify GET /api/vocabulary returns renamed setName and supplemented fields cleanly
        MvcResult vocabListRes = mockMvc.perform(get("/api/vocabulary").session(ownerSession))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode listJson = objectMapper.readTree(vocabListRes.getResponse().getContentAsString());
        JsonNode foundWord1 = null;
        for (JsonNode node : listJson) {
            if (node.path("id").asLong() == word1Id) {
                foundWord1 = node;
                break;
            }
        }
        org.junit.jupiter.api.Assertions.assertNotNull(foundWord1);
        org.junit.jupiter.api.Assertions.assertEquals("Sổ N3 IT Mới", foundWord1.path("setName").asString());
        org.junit.jupiter.api.Assertions.assertEquals("CẢI THIỆN", foundWord1.path("hanViet").asString());
        org.junit.jupiter.api.Assertions.assertEquals("Cải tiến, tối ưu quy trình", foundWord1.path("vietnamese").asString());

        // Prevent renaming a card to a duplicate Japanese term, or cross-user edit
        mockMvc.perform(put("/api/vocabulary/" + word2Id)
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"japanese\":\"改善\"}"))
                .andExpect(status().isConflict());

        mockMvc.perform(put("/api/vocabulary/" + word1Id)
                        .session(otherSession)
                        .header("X-CSRF-TOKEN", otherCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"japanese\":\"改善\",\"vietnamese\":\"Hack\"}"))
                .andExpect(status().isNotFound());

        // Frontend markup and JS hooks exist
        mockMvc.perform(get("/pages/vocabulary.html").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("vocab-book-edit-modal")))
                .andExpect(content().string(Matchers.containsString("vocab-entry-edit-modal")))
                .andExpect(content().string(Matchers.containsString("edit-word-hanviet")))
                .andExpect(content().string(Matchers.containsString("edit-word-vietnamese")))
                .andExpect(content().string(Matchers.containsString("edit-word-example")));

        mockMvc.perform(get("/js/vocabulary.js").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("openEditBookModal")))
                .andExpect(content().string(Matchers.containsString("openEditWordModal")))
                .andExpect(content().string(Matchers.containsString("saveEditedBook")))
                .andExpect(content().string(Matchers.containsString("saveEditedWord")));
    }

    @Test
    void aiExampleGenerationRequires100CoinsAndChargesOnlyOnSuccess() throws Exception {
        String email = "ai-ex-coins-" + System.nanoTime() + "@example.com";
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Coin Tester\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        // 1. Fresh user (0 xu) -> rejected with 400 before calling AI
        mockMvc.perform(post("/api/vocabulary/ai/generate-example")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"japanese\":\"感染する\",\"reading\":\"かんせんする\",\"vietnamese\":\"bị lây nhiễm\"}"))
                .andExpect(status().isBadRequest());

        // 2. Seed wallet with 150 xu
        AppUser user = appUserRepository.findByEmail(email).orElseThrow();
        UserRewardWallet wallet = walletRepository.findByUserId(user.getId())
                .orElseGet(() -> new UserRewardWallet(user.getId()));
        wallet.addPoints(150, false);
        walletRepository.save(wallet);

        // 3. Mock Cohere server: first fail (500) -> must NOT deduct coins; then succeed (200) -> deducts 100 xu
        AtomicBoolean shouldFail = new AtomicBoolean(true);
        HttpServer mockCohere = HttpServer.create(new InetSocketAddress(0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            if (shouldFail.get()) {
                byte[] err = "{\"error\":\"upstream fail\"}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(500, err.length);
                exchange.getResponseBody().write(err);
                exchange.close();
                return;
            }
            String innerJson = objectMapper.writeValueAsString(Map.of(
                    "exampleJa", "パソコンがウイルスに感染する恐れがあります。",
                    "exampleVi", "Máy tính có nguy cơ bị nhiễm virus.",
                    "reading", "かんせんする",
                    "hanViet", "CẢM NHIỄM",
                    "vietnamese", "bị lây nhiễm"
            ));
            String coherePayload = objectMapper.writeValueAsString(Map.of(
                    "choices", List.of(Map.of("message", Map.of("content", innerJson)))
            ));
            byte[] bytes = coherePayload.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockCohere.start();

        try {
            int port = mockCohere.getAddress().getPort();
            aiAnalysisService.setApiKeyForTesting("cohere-test-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + port + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            // Upstream failure does not charge coins
            mockMvc.perform(post("/api/vocabulary/ai/generate-example")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("{\"japanese\":\"感染する\",\"reading\":\"かんせんする\",\"vietnamese\":\"bị lây nhiễm\"}"))
                    .andExpect(status().isServiceUnavailable());
            assertEquals(150, walletRepository.findByUserId(user.getId()).orElseThrow().getPointsBalance());

            // Success charges exactly 100 xu -> remaining 50 xu
            shouldFail.set(false);
            mockMvc.perform(post("/api/vocabulary/ai/generate-example")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("{\"japanese\":\"感染する\",\"reading\":\"かんせんする\",\"vietnamese\":\"bị lây nhiễm\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.exampleJa").value("パソコンがウイルスに感染する恐れがあります。"))
                    .andExpect(jsonPath("$.exampleVi").value("Máy tính có nguy cơ bị nhiễm virus."))
                    .andExpect(jsonPath("$.example").value(Matchers.containsString("パソコンがウイルスに感染する恐れがあります。")))
                    .andExpect(jsonPath("$.coinsSpent").value(100))
                    .andExpect(jsonPath("$.pointsBalance").value(50));

            assertEquals(50, walletRepository.findByUserId(user.getId()).orElseThrow().getPointsBalance());

            // Second call with only 50 xu left -> rejected with 400
            mockMvc.perform(post("/api/vocabulary/ai/generate-example")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("{\"japanese\":\"改善\",\"reading\":\"かいぜん\",\"vietnamese\":\"cải tiến\"}"))
                    .andExpect(status().isBadRequest());
        } finally {
            mockCohere.stop(0);
        }
    }

    @Test
    void sentenceBreakdownAndStreamlinedVocabularyUiAssetsWork() throws Exception {
        String email = "vocab-ui-check-" + System.nanoTime() + "@example.com";
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"UI Tester\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        // 1. Sentence breakdown fallback when AI is unconfigured
        aiAnalysisService.setApiKeyForTesting("");
        mockMvc.perform(post("/api/vocabulary/sentence-breakdown")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"sentenceJa\":\"ウイルスに感染する\",\"targetWord\":\"感染する\",\"targetMeaningVi\":\"bị nhiễm\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("Từ điển thẻ từ"))
                .andExpect(jsonPath("$.sentenceJa").value("ウイルスに感染する"))
                .andExpect(jsonPath("$.tokens[0].word").value("感染する"));

        // 2. Sentence breakdown with mocked Cohere API
        HttpServer mockCohere = HttpServer.create(new InetSocketAddress(0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            String innerJson = objectMapper.writeValueAsString(Map.of(
                    "translationVi", "Máy tính bị nhiễm virus.",
                    "tokens", List.of(
                            Map.of("word", "ウイルス", "reading", "ういるす", "hanViet", "", "meaningVi", "virus"),
                            Map.of("word", "感染する", "reading", "かんせんする", "hanViet", "CẢM NHIỄM", "meaningVi", "bị nhiễm")
                    )
            ));
            String coherePayload = objectMapper.writeValueAsString(Map.of(
                    "choices", List.of(Map.of("message", Map.of("content", innerJson)))
            ));
            byte[] bytes = coherePayload.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockCohere.start();

        try {
            int port = mockCohere.getAddress().getPort();
            aiAnalysisService.setApiKeyForTesting("cohere-breakdown-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + port + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            mockMvc.perform(post("/api/vocabulary/sentence-breakdown")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("{\"sentenceJa\":\"(コンピューター) ウイルスに感染する\",\"targetWord\":\"感染する\",\"targetMeaningVi\":\"nhiễm virus\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.source").value(Matchers.containsString("Cohere")))
                    .andExpect(jsonPath("$.translationVi").value("Máy tính bị nhiễm virus."))
                    .andExpect(jsonPath("$.tokens.length()").value(2))
                    .andExpect(jsonPath("$.tokens[1].hanViet").value("CẢM NHIỄM"));
        } finally {
            mockCohere.stop(0);
        }

        // 3. Static HTML/JS assertions for streamlined Flashcards, 4-game Hub, binary mastery, AI example, Cloze & context
        mockMvc.perform(get("/pages/vocabulary.html").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("manual-ai-example-btn")))
                .andExpect(content().string(Matchers.containsString("edit-word-ai-example-btn")))
                .andExpect(content().string(Matchers.containsString("game-difficulty-select")))
                .andExpect(content().string(Matchers.containsString("data-game-mode=\"meteor-defense\"")))
                .andExpect(content().string(Matchers.containsString("data-game-mode=\"boss-battle\"")))
                .andExpect(content().string(Matchers.containsString("data-game-mode=\"speed-quiz\"")))
                .andExpect(content().string(Matchers.containsString("data-game-mode=\"match-pairs\"")))
                .andExpect(content().string(Matchers.not(Matchers.containsString("data-game-mode=\"audio-blitz\""))))
                .andExpect(content().string(Matchers.not(Matchers.containsString("data-game-mode=\"memory-palace\""))))
                .andExpect(content().string(Matchers.not(Matchers.containsString("data-game-mode=\"typing-sprint\""))))
                .andExpect(content().string(Matchers.not(Matchers.containsString("data-game-mode=\"kana-scramble\""))))
                .andExpect(content().string(Matchers.not(Matchers.containsString("data-flashcard-mastery=\"PARTIAL\""))));

        mockMvc.perform(get("/js/vocabulary.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("VOCAB_ACTIVE_BOOK_STORAGE_KEY")))
                .andExpect(content().string(Matchers.containsString("kotobaSetActiveVocabBook")))
                .andExpect(content().string(Matchers.containsString("generateAiExampleForManualAdd")))
                .andExpect(content().string(Matchers.containsString("generateAiExampleForEditModal")));

        mockMvc.perform(get("/js/quizlet-anki-studio.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("startLearnAutoAdvance")))
                .andExpect(content().string(Matchers.containsString("buildExampleCloze")))
                .andExpect(content().string(Matchers.containsString("ensureSentenceBreakdown")));

        mockMvc.perform(get("/js/vocab-games.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("GAME_DIFFICULTY_PROFILES")))
                .andExpect(content().string(Matchers.containsString("ACTIVE_GAME_MODES")));
    }

    @Test
    void cohereReasoningBudgetAndLengthRetryRecoverCleanly() throws Exception {
        String email = "ai-reasoning-retry-" + System.nanoTime() + "@example.com";
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Retry Tester\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        AppUser user = appUserRepository.findByEmail(email).orElseThrow();
        UserRewardWallet wallet = new UserRewardWallet(user.getId());
        wallet.addPoints(120, false);
        walletRepository.save(wallet);

        AtomicInteger calls = new AtomicInteger(0);
        List<Integer> observedMaxTokens = Collections.synchronizedList(new ArrayList<>());

        HttpServer mockCohere = HttpServer.create(new InetSocketAddress(0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            observedMaxTokens.add(objectMapper.readTree(reqBody).path("max_tokens").asInt(-1));
            int attempt = calls.incrementAndGet();

            String coherePayload;
            if (attempt == 1) {
                // Simulate Cohere command-a-plus truncating inside reasoning_content (finish_reason=length)
                String thought = "The user gave a Japanese word. Let me think carefully without JSON yet...";
                coherePayload = objectMapper.writeValueAsString(Map.of(
                        "choices", List.of(Map.of(
                                "finish_reason", "length",
                                "message", Map.of(
                                        "role", "assistant",
                                        "content", thought,
                                        "reasoning_content", thought
                                )
                        ))
                ));
            } else {
                String innerJson = objectMapper.writeValueAsString(Map.of(
                        "exampleJa", "毎日の業務を少しずつ改善しています。",
                        "exampleVi", "Tôi đang cải thiện công việc hằng ngày từng chút một.",
                        "reading", "かいぜん",
                        "hanViet", "CẢI THIỆN",
                        "vietnamese", "cải tiến"
                ));
                coherePayload = objectMapper.writeValueAsString(Map.of(
                        "choices", List.of(Map.of(
                                "finish_reason", "stop",
                                "message", Map.of(
                                        "role", "assistant",
                                        "content", innerJson
                                )
                        ))
                ));
            }
            byte[] bytes = coherePayload.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockCohere.start();

        try {
            int port = mockCohere.getAddress().getPort();
            aiAnalysisService.setApiKeyForTesting("cohere-retry-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + port + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            mockMvc.perform(post("/api/vocabulary/ai/generate-example")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("{\"japanese\":\"改善\",\"reading\":\"かいぜん\",\"vietnamese\":\"cải tiến\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.exampleJa").value("毎日の業務を少しずつ改善しています。"))
                    .andExpect(jsonPath("$.exampleVi").value("Tôi đang cải thiện công việc hằng ngày từng chút một."))
                    .andExpect(jsonPath("$.coinsSpent").value(100))
                    .andExpect(jsonPath("$.pointsBalance").value(20));

            assertEquals(2, calls.get());
            assertTrue(observedMaxTokens.get(0) >= 4096, "First attempt must reserve reasoning headroom >= 4096");
            assertTrue(observedMaxTokens.get(1) > observedMaxTokens.get(0), "Retry must expand max_tokens budget");
            assertEquals(20, walletRepository.findByUserId(user.getId()).orElseThrow().getPointsBalance());
        } finally {
            mockCohere.stop(0);
        }
    }

    @Test
    void flashcardProgressPersistsAcrossLogoutRenameAndResetWithEnlargedHanVietUi() throws Exception {
        String email = "fc-progress-" + System.nanoTime() + "@example.com";
        String password = "Password123!";
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Learner FC\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session1 = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf1 = (String) session1.getAttribute("csrfToken");

        // Create book and add 3 vocabulary words
        MvcResult bookRes = mockMvc.perform(post("/api/vocabulary/books")
                        .session(session1)
                        .header("X-CSRF-TOKEN", csrf1)
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"SOUMATOME N2\"}"))
                .andExpect(status().isOk())
                .andReturn();
        long bookId = objectMapper.readTree(bookRes.getResponse().getContentAsString()).path("id").asLong();

        List<Long> wordIds = new ArrayList<>();
        for (String[] w : List.of(
                new String[]{"感染", "かんせん", "CẢM NHIỄM", "lây nhiễm"},
                new String[]{"改善", "かいぜん", "CẢI THIỆN", "cải tiến"},
                new String[]{"仕様", "しよう", "SĨ DẠNG", "đặc tả"})) {
            MvcResult wr = mockMvc.perform(post("/api/vocabulary")
                            .session(session1)
                            .header("X-CSRF-TOKEN", csrf1)
                            .contentType(APPLICATION_JSON)
                            .content("{\"setName\":\"SOUMATOME N2\",\"japanese\":\"" + w[0] + "\",\"reading\":\"" + w[1]
                                    + "\",\"hanViet\":\"" + w[2] + "\",\"vietnamese\":\"" + w[3] + "\"}"))
                    .andExpect(status().isOk())
                    .andReturn();
            wordIds.add(objectMapper.readTree(wr.getResponse().getContentAsString()).path("id").asLong());
        }

        // Save mid-study progress at card index 2 (card #3) with shuffled order
        String saveBody = objectMapper.writeValueAsString(Map.of(
                "bookKey", "SOUMATOME N2",
                "filterMode", "unlearned",
                "currentIndex", 2,
                "currentEntryId", wordIds.get(2),
                "totalCards", 3,
                "orderIds", List.of(String.valueOf(wordIds.get(0)), String.valueOf(wordIds.get(1)), String.valueOf(wordIds.get(2))),
                "completed", false
        ));
        mockMvc.perform(post("/api/vocabulary/flashcard-progress")
                        .session(session1)
                        .header("X-CSRF-TOKEN", csrf1)
                        .contentType(APPLICATION_JSON)
                        .content(saveBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookKey").value("SOUMATOME N2"))
                .andExpect(jsonPath("$.filterMode").value("unlearned"))
                .andExpect(jsonPath("$.currentIndex").value(2))
                .andExpect(jsonPath("$.currentEntryId").value(wordIds.get(2)))
                .andExpect(jsonPath("$.completed").value(false));

        // Simulate logout / session expiry by starting a fresh login session
        mockMvc.perform(post("/api/auth/logout")
                        .session(session1)
                        .header("X-CSRF-TOKEN", csrf1))
                .andExpect(status().isOk());

        MvcResult relogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session2 = (MockHttpSession) relogin.getRequest().getSession(false);
        String csrf2 = (String) session2.getAttribute("csrfToken");

        // Progress must survive logout/session expiry intact
        mockMvc.perform(get("/api/vocabulary/flashcard-progress").session(session2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.progressByBook['SOUMATOME N2'].currentIndex").value(2))
                .andExpect(jsonPath("$.progressByBook['SOUMATOME N2'].currentEntryId").value(wordIds.get(2)))
                .andExpect(jsonPath("$.progressByBook['SOUMATOME N2'].filterMode").value("unlearned"))
                .andExpect(jsonPath("$.progressByBook['SOUMATOME N2'].orderIds.length()").value(3));

        // Renaming the book migrates flashcard progress key cleanly
        mockMvc.perform(put("/api/vocabulary/books/" + bookId)
                        .session(session2)
                        .header("X-CSRF-TOKEN", csrf2)
                        .contentType(APPLICATION_JSON)
                        .content("{\"name\":\"SOUMATOME N2 Mới\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/vocabulary/flashcard-progress").session(session2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.progressByBook['SOUMATOME N2 Mới'].currentIndex").value(2))
                .andExpect(jsonPath("$.progressByBook['SOUMATOME N2']").doesNotExist());

        // Reset progress ("Học lại từ đầu") clears the saved state
        mockMvc.perform(delete("/api/vocabulary/flashcard-progress")
                        .param("bookKey", "SOUMATOME N2 Mới")
                        .session(session2)
                        .header("X-CSRF-TOKEN", csrf2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cleared").value(true));

        mockMvc.perform(get("/api/vocabulary/flashcard-progress").session(session2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.progressByBook['SOUMATOME N2 Mới']").doesNotExist());

        // Verify frontend markup, JS handlers, and enlarged Han-Viet CSS are served
        mockMvc.perform(get("/pages/vocabulary.html").session(session2))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("fc-resume-banner")))
                .andExpect(content().string(Matchers.containsString("fc-resume-continue-btn")))
                .andExpect(content().string(Matchers.containsString("fc-resume-restart-btn")))
                .andExpect(content().string(Matchers.containsString("card-restart-btn")));

        mockMvc.perform(get("/js/vocabulary.js").session(session2))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("resumeFlashcardFromSavedProgress")))
                .andExpect(content().string(Matchers.containsString("restartFlashcardFromBeginning")))
                .andExpect(content().string(Matchers.containsString("scheduleSaveFlashcardProgress")))
                .andExpect(content().string(Matchers.containsString("flushFlashcardProgressKeepalive")));

        mockMvc.perform(get("/css/enhancements.css").session(session2))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString(".fc-resume-banner")))
                .andExpect(content().string(Matchers.containsString(".fc-face.fc-back .fc-hanviet-badge")))
                .andExpect(content().string(Matchers.containsString(".test-input-script-warn")))
                .andExpect(content().string(Matchers.containsString(".learn-override-btn")));
    }

    @Test
    void semanticMeaningCheckAcceptsSynonymsCachesVerdictsAndServesSmartMatcher() throws Exception {
        // Unauthenticated requests are rejected (403 without CSRF, 401 with unauthenticated CSRF session)
        mockMvc.perform(post("/api/vocabulary/check-meanings")
                        .contentType(APPLICATION_JSON)
                        .content("{\"items\":[{\"id\":\"q1\",\"japanese\":\"見直す\",\"expectedMeaning\":\"xem lại, nhìn lại\",\"userAnswer\":\"rà soát lại\"}]}"))
                .andExpect(status().isForbidden());

        MockHttpSession unauthSession = new MockHttpSession();
        unauthSession.setAttribute("csrfToken", "anon-csrf");
        mockMvc.perform(post("/api/vocabulary/check-meanings")
                        .session(unauthSession)
                        .header("X-CSRF-TOKEN", "anon-csrf")
                        .contentType(APPLICATION_JSON)
                        .content("{\"items\":[{\"id\":\"q1\",\"japanese\":\"見直す\",\"expectedMeaning\":\"xem lại, nhìn lại\",\"userAnswer\":\"rà soát lại\"}]}"))
                .andExpect(status().isUnauthorized());

        String email = "semantic-check-" + System.nanoTime() + "@example.com";
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Tester\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        AtomicInteger aiHits = new AtomicInteger(0);
        HttpServer mockAi = HttpServer.create(new InetSocketAddress(0), 0);
        mockAi.createContext("/compatibility/v1/chat/completions", exchange -> {
            aiHits.incrementAndGet();
            String respJson = objectMapper.writeValueAsString(Map.of(
                    "choices", List.of(Map.of(
                            "message", Map.of(
                                    "content", "{\"results\":[{\"id\":\"q-sem-1\",\"correct\":true,\"reason\":\"Đồng nghĩa trực tiếp\"}]}"
                            )
                    ))
            ));
            byte[] bytes = respJson.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockAi.start();

        try {
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + mockAi.getAddress().getPort() + "/compatibility/v1");
            aiAnalysisService.setApiKeyForTesting("test-cohere-key");
            aiAnalysisService.setModelForTesting("command-a-03-2025");

            String payload = """
                    {
                      "items": [
                        {
                          "id": "q-sem-1",
                          "japanese": "レポートを仕上げる",
                          "expectedMeaning": "hoàn thành bài báo cáo",
                          "userAnswer": "hoàn tất việc làm report"
                        }
                      ]
                    }
                    """;

            mockMvc.perform(post("/api/vocabulary/check-meanings")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content(payload))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.aiAvailable").value(true))
                    .andExpect(jsonPath("$.results[0].id").value("q-sem-1"))
                    .andExpect(jsonPath("$.results[0].correct").value(true));

            // Second identical semantic check serves from cache without hitting Cohere again
            mockMvc.perform(post("/api/vocabulary/check-meanings")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content(payload))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.aiAvailable").value(true))
                    .andExpect(jsonPath("$.results[0].correct").value(true));

            assertEquals(1, aiHits.get());
        } finally {
            mockAi.stop(0);
        }

        // Verify smart client matcher & script warning helpers are served
        mockMvc.perform(get("/js/quizlet-anki-studio.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("evaluateMeaningAnswer")))
                .andExpect(content().string(Matchers.containsString("detectInputScriptMismatch")))
                .andExpect(content().string(Matchers.containsString("data-learn-override")))
                .andExpect(content().string(Matchers.containsString("data-test-override")));
    }
}
