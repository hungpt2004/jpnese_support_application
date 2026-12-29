package com.example.it_jp_interview_server.translation.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.translation.service.TranslationService;

import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class TranslationController extends ApiControllerSupport {
    private final TranslationService translationService;

    public TranslationController(SessionUserService sessionUserService, TranslationService translationService) {
        super(sessionUserService);
        this.translationService = translationService;
    }

    @GetMapping("/api/translation/month")
    public ResponseEntity<?> monthCards(
            @RequestParam(required = false) String month,
            @RequestParam(required = false) String date,
            @RequestParam(defaultValue = "ALL") String level,
            @RequestParam(defaultValue = "ALL") String type,
            @RequestParam(defaultValue = "ALL") String status,
            HttpServletRequest request
    ) {
        AppUser user = requireUser(request);
        LocalDate exactDate = null;
        if (date != null && !date.isBlank()) {
            try {
                exactDate = LocalDate.parse(date.trim());
            } catch (Exception ex) {
                return error(HttpStatus.BAD_REQUEST, "Định dạng ngày phải là YYYY-MM-DD.");
            }
        }

        YearMonth targetMonth = null;
        if (exactDate == null) {
            if (month == null || month.isBlank()) {
                targetMonth = YearMonth.now();
            } else if (!"ALL".equalsIgnoreCase(month.trim())) {
                try {
                    targetMonth = YearMonth.parse(month.trim());
                } catch (Exception ex) {
                    return error(HttpStatus.BAD_REQUEST, "Định dạng tháng phải là YYYY-MM hoặc ALL.");
                }
            }
        } else {
            targetMonth = YearMonth.from(exactDate);
        }

        return ResponseEntity.ok(translationService.getExercises(user, targetMonth, exactDate, level, type, status));
    }

    @PostMapping("/api/translation/generate")
    public ResponseEntity<?> generate(
            @RequestBody(required = false) Map<String, String> body,
            HttpServletRequest request
    ) {
        AppUser user = requireUser(request);
        String jlptLevel = body == null ? "N2" : body.getOrDefault("jlptLevel", "N2");
        String passageType = body == null ? "tanbun" : body.getOrDefault("passageType", "tanbun");
        String rawDate = body == null ? "" : body.getOrDefault("date", "");
        LocalDate date = null;
        if (rawDate != null && !rawDate.isBlank()) {
            try {
                date = LocalDate.parse(rawDate.trim());
            } catch (Exception ex) {
                return error(HttpStatus.BAD_REQUEST, "Ngày không hợp lệ (YYYY-MM-DD).");
            }
        }
        return ResponseEntity.ok(translationService.generateNow(user, jlptLevel, passageType, date));
    }

    @GetMapping("/api/translation/exercises/{id}")
    public ResponseEntity<?> exercise(@PathVariable Long id, HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        return ResponseEntity.ok(translationService.getExercise(userId, id));
    }

    @PostMapping("/api/translation/exercises/{id}/grade")
    public ResponseEntity<?> grade(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            HttpServletRequest request
    ) {
        Long userId = requireUser(request).getId();
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Thiếu nội dung bài dịch.");
        }
        String userTranslation = value(body, "userTranslation");
        return ResponseEntity.ok(translationService.gradeExercise(userId, id, userTranslation));
    }
}
