package com.example.it_jp_interview_server.career.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.career.service.NippoService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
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
public class NippoController extends ApiControllerSupport {
    private static final Logger log = LoggerFactory.getLogger(NippoController.class);
    private final NippoService nippoService;

    public NippoController(SessionUserService sessionUserService, NippoService nippoService) {
        super(sessionUserService);
        this.nippoService = nippoService;
    }

    @GetMapping("/api/nippo/teachers")
    public ResponseEntity<?> listTeachers(HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(nippoService.listTeachers(user));
    }

    @GetMapping("/api/nippo/teachers/{teacherId}/rule")
    public ResponseEntity<?> getTeacherRule(@PathVariable String teacherId, HttpServletRequest request) {
        requireUser(request);
        return ResponseEntity.ok(nippoService.getTeacherRuleDetail(teacherId));
    }

    @GetMapping("/api/nippo")
    public ResponseEntity<?> listMonth(
            @RequestParam(required = false) String month,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        YearMonth targetMonth;
        if (month == null || month.isBlank()) {
            targetMonth = YearMonth.now();
        } else {
            try {
                targetMonth = YearMonth.parse(month.trim());
            } catch (DateTimeParseException ex) {
                return error(HttpStatus.BAD_REQUEST, "Định dạng tháng không hợp lệ (cần YYYY-MM).");
            }
        }
        return ResponseEntity.ok(nippoService.listMonth(user.getId(), targetMonth));
    }

    @GetMapping("/api/nippo/{date}")
    public ResponseEntity<?> getByDate(@PathVariable String date, HttpServletRequest request) {
        AppUser user = requireUser(request);
        LocalDate parsed = parseDate(date);
        if (parsed == null) {
            return error(HttpStatus.BAD_REQUEST, "Định dạng ngày không hợp lệ (cần YYYY-MM-DD).");
        }
        return ResponseEntity.ok(nippoService.getByDate(user.getId(), parsed));
    }

    @PutMapping("/api/nippo/{date}")
    public ResponseEntity<?> saveDraft(
            @PathVariable String date,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        LocalDate parsed = parseDate(date);
        if (parsed == null) {
            return error(HttpStatus.BAD_REQUEST, "Định dạng ngày không hợp lệ (cần YYYY-MM-DD).");
        }
        try {
            return ResponseEntity.ok(nippoService.saveAndOptionallyExport(user, parsed, body, false, false));
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            if (ex instanceof com.example.it_jp_interview_server.shared.exception.ApiException apiEx) {
                throw apiEx;
            }
            log.error("Failed to save Nippo draft", ex);
            return error(HttpStatus.INTERNAL_SERVER_ERROR, "Không thể lưu bản nháp Nippo.");
        }
    }

    @PostMapping("/api/nippo/{date}/export")
    public ResponseEntity<?> exportNippo(
            @PathVariable String date,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        LocalDate parsed = parseDate(date);
        if (parsed == null) {
            return error(HttpStatus.BAD_REQUEST, "Định dạng ngày không hợp lệ (cần YYYY-MM-DD).");
        }
        boolean useAi = body != null && Boolean.TRUE.equals(body.get("useAi"));
        try {
            return ResponseEntity.ok(nippoService.saveAndOptionallyExport(user, parsed, body, true, useAi));
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            if (ex instanceof com.example.it_jp_interview_server.shared.exception.ApiException apiEx) {
                throw apiEx;
            }
            log.error("Failed to export Nippo", ex);
            return error(HttpStatus.BAD_GATEWAY, "Không thể xuất Nippo lúc này. Vui lòng thử lại.");
        }
    }

    @DeleteMapping("/api/nippo/{date}")
    public ResponseEntity<?> deleteByDate(@PathVariable String date, HttpServletRequest request) {
        AppUser user = requireUser(request);
        LocalDate parsed = parseDate(date);
        if (parsed == null) {
            return error(HttpStatus.BAD_REQUEST, "Định dạng ngày không hợp lệ (cần YYYY-MM-DD).");
        }
        nippoService.deleteByDate(user.getId(), parsed);
        return ResponseEntity.noContent().build();
    }

    private static LocalDate parseDate(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return LocalDate.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            return null;
        }
    }
}
