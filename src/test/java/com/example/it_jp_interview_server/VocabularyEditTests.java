package com.example.it_jp_interview_server;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class VocabularyEditTests {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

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
}
