package com.example.it_jp_interview_server.ai.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.ai.service.AiConversationService;
import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
public class AiController extends ApiControllerSupport {
    private static final Logger log = LoggerFactory.getLogger(AiController.class);
    private final AiAnalysisService aiAnalysisService;
    private final AiConversationService conversationService;
    private final OpenAiService openAiService;
    private final ObjectMapper objectMapper;

    public AiController(SessionUserService sessionUserService, AiAnalysisService aiAnalysisService,
                        AiConversationService conversationService, OpenAiService openAiService,
                        ObjectMapper objectMapper) {
        super(sessionUserService);
        this.aiAnalysisService = aiAnalysisService;
        this.conversationService = conversationService;
        this.openAiService = openAiService;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/api/ai/chat/quota")
    public Map<String, Object> chatQuota(HttpServletRequest request) {
        return conversationService.getDailyQuota(requireUser(request).getId());
    }

    @GetMapping("/api/ai/conversations")
    public List<Map<String, Object>> conversations(HttpServletRequest request) {
        return conversationService.list(requireUser(request).getId());
    }

    @PostMapping("/api/ai/conversations")
    public Map<String, Object> createConversation(HttpServletRequest request) {
        return conversationService.create(requireUser(request).getId());
    }

    @GetMapping("/api/ai/conversations/{conversationId}")
    public Map<String, Object> conversation(@PathVariable Long conversationId, HttpServletRequest request) {
        return conversationService.get(requireUser(request).getId(), conversationId);
    }

    @DeleteMapping("/api/ai/conversations/{conversationId}")
    public Map<String, String> deleteConversation(@PathVariable Long conversationId, HttpServletRequest request) {
        conversationService.delete(requireUser(request).getId(), conversationId);
        return Map.of("message", "Đã xóa cuộc trò chuyện.");
    }

    @DeleteMapping("/api/ai/conversations/{conversationId}/messages/{messageId}")
    public Map<String, String> discardMessagesFrom(
            @PathVariable Long conversationId, @PathVariable Long messageId, HttpServletRequest request) {
        conversationService.discardMessagesFrom(requireUser(request).getId(), conversationId, messageId);
        return Map.of("message", "Đã chuẩn bị câu hỏi để chỉnh sửa.");
    }

    @PostMapping(value = "/api/ai/conversations/{conversationId}/messages", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> sendConversationMessage(
            @PathVariable Long conversationId,
            @RequestParam(defaultValue = "") String message,
            @RequestParam String requestId,
            @RequestParam(required = false) MultipartFile attachment,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (message.length() > 4000) return error(HttpStatus.BAD_REQUEST, "Tin nhắn tối đa 4.000 ký tự.");
        if (!isRequestId(requestId)) return error(HttpStatus.BAD_REQUEST, "Mã yêu cầu không hợp lệ.");

        String attachmentName = null;
        String mimeType = null;
        byte[] imageBytes = null;
        String userMessage = message;
        if (attachment != null && !attachment.isEmpty()) {
            attachmentName = safeAttachmentName(attachment.getOriginalFilename());
            mimeType = attachment.getContentType();
            if (attachment.getSize() > 4 * 1024 * 1024) {
                return error(HttpStatus.BAD_REQUEST, "Tệp đính kèm không được lớn hơn 4 MB.");
            }
            try {
                byte[] bytes = attachment.getBytes();
                if (isSupportedImage(mimeType)) {
                    if (!matchesImageSignature(mimeType, bytes)) {
                        return error(HttpStatus.BAD_REQUEST, "Định dạng nội dung ảnh không khớp với file đã tải lên.");
                    }
                    imageBytes = bytes;
                } else if (isSupportedTextFile(attachmentName, mimeType)) {
                    if (bytes.length > 1024 * 1024) {
                        return error(HttpStatus.BAD_REQUEST, "Tệp văn bản không được lớn hơn 1 MB.");
                    }
                    String fileText = new String(bytes, StandardCharsets.UTF_8);
                    userMessage = (message.isBlank() ? "" : message + "\n\n")
                            + "[Nội dung tệp " + attachmentName + "]\n"
                            + fileText.substring(0, Math.min(fileText.length(), 3000));
                    mimeType = "text/plain";
                } else {
                    return error(HttpStatus.BAD_REQUEST, "Hỗ trợ ảnh JPEG, PNG, WebP và tệp văn bản TXT, MD hoặc CSV.");
                }
            } catch (IOException ex) {
                return error(HttpStatus.BAD_REQUEST, "Không thể đọc tệp đính kèm.");
            }
        }
        if (userMessage.isBlank() && imageBytes == null) {
            return error(HttpStatus.BAD_REQUEST, "Hãy nhập câu hỏi hoặc đính kèm ảnh/tệp.");
        }
        if (userMessage.length() > 4000) {
            return error(HttpStatus.BAD_REQUEST, "Tin nhắn và nội dung tệp vượt quá giới hạn 4.000 ký tự.");
        }

        // Check 10/day free prompt limit or >=100 xu BEFORE invoking Cohere AI
        boolean requiresCoins = conversationService.requireQuotaBeforePrompt(user.getId());

        try {
            aiAnalysisService.registerChatRequest(requestId, user.getId());
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.CONFLICT, "Yêu cầu chat đang được xử lý.");
        }
        try {
            if (Thread.currentThread().isInterrupted()) throw new InterruptedException();
            List<Map<String, String>> history = conversationService.history(user.getId(), conversationId, 20);
            String answer = aiAnalysisService.chat(history, userMessage,
                    imageBytes == null ? null : mimeType, imageBytes);
            if (Thread.currentThread().isInterrupted()) throw new InterruptedException();
            Map<String, Object> savedUserMessage = conversationService.addUserMessage(user.getId(), conversationId, userMessage,
                    attachmentName, mimeType, imageBytes);
            Map<String, Object> savedAnswer = conversationService.addAssistantMessage(user.getId(), conversationId, answer);
            Map<String, Object> quota = conversationService.recordPromptCompleted(user.getId(), requiresCoins);
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("answer", answer);
            payload.put("userMessage", savedUserMessage);
            payload.put("message", savedAnswer);
            payload.put("quota", quota);
            payload.put("coinsSpent", quota.get("coinsSpent"));
            payload.put("pointsBalance", quota.get("pointsBalance"));
            return ResponseEntity.ok(payload);
        } catch (ApiException ex) {
            return error(ex.getStatus(), ex.getMessage());
        } catch (InterruptedException ex) {
            Thread.interrupted();
            return ResponseEntity.ok(Map.of("stopped", true));
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            log.error("AI Japanese learning chat failed", ex);
            return error(HttpStatus.BAD_GATEWAY, "AI chưa thể trả lời. Vui lòng thử lại.");
        } finally {
            aiAnalysisService.unregisterChatRequest(requestId);
        }
    }

    @PostMapping("/api/ai/chat/stop/{requestId}")
    public Map<String, Boolean> stopChat(@PathVariable String requestId, HttpServletRequest request) {
        AppUser user = requireUser(request);
        return Map.of("stopped", aiAnalysisService.cancelChatRequest(requestId, user.getId()));
    }

    @PostMapping("/api/ai/vocabulary/enrich")
    public ResponseEntity<?> enrichVocabulary(
            @RequestBody Map<String, List<Map<String, String>>> body,
            HttpServletRequest request) {
        requireUser(request);
        if (body == null) return error(HttpStatus.BAD_REQUEST, "Dữ liệu từ vựng không hợp lệ.");
        try {
            List<Map<String, String>> entries = openAiService.enrichVocabulary(body.get("entries"));
            return ResponseEntity.ok(Map.of("entries", entries));
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            log.error("AI vocabulary completion failed", ex);
            return error(HttpStatus.BAD_GATEWAY, "Không thể kết nối dịch vụ AI. Vui lòng thử lại sau.");
        }
    }

    @PostMapping("/api/ai/analyze")
    public ResponseEntity<?> analyze(@RequestBody Map<String, List<String>> body, HttpServletRequest request) {
        requireUser(request);
        if (body == null) return error(HttpStatus.BAD_REQUEST, "Dữ liệu từ vựng không hợp lệ.");
        try {
            return ResponseEntity.ok(Map.of("items", aiAnalysisService.analyze(body.get("terms"))));
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            log.error("AI vocabulary analysis failed", ex);
            return error(HttpStatus.BAD_GATEWAY, "Không thể kết nối dịch vụ AI. Vui lòng thử lại sau.");
        }
    }

    @PostMapping(value = "/api/ai/chat", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> chatWithAi(
            @RequestParam(defaultValue = "") String message,
            @RequestParam(defaultValue = "[]") String history,
            @RequestParam(required = false) MultipartFile image,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (message.length() > 4000) return error(HttpStatus.BAD_REQUEST, "Tin nhắn tối đa 4.000 ký tự.");

        boolean requiresCoins = conversationService.requireQuotaBeforePrompt(user.getId());

        byte[] imageBytes = null;
        String imageMimeType = null;
        if (image != null && !image.isEmpty()) {
            if (image.getSize() > 4 * 1024 * 1024) {
                return error(HttpStatus.BAD_REQUEST, "Ảnh không được lớn hơn 4 MB.");
            }
            imageMimeType = image.getContentType();
            if (!isSupportedImage(imageMimeType)) {
                return error(HttpStatus.BAD_REQUEST, "Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.");
            }
            try {
                imageBytes = image.getBytes();
                if (!matchesImageSignature(imageMimeType, imageBytes)) {
                    return error(HttpStatus.BAD_REQUEST, "Định dạng nội dung ảnh không khớp với file đã tải lên.");
                }
            } catch (IOException ex) {
                return error(HttpStatus.BAD_REQUEST, "Không thể đọc ảnh đã tải lên.");
            }
        }

        try {
            JsonNode parsedHistory = objectMapper.readTree(history);
            if (!parsedHistory.isArray() || parsedHistory.size() > 20) {
                return error(HttpStatus.BAD_REQUEST, "Lịch sử chat không hợp lệ.");
            }
            List<Map<String, String>> turns = new ArrayList<>();
            for (JsonNode turn : parsedHistory) {
                turns.add(Map.of(
                        "role", turn.path("role").asString(""),
                        "content", turn.path("content").asString("")
                ));
            }
            String answer = aiAnalysisService.chat(turns, message, imageMimeType, imageBytes);
            Map<String, Object> quota = conversationService.recordPromptCompleted(user.getId(), requiresCoins);
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("answer", answer);
            payload.put("quota", quota);
            payload.put("coinsSpent", quota.get("coinsSpent"));
            payload.put("pointsBalance", quota.get("pointsBalance"));
            return ResponseEntity.ok(payload);
        } catch (ApiException ex) {
            return error(ex.getStatus(), ex.getMessage());
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (Exception ex) {
            log.error("AI Japanese learning chat failed", ex);
            String messageForUser = imageBytes == null
                    ? "AI chưa thể trả lời. Vui lòng thử lại."
                    : "AI chưa thể xử lý ảnh. Hãy dùng model có hỗ trợ hình ảnh hoặc thử lại.";
            return error(HttpStatus.BAD_GATEWAY, messageForUser);
        }
    }

    private static boolean isSupportedImage(String contentType) {
        return "image/jpeg".equalsIgnoreCase(contentType)
                || "image/png".equalsIgnoreCase(contentType)
                || "image/webp".equalsIgnoreCase(contentType);
    }

    private static boolean isSupportedTextFile(String filename, String contentType) {
        String lowerName = filename.toLowerCase(Locale.ROOT);
        return lowerName.endsWith(".txt") || lowerName.endsWith(".md") || lowerName.endsWith(".csv")
                || "text/plain".equalsIgnoreCase(contentType)
                || "text/markdown".equalsIgnoreCase(contentType)
                || "text/csv".equalsIgnoreCase(contentType);
    }

    private static String safeAttachmentName(String filename) {
        if (filename == null || filename.isBlank()) return "tep-dinh-kem";
        String safeName = filename.replace('\\', '/');
        safeName = safeName.substring(safeName.lastIndexOf('/') + 1);
        return safeName.length() > 120 ? safeName.substring(safeName.length() - 120) : safeName;
    }

    private static boolean isRequestId(String requestId) {
        try {
            UUID.fromString(requestId);
            return true;
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    private static boolean matchesImageSignature(String contentType, byte[] bytes) {
        if (bytes.length < 12) return false;
        if ("image/jpeg".equalsIgnoreCase(contentType)) {
            return (bytes[0] & 0xff) == 0xff && (bytes[1] & 0xff) == 0xd8 && (bytes[2] & 0xff) == 0xff;
        }
        if ("image/png".equalsIgnoreCase(contentType)) {
            return (bytes[0] & 0xff) == 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G';
        }
        return "image/webp".equalsIgnoreCase(contentType)
                && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
    }
}
