package com.example.it_jp_interview_server.gamification.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.gamification.service.LeaderboardService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.api.HttpEtagSupport;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class LeaderboardController extends ApiControllerSupport {
    private final LeaderboardService leaderboardService;
    private final HttpEtagSupport etagSupport;

    public LeaderboardController(
            SessionUserService sessionUserService,
            LeaderboardService leaderboardService,
            HttpEtagSupport etagSupport) {
        super(sessionUserService);
        this.leaderboardService = leaderboardService;
        this.etagSupport = etagSupport;
    }

    @GetMapping("/api/leaderboard")
    public ResponseEntity<?> leaderboard(
            @RequestParam(name = "category", defaultValue = "xp") String category,
            @RequestParam(name = "limit", defaultValue = "10") int limit,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return etagSupport.okWithPrivateEtag("lb", leaderboardService.getLeaderboard(user.getId(), category, limit), request);
    }
}
