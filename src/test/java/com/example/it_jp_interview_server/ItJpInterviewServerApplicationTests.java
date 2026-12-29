package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.account.persistence.LoginActivityRepository;
import com.example.it_jp_interview_server.ai.persistence.AiChatMessageRepository;
import com.example.it_jp_interview_server.ai.persistence.AiConversationRepository;
import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.ai.service.AiConversationService;
import com.example.it_jp_interview_server.community.persistence.CommunityCommentRepository;
import com.example.it_jp_interview_server.community.persistence.CommunityFollowRepository;
import com.example.it_jp_interview_server.community.persistence.CommunityPostReactionRepository;
import com.example.it_jp_interview_server.community.persistence.CommunityPostRepository;
import com.example.it_jp_interview_server.community.persistence.CommunitySavedPostRepository;
import com.example.it_jp_interview_server.gamification.persistence.UserNotificationRepository;
import com.example.it_jp_interview_server.study.persistence.StudyRoomMemberRepository;
import com.example.it_jp_interview_server.study.persistence.StudyRoomRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyBookRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class ItJpInterviewServerApplicationTests {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository userRepository;

    @Autowired
    private AiChatMessageRepository aiChatMessageRepository;

    @Autowired
    private AiConversationRepository aiConversationRepository;

    @Autowired
    private AiConversationService aiConversationService;

    @Autowired
    private LoginActivityRepository loginActivityRepository;

    @Autowired
    private VocabularyEntryRepository vocabularyRepository;

    @Autowired
    private VocabularyBookRepository bookRepository;

    @Autowired
    private StudyRoomRepository studyRoomRepository;

    @Autowired
    private CommunityCommentRepository communityCommentRepository;

    @Autowired
    private CommunityFollowRepository communityFollowRepository;

    @Autowired
    private CommunityPostReactionRepository communityPostReactionRepository;

    @Autowired
    private CommunityPostRepository communityPostRepository;

    @Autowired
    private CommunitySavedPostRepository communitySavedPostRepository;

    @Autowired
    private StudyRoomMemberRepository studyRoomMemberRepository;

    @Autowired
    private UserNotificationRepository userNotificationRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DataSource dataSource;

    @BeforeEach
    void clearData() {
        aiChatMessageRepository.deleteAll();
        aiConversationRepository.deleteAll();
        communityCommentRepository.deleteAll();
        communityPostReactionRepository.deleteAll();
        communityFollowRepository.deleteAll();
        communitySavedPostRepository.deleteAll();
        communityPostRepository.deleteAll();
        studyRoomMemberRepository.deleteAll();
        studyRoomRepository.deleteAll();
        userNotificationRepository.deleteAll();
        bookRepository.deleteAll();
        vocabularyRepository.deleteAll();
        loginActivityRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void aiConversationsArePersistentAndPrivateToTheirOwner() throws Exception {
        MvcResult firstRegistration = register("ai-owner@example.com");
        MockHttpSession firstSession = (MockHttpSession) firstRegistration.getRequest().getSession(false);
        String firstCsrf = objectMapper.readTree(firstRegistration.getResponse().getContentAsString())
                .path("csrfToken").asString();

        MvcResult createdConversation = mockMvc.perform(post("/api/ai/conversations")
                        .session(firstSession)
                        .header("X-CSRF-TOKEN", firstCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Cuộc trò chuyện mới"))
                .andReturn();
        long conversationId = objectMapper.readTree(createdConversation.getResponse().getContentAsString())
                .path("id").asLong();

        mockMvc.perform(post("/api/ai/conversations")
                        .session(firstSession)
                        .header("X-CSRF-TOKEN", firstCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/ai/conversations").session(firstSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
        mockMvc.perform(get("/api/ai/conversations/" + conversationId).session(firstSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.messages").isEmpty());

        MvcResult secondRegistration = register("ai-other@example.com");
        MockHttpSession secondSession = (MockHttpSession) secondRegistration.getRequest().getSession(false);
        mockMvc.perform(get("/api/ai/conversations/" + conversationId).session(secondSession))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/ai/conversations").session(secondSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void aiConversationCanPersistLongAssistantResponses() {
        long userId = 987654L;
        long conversationId = ((Number) aiConversationService.create(userId).get("id")).longValue();
        String longAnswer = "回答".repeat(50_000);

        var savedMessage = aiConversationService.addAssistantMessage(userId, conversationId, longAnswer);

        assertEquals(longAnswer.length(), ((String) savedMessage.get("content")).length());
    }

    @Test
    void communityPostsSupportCommentsReactionsSavingFollowingAndOwnership() throws Exception {
        MvcResult ownerRegistration = register("community-owner@example.com");
        MockHttpSession ownerSession = (MockHttpSession) ownerRegistration.getRequest().getSession(false);
        JsonNode ownerData = objectMapper.readTree(ownerRegistration.getResponse().getContentAsString());
        String ownerCsrf = ownerData.path("csrfToken").asString();
        Long ownerId = userRepository.findByEmail("community-owner@example.com").orElseThrow().getId();

        MvcResult postResponse = mockMvc.perform(post("/api/community/posts")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"title":"Mẹo luyện đọc","body":"Đọc câu hỏi trước","linkUrl":"https://example.com/reading"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.linkHost").value("example.com"))
                .andReturn();
        long postId = objectMapper.readTree(postResponse.getResponse().getContentAsString()).path("id").asLong();

        MvcResult learnerRegistration = register("community-learner@example.com");
        MockHttpSession learnerSession = (MockHttpSession) learnerRegistration.getRequest().getSession(false);
        String learnerCsrf = objectMapper.readTree(learnerRegistration.getResponse().getContentAsString())
                .path("csrfToken").asString();

        mockMvc.perform(post("/api/community/posts/" + postId + "/reaction")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON).content("{\"reaction\":\"LIKE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.likeCount").value(1))
                .andExpect(jsonPath("$.myReaction").value("LIKE"));
        mockMvc.perform(post("/api/community/posts/" + postId + "/reaction")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON).content("{\"reaction\":\"LIKE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.likeCount").value(0))
                .andExpect(jsonPath("$.myReaction").value(""));
        mockMvc.perform(post("/api/community/posts/" + postId + "/reaction")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON).content("{\"reaction\":\"DISLIKE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dislikeCount").value(1))
                .andExpect(jsonPath("$.myReaction").value("DISLIKE"));
        mockMvc.perform(post("/api/community/posts/" + postId + "/reaction")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON).content("{\"reaction\":\"DISLIKE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dislikeCount").value(0));

        MvcResult commentResponse = mockMvc.perform(post("/api/community/posts/" + postId + "/comments")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON).content("{\"content\":\"Cảm ơn bạn!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("Cảm ơn bạn!"))
                .andReturn();
        long commentId = objectMapper.readTree(commentResponse.getResponse().getContentAsString()).path("id").asLong();
        mockMvc.perform(get("/api/community/posts/" + postId + "/comments").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].authorName").value("Test"));
        mockMvc.perform(put("/api/community/comments/" + commentId)
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON).content("{\"content\":\"Đã sửa bình luận\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("Đã sửa bình luận"));
        mockMvc.perform(delete("/api/community/comments/" + commentId)
                        .session(ownerSession).header("X-CSRF-TOKEN", ownerCsrf))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/community/comments/" + commentId)
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/community/users/" + ownerId + "/follow")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.following").value(true));
        mockMvc.perform(post("/api/community/users/" + ownerId + "/follow")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.following").value(false));
        mockMvc.perform(post("/api/community/users/" + ownerId + "/follow")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.following").value(true));
        mockMvc.perform(post("/api/community/posts/" + postId + "/save")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saved").value(true));
        mockMvc.perform(get("/api/community/posts?scope=saved").session(learnerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(postId))
                .andExpect(jsonPath("$[0].followingAuthor").value(true));
        mockMvc.perform(post("/api/community/posts/" + postId + "/save")
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saved").value(false));
        mockMvc.perform(get("/api/community/posts?scope=saved").session(learnerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(put("/api/community/posts/" + postId)
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"title\":\"Không thuộc quyền\",\"body\":\"Thử sửa\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/community/posts/" + postId)
                        .session(ownerSession).header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"title\":\"Mẹo luyện đọc cập nhật\",\"body\":\"Tìm từ khóa\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Mẹo luyện đọc cập nhật"));
        mockMvc.perform(delete("/api/community/posts/" + postId)
                        .session(learnerSession).header("X-CSRF-TOKEN", learnerCsrf))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/community/posts/" + postId)
                        .session(ownerSession).header("X-CSRF-TOKEN", ownerCsrf))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/community/posts").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void loginStreakUsesServerDateAndRecordsOnlyOneContributionPerDay() throws Exception {
        MvcResult registration = register("streak@example.com");
        MockHttpSession session = (MockHttpSession) registration.getRequest().getSession(false);
        JsonNode registered = objectMapper.readTree(registration.getResponse().getContentAsString());
        String csrfToken = registered.path("csrfToken").asString();

        mockMvc.perform(post("/api/auth/login")
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"email":"streak@example.com","password":"safe-password-123","deviceDate":"2099-12-31"}
                                """))
                .andExpect(status().isOk());

        JsonNode dashboard = objectMapper.readTree(mockMvc.perform(get("/api/dashboard").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        JsonNode streak = dashboard.path("streak");
        assertEquals(1, loginActivityRepository.count());
        assertEquals(1, streak.path("currentStreak").asInt());
        assertEquals(1, streak.path("longestStreak").asInt());
        assertEquals(1, streak.path("totalActiveDays").asInt());
        assertEquals(streak.path("today").asText(), streak.path("activeDates").get(0).asText());
        assertTrue(streak.path("activeToday").asBoolean());
        assertTrue(!csrfToken.isBlank());
    }

    @Test
    void registrationCreatesAccountAndPrivateVocabulary() throws Exception {
        MvcResult registration = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"email":"learner@example.com","name":"Mai","password":"safe-password-123"}
                                """))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode sessionBody = objectMapper.readTree(registration.getResponse().getContentAsString());
        MockHttpSession session = (MockHttpSession) registration.getRequest().getSession(false);
        String csrfToken = sessionBody.path("csrfToken").asString();
        assertNotEquals("safe-password-123", userRepository.findByEmail("learner@example.com").orElseThrow().getPasswordHash());

        mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"japanese":"要件定義","reading":"ようけんていぎ","vietnamese":"Định nghĩa yêu cầu"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.japanese").value("要件定義"));

        mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"japanese":"  要件定義  "}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").exists());

        mockMvc.perform(get("/api/vocabulary").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].vietnamese").value("Định nghĩa yêu cầu"));

        MvcResult secondRegistration = register("another-learner@example.com");
        MockHttpSession secondSession = (MockHttpSession) secondRegistration.getRequest().getSession(false);
        mockMvc.perform(get("/api/vocabulary").session(secondSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void protectedActionsRequireAuthenticationAndCsrfToken() throws Exception {
        mockMvc.perform(get("/api/vocabulary"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/vocabulary")
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"japanese":"要件定義"}
                                """))
                .andExpect(status().isForbidden());
    }

    @Test
    void sessionRetainsCsrfTokenAcrossPageRequests() throws Exception {
        MvcResult firstRequest = mockMvc.perform(get("/api/session"))
                .andExpect(status().isOk())
                .andReturn();

        MockHttpSession session = (MockHttpSession) firstRequest.getRequest().getSession(false);
        String csrfToken = objectMapper.readTree(firstRequest.getResponse().getContentAsString())
                .path("csrfToken").asString();
        assertTrue(session != null);
        mockMvc.perform(get("/api/session").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.csrfToken").value(csrfToken));
    }

    @Test
    void sessionSchemaCanBeInitializedRepeatedly() throws Exception {
        try (Connection connection = dataSource.getConnection()) {
            ClassPathResource schema = new ClassPathResource("session-schema-mysql.sql");
            ScriptUtils.executeSqlScript(connection, schema);
            ScriptUtils.executeSqlScript(connection, schema);
        }
    }

    @Test
    void cohereCompatibilityUsesConfiguredModelAndParsesChatCompletionJson() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicReference<String> requestBody = new AtomicReference<>();
        AtomicReference<String> authorization = new AtomicReference<>();
        AtomicReference<String> modelContent = new AtomicReference<>("""
                [{"term":"日本語","reading":"にほんご","hanViet":"Nhật ngữ","onYomi":"ニチ・ジツ — thường gặp trong từ ghép","kunYomi":"ひ — cách đọc kun của 日","exampleJa":"毎日、日本語を勉強しています。","exampleVi":"Tôi học tiếng Nhật mỗi ngày.","jlptContext":"Mondai đọc hiểu/chủ đề học tập; chú ý trạng từ 毎日 chỉ tần suất."}]
                """);
        server.createContext("/compatibility/v1/chat/completions", exchange -> {
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
            byte[] response = objectMapper.writeValueAsBytes(java.util.Map.of(
                    "choices", List.of(java.util.Map.of("message", java.util.Map.of("content", modelContent.get())))
            ));
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var output = exchange.getResponseBody()) {
                output.write(response);
            }
        });
        server.start();
        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/compatibility/v1";
            AiAnalysisService service = new AiAnalysisService(objectMapper, "test-secret", baseUrl, "command-a-plus-05-2026");
            var analysis = service.analyze(List.of("日本語"));
            assertEquals("にほんご", analysis.get(0).get("reading"));
            assertEquals("ニチ・ジツ — thường gặp trong từ ghép", analysis.get(0).get("onYomi"));
            assertTrue(analysis.get(0).get("jlptContext").contains("Mondai"));
            assertEquals("Bearer test-secret", authorization.get());
            JsonNode sent = objectMapper.readTree(requestBody.get());
            assertEquals("command-a-plus-05-2026", sent.path("model").asString());
            assertTrue(sent.path("messages").isArray());
            assertEquals("system", sent.path("messages").get(0).path("role").asString());
            assertTrue(sent.path("messages").get(1).path("content").asString().contains("日本語"));
            modelContent.set("""
                    ```json
                    {"term":"仕事","reading":"しごと","hanViet":"Sĩ sự","onYomi":"—","kunYomi":"—","exampleJa":"仕事を探しています。","exampleVi":"Tôi đang tìm việc.","jlptContext":"Mondai hội thoại công việc."}
                    ```
                    """);
            var singleWordAnalysis = service.analyze(List.of("仕事 — しごと — công việc"));
            assertEquals(1, singleWordAnalysis.size());
            assertEquals("仕事", singleWordAnalysis.get(0).get("term"));
            modelContent.set("""
                    {"items":[{"exampleJa":"仕事を探しています。","exampleVi":"Tôi đang tìm việc.","jlptContext":"Mondai hội thoại công việc."}]}
                    """);
            var wrappedAnalysis = service.analyze(List.of("仕事 — しごと — công việc"));
            assertEquals("仕事", wrappedAnalysis.get(0).get("term"));
            assertEquals("しごと", wrappedAnalysis.get(0).get("reading"));
            modelContent.set(objectMapper.writeValueAsString(java.util.Map.of(
                    "answerJapanese", "経験を活かして課題を解決しました。",
                    "answerVietnamese", "Tôi đã giải quyết vấn đề bằng kinh nghiệm của mình.",
                    "reason", "Nêu động lực từ trải nghiệm.",
                    "handling", "Giải thích hành động cụ thể.",
                    "story", "Dùng câu chuyện đã được cung cấp."
            )));
            var answer = service.generateInterviewAnswer(
                    "課題をどう解決しましたか。",
                    "開発",
                    "Tôi xử lý lỗi đăng nhập bằng cách xem log, sửa validation và kiểm thử lại."
            );
            assertEquals("経験を活かして課題を解決しました。", answer.get("answerJapanese"));
            JsonNode answerRequest = objectMapper.readTree(requestBody.get());
            assertTrue(answerRequest.path("messages").get(1).path("content").asString().contains("Tôi xử lý lỗi đăng nhập"));
            var sampleAnswer = service.generateInterviewAnswer("課題をどう解決しましたか。", "開発", "");
            assertEquals("true", sampleAnswer.get("sampleExperience"));
            assertTrue(objectMapper.readTree(requestBody.get()).path("messages").get(0).path("content")
                    .asString().contains("Mẫu giả định"));

            modelContent.set("""
                    [{"reading":"ようけんていぎ","vietnamese":"Định nghĩa yêu cầu","example":"要件を確認します。 — Tôi xác nhận yêu cầu."}]
                    """);
            var enriched = service.enrichVocabulary(List.of(java.util.Map.of(
                    "japanese", "要件定義", "reading", "", "vietnamese", "", "example", ""
            )));
            assertEquals("ようけんていぎ", enriched.get(0).get("reading"));
            assertEquals("Định nghĩa yêu cầu", enriched.get(0).get("vietnamese"));

            modelContent.set("## 文法の説明\n- は marks the topic.\n- が marks the subject.");
            var chatAnswer = service.chat(List.of(java.util.Map.of("role", "user", "content", "前の質問")),
                    "Explain は and が", null, null);
            assertTrue(chatAnswer.contains("文法の説明"));
            JsonNode chatRequest = objectMapper.readTree(requestBody.get());
            assertEquals("user", chatRequest.path("messages").get(1).path("role").asString());
            assertEquals("Explain は and が", chatRequest.path("messages").get(2).path("content").asString());

            service.chat(List.of(), "Giải thích ảnh", "image/png", new byte[]{1, 2, 3});
            JsonNode imageChatRequest = objectMapper.readTree(requestBody.get());
            JsonNode imageContent = imageChatRequest.path("messages").get(1).path("content");
            assertTrue(imageContent.isArray());
            assertEquals("image_url", imageContent.get(1).path("type").asString());
            assertTrue(imageContent.get(1).path("image_url").path("url").asString().startsWith("data:image/png;base64,"));

            modelContent.set(objectMapper.writeValueAsString(java.util.Map.of(
                    "japanese", 2, "reading", 1, "vietnamese", 0, "example", 3
            )));
            var columnMapping = service.mapColumns(
                    List.of("Meaning", "Kana", "Japanese term", "Sample sentence"),
                    List.of(List.of("Định nghĩa", "てすと", "テスト", "テストです。"))
            );
            assertEquals(2, columnMapping.get("japanese"));
            assertEquals(1, columnMapping.get("reading"));
            assertEquals(0, columnMapping.get("vietnamese"));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void importFindsJapaneseAndVietnameseColumnsByHeader() throws Exception {
        MvcResult registration = register("file-learner@example.com");
        JsonNode sessionBody = objectMapper.readTree(registration.getResponse().getContentAsString());
        MockHttpSession session = (MockHttpSession) registration.getRequest().getSession(false);
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "words.csv",
                "text/csv",
                "Vietnamese,Example,Hiragana,Japanese\nĐịnh nghĩa yêu cầu,要件を定義します。,ようけんていぎ,要件定義\n".getBytes(java.nio.charset.StandardCharsets.UTF_8)
        );

        mockMvc.perform(multipart("/api/vocabulary/import")
                        .file(file)
                        .param("setName", "Cloud fundamentals")
                        .param("useAi", "false")
                        .session(session)
                        .header("X-CSRF-TOKEN", sessionBody.path("csrfToken").asString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imported").value(1))
                .andExpect(jsonPath("$.entries[0].japanese").value("要件定義"))
                .andExpect(jsonPath("$.entries[0].setName").value("Cloud fundamentals"))
                .andExpect(jsonPath("$.entries[0].vietnamese").value("Định nghĩa yêu cầu"));
    }

    @Test
    void importPreviewDoesNotSaveUntilConfirmedAndUsesChosenBookName() throws Exception {
        MvcResult registration = register("preview-learner@example.com");
        JsonNode sessionBody = objectMapper.readTree(registration.getResponse().getContentAsString());
        MockHttpSession session = (MockHttpSession) registration.getRequest().getSession(false);
        String csrfToken = sessionBody.path("csrfToken").asString();
        Long userId = userRepository.findByEmail("preview-learner@example.com").orElseThrow().getId();
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "words.csv",
                "text/csv",
                "Japanese,Reading,Vietnamese,Example\n要件定義,ようけんていぎ,Định nghĩa yêu cầu,要件を確認します。\n"
                        .getBytes(StandardCharsets.UTF_8)
        );

        mockMvc.perform(multipart("/api/vocabulary/import/preview")
                        .file(file)
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entries.length()").value(1))
                .andExpect(jsonPath("$.entries[0].japanese").value("要件定義"));
        assertEquals(0, vocabularyRepository.countByUserId(userId));

        mockMvc.perform(post("/api/vocabulary/import/confirm")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(java.util.Map.of(
                                "setName", "Từ nhập đã chỉnh",
                                "entries", List.of(java.util.Map.of(
                                        "japanese", "要件定義",
                                        "reading", "ようけんていぎ",
                                        "vietnamese", "Định nghĩa yêu cầu đã sửa",
                                        "example", "要件を確認します。"
                                ))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imported").value(1))
                .andExpect(jsonPath("$.entries[0].setName").value("Từ nhập đã chỉnh"))
                .andExpect(jsonPath("$.entries[0].vietnamese").value("Định nghĩa yêu cầu đã sửa"));
        assertEquals(1, vocabularyRepository.countByUserId(userId));
        assertTrue(bookRepository.findByUserIdAndNameIgnoreCase(userId, "Từ nhập đã chỉnh").isPresent());
    }

    @Test
    void studyRoomTracksRejoinsSharedTimerAndLeaderboard() throws Exception {
        MvcResult ownerRegistration = register("room-owner@example.com");
        JsonNode ownerSessionBody = objectMapper.readTree(ownerRegistration.getResponse().getContentAsString());
        MockHttpSession ownerSession = (MockHttpSession) ownerRegistration.getRequest().getSession(false);
        String ownerCsrf = ownerSessionBody.path("csrfToken").asString();
        MvcResult created = mockMvc.perform(post("/api/study/rooms")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"name":"Luyện tiếng Nhật cùng nhau","goalHours":10}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Luyện tiếng Nhật cùng nhau"))
                .andReturn();
        Long roomId = objectMapper.readTree(created.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(post("/api/study/rooms/" + roomId + "/join")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.myActive").value(true))
                .andExpect(jsonPath("$.activeCount").value(1));
        mockMvc.perform(post("/api/study/rooms/" + roomId + "/timer")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"running":true,"seconds":1500}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timerRunning").value(true));

        MvcResult learnerRegistration = register("room-learner@example.com");
        JsonNode learnerSessionBody = objectMapper.readTree(learnerRegistration.getResponse().getContentAsString());
        MockHttpSession learnerSession = (MockHttpSession) learnerRegistration.getRequest().getSession(false);
        mockMvc.perform(post("/api/study/rooms/" + roomId + "/join")
                        .session(learnerSession)
                        .header("X-CSRF-TOKEN", learnerSessionBody.path("csrfToken").asString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeCount").value(2));

        Thread.sleep(1100);
        mockMvc.perform(post("/api/study/rooms/" + roomId + "/leave")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/study/rooms/" + roomId).session(learnerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timerRunning").value(true))
                .andExpect(jsonPath("$.members[?(@.name == 'Test' && @.active == false)].studySeconds").isNotEmpty());
        mockMvc.perform(post("/api/study/rooms/" + roomId + "/join")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.members.length()").value(2))
                .andExpect(jsonPath("$.myActive").value(true));
    }

    @Test
    void aiChatRejectsImageWithMismatchedContentSignature() throws Exception {
        MvcResult registration = register("chat-image-learner@example.com");
        JsonNode sessionBody = objectMapper.readTree(registration.getResponse().getContentAsString());
        MockHttpSession session = (MockHttpSession) registration.getRequest().getSession(false);
        MockMultipartFile image = new MockMultipartFile("image", "not-an-image.jpg", "image/jpeg", "not an image".getBytes(StandardCharsets.UTF_8));
        mockMvc.perform(multipart("/api/ai/chat")
                        .file(image)
                        .param("message", "Giải thích ảnh này")
                        .session(session)
                        .header("X-CSRF-TOKEN", sessionBody.path("csrfToken").asString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Định dạng nội dung ảnh không khớp với file đã tải lên."));
    }

    @Test
    void importSkipsExistingAndRepeatedJapaneseWords() throws Exception {
        MvcResult registration = register("duplicate-file-learner@example.com");
        JsonNode sessionBody = objectMapper.readTree(registration.getResponse().getContentAsString());
        MockHttpSession session = (MockHttpSession) registration.getRequest().getSession(false);
        String csrfToken = sessionBody.path("csrfToken").asString();
        mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"japanese":"要件定義"}
                                """))
                .andExpect(status().isOk());

        MockMultipartFile file = new MockMultipartFile(
                "file",
                "duplicates.csv",
                "text/csv",
                "Japanese,Hiragana,Vietnamese\n要件定義,ようけんていぎ,đã có\nテスト,てすと,kiểm thử\n テスト ,てすと,kiểm thử\n".getBytes(StandardCharsets.UTF_8)
        );
        // Same book ("Từ vựng của tôi"): skips existing "要件定義" AND repeated "テスト" inside the file
        mockMvc.perform(multipart("/api/vocabulary/import")
                        .file(file)
                        .param("setName", "Từ vựng của tôi")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imported").value(1))
                .andExpect(jsonPath("$.duplicatesSkipped").value(2))
                .andExpect(jsonPath("$.entries[0].japanese").value("テスト"));

        // Different book ("Sổ Ôn Tập Mới"): allows adding "要件定義" & "テスト" cleanly (only skips intra-file repeat!)
        mockMvc.perform(multipart("/api/vocabulary/import")
                        .file(file)
                        .param("setName", "Sổ Ôn Tập Mới")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imported").value(2))
                .andExpect(jsonPath("$.duplicatesSkipped").value(1));

        // Manual add of same Japanese word in a DIFFERENT book also succeeds, while same book still conflicts
        mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"japanese":"要件定義","setName":"Sổ Khác Nữa","vietnamese":"Định nghĩa yêu cầu"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.setName").value("Sổ Khác Nữa"));

        mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"japanese":"要件定義","setName":"Sổ Khác Nữa"}
                                """))
                .andExpect(status().isConflict());
    }

    @Test
    void publicVocabularyBooksCanBeSearchedAndPrivateBooksStayHidden() throws Exception {
        MvcResult registration = register("books@example.com");
        JsonNode sessionBody = objectMapper.readTree(registration.getResponse().getContentAsString());
        MockHttpSession session = (MockHttpSession) registration.getRequest().getSession(false);
        String csrfToken = sessionBody.path("csrfToken").asString();

        MvcResult created = mockMvc.perform(post("/api/vocabulary/books")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"name":"JLPT N3"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isPublic").value(false))
                .andReturn();
        long bookId = objectMapper.readTree(created.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"setName":"JLPT N3","japanese":"改善","reading":"かいぜん","vietnamese":"cải thiện"}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/vocabulary/books/" + bookId + "/visibility")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"isPublic":true}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isPublic").value(true))
                .andExpect(jsonPath("$.entryCount").value(1));

        MvcResult createdSecond = mockMvc.perform(post("/api/vocabulary/books")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"name":"JLPT N2 IT","isPublic":true}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isPublic").value(true))
                .andReturn();
        long secondBookId = objectMapper.readTree(createdSecond.getResponse().getContentAsString()).path("id").asLong();

        Long ownerId = userRepository.findByEmail("books@example.com").orElseThrow().getId();

        mockMvc.perform(get("/api/community/books").param("q", "JLPT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].ownerId").value(ownerId))
                .andExpect(jsonPath("$[0].usageCount").value(0));
        mockMvc.perform(get("/api/community/books/" + bookId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entries[0].japanese").value("改善"))
                .andExpect(jsonPath("$.book.authorPublicBookCount").value(2));
        mockMvc.perform(get("/api/community/authors/" + ownerId + "/books"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authorId").value(ownerId))
                .andExpect(jsonPath("$.publicBookCount").value(2))
                .andExpect(jsonPath("$.books.length()").value(2));

        MvcResult learnerRegistration = register("learner-books@example.com");
        JsonNode learnerSessionBody = objectMapper.readTree(learnerRegistration.getResponse().getContentAsString());
        MockHttpSession learnerSession = (MockHttpSession) learnerRegistration.getRequest().getSession(false);
        String learnerCsrf = learnerSessionBody.path("csrfToken").asString();
        mockMvc.perform(post("/api/community/books/" + bookId + "/save")
                        .session(learnerSession)
                        .header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.copiedCount").value(1))
                .andExpect(jsonPath("$.sourceUsageCount").value(1))
                .andExpect(jsonPath("$.book.name").value("JLPT N3 (bản sao)"));
        mockMvc.perform(get("/api/vocabulary").session(learnerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].japanese").value("改善"))
                .andExpect(jsonPath("$[0].setName").value("JLPT N3 (bản sao)"));
        mockMvc.perform(get("/api/vocabulary/books").session(learnerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("JLPT N3 (bản sao)"));

        // Popular sort prioritizes the book saved by other user, and usageCount persists on author's view
        mockMvc.perform(get("/api/community/books").param("sort", "popular").session(learnerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(bookId))
                .andExpect(jsonPath("$[0].usageCount").value(1))
                .andExpect(jsonPath("$[0].savedByMe").value(true));

        // Author receives notification when another user saves their public book
        mockMvc.perform(get("/api/dashboard").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadNotificationCount").value(1));
        MvcResult notifRes = mockMvc.perform(get("/api/notifications").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(1))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].type").value("BOOK_SAVED"))
                .andExpect(jsonPath("$.items[0].referenceId").value(bookId))
                .andExpect(jsonPath("$.items[0].isRead").value(false))
                .andReturn();
        long notifId = objectMapper.readTree(notifRes.getResponse().getContentAsString())
                .path("items").get(0).path("id").asLong();

        // Learner cannot mark author's notification as read
        mockMvc.perform(post("/api/notifications/" + notifId + "/read")
                        .session(learnerSession)
                        .header("X-CSRF-TOKEN", learnerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isNotFound());

        // Author marks notification read
        mockMvc.perform(post("/api/notifications/" + notifId + "/read")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isRead").value(true))
                .andExpect(jsonPath("$.unreadCount").value(0));

        // Making books private hides both from public catalog
        mockMvc.perform(post("/api/vocabulary/books/" + secondBookId + "/visibility")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"isPublic":false}
                                """))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/vocabulary/books/" + bookId + "/visibility")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrfToken)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"isPublic":false}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isPublic").value(false));
        mockMvc.perform(get("/api/community/books/" + bookId))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/community/books"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/api/community/authors/" + ownerId + "/books"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.publicBookCount").value(0))
                .andExpect(jsonPath("$.books.length()").value(0));
    }

    @Test
    void deletingVocabularyBookRemovesItsEntriesAndRequiresOwnership() throws Exception {
        MvcResult ownerRegistration = register("delete-book-owner@example.com");
        JsonNode ownerSessionBody = objectMapper.readTree(ownerRegistration.getResponse().getContentAsString());
        MockHttpSession ownerSession = (MockHttpSession) ownerRegistration.getRequest().getSession(false);
        String ownerCsrf = ownerSessionBody.path("csrfToken").asText();

        MvcResult createdBook = mockMvc.perform(post("/api/vocabulary/books")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"name":"Delete me"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        long bookId = objectMapper.readTree(createdBook.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(post("/api/vocabulary")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"setName":"Delete me","japanese":"削除対象","vietnamese":"xóa cùng sổ"}
                                """))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/vocabulary")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"setName":"Keep me","japanese":"残す単語","vietnamese":"giữ lại"}
                                """))
                .andExpect(status().isOk());

        MvcResult otherRegistration = register("delete-book-other@example.com");
        JsonNode otherSessionBody = objectMapper.readTree(otherRegistration.getResponse().getContentAsString());
        MockHttpSession otherSession = (MockHttpSession) otherRegistration.getRequest().getSession(false);
        mockMvc.perform(delete("/api/vocabulary/books/" + bookId)
                        .session(otherSession)
                        .header("X-CSRF-TOKEN", otherSessionBody.path("csrfToken").asText()))
                .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/vocabulary/books/" + bookId)
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/vocabulary").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].setName").value("Keep me"));
        mockMvc.perform(get("/api/vocabulary/books").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Keep me"));
    }

    private MvcResult register(String email) throws Exception {
        return mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(java.util.Map.of(
                                "email", email, "name", "Test", "password", "safe-password-123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
    }
}
