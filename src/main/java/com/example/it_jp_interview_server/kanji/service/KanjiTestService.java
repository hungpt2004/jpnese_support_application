package com.example.it_jp_interview_server.kanji.service;

import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.gamification.service.LeaderboardRealtimePublisher;
import com.example.it_jp_interview_server.gamification.service.RewardService;
import com.example.it_jp_interview_server.kanji.domain.KanjiMastery;
import com.example.it_jp_interview_server.kanji.persistence.KanjiMasteryRepository;
import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;
import org.springframework.beans.factory.annotation.Autowired;

import java.io.IOException;
import java.io.InputStream;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Manages per-user Kanji mastery status (Thuộc / Chưa thuộc) and generates JLPT-style
 * contextual Kanji reading tests (On'yomi compounds, Kun'yomi okurigana, and standalone Kanji)
 * using 4,900+ bundled real Japanese-Vietnamese example sentences + phonetic JLPT distractors.
 */
@Service
public class KanjiTestService {
    private static final Logger log = LoggerFactory.getLogger(KanjiTestService.class);
    private static final int MAX_TEST_QUESTIONS = 50;
    private static final Map<Character, Character> DAKUTEN_PAIRS = buildDakutenPairs();
    private static final Random RANDOM = new SecureRandom();

    private final KanjiCatalogService catalogService;
    private final KanjiMasteryRepository masteryRepository;
    private final RewardService rewardService;
    private final LeaderboardRealtimePublisher realtimePublisher;
    private final OpenAiService openAiService;
    private final Map<String, List<Map<String, Object>>> examplesByKanji;
    private final Map<Integer, List<String>> readingPoolByLength;

    public KanjiTestService(
            ObjectMapper objectMapper,
            KanjiCatalogService catalogService,
            KanjiMasteryRepository masteryRepository,
            RewardService rewardService,
            LeaderboardRealtimePublisher realtimePublisher,
            ProtectedDatasetService datasetService
    ) {
        this(objectMapper, catalogService, masteryRepository, rewardService, realtimePublisher, datasetService, null);
    }

