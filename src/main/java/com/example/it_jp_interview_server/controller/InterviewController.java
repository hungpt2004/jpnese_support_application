package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.model.InterviewPracticeRecord;
import com.example.it_jp_interview_server.repository.InterviewPracticeRecordRepository;
import com.example.it_jp_interview_server.service.InterviewQuestionService;
import com.example.it_jp_interview_server.service.OpenAiService;
import com.example.it_jp_interview_server.service.SessionUserService;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@RestController
public class InterviewController extends ApiControllerSupport {
    private static final Logger log = LoggerFactory.getLogger(InterviewController.class);

    private final OpenAiService openAiService;
    private final InterviewQuestionService questionCatalog;
    private final InterviewPracticeRecordRepository practiceRecordRepository;

    public InterviewController(
            SessionUserService sessionUserService,
            OpenAiService openAiService,
            InterviewQuestionService questionCatalog,
            InterviewPracticeRecordRepository practiceRecordRepository) {
        super(sessionUserService);
        this.openAiService = openAiService;
        this.questionCatalog = questionCatalog;
        this.practiceRecordRepository = practiceRecordRepository;
    }

    @GetMapping("/api/interview/ai-status")
    public Map<String, Object> aiStatus(HttpServletRequest request) {
        requireUser(request);
        return Map.of(
                "configured", openAiService.isConfigured(),
                "cohereConfigured", openAiService.isConfigured(),
                "provider", "Cohere",
                "defaultModel", openAiService.getDefaultModel()
        );
    }

    @GetMapping("/api/interview/progress")
    public Map<String, Object> progress(HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        return buildProgressPayload(userId);
    }

    @PostMapping("/api/interview/progress/toggle")
    public ResponseEntity<?> toggleProgress(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu không hợp lệ.");
        }
        String question = String.valueOf(body.getOrDefault("question", "")).trim();
        String category = String.valueOf(body.getOrDefault("category", "")).trim();
        if (question.isBlank() || question.length() > 500 || category.length() > 80) {
            return error(HttpStatus.BAD_REQUEST, "Câu hỏi hoặc chủ đề không hợp lệ.");
        }

