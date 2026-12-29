package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.career.service.NippoRuleService;
import com.example.it_jp_interview_server.career.service.NippoService;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class NippoCohereRuleTests {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AiAnalysisService aiAnalysisService;

    @Autowired
    private NippoRuleService nippoRuleService;

    @Autowired
    private AppUserRepository userRepository;

    @org.springframework.beans.factory.annotation.Value("${app.ai.api-key:}")
    private String configuredApiKey;

    private String originalBaseUrl;
    private String originalModel;

    @BeforeEach
    void captureAndResetCohereConfig() {
        originalBaseUrl = aiAnalysisService.getBaseUrl();
        originalModel = aiAnalysisService.getModel();
        nippoRuleService.setRuleDirForTesting(null);
    }

    @AfterEach
    void restoreCohereConfig() {
        aiAnalysisService.setBaseUrlForTesting(originalBaseUrl);
        aiAnalysisService.setModelForTesting(originalModel);
        aiAnalysisService.setApiKeyForTesting(configuredApiKey);
    }

    @Test
    void teachersCatalogQuickExportAndCohereCommandAPlusPromptWork() throws Exception {
        String email = "nippo.cohere." + System.nanoTime() + "@example.com";
        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content(String.format("{\"email\":\"%s\",\"name\":\"Minh\",\"password\":\"password123\"}", email)))
                .andExpect(status().isOk())
                .andReturn();

        MockHttpSession session = (MockHttpSession) regRes.getRequest().getSession(false);
        String csrf = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("csrfToken").asText();

        // 1. Teachers list loads all 5 Japanese teachers with Cohere config
        mockMvc.perform(get("/api/nippo/teachers").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aiProvider").value("Cohere"))
                .andExpect(jsonPath("$.aiModel").value("command-a-plus-05-2026"))
                .andExpect(jsonPath("$.teachers.length()").value(5))
                .andExpect(jsonPath("$.teachers[0].id").value("katsumata"))
                .andExpect(jsonPath("$.teachers[1].id").value("shiho"))
                .andExpect(jsonPath("$.teachers[2].id").value("itoga"))
                .andExpect(jsonPath("$.teachers[3].id").value("izokami"))
                .andExpect(jsonPath("$.teachers[4].id").value("kubota"));

        // 2. Teacher rule file content is readable for Katsumata & Shiho
        mockMvc.perform(get("/api/nippo/teachers/katsumata/rule").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasRuleFile").value(true))
                .andExpect(jsonPath("$.ruleText").value(org.hamcrest.Matchers.containsString("7 BƯỚC LOGIC")));

        // 3. Unconfigured AI_API_KEY -> 503 with clear Cohere error while Quick Template still works
        aiAnalysisService.setApiKeyForTesting("");
        mockMvc.perform(post("/api/nippo/2026-12-22/export")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "teacherId": "shiho",
                                  "companyName": "さくらIT株式会社",
                                  "reporterName": "グエン・ミン",
                                  "tasks": [{"timeSlot": "09:00～12:00", "task": "Dạy TTS", "progress": "100%", "note": "Học viên tích cực"}],
                                  "useAi": true
                                }
                                """))
                .andExpect(status().isServiceUnavailable());

        mockMvc.perform(post("/api/nippo/2026-12-22/export")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "teacherId": "shiho",
                                  "companyName": "さくらIT株式会社",
                                  "reporterName": "グエン・ミン",
                                  "studentCode": "EMP-09",
                                  "tasks": [{"timeSlot": "09:00～12:00", "task": "Dạy TTS", "assigner": "志保先生", "progress": "100%", "note": "Học viên trả lời tốt"}],
                                  "useAi": false
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.teacherId").value("shiho"))
                .andExpect(jsonPath("$.companyName").value("さくらIT株式会社"))
                .andExpect(jsonPath("$.reporterName").value("グエン・ミン"))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("会社名：さくらIT株式会社")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("氏名：グエン・ミン")));

        // 4. Mock Cohere Compatibility API (/compatibility/v1/chat/completions) with command-a-plus-05-2026
        AtomicReference<String> capturedAuth = new AtomicReference<>("");
        AtomicReference<String> capturedBody = new AtomicReference<>("");

        HttpServer mockCohere = HttpServer.create(new InetSocketAddress(0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            capturedAuth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            capturedBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));

            String innerJson = objectMapper.writeValueAsString(Map.of(
                    "nippoJapanese", "日報（2026年12月23日）\n会社名：さくらIT株式会社\n氏名：グエン・ミン\n1. 業務内容\n| 09:00～12:00 | 実習生指導 | 達成率100％ | 目標：15問中15問回答 |",
                    "summaryVietnamese", "Báo cáo ngày 23/12: Công ty Sakura IT - Nguyễn Minh.",
                    "missingHints", List.of("Nên ghi rõ tên giáo viên giao việc để đầy đủ 7 bước.")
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
            aiAnalysisService.setApiKeyForTesting("cohere-test-secret");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + port + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            mockMvc.perform(post("/api/nippo/2026-12-23/export")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("""
                                    {
                                      "teacherId": "katsumata",
                                      "companyName": "さくらIT株式会社",
                                      "reporterName": "グエン・ミン",
                                      "studentCode": "KS999",
                                      "tasks": [{
                                        "timeSlot": "09:00～12:00",
                                        "task": "Dạy TTS",
                                        "progress": "100%",
                                        "goal": "15/15 câu",
                                        "note": "Hoàn thành tốt"
                                      }],
                                      "issuesAndThoughts": "Cần giữ tốc độ luyện nghe.",
                                      "nextDayPlan": "Ôn ngữ pháp N4.",
                                      "useAi": true
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.teacherId").value("katsumata"))
                    .andExpect(jsonPath("$.provider").value(org.hamcrest.Matchers.containsString("Cohere (command-a-plus-05-2026)")))
                    .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("会社名：さくらIT株式会社")))
                    .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("氏名：グエン・ミン")))
                    .andExpect(jsonPath("$.generatedTranslation").value(org.hamcrest.Matchers.containsString("Sakura IT")))
                    .andExpect(jsonPath("$.missingHints[0]").value(org.hamcrest.Matchers.containsString("7 bước")));

            assertEquals("Bearer cohere-test-secret", capturedAuth.get());
            JsonNode sentJson = objectMapper.readTree(capturedBody.get());
            assertEquals("command-a-plus-05-2026", sentJson.path("model").asString());
            assertEquals("json_object", sentJson.path("response_format").path("type").asString());
            String systemText = sentJson.path("messages").get(0).path("content").asString("");
            String userText = sentJson.path("messages").get(1).path("content").asString("");
            assertTrue(systemText.contains("CẤU TRÚC 7 BƯỚC LOGIC BẮT BUỘC"));
            assertTrue(userText.contains("さくらIT株式会社"));
            assertTrue(userText.contains("グエン・ミン"));
            assertTrue(userText.contains("KS999"));

            AppUser user = userRepository.findByEmail(email).orElseThrow();
            assertEquals("さくらIT株式会社", user.getNippoCompanyName());
            assertEquals("グエン・ミン", user.getNippoJapaneseName());
            assertEquals("KS999", user.getNippoStudentCode());
            assertEquals("katsumata", user.getNippoTeacherId());

            for (String page : List.of("/pages/nippo.html", "/pages/interview.html", "/pages/mail.html")) {
                String html = mockMvc.perform(get(page))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString(StandardCharsets.UTF_8);
                assertFalse(html.contains("gpt-4o"), page + " must not mention gpt-4o");
                assertFalse(html.contains("Gemini"), page + " must not mention Gemini");
                assertFalse(html.contains("OpenAI"), page + " must not mention OpenAI");
            }
        } finally {
            mockCohere.stop(0);
        }
    }

    @Test
    void cohereResilientParserHandlesLeadingBracesUnescapedNewlinesAndPlainMarkdown() throws Exception {
        String email = "nippo.parser." + System.nanoTime() + "@example.com";
        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content(String.format("{\"email\":\"%s\",\"name\":\"Minh\",\"password\":\"password123\"}", email)))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) regRes.getRequest().getSession(false);
        String csrf = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("csrfToken").asText();

        AtomicReference<String> nextRawContent = new AtomicReference<>("");
        HttpServer mockCohere = HttpServer.create(new InetSocketAddress(0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            byte[] req = exchange.getRequestBody().readAllBytes();
            assertTrue(req.length > 0);
            String body = objectMapper.writeValueAsString(Map.of(
                    "choices", List.of(Map.of("message", Map.of("content", nextRawContent.get())))
            ));
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockCohere.start();

        try {
            int port = mockCohere.getAddress().getPort();
            aiAnalysisService.setApiKeyForTesting("cohere-parser-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + port + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            // Case 1: Leading prose starting with "{thoughts}" containing 't' right after '{' + unescaped literal newline inside JSON string!
            nextRawContent.set("""
                    Here is {thoughts: preparing} before the report:
                    ```json
                    {
                      "nippoJapanese": "日報（2026年12月22日）
                    会社名：さくらIT株式会社
                    氏名：グエン・ミン",
                      "summaryVietnamese": "Bản dịch sạch.",
                      "missingHints": []
                    }
                    ```
                    {trailing note}
                    """);

            mockMvc.perform(post("/api/nippo/2026-12-24/export")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("""
                                    {
                                      "teacherId": "katsumata",
                                      "companyName": "さくらIT株式会社",
                                      "reporterName": "グエン・ミン",
                                      "tasks": [{"timeSlot": "09:00～12:00", "task": "Dạy TTS", "progress": "100%"}],
                                      "useAi": true
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("会社名：さくらIT株式会社")))
                    .andExpect(jsonPath("$.generatedTranslation").value("Bản dịch sạch."));

            // Case 2: Pure Markdown Nippo without JSON wrapper -> recovered gracefully
            nextRawContent.set("""
                    日報（2026年12月25日）
                    会社名：さくらIT株式会社
                    1. 業務内容
                    | 09:00～12:00 | 指導 | OK | OK |
                    ---
                    ### Bản dịch tiếng Việt
                    Bản dịch ngày 25/12.
                    """);

            mockMvc.perform(post("/api/nippo/2026-12-25/export")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("""
                                    {
                                      "teacherId": "katsumata",
                                      "companyName": "さくらIT株式会社",
                                      "reporterName": "グエン・ミン",
                                      "tasks": [{"timeSlot": "09:00～12:00", "task": "Dạy TTS", "progress": "100%"}],
                                      "useAi": true
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("1. 業務内容")))
                    .andExpect(jsonPath("$.generatedTranslation").value(org.hamcrest.Matchers.containsString("Bản dịch ngày 25/12.")));
        } finally {
            mockCohere.stop(0);
        }
    }

    @Test
    void compactBulkImportAndCopyLargePublicBookOverOneThousandEntriesWorkFast() throws Exception {
        String authorEmail = "bulk.author." + System.nanoTime() + "@example.com";
        MvcResult authorReg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content(String.format("{\"email\":\"%s\",\"name\":\"Author\",\"password\":\"password123\"}", authorEmail)))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession authorSession = (MockHttpSession) authorReg.getRequest().getSession(false);
        String authorCsrf = objectMapper.readTree(authorReg.getResponse().getContentAsString()).get("csrfToken").asText();

        List<Map<String, String>> entries = new java.util.ArrayList<>(1200);
        for (int i = 1; i <= 1200; i++) {
            entries.add(Map.of(
                    "japanese", "単語一括" + i,
                    "reading", "たんごいっかつ" + i,
                    "hanViet", "ĐƠN NGỮ " + i,
                    "vietnamese", "Nghĩa thứ " + i,
                    "example", "例文 " + i
            ));
        }

        // 1. Compact bulk import inserts 1,200 rows via multi-row JDBC insert
        mockMvc.perform(post("/api/vocabulary/import/confirm")
                        .session(authorSession)
                        .header("X-CSRF-TOKEN", authorCsrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "setName", "Large Bulk Book",
                                "entries", entries,
                                "compact", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imported").value(1200))
                .andExpect(jsonPath("$.entries.length()").value(0));

        MvcResult booksRes = mockMvc.perform(get("/api/vocabulary/books").session(authorSession))
                .andExpect(status().isOk())
                .andReturn();
        long bookId = objectMapper.readTree(booksRes.getResponse().getContentAsString()).get(0).get("id").asLong();

        mockMvc.perform(post("/api/vocabulary/books/" + bookId + "/visibility")
                        .session(authorSession)
                        .header("X-CSRF-TOKEN", authorCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"isPublic\":true}"))
                .andExpect(status().isOk());

        // 2. Learner copies 1,200-word public book via bulk copy
        String learnerEmail = "bulk.learner." + System.nanoTime() + "@example.com";
        MvcResult learnerReg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content(String.format("{\"email\":\"%s\",\"name\":\"Learner\",\"password\":\"password123\"}", learnerEmail)))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession learnerSession = (MockHttpSession) learnerReg.getRequest().getSession(false);
        String learnerCsrf = objectMapper.readTree(learnerReg.getResponse().getContentAsString()).get("csrfToken").asText();

        mockMvc.perform(post("/api/community/books/" + bookId + "/save")
                        .session(learnerSession)
                        .header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.copiedCount").value(1200))
                .andExpect(jsonPath("$.sourceUsageCount").value(1));

        mockMvc.perform(get("/api/vocabulary").session(learnerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1200));
    }

    @Test
    void nippoComputesAchievementPercentFromGoalAndResultAndSupportsOptionalNextDayPlan() throws Exception {
        org.junit.jupiter.api.Assertions.assertEquals(
                "80%",
                com.example.it_jp_interview_server.career.service.NippoService.computeAchievementProgress("", "12/15 câu")
        );
        org.junit.jupiter.api.Assertions.assertEquals(
                "",
                com.example.it_jp_interview_server.career.service.NippoService.computeAchievementProgress("15 câu", "")
        );
        org.junit.jupiter.api.Assertions.assertEquals(
                "80%",
                com.example.it_jp_interview_server.career.service.NippoService.computeAchievementProgress("15 câu", "12 câu")
        );
        org.junit.jupiter.api.Assertions.assertEquals(
                "100%",
                com.example.it_jp_interview_server.career.service.NippoService.computeAchievementProgress("Hoàn thành giáo án", "Đã hoàn thành toàn bộ")
        );
        org.junit.jupiter.api.Assertions.assertEquals(
                "0%",
                com.example.it_jp_interview_server.career.service.NippoService.computeAchievementProgress("10 bài", "Chưa làm")
        );
        org.junit.jupiter.api.Assertions.assertEquals(
                "",
                com.example.it_jp_interview_server.career.service.NippoService.computeAchievementProgress("Họp đầu giờ", "Đã trao đổi")
        );

        String email = "nippo-auto-" + System.nanoTime() + "@example.com";
        org.springframework.test.web.servlet.MvcResult regResult = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Nippo Tester\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        org.springframework.mock.web.MockHttpSession session =
                (org.springframework.mock.web.MockHttpSession) regResult.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        String exportPayload = """
                {
                  "teacherId": "katsumata",
                  "companyName": "Toshiba",
                  "userJapaneseName": "Hung",
                  "useAi": false,
                  "tasks": [
                    {
                      "timeSlot": "09:00-10:00",
                      "task": "Kiểm tra từ vựng",
                      "goal": "Học viên trả lời 20 câu",
                      "note": "Đạt 16 câu"
                    }
                  ],
                  "goodPoints": "Tập trung tốt",
                  "improvementPoints": "Cần nói to hơn",
                  "hasNextDayPlan": false,
                  "nextDayPlan": "ignored text"
                }
                """;

        mockMvc.perform(post("/api/nippo/2026-12-26/export")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(exportPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tasks[0].progress").value("80%"))
                .andExpect(jsonPath("$.hasNextDayPlan").value(false))
                .andExpect(jsonPath("$.nextDayPlan").value(""))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("業務内容")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("達成率80%")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("感想・意見・提案（スタッフ）")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("翌営業日の予定"))))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("宛先："))));

        String shihoPayload = exportPayload.replace("\"katsumata\"", "\"shiho\"");
        mockMvc.perform(post("/api/nippo/2026-12-27/export")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(shihoPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasNextDayPlan").value(false))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("特になし（明日の予定はありません）")));

        mockMvc.perform(get("/pages/nippo.html").session(session))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("data-next-plan-choice")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("data-nippo-toggle=\"create\"")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("data-nippo-toggle=\"viewer\"")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("nippo-toggle-profile")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("nippo-toggle-translation")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("data-quick-progress"))));

        mockMvc.perform(get("/js/nippo.js").session(session))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("computeTaskAchievementPercent")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("setNippoSectionOpen")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("updateNippoCompactSummaries")));
    }

    @Test
    void katsumataAiPromptEnforcesCleanRuleLayoutAndStripsLeakedMarkdown() throws Exception {
        String email = "nippo.katsumata.ai." + System.nanoTime() + "@example.com";
        MvcResult regResult = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"name\":\"Hung\",\"password\":\"Password123!\"}"))
                .andExpect(status().isOk())
                .andReturn();
        MockHttpSession session = (MockHttpSession) regResult.getRequest().getSession(false);
        String csrf = (String) session.getAttribute("csrfToken");

        AtomicReference<String> capturedBody = new AtomicReference<>("");
        HttpServer mockCohere = HttpServer.create(new InetSocketAddress(0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            capturedBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String innerJson = objectMapper.writeValueAsString(Map.of(
                    "nippoJapanese", """
                            日報（2026年12月22日）

                            会社名：株式会社小森コーポレーション

                            氏名：ファム・チョン・フン

                            学生番号：KS25020028

                            業務内容
                            | 時間 | 業務内容 | 詳細 | 備考 |
                            | :--- | :--- | :--- | :--- |
                            | 09:00～12:00 | 実習生への日本語指導 | ニャイ先生の指示で指導しました。 | 目標：20問全問正解。 |

                            感想・意見・提案（スタッフ）

                            今日はニャイ先生の指示で指導し、**目的**は復習でした。

                            ---
                            ### Bản dịch tiếng Việt chi tiết để đối chiếu
                            Bản dịch thừa
                            """,
                    "summaryVietnamese", "Tóm tắt ngắn gọn báo cáo.",
                    "missingHints", List.of()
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
            aiAnalysisService.setApiKeyForTesting("cohere-test-secret");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + port + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            mockMvc.perform(post("/api/nippo/2026-12-22/export")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrf)
                            .contentType(APPLICATION_JSON)
                            .content("""
                                    {
                                      "teacherId": "katsumata",
                                      "companyName": "株式会社小森コーポレーション",
                                      "reporterName": "ファム・チョン・フン",
                                      "studentCode": "KS25020028",
                                      "workLocation": "出社",
                                      "tasks": [{
                                        "timeSlot": "09:00-12:00",
                                        "task": "Dạy TTS",
                                        "assigner": "cô Nhài",
                                        "goal": "Hoàn thành 20 câu ngữ pháp",
                                        "note": "Đạt 15/20 câu"
                                      }],
                                      "issuesAndThoughts": "Còn yếu từ vựng nên lần tới ôn trước.",
                                      "hasNextDayPlan": false,
                                      "useAi": true
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.tasks[0].progress").value("75%"))
                    .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("今日はニャイ先生の指示で指導し、目的は復習でした。")))
                    .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("**"))))
                    .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("Bản dịch thừa"))));

            JsonNode sent = objectMapper.readTree(capturedBody.get());
            assertEquals(0.2, sent.path("temperature").asDouble(), 0.001);
            String systemText = sent.path("messages").get(0).path("content").asString("");
            String userText = sent.path("messages").get(1).path("content").asString("");
            assertTrue(systemText.contains("TUYỆT ĐỐI KHÔNG tự thêm mục '翌営業日の予定'"));
            assertTrue(systemText.contains("ĐÚNG BỐ CỤC BÀI MẪU"));
            assertTrue(userText.contains("2026年12月22日"));
            assertFalse(userText.contains("workLocation"));
        } finally {
            mockCohere.stop(0);
        }
    }
}
