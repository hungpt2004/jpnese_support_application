package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.career.service.NippoRuleService;
import com.example.it_jp_interview_server.jlpt.api.GrammarDataController;
import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ProtectedDatasetStorageTests {

    @Autowired
    private ProtectedDatasetService datasetService;

    @Autowired
    private NippoRuleService nippoRuleService;

    @Autowired
    private MockMvc mockMvc;

    @Test
    void syncsLocalDatasetsAndServesDbOnlyFallbackWithoutClasspathFile() throws Exception {
        ProtectedDatasetService.SyncReport first = datasetService.syncAllLocalDatasets();
        Assertions.assertTrue(first.syncedKeys().contains("jlpt/speedmaster_n2_jissen.json"));
        Assertions.assertTrue(first.syncedKeys().contains("jlpt/speedmaster_n2_mock.json"));
        Assertions.assertTrue(first.syncedKeys().contains("kanji/kanji_catalog.json"));
        Assertions.assertTrue(first.syncedKeys().contains("grammar/grammar-n2.json"));
        Assertions.assertTrue(first.syncedKeys().contains("grammar/grammar-n1.json"));
        Assertions.assertTrue(first.syncedKeys().stream().anyMatch(k -> k.startsWith("nippo_rule/")));

        ProtectedDatasetService.SyncReport second = datasetService.syncAllLocalDatasets();
        Assertions.assertEquals(0, second.updated());
        Assertions.assertEquals(first.syncedKeys().size(), second.unchanged());

        // DB-only grammar level (no file in classpath) must still be served via GrammarDataController
        datasetService.upsertDataset(
                "grammar/grammar-n3.json",
                "grammar",
                "application/json",
                "{\"level\":\"N3\",\"total\":1,\"items\":[{\"id\":1,\"pattern\":\"～はずだ\"}]}"
        );

        MvcResult res = mockMvc.perform(get("/modules/grammar/grammar-n3.json"))
                .andExpect(status().isOk())
                .andReturn();
        Assertions.assertTrue(res.getResponse().getContentAsString().contains("はずだ"));
        String etag = res.getResponse().getHeader(HttpHeaders.ETAG);
        Assertions.assertNotNull(etag);

        mockMvc.perform(get("/data/grammar-n3.json").header(HttpHeaders.IF_NONE_MATCH, etag))
                .andExpect(status().isNotModified());

        // DB-only Nippo rule must be visible in NippoRuleService
        datasetService.upsertDataset(
                "nippo_rule/dbteacher/rule.txt",
                "nippo_rule",
                "text/plain",
                "DB-only teacher rule content"
        );
        NippoRuleService.TeacherRuleBundle dbTeacher = nippoRuleService.getTeacherRule("dbteacher");
        Assertions.assertTrue(dbTeacher.hasRuleFile());
        Assertions.assertTrue(dbTeacher.ruleText().contains("DB-only teacher rule content"));
    }
}
