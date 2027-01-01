package com.example.it_jp_interview_server;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.hamcrest.Matchers;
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
class JlptMockExamTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private MockHttpSession registerUser(String prefix, String name) throws Exception {
        String email = prefix + "-" + System.nanoTime() + "@example.com";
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
    void jlptLevelStructuresCatalogPartFilteringStudyToolsCommentsAndScoringWork() throws Exception {
        MockHttpSession session = registerUser("jlpt-student", "Minh JLPT");
        String csrf = (String) session.getAttribute("csrfToken");

        // 1. Catalog exposes N5–N1 structures (3 separate booklets N5/N4/N3 vs 2 combined N2/N1) & PowerDrill / 20-nichi books
        MvcResult catalogRes = mockMvc.perform(get("/api/jlpt-mock/exams").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.levelStructures.N5.totalMinutes").value(90))
                .andExpect(jsonPath("$.levelStructures.N4.totalMinutes").value(115))
                .andExpect(jsonPath("$.levelStructures.N3.totalMinutes").value(140))
                .andExpect(jsonPath("$.levelStructures.N2.bookletMode").value("COMBINED_2"))
                .andExpect(jsonPath("$.levelStructures.N2.totalMinutes").value(155))
                .andExpect(jsonPath("$.levelStructures.N1.bookletMode").value("COMBINED_2"))
                .andExpect(jsonPath("$.levelStructures.N1.totalMinutes").value(165))
                .andExpect(jsonPath("$.bookSeriesCatalog.length()").value(3))
                .andExpect(jsonPath("$.exams.length()", Matchers.greaterThanOrEqualTo(11)))
                .andReturn();

        JsonNode catalogJson = objectMapper.readTree(catalogRes.getResponse().getContentAsString());
        assertEquals(3, catalogJson.path("levelStructures").path("N3").path("booklets").size());
        assertEquals(2, catalogJson.path("levelStructures").path("N2").path("booklets").size());
        assertEquals(2, catalogJson.path("levelStructures").path("N1").path("booklets").size());
        boolean hasReal202507 = false;
        boolean hasSpeedMaster = false;
        for (JsonNode ex : catalogJson.path("exams")) {
            if ("jlpt-n2-2025-07".equals(ex.path("id").asText()) && ex.path("questionCount").asInt() == 69) {
                hasReal202507 = true;
            }
            if ("sm-n2-bunpou-jissen-1".equals(ex.path("id").asText()) && ex.path("questionCount").asInt() == 31) {
                hasSpeedMaster = true;
            }
        }
        assertTrue(hasReal202507, "Real JLPT N2 2025-07 exam with 69 questions must be present in catalog");
        assertTrue(hasSpeedMaster, "Real SpeedMaster N2 Jissen 1 exam with 31 questions must be present in catalog");

        // 2. STUDY4 Part-level filtering (only goi & dokkai), solutions stripped during taking
        MvcResult filteredRes = mockMvc.perform(get("/api/jlpt-mock/exams/n3-powerdrill-01?parts=goi,dokkai")
                        .session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.practiceMode").value("SECTION"))
                .andReturn();
        JsonNode filteredExam = objectMapper.readTree(filteredRes.getResponse().getContentAsString());
        JsonNode qs = filteredExam.path("questions");
        assertTrue(qs.size() >= 6);
        for (JsonNode q : qs) {
            String part = q.path("part").asText();
            assertTrue("goi".equals(part) || "dokkai".equals(part), "Unexpected filtered part: " + part);
            assertFalse(q.has("correctIndex"), "correctIndex must not be exposed before submit");
            assertFalse(q.has("explanation"), "explanation must not be exposed before submit");
        }

        // Verify real JLPT 2025-07 Dokkai filtering (18 questions Q52-Q69) and SpeedMaster Book Drill (31 Bunpou questions)
        mockMvc.perform(get("/api/jlpt-mock/exams/jlpt-n2-2025-07?parts=dokkai").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.questions.length()").value(18))
                .andExpect(jsonPath("$.passages.length()").value(11));

        mockMvc.perform(get("/api/jlpt-mock/exams/sm-n2-bunpou-jissen-1?parts=bunpou").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.questions.length()").value(31));

        // 3. Submit FULL attempt on n2-powerdrill-01 with highlights & personal notes -> earns scaled score + xu reward
        Map<String, Integer> answers = new LinkedHashMap<>();
        answers.put("n2-q1", 0);
        answers.put("n2-q2", 0);
        answers.put("n2-q3", 0);
        answers.put("n2-q4", 0);
        answers.put("n2-q5", 0);
        answers.put("n2-q6", 0);
        answers.put("n2-q7", 0);
        answers.put("n2-q8", 0);
        answers.put("n2-q9", 0);
        answers.put("n2-q10", 0);
        answers.put("n2-q11", 0);
        answers.put("n2-q12", 3);
        answers.put("n2-q13", 1);
        answers.put("n2-q14", 0);
        answers.put("n2-q15", 0);
        answers.put("n2-q16", 1);
        answers.put("n2-q17", 1);
        answers.put("n2-q18", 2);
        answers.put("n2-q19", 2);

        Map<String, Object> submitBody = Map.of(
                "selectedParts", List.of("goi", "bunpou", "dokkai", "choukai"),
                "timeLimitMinutes", 155,
                "timeSpentSeconds", 820,
                "answers", answers,
                "highlights", Map.of("passage:n2-p-dokkai-single", List.of(Map.of("text", "失敗を報告できる文化", "color", "yellow"))),
                "notes", Map.of("n2-q3", "総予算 = tổng ngân sách (Mondai 3 語形成 N2)")
        );

        MvcResult submitRes = mockMvc.perform(post("/api/jlpt-mock/exams/n2-powerdrill-01/submit")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(submitBody)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.attempt.scaledScore").value(180))
                .andExpect(jsonPath("$.attempt.passed").value(true))
                .andExpect(jsonPath("$.attempt.practiceMode").value("FULL"))
                .andExpect(jsonPath("$.reward.pointsEarned", Matchers.greaterThan(0)))
                .andReturn();

        JsonNode submitJson = objectMapper.readTree(submitRes.getResponse().getContentAsString());
        long attemptId = submitJson.path("attempt").path("id").asLong();

        // 4. Update highlights & notes post-submit (STUDY4 review annotation)
        mockMvc.perform(put("/api/jlpt-mock/attempts/" + attemptId + "/study-tools")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "highlights", Map.of("passage:n2-p-dokkai-single", List.of(Map.of("text", "失敗の共有", "color", "green"))),
                                "notes", Map.of("n2-q3", "Đã cập nhật ghi chú câu 3 N2")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notes.n2-q3").value("Đã cập nhật ghi chú câu 3 N2"));

        mockMvc.perform(get("/api/jlpt-mock/attempts/" + attemptId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notes.n2-q3").value("Đã cập nhật ghi chú câu 3 N2"))
                .andExpect(jsonPath("$.questions[0].explanation.focusLabel").exists())
                .andExpect(jsonPath("$.questions[0].explanation.optionsDetail").isArray());

        // 5. Post, list & enforce ownership on per-question STUDY4 comment
        MvcResult commentRes = mockMvc.perform(post("/api/jlpt-mock/exams/n2-powerdrill-01/comments")
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf)
                        .contentType(APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "questionId", "n2-q3",
                                "content", "Mẹo nhận biết 総 trước danh từ cực hay!"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.questionId").value("n2-q3"))
                .andReturn();
        long commentId = objectMapper.readTree(commentRes.getResponse().getContentAsString()).path("id").asLong();

        mockMvc.perform(get("/api/jlpt-mock/exams/n2-powerdrill-01/comments?questionId=n2-q3").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].content").value("Mẹo nhận biết 総 trước danh từ cực hay!"));

        // Another user cannot delete Minh's comment
        MockHttpSession otherSession = registerUser("jlpt-other", "Other User");
        String otherCsrf = (String) otherSession.getAttribute("csrfToken");
        mockMvc.perform(delete("/api/jlpt-mock/comments/" + commentId)
                        .session(otherSession)
                        .header("X-CSRF-TOKEN", otherCsrf))
                .andExpect(status().isNotFound());

        // Owner deletes cleanly
        mockMvc.perform(delete("/api/jlpt-mock/comments/" + commentId)
                        .session(session)
                        .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isOk());

        // 6. Verify static UI & sound engine hooks
        mockMvc.perform(get("/pages/jlpt-mock.html").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("jlpt-hl-toolbar")))
                .andExpect(content().string(Matchers.containsString("jlpt-parts-checkboxes")))
                .andExpect(content().string(Matchers.containsString("jlpt-exam-comment-form")));

        mockMvc.perform(get("/js/jlpt-mock.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("loadJlptMockWorkspace")))
                .andExpect(content().string(Matchers.containsString("renderQuestionExplanation")))
                .andExpect(content().string(Matchers.containsString("applySelectionHighlight")));

        mockMvc.perform(get("/js/app-core.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("kotobaSound")))
                .andExpect(content().string(Matchers.containsString("playQuizOutcome")));

        mockMvc.perform(get("/js/kanji-flashcard-test.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("kotobaSound?.playQuizOutcome")));

        mockMvc.perform(get("/js/vocabulary.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("kotobaSound?.playQuizOutcome")));

        mockMvc.perform(get("/js/quizlet-anki-studio.js").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(Matchers.containsString("kotobaSound?.playQuizOutcome")));
    }
}
