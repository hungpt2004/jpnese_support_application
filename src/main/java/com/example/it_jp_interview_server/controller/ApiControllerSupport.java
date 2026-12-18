package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.service.SessionUserService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Map;

abstract class ApiControllerSupport {
    protected final SessionUserService sessionUserService;

    protected ApiControllerSupport(SessionUserService sessionUserService) {
        this.sessionUserService = sessionUserService;
    }

    protected AppUser requireUser(HttpServletRequest request) {
        return sessionUserService.requireUser(request);
    }

    protected static String limit(String value, int max) {
        if (value == null) return "";
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }

    protected static boolean exceeds(String value, int max) {
        return value != null && value.length() > max;
    }

    protected static String value(Map<String, String> body, String key) {
        return body == null || body.get(key) == null ? "" : body.get(key);
    }

    protected static ResponseEntity<Map<String, String>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("error", message));
    }
}
