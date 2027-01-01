package com.example.it_jp_interview_server.kanji.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.kanji.service.KanjiCatalogService;
import com.example.it_jp_interview_server.kanji.service.KanjiTestService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.api.HttpEtagSupport;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class KanjiController extends ApiControllerSupport {
    private static final MediaType SVG_MEDIA_TYPE = MediaType.parseMediaType("image/svg+xml;charset=UTF-8");

    private final KanjiCatalogService kanjiCatalogService;
    private final KanjiTestService kanjiTestService;
    private final HttpEtagSupport etagSupport;

    public KanjiController(
            SessionUserService sessionUserService,
            KanjiCatalogService kanjiCatalogService,
            KanjiTestService kanjiTestService,
            HttpEtagSupport etagSupport) {
        super(sessionUserService);
        this.kanjiCatalogService = kanjiCatalogService;
        this.kanjiTestService = kanjiTestService;
        this.etagSupport = etagSupport;
    }

    @GetMapping(value = "/api/kanji/catalog", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> getKanjiCatalog(HttpServletRequest request) {
        KanjiCatalogService.CatalogPayload payload = kanjiCatalogService.getCatalogPayload();
        String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        if (ifNoneMatch != null && ifNoneMatch.trim().equals(payload.etag())) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(payload.etag())
                    .cacheControl(CacheControl.maxAge(Duration.ofHours(12)).cachePublic())
                    .build();
        }
        return ResponseEntity.ok()
                .eTag(payload.etag())
                .cacheControl(CacheControl.maxAge(Duration.ofHours(12)).cachePublic())
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload.json());
    }

    @GetMapping("/api/kanji/prefetch")
    public ResponseEntity<?> prefetchKanjiDetails(
            @RequestParam(name = "chars", defaultValue = "") String charsParam,
            HttpServletRequest request) {
        AppUser viewer = sessionUserService.currentUser(request.getSession(false));
        List<String> chars = new ArrayList<>();
        if (charsParam != null && !charsParam.isBlank()) {
            for (String token : charsParam.split(",")) {
                String trimmed = token.trim();
                if (!trimmed.isEmpty()) chars.add(trimmed);
            }
        }
        return ResponseEntity.ok(Map.of(
                "details", kanjiCatalogService.getKanjiBatchDetails(chars, viewer == null ? null : viewer.getId())
        ));
    }

    @GetMapping("/api/kanji/{kanji}")
    public ResponseEntity<?> getKanjiDetail(@PathVariable String kanji, HttpServletRequest request) {
        if (!kanjiCatalogService.isValidKanjiChar(kanji)) {
            return error(HttpStatus.BAD_REQUEST, "Ký tự Kanji không hợp lệ.");
        }
        AppUser viewer = sessionUserService.currentUser(request.getSession(false));
        Map<String, Object> detail = kanjiCatalogService.getKanjiDetail(kanji, viewer == null ? null : viewer.getId());
        return ResponseEntity.ok(detail);
    }

    @GetMapping(value = "/api/kanji/{kanji}/svg")
    public ResponseEntity<?> getKanjiSvg(@PathVariable String kanji, HttpServletRequest request) {
        if (!kanjiCatalogService.isValidKanjiChar(kanji)) {
            return error(HttpStatus.BAD_REQUEST, "Ký tự Kanji không hợp lệ.");
        }
        KanjiCatalogService.SvgResult svg = kanjiCatalogService.getKanjiVgSvg(kanji);
        if (!svg.found()) {
            return error(HttpStatus.NOT_FOUND, "Chưa có dữ liệu nét viết KanjiVG cho chữ này.");
        }
        String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        if (ifNoneMatch != null && ifNoneMatch.trim().equals(svg.etag())) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(svg.etag())
                    .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic().immutable())
                    .build();
        }
        return ResponseEntity.ok()
                .eTag(svg.etag())
                .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic().immutable())
                .contentType(SVG_MEDIA_TYPE)
                .body(svg.svg());
    }

    @PostMapping("/api/kanji/recognize")
    public ResponseEntity<?> recognizeHandwriting(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu nét vẽ không hợp lệ.");
        }
        int width = parseInt(body.get("width"), 300);
        int height = parseInt(body.get("height"), 300);
        List<List<List<Double>>> strokes = parseStrokes(body.get("strokes"));
        if (strokes.isEmpty()) {
            return ResponseEntity.ok(Map.of("engine", "empty", "candidates", List.of()));
        }
        return ResponseEntity.ok(kanjiCatalogService.recognizeHandwriting(strokes, width, height));
    }

    @GetMapping("/api/kanji/mastery")
    public ResponseEntity<?> getKanjiMastery(HttpServletRequest request) {
        AppUser user = requireUser(request);
        return etagSupport.okWithPrivateEtag("km", kanjiTestService.getUserMasterySnapshot(user.getId()), request);
    }

    @PostMapping("/api/kanji/mastery")
    public ResponseEntity<?> updateKanjiMastery(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu cập nhật trạng thái Kanji không hợp lệ.");
        }
        String kanji = body.get("kanji") == null ? "" : String.valueOf(body.get("kanji"));
        String status = body.get("status") == null ? "UNLEARNED" : String.valueOf(body.get("status"));
        boolean skipReward = Boolean.TRUE.equals(body.get("skipReward"));
        return ResponseEntity.ok(kanjiTestService.updateKanjiMastery(user.getId(), kanji, status, skipReward));
    }

    @PostMapping("/api/kanji/practice-reward")
    public ResponseEntity<?> claimKanjiPracticeReward(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu luyện viết Kanji không hợp lệ.");
        }
        String kanji = body.get("kanji") == null ? "" : String.valueOf(body.get("kanji"));
        int strokesDrawn = parseInt(body.get("strokesDrawn"), 0);
        return ResponseEntity.ok(kanjiTestService.awardStrokePractice(user.getId(), kanji, strokesDrawn));
    }

    @PostMapping("/api/kanji/test/generate")
    public ResponseEntity<?> generateKanjiTest(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Cấu hình bài kiểm tra Kanji không hợp lệ.");
        }
        String source = body.get("source") == null ? "level" : String.valueOf(body.get("source"));
        String level = body.get("level") == null ? "all" : String.valueOf(body.get("level"));
        String readingScope = body.get("readingScope") == null ? "mixed" : String.valueOf(body.get("readingScope"));
        String generationMode = body.get("generationMode") == null ? "bank" : String.valueOf(body.get("generationMode"));
        int questionCount = parseInt(body.get("questionCount"), 10);
        List<String> kanjiList = new ArrayList<>();
        if (body.get("kanjiList") instanceof List<?> rawList) {
            for (Object item : rawList) {
                if (item != null) {
                    String s = String.valueOf(item).trim();
                    if (!s.isEmpty()) kanjiList.add(s);
                }
            }
        }
        return ResponseEntity.ok(kanjiTestService.generateTest(
                user.getId(), source, kanjiList, level, questionCount, readingScope, generationMode));
    }

    @PostMapping("/api/kanji/test/submit")
    public ResponseEntity<?> submitKanjiTest(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu nộp bài kiểm tra Kanji không hợp lệ.");
        }
        int maxStreak = parseInt(body.get("maxStreak"), 0);
        boolean demoteWrongMastered = Boolean.TRUE.equals(body.get("demoteWrongMastered"));
        boolean autoPromoteCorrect = Boolean.TRUE.equals(body.get("autoPromoteCorrect"));
        List<Map<String, Object>> results = new ArrayList<>();
        if (body.get("results") instanceof List<?> rawList) {
            for (Object item : rawList) {
                if (item instanceof Map<?, ?> map) {
                    Map<String, Object> copy = new java.util.LinkedHashMap<>();
                    for (Map.Entry<?, ?> e : map.entrySet()) {
                        if (e.getKey() != null) copy.put(String.valueOf(e.getKey()), e.getValue());
                    }
                    results.add(copy);
                }
            }
        }
        return ResponseEntity.ok(kanjiTestService.submitTestResults(
                user.getId(), results, maxStreak, demoteWrongMastered, autoPromoteCorrect));
    }

    private static int parseInt(Object raw, int fallback) {
        if (raw instanceof Number n) return n.intValue();
        if (raw instanceof String s && !s.isBlank()) {
            try { return Integer.parseInt(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }

    private static List<List<List<Double>>> parseStrokes(Object raw) {
        if (!(raw instanceof List<?> outer)) return List.of();
        List<List<List<Double>>> strokes = new ArrayList<>();
        for (Object strokeObj : outer) {
            if (!(strokeObj instanceof List<?> axisList) || axisList.size() < 2) continue;
            List<List<Double>> axes = new ArrayList<>();
            for (int i = 0; i < Math.min(3, axisList.size()); i++) {
                if (!(axisList.get(i) instanceof List<?> nums)) continue;
                List<Double> vals = new ArrayList<>(nums.size());
                for (Object n : nums) {
                    if (n instanceof Number num) {
                        vals.add(num.doubleValue());
                    }
                }
                axes.add(vals);
            }
            if (axes.size() >= 2 && !axes.get(0).isEmpty() && !axes.get(1).isEmpty()) {
                strokes.add(axes);
            }
        }
        return strokes;
    }
}
