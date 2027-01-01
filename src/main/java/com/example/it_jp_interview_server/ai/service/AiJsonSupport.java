package com.example.it_jp_interview_server.ai.service;

import com.example.it_jp_interview_server.shared.support.TextSupport;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.core.json.JsonReadFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Shared Cohere Chat Completions JSON transport and resilient JSON-object extractor
 * used across workplace, translation, and learning AI assistants.
 */
final class AiJsonSupport {
    private static final Logger log = LoggerFactory.getLogger(AiJsonSupport.class);
    static final String FAST_NON_REASONING_MODEL = "command-a-03-2025";
    private static final ObjectMapper LENIENT_JSON_MAPPER = JsonMapper.builder()
            .enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS)
            .enable(JsonReadFeature.ALLOW_SINGLE_QUOTES)
            .enable(JsonReadFeature.ALLOW_TRAILING_COMMA)
            .enable(JsonReadFeature.ALLOW_UNQUOTED_PROPERTY_NAMES)
            .build();
    private static final Set<String> ALLOWED_MODELS = Set.of(
            "command-a-plus-05-2026",
            "command-a-03-2025",
            "command-r-plus-08-2024",
            "command-r-08-2024"
    );

    record ExecutionResult(String content, String provider) {
    }

    record ParsedJsonExecution(ExecutionResult execution, JsonNode json) {
    }

    final ObjectMapper objectMapper;
    private final AiAnalysisService aiAnalysisService;
    private final HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
    private final String apiKey;
    private final String baseUrl;
    private final String defaultModel;

    AiJsonSupport(
            ObjectMapper objectMapper,
            AiAnalysisService aiAnalysisService,
            String apiKey,
            String baseUrl,
            String defaultModel
    ) {
        this.objectMapper = objectMapper;
        this.aiAnalysisService = aiAnalysisService;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.baseUrl = (baseUrl == null || baseUrl.isBlank())
                ? "https://api.cohere.ai/compatibility/v1"
                : baseUrl.trim();
        this.defaultModel = (defaultModel == null || defaultModel.isBlank())
                ? "command-a-plus-05-2026"
                : defaultModel.trim();
    }

    boolean isConfigured() {
        return !apiKey.isBlank() || (aiAnalysisService != null && aiAnalysisService.isConfigured());
    }

    String getDefaultModel() {
        if (aiAnalysisService != null && aiAnalysisService.getModel() != null && !aiAnalysisService.getModel().isBlank()) {
            return aiAnalysisService.getModel();
        }
        return defaultModel;
    }

    String resolveModel(String requestedModel) {
        String configuredDefault = getDefaultModel();
        if (requestedModel == null || requestedModel.isBlank()) {
            return configuredDefault;
        }
        String candidate = requestedModel.trim();
        return ALLOWED_MODELS.contains(candidate) ? candidate : configuredDefault;
    }

    ExecutionResult completeWithProvider(String requestedModel, String systemPrompt, String userPrompt, int maxTokens)
            throws Exception {
        String effectiveModel = resolveModel(requestedModel);
        if (aiAnalysisService != null && aiAnalysisService.isConfigured()) {
            String content = aiAnalysisService.completeJsonPrompt(effectiveModel, systemPrompt, userPrompt, maxTokens);
            return new ExecutionResult(content, "Cohere (" + effectiveModel + ")");
        }
        if (!apiKey.isBlank()) {
            String content = completeJson(effectiveModel, systemPrompt, userPrompt, maxTokens);
            return new ExecutionResult(content, "Cohere (" + effectiveModel + ")");
        }
        throw new IllegalStateException("Cohere AI chưa được cấu hình. Hãy thiết lập biến môi trường AI_API_KEY.");
    }

    /**
     * Executes structured JSON generation using Cohere's fast non-reasoning model first
     * (0 reasoning tokens, 2x-4x faster, no max_tokens truncation inside reasoning),
     * falling back to the configured default model if unavailable or unparseable.
     */
    ParsedJsonExecution completeStructuredJsonWithFastFallback(
            String systemPrompt,
            String userPrompt,
            int fastMaxTokens,
            int fallbackMaxTokens
    ) throws Exception {
        try {
            ExecutionResult fastExec = completeWithProvider(FAST_NON_REASONING_MODEL, systemPrompt, userPrompt, fastMaxTokens);
            JsonNode fastJson = tryParseJsonObject(fastExec.content());
            if (fastJson != null && !fastJson.isEmpty()) {
                return new ParsedJsonExecution(fastExec, fastJson);
            }
            log.warn("Fast model {} returned non-JSON payload, falling back to default model", FAST_NON_REASONING_MODEL);
        } catch (Exception fastEx) {
            log.debug("Fast model {} unavailable ({}), falling back to default model",
                    FAST_NON_REASONING_MODEL, fastEx.getMessage());
        }
        ExecutionResult fallbackExec = completeWithProvider("", systemPrompt, userPrompt, fallbackMaxTokens);
        JsonNode fallbackJson = parseJsonObject(fallbackExec.content());
        return new ParsedJsonExecution(fallbackExec, fallbackJson);
    }

    String completeJson(String model, String systemPrompt, String userPrompt, int maxTokens) throws Exception {
        String lower = model == null ? "" : model.toLowerCase(Locale.ROOT);
        int effectiveMax = (lower.contains("command-a-plus") || lower.contains("reasoning") || lower.contains("think"))
                ? Math.min(8192, Math.max(maxTokens + 3000, 4096))
                : Math.max(256, maxTokens);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("temperature", 0.35);
        body.put("max_tokens", effectiveMax);
        body.put("response_format", Map.of("type", "json_object"));
        body.put("messages", List.of(
                Map.of("role", "system", "content", systemPrompt),
                Map.of("role", "user", "content", userPrompt)
        ));

        String payload = objectMapper.writeValueAsString(body);
        HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl.replaceAll("/+$", "") + "/chat/completions"))
                .timeout(Duration.ofSeconds(55))
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            String message = switch (response.statusCode()) {
                case 401, 403 -> "Cohere từ chối API key. Hãy kiểm tra lại AI_API_KEY.";
                case 404 -> "Không tìm thấy model hoặc endpoint Cohere. Hãy kiểm tra AI_MODEL và AI_BASE_URL.";
                case 429 -> "Cohere đang quá tải hoặc vượt giới hạn quota. Vui lòng thử lại sau.";
                default -> "Cohere trả về lỗi HTTP " + response.statusCode() + ".";
            };
            throw new IllegalStateException(message);
        }

        JsonNode content = objectMapper.readTree(response.body()).path("choices").path(0).path("message").path("content");
        if (content.isArray()) {
            StringBuilder text = new StringBuilder();
            for (JsonNode part : content) {
                String type = part.path("type").asString("");
                if ("thinking".equalsIgnoreCase(type) || "reasoning".equalsIgnoreCase(type)) {
                    continue;
                }
                if (part.path("text").isString()) {
                    text.append(part.path("text").asString());
                }
            }
            if (!text.isEmpty()) return text.toString();
        }
        if (!content.isString() || content.asString().isBlank()) {
            throw new IllegalStateException("Cohere trả về kết quả không hợp lệ.");
        }
        return content.asString();
    }

    JsonNode parseJsonObject(String raw) {
        JsonNode parsed = tryParseJsonObject(raw);
        if (parsed != null) {
            return parsed;
        }
        log.warn("Failed to parse JSON object from Cohere response (preview={})", TextSupport.safe(raw, 180));
        throw new IllegalStateException("Cohere AI không trả về JSON hợp lệ. Vui lòng thử lại.");
    }

    JsonNode tryParseJsonObject(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String content = raw.trim();
        String unfenced = content
                .replaceFirst("(?s)^```(?:json)?\\s*", "")
                .replaceFirst("\\s*```$", "")
                .trim();

        JsonNode direct = tryParseSingleCandidate(unfenced);
        if (direct != null) {
            return direct;
        }

        List<String> candidates = extractBalancedJsonObjects(content);
        for (int i = candidates.size() - 1; i >= 0; i--) {
            JsonNode candidate = tryParseSingleCandidate(candidates.get(i));
            if (candidate != null && !candidate.isEmpty()) {
                return candidate;
            }
        }

        int first = unfenced.indexOf('{');
        int last = unfenced.lastIndexOf('}');
        if (first >= 0 && last > first) {
            return tryParseSingleCandidate(unfenced.substring(first, last + 1));
        }
        return null;
    }

    private JsonNode tryParseSingleCandidate(String candidate) {
        if (candidate == null || candidate.isBlank() || !candidate.trim().startsWith("{")) {
            return null;
        }
        try {
            JsonNode node = objectMapper.readTree(candidate);
            return node != null && node.isObject() ? node : null;
        } catch (Exception strictEx) {
            try {
                JsonNode node = LENIENT_JSON_MAPPER.readTree(candidate);
                return node != null && node.isObject() ? node : null;
            } catch (Exception ignoredLenient) {
                return null;
            }
        }
    }

    private static List<String> extractBalancedJsonObjects(String text) {
        List<String> results = new ArrayList<>();
        int depth = 0;
        int start = -1;
        boolean inString = false;
        boolean escaped = false;

        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (c == '\\') {
                    escaped = true;
                } else if (c == '"') {
                    inString = false;
                }
                continue;
            }
            if (c == '"') {
                inString = true;
            } else if (c == '{') {
                if (depth == 0) {
                    start = i;
                }
                depth++;
            } else if (c == '}') {
                if (depth > 0) {
                    depth--;
                    if (depth == 0 && start >= 0) {
                        results.add(text.substring(start, i + 1));
                        start = -1;
                    }
                }
            }
        }
        results.sort(Comparator.comparingInt(String::length));
        return results;
    }

    List<Map<String, String>> extractKeyPhrases(JsonNode arrayNode) {
        List<Map<String, String>> phrases = new ArrayList<>();
        if (arrayNode == null || !arrayNode.isArray()) {
            return phrases;
        }
        for (JsonNode item : arrayNode) {
            if (phrases.size() >= 4) break;
            String ja = item.path("ja").asString("");
            String reading = item.path("reading").asString("");
            String vi = item.path("vi").asString("");
            if (!ja.isBlank() && !vi.isBlank()) {
                phrases.add(Map.of("ja", ja, "reading", reading, "vi", vi));
            }
        }
        return List.copyOf(phrases);
    }
}
