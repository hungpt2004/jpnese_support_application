package com.example.it_jp_interview_server.vocabulary.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.gamification.service.LeaderboardRealtimePublisher;
import com.example.it_jp_interview_server.gamification.service.RewardService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.api.HttpEtagSupport;
import com.example.it_jp_interview_server.vocabulary.domain.FlashcardProgress;
import com.example.it_jp_interview_server.vocabulary.domain.VocabularyEntry;
import com.example.it_jp_interview_server.vocabulary.persistence.FlashcardProgressRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;
import com.example.it_jp_interview_server.vocabulary.service.VocabularyBookService;
import com.example.it_jp_interview_server.vocabulary.service.VocabularyBulkJdbcService;
import com.example.it_jp_interview_server.vocabulary.service.VocabularyImportService;

import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@RestController
public class VocabularyController extends ApiControllerSupport {
    private static final Logger log = LoggerFactory.getLogger(VocabularyController.class);
    private final VocabularyEntryRepository vocabularyRepository;
    private final VocabularyImportService importService;
    private final VocabularyBookService bookService;
    private final VocabularyBulkJdbcService bulkJdbcService;
    private final RewardService rewardService;
    private final LeaderboardRealtimePublisher realtimePublisher;
    private final OpenAiService openAiService;
    private final FlashcardProgressRepository flashcardProgressRepository;
    private final ObjectMapper objectMapper;
    private final HttpEtagSupport etagSupport;

    public VocabularyController(
            SessionUserService sessionUserService,
            VocabularyEntryRepository vocabularyRepository,
            VocabularyImportService importService,
            VocabularyBookService bookService,
            VocabularyBulkJdbcService bulkJdbcService,
            RewardService rewardService,
            LeaderboardRealtimePublisher realtimePublisher,
            OpenAiService openAiService,
            FlashcardProgressRepository flashcardProgressRepository,
            ObjectMapper objectMapper,
            HttpEtagSupport etagSupport) {
        super(sessionUserService);
        this.vocabularyRepository = vocabularyRepository;
        this.importService = importService;
        this.bookService = bookService;
        this.bulkJdbcService = bulkJdbcService;
        this.rewardService = rewardService;
        this.realtimePublisher = realtimePublisher;
        this.openAiService = openAiService;
        this.flashcardProgressRepository = flashcardProgressRepository;
        this.objectMapper = objectMapper;
        this.etagSupport = etagSupport;
    }

    @GetMapping("/api/vocabulary")
    @Transactional(readOnly = true)
    public ResponseEntity<?> vocabulary(
            @RequestParam(name = "since", required = false) Long sinceEpochMs,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (sinceEpochMs != null && sinceEpochMs > 0) {
            List<VocabularyBulkJdbcService.VocabularyRowDto> delta = bulkJdbcService.findCreatedSinceFastByUserId(
                    user.getId(), java.time.Instant.ofEpochMilli(sinceEpochMs));
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("incremental", true);
            payload.put("syncedAt", System.currentTimeMillis());
            payload.put("items", delta);
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noCache().cachePrivate())
                    .body(payload);
        }

