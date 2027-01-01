package com.example.it_jp_interview_server.vocabulary.api;

import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.api.HttpEtagSupport;
import com.example.it_jp_interview_server.vocabulary.domain.FlashcardProgress;
import com.example.it_jp_interview_server.vocabulary.persistence.FlashcardProgressRepository;

import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Persists and resumes per-user Flashcard deck progress across sessions & devices.
 */
@RestController
public class VocabularyProgressController extends ApiControllerSupport {
    private final FlashcardProgressRepository flashcardProgressRepository;
    private final ObjectMapper objectMapper;
    private final HttpEtagSupport etagSupport;

    public VocabularyProgressController(
            SessionUserService sessionUserService,
            FlashcardProgressRepository flashcardProgressRepository,
            ObjectMapper objectMapper,
            HttpEtagSupport etagSupport) {
        super(sessionUserService);
        this.flashcardProgressRepository = flashcardProgressRepository;
        this.objectMapper = objectMapper;
        this.etagSupport = etagSupport;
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

        String orderIdsJson = serializeOrderIds(body.get("orderIds"));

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

    private String serializeOrderIds(Object rawOrderObj) {
        if (!(rawOrderObj instanceof List<?> rawOrder) || rawOrder.isEmpty() || rawOrder.size() > 2500) {
            return null;
        }
        List<String> cleanIds = new ArrayList<>(rawOrder.size());
        for (Object item : rawOrder) {
            if (item != null) {
                String s = String.valueOf(item).trim();
                if (!s.isBlank() && s.length() <= 32) {
                    cleanIds.add(s);
                }
            }
        }
        if (cleanIds.isEmpty()) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(cleanIds);
        } catch (Exception ignored) {
            return null;
        }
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
}
