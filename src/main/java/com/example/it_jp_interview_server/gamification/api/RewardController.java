package com.example.it_jp_interview_server.gamification.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.gamification.service.RewardService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.api.HttpEtagSupport;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class RewardController extends ApiControllerSupport {
    private final RewardService rewardService;
    private final HttpEtagSupport etagSupport;

    public RewardController(
            SessionUserService sessionUserService,
            RewardService rewardService,
            HttpEtagSupport etagSupport) {
        super(sessionUserService);
        this.rewardService = rewardService;
        this.etagSupport = etagSupport;
    }

    @GetMapping("/api/rewards/summary")
    public ResponseEntity<String> summary(HttpServletRequest request) {
        AppUser user = requireUser(request);
        return etagSupport.okWithPrivateEtag("rw", rewardService.summary(user.getId()), request);
    }

    @PostMapping("/api/rewards/vocab-answer")
    public ResponseEntity<?> awardVocabAnswer(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu cộng điểm không hợp lệ.");
        }
        Long entryId = toLong(body.get("entryId"));
        if (entryId == null) {
            return error(HttpStatus.BAD_REQUEST, "Thiếu mã từ vựng.");
        }
        String gameMode = body.get("gameMode") == null ? "speed-quiz" : String.valueOf(body.get("gameMode"));
        int combo = toInt(body.get("combo"), 0);
        int remainingSeconds = toInt(body.get("remainingSeconds"), 0);
        boolean usedHint = Boolean.TRUE.equals(body.get("usedHint"));
        boolean isRetry = Boolean.TRUE.equals(body.get("isRetry"));

        return ResponseEntity.ok(rewardService.awardVocabAnswer(
                user.getId(), entryId, gameMode, combo, remainingSeconds, usedHint, isRetry
        ));
    }

    @PostMapping("/api/rewards/session-bonus")
    public ResponseEntity<?> awardSessionBonus(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu thưởng ván chơi không hợp lệ.");
        }
        String gameMode = body.get("gameMode") == null ? "speed-quiz" : String.valueOf(body.get("gameMode"));
        int correctCount = toInt(body.get("correctCount"), 0);
        int totalCount = toInt(body.get("totalCount"), 0);
        return ResponseEntity.ok(rewardService.awardSessionBonus(user.getId(), gameMode, correctCount, totalCount));
    }

    @PostMapping("/api/rewards/redeem")
    public ResponseEntity<?> redeem(@RequestBody Map<String, String> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        String rewardCode = value(body, "rewardCode");
        if (rewardCode.isBlank()) {
            return error(HttpStatus.BAD_REQUEST, "Hãy chọn món quà muốn đổi.");
        }
        return ResponseEntity.ok(rewardService.redeemReward(user.getId(), rewardCode));
    }

    @PostMapping("/api/rewards/equip")
    public ResponseEntity<?> equip(@RequestBody Map<String, String> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        String rewardCode = value(body, "rewardCode");
        return ResponseEntity.ok(rewardService.equipBadge(user.getId(), rewardCode));
    }

    private static Long toLong(Object val) {
        if (val instanceof Number n) return n.longValue();
        if (val instanceof String s && !s.isBlank()) {
            try {
                return Long.parseLong(s.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static int toInt(Object val, int fallback) {
        if (val instanceof Number n) return n.intValue();
        if (val instanceof String s && !s.isBlank()) {
            try {
                return Integer.parseInt(s.trim());
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }
}