        String etag = bulkJdbcService.computeUserVocabularyEtag(user.getId());
        String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        if (etag != null && etag.equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(etag)
                    .cacheControl(CacheControl.noCache().cachePrivate())
                    .build();
        }
        return ResponseEntity.ok()
                .eTag(etag)
                .cacheControl(CacheControl.noCache().cachePrivate())
                .body(bulkJdbcService.findAllFastByUserId(user.getId()));
    }

    @PostMapping("/api/vocabulary")
    public ResponseEntity<?> addVocabulary(@RequestBody Map<String, String> body, HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu từ vựng không hợp lệ.");
        }
        String japanese = VocabularyImportService.normalizeJapanese(value(body, "japanese"));
        if (japanese.isBlank() || japanese.length() > 200) {
            return error(HttpStatus.BAD_REQUEST, "Từ tiếng Nhật không được để trống và tối đa 200 ký tự.");
        }
        String setName = limit(value(body, "setName").isBlank() ? "Từ vựng của tôi" : value(body, "setName"), 100);
        if (vocabularyRepository.existsByUserIdAndSetNameIgnoreCaseAndJapaneseIgnoreCase(userId, setName, japanese)) {
            return error(HttpStatus.CONFLICT, "Từ này đã có trong sổ “" + setName + "”.");
        }
        bookService.ensureBook(userId, setName);
        VocabularyEntry entry = new VocabularyEntry(
                userId, japanese, setName,
                limit(value(body, "reading"), 200), limit(value(body, "vietnamese"), 500),
                limit(value(body, "example"), 600)
        );
        String hanViet = limit(value(body, "hanViet"), 200);
        if (!hanViet.isBlank()) entry.setHanViet(hanViet);
        entry = vocabularyRepository.save(entry);
        return ResponseEntity.ok(entry);
    }

    @PutMapping("/api/vocabulary/{id}")
    @Transactional
    public ResponseEntity<?> updateVocabulary(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(id, userId).orElse(null);
        if (entry == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng.");
        }
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu cập nhật từ vựng không hợp lệ.");
        }

        String japanese = body.containsKey("japanese")
                ? VocabularyImportService.normalizeJapanese(bodyString(body, "japanese"))
                : entry.getJapanese();
        if (japanese.isBlank() || japanese.length() > 200) {
            return error(HttpStatus.BAD_REQUEST, "Từ tiếng Nhật không được để trống và tối đa 200 ký tự.");
        }
        String targetSetName = entry.getSetName();
        if (body.containsKey("setName")) {
            String requestedSet = limit(bodyString(body, "setName"), 100);
            if (!requestedSet.isBlank()) {
                targetSetName = requestedSet;
            }
        }
        if (vocabularyRepository.existsByUserIdAndSetNameIgnoreCaseAndJapaneseIgnoreCaseAndIdNot(userId, targetSetName, japanese, id)) {
            return error(HttpStatus.CONFLICT, "Từ này đã có trong sổ “" + targetSetName + "”.");
        }
        entry.setJapanese(japanese);

        if (body.containsKey("reading")) {
            entry.setReading(limit(bodyString(body, "reading"), 200));
        }
        if (body.containsKey("hanViet")) {
            String hv = limit(bodyString(body, "hanViet"), 200);
            entry.setHanViet(hv.isBlank() ? null : hv);
        }
        if (body.containsKey("vietnamese")) {
            entry.setVietnamese(limit(bodyString(body, "vietnamese"), 500));
        }
        if (body.containsKey("example")) {
            entry.setExample(limit(bodyString(body, "example"), 600));
        }
        if (!targetSetName.equals(entry.getSetName())) {
            bookService.ensureBook(userId, targetSetName);
            entry.setSetName(targetSetName);
        }

        entry = vocabularyRepository.save(entry);
        return ResponseEntity.ok(entry);
    }

    private static String bodyString(Map<String, Object> body, String key) {
        Object val = body.get(key);
        return val == null ? "" : String.valueOf(val);
    }

    @PostMapping("/api/vocabulary/ai/generate-example")
    public ResponseEntity<?> generateAiExample(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu yêu cầu không hợp lệ.");
        }
        String japanese = VocabularyImportService.normalizeJapanese(bodyString(body, "japanese"));
        if (japanese.isBlank() || japanese.length() > 200) {
            return error(HttpStatus.BAD_REQUEST, "Hãy nhập từ tiếng Nhật trước khi nhờ AI tạo câu ví dụ.");
        }
        String reading = limit(bodyString(body, "reading"), 200);
        String vietnamese = limit(bodyString(body, "vietnamese"), 500);
        Long entryId = null;
        if (body.get("entryId") instanceof Number n) {
            entryId = n.longValue();
        } else if (body.get("entryId") instanceof String s && !s.isBlank()) {
            try {
                entryId = Long.parseLong(s.trim());
            } catch (NumberFormatException ignored) {
                // optional entryId
            }
        }

        // Check coin balance BEFORE invoking AI (100 xu per AI example generation)
        rewardService.requireSufficientCoins(userId, RewardService.AI_EXAMPLE_COST_COINS);

        try {
            Map<String, String> generated = openAiService.generateVocabularyExample(japanese, reading, vietnamese);
            // Deduct 100 xu ONLY after AI succeeds
            int remainingPoints = rewardService.spendCoins(
                    userId,
                    RewardService.AI_EXAMPLE_COST_COINS,
                    entryId,
                    "ai-example-gen",
                    "AI tạo câu ví dụ: " + japanese
            );
            Map<String, Object> response = new LinkedHashMap<>(generated);
            response.put("coinsSpent", RewardService.AI_EXAMPLE_COST_COINS);
            response.put("pointsBalance", remainingPoints);
            return ResponseEntity.ok(response);
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (Exception ex) {
            log.warn("Failed to generate vocabulary example via AI", ex);
            return error(HttpStatus.BAD_GATEWAY, "Không thể tạo câu ví dụ bằng AI lúc này. Xu của bạn chưa bị trừ.");
        }
    }

    @PostMapping("/api/vocabulary/sentence-breakdown")
    public ResponseEntity<?> breakdownSentence(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        requireUser(request);
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu phân tích câu không hợp lệ.");
        }
        String rawSentence = limit(bodyString(body, "sentenceJa"), 600);
        String targetWord = limit(bodyString(body, "targetWord"), 200);
        String targetMeaningVi = limit(bodyString(body, "targetMeaningVi"), 400);
        String targetReading = limit(bodyString(body, "reading"), 200);

        String pureSentenceJa = stripTrailingVietnameseHint(rawSentence);
        if (pureSentenceJa.isBlank()) {
            pureSentenceJa = targetWord;
        }
        if (pureSentenceJa.isBlank()) {
            return error(HttpStatus.BAD_REQUEST, "Cần có câu hoặc từ tiếng Nhật để phân tích.");
        }

        if (openAiService.isConfigured()) {
            try {
                return ResponseEntity.ok(openAiService.breakdownJapaneseSentence(pureSentenceJa, targetWord, targetMeaningVi));
            } catch (Exception ex) {
                log.warn("Cohere sentence breakdown failed, falling back to lightweight tokens: {}", ex.getMessage());
            }
        }

        // Graceful fallback when Cohere AI is not configured or temporarily unavailable
        String extractedVi = extractTrailingVietnameseHint(rawSentence);
        String fallbackTranslation = !extractedVi.isBlank() ? extractedVi : targetMeaningVi;
        List<Map<String, String>> fallbackTokens = new ArrayList<>();
        if (!targetWord.isBlank()) {
            Map<String, String> tok = new LinkedHashMap<>();
            tok.put("word", targetWord);
            tok.put("reading", targetReading);
            tok.put("hanViet", "");
            tok.put("meaningVi", targetMeaningVi.isBlank() ? "Từ mục tiêu trong câu" : targetMeaningVi);
            tok.put("partOfSpeech", "Từ khóa");
            fallbackTokens.add(tok);
        }
        Map<String, Object> fallback = new LinkedHashMap<>();
        fallback.put("sentenceJa", pureSentenceJa);
        fallback.put("translationVi", fallbackTranslation);
        fallback.put("tokens", fallbackTokens);
        fallback.put("source", "Từ điển thẻ từ");
        return ResponseEntity.ok(fallback);
    }

    @PostMapping("/api/vocabulary/check-meanings")
    public ResponseEntity<?> checkMeanings(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        requireUser(request);
        if (body == null || !(body.get("items") instanceof List<?> rawList) || rawList.isEmpty()) {
            return ResponseEntity.ok(Map.of("aiAvailable", openAiService.isConfigured(), "results", List.of()));
        }
        List<Map<String, String>> items = new ArrayList<>();
        for (Object obj : rawList) {
            if (items.size() >= 20) break;
            if (!(obj instanceof Map<?, ?> rawMap)) continue;
            String id = limit(rawMap.get("id") != null ? String.valueOf(rawMap.get("id")) : "", 60);
            String japanese = limit(rawMap.get("japanese") != null ? String.valueOf(rawMap.get("japanese")) : "", 120);
            String expected = limit(rawMap.get("expectedMeaning") != null ? String.valueOf(rawMap.get("expectedMeaning")) : "", 260);
            String userAnswer = limit(rawMap.get("userAnswer") != null ? String.valueOf(rawMap.get("userAnswer")) : "", 260);
            if (!id.isBlank() && !expected.isBlank() && !userAnswer.isBlank()) {
                items.add(Map.of(
                        "id", id,
                        "japanese", japanese,
                        "expectedMeaning", expected,
                        "userAnswer", userAnswer
                ));
            }
        }
        if (items.isEmpty() || !openAiService.isConfigured()) {
            return ResponseEntity.ok(Map.of("aiAvailable", false, "results", List.of()));
        }
        try {
            List<Map<String, Object>> results = openAiService.checkSemanticMeanings(items);
            return ResponseEntity.ok(Map.of("aiAvailable", true, "results", results));
        } catch (Exception ex) {
            log.warn("Cohere semantic meaning check failed gracefully: {}", ex.getMessage());
            return ResponseEntity.ok(Map.of("aiAvailable", false, "results", List.of()));
        }
    }

    private static String stripTrailingVietnameseHint(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String trimmed = raw.trim();
        int idx = trimmed.lastIndexOf('(');
        if (idx > 4 && trimmed.endsWith(")")) {
            String inside = trimmed.substring(idx + 1, trimmed.length() - 1).trim();
            if (!inside.isBlank() && !inside.matches(".*[\\u3040-\\u30ff\\u4e00-\\u9faf].*")) {
                return trimmed.substring(0, idx).trim();
            }
        }
        return trimmed;
    }

    private static String extractTrailingVietnameseHint(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String trimmed = raw.trim();
        int idx = trimmed.lastIndexOf('(');
        if (idx > 4 && trimmed.endsWith(")")) {
            String inside = trimmed.substring(idx + 1, trimmed.length() - 1).trim();
            if (!inside.isBlank() && !inside.matches(".*[\\u3040-\\u30ff\\u4e00-\\u9faf].*")) {
                return inside;
            }
        }
        return "";
    }

    @DeleteMapping("/api/vocabulary/{id}")
    public ResponseEntity<?> deleteVocabulary(@PathVariable Long id, HttpServletRequest request) {
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(id, requireUser(request).getId()).orElse(null);
        if (entry == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng.");
        }
        vocabularyRepository.delete(entry);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/vocabulary/{id}/mastery")
    @Transactional
    public ResponseEntity<?> updateVocabularyMastery(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(id, userId).orElse(null);
        if (entry == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng.");
        }
        String normalized = VocabularyEntry.normalizeMasteryStatus(value(body, "masteryStatus"));
        if (normalized == null) {
            return error(HttpStatus.BAD_REQUEST, "Trạng thái ghi nhớ phải là UNLEARNED, PARTIAL hoặc MASTERED.");
        }
        entry.setMasteryStatus(normalized);

        Map<String, Object> reward = null;
        if (VocabularyEntry.MASTERY_MASTERED.equals(normalized) && !entry.isMasteryRewardClaimed()) {
            reward = rewardService.awardVocabFlashcardMasteryPoints(
                    userId, entry.getId(), entry.getJapanese(), entry.getVietnamese(), entry.getReading());
            int earned = reward.get("pointsEarned") instanceof Number n ? n.intValue() : 0;
            if (earned > 0 || Boolean.TRUE.equals(reward.get("alreadyClaimed"))) {
                entry.setMasteryRewardClaimed(true);
            }
        }

        entry = vocabularyRepository.save(entry);
        realtimePublisher.publishRankAndLeaderboardChange(userId, "vocab", "vocab-mastery");
        VocabularyBookService.MasteryStats stats = bookService.calculateMasteryStats(
                vocabularyRepository.findAllByUserIdAndSetNameOrderByCreatedAtDesc(userId, entry.getSetName()));
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("entry", entry);
        res.put("setName", entry.getSetName());
        res.put("masteredCount", stats.masteredCount());
        res.put("partialCount", stats.partialCount());
        res.put("unlearnedCount", stats.unlearnedCount());
        res.put("masteryPercent", stats.masteryPercent());
        res.put("pointsEarned", reward == null ? 0 : reward.getOrDefault("pointsEarned", 0));
        if (reward != null) {
            res.put("pointsBalance", reward.get("pointsBalance"));
            res.put("capped", reward.get("capped"));
        }
        return ResponseEntity.ok(res);
    }

    @PostMapping("/api/vocabulary/{id}/star")
    public ResponseEntity<?> toggleVocabularyStar(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(id, userId).orElse(null);
        if (entry == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng.");
        }
        boolean target = body != null && body.get("starred") instanceof Boolean b ? b : !entry.isStarred();
        entry.setStarred(target);
        entry = vocabularyRepository.save(entry);
        return ResponseEntity.ok(Map.of("entry", entry, "starred", entry.isStarred()));
    }

    @PostMapping("/api/vocabulary/{id}/han-viet")
    public ResponseEntity<?> updateVocabularyHanViet(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(id, userId).orElse(null);
        if (entry == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng.");
        }
        String hanViet = limit(value(body, "hanViet"), 200);
        entry.setHanViet(hanViet.isBlank() ? null : hanViet);
        entry = vocabularyRepository.save(entry);
        return ResponseEntity.ok(Map.of("entry", entry, "hanViet", entry.getHanViet() == null ? "" : entry.getHanViet()));
    }

    @PostMapping("/api/vocabulary/{id}/anki-review")
    @Transactional
    public ResponseEntity<?> submitAnkiReview(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(id, userId).orElse(null);
        if (entry == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng.");
        }
        String rating = value(body, "rating").trim().toUpperCase(Locale.ROOT);
        if (!Set.of("AGAIN", "HARD", "GOOD", "EASY").contains(rating)) {
            return error(HttpStatus.BAD_REQUEST, "Mức đánh giá Anki phải là AGAIN, HARD, GOOD hoặc EASY.");
        }
        String intervalLabel = entry.applyAnkiReview(rating, java.time.Instant.now());

        Map<String, Object> reward = null;
        if (VocabularyEntry.MASTERY_MASTERED.equals(entry.getMasteryStatus()) && !entry.isMasteryRewardClaimed()) {
            reward = rewardService.awardVocabFlashcardMasteryPoints(
                    userId, entry.getId(), entry.getJapanese(), entry.getVietnamese(), entry.getReading());
            int earned = reward.get("pointsEarned") instanceof Number n ? n.intValue() : 0;
            if (earned > 0 || Boolean.TRUE.equals(reward.get("alreadyClaimed"))) {
                entry.setMasteryRewardClaimed(true);
            }
        }

        entry = vocabularyRepository.save(entry);
        realtimePublisher.publishRankAndLeaderboardChange(userId, "vocab", "anki-review");
        VocabularyBookService.MasteryStats stats = bookService.calculateMasteryStats(
                vocabularyRepository.findAllByUserIdAndSetNameOrderByCreatedAtDesc(userId, entry.getSetName()));
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("entry", entry);
        res.put("rating", rating);
        res.put("nextIntervalLabel", intervalLabel);
        res.put("setName", entry.getSetName());
        res.put("masteredCount", stats.masteredCount());
        res.put("partialCount", stats.partialCount());
        res.put("unlearnedCount", stats.unlearnedCount());
        res.put("masteryPercent", stats.masteryPercent());
        res.put("pointsEarned", reward == null ? 0 : reward.getOrDefault("pointsEarned", 0));
        if (reward != null) {
            res.put("pointsBalance", reward.get("pointsBalance"));
            res.put("capped", reward.get("capped"));
        }
        return ResponseEntity.ok(res);
    }

    @PostMapping("/api/vocabulary/import")
    public ResponseEntity<?> importVocabulary(
            @RequestParam("file") MultipartFile file,
            @RequestParam(defaultValue = "") String setName,
            @RequestParam(defaultValue = "false") boolean useAi,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        try {
            log.info("Vocabulary import started: userId={}, sizeBytes={}, useAi={}", userId, file.getSize(), useAi);
            VocabularyImportService.ImportResult imported = importService.importFile(userId, file, setName, useAi);
            imported.entries().stream().map(VocabularyEntry::getSetName).distinct()
                    .forEach(name -> bookService.ensureBook(userId, name));
            log.info("Vocabulary import completed: userId={}, imported={}, duplicatesSkipped={}",
                    userId, imported.entries().size(), imported.duplicatesSkipped());
            return ResponseEntity.ok(Map.of(
                    "imported", imported.entries().size(),
                    "duplicatesSkipped", imported.duplicatesSkipped(),
                    "entries", imported.entries()
            ));
        } catch (IllegalArgumentException ex) {
            log.warn("Vocabulary import rejected: {}", ex.getMessage());
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            log.warn("Vocabulary import unavailable: {}", ex.getMessage());
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (java.io.IOException ex) {
            log.warn("Unable to read vocabulary import file", ex);
            return error(HttpStatus.BAD_REQUEST, "Không thể đọc file. Hãy kiểm tra định dạng và nội dung file.");
        } catch (Exception ex) {
            log.error("Unexpected error while importing vocabulary", ex);
            return error(HttpStatus.INTERNAL_SERVER_ERROR, "Không thể nhập file do lỗi máy chủ. Hãy kiểm tra log backend.");
        }
    }

    @GetMapping("/api/vocabulary/import/template")
    public ResponseEntity<byte[]> downloadImportTemplate() {
        String csv = "\uFEFF"
                + "Từ tiếng Nhật,Cách đọc,Âm Hán Việt,Nghĩa tiếng Việt,Câu ví dụ\r\n"
                + "仕様書,しようしょ,SĨ DẠNG THƯ,Tài liệu đặc tả yêu cầu,仕様書を確認してから実装を始めます。\r\n"
                + "障害対応,しょうがいたいおう,CHƯỚNG HẠI ĐỐI ỨNG,Xử lý sự cố hệ thống,本番環境で発生した障害対応を行う。\r\n"
                + "納期,のうき,NẠP KỲ,Hạn giao hàng / deadline,お客様と合意した納期を守る。\r\n";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"kotobapilot-vocab-template.csv\"")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    @PostMapping("/api/vocabulary/import/preview")
    public ResponseEntity<?> previewVocabularyImport(
            @RequestParam("file") MultipartFile file,
            @RequestParam(defaultValue = "") String setName,
            @RequestParam(defaultValue = "false") boolean useAi,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        try {
            VocabularyImportService.ImportResult preview = importService.previewFile(userId, file, setName, useAi);
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("entries", preview.entries());
            payload.put("duplicatesSkipped", preview.duplicatesSkipped());
            payload.put("rawHeaders", preview.rawHeaders());
            payload.put("rawRows", preview.rawRows());
            payload.put("hasHeader", preview.hasHeader());
            payload.put("columnMapping", preview.columnMapping());
            payload.put("detectionSource", preview.detectionSource());
            payload.put("delimiterLabel", preview.delimiterLabel());
            return ResponseEntity.ok(payload);
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (java.io.IOException ex) {
            return error(HttpStatus.BAD_REQUEST, "Không thể đọc file. Hãy kiểm tra định dạng và nội dung file.");
        } catch (Exception ex) {
            log.error("Unexpected error while previewing vocabulary import", ex);
            return error(HttpStatus.INTERNAL_SERVER_ERROR, "Không thể đọc file do lỗi máy chủ. Hãy kiểm tra log backend.");
        }
    }

    @PostMapping("/api/vocabulary/import/confirm")
    @Transactional
    public ResponseEntity<?> confirmVocabularyImport(
            @RequestBody VocabularyImportCommitRequest body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null || body.entries() == null || body.entries().isEmpty() || body.entries().size() > 2000) {
            return error(HttpStatus.BAD_REQUEST, "Mỗi lô lưu cần có từ 1 đến 2.000 mục từ vựng.");
        }
        String setName = limit(body.setName(), 100);
        if (setName.isBlank()) {
            return error(HttpStatus.BAD_REQUEST, "Hãy nhập tên bộ sưu tập hoặc chọn một sổ từ có sẵn.");
        }
        for (VocabularyImportEntry item : body.entries()) {
            if (item == null || item.japanese() == null || item.japanese().isBlank() || item.japanese().length() > 200
                    || exceeds(item.reading(), 200) || exceeds(item.hanViet(), 200)
                    || exceeds(item.vietnamese(), 500) || exceeds(item.example(), 600)) {
                return error(HttpStatus.BAD_REQUEST,
                        "Mỗi mục cần có từ tiếng Nhật hợp lệ; các trường khác phải đúng giới hạn ký tự.");
            }
        }

        Set<String> seenWords = new HashSet<>(vocabularyRepository.findNormalizedJapaneseByUserIdAndSetName(userId, setName));
        List<VocabularyEntry> toSave = new ArrayList<>();
        int duplicatesSkipped = 0;
        for (VocabularyImportEntry item : body.entries()) {
            String japanese = VocabularyImportService.normalizeJapanese(item.japanese());
            if (!seenWords.add(japanese.toLowerCase(Locale.ROOT))) {
                duplicatesSkipped++;
                continue;
            }
            VocabularyEntry entity = new VocabularyEntry(
                    userId, japanese, setName, limit(item.reading(), 200),
                    limit(item.vietnamese(), 500), limit(item.example(), 600)
            );
            String hv = limit(item.hanViet(), 200);
            if (!hv.isBlank()) {
                entity.setHanViet(hv);
            }
            toSave.add(entity);
        }
        boolean compact = Boolean.TRUE.equals(body.compact());
        int importedCount;
        List<VocabularyEntry> returnedEntries;
        if (!compact && toSave.size() <= 50) {
            returnedEntries = vocabularyRepository.saveAll(toSave);
            importedCount = returnedEntries.size();
        } else {
            importedCount = bulkJdbcService.bulkInsertEntries(toSave);
            returnedEntries = compact ? List.of() : toSave;
        }
        if (importedCount > 0) bookService.ensureBook(userId, setName);
        return ResponseEntity.ok(Map.of(
                "imported", importedCount,
                "duplicatesSkipped", duplicatesSkipped,
                "entries", returnedEntries
        ));
    }

    @GetMapping("/api/vocabulary/flashcard-progress")
    @Transactional(readOnly = true)
    public ResponseEntity<?> listFlashcardProgress(HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        List<FlashcardProgress> rows = flashcardProgressRepository.findAllByUserIdOrderByUpdatedAtDesc(userId);
        Map<String, Map<String, Object>> byBook = new LinkedHashMap<>();
        for (FlashcardProgress row : rows) {
            byBook.put(row.getBookKey(), toFlashcardProgressMap(row));
        }
        return etagSupport.okWithPrivateEtag("fcprog", Map.of("progressByBook", byBook), request);
    }

    @PostMapping("/api/vocabulary/flashcard-progress")
    @Transactional
    public ResponseEntity<?> saveFlashcardProgress(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu tiến trình flashcard không hợp lệ.");
        }
        String rawBook = bodyString(body, "bookKey").trim();
        String bookKey = limit(rawBook.isEmpty() ? "__ALL__" : rawBook, 120);
        String filterMode = normalizeFlashcardFilter(bodyString(body, "filterMode"));
        int currentIndex = Math.max(0, bodyInt(body, "currentIndex", 0));
        int totalCards = Math.max(0, bodyInt(body, "totalCards", 0));
        Long currentEntryId = bodyLong(body, "currentEntryId");
        boolean completed = Boolean.TRUE.equals(body.get("completed"));

        String orderIdsJson = null;
        if (body.get("orderIds") instanceof List<?> rawOrder && !rawOrder.isEmpty() && rawOrder.size() <= 2500) {
            List<String> cleanIds = new ArrayList<>(rawOrder.size());
            for (Object item : rawOrder) {
                if (item != null) {
                    String s = String.valueOf(item).trim();
                    if (!s.isBlank() && s.length() <= 32) cleanIds.add(s);
                }
            }
            if (!cleanIds.isEmpty()) {
                try {
                    orderIdsJson = objectMapper.writeValueAsString(cleanIds);
                } catch (Exception ignored) {
                    orderIdsJson = null;
                }
            }
        }

        FlashcardProgress progress = flashcardProgressRepository.findByUserIdAndBookKeyIgnoreCase(userId, bookKey)
                .orElseGet(() -> new FlashcardProgress(userId, bookKey));
        progress.setBookKey(bookKey);
        progress.updateState(filterMode, currentIndex, currentEntryId, totalCards, orderIdsJson, completed);
        progress = flashcardProgressRepository.save(progress);
        return ResponseEntity.ok(toFlashcardProgressMap(progress));
    }

    @DeleteMapping("/api/vocabulary/flashcard-progress")
    @Transactional
    public ResponseEntity<?> clearFlashcardProgress(
            @RequestParam(defaultValue = "__ALL__") String bookKey,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        String normalized = limit((bookKey == null || bookKey.isBlank()) ? "__ALL__" : bookKey.trim(), 120);
        flashcardProgressRepository.deleteByUserIdAndBookKeyIgnoreCase(userId, normalized);
        return ResponseEntity.ok(Map.of("cleared", true, "bookKey", normalized));
    }

    private Map<String, Object> toFlashcardProgressMap(FlashcardProgress row) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("bookKey", row.getBookKey());
        map.put("filterMode", row.getFilterMode());
        map.put("currentIndex", row.getCurrentIndex());
        map.put("currentEntryId", row.getCurrentEntryId());
        map.put("totalCards", row.getTotalCards());
        map.put("completed", row.isCompleted());
        map.put("updatedAt", row.getUpdatedAt() == null ? "" : row.getUpdatedAt().toString());
        List<String> orderIds = List.of();
        if (row.getOrderIdsJson() != null && !row.getOrderIdsJson().isBlank()) {
            try {
                orderIds = objectMapper.readValue(row.getOrderIdsJson(), new TypeReference<>() {});
            } catch (Exception ignored) {
                orderIds = List.of();
            }
        }
        map.put("orderIds", orderIds);
        return map;
    }

    private static String normalizeFlashcardFilter(String raw) {
        if (raw == null) return "all";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "all", "unlearned", "mastered", "starred", "due", "weak" -> raw.trim().toLowerCase(Locale.ROOT);
            default -> "all";
        };
    }

    private static int bodyInt(Map<String, Object> body, String key, int fallback) {
        Object val = body.get(key);
        if (val instanceof Number n) return n.intValue();
        if (val instanceof String s && !s.isBlank()) {
            try { return Integer.parseInt(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }

    private static Long bodyLong(Map<String, Object> body, String key) {
        Object val = body.get(key);
        if (val instanceof Number n) return n.longValue();
        if (val instanceof String s && !s.isBlank()) {
            try { return Long.parseLong(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return null;
    }

    public record VocabularyImportEntry(String japanese, String reading, String hanViet, String vietnamese, String example) {
    }

    public record VocabularyImportCommitRequest(String setName, List<VocabularyImportEntry> entries, Boolean compact) {
    }
}
