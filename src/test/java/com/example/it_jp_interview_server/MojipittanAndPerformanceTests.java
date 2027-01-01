package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;
import com.example.it_jp_interview_server.vocabulary.service.DictionarySyncService;
import com.example.it_jp_interview_server.vocabulary.service.MojipittanDictionaryService;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class MojipittanAndPerformanceTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ProtectedDatasetService protectedDatasetService;

    @Test
    void mojipittanDictionaryValidationAndEtagNotModifiedWork() throws Exception {
        MvcResult dictRes = mockMvc.perform(get("/api/games/mojipittan/dictionary"))
                .andExpect(status().isOk())
                .andReturn();
        String dictEtag = dictRes.getResponse().getHeader(HttpHeaders.ETAG);
        Assertions.assertNotNull(dictEtag);
        JsonNode dictJson = objectMapper.readTree(dictRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        Assertions.assertTrue(dictJson.path("total").asInt() >= 100);
        Assertions.assertTrue(dictJson.path("words").isArray());

        mockMvc.perform(get("/api/games/mojipittan/dictionary").header(HttpHeaders.IF_NONE_MATCH, dictEtag))
                .andExpect(status().isNotModified());

        // Obtain CSRF token from /api/session, then register a fresh learner
        MockHttpSession session = new MockHttpSession();
        MvcResult sessionRes = mockMvc.perform(get("/api/session").session(session))
                .andExpect(status().isOk())
                .andReturn();
        String preCsrf = objectMapper.readTree(sessionRes.getResponse().getContentAsString()).path("csrfToken").asString();

        String regBody = """
                {
                  "email": "moji.tester.%d@example.com",
                  "name": "Moji Tester",
                  "password": "StrongPassword123!"
                }
                """.formatted(System.nanoTime());
        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                        .session(session)
                        .header("X-CSRF-TOKEN", preCsrf)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(regBody))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession authedSession = (MockHttpSession) regRes.getRequest().getSession(false);
        String csrf = (String) authedSession.getAttribute("csrfToken");

        // Kuromoji & dictionary validation
        MvcResult valRes = mockMvc.perform(post("/api/games/mojipittan/validate")
                        .session(authedSession)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"words\":[\"たまご\",\"でんしゃ\",\"zzzzz\"]}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode validNode = objectMapper.readTree(valRes.getResponse().getContentAsString(StandardCharsets.UTF_8)).path("valid");
        Assertions.assertTrue(validNode.has("たまご"));
        Assertions.assertTrue(validNode.has("でんしゃ"));
        Assertions.assertFalse(validNode.has("zzzzz"));

        // Verify ETags return 304 Not Modified on unchanged GET requests
        String[] etagEndpoints = {
                "/api/dashboard",
                "/api/vocabulary/books",
                "/api/vocabulary/flashcard-progress",
                "/api/rewards/summary",
                "/api/leaderboard?category=xp&limit=10",
                "/api/kanji/mastery",
                "/api/jlpt-mock/exams"
        };
        for (String endpoint : etagEndpoints) {
            MvcResult first = mockMvc.perform(get(endpoint).session(authedSession))
                    .andExpect(status().isOk())
                    .andReturn();
            String etag = first.getResponse().getHeader(HttpHeaders.ETAG);
            Assertions.assertNotNull(etag, "Expected ETag on " + endpoint);
            mockMvc.perform(get(endpoint).session(authedSession).header(HttpHeaders.IF_NONE_MATCH, etag))
                    .andExpect(status().isNotModified());
        }

        // Verify frontend integration assets
        mockMvc.perform(get("/index.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("id=\"sidebar-collapse-btn\"")))
                .andExpect(content().string(Matchers.containsString("id=\"desktop-sidebar-toggle\"")))
                .andExpect(content().string(Matchers.containsString("id=\"topbar-theme-toggle\"")))
                .andExpect(content().string(Matchers.containsString("/js/mojipittan.js")));

        mockMvc.perform(get("/pages/landing.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("id=\"landing-theme-toggle\"")));

        mockMvc.perform(get("/pages/vocabulary.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("data-game-mode=\"mojipittan\"")))
                .andExpect(content().string(Matchers.containsString("id=\"game-stage-mojipittan\"")))
                .andExpect(content().string(Matchers.containsString("id=\"moji-guide-panel\"")))
                .andExpect(content().string(Matchers.containsString("id=\"moji-save-book-select\"")))
                .andExpect(content().string(Matchers.containsString("data-game-mode=\"meteor-defense\" data-game-theme=\"starwars\" hidden")));

        mockMvc.perform(get("/pages/kanji.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("id=\"kanji-detail-panel\"")))
                .andExpect(content().string(Matchers.containsString("id=\"kanji-compound-book-select\"")))
                .andExpect(content().string(Matchers.not(Matchers.containsString("id=\"kanji-detail-modal\""))));

        mockMvc.perform(get("/js/mojipittan.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("setupMojipittanGame")))
                .andExpect(content().string(Matchers.containsString("handleMojipittanCellClick")))
                .andExpect(content().string(Matchers.containsString("syncMojipittanBooks")));

        mockMvc.perform(get("/js/quizlet-anki-studio.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("renderLearnFourOptionsExplain")))
                .andExpect(content().string(Matchers.containsString("function renderBreakdownBox(")))
                .andExpect(content().string(Matchers.not(Matchers.containsString("Tự chuyển sau ${Math.max(1, studio.learnAutoRemaining || 3)}s"))));

        mockMvc.perform(get("/pages/shared-ui.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("id=\"kotoba-dialog-modal\"")))
                .andExpect(content().string(Matchers.containsString("id=\"focus-quiz-overlay\"")))
                .andExpect(content().string(Matchers.containsString("id=\"fq-coin-pill\"")));

        MvcResult focusQuizRes = mockMvc.perform(get("/js/focus-quiz.js"))
                .andExpect(status().isOk())
                .andReturn();
        String focusQuizJs = focusQuizRes.getResponse().getContentAsString(StandardCharsets.UTF_8);
        Assertions.assertTrue(focusQuizJs.contains("window.kotobaFocusQuiz"));
        Assertions.assertTrue(focusQuizJs.contains("xu vừa kiếm được"));
        Assertions.assertFalse(focusQuizJs.contains("đốm lửa"));

        mockMvc.perform(get("/js/vocab-flashcards.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("FC_CHECKPOINT_BATCH_SIZE = 10")))
                .andExpect(content().string(Matchers.containsString("fcCheckpoint")));

        mockMvc.perform(get("/js/vocabulary.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("_vocabInFlightIsBg")))
                .andExpect(content().string(Matchers.not(Matchers.containsString("timeoutMs: 4000"))));

        mockMvc.perform(get("/js/app-core.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("portalModalsToBody")))
                .andExpect(content().string(Matchers.containsString("window.kotobaConfirm")))
                .andExpect(content().string(Matchers.containsString("window.kotobaPrompt")))
                .andExpect(content().string(Matchers.containsString("window.kotobaTheme")))
                .andExpect(content().string(Matchers.containsString("isTimeout = true")));

        mockMvc.perform(get("/css/enhancements.css"))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.not(Matchers.containsString(".view {\n  contain: layout style;"))));
    }

    @Test
    void mojipittanKuromojiFallbackUsesDictionaryMeanings() throws Exception {
        DictionarySyncService stubDict = new DictionarySyncService(null, null, null, null, objectMapper, "") {
            @Override
            public LookupResponse lookup(String rawWord, boolean quick) {
                if ("司".equals(rawWord) || "つかさ".equals(rawWord)) {
                    return new LookupResponse(java.util.Map.of(
                            "found", true,
                            "word", "司",
                            "meaningVi", "quan chức; người đứng đầu",
                            "hanViet", "TY",
                            "jlpt", java.util.List.of("jlpt-n1")
                    ), "\"etag-1\"", true);
                }
                return new LookupResponse(java.util.Map.of("found", false), "\"nf\"", true);
            }
        };

        MojipittanDictionaryService svc = new MojipittanDictionaryService(objectMapper, protectedDatasetService, stubDict);
        @SuppressWarnings("unchecked")
        java.util.Map<String, java.util.Map<String, String>> valid =
                (java.util.Map<String, java.util.Map<String, String>>) svc.validateCandidates(
                        java.util.List.of("つかさ", "つか", "ぬう")
                ).get("valid");

        Assertions.assertTrue(valid.containsKey("つかさ"));
        Assertions.assertEquals("司", valid.get("つかさ").get("word"));
        Assertions.assertEquals("quan chức; người đứng đầu", valid.get("つかさ").get("meaningVi"));
        Assertions.assertEquals("TY", valid.get("つかさ").get("hanViet"));
        Assertions.assertEquals("1", valid.get("つかさ").get("level"));

        // Conjugated form 'つか' -> baseForm 'つく' resolved locally from kanji_examples/dictionary without falling back to empty POS label
        Assertions.assertTrue(valid.containsKey("つか"));
        Assertions.assertFalse(valid.get("つか").get("meaningVi").startsWith("Từ tiếng Nhật hợp lệ"));
    }
}