    @Autowired
    public KanjiTestService(
            ObjectMapper objectMapper,
            KanjiCatalogService catalogService,
            KanjiMasteryRepository masteryRepository,
            RewardService rewardService,
            LeaderboardRealtimePublisher realtimePublisher,
            ProtectedDatasetService datasetService,
            @Autowired(required = false) OpenAiService openAiService
    ) {
        this.catalogService = catalogService;
        this.masteryRepository = masteryRepository;
        this.rewardService = rewardService;
        this.realtimePublisher = realtimePublisher;
        this.openAiService = openAiService;
        this.examplesByKanji = Collections.unmodifiableMap(loadExamples(objectMapper, datasetService));
        this.readingPoolByLength = buildReadingPoolByLength(this.examplesByKanji, catalogService.getCatalogList());
        log.info("Loaded Kanji test example bank: {} Kanji with curated contextual sentences",
                this.examplesByKanji.size());
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getUserMasterySnapshot(Long userId) {
        List<KanjiMastery> rows = masteryRepository.findAllByUserId(userId);
        List<String> mastered = new ArrayList<>();
        Map<String, Map<String, Object>> statsByKanji = new LinkedHashMap<>();

        for (KanjiMastery row : rows) {
            if (row.isMastered()) {
                mastered.add(row.getKanji());
            }
            Map<String, Object> stat = new LinkedHashMap<>();
            stat.put("status", row.getStatus());
            stat.put("correctCount", row.getCorrectCount());
            stat.put("wrongCount", row.getWrongCount());
            stat.put("lastTestedAt", row.getLastTestedAt() == null ? "" : row.getLastTestedAt().toString());
            statsByKanji.put(row.getKanji(), stat);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("mastered", mastered);
        out.put("masteredCount", mastered.size());
        out.put("statsByKanji", statsByKanji);
        return out;
    }

    @Transactional
    public Map<String, Object> updateKanjiMastery(Long userId, String rawKanji, String rawStatus) {
        return updateKanjiMastery(userId, rawKanji, rawStatus, false);
    }

    @Transactional
    public Map<String, Object> updateKanjiMastery(Long userId, String rawKanji, String rawStatus, boolean skipReward) {
        String ch = catalogService.extractSingleCharacter(rawKanji);
        if (ch.isEmpty() || !catalogService.isValidKanjiChar(ch)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Ký tự Kanji không hợp lệ.");
        }
        String normalized = KanjiMastery.normalizeStatus(rawStatus);
        KanjiMastery record = masteryRepository.findByUserIdAndKanji(userId, ch)
                .orElseGet(() -> new KanjiMastery(userId, ch, normalized));
        record.setStatus(normalized);

        Map<String, Object> reward = null;
        if (!skipReward && record.isMastered() && !record.isMasteryRewardClaimed()) {
            Map<String, Object> cat = catalogService.getCatalogItem(ch);
            int jlptLevel = cat == null ? 0 : intVal(cat.get("lv"), 0);
            reward = rewardService.awardKanjiMasteryPoints(userId, ch, jlptLevel);
            record.setMasteryRewardClaimed(true);
        }
        record = masteryRepository.save(record);
        realtimePublisher.publishRankAndLeaderboardChange(userId, "kanji", "kanji-mastery");

        long masteredCount = masteryRepository.countByUserIdAndStatus(userId, KanjiMastery.STATUS_MASTERED);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("kanji", record.getKanji());
        out.put("status", record.getStatus());
        out.put("mastered", record.isMastered());
        out.put("correctCount", record.getCorrectCount());
        out.put("wrongCount", record.getWrongCount());
        out.put("masteredCount", masteredCount);
        out.put("pointsEarned", reward == null ? 0 : reward.getOrDefault("pointsEarned", 0));
        if (reward != null) {
            out.put("pointsBalance", reward.get("pointsBalance"));
            out.put("rewardBreakdown", reward.get("breakdown"));
            out.put("capped", reward.get("capped"));
            out.put("rank", reward.get("rank"));
        }
        return out;
    }

    @Transactional
    public Map<String, Object> awardStrokePractice(Long userId, String rawKanji, int strokesDrawn) {
        String ch = catalogService.extractSingleCharacter(rawKanji);
        if (ch.isEmpty() || !catalogService.isValidKanjiChar(ch)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Ký tự Kanji không hợp lệ.");
        }
        if (strokesDrawn < 1) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy tập viết ít nhất 1 nét lên khung trước khi nhận điểm.");
        }
        Map<String, Object> cat = catalogService.getCatalogItem(ch);
        int jlptLevel = cat == null ? 0 : intVal(cat.get("lv"), 0);
        return rewardService.awardKanjiPracticePoints(userId, ch, jlptLevel);
    }

    public Map<String, Object> generateTest(
            Long userId,
            String rawSource,
            List<String> rawCustomKanji,
            String rawLevel,
            int requestedCount,
            String rawReadingScope
    ) {
        return generateTest(userId, rawSource, rawCustomKanji, rawLevel, requestedCount, rawReadingScope, "bank");
    }

    public Map<String, Object> generateTest(
            Long userId,
            String rawSource,
            List<String> rawCustomKanji,
            String rawLevel,
            int requestedCount,
            String rawReadingScope,
            String rawGenerationMode
    ) {
        String source = normalizeSource(rawSource);
        String readingScope = normalizeReadingScope(rawReadingScope);
        String generationMode = normalizeGenerationMode(rawGenerationMode);
        int count = Math.max(1, Math.min(MAX_TEST_QUESTIONS, requestedCount <= 0 ? 10 : requestedCount));

        Map<String, KanjiMastery> masteryMap = new HashMap<>();
        for (KanjiMastery m : masteryRepository.findAllByUserId(userId)) {
            masteryMap.put(m.getKanji(), m);
        }

        List<String> pool = resolveKanjiPool(source, rawCustomKanji, rawLevel, masteryMap);
        if (pool.isEmpty()) {
            String msg = "mastered".equals(source)
                    ? "Bạn chưa đánh dấu chữ Kanji nào là Đã thuộc. Hãy lật/quẹt phải ở Flashcard Kanji hoặc chọn chế độ Tự chọn chữ."
                    : "Không có chữ Kanji phù hợp để tạo bài kiểm tra. Hãy chọn ít nhất 1 chữ Kanji.";
            throw new ApiException(HttpStatus.BAD_REQUEST, msg);
        }

        // Order pool with smart active-recall weighting: mix randomized order with priority for weak/untested Kanji
        List<String> orderedPool = prioritizeAndShufflePool(pool, masteryMap);

        if ("ai".equals(generationMode)) {
            return generateAiKanjiTest(source, readingScope, orderedPool, count);
        }

        // Build question items from curated bank (cycle through distinct examples per Kanji if count > pool.size())
        Map<String, Integer> usageCount = new HashMap<>();
        List<Map<String, Object>> questions = new ArrayList<>(count);
        int poolIdx = 0;

        for (int qNum = 1; qNum <= count; qNum++) {
            String ch = orderedPool.get(poolIdx % orderedPool.size());
            poolIdx++;
            int occurrence = usageCount.getOrDefault(ch, 0);
            usageCount.put(ch, occurrence + 1);

            Map<String, Object> question = buildQuestionForKanji(ch, qNum, occurrence, readingScope);
            question.put("generatedBy", "bank");
            questions.add(question);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("source", source);
        out.put("readingScope", readingScope);
        out.put("generationMode", "bank");
        out.put("aiGeneratedCount", 0);
        out.put("bankFallbackCount", questions.size());
        out.put("poolSize", orderedPool.size());
        out.put("totalQuestions", questions.size());
        out.put("questions", questions);
        return out;
    }

    private Map<String, Object> generateAiKanjiTest(
            String source,
            String readingScope,
            List<String> orderedPool,
            int count
    ) {
        if (openAiService == null || !openAiService.isConfigured()) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI Gen chưa được cấu hình (thiếu AI_API_KEY). Bạn có thể chọn chế độ Kho câu chuẩn để làm bài ngay."
            );
        }

        List<String> slotChars = new ArrayList<>(count);
        List<String> slotIds = new ArrayList<>(count);
        List<Map<String, Object>> targets = new ArrayList<>(count);

        for (int qNum = 1; qNum <= count; qNum++) {
            String ch = orderedPool.get((qNum - 1) % orderedPool.size());
            String slotId = "kq-" + qNum + "-" + ch;
            slotChars.add(ch);
            slotIds.add(slotId);

            Map<String, Object> cat = catalogService.getCatalogItem(ch);
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("id", slotId);
            t.put("kanji", ch);
            t.put("level", cat == null ? 0 : intVal(cat.get("lv"), 0));
            t.put("hanViet", cat == null ? "" : stringVal(cat.get("hv")));
            t.put("onyomi", toStringList(cat == null ? null : cat.get("on")));
            t.put("kunyomi", toStringList(cat == null ? null : cat.get("kun")));
            t.put("meaningVi", cat == null ? "" : stringVal(cat.get("vi")));
            targets.add(t);
        }

        Map<String, Map<String, Object>> aiBySlotId = new HashMap<>();
        int chunkSize = 12;
        for (int start = 0; start < targets.size(); start += chunkSize) {
            int end = Math.min(targets.size(), start + chunkSize);
            List<Map<String, Object>> chunk = targets.subList(start, end);
            try {
                List<Map<String, Object>> generated = openAiService.generateKanjiTestQuestions(chunk, readingScope);
                for (Map<String, Object> item : generated) {
                    String sid = stringVal(item.get("id"));
                    if (!sid.isEmpty()) {
                        aiBySlotId.putIfAbsent(sid, item);
                    }
                }
            } catch (Exception ex) {
                log.warn("AI Kanji test generation batch ({}-{}) failed: {}", start, end, ex.getMessage());
            }
        }

        if (aiBySlotId.isEmpty()) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "AI chưa tạo được đề mới lúc này. Vui lòng thử lại hoặc chuyển sang chế độ Kho câu chuẩn."
            );
        }

        Map<String, Integer> fallbackUsage = new HashMap<>();
        List<Map<String, Object>> questions = new ArrayList<>(count);
        int aiCount = 0;
        int fallbackCount = 0;

        for (int i = 0; i < count; i++) {
            String ch = slotChars.get(i);
            String slotId = slotIds.get(i);
            int qNum = i + 1;

            Map<String, Object> aiQ = buildValidatedAiQuestion(ch, qNum, aiBySlotId.get(slotId));
            if (aiQ != null) {
                aiCount++;
                questions.add(aiQ);
            } else {
                int occ = fallbackUsage.getOrDefault(ch, 0);
                fallbackUsage.put(ch, occ + 1);
                Map<String, Object> bankQ = buildQuestionForKanji(ch, qNum, occ, readingScope);
                bankQ.put("generatedBy", "bank");
                fallbackCount++;
                questions.add(bankQ);
            }
        }

        if (aiCount == 0) {
            throw new ApiException(
                    HttpStatus.BAD_GATEWAY,
                    "Dữ liệu AI trả về chưa đạt chuẩn kiểm tra Kanji. Vui lòng thử lại hoặc chọn Kho câu chuẩn."
            );
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("source", source);
        out.put("readingScope", readingScope);
        out.put("generationMode", "ai");
        out.put("aiGeneratedCount", aiCount);
        out.put("bankFallbackCount", fallbackCount);
        out.put("poolSize", orderedPool.size());
        out.put("totalQuestions", questions.size());
        out.put("questions", questions);
        return out;
    }

    private Map<String, Object> buildValidatedAiQuestion(String ch, int qNum, Map<String, Object> aiItem) {
        if (aiItem == null) return null;
        String sentence = stringVal(aiItem.get("sentence"));
        String targetSurface = stringVal(aiItem.get("targetSurface"));
        String correctReading = kataToHira(stringVal(aiItem.get("correctAnswer")));
        if (sentence.isEmpty() || targetSurface.isEmpty() || !sentence.contains(targetSurface) || !targetSurface.contains(ch)) {
            return null;
        }
        if (!isCleanHiragana(correctReading)) {
            return null;
        }

        Map<String, Object> cat = catalogService.getCatalogItem(ch);
        int lv = cat == null ? 0 : intVal(cat.get("lv"), 0);
        String hanViet = cat == null ? "" : stringVal(cat.get("hv"));
        List<String> onList = toStringList(cat == null ? null : cat.get("on"));
        List<String> kunList = toStringList(cat == null ? null : cat.get("kun"));

        String rawType = stringVal(aiItem.get("readingType")).toLowerCase(Locale.ROOT);
        String readingType = ("on".equals(rawType) || "kun".equals(rawType) || "single".equals(rawType))
                ? rawType
                : (targetSurface.equals(ch) ? "single" : "on");

        LinkedHashSet<String> distractors = new LinkedHashSet<>();
        for (String rawDist : toStringList(aiItem.get("distractors"))) {
            String h = kataToHira(rawDist);
            if (!h.equals(correctReading) && isCleanHiragana(h)) {
                distractors.add(h);
                if (distractors.size() >= 3) break;
            }
        }
        if (distractors.size() < 3) {
            for (String extra : buildSmartDistractors(correctReading, ch, targetSurface, onList, kunList)) {
                if (!extra.equals(correctReading) && isCleanHiragana(extra)) {
                    distractors.add(extra);
                    if (distractors.size() >= 3) break;
                }
            }
        }
        if (distractors.size() < 3) {
            return null;
        }

        List<String> options = new ArrayList<>(4);
        options.add(correctReading);
        options.addAll(distractors);
        Collections.shuffle(options, RANDOM);

        String wordDictForm = stringVal(aiItem.get("wordDictForm"));
        if (wordDictForm.isEmpty()) wordDictForm = targetSurface;
        String wordMeaningVi = stringVal(aiItem.get("wordMeaningVi"));
        if (wordMeaningVi.isEmpty()) wordMeaningVi = cat == null ? hanViet : stringVal(cat.get("vi"));
        String sentenceTranslationVi = stringVal(aiItem.get("sentenceTranslationVi"));

        Map<String, Object> q = new LinkedHashMap<>();
        q.put("id", "kq-" + qNum + "-" + ch);
        q.put("kanji", ch);
        q.put("level", lv);
        q.put("hanViet", hanViet);
        q.put("onyomi", onList);
        q.put("kunyomi", kunList);
        q.put("readingType", readingType);
        q.put("readingTypeLabel", readingTypeLabelVi(readingType));
        q.put("sentence", sentence);
        q.put("targetSurface", targetSurface);
        q.put("wordDictForm", wordDictForm);
        q.put("wordMeaningVi", wordMeaningVi);
        q.put("sentenceTranslationVi", sentenceTranslationVi);
        q.put("correctAnswer", correctReading);
        q.put("options", options);
        q.put("generatedBy", "ai");
        return q;
    }

    @Transactional
    public Map<String, Object> submitTestResults(
            Long userId,
            List<Map<String, Object>> results,
            int maxStreak,
            boolean demoteWrongMastered
    ) {
        return submitTestResults(userId, results, maxStreak, demoteWrongMastered, false);
    }

    @Transactional
    public Map<String, Object> submitTestResults(
            Long userId,
            List<Map<String, Object>> results,
            int maxStreak,
            boolean demoteWrongMastered,
            boolean autoPromoteCorrect
    ) {
        if (results == null || results.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Không có kết quả bài kiểm tra để lưu.");
        }

        int total = 0;
        int correct = 0;
        int advancedCorrect = 0;
        int currentStreak = 0;
        int computedMaxStreak = 0;
        List<String> promotedKanji = new ArrayList<>();
        List<String> demotedKanji = new ArrayList<>();
        Set<String> wrongKanjiSet = new LinkedHashSet<>();

        int capLimit = Math.min(results.size(), MAX_TEST_QUESTIONS);
        for (int i = 0; i < capLimit; i++) {
            Map<String, Object> item = results.get(i);
            if (item == null) continue;
            String ch = catalogService.extractSingleCharacter(stringVal(item.get("kanji")));
            if (ch.isEmpty() || !catalogService.isValidKanjiChar(ch)) continue;
            boolean isCorrect = Boolean.TRUE.equals(item.get("correct"));
            total++;
            if (isCorrect) {
                correct++;
                currentStreak++;
                if (currentStreak > computedMaxStreak) computedMaxStreak = currentStreak;
                Map<String, Object> cat = catalogService.getCatalogItem(ch);
                int lv = cat == null ? 0 : intVal(cat.get("lv"), 0);
                if (lv == 1 || lv == 2) advancedCorrect++;
            } else {
                currentStreak = 0;
                wrongKanjiSet.add(ch);
            }

            KanjiMastery record = masteryRepository.findByUserIdAndKanji(userId, ch)
                    .orElseGet(() -> new KanjiMastery(userId, ch, KanjiMastery.STATUS_UNLEARNED));
            boolean wasMastered = record.isMastered();
            record.recordTestOutcome(isCorrect, demoteWrongMastered, autoPromoteCorrect);
            masteryRepository.save(record);
            if (!wasMastered && record.isMastered()) {
                promotedKanji.add(ch);
            } else if (wasMastered && !record.isMastered()) {
                demotedKanji.add(ch);
            }
        }

        if (!promotedKanji.isEmpty() || !demotedKanji.isEmpty()) {
            realtimePublisher.publishRankAndLeaderboardChange(userId, "kanji", "kanji-test");
        }

        // Anti-spoof: server verifies streak against actual results sequence
        int effectiveStreak = maxStreak > 0 ? Math.min(maxStreak, computedMaxStreak) : computedMaxStreak;
        Map<String, Object> reward = rewardService.awardKanjiTestPoints(userId, correct, total, effectiveStreak, advancedCorrect);
        long masteredCount = masteryRepository.countByUserIdAndStatus(userId, KanjiMastery.STATUS_MASTERED);
        int accuracy = total == 0 ? 0 : (int) Math.round((correct * 100.0) / total);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("totalQuestions", total);
        out.put("totalCorrect", correct);
        out.put("accuracyPercent", accuracy);
        out.put("effectiveStreak", effectiveStreak);
        out.put("wrongKanji", new ArrayList<>(wrongKanjiSet));
        out.put("promotedKanji", promotedKanji);
        out.put("demotedKanji", demotedKanji);
        out.put("masteredCount", masteredCount);
        out.put("pointsEarned", reward.get("pointsEarned"));
        out.put("pointsBalance", reward.get("pointsBalance"));
        out.put("rewardBreakdown", reward.get("breakdown"));
        out.put("cooldownBlocked", reward.getOrDefault("cooldownBlocked", false));
        out.put("rank", reward.get("rank"));
        return out;
    }

    private List<String> resolveKanjiPool(
            String source,
            List<String> customKanji,
            String rawLevel,
            Map<String, KanjiMastery> masteryMap
    ) {
        if ("mastered".equals(source)) {
            List<String> list = new ArrayList<>();
            for (KanjiMastery m : masteryMap.values()) {
                if (m.isMastered() && catalogService.getCatalogItem(m.getKanji()) != null) {
                    list.add(m.getKanji());
                }
            }
            return list;
        }
        if ("custom".equals(source)) {
            Set<String> valid = new LinkedHashSet<>();
            if (customKanji != null) {
                for (String raw : customKanji) {
                    String ch = catalogService.extractSingleCharacter(raw);
                    if (!ch.isEmpty() && catalogService.getCatalogItem(ch) != null) {
                        valid.add(ch);
                    }
                }
            }
            return new ArrayList<>(valid);
        }
        // "level": all Kanji from selected JLPT level (or all N5-N1)
        int targetLv = parseLevel(rawLevel);
        List<String> list = new ArrayList<>();
        for (Map<String, Object> item : catalogService.getCatalogList()) {
            int lv = intVal(item.get("lv"), 0);
            if (targetLv == 0 || lv == targetLv) {
                String k = stringVal(item.get("k"));
                if (!k.isEmpty()) list.add(k);
            }
        }
        return list;
    }

    private List<String> prioritizeAndShufflePool(List<String> pool, Map<String, KanjiMastery> masteryMap) {
        List<String> copy = new ArrayList<>(pool);
        Collections.shuffle(copy, RANDOM);
        // Gently float Kanji with previous wrong answers or untested Kanji earlier while preserving randomness
        copy.sort(Comparator.comparingInt((String ch) -> {
            KanjiMastery m = masteryMap.get(ch);
            if (m == null) return RANDOM.nextInt(4);
            int netWeak = m.getWrongCount() * 2 - m.getCorrectCount();
            if (netWeak > 0) return -3 + RANDOM.nextInt(2);
            if (m.getLastTestedAt() == null) return -1 + RANDOM.nextInt(3);
            return RANDOM.nextInt(5);
        }));
        return copy;
    }

    private Map<String, Object> buildQuestionForKanji(String ch, int qNum, int occurrence, String readingScope) {
        Map<String, Object> cat = catalogService.getCatalogItem(ch);
        int lv = cat == null ? 0 : intVal(cat.get("lv"), 0);
        String hanViet = cat == null ? "" : stringVal(cat.get("hv"));
        List<String> onList = toStringList(cat == null ? null : cat.get("on"));
        List<String> kunList = toStringList(cat == null ? null : cat.get("kun"));
        String meaningVi = cat == null ? "" : stringVal(cat.get("vi"));
        String meaningEn = cat == null ? "" : stringVal(cat.get("en"));

        List<Map<String, Object>> candidates = examplesByKanji.getOrDefault(ch, List.of());
        Map<String, Object> chosenExample = pickExampleForScope(candidates, readingScope, occurrence);

        String readingType;
        String sentence;
        String targetSurface;
        String wordDictForm;
        String wordMeaningVi;
        String sentenceTranslationVi;
        String correctReading;

        if (chosenExample != null) {
            readingType = stringVal(chosenExample.get("t"));
            sentence = stringVal(chosenExample.get("s"));
            targetSurface = stringVal(chosenExample.get("u"));
            wordDictForm = stringVal(chosenExample.get("w"));
            wordMeaningVi = stringVal(chosenExample.get("v"));
            sentenceTranslationVi = stringVal(chosenExample.get("tr"));
            correctReading = kataToHira(stringVal(chosenExample.get("r")));
        } else {
            // Synthesize authentic contextual sentence for rare N1 Kanji not in bundled Tatoeba set
            String fallbackReading = pickFallbackSingleReading(readingScope, onList, kunList);
            boolean isKun = !kunList.isEmpty() && (readingScope.equals("kun") || onList.isEmpty());
            readingType = isKun ? "kun" : (onList.isEmpty() ? "single" : "on");
            targetSurface = ch;
            wordDictForm = ch;
            wordMeaningVi = !meaningVi.isEmpty() ? meaningVi : (!meaningEn.isEmpty() ? meaningEn : hanViet);
            sentence = "この文章では「" + ch + "」という漢字の読み方を確認します。";
            sentenceTranslationVi = "Trong câu này ta kiểm tra cách đọc của chữ Kanji “" + ch + "” (" + hanViet + ").";
            correctReading = fallbackReading;
        }

        List<String> options = buildSmartDistractors(correctReading, ch, targetSurface, onList, kunList);

        Map<String, Object> q = new LinkedHashMap<>();
        q.put("id", "kq-" + qNum + "-" + ch);
        q.put("kanji", ch);
        q.put("level", lv);
        q.put("hanViet", hanViet);
        q.put("onyomi", onList);
        q.put("kunyomi", kunList);
        q.put("readingType", readingType);
        q.put("readingTypeLabel", readingTypeLabelVi(readingType));
        q.put("sentence", sentence);
        q.put("targetSurface", targetSurface);
        q.put("wordDictForm", wordDictForm);
        q.put("wordMeaningVi", wordMeaningVi);
        q.put("sentenceTranslationVi", sentenceTranslationVi);
        q.put("correctAnswer", correctReading);
        q.put("options", options);
        return q;
    }

    private Map<String, Object> pickExampleForScope(
            List<Map<String, Object>> candidates,
            String scope,
            int occurrence
    ) {
        if (candidates == null || candidates.isEmpty()) return null;
        List<Map<String, Object>> matching = new ArrayList<>();
        if (!"mixed".equals(scope)) {
            for (Map<String, Object> c : candidates) {
                if (scope.equals(stringVal(c.get("t")))) {
                    matching.add(c);
                }
            }
        }
        List<Map<String, Object>> source = matching.isEmpty() ? candidates : matching;
        if (occurrence == 0) {
            return source.get(RANDOM.nextInt(source.size()));
        }
        return source.get((occurrence + RANDOM.nextInt(source.size())) % source.size());
    }

    private String pickFallbackSingleReading(String scope, List<String> onList, List<String> kunList) {
        if ("kun".equals(scope) && !kunList.isEmpty()) {
            return cleanReading(kunList.get(0));
        }
        if ("on".equals(scope) && !onList.isEmpty()) {
            return cleanReading(onList.get(0));
        }
        if (!onList.isEmpty()) return cleanReading(onList.get(0));
        if (!kunList.isEmpty()) return cleanReading(kunList.get(0));
        return "かんじ";
    }

    /**
     * Generates 3 JLPT-authentic Hiragana distractors + 1 correct answer (shuffled to 4 options):
     * 1) Alternate On/Kun reading of the SAME Kanji (tests On vs Kun mastery!)
     * 2) Classic JLPT phonetic confusables (dakuten flip, sokuon っ, long-vowel う/い)
     * 3) Real readings of matching length from the JLPT reading pool
     */
    private List<String> buildSmartDistractors(
            String correct,
            String ch,
            String targetSurface,
            List<String> onList,
            List<String> kunList
    ) {
        LinkedHashSet<String> distractors = new LinkedHashSet<>();

        // Strategy 1: Substitute or propose alternate On/Kun readings of the target Kanji
        List<String> altReadings = new ArrayList<>();
        for (String o : onList) {
            String h = cleanReading(o);
            if (!h.isEmpty() && !h.equals(correct)) altReadings.add(h);
        }
        for (String k : kunList) {
            String h = cleanReading(k);
            if (!h.isEmpty() && !h.equals(correct)) altReadings.add(h);
        }
        Collections.shuffle(altReadings, RANDOM);
        if (targetSurface.equals(ch)) {
            for (String alt : altReadings) {
                if (distractors.size() >= 2) break;
                if (isCleanHiragana(alt) && !alt.equals(correct)) distractors.add(alt);
            }
        } else {
            // Try swapping the Kanji's reading prefix/suffix inside compound for ultra-realistic JLPT distractor
            for (String alt : altReadings) {
                if (distractors.size() >= 1) break;
                for (String base : concat(onList, kunList)) {
                    String bh = cleanReading(base);
                    if (bh.length() >= 1 && !bh.equals(alt) && correct.startsWith(bh) && correct.length() > bh.length()) {
                        String mutated = alt + correct.substring(bh.length());
                        if (!mutated.equals(correct) && isCleanHiragana(mutated) && mutated.length() <= correct.length() + 2) {
                            distractors.add(mutated);
                            break;
                        }
                    } else if (bh.length() >= 1 && !bh.equals(alt) && correct.endsWith(bh) && correct.length() > bh.length()) {
                        String mutated = correct.substring(0, correct.length() - bh.length()) + alt;
                        if (!mutated.equals(correct) && isCleanHiragana(mutated) && mutated.length() <= correct.length() + 2) {
                            distractors.add(mutated);
                            break;
                        }
                    }
                }
            }
        }

        // Strategy 2: Classic JLPT phonetic mutations (dakuten, sokuon っ, long vowel う)
        List<String> phonetic = generatePhoneticConfusables(correct);
        Collections.shuffle(phonetic, RANDOM);
        for (String cand : phonetic) {
            if (distractors.size() >= 3) break;
            if (!cand.equals(correct) && isCleanHiragana(cand)) {
                distractors.add(cand);
            }
        }

        // Strategy 3: Real JLPT readings of the same length (or ±1 char)
        int targetLen = correct.length();
        for (int delta : new int[]{0, 1, -1, 2}) {
            if (distractors.size() >= 3) break;
            List<String> sameLenPool = readingPoolByLength.get(targetLen + delta);
            if (sameLenPool == null || sameLenPool.isEmpty()) continue;
            int tries = Math.min(24, sameLenPool.size());
            for (int t = 0; t < tries && distractors.size() < 3; t++) {
                String pick = sameLenPool.get(RANDOM.nextInt(sameLenPool.size()));
                if (!pick.equals(correct) && isCleanHiragana(pick)) {
                    distractors.add(pick);
                }
            }
        }

        // Final safety net if correct reading is unusually long/short
        String[] safetyFallbacks = {"かんじ", "よみ", "ことば", "いみ", "ぶんしょう"};
        for (String fb : safetyFallbacks) {
            if (distractors.size() >= 3) break;
            if (!fb.equals(correct)) distractors.add(fb);
        }

        List<String> options = new ArrayList<>(4);
        options.add(correct);
        int added = 0;
        for (String d : distractors) {
            if (added >= 3) break;
            options.add(d);
            added++;
        }
        Collections.shuffle(options, RANDOM);
        return options;
    }

    private static List<String> generatePhoneticConfusables(String reading) {
        LinkedHashSet<String> out = new LinkedHashSet<>();
        if (reading == null || reading.isEmpty()) return List.of();

        // 1. Toggle dakuten on a kana character (e.g. がっこう -> かっこう, がくせい -> がくぜい)
        for (int i = 0; i < reading.length(); i++) {
            char c = reading.charAt(i);
            Character flipped = DAKUTEN_PAIRS.get(c);
            if (flipped != null) {
                out.add(reading.substring(0, i) + flipped + reading.substring(i + 1));
            }
        }

        // 2. Sokuon (っ) removal or expansion (e.g. がっこう -> がこう, がくこう)
        int sokuonIdx = reading.indexOf('っ');
        if (sokuonIdx > 0 && sokuonIdx < reading.length() - 1) {
            out.add(reading.substring(0, sokuonIdx) + reading.substring(sokuonIdx + 1));
            out.add(reading.substring(0, sokuonIdx) + "く" + reading.substring(sokuonIdx + 1));
            out.add(reading.substring(0, sokuonIdx) + "つ" + reading.substring(sokuonIdx + 1));
        } else if (reading.length() >= 3) {
            // Insert sokuon before k/s/t/p syllable
            for (int i = 1; i < reading.length(); i++) {
                char c = reading.charAt(i);
                if ("かきくけこさしすせそたちつてとはひふへほ".indexOf(c) >= 0) {
                    out.add(reading.substring(0, i) + "っ" + reading.substring(i));
                    break;
                }
            }
        }

        // 3. Long-vowel う / い drop or addition (e.g. こう -> こ, せい -> せ)
        if (reading.contains("う") && reading.length() >= 3) {
            int idx = reading.indexOf('う');
            if (idx > 0) out.add(reading.substring(0, idx) + reading.substring(idx + 1));
        } else if (reading.length() >= 2 && "おこそとのほもよろごぞどぼぽょ".indexOf(reading.charAt(reading.length() - 1)) >= 0) {
            out.add(reading + "う");
        }
        if (reading.endsWith("い") && reading.length() >= 3) {
            out.add(reading.substring(0, reading.length() - 1));
        }

        out.remove(reading);
        return new ArrayList<>(out);
    }

    private static Map<Integer, List<String>> buildReadingPoolByLength(
            Map<String, List<Map<String, Object>>> examples,
            List<Map<String, Object>> catalog
    ) {
        Map<Integer, Set<String>> sets = new HashMap<>();
        for (List<Map<String, Object>> list : examples.values()) {
            for (Map<String, Object> item : list) {
                String r = kataToHira(stringVal(item.get("r")));
                if (isCleanHiragana(r) && r.length() >= 1 && r.length() <= 8) {
                    sets.computeIfAbsent(r.length(), k -> new LinkedHashSet<>()).add(r);
                }
            }
        }
        for (Map<String, Object> cat : catalog) {
            for (String o : toStringList(cat.get("on"))) {
                String r = cleanReading(o);
                if (isCleanHiragana(r) && r.length() >= 1 && r.length() <= 5) {
                    sets.computeIfAbsent(r.length(), k -> new LinkedHashSet<>()).add(r);
                }
            }
        }
        Map<Integer, List<String>> out = new HashMap<>();
        for (Map.Entry<Integer, Set<String>> e : sets.entrySet()) {
            out.put(e.getKey(), List.copyOf(e.getValue()));
        }
        return out;
    }

    private static Map<String, List<Map<String, Object>>> loadExamples(ObjectMapper mapper, ProtectedDatasetService datasetService) {
        String json = datasetService.findContent("kanji/kanji_examples.json", "kanji/kanji_examples.json").orElse(null);
        if (json == null || json.isBlank()) {
            log.warn("Could not find kanji/kanji_examples.json in classpath or MySQL.");
            return Map.of();
        }
        try {
            return mapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            log.warn("Could not parse kanji/kanji_examples.json: {}", ex.getMessage());
            return Map.of();
        }
    }

    private static String readingTypeLabelVi(String type) {
        return switch (type) {
            case "on" -> "Âm On (từ ghép)";
            case "kun" -> "Âm Kun";
            case "single" -> "Chữ đơn đứng một mình";
            default -> "Cách đọc Kanji";
        };
    }

    private static String normalizeSource(String raw) {
        if (raw == null) return "level";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "mastered", "custom", "level" -> raw.trim().toLowerCase(Locale.ROOT);
            default -> "level";
        };
    }

    private static String normalizeReadingScope(String raw) {
        if (raw == null) return "mixed";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "mixed", "on", "kun", "single" -> raw.trim().toLowerCase(Locale.ROOT);
            default -> "mixed";
        };
    }

    private static String normalizeGenerationMode(String raw) {
        if (raw == null) return "bank";
        return "ai".equalsIgnoreCase(raw.trim()) ? "ai" : "bank";
    }

    private static int parseLevel(String raw) {
        if (raw == null || raw.isBlank() || "all".equalsIgnoreCase(raw.trim())) return 0;
        String clean = raw.trim().toUpperCase(Locale.ROOT).replace("N", "");
        try {
            int lv = Integer.parseInt(clean);
            return (lv >= 1 && lv <= 5) ? lv : 0;
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    private static String cleanReading(String raw) {
        if (raw == null) return "";
        return kataToHira(raw.replace(".", "").replace("-", "").trim());
    }

    private static String kataToHira(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        StringBuilder sb = new StringBuilder(raw.length());
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c >= 0x30A1 && c <= 0x30F6) {
                sb.append((char) (c - 0x60));
            } else {
                sb.append(c);
            }
        }
        return sb.toString().trim();
    }

    private static boolean isCleanHiragana(String s) {
        if (s == null || s.isEmpty()) return false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (!((c >= 0x3041 && c <= 0x3096) || c == 'ー')) return false;
        }
        return true;
    }

    private static List<String> toStringList(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        List<String> out = new ArrayList<>(list.size());
        for (Object item : list) {
            String s = stringVal(item);
            if (!s.isEmpty()) out.add(s);
        }
        return out;
    }

    private static List<String> concat(List<String> a, List<String> b) {
        List<String> merged = new ArrayList<>(a.size() + b.size());
        merged.addAll(a);
        merged.addAll(b);
        return merged;
    }

    private static String stringVal(Object obj) {
        return obj == null ? "" : String.valueOf(obj).trim();
    }

    private static int intVal(Object obj, int fallback) {
        if (obj instanceof Number n) return n.intValue();
        if (obj instanceof String s && !s.isBlank()) {
            try { return Integer.parseInt(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }

    private static Map<Character, Character> buildDakutenPairs() {
        Map<Character, Character> m = new HashMap<>();
        String[][] pairs = {
                {"か", "が"}, {"き", "ぎ"}, {"く", "ぐ"}, {"け", "げ"}, {"こ", "ご"},
                {"さ", "ざ"}, {"し", "じ"}, {"す", "ず"}, {"せ", "ぜ"}, {"そ", "ぞ"},
                {"た", "だ"}, {"ち", "ぢ"}, {"つ", "づ"}, {"て", "で"}, {"と", "ど"},
                {"は", "ば"}, {"ひ", "び"}, {"ふ", "ぶ"}, {"へ", "べ"}, {"ほ", "ぼ"}
        };
        for (String[] p : pairs) {
            m.put(p[0].charAt(0), p[1].charAt(0));
            m.put(p[1].charAt(0), p[0].charAt(0));
        }
        return Collections.unmodifiableMap(m);
    }
}
