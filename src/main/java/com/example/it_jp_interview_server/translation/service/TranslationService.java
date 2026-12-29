package com.example.it_jp_interview_server.translation.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.gamification.service.RewardService;
import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.translation.domain.TranslationExercise;
import com.example.it_jp_interview_server.translation.persistence.TranslationExerciseRepository;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Service
public class TranslationService {
    private static final Logger log = LoggerFactory.getLogger(TranslationService.class);
    public static final int DAILY_FREE_LIMIT = 2;
    public static final int EXTRA_GENERATION_COST_COINS = RewardService.TRANSLATION_EXTRA_COST_COINS;

    private final TranslationExerciseRepository exerciseRepository;
    private final OpenAiService openAiService;
    private final JapaneseNewsService japaneseNewsService;
    private final RewardService rewardService;
    private final FuriganaService furiganaService;
    private final ObjectMapper objectMapper;
    private final ZoneId zoneId;

    public TranslationService(
            TranslationExerciseRepository exerciseRepository,
            OpenAiService openAiService,
            JapaneseNewsService japaneseNewsService,
            RewardService rewardService,
            FuriganaService furiganaService,
            ObjectMapper objectMapper,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone
    ) {
        this.exerciseRepository = exerciseRepository;
        this.openAiService = openAiService;
        this.japaneseNewsService = japaneseNewsService;
        this.rewardService = rewardService;
        this.furiganaService = furiganaService;
        this.objectMapper = objectMapper;
        this.zoneId = ZoneId.of(zone);
    }

    @Transactional
    public Map<String, Object> getMonthCards(AppUser user, YearMonth month, String levelFilter) {
        return getExercises(user, month, null, levelFilter, "ALL", "ALL");
    }

