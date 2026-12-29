package com.example.it_jp_interview_server.jlpt.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.gamification.service.RewardService;
import com.example.it_jp_interview_server.jlpt.domain.JlptExamComment;
import com.example.it_jp_interview_server.jlpt.domain.JlptMockAttempt;
import com.example.it_jp_interview_server.jlpt.persistence.JlptExamCommentRepository;
import com.example.it_jp_interview_server.jlpt.persistence.JlptMockAttemptRepository;
import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;

import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * JLPT Mock Exam Engine (STUDY4 style):
 * - Authentic N5-N1 section layouts & timing rules (N5/N4/N3 3 booklets vs N2/N1 2 combined booklets)
 * - Part-level practice filtering (goi, bunpou, dokkai, choukai) or Full Mock Test
 * - Server-side scoring (0-180 scaled + pass/fail per section + per-part breakdowns)
 * - Persistent Study4 tools: text highlights, per-question notes, and community comments
 */
@Service
public class JlptMockService {
    private static final List<String> VALID_PARTS = List.of("goi", "bunpou", "dokkai", "choukai");
    private static final String EXAM_THREAD_ID = "__EXAM__";

    private final ObjectMapper objectMapper;
    private final JlptMockAttemptRepository attemptRepository;
    private final JlptExamCommentRepository commentRepository;
    private final RewardService rewardService;

    private final Map<String, Object> levelStructures;
    private final List<Map<String, Object>> examsList;
    private final Map<String, Map<String, Object>> examsById;

