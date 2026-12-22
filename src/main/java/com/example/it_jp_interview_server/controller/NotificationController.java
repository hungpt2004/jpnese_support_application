package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.service.NotificationService;
import com.example.it_jp_interview_server.service.SessionUserService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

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
    public Map<String, Object> notifications(HttpServletRequest request) {
        return notificationService.listForUser(requireUser(request).getId());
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
