package com.example.it_jp_interview_server.vocabulary.api;

import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.vocabulary.service.MojipittanDictionaryService;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class MojipittanController extends ApiControllerSupport {
    private static final MediaType JSON_UTF8 = new MediaType("application", "json", StandardCharsets.UTF_8);
    private final MojipittanDictionaryService dictionaryService;

    public MojipittanController(
            SessionUserService sessionUserService,
            MojipittanDictionaryService dictionaryService) {
        super(sessionUserService);
        this.dictionaryService = dictionaryService;
    }

    @GetMapping("/api/games/mojipittan/dictionary")
    public ResponseEntity<String> getDictionary(HttpServletRequest request) {
        MojipittanDictionaryService.DictionaryPayload payload = dictionaryService.getDictionaryPayload();
        String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        CacheControl cc = CacheControl.maxAge(Duration.ofHours(12)).cachePublic();
        if (ifNoneMatch != null && ifNoneMatch.trim().equals(payload.etag())) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .cacheControl(cc)
                    .eTag(payload.etag())
                    .build();
        }
        return ResponseEntity.ok()
                .cacheControl(cc)
                .eTag(payload.etag())
                .contentType(JSON_UTF8)
                .body(payload.json());
    }

    @PostMapping("/api/games/mojipittan/validate")
    public ResponseEntity<?> validateWords(
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        requireUser(request);
        List<String> candidates = new ArrayList<>();
        if (body != null && body.get("words") instanceof List<?> raw) {
            for (Object item : raw) {
                if (item != null && candidates.size() < 24) {
                    candidates.add(String.valueOf(item));
                }
            }
        }
        return ResponseEntity.ok(dictionaryService.validateCandidates(candidates));
    }
}
