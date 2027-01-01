package com.example.it_jp_interview_server.shared.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.shared.support.TextSupport;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

public abstract class ApiControllerSupport {
    protected final SessionUserService sessionUserService;

    protected ApiControllerSupport(SessionUserService sessionUserService) {
        this.sessionUserService = sessionUserService;
    }

    protected AppUser requireUser(HttpServletRequest request) {
        return sessionUserService.requireUser(request);
    }

    protected static String limit(String value, int max) {
        return TextSupport.safe(value, max);
    }

    protected static boolean exceeds(String value, int max) {
        return value != null && value.length() > max;
    }

    protected static String value(Map<String, String> body, String key) {
        return body == null || body.get(key) == null ? "" : body.get(key);
    }

    protected static String bodyString(Map<String, Object> body, String key) {
        return TextSupport.bodyString(body, key);
    }

    protected static int bodyInt(Map<String, Object> body, String key, int fallback) {
        return TextSupport.bodyInt(body, key, fallback);
    }

    protected static Long bodyLong(Map<String, Object> body, String key) {
        return TextSupport.bodyLong(body, key);
    }

    protected static ResponseEntity<Map<String, String>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("error", message));
    }
}
