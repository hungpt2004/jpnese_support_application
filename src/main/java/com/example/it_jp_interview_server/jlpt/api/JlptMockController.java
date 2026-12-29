package com.example.it_jp_interview_server.jlpt.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.jlpt.service.JlptMockService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.api.HttpEtagSupport;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class JlptMockController extends ApiControllerSupport {
    private final JlptMockService jlptMockService;
    private final HttpEtagSupport etagSupport;

    public JlptMockController(
            SessionUserService sessionUserService,
            JlptMockService jlptMockService,
            HttpEtagSupport etagSupport) {
        super(sessionUserService);
        this.jlptMockService = jlptMockService;
        this.etagSupport = etagSupport;
    }

    @GetMapping("/api/jlpt-mock/exams")
    public ResponseEntity<?> listExams(
            @RequestParam(name = "level", required = false) String level,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return etagSupport.okWithPrivateEtag("jlpt-cat", jlptMockService.getCatalog(user.getId(), level), request);
    }

    @GetMapping("/api/jlpt-mock/exams/{examId}")
    public ResponseEntity<Map<String, Object>> getExam(
            @PathVariable String examId,
            @RequestParam(name = "parts", required = false) String parts,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(jlptMockService.getExamForTaking(user.getId(), examId, parts));
    }

    @PostMapping("/api/jlpt-mock/exams/{examId}/submit")
    public ResponseEntity<Map<String, Object>> submitAttempt(
            @PathVariable String examId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(jlptMockService.submitAttempt(user.getId(), examId, body));
    }

    @GetMapping("/api/jlpt-mock/attempts")
    public ResponseEntity<?> listAttempts(
            @RequestParam(name = "examId", required = false) String examId,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(jlptMockService.listAttempts(user.getId(), examId));
    }

    @GetMapping("/api/jlpt-mock/attempts/{attemptId}")
    public ResponseEntity<Map<String, Object>> getAttemptDetail(
            @PathVariable Long attemptId,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(jlptMockService.getAttemptDetail(user.getId(), attemptId));
    }

    @PutMapping("/api/jlpt-mock/attempts/{attemptId}/study-tools")
    public ResponseEntity<Map<String, Object>> updateStudyTools(
            @PathVariable Long attemptId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(jlptMockService.updateAttemptStudyTools(user.getId(), attemptId, body));
    }

    @GetMapping("/api/jlpt-mock/exams/{examId}/comments")
    public ResponseEntity<?> listComments(
            @PathVariable String examId,
            @RequestParam(name = "questionId", required = false) String questionId,
            HttpServletRequest request) {
        requireUser(request);
        return ResponseEntity.ok(jlptMockService.listComments(examId, questionId));
    }

    @PostMapping("/api/jlpt-mock/exams/{examId}/comments")
    public ResponseEntity<Map<String, Object>> postComment(
            @PathVariable String examId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(jlptMockService.postComment(user, examId, body));
    }

    @DeleteMapping("/api/jlpt-mock/comments/{commentId}")
    public ResponseEntity<Map<String, Object>> deleteComment(
            @PathVariable Long commentId,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(jlptMockService.deleteComment(user.getId(), commentId));
    }
}
