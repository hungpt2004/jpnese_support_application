package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.career.persistence.InterviewPracticeRecordRepository;
import com.example.it_jp_interview_server.career.persistence.NippoReportRepository;
import com.example.it_jp_interview_server.gamification.domain.UserRewardWallet;
import com.example.it_jp_interview_server.gamification.persistence.RewardPointEventRepository;
import com.example.it_jp_interview_server.gamification.persistence.RewardRedemptionRepository;
import com.example.it_jp_interview_server.gamification.persistence.UserNotificationRepository;
import com.example.it_jp_interview_server.gamification.persistence.UserRewardWalletRepository;
import com.example.it_jp_interview_server.kaiwa.persistence.KaiwaBookingRepository;
import com.example.it_jp_interview_server.kaiwa.persistence.KaiwaRoomMemberRepository;
import com.example.it_jp_interview_server.kaiwa.persistence.KaiwaRoomRepository;
import com.example.it_jp_interview_server.kaiwa.persistence.UserKaiwaWalletRepository;
import com.example.it_jp_interview_server.study.persistence.StudyRoomMemberRepository;
import com.example.it_jp_interview_server.study.persistence.StudyRoomRepository;
import com.example.it_jp_interview_server.translation.persistence.TranslationExerciseRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;

import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import static org.junit.jupiter.api.Assertions.assertEquals;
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
class FeatureUpgradeTests {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private NippoReportRepository nippoReportRepository;

    @Autowired
    private StudyRoomMemberRepository studyRoomMemberRepository;

    @Autowired
    private StudyRoomRepository studyRoomRepository;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private VocabularyEntryRepository vocabularyEntryRepository;

    @Autowired
    private UserRewardWalletRepository userRewardWalletRepository;

    @Autowired
    private RewardPointEventRepository rewardPointEventRepository;

    @Autowired
    private RewardRedemptionRepository rewardRedemptionRepository;

    @Autowired
    private InterviewPracticeRecordRepository interviewPracticeRecordRepository;

    @Autowired
    private TranslationExerciseRepository translationExerciseRepository;

    @Autowired
    private KaiwaBookingRepository kaiwaBookingRepository;

    @Autowired
    private KaiwaRoomMemberRepository kaiwaRoomMemberRepository;

    @Autowired
    private KaiwaRoomRepository kaiwaRoomRepository;

    @Autowired
    private UserKaiwaWalletRepository userKaiwaWalletRepository;

    @Autowired
    private UserNotificationRepository userNotificationRepository;

    @Autowired
    private AiAnalysisService aiAnalysisService;

    @BeforeEach
    void cleanup() {
        userNotificationRepository.deleteAll();
        kaiwaBookingRepository.deleteAll();
        kaiwaRoomMemberRepository.deleteAll();
        kaiwaRoomRepository.deleteAll();
        userKaiwaWalletRepository.deleteAll();
        translationExerciseRepository.deleteAll();
        interviewPracticeRecordRepository.deleteAll();
        rewardRedemptionRepository.deleteAll();
        rewardPointEventRepository.deleteAll();
        userRewardWalletRepository.deleteAll();
        vocabularyEntryRepository.deleteAll();
        studyRoomMemberRepository.deleteAll();
        studyRoomRepository.deleteAll();
        nippoReportRepository.deleteAll();
        appUserRepository.deleteAll();
    }

    @Test
    void openAiServiceParsesInterviewAnswerEvaluationAndJapaneseMail() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicReference<String> lastBody = new AtomicReference<>();
        AtomicReference<String> lastAuth = new AtomicReference<>();
        AtomicReference<String> nextJson = new AtomicReference<>();

