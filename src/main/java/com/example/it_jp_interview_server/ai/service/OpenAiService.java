package com.example.it_jp_interview_server.ai.service;

import com.example.it_jp_interview_server.career.service.NippoRuleService;
import com.example.it_jp_interview_server.translation.service.JapaneseNewsService;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/**
 * Facade coordinating Cohere structured JSON workflows across workplace writing,
 * Japanese translation, and vocabulary/Kanji/Kaiwa learning assistants.
 */
@Service
public class OpenAiService {
    private final AiJsonSupport jsonSupport;
    private final OpenAiWorkplaceSupport workplaceSupport;
    private final OpenAiLearningSupport learningSupport;
    private final OpenAiTranslationSupport translationSupport;

    @Autowired
    public OpenAiService(ObjectMapper objectMapper, AiAnalysisService aiAnalysisService) {
        this(
                objectMapper,
                aiAnalysisService,
                "",
                aiAnalysisService != null ? aiAnalysisService.getBaseUrl() : "https://api.cohere.ai/compatibility/v1",
                aiAnalysisService != null ? aiAnalysisService.getModel() : "command-a-plus-05-2026"
        );
    }

    public OpenAiService(
            ObjectMapper objectMapper,
            AiAnalysisService aiAnalysisService,
            String apiKey,
            String baseUrl,
            String defaultModel
    ) {
        this.jsonSupport = new AiJsonSupport(objectMapper, aiAnalysisService, apiKey, baseUrl, defaultModel);
        this.workplaceSupport = new OpenAiWorkplaceSupport(jsonSupport);
        this.learningSupport = new OpenAiLearningSupport(jsonSupport);
        this.translationSupport = new OpenAiTranslationSupport(jsonSupport);
    }

    public boolean isConfigured() {
        return jsonSupport.isConfigured();
    }

    public boolean isOpenAiConfigured() {
        return isConfigured();
    }

    public String getDefaultModel() {
        return jsonSupport.getDefaultModel();
    }

    public Map<String, Object> generateInterviewAnswer(
            String question,
            String category,
            String experience,
            String targetLevel,
            String tone,
            String requestedModel
    ) throws Exception {
        return workplaceSupport.generateInterviewAnswer(question, category, experience, targetLevel, tone, requestedModel);
    }

    public Map<String, Object> evaluateInterviewAnswer(
            String question,
            String category,
            String userAnswer,
            String targetLevel,
            String requestedModel
    ) throws Exception {
        return workplaceSupport.evaluateInterviewAnswer(question, category, userAnswer, targetLevel, requestedModel);
    }

    public Map<String, Object> generateJapaneseMail(
            String category,
            String scenario,
            String politeness,
            String recipientName,
            String recipientOrg,
            String senderName,
            String senderOrg,
            String scheduleInfo,
            String details,
            String requestedModel
    ) throws Exception {
        return workplaceSupport.generateJapaneseMail(
                category, scenario, politeness, recipientName, recipientOrg,
                senderName, senderOrg, scheduleInfo, details, requestedModel
        );
    }

    public Map<String, Object> generateNippoWithAi(
            LocalDate date,
            String reporterName,
            String projectName,
            String workLocation,
            String templateStyle,
            List<Map<String, String>> tasks,
            String nextDayPlan,
            String issuesAndThoughts,
            String requestedModel
    ) throws Exception {
        return workplaceSupport.generateNippoWithAi(
                date, reporterName, projectName, workLocation,
                templateStyle, tasks, nextDayPlan, issuesAndThoughts, requestedModel
        );
    }

    public Map<String, Object> generateNippoByRule(
            NippoRuleService.TeacherRuleBundle teacherRule,
            LocalDate date,
            String companyName,
            String reporterName,
            String studentCode,
            String projectName,
            String workLocation,
            List<Map<String, String>> tasks,
            String nextDayPlan,
            String issuesAndThoughts,
            String requestedModel
    ) throws Exception {
        return generateNippoByRule(
                teacherRule, date, companyName, reporterName, studentCode,
                projectName, workLocation, tasks, true, nextDayPlan, issuesAndThoughts, requestedModel
        );
    }

    public Map<String, Object> generateNippoByRule(
            NippoRuleService.TeacherRuleBundle teacherRule,
            LocalDate date,
            String companyName,
            String reporterName,
            String studentCode,
            String projectName,
            String workLocation,
            List<Map<String, String>> tasks,
            boolean hasNextDayPlan,
            String nextDayPlan,
            String issuesAndThoughts,
            String requestedModel
    ) throws Exception {
        return workplaceSupport.generateNippoByRule(
                teacherRule, date, companyName, reporterName, studentCode,
                projectName, workLocation, tasks, hasNextDayPlan, nextDayPlan, issuesAndThoughts, requestedModel
        );
    }

    public List<Map<String, String>> enrichVocabulary(List<Map<String, String>> entries) throws Exception {
        return learningSupport.enrichVocabulary(entries);
    }

    public Map<String, String> generateVocabularyExample(String japanese, String reading, String vietnamese) throws Exception {
        return learningSupport.generateVocabularyExample(japanese, reading, vietnamese);
    }

    public List<Map<String, Object>> generateKanjiTestQuestions(
            List<Map<String, Object>> targets,
            String readingScope
    ) throws Exception {
        return learningSupport.generateKanjiTestQuestions(targets, readingScope);
    }

    public Map<String, Object> breakdownJapaneseSentence(String sentenceJa, String targetWord, String targetMeaningVi)
            throws Exception {
        return learningSupport.breakdownJapaneseSentence(sentenceJa, targetWord, targetMeaningVi);
    }

    public List<Map<String, Object>> checkSemanticMeanings(List<Map<String, String>> items) throws Exception {
        return learningSupport.checkSemanticMeanings(items);
    }

    public Map<String, Object> generateTranslationExercise(
            String jlptLevel,
            String passageType,
            LocalDate date
    ) throws Exception {
        return generateTranslationExercise(jlptLevel, passageType, date, List.of(), null);
    }

    public Map<String, Object> generateTranslationExercise(
            String jlptLevel,
            String passageType,
            LocalDate date,
            List<String> recentTitles,
            JapaneseNewsService.NewsArticle newsArticle
    ) throws Exception {
        return translationSupport.generateTranslationExercise(jlptLevel, passageType, date, recentTitles, newsArticle);
    }

    public Map<String, Object> gradeTranslationExercise(
            String jlptLevel,
            String passageType,
            String japaneseText,
            String modelTranslation,
            String userTranslation
    ) throws Exception {
        return translationSupport.gradeTranslationExercise(
                jlptLevel, passageType, japaneseText, modelTranslation, userTranslation
        );
    }

    public Map<String, Object> generateKaiwaCelebrityReply(
            String personaName,
            String personaRole,
            String jlptFocus,
            String topic,
            String userMessage
    ) throws Exception {
        return learningSupport.generateKaiwaCelebrityReply(personaName, personaRole, jlptFocus, topic, userMessage);
    }
}