    public JlptMockService(
            ObjectMapper objectMapper,
            JlptMockAttemptRepository attemptRepository,
            JlptExamCommentRepository commentRepository,
            RewardService rewardService,
            ProtectedDatasetService datasetService) {
        this.objectMapper = objectMapper;
        this.attemptRepository = attemptRepository;
        this.commentRepository = commentRepository;
        this.rewardService = rewardService;

        Map<String, Object> parsedStructures = new LinkedHashMap<>();
        List<Map<String, Object>> parsedExams = new ArrayList<>();
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();

        List<String> resourcePaths = List.of(
                "jlpt/jlpt_n2_2025_07.json",
                "jlpt/speedmaster_n2_jissen.json",
                "jlpt/speedmaster_n2_mock.json",
                "jlpt/jlpt_exams.json"
        );

        for (String resPath : resourcePaths) {
            String rawJson = datasetService.findContent(resPath, resPath).orElse(null);
            if (rawJson == null || rawJson.isBlank()) continue;
            try {
                JsonNode root = objectMapper.readTree(rawJson);
                JsonNode structsNode = root.path("levelStructures");
                if (structsNode.isObject()) {
                    Map<String, Object> converted = objectMapper.convertValue(structsNode, new TypeReference<>() {});
                    parsedStructures.putAll(converted);
                }
                JsonNode examsNode = root.path("exams");
                if (examsNode.isArray()) {
                    for (JsonNode exNode : examsNode) {
                        Map<String, Object> examMap = objectMapper.convertValue(exNode, new TypeReference<>() {});
                        String id = asString(examMap.get("id"));
                        if (!id.isEmpty() && !byId.containsKey(id)) {
                            parsedExams.add(examMap);
                            byId.put(id, examMap);
                        }
                    }
                }
            } catch (Exception ex) {
                throw new IllegalStateException("Không thể đọc dữ liệu đề thi JLPT (" + resPath + ").", ex);
            }
        }

        this.levelStructures = Map.copyOf(parsedStructures);
        this.examsList = List.copyOf(parsedExams);
        this.examsById = Map.copyOf(byId);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getCatalog(Long userId, String levelFilter) {
        String normalizedLevel = levelFilter == null ? "" : levelFilter.trim().toUpperCase(Locale.ROOT);
        List<JlptMockAttempt> recentAttempts = attemptRepository.findTop30ByUserIdOrderByCreatedAtDesc(userId);
        Map<String, Integer> attemptCounts = new LinkedHashMap<>();
        Map<String, Integer> bestScores = new LinkedHashMap<>();
        for (JlptMockAttempt a : recentAttempts) {
            attemptCounts.merge(a.getExamId(), 1, Integer::sum);
            bestScores.merge(a.getExamId(), a.getScaledScore(), Math::max);
        }

        int speedmasterSets = 0;
        int speedmasterQuestions = 0;
        int powerdrillBunpouSets = 0;
        int powerdrillGoiSets = 0;

        List<Map<String, Object>> catalog = new ArrayList<>();
        for (Map<String, Object> ex : examsList) {
            String lv = asString(ex.get("level")).toUpperCase(Locale.ROOT);
            if (!normalizedLevel.isEmpty() && !"ALL".equals(normalizedLevel) && !normalizedLevel.equals(lv)) {
                continue;
            }
            String id = asString(ex.get("id"));
            String category = asString(ex.get("category")).isEmpty() ? "PAST_EXAM" : asString(ex.get("category")).toUpperCase(Locale.ROOT);
            String bookSeries = asString(ex.get("bookSeries"));
            List<Map<String, Object>> questions = castListOfMaps(ex.get("questions"));
            Map<String, Integer> partCounts = new LinkedHashMap<>();
            VALID_PARTS.forEach(p -> partCounts.put(p, 0));
            for (Map<String, Object> q : questions) {
                String p = asString(q.get("part")).toLowerCase(Locale.ROOT);
                partCounts.merge(p, 1, Integer::sum);
            }

            if ("speedmaster-bunpou".equals(bookSeries)) {
                speedmasterSets++;
                speedmasterQuestions += questions.size();
            } else if ("powerdrill-bunpou".equals(bookSeries)) {
                powerdrillBunpouSets++;
            } else if ("powerdrill-goi".equals(bookSeries)) {
                powerdrillGoiSets++;
            }

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", id);
            item.put("category", category);
            item.put("examSession", asString(ex.get("examSession")));
            item.put("bookSeries", bookSeries);
            item.put("title", ex.get("title"));
            item.put("level", lv);
            item.put("bookSource", ex.get("bookSource"));
            item.put("description", ex.get("description"));
            item.put("defaultMinutes", ex.get("defaultMinutes"));
            item.put("tags", ex.get("tags"));
            item.put("questionCount", questions.size());
            item.put("partCounts", partCounts);
            item.put("levelStructure", levelStructures.get(lv));
            item.put("attemptCount", attemptCounts.getOrDefault(id, 0));
            item.put("bestScore", bestScores.get(id));
            item.put("commentCount", commentRepository.countByExamId(id));
            catalog.add(item);
        }

        List<Map<String, Object>> bookSeriesCatalog = List.of(
                Map.of(
                        "key", "speedmaster-bunpou",
                        "title", "SpeedMaster Ngữ pháp (文法)",
                        "subtitle", "N2 スピードマスター · Thực chiến ①② & 3 Đề thi thử",
                        "status", "READY",
                        "setCount", speedmasterSets,
                        "questionCount", speedmasterQuestions
                ),
                Map.of(
                        "key", "powerdrill-bunpou",
                        "title", "PowerDrill Ngữ pháp (文法)",
                        "subtitle", "パワードリル 文法 · Chờ bạn gửi dữ liệu sách",
                        "status", powerdrillBunpouSets > 0 ? "READY" : "WAITING_DATA",
                        "setCount", powerdrillBunpouSets,
                        "questionCount", 0
                ),
                Map.of(
                        "key", "powerdrill-goi",
                        "title", "PowerDrill Từ vựng (語彙 GOI)",
                        "subtitle", "パワードリル 文字・語彙 · Chờ bạn gửi dữ liệu sách",
                        "status", powerdrillGoiSets > 0 ? "READY" : "WAITING_DATA",
                        "setCount", powerdrillGoiSets,
                        "questionCount", 0
                )
        );

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("levelStructures", levelStructures);
        out.put("bookSeriesCatalog", bookSeriesCatalog);
        out.put("exams", catalog);
        out.put("recentAttempts", recentAttempts.stream().limit(10).map(this::toAttemptSummary).toList());
        return out;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getExamForTaking(Long userId, String examId, String partsCsv) {
        Map<String, Object> exam = requireExam(examId);
        List<String> selectedParts = normalizeSelectedParts(partsCsv);
        Set<String> partSet = new LinkedHashSet<>(selectedParts);

        List<Map<String, Object>> rawQuestions = castListOfMaps(exam.get("questions"));
        List<Map<String, Object>> filteredQuestions = new ArrayList<>();
        Set<String> usedPassageIds = new LinkedHashSet<>();

        for (Map<String, Object> q : rawQuestions) {
            String part = asString(q.get("part")).toLowerCase(Locale.ROOT);
            if (!partSet.contains(part)) continue;
            Map<String, Object> sanitizedQ = new LinkedHashMap<>(q);
            // Strip solutions during active exam-taking; unlocked on submit or attempt review
            sanitizedQ.remove("correctIndex");
            sanitizedQ.remove("explanation");
            // Hide choukai audioScript text field separately? Wait: TTS needs the dialogue text to speak cleanly,
            // so keep audioLines readable only via audio player while UI locks transcript toggle until submitted.
            filteredQuestions.add(sanitizedQ);
            String passageId = asString(q.get("passageId"));
            if (!passageId.isEmpty()) usedPassageIds.add(passageId);
        }

        List<Map<String, Object>> rawPassages = castListOfMaps(exam.get("passages"));
        List<Map<String, Object>> filteredPassages = rawPassages.stream()
                .filter(p -> usedPassageIds.contains(asString(p.get("id")))
                        || partSet.contains(asString(p.get("part")).toLowerCase(Locale.ROOT)))
                .toList();

        // Restore latest highlights/notes saved by this user on this exam (convenient study continuity)
        Map<String, Object> savedHighlights = Map.of();
        Map<String, String> savedNotes = Map.of();
        var latestAttempt = attemptRepository.findTopByUserIdAndExamIdOrderByCreatedAtDesc(userId, examId);
        if (latestAttempt.isPresent()) {
            savedHighlights = parseJsonMap(latestAttempt.get().getHighlightsJson());
            savedNotes = parseJsonStringMap(latestAttempt.get().getNotesJson());
        }

        String lv = asString(exam.get("level")).toUpperCase(Locale.ROOT);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", exam.get("id"));
        out.put("title", exam.get("title"));
        out.put("level", lv);
        out.put("bookSource", exam.get("bookSource"));
        out.put("description", exam.get("description"));
        out.put("defaultMinutes", exam.get("defaultMinutes"));
        out.put("tags", exam.get("tags"));
        out.put("selectedParts", selectedParts);
        out.put("practiceMode", selectedParts.size() == VALID_PARTS.size() ? "FULL" : "SECTION");
        out.put("levelStructure", levelStructures.get(lv));
        out.put("passages", filteredPassages);
        out.put("questions", filteredQuestions);
        out.put("savedHighlights", savedHighlights);
        out.put("savedNotes", savedNotes);
        return out;
    }

    @Transactional
    public Map<String, Object> submitAttempt(Long userId, String examId, Map<String, Object> body) {
        Map<String, Object> exam = requireExam(examId);
        List<String> selectedParts = normalizeSelectedPartsList(body.get("selectedParts"));
        Set<String> partSet = new LinkedHashSet<>(selectedParts);
        String practiceMode = selectedParts.size() == VALID_PARTS.size() ? "FULL" : "SECTION";

        Map<String, Integer> userAnswers = parseAnswersMap(body.get("answers"));
        Map<String, Object> highlights = parseGenericMap(body.get("highlights"));
        Map<String, String> notes = parseNotesMap(body.get("notes"));
        int timeLimitMinutes = Math.max(0, Math.min(240, asInt(body.get("timeLimitMinutes"), 0)));
        int timeSpentSeconds = Math.max(0, Math.min(18000, asInt(body.get("timeSpentSeconds"), 0)));

        List<Map<String, Object>> rawQuestions = castListOfMaps(exam.get("questions"));
        List<Map<String, Object>> gradedQuestions = new ArrayList<>();

        Map<String, Integer> partTotal = new LinkedHashMap<>();
        Map<String, Integer> partCorrect = new LinkedHashMap<>();
        VALID_PARTS.forEach(p -> {
            partTotal.put(p, 0);
            partCorrect.put(p, 0);
        });

        int totalCount = 0;
        int correctCount = 0;
        int answeredCount = 0;

        for (Map<String, Object> q : rawQuestions) {
            String part = asString(q.get("part")).toLowerCase(Locale.ROOT);
            if (!partSet.contains(part)) continue;

            String qId = asString(q.get("id"));
            int correctIndex = asInt(q.get("correctIndex"), 0);
            Integer selectedIndex = userAnswers.get(qId);
            boolean isCorrect = selectedIndex != null && selectedIndex == correctIndex;

            totalCount++;
            partTotal.merge(part, 1, Integer::sum);
            if (selectedIndex != null) answeredCount++;
            if (isCorrect) {
                correctCount++;
                partCorrect.merge(part, 1, Integer::sum);
            }

            Map<String, Object> graded = new LinkedHashMap<>(q);
            graded.put("selectedIndex", selectedIndex);
            graded.put("isCorrect", isCorrect);
            gradedQuestions.add(graded);
        }

        if (totalCount == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Không có câu hỏi nào trong các phần đã chọn.");
        }

        String lv = asString(exam.get("level")).toUpperCase(Locale.ROOT);
        @SuppressWarnings("unchecked")
        Map<String, Object> levelStruct = (Map<String, Object>) levelStructures.getOrDefault(lv, Map.of());
        ScoreEvaluation evaluation = evaluateJlptScore(lv, levelStruct, partTotal, partCorrect, practiceMode);

        Map<String, Object> reward = rewardService.awardJlptMockPoints(
                userId,
                examId,
                lv,
                answeredCount,
                correctCount,
                totalCount,
                evaluation.scaledTotal()
        );
        int pointsEarned = asInt(reward.get("pointsEarned"), 0);

        Instant now = Instant.now();
        JlptMockAttempt attempt = new JlptMockAttempt(
                userId,
                examId,
                lv,
                asString(exam.get("bookSource")),
                practiceMode,
                writeJson(selectedParts),
                timeLimitMinutes,
                timeSpentSeconds,
                writeJson(userAnswers),
                writeJson(highlights),
                writeJson(notes),
                writeJson(evaluation.sectionScores()),
                correctCount,
                totalCount,
                evaluation.scaledTotal(),
                evaluation.passed(),
                pointsEarned,
                now
        );
        attemptRepository.save(attempt);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("attempt", toAttemptDetail(attempt, exam, gradedQuestions, highlights, notes, evaluation.sectionScores()));
        response.put("reward", reward);
        return response;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listAttempts(Long userId, String examId) {
        List<JlptMockAttempt> rows = (examId != null && !examId.isBlank())
                ? attemptRepository.findTop15ByUserIdAndExamIdOrderByCreatedAtDesc(userId, examId.trim())
                : attemptRepository.findTop30ByUserIdOrderByCreatedAtDesc(userId);
        return rows.stream().map(this::toAttemptSummary).toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getAttemptDetail(Long userId, Long attemptId) {
        JlptMockAttempt attempt = attemptRepository.findByIdAndUserId(attemptId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài làm JLPT này."));
        Map<String, Object> exam = requireExam(attempt.getExamId());
        List<String> selectedParts = parseJsonStringList(attempt.getSelectedPartsJson());
        Set<String> partSet = new LinkedHashSet<>(selectedParts.isEmpty() ? VALID_PARTS : selectedParts);
        Map<String, Integer> userAnswers = parseAnswersMap(parseJsonMap(attempt.getAnswersJson()));

        List<Map<String, Object>> gradedQuestions = new ArrayList<>();
        for (Map<String, Object> q : castListOfMaps(exam.get("questions"))) {
            String part = asString(q.get("part")).toLowerCase(Locale.ROOT);
            if (!partSet.contains(part)) continue;
            String qId = asString(q.get("id"));
            int correctIndex = asInt(q.get("correctIndex"), 0);
            Integer selectedIndex = userAnswers.get(qId);
            Map<String, Object> g = new LinkedHashMap<>(q);
            g.put("selectedIndex", selectedIndex);
            g.put("isCorrect", selectedIndex != null && selectedIndex == correctIndex);
            gradedQuestions.add(g);
        }

        return toAttemptDetail(
                attempt,
                exam,
                gradedQuestions,
                parseJsonMap(attempt.getHighlightsJson()),
                parseJsonStringMap(attempt.getNotesJson()),
                parseJsonListOfMaps(attempt.getSectionScoresJson())
        );
    }

    @Transactional
    public Map<String, Object> updateAttemptStudyTools(Long userId, Long attemptId, Map<String, Object> body) {
        JlptMockAttempt attempt = attemptRepository.findByIdAndUserId(attemptId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài làm JLPT."));
        if (body.containsKey("highlights")) {
            attempt.setHighlightsJson(writeJson(parseGenericMap(body.get("highlights"))));
        }
        if (body.containsKey("notes")) {
            attempt.setNotesJson(writeJson(parseNotesMap(body.get("notes"))));
        }
        attempt.setUpdatedAt(Instant.now());
        attemptRepository.save(attempt);
        return Map.of(
                "attemptId", attempt.getId(),
                "highlights", parseJsonMap(attempt.getHighlightsJson()),
                "notes", parseJsonStringMap(attempt.getNotesJson())
        );
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listComments(String examId, String questionId) {
        requireExam(examId);
        String qKey = normalizeQuestionKey(questionId);
        List<JlptExamComment> rows = "__ALL__".equals(qKey)
                ? commentRepository.findTop200ByExamIdOrderByCreatedAtDesc(examId)
                : commentRepository.findTop100ByExamIdAndQuestionIdOrderByCreatedAtAsc(examId, qKey);
        return rows.stream().map(this::toCommentMap).toList();
    }

    @Transactional
    public Map<String, Object> postComment(AppUser user, String examId, Map<String, Object> body) {
        requireExam(examId);
        String qKey = normalizeQuestionKey(asString(body.get("questionId")));
        String content = asString(body.get("content"));
        if (content.length() < 2) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Nội dung bình luận quá ngắn.");
        }
        if (content.length() > 1500) {
            content = content.substring(0, 1500);
        }
        Long parentId = null;
        if (body.get("parentId") instanceof Number n && n.longValue() > 0) {
            parentId = n.longValue();
        }
        String authorName = (user.getDisplayName() != null && !user.getDisplayName().isBlank())
                ? user.getDisplayName()
                : user.getEmail();
        JlptExamComment saved = commentRepository.save(new JlptExamComment(
                examId,
                qKey,
                user.getId(),
                authorName,
                user.getAvatarUrl(),
                parentId,
                content,
                Instant.now()
        ));
        return toCommentMap(saved);
    }

    @Transactional
    public Map<String, Object> deleteComment(Long userId, Long commentId) {
        JlptExamComment comment = commentRepository.findByIdAndUserId(commentId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bình luận của bạn."));
        commentRepository.delete(comment);
        return Map.of("deletedId", commentId);
    }

    private record ScoreEvaluation(int scaledTotal, boolean passed, List<Map<String, Object>> sectionScores) {
    }

    private ScoreEvaluation evaluateJlptScore(
            String level,
            Map<String, Object> levelStruct,
            Map<String, Integer> partTotal,
            Map<String, Integer> partCorrect,
            String practiceMode) {
        boolean isCombinedLower = "N5".equals(level) || "N4".equals(level);
        int goiTotal = partTotal.getOrDefault("goi", 0);
        int goiOk = partCorrect.getOrDefault("goi", 0);
        int bunpouTotal = partTotal.getOrDefault("bunpou", 0);
        int bunpouOk = partCorrect.getOrDefault("bunpou", 0);
        int dokkaiTotal = partTotal.getOrDefault("dokkai", 0);
        int dokkaiOk = partCorrect.getOrDefault("dokkai", 0);
        int choukaiTotal = partTotal.getOrDefault("choukai", 0);
        int choukaiOk = partCorrect.getOrDefault("choukai", 0);

        List<Map<String, Object>> sections = new ArrayList<>();
        int totalScaled = 0;
        boolean allSectionsMetMin = true;

        if (isCombinedLower) {
            int krTotal = goiTotal + bunpouTotal + dokkaiTotal;
            int krOk = goiOk + bunpouOk + dokkaiOk;
            int krScaled = krTotal > 0 ? Math.round((krOk * 120.0f) / krTotal) : 0;
            boolean krActive = krTotal > 0;
            if (krActive && krScaled < 38) allSectionsMetMin = false;

            Map<String, Object> krMap = new LinkedHashMap<>();
            krMap.put("key", "knowledge_reading");
            krMap.put("label", "言語知識・読解 (Từ vựng + Ngữ pháp + Đọc hiểu)");
            krMap.put("correct", krOk);
            krMap.put("total", krTotal);
            krMap.put("scaled", krScaled);
            krMap.put("maxScore", 120);
            krMap.put("passMin", 38);
            krMap.put("active", krActive);
            sections.add(krMap);
            if (krActive) totalScaled += krScaled;

            int lScaled = choukaiTotal > 0 ? Math.round((choukaiOk * 60.0f) / choukaiTotal) : 0;
            boolean lActive = choukaiTotal > 0;
            if (lActive && lScaled < 19) allSectionsMetMin = false;

            Map<String, Object> lMap = new LinkedHashMap<>();
            lMap.put("key", "listening");
            lMap.put("label", "聴解 (Nghe hiểu)");
            lMap.put("correct", choukaiOk);
            lMap.put("total", choukaiTotal);
            lMap.put("scaled", lScaled);
            lMap.put("maxScore", 60);
            lMap.put("passMin", 19);
            lMap.put("active", lActive);
            sections.add(lMap);
            if (lActive) totalScaled += lScaled;
        } else {
            int kTotal = goiTotal + bunpouTotal;
            int kOk = goiOk + bunpouOk;
            int kScaled = kTotal > 0 ? Math.round((kOk * 60.0f) / kTotal) : 0;
            boolean kActive = kTotal > 0;
            if (kActive && kScaled < 19) allSectionsMetMin = false;
            sections.add(sectionMap("knowledge", "言語知識 (Chữ · Từ vựng · Ngữ pháp)", kOk, kTotal, kScaled, 60, 19, kActive));
            if (kActive) totalScaled += kScaled;

            int rScaled = dokkaiTotal > 0 ? Math.round((dokkaiOk * 60.0f) / dokkaiTotal) : 0;
            boolean rActive = dokkaiTotal > 0;
            if (rActive && rScaled < 19) allSectionsMetMin = false;
            sections.add(sectionMap("reading", "読解 (Đọc hiểu)", dokkaiOk, dokkaiTotal, rScaled, 60, 19, rActive));
            if (rActive) totalScaled += rScaled;

            int lScaled = choukaiTotal > 0 ? Math.round((choukaiOk * 60.0f) / choukaiTotal) : 0;
            boolean lActive = choukaiTotal > 0;
            if (lActive && lScaled < 19) allSectionsMetMin = false;
            sections.add(sectionMap("listening", "聴解 (Nghe hiểu)", choukaiOk, choukaiTotal, lScaled, 60, 19, lActive));
            if (lActive) totalScaled += lScaled;
        }

        // Also expose granular part stats (GOI / BUNPOU / DOKKAI / CHOUKAI)
        int activeMax = sections.stream().filter(s -> Boolean.TRUE.equals(s.get("active")))
                .mapToInt(s -> asInt(s.get("maxScore"), 0)).sum();
        int passTotal = asInt(levelStruct.get("passTotalScore"), 90);
        int normalizedScaled180 = activeMax > 0 ? Math.round((totalScaled * 180.0f) / activeMax) : 0;
        boolean passed = "FULL".equals(practiceMode)
                ? (totalScaled >= passTotal && allSectionsMetMin)
                : (normalizedScaled180 >= passTotal && allSectionsMetMin);

        return new ScoreEvaluation("FULL".equals(practiceMode) ? totalScaled : normalizedScaled180, passed, sections);
    }

    private Map<String, Object> sectionMap(String key, String label, int ok, int total, int scaled, int max, int min, boolean active) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key);
        m.put("label", label);
        m.put("correct", ok);
        m.put("total", total);
        m.put("scaled", scaled);
        m.put("maxScore", max);
        m.put("passMin", min);
        m.put("active", active);
        return m;
    }

    private Map<String, Object> requireExam(String examId) {
        Map<String, Object> exam = examsById.get(examId);
        if (exam == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy đề thi JLPT: " + examId);
        }
        return exam;
    }

    private List<String> normalizeSelectedParts(String partsCsv) {
        if (partsCsv == null || partsCsv.isBlank()) {
            return VALID_PARTS;
        }
        Set<String> out = new LinkedHashSet<>();
        for (String raw : partsCsv.split(",")) {
            String p = raw.trim().toLowerCase(Locale.ROOT);
            if (VALID_PARTS.contains(p)) out.add(p);
        }
        return out.isEmpty() ? VALID_PARTS : new ArrayList<>(out);
    }

    private List<String> normalizeSelectedPartsList(Object raw) {
        if (!(raw instanceof List<?> list)) return VALID_PARTS;
        Set<String> out = new LinkedHashSet<>();
        for (Object item : list) {
            String p = String.valueOf(item).trim().toLowerCase(Locale.ROOT);
            if (VALID_PARTS.contains(p)) out.add(p);
        }
        return out.isEmpty() ? VALID_PARTS : new ArrayList<>(out);
    }

    private String normalizeQuestionKey(String questionId) {
        if (questionId == null || questionId.isBlank()) return EXAM_THREAD_ID;
        String t = questionId.trim();
        return t.length() > 80 ? t.substring(0, 80) : t;
    }

    private Map<String, Object> toAttemptSummary(JlptMockAttempt a) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", a.getId());
        m.put("examId", a.getExamId());
        m.put("jlptLevel", a.getJlptLevel());
        m.put("bookSource", a.getBookSource());
        m.put("practiceMode", a.getPracticeMode());
        m.put("selectedParts", parseJsonStringList(a.getSelectedPartsJson()));
        m.put("timeLimitMinutes", a.getTimeLimitMinutes());
        m.put("timeSpentSeconds", a.getTimeSpentSeconds());
        m.put("correctCount", a.getCorrectCount());
        m.put("totalCount", a.getTotalCount());
        m.put("scaledScore", a.getScaledScore());
        m.put("passed", a.isPassed());
        m.put("pointsEarned", a.getPointsEarned());
        m.put("createdAt", a.getCreatedAt());
        return m;
    }

    private Map<String, Object> toAttemptDetail(
            JlptMockAttempt attempt,
            Map<String, Object> exam,
            List<Map<String, Object>> gradedQuestions,
            Map<String, Object> highlights,
            Map<String, String> notes,
            List<Map<String, Object>> sectionScores) {
        String lv = attempt.getJlptLevel();
        Map<String, Object> detail = toAttemptSummary(attempt);
        detail.put("examTitle", exam.get("title"));
        detail.put("levelStructure", levelStructures.get(lv));
        detail.put("passages", castListOfMaps(exam.get("passages")));
        detail.put("questions", gradedQuestions);
        detail.put("highlights", highlights);
        detail.put("notes", notes);
        detail.put("sectionScores", sectionScores);
        return detail;
    }

    private Map<String, Object> toCommentMap(JlptExamComment c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", c.getId());
        m.put("examId", c.getExamId());
        m.put("questionId", c.getQuestionId());
        m.put("userId", c.getUserId());
        m.put("authorName", c.getAuthorName());
        m.put("authorAvatar", c.getAuthorAvatar());
        m.put("parentId", c.getParentId());
        m.put("content", c.getContent());
        m.put("createdAt", c.getCreatedAt());
        return m;
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> castListOfMaps(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Map<?, ?> map) {
                out.add((Map<String, Object>) map);
            }
        }
        return out;
    }

    private Map<String, Integer> parseAnswersMap(Object raw) {
        Map<String, Integer> out = new LinkedHashMap<>();
        if (raw instanceof Map<?, ?> map) {
            for (var e : map.entrySet()) {
                if (e.getKey() == null || e.getValue() == null) continue;
                String k = String.valueOf(e.getKey()).trim();
                if (e.getValue() instanceof Number n) {
                    out.put(k, n.intValue());
                } else {
                    try {
                        out.put(k, Integer.parseInt(String.valueOf(e.getValue()).trim()));
                    } catch (NumberFormatException ignored) {
                    }
                }
            }
        }
        return out;
    }

    private Map<String, Object> parseGenericMap(Object raw) {
        if (!(raw instanceof Map<?, ?> map)) return Map.of();
        Map<String, Object> out = new LinkedHashMap<>();
        for (var e : map.entrySet()) {
            if (e.getKey() != null && e.getValue() != null) {
                out.put(String.valueOf(e.getKey()), e.getValue());
            }
        }
        return out;
    }

    private Map<String, String> parseNotesMap(Object raw) {
        Map<String, String> out = new LinkedHashMap<>();
        if (raw instanceof Map<?, ?> map) {
            for (var e : map.entrySet()) {
                if (e.getKey() == null || e.getValue() == null) continue;
                String val = String.valueOf(e.getValue()).trim();
                if (!val.isEmpty()) {
                    out.put(String.valueOf(e.getKey()), val.length() > 1200 ? val.substring(0, 1200) : val);
                }
            }
        }
        return out;
    }

    private String writeJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj == null ? Map.of() : obj);
        } catch (Exception ex) {
            return "{}";
        }
    }

    private Map<String, Object> parseJsonMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private Map<String, String> parseJsonStringMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private List<String> parseJsonStringList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return List.of();
        }
    }

    private List<Map<String, Object>> parseJsonListOfMaps(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return List.of();
        }
    }

    private static String asString(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int asInt(Object o, int fallback) {
        if (o instanceof Number n) return n.intValue();
        try {
            return o == null ? fallback : Integer.parseInt(String.valueOf(o).trim());
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }
}
