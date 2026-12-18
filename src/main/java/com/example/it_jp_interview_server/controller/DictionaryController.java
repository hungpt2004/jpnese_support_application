package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.service.AiAnalysisService;
import com.example.it_jp_interview_server.service.SessionUserService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@RestController
public class DictionaryController extends ApiControllerSupport {
    private final ObjectMapper objectMapper;
    private final AiAnalysisService aiAnalysisService;
    private final HttpClient dictionaryHttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public DictionaryController(SessionUserService sessionUserService, ObjectMapper objectMapper, AiAnalysisService aiAnalysisService) {
        super(sessionUserService);
        this.objectMapper = objectMapper;
        this.aiAnalysisService = aiAnalysisService;
    }

    @GetMapping("/api/dictionary")
    public ResponseEntity<?> dictionary(
            @RequestParam("word") String word,
            @RequestParam(name = "quick", defaultValue = "false") boolean quick,
            HttpServletRequest request) {
        if (!quick) sessionUserService.requireUser(request);
        if (word.isBlank() || word.length() > 100) {
            return error(HttpStatus.BAD_REQUEST, "Từ cần tra cứu không hợp lệ.");
        }
        try {
            String encoded = java.net.URLEncoder.encode(word, java.nio.charset.StandardCharsets.UTF_8);
            HttpRequest httpRequest = HttpRequest.newBuilder(URI.create("https://jisho.org/api/v1/search/words?keyword=" + encoded))
                    .timeout(Duration.ofSeconds(10))
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            HttpResponse<String> response = dictionaryHttpClient.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                return error(HttpStatus.BAD_GATEWAY, "Từ điển hiện không phản hồi.");
            }
            JsonNode data = objectMapper.readTree(response.body()).path("data");
            if (!data.isArray() || data.isEmpty()) {
                return ResponseEntity.ok(Map.of("found", false, "message", "Chưa tìm thấy từ này trong từ điển."));
            }
            JsonNode first = bestDictionaryMatch(data, word);
            JsonNode senses = first.path("senses");
            List<String> definitions = new java.util.ArrayList<>();
            List<String> partsOfSpeech = new java.util.ArrayList<>();
            if (senses.isArray()) {
                for (JsonNode sense : senses) {
                    JsonNode glosses = sense.path("english_definitions");
                    if (glosses.isArray()) {
                        for (JsonNode gloss : glosses) {
                            if (gloss.isString() && definitions.size() < 12) definitions.add(gloss.asString());
                        }
                    }
                    JsonNode speech = sense.path("parts_of_speech");
                    if (speech.isArray()) {
                        for (JsonNode part : speech) {
                            if (part.isString() && !partsOfSpeech.contains(part.asString()))
                                partsOfSpeech.add(part.asString());
                        }
                    }
                }
            }
            String meaning = String.join("; ", definitions);
            String reading = first.path("japanese").path(0).path("reading").asString("");
            String kanji = first.path("japanese").path(0).path("word").asString(word);
            Map<String, Object> result = new java.util.LinkedHashMap<>();
            result.put("found", true);
            result.put("word", kanji);
            result.put("reading", reading);
            result.put("meaning", meaning);
            result.put("definitions", definitions);
            result.put("partsOfSpeech", partsOfSpeech);
            result.put("jlpt", first.path("jlpt").isArray() ? objectMapper.convertValue(first.path("jlpt"), List.class) : List.of());
            result.put("isCommon", first.path("is_common").asBoolean(false));
            result.put("source", "Jisho.org / JMdict");
            result.put("sourceUrl", "https://jisho.org/search/" + encoded);
            result.put("attribution", "Từ điển Jisho sử dụng dữ liệu JMdict (Electronic Dictionary Research and Development Group).");
            if (!quick && aiAnalysisService.isConfigured()) {
                try {
                    result.putAll(aiAnalysisService.enrichDictionary(kanji, reading, meaning));
                } catch (Exception ex) {
                    result.put("translationNote", "Chưa dịch được sang tiếng Việt; nghĩa tiếng Anh vẫn được hiển thị.");
                }
            } else {
                result.put("translationNote", "Thiết lập AI_API_KEY để xem nghĩa tiếng Việt, âm Hán Việt và câu ví dụ.");
            }
            return ResponseEntity.ok(result);
        } catch (Exception ex) {
            return error(HttpStatus.BAD_GATEWAY, "Không thể kết nối từ điển Nhật. Vui lòng thử lại.");
        }
    }

    private static JsonNode bestDictionaryMatch(JsonNode entries, String query) {
        for (JsonNode entry : entries) {
            JsonNode spellings = entry.path("japanese");
            if (!spellings.isArray()) continue;
            for (JsonNode spelling : spellings) {
                if (query.equals(spelling.path("word").asString(""))
                        || query.equals(spelling.path("reading").asString(""))) {
                    return entry;
                }
            }
        }
        return entries.get(0);
    }
}
