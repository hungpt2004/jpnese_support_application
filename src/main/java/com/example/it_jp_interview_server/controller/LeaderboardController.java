package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.service.LeaderboardService;
import com.example.it_jp_interview_server.service.SessionUserService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class LeaderboardController extends ApiControllerSupport {
    private final LeaderboardService leaderboardService;

    public LeaderboardController(SessionUserService sessionUserService, LeaderboardService leaderboardService) {
        super(sessionUserService);
        this.leaderboardService = leaderboardService;
    }

    @GetMapping("/api/leaderboard")
    public ResponseEntity<?> leaderboard(
            @RequestParam(name = "category", defaultValue = "xp") String category,
            @RequestParam(name = "limit", defaultValue = "10") int limit,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(leaderboardService.getLeaderboard(user.getId(), category, limit));
    }
}
