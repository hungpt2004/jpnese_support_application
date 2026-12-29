package com.example.it_jp_interview_server.gamification.api;

import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.gamification.service.NotificationService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class NotificationController extends ApiControllerSupport {
    private final NotificationService notificationService;

    public NotificationController(
            SessionUserService sessionUserService,
            NotificationService notificationService) {
        super(sessionUserService);
        this.notificationService = notificationService;
    }

    @GetMapping("/api/notifications")
    public ResponseEntity<Map<String, Object>> notifications(
            @RequestParam(name = "sinceId", required = false) Long sinceId,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (sinceId != null && sinceId > 0) {
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noCache().cachePrivate())
                    .body(notificationService.listForUserSince(userId, sinceId));
        }
        String etag = notificationService.computeEtagForUser(userId);
        String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        if (etag.equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(etag)
                    .cacheControl(CacheControl.noCache().cachePrivate())
                    .build();
        }
        return ResponseEntity.ok()
                .eTag(etag)
                .cacheControl(CacheControl.noCache().cachePrivate())
                .body(notificationService.listForUser(userId));
    }

    @PostMapping("/api/notifications/{id}/read")
    public Map<String, Object> markRead(@PathVariable Long id, HttpServletRequest request) {
        return notificationService.markRead(requireUser(request).getId(), id);
    }

    @PostMapping("/api/notifications/read-all")
    public Map<String, Object> markAllRead(HttpServletRequest request) {
        return notificationService.markAllRead(requireUser(request).getId());
    }
}