    @Transactional
    public Map<String, Object> getExercises(
            AppUser user,
            YearMonth month,
            LocalDate exactDate,
            String levelFilter,
            String typeFilter,
            String statusFilter
    ) {
        // Purge untouched legacy fake auto-daily rows while preserving every real/graded/user-written exercise
        int cleaned = exerciseRepository.deleteUntouchedLegacyAutoDaily(user.getId());
        if (cleaned > 0) {
            log.info("Cleaned {} legacy untouched auto-daily translation rows for userId={}", cleaned, user.getId());
        }

        LocalDate today = LocalDate.now(zoneId);
        String normLevel = normalizeFilterLevel(levelFilter);
        String normType = normalizeFilterType(typeFilter);
        String normStatus = normalizeFilterStatus(statusFilter);

        List<TranslationExercise> inDateScope;
        List<TranslationExercise> dateIndexScope;
        if (exactDate != null) {
            inDateScope = exerciseRepository.findAllByUserIdAndExerciseDateOrderByCreatedAtDesc(user.getId(), exactDate);
            YearMonth monthOfDate = YearMonth.from(exactDate);
            dateIndexScope = exerciseRepository.findAllByUserIdAndExerciseDateBetweenOrderByExerciseDateDescCreatedAtDesc(
                    user.getId(), monthOfDate.atDay(1), monthOfDate.atEndOfMonth());
        } else if (month != null) {
            inDateScope = exerciseRepository.findAllByUserIdAndExerciseDateBetweenOrderByExerciseDateDescCreatedAtDesc(
                    user.getId(), month.atDay(1), month.atEndOfMonth());
            dateIndexScope = inDateScope;
        } else {
            inDateScope = exerciseRepository.findAllByUserIdOrderByExerciseDateDescCreatedAtDesc(user.getId());
            dateIndexScope = inDateScope;
        }

        List<TranslationExercise> filtered = inDateScope.stream()
                .filter(ex -> "ALL".equals(normLevel) || normLevel.equalsIgnoreCase(ex.getJlptLevel()))
                .filter(ex -> "ALL".equals(normType) || normType.equalsIgnoreCase(ex.getPassageType()))
                .filter(ex -> switch (normStatus) {
                    case "graded" -> ex.getScore() != null;
                    case "ungraded" -> ex.getScore() == null;
                    default -> true;
                })
                .toList();

        List<Map<String, Object>> cards = filtered.stream().map(this::toCardSummary).toList();
        long gradedCount = filtered.stream().filter(ex -> ex.getScore() != null).count();
        long ungradedCount = filtered.size() - gradedCount;
        int avgScore = gradedCount == 0 ? 0
                : (int) Math.round(filtered.stream().filter(ex -> ex.getScore() != null)
                        .mapToInt(TranslationExercise::getScore).average().orElse(0));

        // Build per-day counts for quick date-picker chips
        Map<String, int[]> dateStats = new LinkedHashMap<>();
        for (TranslationExercise ex : dateIndexScope) {
            String key = ex.getExerciseDate().toString();
            int[] counts = dateStats.computeIfAbsent(key, ignored -> new int[2]);
            counts[0]++;
            if (ex.getScore() != null) counts[1]++;
        }
        List<Map<String, Object>> availableDates = new ArrayList<>();
        dateStats.forEach((dateStr, counts) -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("date", dateStr);
            item.put("count", counts[0]);
            item.put("gradedCount", counts[1]);
            availableDates.add(item);
        });

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("month", month != null ? month.toString() : "ALL");
        response.put("selectedDate", exactDate != null ? exactDate.toString() : "");
        response.put("today", today.toString());
        response.put("levelFilter", normLevel);
        response.put("typeFilter", normType);
        response.put("statusFilter", normStatus);
        response.put("totalInScope", inDateScope.size());
        response.put("totalCards", cards.size());
        response.put("gradedCount", gradedCount);
        response.put("ungradedCount", ungradedCount);
        response.put("averageScore", avgScore);
        response.put("availableDates", availableDates);
        response.put("cards", cards);
        appendQuotaInfo(response, user.getId(), today);
        return response;
    }

    @Transactional
    public Map<String, Object> generateNow(AppUser user, String jlptLevel, String passageType, LocalDate date) {
        if (!openAiService.isConfigured()) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Cohere AI chưa được cấu hình (AI_API_KEY). Không thể tạo bài luyện dịch mới."
            );
        }

        String level = normalizeLevel(jlptLevel);
        String type = normalizePassageType(passageType);
        LocalDate today = LocalDate.now(zoneId);
        LocalDate effectiveDate = (date != null && !date.isAfter(today)) ? date : today;

        long usedToday = countCreatedToday(user.getId(), today);
        boolean requiresCoins = usedToday >= DAILY_FREE_LIMIT;
        if (requiresCoins) {
            rewardService.requireSufficientCoins(user.getId(), EXTRA_GENERATION_COST_COINS);
        }

        JapaneseNewsService.NewsArticle newsArticle = null;
        if ("news".equals(type)) {
            Set<String> usedUrls = exerciseRepository.findUsedSourceUrlsByUserId(user.getId());
            newsArticle = japaneseNewsService.pickFreshArticle(usedUrls);
        }

        List<String> recentTitles = exerciseRepository.findRecentTitlesByUserId(user.getId(), PageRequest.of(0, 12));

        Map<String, Object> generated;
        try {
            generated = openAiService.generateTranslationExercise(level, type, effectiveDate, recentTitles, newsArticle);
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Cohere translation generation failed (type={}, level={}): {}", type, level, ex.getMessage());
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    ex.getMessage() != null && !ex.getMessage().isBlank()
                            ? ex.getMessage()
                            : "Không thể tạo bài luyện dịch lúc này. Vui lòng thử lại sau."
            );
        }

        int coinsSpent = 0;
        if (requiresCoins) {
            rewardService.spendCoins(
                    user.getId(),
                    EXTRA_GENERATION_COST_COINS,
                    null,
                    "translation-extra-gen",
                    "Tạo thêm bài luyện dịch " + passageTypeLabel(type) + " " + level + " (-" + EXTRA_GENERATION_COST_COINS + " xu)"
            );
            coinsSpent = EXTRA_GENERATION_COST_COINS;
        }

        String japaneseText = String.valueOf(generated.get("japaneseText"));
        String autoRuby = buildAutomaticFurigana(japaneseText, String.valueOf(generated.getOrDefault("japaneseRubyText", "")));

        TranslationExercise exercise = new TranslationExercise(
                user.getId(),
                effectiveDate,
                level,
                type,
                String.valueOf(generated.getOrDefault("title", "Bài luyện dịch " + level)),
                japaneseText,
                toJson(generated.getOrDefault("hints", List.of())),
                String.valueOf(generated.get("modelTranslation")),
                toJson(generated.getOrDefault("grammarPoints", List.of())),
                false
        );
        exercise.setJapaneseRubyText(autoRuby);
        exercise.setVocabularyJson(toJson(generated.getOrDefault("vocabulary", List.of())));
        exercise.setTopic(String.valueOf(generated.getOrDefault("topic", "")));
        exercise.setCoinsSpent(coinsSpent);
        if (newsArticle != null) {
            exercise.setSourceName(newsArticle.sourceName());
            exercise.setSourceUrl(newsArticle.url());
            exercise.setSourcePublishedAt(newsArticle.publishedAt());
        }

        exercise = exerciseRepository.save(exercise);
        Map<String, Object> detail = toDetailMap(exercise);
        appendQuotaInfo(detail, user.getId(), today);
        return detail;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getExercise(Long userId, Long id) {
        TranslationExercise exercise = exerciseRepository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài luyện dịch."));
        Map<String, Object> detail = toDetailMap(exercise);
        appendQuotaInfo(detail, userId, LocalDate.now(zoneId));
        return detail;
    }

    @Transactional
    public Map<String, Object> gradeExercise(Long userId, Long id, String rawTranslation) {
        TranslationExercise exercise = exerciseRepository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài luyện dịch."));
        String userTranslation = rawTranslation == null ? "" : rawTranslation.trim();
        if (userTranslation.isBlank() || userTranslation.length() > 5000) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy nhập bản dịch tiếng Việt (tối đa 5.000 ký tự).");
        }

        Map<String, Object> grading = null;
        if (openAiService.isConfigured()) {
            try {
                grading = openAiService.gradeTranslationExercise(
                        exercise.getJlptLevel(),
                        exercise.getPassageType(),
                        exercise.getJapaneseText(),
                        exercise.getModelTranslation(),
                        userTranslation
                );
            } catch (Exception ex) {
                log.warn("Cohere translation grading failed, falling back to deterministic grader: {}", ex.getMessage());
            }
        }

        if (grading == null) {
            grading = deterministicGrade(exercise, userTranslation);
        }

        int score = grading.get("score") instanceof Number n ? Math.max(0, Math.min(100, n.intValue())) : 70;
        String overallFeedback = String.valueOf(grading.getOrDefault("overallFeedback", ""));
        String revised = String.valueOf(grading.getOrDefault("revisedTranslation", exercise.getModelTranslation()));
        Object corrections = grading.getOrDefault("corrections", List.of());
        Object grammarPoints = grading.get("grammarPoints");
        Object vocabList = grading.get("vocabulary");

        Map<String, Object> gradingMeta = new LinkedHashMap<>();
        gradingMeta.put("rubric", grading.getOrDefault("rubric", defaultRubric(score)));
        gradingMeta.put("praisePoints", grading.getOrDefault("praisePoints", List.of()));
        gradingMeta.put("keyTakeaway", grading.getOrDefault("keyTakeaway", ""));

        exercise.setUserTranslation(userTranslation);
        exercise.setScore(score);
        exercise.setOverallFeedback(overallFeedback);
        exercise.setRevisedTranslation(revised);
        exercise.setCorrectionsJson(toJson(corrections));
        exercise.setGradingMetaJson(toJson(gradingMeta));
        if (grammarPoints instanceof List<?> gpList && !gpList.isEmpty()) {
            exercise.setGrammarPointsJson(toJson(gpList));
        }
        if (vocabList instanceof List<?> vList && !vList.isEmpty()) {
            exercise.setVocabularyJson(toJson(vList));
        }
        if (!hasRubyMarkup(exercise.getJapaneseRubyText())) {
            exercise.setJapaneseRubyText(buildAutomaticFurigana(exercise.getJapaneseText(), ""));
        }
        exercise.setGradedAt(Instant.now());

        // Hidden server-side score-based coin reward (delta-only per exercise, anti-inflation)
        Map<String, Object> reward = rewardService.awardTranslationGradePoints(
                userId,
                exercise.getId(),
                exercise.getJlptLevel(),
                score,
                exercise.getRewardCoinsAwarded(),
                userTranslation.length()
        );
        if (reward.get("totalAwardedForExercise") instanceof Number n) {
            exercise.setRewardCoinsAwarded(n.intValue());
        }

        exercise = exerciseRepository.save(exercise);
        Map<String, Object> detail = toDetailMap(exercise);
        appendQuotaInfo(detail, userId, LocalDate.now(zoneId));
        detail.put("pointsEarned", reward.getOrDefault("pointsEarned", 0));
        if (reward.get("pointsBalance") instanceof Number bal) {
            detail.put("pointsBalance", bal.intValue());
        }
        return detail;
    }

    private String buildAutomaticFurigana(String japaneseText, String aiRubyFallback) {
        if (japaneseText == null || japaneseText.isBlank()) return "";
        try {
            String annotated = furiganaService.annotateRuby(japaneseText);
            if (hasRubyMarkup(annotated) || !FuriganaService.containsKanji(japaneseText)) {
                return annotated;
            }
        } catch (Exception ex) {
            log.warn("Kuromoji furigana annotation failed, falling back: {}", ex.getMessage());
        }
        return (aiRubyFallback != null && hasRubyMarkup(aiRubyFallback)) ? aiRubyFallback : japaneseText;
    }

    private long countCreatedToday(Long userId, LocalDate today) {
        Instant startOfDay = today.atStartOfDay(zoneId).toInstant();
        return exerciseRepository.countByUserIdAndCreatedAtGreaterThanEqualAndAutoDailyFalse(userId, startOfDay);
    }

    private void appendQuotaInfo(Map<String, Object> target, Long userId, LocalDate today) {
        long usedToday = countCreatedToday(userId, today);
        int freeRemaining = (int) Math.max(0, DAILY_FREE_LIMIT - usedToday);
        target.put("dailyFreeLimit", DAILY_FREE_LIMIT);
        target.put("dailyUsedCount", usedToday);
        target.put("dailyFreeRemaining", freeRemaining);
        target.put("extraCostCoins", EXTRA_GENERATION_COST_COINS);
        target.put("nextRequiresCoins", usedToday >= DAILY_FREE_LIMIT);
        target.put("pointsBalance", rewardService.getPointsBalance(userId));
    }

    private Map<String, Object> deterministicGrade(TranslationExercise exercise, String userTranslation) {
        String model = exercise.getModelTranslation() == null ? "" : exercise.getModelTranslation().trim();
        List<Map<String, String>> hints = fromJsonList(exercise.getHintsJson());
        List<Map<String, String>> grammar = fromJsonList(exercise.getGrammarPointsJson());

        Set<String> refTokens = tokenizeVietnamese(model);
        Set<String> userTokens = tokenizeVietnamese(userTranslation);
        long matched = refTokens.stream().filter(userTokens::contains).count();
        double overlap = refTokens.isEmpty() ? 0.5 : (double) matched / refTokens.size();

        double lenRatio = model.isEmpty() ? 1.0 : (double) userTranslation.length() / model.length();
        double lengthFactor = lenRatio < 0.35 ? 0.45 : lenRatio < 0.6 ? 0.72 : lenRatio > 2.2 ? 0.85 : 1.0;

        int score = (int) Math.round(Math.min(98, Math.max(25, (32 + overlap * 68) * lengthFactor)));
        if (userTranslation.equalsIgnoreCase(model)) {
            score = 100;
        }

        List<Map<String, String>> corrections = new ArrayList<>();
        if (lenRatio < 0.55) {
            corrections.add(buildCorrection(
                    "error",
                    "Thiếu ý / bỏ sót vế",
                    "",
                    userTranslation,
                    model,
                    "Bản dịch còn ngắn hơn nhiều so với đoạn gốc tiếng Nhật, có thể bị thiếu vế phụ hoặc trạng ngữ."
            ));
        }

        for (Map<String, String> hint : hints) {
            if (corrections.size() >= 4) break;
            String meaning = hint.getOrDefault("meaning", "");
            String term = hint.getOrDefault("term", "");
            Set<String> hintTokens = tokenizeVietnamese(meaning);
            boolean covered = !hintTokens.isEmpty() && hintTokens.stream().anyMatch(userTokens::contains);
            if (!covered && !term.isBlank() && !meaning.isBlank()) {
                corrections.add(buildCorrection(
                        "naturalness",
                        "Từ khóa trọng tâm",
                        term,
                        "",
                        meaning,
                        "Chưa thể hiện rõ sắc thái nghĩa của từ “" + term + "” (" + hint.getOrDefault("reading", "") + ")."
                ));
            }
        }

        if (corrections.isEmpty() && score < 95) {
            corrections.add(buildCorrection(
                    "tip",
                    "Diễn đạt tự nhiên",
                    "",
                    userTranslation,
                    model,
                    "Ý chính chính xác; có thể tham khảo bản dịch gợi ý để câu văn tiếng Việt trôi chảy hơn."
            ));
        }

        List<String> praise = score >= 75
                ? List.of("Bạn đã nắm bắt đúng ý chính và cấu trúc mạch lạc của đoạn tiếng Nhật.")
                : List.of("Bạn đã cố gắng diễn đạt trọn câu theo ngữ cảnh bài học.");

        String takeaway = !grammar.isEmpty()
                ? "Chú ý sắc thái mẫu ngữ pháp “" + grammar.get(0).getOrDefault("pattern", "") + "” khi chuyển sang tiếng Việt tự nhiên."
                : "Ưu tiên giữ đủ ý chính từng vế tiếng Nhật rồi điều chỉnh trật tự câu cho tự nhiên theo tiếng Việt.";

        String feedback = score >= 85
                ? "Xuất sắc! Bạn đã nắm chắc ý chính và diễn đạt sát nghĩa cấu trúc tiếng Nhật."
                : score >= 65
                ? "Khá tốt! Bạn hiểu nội dung chính, hãy xem nhanh các điểm ưu tiên sửa bên dưới để dịch mượt hơn."
                : "Bạn đã bắt được một phần ý; hãy ưu tiên bổ sung các cụm từ khóa và sắc thái ngữ pháp bị thiếu.";

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("score", score);
        result.put("rubric", defaultRubric(score));
        result.put("overallFeedback", feedback);
        result.put("praisePoints", praise);
        result.put("keyTakeaway", takeaway);
        result.put("revisedTranslation", model);
        result.put("corrections", corrections);
        result.put("grammarPoints", grammar);
        return result;
    }

    private static Map<String, String> buildCorrection(
            String severity,
            String category,
            String japaneseAnchor,
            String original,
            String replacement,
            String reason
    ) {
        Map<String, String> item = new LinkedHashMap<>();
        item.put("severity", severity);
        item.put("category", category);
        item.put("japaneseAnchor", japaneseAnchor);
        item.put("original", original);
        item.put("replacement", replacement);
        item.put("suggestion", replacement);
        item.put("reason", reason);
        item.put("issue", reason);
        return item;
    }

    private static Map<String, Integer> defaultRubric(int score) {
        int safe = Math.max(0, Math.min(100, score));
        Map<String, Integer> r = new LinkedHashMap<>();
        r.put("accuracy", safe);
        r.put("grammar", safe);
        r.put("naturalness", Math.max(0, Math.min(100, safe - 2)));
        r.put("terminology", safe);
        return r;
    }

    private static Set<String> tokenizeVietnamese(String text) {
        if (text == null || text.isBlank()) return Set.of();
        return Arrays.stream(text.toLowerCase(Locale.ROOT)
                        .replaceAll("[^\\p{L}\\p{Nd}\\s]", " ")
                        .split("\\s+"))
                .filter(tok -> tok.length() >= 2)
                .collect(LinkedHashSet::new, Set::add, Set::addAll);
    }

    private Map<String, Object> toCardSummary(TranslationExercise ex) {
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("id", ex.getId());
        card.put("exerciseDate", ex.getExerciseDate().toString());
        card.put("dayOfMonth", ex.getExerciseDate().getDayOfMonth());
        card.put("jlptLevel", ex.getJlptLevel());
        card.put("passageType", ex.getPassageType());
        card.put("passageTypeLabel", passageTypeLabel(ex.getPassageType()));
        card.put("title", ex.getTitle());
        card.put("topic", ex.getTopic() == null ? "" : ex.getTopic());
        card.put("sourceName", ex.getSourceName() == null ? "" : ex.getSourceName());
        card.put("sourceUrl", ex.getSourceUrl() == null ? "" : ex.getSourceUrl());
        card.put("coinsSpent", ex.getCoinsSpent());
        String ja = ex.getJapaneseText() == null ? "" : ex.getJapaneseText();
        card.put("japanesePreview", ja.length() > 80 ? ja.substring(0, 80) + "…" : ja);
        card.put("hasFurigana", hasRubyMarkup(ex.getJapaneseRubyText()) || FuriganaService.containsKanji(ja));
        card.put("graded", ex.getScore() != null);
        card.put("score", ex.getScore());
        card.put("createdAt", ex.getCreatedAt() == null ? "" : ex.getCreatedAt().toString());
        return card;
    }

    private Map<String, Object> toDetailMap(TranslationExercise ex) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("id", ex.getId());
        detail.put("exerciseDate", ex.getExerciseDate().toString());
        detail.put("jlptLevel", ex.getJlptLevel());
        detail.put("passageType", ex.getPassageType());
        detail.put("passageTypeLabel", passageTypeLabel(ex.getPassageType()));
        detail.put("title", ex.getTitle());
        detail.put("topic", ex.getTopic() == null ? "" : ex.getTopic());
        detail.put("sourceName", ex.getSourceName() == null ? "" : ex.getSourceName());
        detail.put("sourceUrl", ex.getSourceUrl() == null ? "" : ex.getSourceUrl());
        detail.put("sourcePublishedAt", ex.getSourcePublishedAt() == null ? "" : ex.getSourcePublishedAt());
        detail.put("coinsSpent", ex.getCoinsSpent());
        detail.put("japaneseText", ex.getJapaneseText());

        // Automatically compute Kuromoji Furigana on-the-fly for any older row lacking ruby annotations
        String ruby = ex.getJapaneseRubyText();
        if (!hasRubyMarkup(ruby) && FuriganaService.containsKanji(ex.getJapaneseText())) {
            ruby = buildAutomaticFurigana(ex.getJapaneseText(), ruby);
        }
        detail.put("japaneseRubyText", (ruby == null || ruby.isBlank()) ? ex.getJapaneseText() : ruby);
        detail.put("hasFurigana", hasRubyMarkup(ruby));

        List<Map<String, String>> hints = fromJsonList(ex.getHintsJson());
        List<Map<String, String>> vocabulary = resolveVocabularyList(ex, hints);
        detail.put("hints", hints);
        detail.put("vocabulary", vocabulary);
        detail.put("modelTranslation", ex.getModelTranslation());
        detail.put("userTranslation", ex.getUserTranslation() == null ? "" : ex.getUserTranslation());
        detail.put("graded", ex.getScore() != null);
        detail.put("score", ex.getScore());
        detail.put("overallFeedback", ex.getOverallFeedback() == null ? "" : ex.getOverallFeedback());
        detail.put("revisedTranslation", ex.getRevisedTranslation() == null ? "" : ex.getRevisedTranslation());
        detail.put("corrections", fromJsonList(ex.getCorrectionsJson()));
        detail.put("grammarPoints", fromJsonList(ex.getGrammarPointsJson()));

        Map<String, Object> gradingMeta = fromJsonObject(ex.getGradingMetaJson());
        if (ex.getScore() != null) {
            detail.put("rubric", gradingMeta.getOrDefault("rubric", defaultRubric(ex.getScore())));
            detail.put("praisePoints", gradingMeta.getOrDefault("praisePoints", List.of()));
            detail.put("keyTakeaway", gradingMeta.getOrDefault("keyTakeaway", ""));
        } else {
            detail.put("rubric", Map.of());
            detail.put("praisePoints", List.of());
            detail.put("keyTakeaway", "");
        }
        return detail;
    }

    private List<Map<String, String>> resolveVocabularyList(TranslationExercise ex, List<Map<String, String>> hints) {
        List<Map<String, String>> stored = fromJsonList(ex.getVocabularyJson());
        if (!stored.isEmpty()) {
            return stored;
        }
        // Fallback for older exercises: surface hints with exercise JLPT level so color highlighting works immediately
        List<Map<String, String>> derived = new ArrayList<>();
        String defaultLvl = normalizeLevel(ex.getJlptLevel());
        for (Map<String, String> h : hints) {
            String term = h.getOrDefault("term", "").trim();
            String meaning = h.getOrDefault("meaning", "").trim();
            if (term.isBlank() || meaning.isBlank()) continue;
            Map<String, String> item = new LinkedHashMap<>();
            item.put("word", term);
            item.put("reading", h.getOrDefault("reading", ""));
            item.put("hanViet", h.getOrDefault("hanViet", ""));
            item.put("jlptLevel", h.getOrDefault("jlptLevel", defaultLvl));
            item.put("meaningVi", meaning);
            item.put("partOfSpeech", "Từ khóa");
            derived.add(item);
        }
        return derived;
    }

    private static boolean hasRubyMarkup(String text) {
        return text != null && text.matches("(?s).*[\\u4e00-\\u9faf\\u3400-\\u4dbf々ヶヵ]+[\\[［][\\u3040-\\u30ffー]+[\\]］].*");
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            return "[]";
        }
    }

    private List<Map<String, String>> fromJsonList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return List.of();
        }
    }

    private Map<String, Object> fromJsonObject(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return Map.of();
        }
    }

    public static String normalizeLevel(String level) {
        if (level == null) return "N2";
        return switch (level.trim().toUpperCase(Locale.ROOT)) {
            case "N5", "N4", "N3", "N2", "N1" -> level.trim().toUpperCase(Locale.ROOT);
            default -> "N2";
        };
    }

    public static String normalizePassageType(String type) {
        if (type == null) return "tanbun";
        return switch (type.trim().toLowerCase(Locale.ROOT)) {
            case "short", "tanbun", "chubun", "chobun", "news" -> type.trim().toLowerCase(Locale.ROOT);
            default -> "tanbun";
        };
    }

    public static String normalizeFilterLevel(String level) {
        if (level == null || level.isBlank()) return "ALL";
        String upper = level.trim().toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "N5", "N4", "N3", "N2", "N1" -> upper;
            default -> "ALL";
        };
    }

    public static String normalizeFilterType(String type) {
        if (type == null || type.isBlank()) return "ALL";
        String lower = type.trim().toLowerCase(Locale.ROOT);
        return switch (lower) {
            case "short", "tanbun", "chubun", "chobun", "news" -> lower;
            default -> "ALL";
        };
    }

    public static String normalizeFilterStatus(String status) {
        if (status == null || status.isBlank()) return "ALL";
        String lower = status.trim().toLowerCase(Locale.ROOT);
        return switch (lower) {
            case "graded", "ungraded" -> lower;
            default -> "ALL";
        };
    }

    public static String passageTypeLabel(String type) {
        if (type == null) return "Đoản văn";
        return switch (type) {
            case "short" -> "Câu ngắn";
            case "tanbun" -> "Đoản văn";
            case "chubun" -> "Trung văn";
            case "chobun" -> "Trường văn";
            case "news" -> "Bài báo Nhật";
            default -> "Đoản văn";
        };
    }
}
