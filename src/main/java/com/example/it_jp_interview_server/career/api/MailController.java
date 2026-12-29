package com.example.it_jp_interview_server.career.api;

import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class MailController extends ApiControllerSupport {
    private static final Logger log = LoggerFactory.getLogger(MailController.class);
    private final OpenAiService openAiService;

    public MailController(SessionUserService sessionUserService, OpenAiService openAiService) {
        super(sessionUserService);
        this.openAiService = openAiService;
    }

    @PostMapping("/api/mail/generate")
    public ResponseEntity<?> generateJapaneseMail(
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        requireUser(request);
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Thông tin soạn mail không hợp lệ.");
        }

        String category = limit(value(body, "category"), 60);
        String scenario = limit(value(body, "scenario"), 120);
        String politeness = limit(value(body, "politeness"), 40);
        String recipientName = limit(value(body, "recipientName"), 100);
        String recipientOrg = limit(value(body, "recipientOrg"), 120);
        String senderName = limit(value(body, "senderName"), 100);
        String senderOrg = limit(value(body, "senderOrg"), 120);
        String scheduleInfo = limit(value(body, "scheduleInfo"), 250);
        String detailsRaw = value(body, "details");
        String model = limit(value(body, "model"), 60);

        if (category.isBlank()) {
            return error(HttpStatus.BAD_REQUEST, "Vui lòng chọn loại mail cần soạn.");
        }
        if (exceeds(detailsRaw, 2500)) {
            return error(HttpStatus.BAD_REQUEST, "Nội dung chi tiết không được vượt quá 2.500 ký tự.");
        }
        String details = detailsRaw.trim();

        try {
            return ResponseEntity.ok(openAiService.generateJapaneseMail(
                    category,
                    scenario,
                    politeness,
                    recipientName,
                    recipientOrg,
                    senderName,
                    senderOrg,
                    scheduleInfo,
                    details,
                    model
            ));
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            log.error("Japanese mail generation failed", ex);
            return error(HttpStatus.BAD_GATEWAY, "AI chưa thể soạn mail lúc này. Vui lòng thử lại.");
        }
    }
}
