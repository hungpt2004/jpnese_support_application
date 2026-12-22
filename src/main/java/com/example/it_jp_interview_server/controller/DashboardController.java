package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.repository.VocabularyEntryRepository;
import com.example.it_jp_interview_server.service.InterviewQuestionService;
import com.example.it_jp_interview_server.service.LoginStreakService;
import com.example.it_jp_interview_server.service.NotificationService;
import com.example.it_jp_interview_server.service.RewardService;
import com.example.it_jp_interview_server.service.SessionUserService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
public class DashboardController extends ApiControllerSupport {
    private final VocabularyEntryRepository vocabularyRepository;
    private final InterviewQuestionService questionCatalog;
    private final LoginStreakService loginStreakService;
    private final RewardService rewardService;
    private final NotificationService notificationService;

    public DashboardController(SessionUserService sessionUserService, VocabularyEntryRepository vocabularyRepository,
                               InterviewQuestionService questionCatalog, LoginStreakService loginStreakService,
                               RewardService rewardService, NotificationService notificationService) {
        super(sessionUserService);
        this.vocabularyRepository = vocabularyRepository;
        this.questionCatalog = questionCatalog;
        this.loginStreakService = loginStreakService;
        this.rewardService = rewardService;
        this.notificationService = notificationService;
    }

    @GetMapping("/api/dashboard")
    public Map<String, Object> dashboard(HttpServletRequest request) {
        AppUser user = sessionUserService.requireUser(request);
        Map<String, Object> dashboard = new LinkedHashMap<>();
        dashboard.put("name", user.getDisplayName());
        dashboard.put("email", user.getEmail());
        dashboard.put("avatarUrl", user.getAvatarUrl() == null ? "" : user.getAvatarUrl());
        dashboard.put("authProvider", user.getAuthProvider() == null ? "LOCAL" : user.getAuthProvider());
        long vocabCount = vocabularyRepository.countByUserId(user.getId());
        int questionCount = questionCatalog.all().size();
        dashboard.put("vocabularyCount", vocabCount);
        dashboard.put("questions", questionCount);
        dashboard.put("streak", loginStreakService.summary(user.getId()));
        dashboard.put("unreadNotificationCount", notificationService.unreadCount(user.getId()));
        dashboard.putAll(rewardService.dashboardSnapshot(user.getId(), vocabCount, questionCount));
        return dashboard;
    }


}
