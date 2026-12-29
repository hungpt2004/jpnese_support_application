package com.example.it_jp_interview_server.account.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.career.service.InterviewQuestionService;
import com.example.it_jp_interview_server.gamification.service.LoginStreakService;
import com.example.it_jp_interview_server.gamification.service.NotificationService;
import com.example.it_jp_interview_server.gamification.service.RewardService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.api.HttpEtagSupport;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;

import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
public class DashboardController extends ApiControllerSupport {
    private final VocabularyEntryRepository vocabularyRepository;
    private final InterviewQuestionService questionCatalog;
    private final LoginStreakService loginStreakService;
    private final RewardService rewardService;
    private final NotificationService notificationService;
    private final HttpEtagSupport etagSupport;

    public DashboardController(SessionUserService sessionUserService, VocabularyEntryRepository vocabularyRepository,
                               InterviewQuestionService questionCatalog, LoginStreakService loginStreakService,
                               RewardService rewardService, NotificationService notificationService,
                               HttpEtagSupport etagSupport) {
        super(sessionUserService);
        this.vocabularyRepository = vocabularyRepository;
        this.questionCatalog = questionCatalog;
        this.loginStreakService = loginStreakService;
        this.rewardService = rewardService;
        this.notificationService = notificationService;
        this.etagSupport = etagSupport;
    }

    @GetMapping("/api/dashboard")
    @Transactional(readOnly = true)
    public ResponseEntity<String> dashboard(HttpServletRequest request) {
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
        return etagSupport.okWithPrivateEtag("dash", dashboard, request);
    }

}