        server.createContext("/v1/chat/completions", exchange -> {
            lastBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            lastAuth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            byte[] response = objectMapper.writeValueAsBytes(Map.of(
                    "choices", List.of(Map.of("message", Map.of("content", nextJson.get())))
            ));
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var out = exchange.getResponseBody()) {
                out.write(response);
            }
        });
        server.start();

        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
            AiAnalysisService fallback = new AiAnalysisService(objectMapper, "", "https://api.cohere.ai/compatibility/v1", "command-a-plus-05-2026");
            OpenAiService cohereFacade = new OpenAiService(objectMapper, fallback, "cohere-test-key", baseUrl, "command-a-plus-05-2026");

            nextJson.set("""
                    {
                      "answerJapanese": "前職では決済APIの遅延原因をログから特定し、キャッシュ導入で応答時間を半減させました。",
                      "answerReading": "ぜんしょくではけっさいエーピーアイのちえんげんいんをログからとくていし...",
                      "answerVietnamese": "Ở công việc trước, tôi đã xác định nguyên nhân chậm API thanh toán qua log và giảm một nửa thời gian phản hồi nhờ cache.",
                      "reason": "Đưa kết quả cụ thể lên đầu.",
                      "handling": "Phân tích log, tối ưu truy vấn và thêm cache.",
                      "story": "Trong dự án thanh toán, tôi phụ trách điều tra và xử lý độ trễ.",
                      "followUpQuestion": "キャッシュ導入時の整合性はどう担保しましたか？ (Bạn đảm bảo đồng bộ cache thế nào?)",
                      "keyPhrases": [{"ja": "原因を特定する", "reading": "げんいんをとくていする", "vi": "xác định nguyên nhân"}]
                    }
                    """);

            Map<String, Object> answer = cohereFacade.generateInterviewAnswer(
                    "障害が発生したときどう調査しますか", "開発", "Tôi từng tối ưu API thanh toán.", "N2", "standard", "command-a-plus-05-2026");
            assertEquals("Bearer cohere-test-key", lastAuth.get());
            JsonNode sent = objectMapper.readTree(lastBody.get());
            assertEquals("command-a-plus-05-2026", sent.path("model").asString());
            assertTrue(String.valueOf(answer.get("provider")).contains("Cohere"));
            assertEquals("false", answer.get("sampleExperience"));
            assertTrue(((List<?>) answer.get("keyPhrases")).size() == 1);

            nextJson.set("""
                    {
                      "score": 88,
                      "strengths": "Ý rõ ràng, đúng trọng tâm kỹ thuật.",
                      "improvements": "Nên thêm kính ngữ ở câu kết.",
                      "keigoFeedback": "Thay しました bằng いたしました để lịch sự hơn.",
                      "naturalVersionJa": "ログを確認した上で原因を切り分け、迅速に対応いたしました。",
                      "naturalVersionReading": "ログをかくにんしたうえでげんいんをきりわけ、じんそくにたいおういたしました。",
                      "naturalVersionVi": "Sau khi kiểm tra log, tôi phân tách nguyên nhân và xử lý nhanh chóng."
                    }
                    """);
            Map<String, Object> evaluation = cohereFacade.evaluateInterviewAnswer(
                    "障害調査", "開発", "ログを見て直しました", "N2", "");
            assertEquals(88, evaluation.get("score"));
            assertTrue(String.valueOf(evaluation.get("naturalVersionJa")).contains("いたしました"));

            nextJson.set("""
                    {
                      "subject": "【お誘い】今週のランチについて",
                      "bodyJapanese": "田中さん\\nお疲れ様です。今週金曜日、ランチに行きませんか。",
                      "bodyVietnamese": "Anh Tanaka, thứ Sáu tuần này đi ăn trưa nhé.",
                      "mannerTips": "Thêm cụm ご都合がよろしければ để lịch sự.",
                      "keyPhrases": [{"ja": "お誘い", "reading": "おさそい", "vi": "lời mời"}]
                    }
                    """);
            Map<String, Object> mail = cohereFacade.generateJapaneseMail(
                    "invite", "lunch", "polite", "田中", "", "ミン", "", "金曜日12:00", "Đi ăn ramen", "");
            assertTrue(String.valueOf(mail.get("subject")).contains("ランチ"));

            nextJson.set("""
                    {
                      "entries": [
                        {
                          "reading": "かいぜん",
                          "vietnamese": "Cải tiến, cải thiện",
                          "example": "業務プロセスを改善します。(Cải tiến quy trình công việc.)"
                        }
                      ]
                    }
                    """);
            List<Map<String, String>> enriched = cohereFacade.enrichVocabulary(List.of(
                    Map.of("japanese", "改善", "reading", "", "vietnamese", "", "example", "")
            ));
            assertEquals(1, enriched.size());
            assertEquals("かいぜん", enriched.get(0).get("reading"));
            assertTrue(enriched.get(0).get("example").contains("改善"));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void nippoReportsSupportCalendarSummaryExportReviewUpdateDeleteAndOwnership() throws Exception {
        MvcResult ownerReg = register("nippo-owner@example.com", "Minh");
        MockHttpSession ownerSession = (MockHttpSession) ownerReg.getRequest().getSession(false);
        String ownerCsrf = objectMapper.readTree(ownerReg.getResponse().getContentAsString()).path("csrfToken").asString();

        mockMvc.perform(post("/api/nippo/2026-12-18/export")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "reporterName": "ミン",
                                  "projectName": "Kotoba Platform",
                                  "workLocation": "リモート",
                                  "tasks": [
                                    {"timeSlot": "09:00-12:00", "task": "API決済の実装", "progress": "100%", "note": "単体テスト完了"},
                                    {"timeSlot": "13:30-17:30", "task": "コードレビュー対応", "progress": "80%", "note": ""}
                                  ],
                                  "nextDayPlan": "結合テストを実施する予定です。",
                                  "issuesAndThoughts": "特になし",
                                  "useAi": false
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exists").value(true))
                .andExpect(jsonPath("$.date").value("2026-12-18"))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("【日報】2026年12月18日（金） ミン")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("API決済の実装")));

        mockMvc.perform(get("/api/nippo").param("month", "2026-12").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.month").value("2026-12"))
                .andExpect(jsonPath("$.reports[0].date").value("2026-12-18"))
                .andExpect(jsonPath("$.reports[0].hasExported").value(true))
                .andExpect(jsonPath("$.reports[0].taskCount").value(2));

        mockMvc.perform(get("/api/nippo/2026-12-18").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exists").value(true))
                .andExpect(jsonPath("$.tasks.length()").value(2))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("Kotoba Platform")));

        MvcResult otherReg = register("nippo-other@example.com", "Other");
        MockHttpSession otherSession = (MockHttpSession) otherReg.getRequest().getSession(false);
        mockMvc.perform(get("/api/nippo/2026-12-18").session(otherSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exists").value(false));

        mockMvc.perform(put("/api/nippo/2026-12-18")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "projectName": "Kotoba Updated",
                                  "tasks": [{"timeSlot": "09:00-18:00", "task": "リリース準備", "progress": "100%", "note": "完了"}]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.projectName").value("Kotoba Updated"))
                .andExpect(jsonPath("$.tasks.length()").value(1));

        mockMvc.perform(delete("/api/nippo/2026-12-18")
                        .session(ownerSession)
                        .header("X-CSRF-TOKEN", ownerCsrf))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/nippo/2026-12-18").session(ownerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exists").value(false));
    }

    @Test
    void interviewMailAndNippoEndpointsRequireAuthAndServeNewStaticPages() throws Exception {
        mockMvc.perform(get("/api/interview/ai-status")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/nippo")).andExpect(status().isUnauthorized());

        MvcResult reg = register("auth-check@example.com", "Tester");
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(reg.getResponse().getContentAsString()).path("csrfToken").asString();

        mockMvc.perform(get("/api/interview/ai-status").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.defaultModel").value("command-a-plus-05-2026"))
                .andExpect(jsonPath("$.provider").value("Cohere"));

        mockMvc.perform(post("/api/interview/evaluate")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"question":"Q","category":"開発","userAnswer":""}
                                """))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/mail/generate")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"category":""}
                                """))
                .andExpect(status().isBadRequest());

        for (String path : List.of(
                "/",
                "/css/enhancements.css",
                "/pages/mail.html",
                "/pages/nippo.html",
                "/pages/vocabulary.html",
                "/pages/translation.html",
                "/pages/kaiwa.html",
                "/pages/study-rooms.html",
                "/pages/interview.html",
                "/js/realtime-client.js",
                "/js/vocab-games.js",
                "/js/rewards.js",
                "/js/mail-composer.js",
                "/js/kaiwa.js",
                "/js/translation.js",
                "/js/nippo.js"
        )) {
            mockMvc.perform(get(path)).andExpect(status().isOk());
        }
    }

    @Test
    void vocabularyRewardsAwardPointsPreventAbuseAndRedeemGifts() throws Exception {
        MvcResult ownerReg = register("reward-learner@example.com", "Huy");
        MockHttpSession session = (MockHttpSession) ownerReg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(ownerReg.getResponse().getContentAsString()).path("csrfToken").asString();

        MvcResult otherReg = register("reward-other@example.com", "Other");
        MockHttpSession otherSession = (MockHttpSession) otherReg.getRequest().getSession(false);
        String otherCsrf = objectMapper.readTree(otherReg.getResponse().getContentAsString()).path("csrfToken").asString();

        MvcResult wordRes = mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"setName":"N2 IT","japanese":"要件定義","reading":"ようけんていぎ","vietnamese":"Định nghĩa yêu cầu"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        long entryId = objectMapper.readTree(wordRes.getResponse().getContentAsString()).path("id").asLong();

        // Another user cannot claim points using owner's vocabulary entry
        mockMvc.perform(post("/api/rewards/vocab-answer")
                        .session(otherSession)
                        .header("X-CSRF-TOKEN", otherCsrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"entryId":%d,"gameMode":"speed-quiz","combo":3,"remainingSeconds":9,"usedHint":false,"isRetry":false}
                                """.formatted(entryId)))
                .andExpect(status().isNotFound());

        // Speed quiz with combo 3 (+3) and remaining 9s (+5) => 10 + 3 + 5 = 18 pts
        mockMvc.perform(post("/api/rewards/vocab-answer")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"entryId":%d,"gameMode":"speed-quiz","combo":3,"remainingSeconds":9,"usedHint":false,"isRetry":false}
                                """.formatted(entryId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.awardedPoints").value(18))
                .andExpect(jsonPath("$.pointsBalance").value(18));

        // 2nd time same word today => full typing-sprint 15 pts
        mockMvc.perform(post("/api/rewards/vocab-answer")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"entryId":%d,"gameMode":"typing-sprint","combo":1,"remainingSeconds":0,"usedHint":false,"isRetry":false}
                                """.formatted(entryId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.awardedPoints").value(15))
                .andExpect(jsonPath("$.pointsBalance").value(33));

        // 3rd time same word today => capped at 2 pts diminishing return
        mockMvc.perform(post("/api/rewards/vocab-answer")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"entryId":%d,"gameMode":"typing-sprint","combo":5,"remainingSeconds":0,"usedHint":false,"isRetry":false}
                                """.formatted(entryId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.awardedPoints").value(2))
                .andExpect(jsonPath("$.pointsBalance").value(35));

        // Session bonus 100% on 4 words => +35 pts (total 70)
        mockMvc.perform(post("/api/rewards/session-bonus")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"gameMode":"speed-quiz","correctCount":4,"totalCount":4}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.awardedPoints").value(35))
                .andExpect(jsonPath("$.pointsBalance").value(70));

        // Insufficient points for 300-pt coffee voucher
        mockMvc.perform(post("/api/rewards/redeem")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"rewardCode":"voucher-coffee"}
                                """))
                .andExpect(status().isBadRequest());

        // Redeem 50-pt Sakura badge => balance 20, auto-equipped
        mockMvc.perform(post("/api/rewards/redeem")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"rewardCode":"badge-sakura"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.redemption.rewardCode").value("badge-sakura"))
                .andExpect(jsonPath("$.redemption.voucherCode").value(org.hamcrest.Matchers.startsWith("KTB-")))
                .andExpect(jsonPath("$.summary.pointsBalance").value(20))
                .andExpect(jsonPath("$.summary.equippedBadge").value("badge-sakura"));

        // Non-repeatable badge cannot be redeemed twice
        mockMvc.perform(post("/api/rewards/redeem")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"rewardCode":"badge-sakura"}
                                """))
                .andExpect(status().isConflict());

        // Dashboard includes reward balance & equipped badge
        mockMvc.perform(get("/api/dashboard").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsBalance").value(20))
                .andExpect(jsonPath("$.equippedBadge").value("badge-sakura"))
                .andExpect(jsonPath("$.equippedBadgeIcon").value("🌸"));

        // Unequip badge
        mockMvc.perform(post("/api/rewards/equip")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"rewardCode":""}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.equippedBadge").isEmpty());
    }

    @Test
    void studyRoomsSupportJapanAndVietnamRoutesAndNippoSupportsSupervisorTemplates() throws Exception {
        MvcResult reg = register("journey-tester@example.com", "Lan");
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(reg.getResponse().getContentAsString()).path("csrfToken").asString();

        MvcResult vnRoomRes = mockMvc.perform(post("/api/study/rooms")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"name":"Tuyến VN","goalHours":20,"mapCountry":"VN","originStation":"hanoi","destinationStation":"danang"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mapCountry").value("VN"))
                .andExpect(jsonPath("$.originStation").value("hanoi"))
                .andExpect(jsonPath("$.destinationStation").value("danang"))
                .andReturn();

        long vnRoomId = objectMapper.readTree(vnRoomRes.getResponse().getContentAsString()).path("id").asLong();
        mockMvc.perform(post("/api/study/rooms/" + vnRoomId + "/join")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mapApiKey").value("test-carto-key"));

        mockMvc.perform(post("/api/study/rooms")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"name":"Invalid Same","goalHours":10,"mapCountry":"JP","originStation":"tokyo","destinationStation":"tokyo"}
                                """))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/nippo/2026-12-19/export")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "reporterName": "ラン",
                                  "projectName": "JLPT N2 Bootcamp",
                                  "workLocation": "出社",
                                  "templateStyle": "sensei-training",
                                  "tasks": [{"timeSlot": "09:00-11:00", "task": "文法演習", "progress": "100%", "note": ""}],
                                  "nextDayPlan": "聴解を練習します。",
                                  "issuesAndThoughts": "敬語の使い分けを意識しました。",
                                  "useAi": false
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.templateStyle").value("sensei-training"))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("■ 本日の学習・実習内容")));

        mockMvc.perform(post("/api/nippo/2026-12-20/export")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "reporterName": "ラン",
                                  "templateStyle": "kpt-retro",
                                  "tasks": [{"timeSlot": "10:00-12:00", "task": "API開発", "progress": "100%", "note": ""}],
                                  "useAi": false
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.templateStyle").value("kpt-retro"))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("■ Keep（良かったこと・継続すること）")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("■ Problem（課題・困ったこと）")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("■ Try（明日試すこと）")));

        mockMvc.perform(get("/api/nippo/2026-12-19").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.templateStyle").value("sensei-training"));
    }

    @Test
    void studentInterviewQuestionsNewGameModesAndNippoRecurringTasksWork() throws Exception {
        mockMvc.perform(get("/api/questions").param("category", "新卒・学生面接"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].japanese").value("自己紹介をお願いします。"))
                .andExpect(jsonPath("$[?(@.japanese == '学生と社会人とでは、何が違うと思いますか。')]").isNotEmpty());

        mockMvc.perform(get("/api/questions").param("category", "新卒・IT・卒業研究"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.japanese == 'リレーショナルデータベース（RDB）とNoSQLの違いを簡単に説明してください。')]").isNotEmpty());

        MvcResult reg = register("arcade-nippo@example.com", "Hùng");
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(reg.getResponse().getContentAsString()).path("csrfToken").asString();

        MvcResult wordRes = mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"setName":"Game Test","japanese":"改善","reading":"かいぜん","vietnamese":"Cải tiến"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        long entryId = objectMapper.readTree(wordRes.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(post("/api/rewards/vocab-answer")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"entryId":%d,"gameMode":"meteor-defense","combo":1,"remainingSeconds":0,"usedHint":false,"isRetry":false}
                                """.formatted(entryId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.awardedPoints").value(16));

        mockMvc.perform(post("/api/rewards/vocab-answer")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"entryId":%d,"gameMode":"boss-battle","combo":1,"remainingSeconds":0,"usedHint":false,"isRetry":false}
                                """.formatted(entryId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.awardedPoints").value(13));

        mockMvc.perform(post("/api/nippo/2026-12-21/export")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "reporterName": "フン",
                                  "templateStyle": "engineer-team",
                                  "tasks": [
                                    {"timeSlot": "08:30-11:30", "task": "Dạy TTS", "progress": "100%", "note": ""},
                                    {"timeSlot": "13:30-15:00", "task": "Giúp đỡ thầy cô về SIM/ngân hàng", "progress": "100%", "note": ""},
                                    {"timeSlot": "15:30-17:30", "task": "Hỗ trợ chị Hiếu", "progress": "100%", "note": ""}
                                  ],
                                  "useAi": false
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("実習生への日本語指導（Dạy TTS）")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("日本人講師のSIM・銀行手続きサポート")))
                .andExpect(jsonPath("$.generatedNippo").value(org.hamcrest.Matchers.containsString("ヒエウさんの業務サポート（Hỗ trợ chị Hiếu）")));
    }

    @Test
    void vocabularyMasteryInterviewProgressAndDailyTranslationWork() throws Exception {
        MvcResult reg = register("translation-mastery@example.com", "Thảo");
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = objectMapper.readTree(reg.getResponse().getContentAsString()).path("csrfToken").asString();

        // 1. Vocabulary mastery status + Book mastery % + Mastered reward bonus
        MvcResult w1 = mockMvc.perform(post("/api/vocabulary")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("""
                                {"setName":"N2 Core","japanese":"設計書","reading":"せっけいしょ","vietnamese":"Tài liệu thiết kế"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.masteryStatus").value("UNLEARNED"))
                .andReturn();
        long id1 = objectMapper.readTree(w1.getResponse().getContentAsString()).path("id").asLong();

        MvcResult w2 = mockMvc.perform(post("/api/vocabulary")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("""
                                {"setName":"N2 Core","japanese":"仕様","reading":"しよう","vietnamese":"Đặc tả"}
                                """))
                .andExpect(status().isOk()).andReturn();
        long id2 = objectMapper.readTree(w2.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(post("/api/vocabulary/" + id1 + "/mastery")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("""
                                {"masteryStatus":"MASTERED"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entry.masteryStatus").value("MASTERED"))
                .andExpect(jsonPath("$.masteredCount").value(1))
                .andExpect(jsonPath("$.unlearnedCount").value(1))
                .andExpect(jsonPath("$.masteryPercent").value(50));

        mockMvc.perform(post("/api/vocabulary/" + id2 + "/mastery")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("""
                                {"masteryStatus":"PARTIAL"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.masteredCount").value(1))
                .andExpect(jsonPath("$.partialCount").value(1))
                .andExpect(jsonPath("$.masteryPercent").value(75));

        mockMvc.perform(get("/api/vocabulary/books").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].masteryPercent").value(75));

        // Mastered word on speed-quiz (base 10) gets +50% (+5) => 15 pts
        mockMvc.perform(post("/api/rewards/vocab-answer")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("""
                                {"entryId":%d,"gameMode":"speed-quiz","combo":1,"remainingSeconds":0,"usedHint":false,"isRetry":false}
                                """.formatted(id1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.masteryStatus").value("MASTERED"))
                .andExpect(jsonPath("$.masteryBonus").value(5))
                .andExpect(jsonPath("$.awardedPoints").value(15));

        // 2. Interview completion progress % divided evenly across 100%
        mockMvc.perform(get("/api/interview/progress").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completedCount").value(0))
                .andExpect(jsonPath("$.overallPercent").value(0.0));

        mockMvc.perform(post("/api/interview/progress/toggle")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("""
                                {"question":"自己紹介をお願いします。","category":"新卒・学生面接","completed":true}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completedCount").value(1))
                .andExpect(jsonPath("$.byCategory['新卒・学生面接'].completed").value(1))
                .andExpect(jsonPath("$.overallPercent").value(org.hamcrest.Matchers.greaterThan(0.0)));

        // 3. Daily translation practice: zero fake cards initially, AI-generated exercise with Furigana & grading
        mockMvc.perform(get("/api/translation/month").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cards.length()").value(0))
                .andExpect(jsonPath("$.dailyFreeLimit").value(2))
                .andExpect(jsonPath("$.dailyFreeRemaining").value(2));

        HttpServer mockCohere = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockCohere.createContext("/compatibility/v1/chat/completions", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            String innerJson;
            if (reqBody.contains("userTranslation")) {
                innerJson = objectMapper.writeValueAsString(Map.of(
                        "score", 88,
                        "overallFeedback", "Bản dịch sát nghĩa và mạch lạc.",
                        "revisedTranslation", "Khi xảy ra sự cố trên môi trường production, cần khoanh vùng nguyên nhân dựa trên log chứ không suy đoán.",
                        "corrections", List.of(),
                        "grammarPoints", List.of(Map.of(
                                "pattern", "〜を基に",
                                "reading", "をもとに",
                                "level", "N2",
                                "meaning", "Dựa trên cơ sở...",
                                "usage", "N + を基に",
                                "example", "データを基に判断する。"
                        ))
                ));
            } else {
                innerJson = objectMapper.writeValueAsString(Map.of(
                        "title", "Ứng phó sự cố hệ thống bằng log",
                        "topic", "Công việc & IT",
                        "japaneseText", "本番環境で障害が発生した際は、推測に頼らずログを基に原因を切り分けるべきだ。",
                        "japaneseRuby", "本番環境[ほんばんかんきょう]で障害[しょうがい]が発生[はっせい]した際[さい]は、推測[すいそく]に頼[たよ]らずログを基[もと]に原因[げんいん]を切[き]り分[わ]けるべきだ。",
                        "modelTranslation", "Khi xảy ra sự cố trên môi trường production, cần khoanh vùng nguyên nhân dựa trên log chứ không suy đoán.",
                        "hints", List.of(Map.of("term", "本番環境", "reading", "ほんばんかんきょう", "meaning", "môi trường production")),
                        "grammarPoints", List.of(Map.of(
                                "pattern", "〜を基に",
                                "reading", "をもとに",
                                "level", "N2",
                                "meaning", "Dựa trên cơ sở...",
                                "usage", "N + を基に",
                                "example", "データを基に判断する。"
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

        String prevBaseUrl = aiAnalysisService.getBaseUrl();
        String prevModel = aiAnalysisService.getModel();
        try {
            aiAnalysisService.setApiKeyForTesting("feature-upgrade-cohere-key");
            aiAnalysisService.setBaseUrlForTesting("http://127.0.0.1:" + mockCohere.getAddress().getPort() + "/compatibility/v1");
            aiAnalysisService.setModelForTesting("command-a-plus-05-2026");

            MvcResult genRes = mockMvc.perform(post("/api/translation/generate")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("""
                                    {"jlptLevel":"N2","passageType":"short"}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.jlptLevel").value("N2"))
                    .andExpect(jsonPath("$.passageType").value("short"))
                    .andExpect(jsonPath("$.hasFurigana").value(true))
                    .andExpect(jsonPath("$.coinsSpent").value(0))
                    .andExpect(jsonPath("$.grammarPoints.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                    .andReturn();
            long exId = objectMapper.readTree(genRes.getResponse().getContentAsString()).path("id").asLong();

            mockMvc.perform(post("/api/translation/exercises/" + exId + "/grade")
                            .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                            .content("""
                                    {"userTranslation":"Khi xảy ra sự cố trên môi trường production, cần khoanh vùng nguyên nhân dựa trên log chứ không suy đoán."}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.graded").value(true))
                    .andExpect(jsonPath("$.score").value(org.hamcrest.Matchers.greaterThanOrEqualTo(50)))
                    .andExpect(jsonPath("$.revisedTranslation").isNotEmpty())
                    .andExpect(jsonPath("$.grammarPoints.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));
        } finally {
            mockCohere.stop(0);
            aiAnalysisService.setApiKeyForTesting("");
            aiAnalysisService.setBaseUrlForTesting(prevBaseUrl);
            aiAnalysisService.setModelForTesting(prevModel);
        }
    }

    @Test
    void studyRoomTimerDrivenTrainAutoDeletesWhenEmptyAndKaiwaRealtimeFlowWorks() throws Exception {
        MvcResult u1Reg = register("kaiwa-host@example.com", "An");
        MockHttpSession s1 = (MockHttpSession) u1Reg.getRequest().getSession(false);
        String c1 = objectMapper.readTree(u1Reg.getResponse().getContentAsString()).path("csrfToken").asString();

        MvcResult u2Reg = register("kaiwa-guest@example.com", "Bình");
        MockHttpSession s2 = (MockHttpSession) u2Reg.getRequest().getSession(false);
        String c2 = objectMapper.readTree(u2Reg.getResponse().getContentAsString()).path("csrfToken").asString();

        // 1. Study room: timer controls train progress and leaving last member auto-deletes room
        MvcResult srRes = mockMvc.perform(post("/api/study/rooms")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"name":"Tàu N2 Đếm Ngược","goalHours":10,"mapCountry":"JP","originStation":"tokyo","destinationStation":"osaka"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timerRunning").value(false))
                .andExpect(jsonPath("$.routeProgress").value(0.0))
                .andReturn();
        long srId = objectMapper.readTree(srRes.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(post("/api/study/rooms/" + srId + "/join").session(s1).header("X-CSRF-TOKEN", c1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timerRunning").value(false));

        mockMvc.perform(post("/api/study/rooms/" + srId + "/timer")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"running":true,"seconds":300}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timerRunning").value(true))
                .andExpect(jsonPath("$.timerDurationSeconds").value(300))
                .andExpect(jsonPath("$.timerTargetProgress").value(org.hamcrest.Matchers.greaterThan(0.0)));

        mockMvc.perform(post("/api/study/rooms/" + srId + "/timer")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"running":false,"seconds":280}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timerRunning").value(false));

        mockMvc.perform(post("/api/study/rooms/" + srId + "/leave").session(s1).header("X-CSRF-TOKEN", c1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomDeleted").value(true));

        mockMvc.perform(get("/api/study/rooms/" + srId).session(s1))
                .andExpect(status().isNotFound());

        // 2. Kaiwa Random Matchmaking: u1 waits, u2 matches immediately, u1 switches partner
        mockMvc.perform(post("/api/kaiwa/match/start")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"jlptLevel":"N3","callMode":"VIDEO","topic":"IT"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SEARCHING"));

        MvcResult matchRes = mockMvc.perform(post("/api/kaiwa/match/start")
                        .session(s2).header("X-CSRF-TOKEN", c2).contentType(APPLICATION_JSON)
                        .content("""
                                {"jlptLevel":"N3","callMode":"VIDEO"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("MATCHED"))
                .andExpect(jsonPath("$.room.roomType").value("RANDOM"))
                .andExpect(jsonPath("$.room.peers.length()").value(2))
                .andReturn();
        long matchRoomId = objectMapper.readTree(matchRes.getResponse().getContentAsString()).path("room").path("id").asLong();

        mockMvc.perform(post("/api/kaiwa/match/next")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"currentRoomId":%d,"jlptLevel":"ANY"}
                                """.formatted(matchRoomId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SEARCHING"));
        mockMvc.perform(post("/api/kaiwa/match/cancel").session(s1).header("X-CSRF-TOKEN", c1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        // 3. Multi-user Group Kaiwa: Host-only approval & Host-only kick
        MvcResult groupRes = mockMvc.perform(post("/api/kaiwa/rooms")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"title":"Phòng Kaiwa N2","topic":"Horenso","jlptLevel":"N2","maxParticipants":5,"requiresApproval":true}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isHost").value(true))
                .andExpect(jsonPath("$.requiresApproval").value(true))
                .andReturn();
        JsonNode groupJson = objectMapper.readTree(groupRes.getResponse().getContentAsString());
        long groupId = groupJson.path("id").asLong();
        long hostId = groupJson.path("hostUserId").asLong();

        mockMvc.perform(post("/api/kaiwa/rooms/" + groupId + "/request-join").session(s2).header("X-CSRF-TOKEN", c2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"));

        // Non-host u2 cannot approve anyone
        mockMvc.perform(post("/api/kaiwa/rooms/" + groupId + "/approve/" + hostId).session(s2).header("X-CSRF-TOKEN", c2))
                .andExpect(status().isForbidden());

        MvcResult hostRoomRes = mockMvc.perform(get("/api/kaiwa/rooms/" + groupId).session(s1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pendingRequests.length()").value(1))
                .andReturn();
        long guestUserId = objectMapper.readTree(hostRoomRes.getResponse().getContentAsString())
                .path("pendingRequests").path(0).path("userId").asLong();

        // Host approves u2
        mockMvc.perform(post("/api/kaiwa/rooms/" + groupId + "/approve/" + guestUserId).session(s1).header("X-CSRF-TOKEN", c1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.peers.length()").value(2))
                .andExpect(jsonPath("$.pendingRequests.length()").value(0));

        // Non-host u2 cannot kick host
        mockMvc.perform(post("/api/kaiwa/rooms/" + groupId + "/kick/" + hostId).session(s2).header("X-CSRF-TOKEN", c2))
                .andExpect(status().isForbidden());

        // Host kicks u2 -> u2 cannot rejoin
        mockMvc.perform(post("/api/kaiwa/rooms/" + groupId + "/kick/" + guestUserId).session(s1).header("X-CSRF-TOKEN", c1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.peers.length()").value(1));

        mockMvc.perform(post("/api/kaiwa/rooms/" + groupId + "/request-join").session(s2).header("X-CSRF-TOKEN", c2))
                .andExpect(status().isForbidden());

        // 4. Paid Celebrity Kaiwa Booking & Wallet
        mockMvc.perform(get("/api/kaiwa/hub").session(s1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.coinBalance").value(200))
                .andExpect(jsonPath("$.celebrities.length()").value(6));

        MvcResult bookRes = mockMvc.perform(post("/api/kaiwa/celebrities/book")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"celebrityCode":"kenji-sensei","durationMinutes":15,"topic":"IT Interview"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.booking.feeCoins").value(60))
                .andExpect(jsonPath("$.coinBalance").value(140))
                .andExpect(jsonPath("$.room.roomType").value("CELEBRITY"))
                .andReturn();
        long vipRoomId = objectMapper.readTree(bookRes.getResponse().getContentAsString()).path("room").path("id").asLong();

        mockMvc.perform(post("/api/kaiwa/celebrities/reply")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"roomId":%d,"message":"初めまして、よろしくお願いします。"}
                                """.formatted(vipRoomId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.replyJa").isNotEmpty());
    }

    @Test
    void kaiwaRtcConfigAndConsistentRoomTopicAnd404Work() throws Exception {
        MvcResult u1 = register("rtc-a@example.com", "Hung");
        MockHttpSession s1 = (MockHttpSession) u1.getRequest().getSession(false);
        String c1 = objectMapper.readTree(u1.getResponse().getContentAsString()).path("csrfToken").asString();

        MvcResult u2 = register("rtc-b@example.com", "Quynh");
        MockHttpSession s2 = (MockHttpSession) u2.getRequest().getSession(false);
        String c2 = objectMapper.readTree(u2.getResponse().getContentAsString()).path("csrfToken").asString();

        mockMvc.perform(get("/api/kaiwa/rtc-config").session(s1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.iceServers.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.adaptiveProfiles.duo.maxVideoKbps").value(1200))
                .andExpect(jsonPath("$.maxP2pPeers").value(4));

        // Deterministic starterTopic across both matched peers
        mockMvc.perform(post("/api/kaiwa/match/start")
                        .session(s1).header("X-CSRF-TOKEN", c1).contentType(APPLICATION_JSON)
                        .content("""
                                {"jlptLevel":"ANY","callMode":"VIDEO","topic":""}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SEARCHING"));

        MvcResult m2 = mockMvc.perform(post("/api/kaiwa/match/start")
                        .session(s2).header("X-CSRF-TOKEN", c2).contentType(APPLICATION_JSON)
                        .content("""
                                {"jlptLevel":"ANY","callMode":"VIDEO","topic":""}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("MATCHED"))
                .andReturn();

        JsonNode m2Json = objectMapper.readTree(m2.getResponse().getContentAsString());
        long roomId = m2Json.path("room").path("id").asLong();
        String topicForUser2 = m2Json.path("room").path("starterTopic").path("id").asString();

        MvcResult pollU1 = mockMvc.perform(get("/api/kaiwa/match/status").session(s1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("MATCHED"))
                .andReturn();
        String topicForUser1 = objectMapper.readTree(pollU1.getResponse().getContentAsString())
                .path("room").path("starterTopic").path("id").asString();

        org.junit.jupiter.api.Assertions.assertFalse(topicForUser1.isBlank());
        org.junit.jupiter.api.Assertions.assertEquals(topicForUser2, topicForUser1);

        // Missing API route returns 404 (not 500)
        mockMvc.perform(get("/api/non-existent-endpoint-check").session(s1))
                .andExpect(status().isNotFound());

        // Public health check returns UP + db UP (no auth required) and exposes Server-Timing
        MvcResult healthRes = mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.db").value("UP"))
                .andReturn();
        String serverTiming = healthRes.getResponse().getHeader("Server-Timing");
        org.junit.jupiter.api.Assertions.assertTrue(serverTiming != null && serverTiming.contains("app;dur=") && serverTiming.contains("queries="));

        mockMvc.perform(post("/api/kaiwa/rooms/" + roomId + "/leave").session(s1).header("X-CSRF-TOKEN", c1))
                .andExpect(status().isOk());
    }

    @Test
    void vocabularyStarHanVietAndAnkiSm2WorkflowWorks() throws Exception {
        MvcResult u = register("anki@example.com", "AnkiLearner");
        MockHttpSession session = (MockHttpSession) u.getRequest().getSession(false);
        String csrf = objectMapper.readTree(u.getResponse().getContentAsString()).path("csrfToken").asString();

        // Create vocabulary with custom Han Viet
        MvcResult created = mockMvc.perform(post("/api/vocabulary")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("""
                                {"setName":"JLPT N2","japanese":"要件定義","reading":"ようけんていぎ","hanViet":"YÊU KIỆN ĐỊNH NGHĨA","vietnamese":"Định nghĩa yêu cầu","example":""}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hanViet").value("YÊU KIỆN ĐỊNH NGHĨA"))
                .andExpect(jsonPath("$.starred").value(false))
                .andReturn();
        long id = objectMapper.readTree(created.getResponse().getContentAsString()).path("id").asLong();

        // Toggle star on & off
        mockMvc.perform(post("/api/vocabulary/" + id + "/star")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("{\"starred\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.starred").value(true));

        // Update Han Viet
        mockMvc.perform(post("/api/vocabulary/" + id + "/han-viet")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("{\"hanViet\":\"YÊU KIỆN · ĐỊNH NGHĨA\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hanViet").value("YÊU KIỆN · ĐỊNH NGHĨA"));

        // Anki SM-2: GOOD (1d) -> GOOD (6d) -> AGAIN (1m, lapses=1)
        mockMvc.perform(post("/api/vocabulary/" + id + "/anki-review")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("{\"rating\":\"GOOD\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nextIntervalLabel").value("1 ngày"))
                .andExpect(jsonPath("$.entry.srsIntervalDays").value(1))
                .andExpect(jsonPath("$.entry.srsReps").value(1))
                .andExpect(jsonPath("$.entry.masteryStatus").value("PARTIAL"));

        mockMvc.perform(post("/api/vocabulary/" + id + "/anki-review")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("{\"rating\":\"GOOD\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nextIntervalLabel").value("6 ngày"))
                .andExpect(jsonPath("$.entry.srsIntervalDays").value(6))
                .andExpect(jsonPath("$.entry.srsReps").value(2))
                .andExpect(jsonPath("$.entry.masteryStatus").value("MASTERED"));

        mockMvc.perform(post("/api/vocabulary/" + id + "/anki-review")
                        .session(session).header("X-CSRF-TOKEN", csrf).contentType(APPLICATION_JSON)
                        .content("{\"rating\":\"AGAIN\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nextIntervalLabel").value("1 phút"))
                .andExpect(jsonPath("$.entry.srsIntervalDays").value(0))
                .andExpect(jsonPath("$.entry.srsLapses").value(1))
                .andExpect(jsonPath("$.entry.masteryStatus").value("UNLEARNED"));
    }

    @Test
    void rankProfileSystemReturnsSteepTiersAndGlobalRank() throws Exception {
        MvcResult u = register("rank-hero@example.com", "RankHero");
        MockHttpSession session = (MockHttpSession) u.getRequest().getSession(false);

        mockMvc.perform(get("/api/dashboard").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rankInfo.level").value(1))
                .andExpect(jsonPath("$.rankInfo.maxLevel").value(10))
                .andExpect(jsonPath("$.rankInfo.tiers.length()").value(10))
                .andExpect(jsonPath("$.rankInfo.nextXp").value(500))
                .andExpect(jsonPath("$.rankInfo.globalRank").value(1))
                .andExpect(jsonPath("$.rankInfo.breakdown.badgesTotal").value(21));

        // Verify steep thresholds: 500 XP unlocks Lv.2, 70000 XP unlocks Lv.10
        var user = appUserRepository.findByEmail("rank-hero@example.com").orElseThrow();
        var wallet = userRewardWalletRepository.findByUserId(user.getId())
                .orElseGet(() -> new com.example.it_jp_interview_server.gamification.domain.UserRewardWallet(user.getId()));
        wallet.addPoints(500, true);
        userRewardWalletRepository.save(wallet);

        mockMvc.perform(get("/api/dashboard").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rankInfo.level").value(2))
                .andExpect(jsonPath("$.rankInfo.nextXp").value(1500));

        wallet.addPoints(69500, false);
        userRewardWalletRepository.save(wallet);

        mockMvc.perform(get("/api/dashboard").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rankInfo.level").value(10))
                .andExpect(jsonPath("$.rankInfo.progressPercent").value(100));
    }

    @Test
    void smartImportDetectsOpaqueReorderedHeaderlessXlsxAndTemplate() throws Exception {
        MvcResult u = register("smart-import@example.com", "Importer");
        MockHttpSession session = (MockHttpSession) u.getRequest().getSession(false);
        String csrf = objectMapper.readTree(u.getResponse().getContentAsString()).path("csrfToken").asString();

        // 1. Opaque unlabeled CSV headers with shuffled column order (Viet, Reading, Example, Kanji) without AI key
        String shuffledCsv = String.join("\n",
                "Col1,Col2,Col3,Col4",
                "Tài liệu đặc tả,しようしょ,仕様書を確認してから実装を始めます。,仕様書",
                "Xử lý sự cố,しょうがいたいおう,本番環境で発生した障害対応を行う。,障害対応",
                "Hạn giao hàng,のうき,お客様と合意した納期を守る。,納期"
        );
        MockMultipartFile shuffledFile = new MockMultipartFile(
                "file", "shuffled.csv", "text/csv", shuffledCsv.getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/vocabulary/import/preview")
                        .file(shuffledFile)
                        .param("setName", "IT Import Smart")
                        .param("useAi", "false")
                        .header("X-CSRF-TOKEN", csrf)
                        .session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasHeader").value(true))
                .andExpect(jsonPath("$.rawHeaders.length()").value(4))
                .andExpect(jsonPath("$.rawRows.length()").value(4))
                .andExpect(jsonPath("$.columnMapping.vietnamese").value(0))
                .andExpect(jsonPath("$.columnMapping.reading").value(1))
                .andExpect(jsonPath("$.columnMapping.example").value(2))
                .andExpect(jsonPath("$.columnMapping.japanese").value(3))
                .andExpect(jsonPath("$.entries.length()").value(3))
                .andExpect(jsonPath("$.entries[0].japanese").value("仕様書"))
                .andExpect(jsonPath("$.entries[0].reading").value("しようしょ"))
                .andExpect(jsonPath("$.entries[0].vietnamese").value("Tài liệu đặc tả"))
                .andExpect(jsonPath("$.entries[0].example").value("仕様書を確認してから実装を始めます。"));

        // 2. Headerless semicolon TXT file auto-detection
        String headerlessTxt = "仕様書;しようしょ;Tài liệu thiết kế\n実装;じっそう;Lập trình cài đặt";
        MockMultipartFile txtFile = new MockMultipartFile(
                "file", "raw.txt", "text/plain", headerlessTxt.getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/vocabulary/import/preview")
                        .file(txtFile)
                        .param("setName", "Raw TXT")
                        .header("X-CSRF-TOKEN", csrf)
                        .session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasHeader").value(false))
                .andExpect(jsonPath("$.entries.length()").value(2))
                .andExpect(jsonPath("$.entries[0].japanese").value("仕様書"))
                .andExpect(jsonPath("$.entries[0].reading").value("しようしょ"))
                .andExpect(jsonPath("$.entries[0].vietnamese").value("Tài liệu thiết kế"));

        // 3. Minimal valid Excel (.xlsx) ZIP archive with Han-Viet + reversed columns
        byte[] xlsxBytes = buildMinimalXlsx(List.of(
                List.of("Nghĩa", "Từ tiếng Nhật", "Hán Việt", "Cách đọc"),
                List.of("Phiên bản", "版", "BẢN", "はん"),
                List.of("Kiểm thử", "試験", "THÍ NGHIỆM", "しけん")
        ));
        MockMultipartFile xlsxFile = new MockMultipartFile(
                "file", "vocab.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsxBytes);

        mockMvc.perform(multipart("/api/vocabulary/import/preview")
                        .file(xlsxFile)
                        .param("setName", "Excel Sheet")
                        .header("X-CSRF-TOKEN", csrf)
                        .session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.delimiterLabel").value("Excel (.xlsx)"))
                .andExpect(jsonPath("$.entries.length()").value(2))
                .andExpect(jsonPath("$.entries[0].japanese").value("版"))
                .andExpect(jsonPath("$.entries[0].reading").value("はん"))
                .andExpect(jsonPath("$.entries[0].hanViet").value("BẢN"))
                .andExpect(jsonPath("$.entries[0].vietnamese").value("Phiên bản"));

        // 4. Download CSV sample template with UTF-8 BOM
        MvcResult templateRes = mockMvc.perform(get("/api/vocabulary/import/template").session(session))
                .andExpect(status().isOk())
                .andReturn();
        byte[] templateBytes = templateRes.getResponse().getContentAsByteArray();
        assertTrue(templateBytes.length > 20
                && (templateBytes[0] & 0xFF) == 0xEF
                && (templateBytes[1] & 0xFF) == 0xBB
                && (templateBytes[2] & 0xFF) == 0xBF);
        String templateText = new String(templateBytes, StandardCharsets.UTF_8);
        assertTrue(templateText.contains("Từ tiếng Nhật"));

        // 5. Confirm supports both 5-field entries (with hanViet) and legacy 4-field entries
        mockMvc.perform(post("/api/vocabulary/import/confirm")
                        .header("X-CSRF-TOKEN", csrf)
                        .session(session)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {
                                  "setName": "Excel Sheet",
                                  "entries": [
                                    {"japanese":"版","reading":"はん","hanViet":"BẢN","vietnamese":"Phiên bản","example":""},
                                    {"japanese":"設計","reading":"せっけい","vietnamese":"Thiết kế","example":"詳細設計を書く。"}
                                  ]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imported").value(2))
                .andExpect(jsonPath("$.entries[0].hanViet").value("BẢN"));
    }

    @Test
    void importSupportsLargeCsvAndXlsxDatasetsBeyondFiveHundredRows() throws Exception {
        MvcResult reg = register("bigdata@example.com", "Big Data");
        JsonNode regJson = objectMapper.readTree(reg.getResponse().getContentAsString());
        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        String csrf = regJson.path("csrfToken").asString();
        Long userId = appUserRepository.findByEmail("bigdata@example.com").orElseThrow().getId();

        StringBuilder csv = new StringBuilder("Japanese,Reading,Vietnamese\n");
        for (int i = 1; i <= 1500; i++) {
            csv.append("単語").append(i).append(",たんご").append(i).append(",Nghĩa số ").append(i).append('\n');
        }
        MockMultipartFile bigCsv = new MockMultipartFile(
                "file", "large.csv", "text/csv", csv.toString().getBytes(StandardCharsets.UTF_8));
        MvcResult previewRes = mockMvc.perform(multipart("/api/vocabulary/import/preview")
                        .file(bigCsv)
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entries.length()").value(1500))
                .andReturn();

        JsonNode parsedEntries = objectMapper.readTree(previewRes.getResponse().getContentAsString()).path("entries");
        List<Map<String, String>> commitList = new java.util.ArrayList<>(1500);
        for (JsonNode n : parsedEntries) {
            commitList.add(Map.of(
                    "japanese", n.path("japanese").asString(),
                    "reading", n.path("reading").asString(),
                    "hanViet", "",
                    "vietnamese", n.path("vietnamese").asString(),
                    "example", ""
            ));
        }

        mockMvc.perform(post("/api/vocabulary/import/confirm")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "setName", "Dataset 1500",
                                "entries", commitList
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imported").value(1500));
        assertEquals(1500, vocabularyEntryRepository.countByUserId(userId));

        List<List<String>> xlsxRows = new java.util.ArrayList<>();
        xlsxRows.add(List.of("Từ vựng", "Hiragana", "Nghĩa"));
        for (int i = 1; i <= 800; i++) {
            xlsxRows.add(List.of("試験語" + i, "しけんご" + i, "Từ Excel " + i));
        }
        MockMultipartFile bigXlsx = new MockMultipartFile(
                "file", "large.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                buildMinimalXlsx(xlsxRows));
        mockMvc.perform(multipart("/api/vocabulary/import/preview")
                        .file(bigXlsx)
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entries.length()").value(800))
                .andExpect(jsonPath("$.delimiterLabel").value("Excel (.xlsx)"));
    }

    private byte[] buildMinimalXlsx(List<List<String>> rows) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        List<String> shared = new java.util.ArrayList<>();
        StringBuilder sheet = new StringBuilder();
        sheet.append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
        sheet.append("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>");
        for (int r = 0; r < rows.size(); r++) {
            sheet.append("<row r=\"").append(r + 1).append("\">");
            List<String> cols = rows.get(r);
            for (int c = 0; c < cols.size(); c++) {
                int idx = shared.size();
                shared.add(cols.get(c));
                String ref = "" + (char) ('A' + c) + (r + 1);
                sheet.append("<c r=\"").append(ref).append("\" t=\"s\"><v>").append(idx).append("</v></c>");
            }
            sheet.append("</row>");
        }
        sheet.append("</sheetData></worksheet>");

        StringBuilder sst = new StringBuilder();
        sst.append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
        sst.append("<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">");
        for (String s : shared) {
            String escaped = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
            sst.append("<si><t>").append(escaped).append("</t></si>");
        }
        sst.append("</sst>");

        try (ZipOutputStream zos = new ZipOutputStream(baos, StandardCharsets.UTF_8)) {
            zos.putNextEntry(new ZipEntry("xl/sharedStrings.xml"));
            zos.write(sst.toString().getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("xl/worksheets/sheet1.xml"));
            zos.write(sheet.toString().getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return baos.toByteArray();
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
}
