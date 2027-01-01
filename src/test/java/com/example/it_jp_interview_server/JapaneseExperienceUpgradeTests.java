package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.gamification.domain.UserRewardWallet;
import com.example.it_jp_interview_server.gamification.persistence.UserRewardWalletRepository;
import com.example.it_jp_interview_server.gamification.service.AnimeCardService;
import com.example.it_jp_interview_server.gamification.service.LeaderboardRealtimePublisher;
import com.example.it_jp_interview_server.kaiwa.realtime.RealtimeSessionRegistry;
import com.example.it_jp_interview_server.translation.domain.TranslationExercise;
import com.example.it_jp_interview_server.translation.persistence.TranslationExerciseRepository;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class JapaneseExperienceUpgradeTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AnimeCardService animeCardService;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private UserRewardWalletRepository walletRepository;

    @Autowired
    private TranslationExerciseRepository translationExerciseRepository;

    @Autowired
    private RealtimeSessionRegistry realtimeSessionRegistry;

    @Autowired
    private LeaderboardRealtimePublisher leaderboardRealtimePublisher;

    private MockHttpSession registerAndGetSession(String email, String name) throws Exception {
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "name", name,
                                "password", "Password123!"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        return (MockHttpSession) reg.getRequest().getSession(false);
    }

    @Test
    void kanjiPrefetchMasteryAndPracticePointsPreventFarming() throws Exception {
        String email = "kanji-pts-" + System.nanoTime() + "@example.com";
        MockHttpSession session = registerAndGetSession(email, "KanjiPointsUser");
        String csrf = (String) session.getAttribute("csrfToken");

        // 1. Batch prefetch returns details cleanly
        mockMvc.perform(get("/api/kanji/prefetch?chars=学,生").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.details['学'].kanji").value("学"))
                .andExpect(jsonPath("$.details['生'].kanji").value("生"));

        // 2. First time mastering N5 Kanji '学' awards +8 coins/XP
        mockMvc.perform(post("/api/kanji/mastery")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"kanji\":\"学\",\"status\":\"MASTERED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mastered").value(true))
                .andExpect(jsonPath("$.pointsEarned").value(8))
                .andExpect(jsonPath("$.pointsBalance").value(8));

        // 3. Anti-farm: unlearning and re-mastering '学' does NOT award points again
        mockMvc.perform(post("/api/kanji/mastery")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"kanji\":\"学\",\"status\":\"UNLEARNED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0));

        mockMvc.perform(post("/api/kanji/mastery")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"kanji\":\"学\",\"status\":\"MASTERED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0));

        // 4. Stroke practice reward awards once per Kanji per day
        mockMvc.perform(post("/api/kanji/practice-reward")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"kanji\":\"学\",\"strokesDrawn\":4}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(5))
                .andExpect(jsonPath("$.alreadyClaimedToday").value(false));

        mockMvc.perform(post("/api/kanji/practice-reward")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"kanji\":\"学\",\"strokesDrawn\":4}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0))
                .andExpect(jsonPath("$.alreadyClaimedToday").value(true));
    }

    @Test
    void interviewSaveUpdateAndSavedProgressPersistenceWork() throws Exception {
        String email = "interview-save-" + System.nanoTime() + "@example.com";
        MockHttpSession session = registerAndGetSession(email, "InterviewUser");
        String csrf = (String) session.getAttribute("csrfToken");

        String question = "自己紹介をお願いします。";
        String savePayload = objectMapper.writeValueAsString(Map.of(
                "question", question,
                "category", "基本",
                "answerJapanese", "はじめまして。Javaバックエンドエンジニアのフンと申します。",
                "answerVietnamese", "Xin chào, tôi là Hùng, kỹ sư Java Backend.",
                "source", "USER",
                "score", 86,
                "feedback", Map.of(
                        "score", 86,
                        "strengths", "Bố cục rõ ràng, lịch sự.",
                        "improvements", "Có thể bổ sung số năm kinh nghiệm."
                )
        ));

        // 1. First save persists answer + feedback + awards +15 xu
        mockMvc.perform(post("/api/interview/save-answer")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(savePayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(15))
                .andExpect(jsonPath("$.saved.answerJapanese").value("はじめまして。Javaバックエンドエンジニアのフンと申します。"))
                .andExpect(jsonPath("$.saved.lastScore").value(86))
                .andExpect(jsonPath("$.saved.feedback.strengths").value("Bố cục rõ ràng, lịch sự."));

        // 2. Progress endpoint exposes savedAnswers map
        mockMvc.perform(get("/api/interview/progress").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.savedAnswers['自己紹介をお願いします。'].answerJapanese")
                        .value("はじめまして。Javaバックエンドエンジニアのフンと申します。"))
                .andExpect(jsonPath("$.savedAnswers['自己紹介をお願いします。'].answerSource").value("USER"));

        // 3. Updating saved answer (e.g. hand-edited AI text) updates record without double-rewarding
        String updatePayload = objectMapper.writeValueAsString(Map.of(
                "question", question,
                "category", "基本",
                "answerJapanese", "はじめまして。3年間Java開発を担当しているフンと申します。",
                "source", "AI_EDITED"
        ));
        mockMvc.perform(post("/api/interview/save-answer")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0))
                .andExpect(jsonPath("$.saved.answerSource").value("AI_EDITED"))
                .andExpect(jsonPath("$.saved.answerJapanese").value("はじめまして。3年間Java開発を担当しているフンと申します。"));
    }

    @Test
    void animeTcgCardsJapaneseRanksAndLeaderboardWorkEndToEnd() throws Exception {
        HttpServer mockAniList = HttpServer.create(new InetSocketAddress(0), 0);
        mockAniList.createContext("/graphql", exchange -> {
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            String respJson;
            if (reqBody.contains("Page(")) {
                respJson = """
                        {"data":{"Page":{"media":[{"id":21,"type":"ANIME","title":{"romaji":"ONE PIECE","english":"One Piece","native":"ワンピース"},"coverImage":{"large":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx21.png","color":"#e4a15d"},"genres":["Action"]}]}}}
                        """;
            } else {
                respJson = """
                        {"data":{"Media":{"id":21,"title":{"romaji":"ONE PIECE","english":"One Piece","native":"ワンピース"},"coverImage":{"large":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx21.png","color":"#e4a15d"},"characters":{"edges":[{"role":"MAIN","node":{"id":40,"name":{"full":"Monkey D. Luffy","native":"モンキー・D・ルフィ"},"image":{"large":"https://s4.anilist.co/file/anilistcdn/character/large/b40-ch1.png"},"favourites":78000}},{"role":"SUPPORTING","node":{"id":723,"name":{"full":"Nami","native":"ナミ"},"image":{"large":"https://s4.anilist.co/file/anilistcdn/character/large/b723-ch2.png"},"favourites":1800}}]}}}}
                        """;
            }
            byte[] bytes = respJson.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockAniList.start();

        try {
            animeCardService.setAnilistUrlForTesting("http://127.0.0.1:" + mockAniList.getAddress().getPort() + "/graphql");

            String emailA = "tcg-top-" + System.nanoTime() + "@example.com";
            String emailB = "tcg-runner-" + System.nanoTime() + "@example.com";
            MockHttpSession sessionA = registerAndGetSession(emailA, "LuffySensei");
            MockHttpSession sessionB = registerAndGetSession(emailB, "ZoroLearner");
            String csrfA = (String) sessionA.getAttribute("csrfToken");

            // Give User A 2000 XP & coins, User B 600 XP
            var userA = appUserRepository.findByEmail(emailA).orElseThrow();
            var userB = appUserRepository.findByEmail(emailB).orElseThrow();
            UserRewardWallet walletA = walletRepository.findByUserId(userA.getId()).orElseGet(() -> new UserRewardWallet(userA.getId()));
            walletA.addPoints(2000, true);
            walletRepository.save(walletA);
            UserRewardWallet walletB = walletRepository.findByUserId(userB.getId()).orElseGet(() -> new UserRewardWallet(userB.getId()));
            walletB.addPoints(600, true);
            walletRepository.save(walletB);

            // 1. Search series via mocked AniList
            mockMvc.perform(get("/api/anime-cards/series?q=One+Piece").session(sessionA))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.series[0].mediaId").value(21))
                    .andExpect(jsonPath("$.series[0].titleJa").value("ワンピース"));

            // 2. Fetch character TCG cards for One Piece (id=21)
            mockMvc.perform(get("/api/anime-cards/series/21/characters").session(sessionA))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.seriesTitle").value("One Piece"))
                    .andExpect(jsonPath("$.cards[0].cardKey").value("al-40"))
                    .andExpect(jsonPath("$.cards[0].rarity").value("UR"))
                    .andExpect(jsonPath("$.cards[0].costCoins").value(420))
                    .andExpect(jsonPath("$.cards[0].characterNameJa").value("モンキー・D・ルフィ"));

            // 3. Redeem UR Luffy card & verify auto-equip + balance deduction
            MvcResult redeemRes = mockMvc.perform(post("/api/anime-cards/redeem")
                            .session(sessionA)
                            .header("X-CSRF-TOKEN", csrfA)
                            .contentType(APPLICATION_JSON)
                            .content("{\"cardKey\":\"al-40\",\"seriesId\":21}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.pointsBalance").value(1580))
                    .andExpect(jsonPath("$.card.rarity").value("UR"))
                    .andExpect(jsonPath("$.equippedCard.characterName").value("Monkey D. Luffy"))
                    .andReturn();
            JsonNode redeemNode = objectMapper.readTree(redeemRes.getResponse().getContentAsString());
            long cardId = redeemNode.path("card").path("id").asLong();

            // Duplicate redeem returns 409
            mockMvc.perform(post("/api/anime-cards/redeem")
                            .session(sessionA)
                            .header("X-CSRF-TOKEN", csrfA)
                            .contentType(APPLICATION_JSON)
                            .content("{\"cardKey\":\"al-40\",\"seriesId\":21}"))
                    .andExpect(status().isConflict());

            // 4. Save favorite anime & verify dashboard includes Japanese rank + equipped Anime card
            mockMvc.perform(post("/api/anime-cards/favorite")
                            .session(sessionA)
                            .header("X-CSRF-TOKEN", csrfA)
                            .contentType(APPLICATION_JSON)
                            .content("{\"seriesTitle\":\"One Piece\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.favoriteAnimeSeries").value("One Piece"));

            mockMvc.perform(get("/api/dashboard").session(sessionA))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.rankInfo.title").value(Matchers.containsString("門下生")))
                    .andExpect(jsonPath("$.equippedCard.id").value(cardId))
                    .andExpect(jsonPath("$.favoriteAnimeSeries").value("One Piece"));

            // 5. Leaderboard ranks User A above User B and enforces strict Top 10 cap even if limit=50 is requested
            mockMvc.perform(get("/api/leaderboard?category=xp&limit=50").session(sessionB))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.category").value("xp"))
                    .andExpect(jsonPath("$.entries.length()").value(Matchers.lessThanOrEqualTo(10)))
                    .andExpect(jsonPath("$.myEntry.displayName").value("ZoroLearner"))
                    .andExpect(jsonPath("$.entries[?(@.displayName=='LuffySensei')].equippedCard.rarity", Matchers.hasItem("UR")))
                    .andExpect(jsonPath("$.gapToAbove").value(Matchers.greaterThan(0)));

            // 6. Verify frontend assets expose new UI hooks & Top 10 / hidden-rule UX
            String rankJs = mockMvc.perform(get("/js/rank-profile.js").session(sessionA))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
            Assertions.assertTrue(rankJs.contains("openAnimeCardStudioModal"));
            Assertions.assertTrue(rankJs.contains("reconcileBinderSlots"));
            Assertions.assertTrue(rankJs.contains("binder-book"));
            Assertions.assertTrue(rankJs.contains("playLeaderboardFlipAnimation"));
            Assertions.assertTrue(rankJs.contains("leaderboard-updated"));
            Assertions.assertTrue(rankJs.contains("rank-updated"));
            Assertions.assertTrue(rankJs.contains("limit=10"));
            Assertions.assertTrue(rankJs.contains("Top 10 Bảng xếp hạng"));
            Assertions.assertTrue(rankJs.contains("loadLeaderboard"));

            String transJs = mockMvc.perform(get("/js/translation.js").session(sessionA))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
            Assertions.assertTrue(transJs.contains("trans-reward-chip"));

            String rewardsJs = mockMvc.perform(get("/js/rewards.js").session(sessionA))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
            Assertions.assertTrue(rewardsJs.contains("Luyện dịch đọc hiểu AI"));
            Assertions.assertFalse(rewardsJs.contains("N5 +8 · N4 +10"));

            mockMvc.perform(get("/css/enhancements.css").session(sessionA))
                    .andExpect(status().isOk())
                    .andExpect(content().string(Matchers.containsString(".anime-studio-body")))
                    .andExpect(content().string(Matchers.containsString(".binder-spine")))
                    .andExpect(content().string(Matchers.containsString(".binder-pocket")))
                    .andExpect(content().string(Matchers.containsString(".lb-live-badge")))
                    .andExpect(content().string(Matchers.containsString("@keyframes lbRankClimbGlow")));

            mockMvc.perform(get("/js/interview.js").session(sessionA))
                    .andExpect(status().isOk())
                    .andExpect(content().string(Matchers.containsString("saveInterviewAnswerToServer")))
                    .andExpect(content().string(Matchers.containsString("buildSavedAnswerViewMarkup")));
        } finally {
            mockAniList.stop(0);
        }
    }

    @Test
    void realtimePublisherBroadcastsRankAndLeaderboardEventsToConnectedUsers() throws Exception {
        WebSocketSession actorSession = Mockito.mock(WebSocketSession.class);
        Mockito.when(actorSession.getId()).thenReturn("ws-actor-test");
        Mockito.when(actorSession.isOpen()).thenReturn(true);

        WebSocketSession viewerSession = Mockito.mock(WebSocketSession.class);
        Mockito.when(viewerSession.getId()).thenReturn("ws-viewer-test");
        Mockito.when(viewerSession.isOpen()).thenReturn(true);

        realtimeSessionRegistry.register(actorSession, 9001L);
        realtimeSessionRegistry.register(viewerSession, 9002L);
        try {
            leaderboardRealtimePublisher.publishRankAndLeaderboardChange(9001L, "xp", "kanji-test");
            Thread.sleep(700L);

            ArgumentCaptor<TextMessage> actorCaptor = ArgumentCaptor.forClass(TextMessage.class);
            Mockito.verify(actorSession, Mockito.atLeast(2)).sendMessage(actorCaptor.capture());
            boolean actorGotRankUpdate = actorCaptor.getAllValues().stream()
                    .anyMatch(m -> m.getPayload().contains("\"type\":\"rank-updated\""));
            boolean actorGotLeaderboard = actorCaptor.getAllValues().stream()
                    .anyMatch(m -> m.getPayload().contains("\"type\":\"leaderboard-updated\""));
            Assertions.assertTrue(actorGotRankUpdate, "Actor should receive targeted rank-updated event");
            Assertions.assertTrue(actorGotLeaderboard, "Actor should receive leaderboard-updated broadcast");

            ArgumentCaptor<TextMessage> viewerCaptor = ArgumentCaptor.forClass(TextMessage.class);
            Mockito.verify(viewerSession, Mockito.atLeastOnce()).sendMessage(viewerCaptor.capture());
            boolean viewerGotLeaderboard = viewerCaptor.getAllValues().stream()
                    .anyMatch(m -> m.getPayload().contains("\"type\":\"leaderboard-updated\""));
            Assertions.assertTrue(viewerGotLeaderboard, "Other connected users should receive leaderboard-updated broadcast");
        } finally {
            realtimeSessionRegistry.unregister(actorSession);
            realtimeSessionRegistry.unregister(viewerSession);
        }
    }

    @Test
    void coinEconomyNewChannelsAndAntiCheatGuardsWorkEndToEnd() throws Exception {
        String email = "economy-guard-" + System.nanoTime() + "@example.com";
        MockHttpSession session = registerAndGetSession(email, "EconomyTester");
        String csrf = (String) session.getAttribute("csrfToken");
        var user = appUserRepository.findByEmail(email).orElseThrow();

        // 1. Anti-cheat: Direct session-bonus script call with 0 real vocab answers earns 0 xu
        mockMvc.perform(post("/api/rewards/session-bonus")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"gameMode\":\"speed-quiz\",\"correctCount\":5,\"totalCount\":5}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.awardedPoints").value(0))
                .andExpect(jsonPath("$.capped").value(true));

        // 2. Vocab Flashcard mastery awards +4 xu once, resists toggle & delete+re-add farming, and rejects blank cards
        MvcResult wordRes = mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"setName\":\"N2 Core\",\"japanese\":\"品質管理\",\"reading\":\"ひんしつかんり\",\"vietnamese\":\"Quản lý chất lượng\"}"))
                .andExpect(status().isOk())
                .andReturn();
        long entryId = objectMapper.readTree(wordRes.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(post("/api/vocabulary/" + entryId + "/mastery")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"masteryStatus\":\"MASTERED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(4))
                .andExpect(jsonPath("$.pointsBalance").value(4));

        // Toggle UNLEARNED -> MASTERED does NOT double-award
        mockMvc.perform(post("/api/vocabulary/" + entryId + "/mastery")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"masteryStatus\":\"UNLEARNED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0));

        mockMvc.perform(post("/api/vocabulary/" + entryId + "/mastery")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"masteryStatus\":\"MASTERED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0));

        // Delete & re-add the exact same word in another book -> STILL 0 xu (account-wide dedup!)
        mockMvc.perform(delete("/api/vocabulary/" + entryId)
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isNoContent());

        MvcResult readdRes = mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"setName\":\"Farm Book\",\"japanese\":\"品質管理\",\"reading\":\"ひんしつかんり\",\"vietnamese\":\"Quản lý chất lượng\"}"))
                .andExpect(status().isOk())
                .andReturn();
        long readdedId = objectMapper.readTree(readdRes.getResponse().getContentAsString()).path("id").asLong();
        mockMvc.perform(post("/api/vocabulary/" + readdedId + "/mastery")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"masteryStatus\":\"MASTERED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0));

        // Blank dummy word (no meaning, no reading) earns 0 xu
        MvcResult blankWordRes = mockMvc.perform(post("/api/vocabulary")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"setName\":\"Farm Book\",\"japanese\":\"テスト語\"}"))
                .andExpect(status().isOk())
                .andReturn();
        long blankId = objectMapper.readTree(blankWordRes.getResponse().getContentAsString()).path("id").asLong();
        mockMvc.perform(post("/api/vocabulary/" + blankId + "/mastery")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"masteryStatus\":\"MASTERED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0));

        // 3. Kanji test: modest combo-driven coins, server clamps spoofed maxStreak, 15s anti-spam cooldown
        List<Map<String, Object>> tenCorrect = List.of(
                Map.of("kanji", "学", "correct", true),
                Map.of("kanji", "生", "correct", true),
                Map.of("kanji", "日", "correct", true),
                Map.of("kanji", "本", "correct", true),
                Map.of("kanji", "語", "correct", true),
                Map.of("kanji", "会", "correct", true),
                Map.of("kanji", "社", "correct", true),
                Map.of("kanji", "仕", "correct", true),
                Map.of("kanji", "事", "correct", true),
                Map.of("kanji", "時", "correct", true)
        );
        mockMvc.perform(post("/api/kanji/test/submit")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "maxStreak", 99,
                                "demoteWrongMastered", false,
                                "results", tenCorrect
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.effectiveStreak").value(10))
                .andExpect(jsonPath("$.pointsEarned").value(24))
                .andExpect(jsonPath("$.cooldownBlocked").value(false));

        // Immediate 2nd submit within 15s cooldown earns 0 xu
        mockMvc.perform(post("/api/kanji/test/submit")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "maxStreak", 10,
                                "demoteWrongMastered", false,
                                "results", tenCorrect
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0))
                .andExpect(jsonPath("$.cooldownBlocked").value(true));

        // 4. Translation grading: hidden score-based coins, delta-only upgrade, no formula leaked, strictly < 100 xu
        TranslationExercise ex = new TranslationExercise(
                user.getId(),
                LocalDate.now(),
                "N2",
                "tanbun",
                "Kiểm thử hệ thống",
                "昨日の会議で新しいプロジェクトの方針が決定されました。",
                "[]",
                "Trong cuộc họp hôm qua, định hướng của dự án mới đã được quyết định.",
                "[]",
                false
        );
        ex = translationExerciseRepository.save(ex);

        // Very short spam submission -> 0 xu
        mockMvc.perform(post("/api/translation/exercises/" + ex.getId() + "/grade")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"userTranslation\":\"abc\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0));

        // Mid-quality translation -> earns modest score-based coins
        MvcResult midGradeRes = mockMvc.perform(post("/api/translation/exercises/" + ex.getId() + "/grade")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"userTranslation\":\"Trong cuộc họp hôm qua, kế hoạch dự án đã bàn bạc.\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(Matchers.greaterThan(0)))
                .andExpect(jsonPath("$.pointsEarned").value(Matchers.lessThanOrEqualTo(30)))
                .andExpect(jsonPath("$.rewardBreakdown").doesNotExist())
                .andReturn();
        int firstCoins = objectMapper.readTree(midGradeRes.getResponse().getContentAsString()).path("pointsEarned").asInt();

        // Re-submitting exact same translation -> 0 xu (anti-farm!)
        mockMvc.perform(post("/api/translation/exercises/" + ex.getId() + "/grade")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"userTranslation\":\"Trong cuộc họp hôm qua, kế hoạch dự án đã bàn bạc.\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pointsEarned").value(0));

        // Improving to 100/100 translation -> pays ONLY the positive tier delta, total <= 30 (< 100 xu gen cost!)
        MvcResult perfectGradeRes = mockMvc.perform(post("/api/translation/exercises/" + ex.getId() + "/grade")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content("{\"userTranslation\":\"Trong cuộc họp hôm qua, định hướng của dự án mới đã được quyết định.\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.score").value(100))
                .andExpect(jsonPath("$.pointsEarned").value(Matchers.greaterThan(0)))
                .andReturn();
        int deltaCoins = objectMapper.readTree(perfectGradeRes.getResponse().getContentAsString()).path("pointsEarned").asInt();
        Assertions.assertEquals(28, firstCoins + deltaCoins, "N2 100-score total should be 25 + 3 = 28 xu across delta upgrades");

        // 5. Leaderboard strictly returns Top 10 even when >10 users exist
        for (int i = 0; i < 11; i++) {
            registerAndGetSession("top10-seed-" + i + "-" + System.nanoTime() + "@example.com", "SeedLearner" + i);
        }
        mockMvc.perform(get("/api/leaderboard?category=xp&limit=50").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entries.length()").value(10))
                .andExpect(jsonPath("$.totalUsers").value(Matchers.greaterThanOrEqualTo(12)))
                .andExpect(jsonPath("$.myEntry.displayName").value("EconomyTester"));

        // 6. Lightweight analytics tracking endpoint accepts guest & logged-in visits/page-views/study duration
        mockMvc.perform(post("/api/analytics/track")
                        .session(session)
                        .contentType(APPLICATION_JSON)
                        .content("""
                                {"visitorId":"vis123","sessionId":"sess123","events":[
                                  {"eventType":"VISIT","pagePath":"/home","deviceType":"desktop"},
                                  {"eventType":"PAGE_VIEW","pagePath":"/kanji","deviceType":"desktop"},
                                  {"eventType":"STUDY_DURATION","pagePath":"/kanji","durationSeconds":90,"deviceType":"desktop"}
                                ]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accepted").value(3));
    }

    @Test
    void sessionIncludesEmailAndFlashcardProgressPersistsBothVocabAndKanji() throws Exception {
        String email = "fc-resume-" + System.nanoTime() + "@example.com";
        MockHttpSession session = registerAndGetSession(email, "ResumeLearner");
        String csrf = (String) session.getAttribute("csrfToken");

        // 1. /api/session exposes email so localStorage identity key stays consistent across reloads
        mockMvc.perform(get("/api/session").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.email").value(email));

        // 2. Save & reload Vocabulary flashcard progress (including __ALL__ and named book)
        mockMvc.perform(post("/api/vocabulary/flashcard-progress")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "bookKey", "SOUMATOME N2",
                                "filterMode", "unlearned",
                                "currentIndex", 46,
                                "currentEntryId", 9912L,
                                "totalCards", 1351,
                                "completed", false
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookKey").value("SOUMATOME N2"))
                .andExpect(jsonPath("$.currentIndex").value(46))
                .andExpect(jsonPath("$.currentEntryId").value(9912));

        // 3. Save & reload Kanji flashcard progress using __KANJI__:<level> key & Unicode codePoint
        int kanjiCodePoint = "学".codePointAt(0);
        mockMvc.perform(post("/api/vocabulary/flashcard-progress")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "bookKey", "__KANJI__:5",
                                "filterMode", "mastered",
                                "currentIndex", 23,
                                "currentEntryId", kanjiCodePoint,
                                "totalCards", 79,
                                "orderIds", List.of("日", "月", "学"),
                                "completed", false
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookKey").value("__KANJI__:5"))
                .andExpect(jsonPath("$.filterMode").value("mastered"))
                .andExpect(jsonPath("$.currentIndex").value(23))
                .andExpect(jsonPath("$.currentEntryId").value(kanjiCodePoint));

        mockMvc.perform(get("/api/vocabulary/flashcard-progress").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.progressByBook['SOUMATOME N2'].currentEntryId").value(9912))
                .andExpect(jsonPath("$.progressByBook['__KANJI__:5'].currentEntryId").value(kanjiCodePoint))
                .andExpect(jsonPath("$.progressByBook['__KANJI__:5'].filterMode").value("mastered"));

        // 4. Verify frontend assets include auto-restore & Kanji resume banner hooks across split modules
        String vocabFlashcardsJs = mockMvc.perform(get("/js/vocab-flashcards.js").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        Assertions.assertTrue(vocabFlashcardsJs.contains("applySavedVocabFlashcardIfNeeded"));
        Assertions.assertTrue(vocabFlashcardsJs.contains("overrideIndex"));

        String kanjiFlashcardsJs = mockMvc.perform(get("/js/kanji-flashcard-test.js").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        Assertions.assertTrue(kanjiFlashcardsJs.contains("applySavedKanjiFlashcardIfNeeded"));
        Assertions.assertTrue(kanjiFlashcardsJs.contains("scheduleSaveKanjiFlashcardProgress"));
        Assertions.assertTrue(kanjiFlashcardsJs.contains("flushKanjiFlashcardProgressKeepalive"));

        String kanjiHtml = mockMvc.perform(get("/pages/kanji.html").session(session))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        Assertions.assertTrue(kanjiHtml.contains("kanji-fc-resume-banner"));
        Assertions.assertTrue(kanjiHtml.contains("kanji-fc-resume-continue-btn"));
        Assertions.assertTrue(kanjiHtml.contains("kanji-fc-resume-restart-btn"));
    }

    @Test
    void grammarSectionServes150N2PatternsWithLevelsSearchPaginationAndDetailModal() throws Exception {
        String indexHtml = mockMvc.perform(get("/index.html"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        Assertions.assertTrue(indexHtml.contains("data-view=\"grammar\""));
        Assertions.assertTrue(indexHtml.contains("/js/grammar.js"));
        Assertions.assertTrue(indexHtml.contains("/modules/grammar/grammar.css"));

        String grammarHtml = mockMvc.perform(get("/pages/grammar.html"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        Assertions.assertTrue(grammarHtml.contains("id=\"view-grammar\""));
        Assertions.assertTrue(grammarHtml.contains("data-grammar-level=\"N5\""));
        Assertions.assertTrue(grammarHtml.contains("data-grammar-level=\"N2\""));
        Assertions.assertTrue(grammarHtml.contains("data-grammar-level=\"N1\""));
        Assertions.assertTrue(grammarHtml.contains("grammar-search-input"));
        Assertions.assertTrue(grammarHtml.contains("grammar-list-pane"));
        Assertions.assertTrue(grammarHtml.contains("grammar-inline-detail"));
        Assertions.assertTrue(grammarHtml.contains("grammar-n1-count-badge"));

        mockMvc.perform(get("/modules/grammar/grammar.js"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/modules/grammar/grammar.css"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/js/vocabulary.js"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/pages/vocabulary.html"))
                .andExpect(status().isOk());

        String grammarJsonRaw = mockMvc.perform(get("/data/grammar-n2.json"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode root = objectMapper.readTree(grammarJsonRaw);
        Assertions.assertEquals("N2", root.path("level").asString());
        Assertions.assertTrue(root.path("items").size() >= 150);
        JsonNode item43 = root.path("items").get(42);
        Assertions.assertEquals(43, item43.path("id").asInt());
        Assertions.assertTrue(item43.path("pattern").asString().contains("にもかかわらず"));
        Assertions.assertFalse(item43.path("structure").asString().isBlank());
        Assertions.assertFalse(item43.path("usage").asString().isBlank());
        Assertions.assertTrue(item43.path("examples").size() >= 1);
        Assertions.assertTrue(item43.path("confusing").size() >= 1);

        String grammarN1Raw = mockMvc.perform(get("/data/grammar-n1.json"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode n1Root = objectMapper.readTree(grammarN1Raw);
        Assertions.assertEquals("N1", n1Root.path("level").asString());
        Assertions.assertEquals(180, n1Root.path("items").size());
        JsonNode n1First = n1Root.path("items").get(0);
        Assertions.assertEquals(1, n1First.path("id").asInt());
        Assertions.assertTrue(n1First.path("pattern").asString().contains("がてら"));
        Assertions.assertFalse(n1First.path("structure").asString().isBlank());
        Assertions.assertFalse(n1First.path("usage").asString().isBlank());
        Assertions.assertTrue(n1First.path("examples").size() >= 1);
        Assertions.assertTrue(n1First.path("confusing").size() >= 1);
    }
}
