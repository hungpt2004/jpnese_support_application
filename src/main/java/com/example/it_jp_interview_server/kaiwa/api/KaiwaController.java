package com.example.it_jp_interview_server.kaiwa.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.kaiwa.service.KaiwaService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class KaiwaController extends ApiControllerSupport {
    private final KaiwaService kaiwaService;

    public KaiwaController(SessionUserService sessionUserService, KaiwaService kaiwaService) {
        super(sessionUserService);
        this.kaiwaService = kaiwaService;
    }

    @GetMapping("/api/kaiwa/hub")
    public Map<String, Object> hub(HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        return kaiwaService.hub(userId);
    }

    @GetMapping("/api/kaiwa/rtc-config")
    public Map<String, Object> rtcConfig(HttpServletRequest request) {
        requireUser(request);
        return kaiwaService.rtcConfig();
    }

    @PostMapping("/api/kaiwa/rooms")
    public ResponseEntity<?> createRoom(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) return error(HttpStatus.BAD_REQUEST, "Thông tin phòng Kaiwa không hợp lệ.");
        String title = String.valueOf(body.getOrDefault("title", ""));
        String topic = String.valueOf(body.getOrDefault("topic", ""));
        String jlptLevel = String.valueOf(body.getOrDefault("jlptLevel", "N3"));
        String callMode = String.valueOf(body.getOrDefault("callMode", "VIDEO"));
        int maxParticipants = body.get("maxParticipants") instanceof Number n ? n.intValue() : 6;
        boolean requiresApproval = !(body.get("requiresApproval") instanceof Boolean b) || b;
        return ResponseEntity.ok(
                kaiwaService.createGroupRoom(user, title, topic, jlptLevel, callMode, maxParticipants, requiresApproval));
    }

    @GetMapping("/api/kaiwa/rooms/{id}")
    public Map<String, Object> roomDetails(@PathVariable Long id, HttpServletRequest request) {
        return kaiwaService.getRoomDetails(id, requireUser(request).getId());
    }

    @PostMapping("/api/kaiwa/rooms/{id}/request-join")
    public Map<String, Object> requestJoin(@PathVariable Long id, HttpServletRequest request) {
        return kaiwaService.requestJoinRoom(id, requireUser(request));
    }

    @PostMapping("/api/kaiwa/rooms/join-code")
    public Map<String, Object> joinByCode(@RequestBody Map<String, String> body, HttpServletRequest request) {
        String code = body == null ? "" : value(body, "roomCode");
        return kaiwaService.requestJoinByCode(code, requireUser(request));
    }

    @PostMapping("/api/kaiwa/rooms/{id}/approve/{targetUserId}")
    public Map<String, Object> approve(
            @PathVariable Long id,
            @PathVariable Long targetUserId,
            HttpServletRequest request
    ) {
        return kaiwaService.approveMember(id, requireUser(request).getId(), targetUserId);
    }

    @PostMapping("/api/kaiwa/rooms/{id}/reject/{targetUserId}")
    public Map<String, Object> reject(
            @PathVariable Long id,
            @PathVariable Long targetUserId,
            HttpServletRequest request
    ) {
        return kaiwaService.rejectMember(id, requireUser(request).getId(), targetUserId);
    }

    @PostMapping("/api/kaiwa/rooms/{id}/kick/{targetUserId}")
    public Map<String, Object> kick(
            @PathVariable Long id,
            @PathVariable Long targetUserId,
            HttpServletRequest request
    ) {
        return kaiwaService.kickMember(id, requireUser(request).getId(), targetUserId);
    }

    @PostMapping("/api/kaiwa/rooms/{id}/leave")
    public Map<String, Object> leave(@PathVariable Long id, HttpServletRequest request) {
        return kaiwaService.leaveRoom(id, requireUser(request).getId());
    }

    @PostMapping("/api/kaiwa/match/start")
    public Map<String, Object> startMatch(@RequestBody(required = false) Map<String, String> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        String jlptLevel = body == null ? "ANY" : value(body, "jlptLevel");
        String callMode = body == null ? "VIDEO" : value(body, "callMode");
        String topic = body == null ? "" : value(body, "topic");
        return kaiwaService.startRandomMatch(user, jlptLevel, callMode, topic, null);
    }

    @PostMapping("/api/kaiwa/match/cancel")
    public Map<String, Object> cancelMatch(HttpServletRequest request) {
        return kaiwaService.cancelRandomMatch(requireUser(request).getId());
    }

    @GetMapping("/api/kaiwa/match/status")
    public Map<String, Object> matchStatus(HttpServletRequest request) {
        return kaiwaService.matchStatus(requireUser(request).getId());
    }

    @PostMapping("/api/kaiwa/match/next")
    public Map<String, Object> nextMatch(@RequestBody(required = false) Map<String, Object> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        Long currentRoomId = body != null && body.get("currentRoomId") instanceof Number n ? n.longValue() : null;
        String jlptLevel = body == null ? "ANY" : String.valueOf(body.getOrDefault("jlptLevel", "ANY"));
        String callMode = body == null ? "VIDEO" : String.valueOf(body.getOrDefault("callMode", "VIDEO"));
        String topic = body == null ? "" : String.valueOf(body.getOrDefault("topic", ""));
        return kaiwaService.switchRandomPartner(user, currentRoomId, jlptLevel, callMode, topic);
    }

    @PostMapping("/api/kaiwa/wallet/topup")
    public ResponseEntity<?> topUp(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        int amount = body != null && body.get("amount") instanceof Number n ? n.intValue() : 0;
        return ResponseEntity.ok(kaiwaService.topUpCoins(requireUser(request).getId(), amount));
    }

    @PostMapping("/api/kaiwa/wallet/convert-points")
    public ResponseEntity<?> convertPoints(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        int points = body != null && body.get("points") instanceof Number n ? n.intValue() : 0;
        return ResponseEntity.ok(kaiwaService.convertRewardPointsToCoins(requireUser(request).getId(), points));
    }

    @PostMapping("/api/kaiwa/celebrities/book")
    public ResponseEntity<?> bookCelebrity(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) return error(HttpStatus.BAD_REQUEST, "Thông tin đặt lịch không hợp lệ.");
        String code = String.valueOf(body.getOrDefault("celebrityCode", ""));
        int duration = body.get("durationMinutes") instanceof Number n ? n.intValue() : 15;
        String topic = String.valueOf(body.getOrDefault("topic", ""));
        return ResponseEntity.ok(kaiwaService.bookCelebrityCall(user, code, duration, topic));
    }

    @PostMapping("/api/kaiwa/celebrities/reply")
    public ResponseEntity<?> celebrityReply(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null || !(body.get("roomId") instanceof Number n)) {
            return error(HttpStatus.BAD_REQUEST, "Thiếu mã phòng VIP.");
        }
        String msg = String.valueOf(body.getOrDefault("message", ""));
        return ResponseEntity.ok(kaiwaService.celebrityReply(userId, n.longValue(), msg));
    }
}
