package com.example.it_jp_interview_server.study.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.study.service.StudyRoomService;

import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
public class StudyRoomController extends ApiControllerSupport {
    private final StudyRoomService studyRoomService;

    public StudyRoomController(SessionUserService sessionUserService, StudyRoomService studyRoomService) {
        super(sessionUserService);
        this.studyRoomService = studyRoomService;
    }

    @GetMapping("/api/study/rooms")
    public List<Map<String, Object>> studyRooms(HttpServletRequest request) {
        sessionUserService.requireUser(request);
        return studyRoomService.listRooms();
    }

    @PostMapping("/api/study/rooms")
    public ResponseEntity<?> createStudyRoom(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        AppUser user = sessionUserService.requireUser(request);
        if (body == null) return error(HttpStatus.BAD_REQUEST, "Thông tin phòng học không hợp lệ.");
        String name = limit(String.valueOf(body.getOrDefault("name", "")), 100);
        int goalHours = body.get("goalHours") instanceof Number number ? number.intValue() : 25;
        if (name.isBlank() || goalHours < 1 || goalHours > 10000) {
            return error(HttpStatus.BAD_REQUEST, "Tên phòng không được để trống và mục tiêu phải từ 1 đến 10.000 giờ.");
        }
        String mapCountry = body.get("mapCountry") == null ? "" : limit(String.valueOf(body.get("mapCountry")), 10);
        String originStation = body.get("originStation") == null ? "" : limit(String.valueOf(body.get("originStation")), 40);
        String destinationStation = body.get("destinationStation") == null ? "" : limit(String.valueOf(body.get("destinationStation")), 40);
        return ResponseEntity.ok(studyRoomService.create(name, goalHours, mapCountry, originStation, destinationStation, user));
    }

    @GetMapping("/api/study/rooms/{id}")
    public Map<String, Object> studyRoom(@PathVariable Long id, HttpServletRequest request) {
        return studyRoomService.details(id, sessionUserService.requireUser(request).getId());
    }

    @PostMapping("/api/study/rooms/{id}/join")
    public Map<String, Object> joinStudyRoom(@PathVariable Long id, HttpServletRequest request) {
        return studyRoomService.join(id, sessionUserService.requireUser(request));
    }

    @PostMapping("/api/study/rooms/{id}/leave")
    public Map<String, Object> leaveStudyRoom(@PathVariable Long id, HttpServletRequest request) {
        return studyRoomService.leave(id, sessionUserService.requireUser(request).getId());
    }

    @PostMapping("/api/study/rooms/{id}/timer")
    public ResponseEntity<?> updateStudyRoomTimer(@PathVariable Long id, @RequestBody Map<String, Object> body,
                                                  HttpServletRequest request) {
        if (body == null || !(body.get("running") instanceof Boolean running)) {
            return error(HttpStatus.BAD_REQUEST, "Trạng thái đồng hồ không hợp lệ.");
        }
        long seconds = body.get("seconds") instanceof Number number ? number.longValue() : 0;
        return ResponseEntity.ok(studyRoomService.updateTimer(id, sessionUserService.requireUser(request).getId(), running, seconds));
    }

}