        InterviewPracticeRecord existing = practiceRecordRepository.findByUserIdAndQuestionText(userId, question).orElse(null);
        Boolean explicitCompleted = body.get("completed") instanceof Boolean b ? b : null;
        boolean targetCompleted = explicitCompleted != null ? explicitCompleted : existing == null;
        if (targetCompleted) {
            markQuestionPracticed(userId, question, category, existing != null ? existing.getLastScore() : null);
        } else if (existing != null) {
            practiceRecordRepository.delete(existing);
        }
        return ResponseEntity.ok(buildProgressPayload(userId));
    }

    @PostMapping("/api/interview/answer")
    public ResponseEntity<?> generateInterviewAnswer(
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Thông tin câu hỏi và kinh nghiệm không hợp lệ.");
        }

        String question = value(body, "question").trim();
        String category = value(body, "category").trim();
        String experience = value(body, "experience").trim();
        String level = value(body, "level").trim();
        String tone = value(body, "tone").trim();
        String model = value(body, "model").trim();

        if (question.isBlank() || question.length() > 500 || category.length() > 80) {
            return error(HttpStatus.BAD_REQUEST, "Câu hỏi hoặc chuyên ngành không hợp lệ.");
        }
        if (experience.length() > 2500) {
            return error(HttpStatus.BAD_REQUEST, "Kinh nghiệm không được vượt quá 2.500 ký tự.");
        }

        try {
            Map<String, Object> generated = openAiService.generateInterviewAnswer(question, category, experience, level, tone, model);
            markQuestionPracticed(userId, question, category, null);
            return ResponseEntity.ok(generated);
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            log.error("OpenAI interview answer generation failed", ex);
            return error(HttpStatus.BAD_GATEWAY, "AI chưa tạo được câu trả lời. Vui lòng thử lại.");
        }
    }

    @PostMapping("/api/interview/evaluate")
    public ResponseEntity<?> evaluateInterviewAnswer(
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Thông tin đánh giá không hợp lệ.");
        }

        String question = value(body, "question").trim();
        String category = value(body, "category").trim();
        String userAnswer = value(body, "userAnswer").trim();
        String level = value(body, "level").trim();
        String model = value(body, "model").trim();

        if (question.isBlank() || question.length() > 500 || category.length() > 80) {
            return error(HttpStatus.BAD_REQUEST, "Câu hỏi hoặc chuyên ngành không hợp lệ.");
        }
        if (userAnswer.isBlank() || userAnswer.length() > 2500) {
            return error(HttpStatus.BAD_REQUEST, "Hãy nhập câu trả lời của bạn (tối đa 2.500 ký tự).");
        }

        try {
            Map<String, Object> evaluated = openAiService.evaluateInterviewAnswer(question, category, userAnswer, level, model);
            Integer score = evaluated.get("score") instanceof Number n ? n.intValue() : null;
            markQuestionPracticed(userId, question, category, score);
            return ResponseEntity.ok(evaluated);
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            log.error("OpenAI interview evaluation failed", ex);
            return error(HttpStatus.BAD_GATEWAY, "AI chưa đánh giá được câu trả lời. Vui lòng thử lại.");
        }
    }

    @GetMapping("/api/questions")
    public ResponseEntity<List<Map<String, String>>> questions(
            @RequestParam(required = false) String category,
            HttpServletRequest request) {
        List<Map<String, String>> list = questionCatalog.getQuestions(category);
        String etag = "W/\"questions-" + (category == null ? "all" : Integer.toHexString(category.hashCode()))
                + "-" + list.size() + "-" + Integer.toHexString(list.hashCode()) + "\"";
        String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        if (etag.equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(etag)
                    .cacheControl(CacheControl.maxAge(java.time.Duration.ofHours(1)).cachePublic())
                    .build();
        }
        return ResponseEntity.ok()
                .eTag(etag)
                .cacheControl(CacheControl.maxAge(java.time.Duration.ofHours(1)).cachePublic())
                .body(list);
    }

    private void markQuestionPracticed(Long userId, String question, String category, Integer score) {
        InterviewPracticeRecord record = practiceRecordRepository.findByUserIdAndQuestionText(userId, question)
                .orElseGet(() -> new InterviewPracticeRecord(userId, question, limit(category, 80), score));
        if (!category.isBlank()) {
            record.setCategory(limit(category, 80));
        }
        if (score != null) {
            record.setLastScore(score);
        }
        record.setPracticedAt(Instant.now());
        practiceRecordRepository.save(record);
    }

    private Map<String, Object> buildProgressPayload(Long userId) {
        List<Map<String, String>> allQuestions = questionCatalog.getQuestions(null);
        Set<String> completedSet = practiceRecordRepository.findAllByUserId(userId).stream()
                .map(InterviewPracticeRecord::getQuestionText)
                .collect(Collectors.toSet());

        List<String> matchedCompleted = allQuestions.stream()
                .map(q -> q.get("japanese"))
                .filter(completedSet::contains)
                .distinct()
                .toList();

        int total = allQuestions.size();
        int completedCount = matchedCompleted.size();
        double overallPercent = total == 0 ? 0.0 : Math.round((completedCount * 1000.0) / total) / 10.0;
        double stepPercent = total == 0 ? 0.0 : Math.round(1000.0 / total) / 10.0;

        Map<String, List<Map<String, String>>> grouped = allQuestions.stream()
                .collect(Collectors.groupingBy(q -> q.get("category"), LinkedHashMap::new, Collectors.toList()));
        Map<String, Map<String, Object>> byCategory = new LinkedHashMap<>();
        grouped.forEach((cat, list) -> {
            int catTotal = list.size();
            int catCompleted = (int) list.stream().filter(q -> completedSet.contains(q.get("japanese"))).count();
            double catPercent = catTotal == 0 ? 0.0 : Math.round((catCompleted * 1000.0) / catTotal) / 10.0;
            double catStep = catTotal == 0 ? 0.0 : Math.round(1000.0 / catTotal) / 10.0;
            Map<String, Object> catStats = new LinkedHashMap<>();
            catStats.put("total", catTotal);
            catStats.put("completed", catCompleted);
            catStats.put("percent", catPercent);
            catStats.put("stepPercent", catStep);
            byCategory.put(cat, catStats);
        });

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("totalQuestions", total);
        payload.put("completedCount", completedCount);
        payload.put("overallPercent", overallPercent);
        payload.put("stepPercent", stepPercent);
        payload.put("completedQuestions", matchedCompleted);
        payload.put("byCategory", byCategory);
        return payload;
    }
}
