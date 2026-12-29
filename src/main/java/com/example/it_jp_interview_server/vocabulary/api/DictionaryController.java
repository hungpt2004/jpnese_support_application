package com.example.it_jp_interview_server.vocabulary.api;

import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.vocabulary.service.DictionarySyncService;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class DictionaryController extends ApiControllerSupport {
    private final DictionarySyncService dictionarySyncService;

    public DictionaryController(
            SessionUserService sessionUserService,
            DictionarySyncService dictionarySyncService) {
        super(sessionUserService);
        this.dictionarySyncService = dictionarySyncService;
    }

    @GetMapping("/api/dictionary")
    public ResponseEntity<?> dictionary(
            @RequestParam("word") String word,
            @RequestParam(name = "quick", defaultValue = "false") boolean quick,
            HttpServletRequest request) {
        if (!quick) sessionUserService.requireUser(request);
        if (word == null || word.isBlank() || word.length() > 100) {
            return error(HttpStatus.BAD_REQUEST, "Từ cần tra cứu không hợp lệ.");
        }
        try {
            DictionarySyncService.LookupResponse lookup = dictionarySyncService.lookup(word, quick);
            String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
            if (lookup.etag() != null && !lookup.etag().isBlank() && lookup.etag().equals(ifNoneMatch)) {
                return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                        .eTag(lookup.etag())
                        .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate())
                        .build();
            }
            return ResponseEntity.ok()
                    .eTag(lookup.etag())
                    .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate())
                    .body(lookup.payload());
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (Exception ex) {
            return error(HttpStatus.BAD_GATEWAY, "Không thể kết nối từ điển Nhật. Vui lòng thử lại.");
        }
    }
}
