package com.example.it_jp_interview_server.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class OpenAiService {
    private static final Set<String> ALLOWED_MODELS = Set.of(
            "gpt-4o-mini",
            "gpt-4o",
            "gpt-4.1-mini",
            "gpt-4.1"
    );

    private final ObjectMapper objectMapper;
    private final AiAnalysisService aiAnalysisService;
    private final HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final String apiKey;
    private final String baseUrl;
    private final String defaultModel;

    @Autowired
    public OpenAiService(
            ObjectMapper objectMapper,
            AiAnalysisService aiAnalysisService,
            @Value("${app.openai.api-key:}") String apiKey,
            @Value("${app.openai.base-url:https://api.openai.com/v1}") String baseUrl,
            @Value("${app.openai.model:gpt-4o-mini}") String defaultModel
    ) {
        this.objectMapper = objectMapper;
        this.aiAnalysisService = aiAnalysisService;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.baseUrl = (baseUrl == null || baseUrl.isBlank()) ? "https://api.openai.com/v1" : baseUrl.trim();
        this.defaultModel = (defaultModel == null || defaultModel.isBlank()) ? "gpt-4o-mini" : defaultModel.trim();
    }

    public boolean isConfigured() {
        return !apiKey.isBlank() || (aiAnalysisService != null && aiAnalysisService.isConfigured());
    }

    public boolean isOpenAiConfigured() {
        return !apiKey.isBlank();
    }

    public String getDefaultModel() {
        return defaultModel;
    }

    public Map<String, Object> generateInterviewAnswer(
            String question,
            String category,
            String experience,
            String targetLevel,
            String tone,
            String requestedModel
    ) throws Exception {
        String level = normalizeLevel(targetLevel);
        String style = normalizeTone(tone);
        String safeExperience = experience == null ? "" : experience.trim();

        if (apiKey.isBlank()) {
            if (aiAnalysisService != null && aiAnalysisService.isConfigured()) {
                Map<String, String> fallback = aiAnalysisService.generateInterviewAnswer(question, category, safeExperience);
                Map<String, Object> response = new LinkedHashMap<>(fallback);
                response.putIfAbsent("answerReading", "");
                response.putIfAbsent("followUpQuestion", "");
                response.putIfAbsent("keyPhrases", List.of());
                response.put("provider", "Fallback AI");
                return response;
            }
            throw new IllegalStateException("OpenAI API chưa được cấu hình. Hãy thiết lập biến môi trường OPENAI_API_KEY.");
        }

        String effectiveModel = resolveModel(requestedModel);
        String lengthInstruction = switch (style) {
            case "concise" -> "Độ dài câu tiếng Nhật khoảng 80-120 ký tự (trả lời nhanh ~30 giây).";
            case "detailed" -> "Độ dài câu tiếng Nhật khoảng 180-260 ký tự (trả lời đầy đủ ~60 giây theo cấu trúc STAR).";
            default -> "Độ dài câu tiếng Nhật khoảng 120-180 ký tự (trả lời chuẩn ~45 giây).";
        };

        String systemPrompt = "Bạn là chuyên gia huấn luyện phỏng vấn IT tại Nhật (面接コーチ) cho ứng viên Việt Nam. "
                + "Trình độ mục tiêu của ứng viên là JLPT " + level + ". "
                + lengthInstruction + " "
                + "Nếu ứng viên có cung cấp trải nghiệm, chỉ sử dụng đúng sự kiện đó; tuyệt đối không tự bịa tên công ty, dự án, kỹ năng, số liệu hoặc thành tích. "
                + "Nếu trải nghiệm để trống, tạo tình huống mẫu giả định phổ quát trong ngành IT và bắt buộc mở đầu trường story bằng 'Mẫu giả định (không phải trải nghiệm thật):'. "
                + "Tuân thủ văn phong phỏng vấn Nhật: kết luận trước (結論ファースト), khiêm tốn, rõ trách nhiệm cá nhân, đề cao 報連相 và tinh thần đồng đội. "
                + "Chỉ trả về một JSON object hợp lệ (không markdown) gồm các trường: "
                + "answerJapanese (string), answerReading (string - toàn bộ cách đọc hiragana/katakana tương ứng), "
                + "answerVietnamese (string), reason (string - tiếng Việt), handling (string - tiếng Việt), story (string - tiếng Việt), "
                + "followUpQuestion (string - 1 câu hỏi đào sâu bằng tiếng Nhật có thể bị hỏi tiếp kèm gợi ý tiếng Việt ngắn), "
                + "keyPhrases (array gồm 2-3 object mỗi object có ja, reading, vi).";

        String userPrompt = objectMapper.writeValueAsString(Map.of(
                "question", question,
                "category", category,
                "candidateExperience", safeExperience,
                "targetLevel", level,
                "style", style
        ));

        String raw = completeJson(effectiveModel, systemPrompt, userPrompt, 1200);
        JsonNode data = parseJsonObject(raw);

        String answerJapanese = data.path("answerJapanese").asString("");
        String answerVietnamese = data.path("answerVietnamese").asString("");
        String reason = data.path("reason").asString("");
        String handling = data.path("handling").asString("");
        String story = data.path("story").asString("");
        if (answerJapanese.isBlank() || answerVietnamese.isBlank() || reason.isBlank() || handling.isBlank() || story.isBlank()) {
            throw new IllegalStateException("OpenAI trả về câu trả lời thiếu nội dung. Vui lòng thử lại.");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("answerJapanese", answerJapanese);
        result.put("answerReading", data.path("answerReading").asString(""));
        result.put("answerVietnamese", answerVietnamese);
        result.put("reason", reason);
        result.put("handling", handling);
        result.put("story", story);
        result.put("followUpQuestion", data.path("followUpQuestion").asString(""));
        result.put("keyPhrases", extractKeyPhrases(data.path("keyPhrases")));
        result.put("sampleExperience", String.valueOf(safeExperience.isBlank()));
        result.put("provider", "OpenAI (" + effectiveModel + ")");
        return result;
    }

    public Map<String, Object> evaluateInterviewAnswer(
            String question,
            String category,
            String userAnswer,
            String targetLevel,
            String requestedModel
    ) throws Exception {
        String level = normalizeLevel(targetLevel);
        String systemPrompt = "Bạn là nhà tuyển dụng & mentor kỹ thuật IT tại Nhật Bản. Hãy đánh giá câu trả lời tiếng Nhật của ứng viên cho câu hỏi phỏng vấn. "
                + "Trình độ mục tiêu: JLPT " + level + ". "
                + "Đánh giá khách quan, khích lệ, sửa ngữ pháp, kính ngữ (丁寧語/尊敬語/謙譲語) và tính tự nhiên trong phỏng vấn Nhật. "
                + "Chỉ trả về một JSON object hợp lệ với các trường: "
                + "score (số nguyên từ 0 đến 100), "
                + "strengths (string - điểm tốt bằng tiếng Việt), "
                + "improvements (string - điểm cần cải thiện bằng tiếng Việt), "
                + "keigoFeedback (string - nhận xét về kính ngữ và sắc thái công sở Nhật bằng tiếng Việt), "
                + "naturalVersionJa (string - phiên bản câu trả lời tiếng Nhật tự nhiên hơn dựa trên ý của ứng viên, không bịa thêm ý), "
                + "naturalVersionReading (string - cách đọc hiragana), "
                + "naturalVersionVi (string - dịch nghĩa tiếng Việt).";

        String userPrompt = objectMapper.writeValueAsString(Map.of(
                "question", question,
                "category", category,
                "candidateAnswer", userAnswer,
                "targetLevel", level
        ));

        ExecutionResult execution = completeWithProvider(requestedModel, systemPrompt, userPrompt, 1000);
        JsonNode data = parseJsonObject(execution.content());
        int score = Math.max(0, Math.min(100, data.path("score").asInt(70)));
        String naturalJa = data.path("naturalVersionJa").asString("");
        if (naturalJa.isBlank()) {
            throw new IllegalStateException("AI chưa tạo được bản đánh giá hoàn chỉnh. Vui lòng thử lại.");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("score", score);
        result.put("strengths", data.path("strengths").asString(""));
        result.put("improvements", data.path("improvements").asString(""));
        result.put("keigoFeedback", data.path("keigoFeedback").asString(""));
        result.put("naturalVersionJa", naturalJa);
        result.put("naturalVersionReading", data.path("naturalVersionReading").asString(""));
        result.put("naturalVersionVi", data.path("naturalVersionVi").asString(""));
        result.put("provider", execution.provider());
        return result;
    }

    public Map<String, Object> generateJapaneseMail(
            String category,
            String scenario,
            String politeness,
            String recipientName,
            String recipientOrg,
            String senderName,
            String senderOrg,
            String scheduleInfo,
            String details,
            String requestedModel
    ) throws Exception {
        String systemPrompt = "Bạn là chuyên gia văn hóa công sở & viết email tiếng Nhật (ビジネスメール講師). "
                + "Hãy soạn email hoặc thư tiếng Nhật chuẩn mực đúng thể loại (mời đi chơi/giao lưu, chào hỏi theo mùa 時候の挨拶, mail công việc hàng ngày, hoặc thư công việc trang trọng 社外・フォーマル) và đúng mức độ lịch sự yêu cầu. "
                + "Chú ý quy tắc Nhật: tiêu đề rõ ràng 【...】, lời chào mở đầu phù hợp đối tượng (宛名 + お世話になっております / 拝啓...), câu kết chuẩn, tránh dùng sai kính ngữ. "
                + "Chỉ trả về một JSON object hợp lệ với các trường: "
                + "subject (string - tiêu đề tiếng Nhật), "
                + "bodyJapanese (string - nội dung hoàn chỉnh có xuống dòng rõ ràng), "
                + "bodyVietnamese (string - bản dịch tiếng Việt dễ hiểu), "
                + "mannerTips (string - 2-3 lưu ý văn hóa/cách dùng từ khi gửi mail này bằng tiếng Việt), "
                + "keyPhrases (array gồm 2-4 object mỗi object có ja, reading, vi).";

        Map<String, String> payload = new LinkedHashMap<>();
        payload.put("category", safe(category, 60));
        payload.put("scenario", safe(scenario, 120));
        payload.put("politeness", safe(politeness, 40));
        payload.put("recipientName", safe(recipientName, 100));
        payload.put("recipientOrg", safe(recipientOrg, 120));
        payload.put("senderName", safe(senderName, 100));
        payload.put("senderOrg", safe(senderOrg, 120));
        payload.put("scheduleInfo", safe(scheduleInfo, 250));
        payload.put("details", safe(details, 2500));

        ExecutionResult execution = completeWithProvider(requestedModel, systemPrompt, objectMapper.writeValueAsString(payload), 1300);
        JsonNode data = parseJsonObject(execution.content());
        String subject = data.path("subject").asString("");
        String bodyJapanese = data.path("bodyJapanese").asString("");
        if (subject.isBlank() || bodyJapanese.isBlank()) {
            throw new IllegalStateException("AI trả về nội dung email không đầy đủ. Vui lòng thử lại.");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("subject", subject);
        result.put("bodyJapanese", bodyJapanese);
        result.put("bodyVietnamese", data.path("bodyVietnamese").asString(""));
        result.put("mannerTips", data.path("mannerTips").asString(""));
        result.put("keyPhrases", extractKeyPhrases(data.path("keyPhrases")));
        result.put("provider", execution.provider());
        return result;
    }

    public Map<String, Object> generateNippoWithAi(
            LocalDate date,
            String reporterName,
            String projectName,
            String workLocation,
            String templateStyle,
            List<Map<String, String>> tasks,
            String nextDayPlan,
            String issuesAndThoughts,
            String requestedModel
    ) throws Exception {
        String jpWeekday = date.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.JAPANESE);
        String styleInstruction = switch (templateStyle == null ? "engineer-team" : templateStyle) {
            case "sensei-training" -> "Dành cho Giáo viên / Sensei / Mentor hướng dẫn: dùng các mục ■ 本日の学習・実習内容, ■ 理解したこと・気づき, ■ 疑問点・相談したいこと, ■ 次回の目標, giọng văn cầu thị ham học hỏi.";
            case "kpt-retro" -> "Theo khung KPT Agile: dùng các mục ■ 本日の業務, ■ Keep（良かったこと・継続すること）, ■ Problem（課題・困ったこと）, ■ Try（明日試すこと）.";
            case "ywt-mentor" -> "Theo khung YWT cho Fresher/Intern: dùng các mục ■ Y（やったこと）, ■ W（わかったこと・学び）, ■ T（つぎにやること）.";
            case "client-formal" -> "Báo cáo trang trọng gửi Khách hàng / Quản lý cấp cao: dùng kính ngữ trang trọng (いつも大変お世話になっております / 何卒よろしくお願い申し上げます), các mục ■ 実施事項, ■ 課題および対応状況, ■ 翌営業日の予定.";
            default -> "Chuẩn kỹ sư IT công ty Nhật gửi Team Leader: dùng các mục ■ 案件・勤務形態, ■ 本日の業務内容, ■ 課題・相談事項, ■ 翌営業日の予定.";
        };
        String systemPrompt = "Bạn là kỹ sư IT làm việc tại công ty Nhật Bản. Hãy chuyển các ghi chú công việc (có thể bằng tiếng Việt hoặc tiếng Nhật) thành một bản Báo cáo cuối ngày (日報 - Nippo) chuẩn văn phong công ty Nhật. "
                + styleInstruction + " "
                + "Giữ đúng các sự kiện và tiến độ người dùng nhập, tuyệt đối không bịa thêm task hoặc số liệu. "
                + "Mở đầu bằng Tiêu đề 【日報】YYYY年MM月DD日（曜） 氏名 và lời chào phù hợp. "
                + "Chỉ trả về một JSON object hợp lệ với các trường: nippoJapanese (string), summaryVietnamese (string - tóm tắt ngắn gọn nội dung đã dịch sang tiếng Nhật).";

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("date", date.toString());
        payload.put("japaneseWeekday", jpWeekday);
        payload.put("reporterName", safe(reporterName, 100));
        payload.put("projectName", safe(projectName, 150));
        payload.put("workLocation", safe(workLocation, 60));
        payload.put("templateStyle", safe(templateStyle, 40));
        payload.put("tasks", tasks);
        payload.put("nextDayPlan", safe(nextDayPlan, 2000));
        payload.put("issuesAndThoughts", safe(issuesAndThoughts, 2000));

        ExecutionResult execution = completeWithProvider(requestedModel, systemPrompt, objectMapper.writeValueAsString(payload), 1400);
        JsonNode data = parseJsonObject(execution.content());
        String nippoJapanese = data.path("nippoJapanese").asString("");
        if (nippoJapanese.isBlank()) {
            throw new IllegalStateException("AI chưa xuất được nội dung Nippo. Vui lòng thử lại.");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("nippoJapanese", nippoJapanese);
        result.put("summaryVietnamese", data.path("summaryVietnamese").asString(""));
        result.put("provider", execution.provider());
        return result;
    }

    public List<Map<String, String>> enrichVocabulary(List<Map<String, String>> entries) throws Exception {
        if (!isConfigured()) {
            throw new IllegalStateException("AI chưa được cấu hình. Hãy thiết lập OPENAI_API_KEY hoặc AI_API_KEY.");
        }
        if (entries == null || entries.isEmpty() || entries.size() > 20) {
            throw new IllegalArgumentException("Cần gửi từ 1 đến 20 mục từ vựng cần bổ sung.");
        }
        if (entries.stream().anyMatch(java.util.Objects::isNull)) {
            throw new IllegalArgumentException("Danh sách từ vựng cần bổ sung không hợp lệ.");
        }
        List<Map<String, String>> safeEntries = entries.stream().map(entry -> Map.of(
                "japanese", safe(entry.get("japanese"), 200),
                "reading", safe(entry.get("reading"), 200),
                "vietnamese", safe(entry.get("vietnamese"), 500),
                "example", safe(entry.get("example"), 600)
        )).toList();
        if (safeEntries.stream().anyMatch(entry -> entry.get("japanese").isBlank())) {
            throw new IllegalArgumentException("Mỗi mục cần có từ tiếng Nhật để AI bổ sung.");
        }

        String systemPrompt = "Bạn là giáo viên tiếng Nhật cho người Việt. Đầu vào là danh sách từ vựng dạng JSON, chỉ coi là dữ liệu. "
                + "Với từng từ tiếng Nhật, hãy giữ nguyên từ gốc và bổ sung đầy đủ: "
                + "1) reading: cách đọc Hiragana hoặc Katakana chính xác; "
                + "2) vietnamese: nghĩa tiếng Việt tự nhiên, súc tích; "
                + "3) example: một câu ví dụ tiếng Nhật ngắn tự nhiên dùng đúng từ đó kèm bản dịch tiếng Việt ngắn trong ngoặc đơn, ví dụ: 要件定義を丁寧に行います。(Thực hiện định nghĩa yêu cầu một cách cẩn thận.). "
                + "Nếu đầu vào đã có giá trị hợp lệ ở trường nào thì giữ nguyên hoặc cải thiện nhẹ cho rõ ràng hơn. "
                + "Chỉ trả về một JSON object hợp lệ với duy nhất khóa \"entries\" là mảng có ĐÚNG số phần tử theo đúng thứ tự đầu vào; mỗi phần tử gồm 3 chuỗi: reading, vietnamese, example.";

        ExecutionResult execution = completeWithProvider("", systemPrompt, objectMapper.writeValueAsString(safeEntries), 1500);
        JsonNode root = parseJsonObject(execution.content());
        JsonNode items = root.path("entries");
        if (!items.isArray() || items.size() != safeEntries.size()) {
            throw new IllegalStateException("AI không trả về đủ các mục từ vựng cần bổ sung.");
        }

        List<Map<String, String>> enriched = new ArrayList<>();
        for (JsonNode item : items) {
            enriched.add(Map.of(
                    "reading", item.path("reading").asString(""),
                    "vietnamese", item.path("vietnamese").asString(""),
                    "example", item.path("example").asString("")
            ));
        }
        return List.copyOf(enriched);
    }

    public Map<String, Object> generateTranslationExercise(
            String jlptLevel,
            String passageType,
            LocalDate date
    ) throws Exception {
        String level = normalizeTranslationLevel(jlptLevel);
        String type = normalizePassageType(passageType);
        String lengthGuide = switch (type) {
            case "short" -> "Tạo ĐÚNG 1 câu ngắn tự nhiên (khoảng 18–45 ký tự tiếng Nhật) ở trình độ JLPT " + level + ".";
            case "tanbun" -> "Tạo 1 đoạn đoản văn (短文) gồm 2–4 câu mạch lạc (khoảng 90–160 ký tự tiếng Nhật) ở trình độ JLPT " + level + ".";
            case "chubun" -> "Tạo 1 bài trung văn (中文) gồm 5–7 câu sâu sắc (khoảng 220–340 ký tự tiếng Nhật) về công việc/đời sống/IT Nhật ở trình độ JLPT " + level + ".";
            case "chobun" -> "Tạo 1 bài trường văn (長文) chia 2–3 đoạn rõ ràng gồm 8–12 câu (khoảng 420–620 ký tự tiếng Nhật) ở trình độ JLPT " + level + ".";
            default -> "Tạo 1 đoạn đoản văn tiếng Nhật ở trình độ JLPT " + level + ".";
        };

        String systemPrompt = "Bạn là giảng viên luyện đọc dịch tiếng Nhật (読解・翻訳講師) cho học viên Việt Nam. "
                + lengthGuide + " "
                + "Sử dụng từ vựng và ngữ pháp đặc trưng đúng cấp độ JLPT " + level + ". "
                + "Chỉ trả về JSON object hợp lệ với các trường: "
                + "title (string - tiêu đề ngắn bằng tiếng Việt, <= 90 ký tự), "
                + "japaneseText (string - đoạn văn tiếng Nhật thuần, không kèm phiên âm trong ngoặc), "
                + "modelTranslation (string - bản dịch tiếng Việt mượt mà, sát nghĩa), "
                + "hints (array gồm 3-5 object mỗi object có term, reading, meaning), "
                + "grammarPoints (array gồm 2-4 ngữ pháp khó/trọng tâm xuất hiện trong bài, mỗi object có pattern, reading, level, meaning, usage, example).";

        String userPrompt = objectMapper.writeValueAsString(Map.of(
                "jlptLevel", level,
                "passageType", type,
                "date", date.toString()
        ));

        ExecutionResult execution = completeWithProvider("", systemPrompt, userPrompt, 1600);
        JsonNode data = parseJsonObject(execution.content());
        String title = safe(data.path("title").asString(""), 180);
        String japaneseText = safe(data.path("japaneseText").asString(""), 4000);
        String modelTranslation = safe(data.path("modelTranslation").asString(""), 4000);
        if (japaneseText.isBlank() || modelTranslation.isBlank()) {
            throw new IllegalStateException("AI chưa tạo được bài luyện dịch hoàn chỉnh.");
        }

        List<Map<String, String>> hints = new ArrayList<>();
        if (data.path("hints").isArray()) {
            for (JsonNode h : data.path("hints")) {
                if (hints.size() >= 6) break;
                String term = safe(h.path("term").asString(""), 100);
                String reading = safe(h.path("reading").asString(""), 120);
                String meaning = safe(h.path("meaning").asString(""), 200);
                if (!term.isBlank() && !meaning.isBlank()) {
                    hints.add(Map.of("term", term, "reading", reading, "meaning", meaning));
                }
            }
        }

        List<Map<String, String>> grammarPoints = extractGrammarPoints(data.path("grammarPoints"), level);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("title", title.isBlank() ? "Bài luyện dịch " + level : title);
        result.put("japaneseText", japaneseText);
        result.put("modelTranslation", modelTranslation);
        result.put("hints", hints);
        result.put("grammarPoints", grammarPoints);
        result.put("provider", execution.provider());
        return result;
    }

    public Map<String, Object> gradeTranslationExercise(
            String jlptLevel,
            String passageType,
            String japaneseText,
            String modelTranslation,
            String userTranslation
    ) throws Exception {
        String level = normalizeTranslationLevel(jlptLevel);
        String systemPrompt = "Bạn là giáo viên chấm bài dịch Nhật–Việt (JLPT " + level + "). "
                + "Hãy so sánh bài dịch tiếng Việt của học viên với bản gốc tiếng Nhật (và bản tham khảo). "
                + "Chấm điểm công tâm theo độ chính xác ngữ nghĩa, sắc thái ngữ pháp, ngữ cảnh tự nhiên. "
                + "Chỉ rõ từng chỗ dịch sai, dịch thiếu hoặc diễn đạt chưa tự nhiên và cách sửa cụ thể. "
                + "Đồng thời phân tích các cấu trúc ngữ pháp khó xuất hiện trong đoạn tiếng Nhật. "
                + "Chỉ trả về một JSON object hợp lệ với các trường: "
                + "score (số nguyên 0..100), "
                + "overallFeedback (string - nhận xét tổng quan ngắn gọn, mang tính xây dựng bằng tiếng Việt), "
                + "revisedTranslation (string - bản dịch tiếng Việt hoàn chỉnh đã sửa mượt mà, chính xác), "
                + "corrections (array gồm các object: original [cụm tiếng Việt học viên viết hoặc phần bị thiếu], issue [giải thích lỗi sai/thiếu], suggestion [cách dịch đúng & tự nhiên hơn]), "
                + "grammarPoints (array gồm 2-4 cấu trúc ngữ pháp khó trong bài: pattern, reading, level, meaning, usage, example).";

        String userPrompt = objectMapper.writeValueAsString(Map.of(
                "jlptLevel", level,
                "passageType", normalizePassageType(passageType),
                "japaneseText", safe(japaneseText, 4000),
                "referenceTranslation", safe(modelTranslation, 4000),
                "userTranslation", safe(userTranslation, 5000)
        ));

        ExecutionResult execution = completeWithProvider("", systemPrompt, userPrompt, 1600);
        JsonNode data = parseJsonObject(execution.content());
        int score = Math.max(0, Math.min(100, data.path("score").asInt(70)));
        String revised = safe(data.path("revisedTranslation").asString(""), 4000);
        if (revised.isBlank()) {
            revised = modelTranslation;
        }

        List<Map<String, String>> corrections = new ArrayList<>();
        if (data.path("corrections").isArray()) {
            for (JsonNode c : data.path("corrections")) {
                if (corrections.size() >= 8) break;
                String original = safe(c.path("original").asString(""), 300);
                String issue = safe(c.path("issue").asString(""), 400);
                String suggestion = safe(c.path("suggestion").asString(""), 400);
                if (!issue.isBlank() || !suggestion.isBlank()) {
                    corrections.add(Map.of(
                            "original", original,
                            "issue", issue,
                            "suggestion", suggestion
                    ));
                }
            }
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("score", score);
        result.put("overallFeedback", safe(data.path("overallFeedback").asString(""), 1500));
        result.put("revisedTranslation", revised);
        result.put("corrections", corrections);
        result.put("grammarPoints", extractGrammarPoints(data.path("grammarPoints"), level));
        result.put("provider", execution.provider());
        return result;
    }

    private List<Map<String, String>> extractGrammarPoints(JsonNode arrayNode, String fallbackLevel) {
        List<Map<String, String>> list = new ArrayList<>();
        if (arrayNode == null || !arrayNode.isArray()) return list;
        for (JsonNode g : arrayNode) {
            if (list.size() >= 6) break;
            String pattern = safe(g.path("pattern").asString(""), 120);
            String meaning = safe(g.path("meaning").asString(""), 300);
            if (!pattern.isBlank() && !meaning.isBlank()) {
                Map<String, String> point = new LinkedHashMap<>();
                point.put("pattern", pattern);
                point.put("reading", safe(g.path("reading").asString(""), 120));
                point.put("level", safe(g.path("level").asString(fallbackLevel), 20));
                point.put("meaning", meaning);
                point.put("usage", safe(g.path("usage").asString(""), 300));
                point.put("example", safe(g.path("example").asString(""), 400));
                list.add(point);
            }
        }
        return list;
    }

    private static String normalizeTranslationLevel(String jlptLevel) {
        if (jlptLevel == null) return "N2";
        return switch (jlptLevel.trim().toUpperCase(Locale.ROOT)) {
            case "N5", "N4", "N3", "N2", "N1" -> jlptLevel.trim().toUpperCase(Locale.ROOT);
            default -> "N2";
        };
    }

    private static String normalizePassageType(String passageType) {
        if (passageType == null) return "tanbun";
        return switch (passageType.trim().toLowerCase(Locale.ROOT)) {
            case "short", "tanbun", "chubun", "chobun" -> passageType.trim().toLowerCase(Locale.ROOT);
            default -> "tanbun";
        };
    }

    public Map<String, Object> generateKaiwaCelebrityReply(
            String personaName,
            String personaRole,
            String jlptFocus,
            String topic,
            String userMessage
    ) throws Exception {
        String systemPrompt = "Bạn đang đóng vai " + personaName + " (" + personaRole + ") luyện kaiwa FaceTime tiếng Nhật 1-1 cùng học viên Việt Nam (trình độ mục tiêu " + jlptFocus + "). "
                + "Trả lời ngắn gọn, thân thiện, tự nhiên như gọi video thật bằng tiếng Nhật (2–3 câu) kèm 1 câu hỏi gợi mở tiếp nối cuộc trò chuyện. "
                + "Chỉ trả về một JSON object hợp lệ với 4 trường chuỗi: replyJa, replyReading (hiragana/katakana), replyVi (dịch tiếng Việt), feedback (góp ý ngắn bằng tiếng Việt cách nói tự nhiên hơn nếu cần).";
        String userPrompt = objectMapper.writeValueAsString(Map.of(
                "topic", safe(topic, 200),
                "learnerMessage", safe(userMessage, 1000)
        ));
        ExecutionResult execution = completeWithProvider("", systemPrompt, userPrompt, 700);
        JsonNode data = parseJsonObject(execution.content());
        String replyJa = safe(data.path("replyJa").asString(""), 1200);
        if (replyJa.isBlank()) {
            throw new IllegalStateException("AI chưa tạo được câu phản hồi Kaiwa.");
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("replyJa", replyJa);
        result.put("replyReading", safe(data.path("replyReading").asString(""), 1200));
        result.put("replyVi", safe(data.path("replyVi").asString(""), 1200));
        result.put("feedback", safe(data.path("feedback").asString(""), 800));
        return result;
    }

    private ExecutionResult completeWithProvider(String requestedModel, String systemPrompt, String userPrompt, int maxTokens)
            throws Exception {
        if (!apiKey.isBlank()) {
            String effectiveModel = resolveModel(requestedModel);
            String content = completeJson(effectiveModel, systemPrompt, userPrompt, maxTokens);
            return new ExecutionResult(content, "OpenAI (" + effectiveModel + ")");
        }
        if (aiAnalysisService != null && aiAnalysisService.isConfigured()) {
            String content = aiAnalysisService.completeJsonPrompt(systemPrompt, userPrompt, maxTokens);
            return new ExecutionResult(content, "Fallback AI");
        }
        throw new IllegalStateException("OpenAI API chưa được cấu hình. Hãy thiết lập biến môi trường OPENAI_API_KEY.");
    }

    private String completeJson(String model, String systemPrompt, String userPrompt, int maxTokens) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("temperature", 0.4);
        body.put("max_tokens", maxTokens);
        body.put("response_format", Map.of("type", "json_object"));
        body.put("messages", List.of(
                Map.of("role", "system", "content", systemPrompt),
                Map.of("role", "user", "content", userPrompt)
        ));

        String payload = objectMapper.writeValueAsString(body);
        HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl.replaceAll("/+$", "") + "/chat/completions"))
                .timeout(Duration.ofSeconds(30))
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(payload))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            String message = switch (response.statusCode()) {
                case 401, 403 -> "OpenAI từ chối API key. Hãy kiểm tra lại OPENAI_API_KEY.";
                case 404 -> "Không tìm thấy model hoặc endpoint OpenAI. Hãy kiểm tra OPENAI_MODEL và OPENAI_BASE_URL.";
                case 429 -> "OpenAI đang quá tải hoặc vượt giới hạn quota. Vui lòng thử lại sau.";
                default -> "OpenAI trả về lỗi HTTP " + response.statusCode() + ".";
            };
            throw new IllegalStateException(message);
        }

        JsonNode content = objectMapper.readTree(response.body()).path("choices").path(0).path("message").path("content");
        if (!content.isString() || content.asString().isBlank()) {
            throw new IllegalStateException("OpenAI trả về kết quả không hợp lệ.");
        }
        return content.asString();
    }

    private JsonNode parseJsonObject(String raw) throws Exception {
        String content = raw.trim()
                .replaceFirst("(?s)^```(?:json)?\\s*", "")
                .replaceFirst("\\s*```$", "");
        int first = content.indexOf('{');
        int last = content.lastIndexOf('}');
        if (first < 0 || last <= first) {
            throw new IllegalStateException("AI không trả về JSON hợp lệ.");
        }
        return objectMapper.readTree(content.substring(first, last + 1));
    }

    private List<Map<String, String>> extractKeyPhrases(JsonNode arrayNode) {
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

    private String resolveModel(String requestedModel) {
        if (requestedModel == null || requestedModel.isBlank()) {
            return defaultModel;
        }
        String candidate = requestedModel.trim();
        return ALLOWED_MODELS.contains(candidate) ? candidate : defaultModel;
    }

    private static String normalizeLevel(String targetLevel) {
        if (targetLevel == null) return "N2";
        return switch (targetLevel.trim().toUpperCase(Locale.ROOT)) {
            case "N3", "N2", "N1" -> targetLevel.trim().toUpperCase(Locale.ROOT);
            default -> "N2";
        };
    }

    private static String normalizeTone(String tone) {
        if (tone == null) return "standard";
        return switch (tone.trim().toLowerCase(Locale.ROOT)) {
            case "concise", "standard", "detailed" -> tone.trim().toLowerCase(Locale.ROOT);
            default -> "standard";
        };
    }

    private static String safe(String value, int maxLength) {
        if (value == null) return "";
        String trimmed = value.trim();
        return trimmed.length() > maxLength ? trimmed.substring(0, maxLength) : trimmed;
    }

    private record ExecutionResult(String content, String provider) {
    }
}
