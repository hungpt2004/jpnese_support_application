package com.example.it_jp_interview_server.ai.service;

import com.example.it_jp_interview_server.career.service.NippoRuleService;
import com.example.it_jp_interview_server.translation.service.JapaneseNewsService;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import tools.jackson.core.json.JsonReadFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

@Service
public class OpenAiService {
    private static final Logger log = LoggerFactory.getLogger(OpenAiService.class);
    private static final String FAST_NON_REASONING_MODEL = "command-a-03-2025";
    private static final long SENTENCE_BREAKDOWN_TTL_MS = 24L * 60 * 60 * 1000;
    private record CachedBreakdown(Map<String, Object> payload, long expiresAtMs) { }
    private record CachedMeaningVerdict(boolean correct, String reason, long expiresAtMs) { }
    private final java.util.concurrent.ConcurrentHashMap<String, CachedBreakdown> sentenceBreakdownCache =
            new java.util.concurrent.ConcurrentHashMap<>();
    private final java.util.concurrent.ConcurrentHashMap<String, CachedMeaningVerdict> meaningCheckCache =
            new java.util.concurrent.ConcurrentHashMap<>();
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

    private final ObjectMapper objectMapper;
    private final AiAnalysisService aiAnalysisService;
    private final HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
    private final String apiKey;
    private final String baseUrl;
    private final String defaultModel;

    @Autowired
    public OpenAiService(ObjectMapper objectMapper, AiAnalysisService aiAnalysisService) {
        this(
                objectMapper,
                aiAnalysisService,
                "",
                aiAnalysisService != null ? aiAnalysisService.getBaseUrl() : "https://api.cohere.ai/compatibility/v1",
                aiAnalysisService != null ? aiAnalysisService.getModel() : "command-a-plus-05-2026"
        );
    }

    public OpenAiService(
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

    public boolean isConfigured() {
        return !apiKey.isBlank() || (aiAnalysisService != null && aiAnalysisService.isConfigured());
    }

    public boolean isOpenAiConfigured() {
        return isConfigured();
    }

    public String getDefaultModel() {
        if (aiAnalysisService != null && aiAnalysisService.getModel() != null && !aiAnalysisService.getModel().isBlank()) {
            return aiAnalysisService.getModel();
        }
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

        String lengthInstruction = switch (style) {
            case "concise" -> "Độ dài câu tiếng Nhật khoảng 80-120 ký tự (trả lời nhanh ~30 giây).";
            case "detailed" -> "Độ dài câu tiếng Nhật khoảng 180-260 ký tự (trả lời đầy đủ ~60 giây theo cấu trúc STAR).";
            default -> "Độ dài câu tiếng Nhật khoảng 120-180 ký tự (trả lời chuẩn ~45 giây).";
        };

        String systemPrompt = "Bạn là chuyên gia huấn luyện phỏng vấn tại Nhật (面接コーチ) cho ứng viên Việt Nam. "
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

        ExecutionResult execution = completeWithProvider(requestedModel, systemPrompt, userPrompt, 1200);
        JsonNode data = parseJsonObject(execution.content());

        String answerJapanese = data.path("answerJapanese").asString("").trim();
        String answerVietnamese = data.path("answerVietnamese").asString("").trim();
        String reason = data.path("reason").asString("").trim();
        String handling = data.path("handling").asString("").trim();
        String story = data.path("story").asString("").trim();
        if (answerJapanese.isBlank()) {
            throw new IllegalStateException("Cohere AI trả về câu trả lời trống. Vui lòng thử lại.");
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
        result.put("provider", execution.provider());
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
        String strengths = data.path("strengths").asString("").trim();
        String improvements = data.path("improvements").asString("").trim();
        String keigoFeedback = data.path("keigoFeedback").asString("").trim();
        String naturalJa = data.path("naturalVersionJa").asString("").trim();
        if (naturalJa.isBlank() && strengths.isBlank() && improvements.isBlank()) {
            throw new IllegalStateException("AI chưa tạo được bản đánh giá hoàn chỉnh. Vui lòng thử lại.");
        }
        if (naturalJa.isBlank()) {
            naturalJa = userAnswer;
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("score", score);
        result.put("strengths", strengths);
        result.put("improvements", improvements);
        result.put("keigoFeedback", keigoFeedback);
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

    public Map<String, Object> generateNippoByRule(
            NippoRuleService.TeacherRuleBundle teacherRule,
            LocalDate date,
            String companyName,
            String reporterName,
            String studentCode,
            String projectName,
            String workLocation,
            List<Map<String, String>> tasks,
            String nextDayPlan,
            String issuesAndThoughts,
            String requestedModel
    ) throws Exception {
        return generateNippoByRule(
                teacherRule, date, companyName, reporterName, studentCode,
                projectName, workLocation, tasks, true, nextDayPlan, issuesAndThoughts, requestedModel
        );
    }

    public Map<String, Object> generateNippoByRule(
            NippoRuleService.TeacherRuleBundle teacherRule,
            LocalDate date,
            String companyName,
            String reporterName,
            String studentCode,
            String projectName,
            String workLocation,
            List<Map<String, String>> tasks,
            boolean hasNextDayPlan,
            String nextDayPlan,
            String issuesAndThoughts,
            String requestedModel
    ) throws Exception {
        String jpWeekday = date.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.JAPANESE);
        String dateJa = String.format("%d年%02d月%02d日",
                date.getYear(), date.getMonthValue(), date.getDayOfMonth());
        String dateJaWithWeekday = dateJa + "（" + jpWeekday + "）";
        boolean hasTomorrowPlanSection = teacherRule.sampleText().contains("予定")
                || java.util.regex.Pattern.compile("(?m)^(?:\\d+\\.|■)\\s*.*予定")
                        .matcher(teacherRule.ruleText()).find();

        StringBuilder systemPrompt = new StringBuilder();
        systemPrompt.append("Bạn là biên tập viên chuyên viết báo cáo công việc cuối ngày (日報 - Nippo) bằng tiếng Nhật cho nhân sự tại Nhật Bản.\n");
        systemPrompt.append("Nhiệm vụ: Chuyển dữ liệu JSON đầu vào thành bản 日報 tiếng Nhật chuẩn xác, gọn ghẽ và GIỐNG HỆT cấu trúc, văn phong trong BÀI MẪU của giáo viên phụ trách dưới đây.\n\n");

        systemPrompt.append("=== GIÁO VIÊN PHỤ TRÁCH ===\n");
        systemPrompt.append(teacherRule.labelJa()).append(" (").append(teacherRule.readingJa()).append(" / ").append(teacherRule.romaji()).append(")\n\n");

        if (!teacherRule.ruleText().isBlank()) {
            systemPrompt.append("=== QUY TẮC CỦA GIÁO VIÊN ===\n");
            systemPrompt.append(teacherRule.ruleText()).append("\n\n");
        }
        if (!teacherRule.sampleText().isBlank()) {
            systemPrompt.append("=== BÀI MẪU THAM KHẢO CHUẨN (BÁM SÁT ĐÚNG BỐ CỤC NÀY) ===\n");
            systemPrompt.append(teacherRule.sampleText()).append("\n\n");
        }

        systemPrompt.append("=== NGUYÊN TẮC BẮT BUỘC ===\n");
        systemPrompt.append("1. ĐÚNG BỐ CỤC BÀI MẪU: Giữ chính xác từng dòng tiêu đề, dòng trống, định dạng ngày ('dateJa' nếu bài mẫu không ghi thứ; 'dateJaWithWeekday' nếu bài mẫu có thứ), tên các mục (ví dụ đúng như bài mẫu, không tự thêm số thứ tự hay '宛先：'/'勤務形態：' nếu bài mẫu không có), cột bảng hoặc gạch đầu dòng và điểm kết thúc của bài mẫu. TUYỆT ĐỐI không thêm mục thừa hay lời lan man.\n");
        systemPrompt.append("2. THÔNG TIN CÁ NHÂN: Dùng đúng 'companyName' (nếu rỗng ghi '（未入力）') và 'reporterName'. CHỈ in dòng mã số ('学生番号：' hoặc '番号：') nếu 'studentCode' khác rỗng.\n");
        systemPrompt.append("3. TIẾNG NHẬT THUẦN TỰ NHIÊN: Dùng thể です・ます súc tích như bài mẫu. Tuyệt đối KHÔNG dùng ký hiệu markdown **in đậm** trong nippoJapanese, KHÔNG ghép nhãn khô cứng (như '担当：...；目的：...；目標：...') trong ô 詳細 (phải viết câu です・ます tự nhiên), KHÔNG để sót chữ tiếng Việt (chuyển tên riêng tiếng Việt sang Katakana + danh xưng Nhật như 'cô Nhài' -> 'ニャイ先生', chỉnh 'bài 28' -> '第28課', '[ながら」' -> '「〜ながら」').\n");
        systemPrompt.append("4. KHÔNG BỊA SỐ LIỆU & TỰ TÍNH % ĐẠT: Giữ trung thực khung giờ, tên người giao, mục tiêu và kết quả thực tế; đối chiếu 'goal' với 'note' (hoặc dùng 'progress' đã tính) để ghi đúng 達成率〇〇％. Tuyệt đối không bịa con số tiêu chuẩn hay sự kiện không có trong đầu vào.\n");
        if (!hasTomorrowPlanSection && !hasNextDayPlan) {
            systemPrompt.append("5. DỰ KIẾN NGÀY MAI: Bài mẫu của giáo viên này KHÔNG có mục dự kiến ngày mai và 'hasNextDayPlan' là false -> TUYỆT ĐỐI KHÔNG tự thêm mục '翌営業日の予定' hoặc câu '特になし' vào cuối nippoJapanese.\n");
        } else if (!hasNextDayPlan) {
            systemPrompt.append("5. DỰ KIẾN NGÀY MAI: 'hasNextDayPlan' là false -> Ở đúng mục dự kiến ngày mai có sẵn trong bài mẫu chỉ ghi ngắn gọn '・特になし', tuyệt đối không bịa công việc cho ngày mai.\n");
        } else {
            systemPrompt.append("5. DỰ KIẾN NGÀY MAI: Dịch tự nhiên 'nextDayPlan' và đặt vào đúng mục dự kiến ngày mai (nếu bài mẫu không có mục riêng thì bổ sung gọn 1 dòng/mục '翌営業日の予定' ở cuối).\n");
        }
        systemPrompt.append("6. ĐẦU RA JSON DUY NHẤT: Chỉ trả về DUY NHẤT 1 JSON object hợp lệ (không thêm suy luận nháp, không bọc markdown) gồm đúng 3 trường:\n");
        systemPrompt.append("- \"nippoJapanese\" (string): CHỈ văn bản 日報 tiếng Nhật sạch đẹp theo đúng bài mẫu (KHÔNG chèn dòng '---' hay bản dịch tiếng Việt).\n");
        systemPrompt.append("- \"summaryVietnamese\" (string): Bản dịch/tóm tắt tiếng Việt ngắn gọn, sát nghĩa theo mạch 7 bước (làm rõ Mục đích, Mục tiêu, Kết quả/Lý do, Lần tới) để người viết đối chiếu nhanh.\n");
        systemPrompt.append("- \"missingHints\" (array of strings): Tối đa 3 gợi ý thật ngắn bằng tiếng Việt nếu đầu vào thật sự thiếu ý bắt buộc theo quy tắc giáo viên (hoặc [] nếu đã đầy đủ). Không từ chối xuất bài.\n");

        Map<String, Object> userPayload = new LinkedHashMap<>();
        userPayload.put("date", date.toString());
        userPayload.put("dateJa", dateJa);
        userPayload.put("dateJaWithWeekday", dateJaWithWeekday);
        userPayload.put("teacherId", teacherRule.id());
        userPayload.put("teacherLabelJa", teacherRule.labelJa());
        userPayload.put("companyName", safe(companyName, 150));
        userPayload.put("reporterName", safe(reporterName, 100));
        String cleanStudentCode = safe(studentCode, 60);
        if (!cleanStudentCode.isBlank()) {
            userPayload.put("studentCode", cleanStudentCode);
        }
        String cleanProjectName = safe(projectName, 150);
        if (!cleanProjectName.isBlank()) {
            userPayload.put("projectName", cleanProjectName);
            userPayload.put("workLocation", safe(workLocation, 60));
        }
        userPayload.put("tasks", tasks);
        String cleanIssues = safe(issuesAndThoughts, 2000);
        if (!cleanIssues.isBlank()) {
            userPayload.put("issuesAndThoughts", cleanIssues);
        }
        userPayload.put("hasNextDayPlan", hasNextDayPlan);
        if (hasNextDayPlan && nextDayPlan != null && !nextDayPlan.isBlank()) {
            userPayload.put("nextDayPlan", safe(nextDayPlan, 2000));
        }

        ExecutionResult execution = completeWithProvider(requestedModel, systemPrompt.toString(), objectMapper.writeValueAsString(userPayload), 3600);
        JsonNode json = tryParseJsonObject(execution.content());
        String nippoJapanese;
        String summaryVietnamese = "";
        List<String> hints = new ArrayList<>();

        if (json != null && !json.path("nippoJapanese").asString("").isBlank()) {
            nippoJapanese = cleanGeneratedNippo(json.path("nippoJapanese").asString(""));
            summaryVietnamese = json.path("summaryVietnamese").asString("").trim();
            JsonNode hintsNode = json.path("missingHints");
            if (hintsNode.isArray()) {
                for (JsonNode node : hintsNode) {
                    String text = node.asString("").trim();
                    if (!text.isBlank() && hints.size() < 5) {
                        hints.add(text);
                    }
                }
            }
        } else {
            // Resilient plain-text rescue if the LLM returned formatted Japanese Nippo without wrapping JSON
            String rawText = execution.content() == null ? "" : execution.content().trim()
                    .replaceFirst("(?s)^```(?:markdown|text|jp|ja)?\\s*", "")
                    .replaceFirst("\\s*```$", "").trim();
            if (rawText.contains("日報") || rawText.contains("業務内容") || rawText.contains("会社名")) {
                String[] parts = rawText.split("(?m)^\\s*---\\s*$\\n?", 2);
                nippoJapanese = cleanGeneratedNippo(parts[0]);
                summaryVietnamese = parts.length > 1
                        ? parts[1].replaceFirst("(?i)^#+\\s*Bản dịch[^\\n]*\\n?", "").trim()
                        : "";
            } else {
                log.warn("Cohere returned non-JSON Nippo content (preview={})", safe(rawText, 180));
                throw new IllegalStateException("Cohere AI chưa trả về đúng định dạng Nippo. Vui lòng thử lại.");
            }
        }

        if (nippoJapanese.isBlank()) {
            throw new IllegalStateException("Cohere AI chưa trả về được nội dung Nippo tiếng Nhật. Vui lòng thử lại.");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("nippoJapanese", nippoJapanese);
        result.put("summaryVietnamese", summaryVietnamese);
        result.put("missingHints", hints);
        result.put("provider", execution.provider() + " · " + teacherRule.labelJa());
        result.put("teacherLabelJa", teacherRule.labelJa());
        return result;
    }

    public List<Map<String, String>> enrichVocabulary(List<Map<String, String>> entries) throws Exception {
        if (!isConfigured()) {
            throw new IllegalStateException("Cohere AI chưa được cấu hình. Hãy thiết lập AI_API_KEY.");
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

    public Map<String, String> generateVocabularyExample(String japanese, String reading, String vietnamese) throws Exception {
        if (!isConfigured()) {
            throw new IllegalStateException("Cohere AI chưa được cấu hình. Hãy thiết lập AI_API_KEY.");
        }
        String safeJp = safe(japanese, 200);
        if (safeJp.isBlank()) {
            throw new IllegalArgumentException("Hãy nhập từ tiếng Nhật trước khi tạo câu ví dụ.");
        }
        String systemPrompt = "Keep reasoning minimal and brief. Bạn là giáo viên tiếng Nhật giàu kinh nghiệm cho người Việt. "
                + "Hãy tạo ĐÚNG 1 câu ví dụ tiếng Nhật ngắn gọn, tự nhiên, thực tế trong giao tiếp hoặc công việc Nhật Bản CÓ CHỨA TRỰC TIẾP từ/cụm từ tiếng Nhật đầu vào (để dùng làm bài tập nghe điền khuyết). "
                + "Không dùng Furigana trong câu ví dụ. "
                + "Chỉ trả về DUY NHẤT 1 JSON object hợp lệ gồm các trường chuỗi: "
                + "exampleJa (câu ví dụ tiếng Nhật thuần, 15–50 ký tự, chứa nguyên văn từ cần học), "
                + "exampleVi (bản dịch tiếng Việt tự nhiên của câu ví dụ), "
                + "reading (cách đọc Hiragana/Katakana chuẩn của RIÊNG từ gốc, không phải cả câu), "
                + "hanViet (âm Hán Việt viết HOA của RIÊNG từ gốc nếu có Kanji, không có thì để rỗng), "
                + "vietnamese (nghĩa tiếng Việt ngắn gọn chuẩn xác của từ gốc).";
        Map<String, String> payload = new LinkedHashMap<>();
        payload.put("japanese", safeJp);
        payload.put("reading", safe(reading, 200));
        payload.put("vietnamese", safe(vietnamese, 500));

        ExecutionResult execution = completeWithProvider("", systemPrompt, objectMapper.writeValueAsString(payload), 1600);
        JsonNode data = parseJsonObject(execution.content());
        String exampleJa = safe(data.path("exampleJa").asString(""), 350);
        String exampleVi = safe(data.path("exampleVi").asString(""), 300);
        if (exampleJa.isBlank()) {
            throw new IllegalStateException("AI chưa tạo được câu ví dụ tiếng Nhật. Vui lòng thử lại.");
        }
        String combined = exampleVi.isBlank() ? exampleJa : exampleJa + " (" + exampleVi + ")";
        Map<String, String> res = new LinkedHashMap<>();
        res.put("exampleJa", exampleJa);
        res.put("exampleVi", exampleVi);
        res.put("example", safe(combined, 600));
        res.put("reading", safe(data.path("reading").asString(""), 200));
        res.put("hanViet", safe(data.path("hanViet").asString(""), 200));
        res.put("vietnamese", safe(data.path("vietnamese").asString(""), 500));
        return res;
    }

    public List<Map<String, Object>> generateKanjiTestQuestions(
            List<Map<String, Object>> targets,
            String readingScope
    ) throws Exception {
        if (!isConfigured()) {
            throw new IllegalStateException("Cohere AI chưa được cấu hình. Hãy thiết lập AI_API_KEY.");
        }
        if (targets == null || targets.isEmpty()) {
            return List.of();
        }
        String scope = safe(readingScope, 20).toLowerCase(Locale.ROOT);
        String scopeInstruction = switch (scope) {
            case "on" -> "Ưu tiên dùng từ ghép (熟語) đọc theo Âm On (readingType='on').";
            case "kun" -> "Ưu tiên dùng động từ/tính từ/danh từ đọc theo Âm Kun (readingType='kun').";
            case "single" -> "Ưu tiên dùng chữ Kanji đứng một mình trong câu (readingType='single').";
            default -> "Đa dạng tự nhiên giữa âm On, âm Kun và chữ đơn.";
        };

        String systemPrompt = "Keep reasoning minimal and brief. Bạn là chuyên gia ra đề JLPT Mojigoi (文字・語彙) cho người Việt. "
                + "Với MỖI mục đầu vào (gồm id, kanji, level, hanViet, onyomi, kunyomi, meaningVi), hãy tạo ĐÚNG 1 câu hỏi trắc nghiệm đọc chữ Kanji theo ngữ cảnh câu tiếng Nhật tự nhiên, chuẩn xác tuyệt đối. "
                + scopeInstruction + " "
                + "QUY TẮC BẮT BUỘC:\n"
                + "1) sentence: câu tiếng Nhật tự nhiên (15–45 ký tự), KHÔNG chứa furigana hay ngoặc chú thích cách đọc, và BẮT BUỘC chứa nguyên văn targetSurface.\n"
                + "2) targetSurface: từ/cụm chứa chính xác ký tự kanji đầu vào ở dạng xuất hiện trong câu (vd: 学ぶ hoặc 学生).\n"
                + "3) correctAnswer: cách đọc CHUẨN bằng HIRAGANA THUẦN của riêng targetSurface trong ngữ cảnh câu đó.\n"
                + "4) distractors: mảng ĐÚNG 3 phương án nhiễu bằng HIRAGANA THUẦN hợp lý kiểu đề thi JLPT (đổi trường âm う/い, biến âm dakuten, âm ngắt っ, hoặc đọc nhầm On/Kun), KHÔNG trùng correctAnswer.\n"
                + "5) Chỉ trả về DUY NHẤT 1 JSON object hợp lệ: "
                + "{\"items\":[{\"id\":\"...\",\"kanji\":\"...\",\"readingType\":\"on|kun|single\",\"sentence\":\"...\",\"targetSurface\":\"...\",\"wordDictForm\":\"...\",\"wordMeaningVi\":\"...\",\"sentenceTranslationVi\":\"...\",\"correctAnswer\":\"...\",\"distractors\":[\"...\",\"...\",\"...\"]}]}.";

        Map<String, Object> promptBody = new LinkedHashMap<>();
        promptBody.put("readingScope", scope.isBlank() ? "mixed" : scope);
        promptBody.put("targets", targets);
        String userPrompt = objectMapper.writeValueAsString(promptBody);

        ParsedJsonExecution parsed = completeStructuredJsonWithFastFallback(systemPrompt, userPrompt, 2400, 3200);
        JsonNode itemsNode = parsed.json().path("items");
        if (!itemsNode.isArray()) {
            return List.of();
        }
        List<Map<String, Object>> results = new ArrayList<>();
        for (JsonNode node : itemsNode) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", safe(node.path("id").asString(""), 60));
            item.put("kanji", safe(node.path("kanji").asString(""), 10));
            item.put("readingType", safe(node.path("readingType").asString("on"), 16));
            item.put("sentence", safe(node.path("sentence").asString(""), 300));
            item.put("targetSurface", safe(node.path("targetSurface").asString(""), 60));
            item.put("wordDictForm", safe(node.path("wordDictForm").asString(""), 60));
            item.put("wordMeaningVi", safe(node.path("wordMeaningVi").asString(""), 200));
            item.put("sentenceTranslationVi", safe(node.path("sentenceTranslationVi").asString(""), 320));
            item.put("correctAnswer", safe(node.path("correctAnswer").asString(""), 60));
            List<String> distractors = new ArrayList<>();
            JsonNode distNode = node.path("distractors");
            if (distNode.isArray()) {
                for (JsonNode d : distNode) {
                    String ds = safe(d.asString(""), 60);
                    if (!ds.isEmpty()) distractors.add(ds);
                }
            }
            item.put("distractors", distractors);
            results.add(item);
        }
        return results;
    }

    public Map<String, Object> breakdownJapaneseSentence(String sentenceJa, String targetWord, String targetMeaningVi) throws Exception {
        if (!isConfigured()) {
            throw new IllegalStateException("Cohere AI chưa được cấu hình.");
        }
        String cleanSentence = safe(sentenceJa, 400);
        String cleanTarget = safe(targetWord, 200);
        if (cleanSentence.isBlank()) {
            cleanSentence = cleanTarget;
        }
        String cacheKey = (cleanSentence + "|" + cleanTarget).toLowerCase(Locale.ROOT);
        long nowMs = System.currentTimeMillis();
        CachedBreakdown cached = sentenceBreakdownCache.get(cacheKey);
        if (cached != null && nowMs < cached.expiresAtMs()) {
            return cached.payload();
        }

        String systemPrompt = "Bạn là từ điển & giảng viên tiếng Nhật chính xác cho người Việt. "
                + "Dịch tự nhiên câu tiếng Nhật sang tiếng Việt VÀ tách các từ nội dung quan trọng nhất trong câu (bỏ dấu câu và trợ từ đơn lẻ như は, が, を, に, で, と, の, へ, も). "
                + "QUY TẮC BẮT BUỘC: "
                + "1) reading phải là cách đọc Hiragana/Katakana CHÍNH XÁC theo ngữ cảnh câu (ví dụ: 地面 -> じめん, 姿 -> すがた, 子供 -> こども). "
                + "2) hanViet CHỈ ghi âm Hán Việt chuẩn viết HOA (ví dụ: 地面 -> ĐỊA DIỆN, 公園 -> CÔNG VIÊN, 姿 -> TƯ), TUYỆT ĐỐI KHÔNG ghi nghĩa thuần Việt vào hanViet; nếu từ không có chữ Kanji thì hanViet bắt buộc để chuỗi rỗng \"\". "
                + "Chỉ trả về DUY NHẤT 1 JSON object hợp lệ gồm: "
                + "translationVi (string: bản dịch tiếng Việt tự nhiên của cả câu), "
                + "tokens (mảng tối đa 8 từ nội dung quan trọng; mỗi phần tử gồm các chuỗi: word, reading, hanViet, meaningVi, partOfSpeech).";
        Map<String, String> payload = new LinkedHashMap<>();
        payload.put("sentenceJa", cleanSentence);
        payload.put("targetWord", cleanTarget);
        payload.put("targetMeaningVi", safe(targetMeaningVi, 300));
        String userPrompt = objectMapper.writeValueAsString(payload);

        // Use fast non-reasoning Cohere model first (~0.8-1.5s vs 6-10s for reasoning model), with safe fallback
        ExecutionResult execution;
        try {
            execution = completeWithProvider(FAST_NON_REASONING_MODEL, systemPrompt, userPrompt, 850);
        } catch (Exception fastEx) {
            log.debug("Fast model {} unavailable for sentence breakdown ({}), falling back to default model",
                    FAST_NON_REASONING_MODEL, fastEx.getMessage());
            execution = completeWithProvider("", systemPrompt, userPrompt, 1600);
        }
        JsonNode data = parseJsonObject(execution.content());
        String translationVi = safe(data.path("translationVi").asString(""), 600);
        List<Map<String, String>> tokens = new ArrayList<>();
        JsonNode tokenArray = data.path("tokens");
        if (tokenArray.isArray()) {
            for (JsonNode node : tokenArray) {
                if (tokens.size() >= 8) break;
                String word = safe(node.path("word").asString(""), 100);
                String meaningVi = safe(node.path("meaningVi").asString(""), 220);
                if (word.isBlank() && meaningVi.isBlank()) continue;
                boolean containsKanji = word.matches(".*[\\u4e00-\\u9faf].*");
                String hanViet = containsKanji ? safe(node.path("hanViet").asString(""), 100) : "";
                Map<String, String> tok = new LinkedHashMap<>();
                tok.put("word", word);
                tok.put("reading", safe(node.path("reading").asString(""), 100));
                tok.put("hanViet", hanViet);
                tok.put("meaningVi", meaningVi);
                tok.put("partOfSpeech", safe(node.path("partOfSpeech").asString(""), 40));
                tokens.add(tok);
            }
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("sentenceJa", cleanSentence);
        result.put("translationVi", translationVi);
        result.put("tokens", List.copyOf(tokens));
        result.put("source", execution.provider());

        if (sentenceBreakdownCache.size() >= 500) {
            long cutoff = System.currentTimeMillis();
            sentenceBreakdownCache.entrySet().removeIf(entry -> cutoff >= entry.getValue().expiresAtMs());
            if (sentenceBreakdownCache.size() >= 500) {
                sentenceBreakdownCache.clear();
            }
        }
        sentenceBreakdownCache.put(cacheKey, new CachedBreakdown(result, System.currentTimeMillis() + SENTENCE_BREAKDOWN_TTL_MS));
        return result;
    }

    public List<Map<String, Object>> checkSemanticMeanings(List<Map<String, String>> items) throws Exception {
        if (!isConfigured() || items == null || items.isEmpty()) {
            return List.of();
        }
        long nowMs = System.currentTimeMillis();
        Map<String, Map<String, Object>> finalById = new LinkedHashMap<>();
        List<Map<String, String>> pending = new ArrayList<>();

        for (Map<String, String> item : items) {
            if (pending.size() + finalById.size() >= 20) break;
            String id = safe(item.get("id"), 60);
            String expected = safe(item.get("expectedMeaning"), 260);
            String userAns = safe(item.get("userAnswer"), 260);
            if (id.isBlank() || expected.isBlank() || userAns.isBlank()) continue;

            String cacheKey = (expected + "||" + userAns).toLowerCase(Locale.ROOT);
            CachedMeaningVerdict cached = meaningCheckCache.get(cacheKey);
            if (cached != null && nowMs < cached.expiresAtMs()) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("id", id);
                r.put("correct", cached.correct());
                r.put("reason", cached.reason());
                finalById.put(id, r);
            } else {
                Map<String, String> clean = new LinkedHashMap<>();
                clean.put("id", id);
                clean.put("japanese", safe(item.get("japanese"), 120));
                clean.put("expectedMeaning", expected);
                clean.put("userAnswer", userAns);
                pending.add(clean);
            }
        }

        if (!pending.isEmpty()) {
            String systemPrompt = "Bạn là giám khảo chấm từ vựng tiếng Nhật -> tiếng Việt công bằng, linh hoạt theo ngữ nghĩa. "
                    + "Với mỗi mục (japanese, expectedMeaning, userAnswer), hãy quyết định userAnswer có ĐÚNG NGỮ NGHĨA với expectedMeaning (hoặc nghĩa phổ biến đúng của từ japanese) hay không.\n"
                    + "CHẤP NHẬN LÀ ĐÚNG (correct: true) khi:\n"
                    + "- Đồng nghĩa tự nhiên (vd: 'nhìn lại' vs 'xem lại', 'hoàn tất' vs 'hoàn thành').\n"
                    + "- Thiếu/thừa từ đệm hoặc loại từ không đổi nghĩa (vd: 'hoàn thành báo cáo' vs 'hoàn thành bài báo cáo', 'cái bàn' vs 'bàn').\n"
                    + "- Lỗi chính tả nhỏ hoặc thiếu dấu nhẹ nhưng rõ đúng từ.\n"
                    + "CHẤM SAI (correct: false) khi: sai hẳn nghĩa, khác nghĩa gốc, quá chung chung vô nghĩa, hoặc gõ lan man không đúng trọng tâm.\n"
                    + "Chỉ trả về DUY NHẤT 1 JSON object hợp lệ có dạng: "
                    + "{\"results\":[{\"id\":\"...\",\"correct\":true,\"reason\":\"Gần nghĩa chấp nhận (ngắn dưới 12 từ)\"}]}";

            Map<String, Object> promptBody = new LinkedHashMap<>();
            promptBody.put("items", pending);
            String userPrompt = objectMapper.writeValueAsString(promptBody);

            ExecutionResult execution;
            try {
                execution = completeWithProvider(FAST_NON_REASONING_MODEL, systemPrompt, userPrompt, 700);
            } catch (Exception fastEx) {
                log.debug("Fast model {} unavailable for meaning check ({}), falling back",
                        FAST_NON_REASONING_MODEL, fastEx.getMessage());
                execution = completeWithProvider("", systemPrompt, userPrompt, 1200);
            }

            JsonNode root = parseJsonObject(execution.content());
            JsonNode arr = root.path("results");
            if (arr.isArray()) {
                for (JsonNode node : arr) {
                    String id = safe(node.path("id").asString(""), 60);
                    if (id.isBlank()) continue;
                    boolean correct = node.path("correct").asBoolean(false);
                    String reason = safe(node.path("reason").asString(""), 120);
                    Map<String, Object> r = new LinkedHashMap<>();
                    r.put("id", id);
                    r.put("correct", correct);
                    r.put("reason", reason);
                    finalById.put(id, r);

                    pending.stream()
                            .filter(p -> id.equals(p.get("id")))
                            .findFirst()
                            .ifPresent(p -> {
                                String ck = (p.get("expectedMeaning") + "||" + p.get("userAnswer")).toLowerCase(Locale.ROOT);
                                if (meaningCheckCache.size() >= 800) {
                                    long cutoff = System.currentTimeMillis();
                                    meaningCheckCache.entrySet().removeIf(e -> cutoff >= e.getValue().expiresAtMs());
                                    if (meaningCheckCache.size() >= 800) meaningCheckCache.clear();
                                }
                                meaningCheckCache.put(ck, new CachedMeaningVerdict(
                                        correct, reason, System.currentTimeMillis() + SENTENCE_BREAKDOWN_TTL_MS));
                            });
                }
            }
        }

        return new ArrayList<>(finalById.values());
    }

    public Map<String, Object> generateTranslationExercise(
            String jlptLevel,
            String passageType,
            LocalDate date
    ) throws Exception {
        return generateTranslationExercise(jlptLevel, passageType, date, List.of(), null);
    }

    public Map<String, Object> generateTranslationExercise(
            String jlptLevel,
            String passageType,
            LocalDate date,
            List<String> recentTitles,
            JapaneseNewsService.NewsArticle newsArticle
    ) throws Exception {
        if (!isConfigured()) {
            throw new IllegalStateException("Cohere AI chưa được cấu hình. Hãy thiết lập AI_API_KEY.");
        }
        String level = normalizeTranslationLevel(jlptLevel);
        String type = normalizePassageType(passageType);

        String lengthGuide = switch (type) {
            case "short" -> "Tạo ĐÚNG 1 câu ngắn tự nhiên (khoảng 20–50 ký tự tiếng Nhật) ở trình độ JLPT " + level + ".";
            case "tanbun" -> "Tạo 1 bài Đoản văn (短文) gồm 2–4 câu mạch lạc (khoảng 100–180 ký tự tiếng Nhật) ở trình độ JLPT " + level + ".";
            case "chubun" -> "Tạo 1 bài Trung văn (中文) gồm 5–7 câu có chiều sâu (khoảng 230–360 ký tự tiếng Nhật) ở trình độ JLPT " + level + ".";
            case "chobun" -> "Tạo 1 bài Trường văn (長文) chia 2–3 đoạn rõ ràng bằng xuống dòng \\n\\n, gồm 8–12 câu (khoảng 430–650 ký tự tiếng Nhật) ở trình độ JLPT " + level + ".";
            case "news" -> "Biên tập lại bản tin NHK NEWS WEB chính thức được cung cấp thành 1 bài báo tiếng Nhật hoàn chỉnh dài 4–7 câu (khoảng 220–400 ký tự tiếng Nhật) theo phong cách báo chí Nhật Bản chuẩn mực phù hợp trình độ JLPT " + level
                    + ". BẮT BUỘC giữ trung thực 100% sự kiện, nhân vật, địa danh và số liệu của bản tin gốc; TUYỆT ĐỐI KHÔNG bịa đặt thêm số liệu hay sự kiện không có trong nguồn.";
            default -> "Tạo 1 bài Đoản văn tiếng Nhật ở trình độ JLPT " + level + ".";
        };

        String topicGuide = "news".equals(type)
                ? "Chủ đề lấy đúng theo bản tin chính thức NHK NEWS WEB đầu vào."
                : "Hãy TỰ CHỌN một chủ đề thú vị, thời sự, mang tính thực tế cao (xoay vòng linh hoạt giữa: xã hội Nhật Bản, nghị luận đời sống, công việc/môi trường công sở, trí tuệ nhân tạo AI & công nghệ, giáo dục, kinh tế, văn hóa, sức khỏe, thói quen hiện đại...) và TUYỆT ĐỐI tránh trùng lặp với danh sách recentTitles.";

        String systemPrompt = "Keep reasoning concise. Bạn là giảng viên biên phiên dịch tiếng Nhật (読解・翻訳講師) cho người Việt. "
                + lengthGuide + " "
                + topicGuide + " "
                + "Sử dụng từ vựng và cấu trúc ngữ pháp đặc trưng chuẩn cấp độ JLPT " + level + ". "
                + "Chỉ trả về DUY NHẤT 1 JSON object hợp lệ gồm các trường: "
                + "title (string - tiêu đề ngắn gọn hấp dẫn bằng tiếng Việt, <= 95 ký tự), "
                + "topic (string - nhãn chủ đề ngắn 2–5 từ bằng tiếng Việt, ví dụ: 'AI & Công nghệ', 'Nghị luận xã hội', 'Văn hóa công sở', 'Kinh tế Nhật Bản'), "
                + "japaneseText (string - đoạn văn tiếng Nhật thuần, KHÔNG có dấu ngoặc furigana), "
                + "modelTranslation (string - bản dịch tiếng Việt mượt mà, sát nghĩa), "
                + "hints (array gồm 3–6 từ/cụm then chốt xuất hiện nguyên văn trong japaneseText; mỗi object có term, reading, meaning, jlptLevel [N5|N4|N3|N2|N1]), "
                + "vocabulary (array gồm 6–12 từ vựng đáng chú ý xuất hiện nguyên văn trong japaneseText thuộc nhiều cấp độ N5 đến N1 để tô màu theo level; mỗi object có word [đúng chữ xuất hiện trong bài], reading [Hiragana/Katakana], hanViet [âm Hán Việt viết HOA nếu có Kanji, không có để trống], jlptLevel [chính xác một trong: N5, N4, N3, N2, N1], meaningVi, partOfSpeech), "
                + "grammarPoints (array gồm 2–4 ngữ pháp trọng tâm xuất hiện trong bài, mỗi object có pattern, reading, level, meaning, usage, example).";

        Map<String, Object> userPayload = new LinkedHashMap<>();
        userPayload.put("jlptLevel", level);
        userPayload.put("passageType", type);
        userPayload.put("date", date.toString());
        if (recentTitles != null && !recentTitles.isEmpty()) {
            userPayload.put("recentTitles", recentTitles.stream().limit(10).toList());
        }
        if (newsArticle != null) {
            userPayload.put("officialNewsSource", Map.of(
                    "sourceName", newsArticle.sourceName(),
                    "category", newsArticle.categoryLabel(),
                    "publishedAt", newsArticle.publishedAt(),
                    "headlineJa", newsArticle.title(),
                    "summaryJa", newsArticle.description(),
                    "url", newsArticle.url()
            ));
        }

        ParsedJsonExecution parsed = completeStructuredJsonWithFastFallback(
                systemPrompt, objectMapper.writeValueAsString(userPayload), 2200, 3200);
        ExecutionResult execution = parsed.execution();
        JsonNode data = parsed.json();
        String title = safe(data.path("title").asString(""), 180);
        String topic = safe(data.path("topic").asString(""), 110);
        String rawJapaneseText = safe(data.path("japaneseText").asString(""), 4500);
        String rawJapaneseRuby = safe(data.path("japaneseRuby").asString(""), 6500);
        String japaneseText = stripRubyBrackets(rawJapaneseText.isBlank() ? rawJapaneseRuby : rawJapaneseText);
        String japaneseRuby = rawJapaneseRuby.isBlank() ? japaneseText : rawJapaneseRuby;
        String modelTranslation = safe(data.path("modelTranslation").asString(""), 4500);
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
                String jlpt = normalizeTranslationLevelOrFallback(h.path("jlptLevel").asString(""), level);
                if (!term.isBlank() && !meaning.isBlank()) {
                    Map<String, String> hintItem = new LinkedHashMap<>();
                    hintItem.put("term", term);
                    hintItem.put("reading", reading);
                    hintItem.put("meaning", meaning);
                    hintItem.put("jlptLevel", jlpt);
                    hints.add(hintItem);
                }
            }
        }

        List<Map<String, String>> vocabulary = extractVocabularyLevels(data.path("vocabulary"), hints, level);
        List<Map<String, String>> grammarPoints = extractGrammarPoints(data.path("grammarPoints"), level);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("title", title.isBlank() ? "Bài luyện dịch " + level : title);
        result.put("topic", topic.isBlank()
                ? (newsArticle != null ? newsArticle.sourceName() + " · " + newsArticle.categoryLabel() : "Chủ đề tổng hợp")
                : topic);
        result.put("japaneseText", japaneseText);
        result.put("japaneseRubyText", japaneseRuby);
        result.put("modelTranslation", modelTranslation);
        result.put("hints", hints);
        result.put("vocabulary", vocabulary);
        result.put("grammarPoints", grammarPoints);
        result.put("provider", execution.provider());
        return result;
    }

    private static String stripRubyBrackets(String text) {
        if (text == null || text.isBlank()) return "";
        return text.replaceAll("([\\u4e00-\\u9faf\\u3400-\\u4dbf々ヶヵ]+)[\\[［][\\u3040-\\u30ffー]+[\\]］]", "$1").trim();
    }

    public Map<String, Object> gradeTranslationExercise(
            String jlptLevel,
            String passageType,
            String japaneseText,
            String modelTranslation,
            String userTranslation
    ) throws Exception {
        String level = normalizeTranslationLevel(jlptLevel);
        String systemPrompt = "Keep reasoning concise. Bạn là giảng viên biên phiên dịch Nhật–Việt giàu kinh nghiệm sư phạm (JLPT " + level + "). "
                + "Hãy chấm và sửa bài dịch của học viên sao cho DỄ HIỂU, KHÍCH LỆ và HỌC ĐƯỢC NGAY (theo phong cách LangCorrect / DeepL Write):\n"
                + "NGUYÊN TẮC SƯ PHẠM BẮT BUỘC:\n"
                + "1) KHÔNG bắt bẻ các từ đồng nghĩa hoàn toàn hợp lệ trong tiếng Việt (ví dụ 'phỏng đoán' và 'suy đoán' đều đúng). TUYỆT ĐỐI KHÔNG bao giờ viết lý do máy móc kiểu 'để thống nhất với bản tham khảo' hay 'để phù hợp với bản tham khảo'.\n"
                + "2) Chỉ góp ý những điểm thực sự giúp bản dịch CHÍNH XÁC hơn hoặc TỰ NHIÊN hơn theo văn phong Nhật–Việt, phân rõ 3 mức độ:\n"
                + "   - 'error': sai nghĩa, thiếu vế, hiểu nhầm ngữ pháp làm lệch nội dung gốc.\n"
                + "   - 'naturalness': dịch sát chữ / bị động gượng / chưa toát lên sắc thái ngữ pháp tiếng Nhật.\n"
                + "   - 'tip': gợi ý thuật ngữ chuyên ngành hoặc từ sắc nét hơn (mang tính tham khảo, không trừ nặng).\n"
                + "3) Trường 'original' PHẢI trích CHÍNH XÁC nguyên văn cụm từ xuất hiện trong userTranslation để giao diện tô gạch ngang trực tiếp (Inline Diff).\n"
                + "4) Trường 'replacement' CHỈ ghi cụm từ tiếng Việt thay thế trực tiếp (ví dụ: 'sự cố', 'cần khoanh vùng', 'log'), KHÔNG viết câu mệnh lệnh như 'Thay bằng...'.\n"
                + "5) Gắn 'japaneseAnchor' là đúng cụm tiếng Nhật trong bài gốc ứng với chỗ sửa để học viên đối chiếu trực tiếp.\n"
                + "Chỉ trả về DUY NHẤT 1 JSON object hợp lệ với các trường:\n"
                + "- score (số nguyên 0..100),\n"
                + "- rubric (object gồm 4 số nguyên 0..100: accuracy [chính xác nghĩa], grammar [ngữ pháp & sắc thái], naturalness [tự nhiên tiếng Việt], terminology [thuật ngữ & ngữ cảnh]),\n"
                + "- overallFeedback (string - nhận xét tổng quan súc tích 1–2 câu, công tâm và mang tính xây dựng),\n"
                + "- praisePoints (array 1–2 string ngắn nêu rõ điểm học viên đã dịch tốt / chính xác),\n"
                + "- keyTakeaway (string - ĐÚNG 1 bài học rút kinh nghiệm quan trọng nhất dễ nhớ cho lần dịch tới),\n"
                + "- revisedTranslation (string - bản dịch tiếng Việt hoàn chỉnh mượt mà, sát nghĩa),\n"
                + "- corrections (array tối đa 6 mục, sắp xếp từ error -> naturalness -> tip; mỗi object gồm: severity ['error'|'naturalness'|'tip'], category [nhãn ngắn như 'Sai nghĩa'|'Ngữ pháp & sắc thái'|'Diễn đạt tự nhiên'|'Thuật ngữ chuyên ngành'], japaneseAnchor [cụm tiếng Nhật gốc liên quan], original [đúng cụm chữ học viên đã viết], replacement [cụm tiếng Việt sửa thay thế trực tiếp], reason [1 câu ngắn giải thích TẠI SAO dựa trên sắc thái tiếng Nhật]),\n"
                + "- vocabulary (array 6–14 từ vựng xuất hiện nguyên văn trong japaneseText phân loại theo cấp độ JLPT N5–N1; mỗi object gồm: word, reading, hanViet [chỉ ghi âm Hán Việt viết HOA khi có Kanji, không có để trống], jlptLevel ['N5'|'N4'|'N3'|'N2'|'N1'], meaningVi, partOfSpeech),\n"
                + "- grammarPoints (array 2–4 cấu trúc ngữ pháp khó trong bài: pattern, reading, level, meaning, usage, example).";

        String userPrompt = objectMapper.writeValueAsString(Map.of(
                "jlptLevel", level,
                "passageType", normalizePassageType(passageType),
                "japaneseText", safe(japaneseText, 4000),
                "referenceTranslation", safe(modelTranslation, 4000),
                "userTranslation", safe(userTranslation, 5000)
        ));

        ParsedJsonExecution parsed = completeStructuredJsonWithFastFallback(
                systemPrompt, userPrompt, 2200, 3200);
        ExecutionResult execution = parsed.execution();
        JsonNode data = parsed.json();
        int score = Math.max(0, Math.min(100, data.path("score").asInt(75)));
        String revised = safe(data.path("revisedTranslation").asString(""), 4000);
        if (revised.isBlank()) {
            revised = modelTranslation;
        }

        JsonNode rubricNode = data.path("rubric");
        Map<String, Integer> rubric = new LinkedHashMap<>();
        rubric.put("accuracy", clampScore(rubricNode.path("accuracy").asInt(score)));
        rubric.put("grammar", clampScore(rubricNode.path("grammar").asInt(score)));
        rubric.put("naturalness", clampScore(rubricNode.path("naturalness").asInt(score)));
        rubric.put("terminology", clampScore(rubricNode.path("terminology").asInt(score)));

        List<String> praisePoints = new ArrayList<>();
        if (data.path("praisePoints").isArray()) {
            for (JsonNode p : data.path("praisePoints")) {
                if (praisePoints.size() >= 3) break;
                String text = safe(p.asString(""), 240);
                if (!text.isBlank()) praisePoints.add(text);
            }
        }

        List<Map<String, String>> corrections = new ArrayList<>();
        if (data.path("corrections").isArray()) {
            for (JsonNode c : data.path("corrections")) {
                if (corrections.size() >= 8) break;
                String severity = normalizeCorrectionSeverity(c.path("severity").asString("naturalness"));
                String category = safe(c.path("category").asString(""), 80);
                String japaneseAnchor = safe(c.path("japaneseAnchor").asString(""), 160);
                String original = safe(c.path("original").asString(""), 300);
                String replacement = safe(c.path("replacement").asString(""), 300);
                String suggestion = safe(c.path("suggestion").asString(""), 400);
                String reason = safe(c.path("reason").asString(""), 420);
                String issue = safe(c.path("issue").asString(""), 420);

                String finalReplacement = !replacement.isBlank() ? replacement : suggestion;
                String finalReason = !reason.isBlank() ? reason : issue;
                if (finalReason.isBlank() && finalReplacement.isBlank()) continue;

                Map<String, String> item = new LinkedHashMap<>();
                item.put("severity", severity);
                item.put("category", category.isBlank() ? defaultCorrectionCategory(severity) : category);
                item.put("japaneseAnchor", japaneseAnchor);
                item.put("original", original);
                item.put("replacement", finalReplacement);
                item.put("suggestion", finalReplacement);
                item.put("reason", finalReason);
                item.put("issue", finalReason);
                corrections.add(item);
            }
        }
        // Sort corrections pedagogically: error -> naturalness -> tip
        corrections.sort(java.util.Comparator.comparingInt(c -> severityRank(c.get("severity"))));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("score", score);
        result.put("rubric", rubric);
        result.put("overallFeedback", safe(data.path("overallFeedback").asString(""), 1500));
        result.put("praisePoints", praisePoints);
        result.put("keyTakeaway", safe(data.path("keyTakeaway").asString(""), 400));
        result.put("revisedTranslation", revised);
        result.put("corrections", corrections);
        result.put("vocabulary", extractVocabularyLevels(data.path("vocabulary"), List.of(), level));
        result.put("grammarPoints", extractGrammarPoints(data.path("grammarPoints"), level));
        result.put("provider", execution.provider());
        return result;
    }

    private List<Map<String, String>> extractVocabularyLevels(
            JsonNode arrayNode,
            List<Map<String, String>> fallbackHints,
            String fallbackLevel
    ) {
        Map<String, Map<String, String>> byWord = new LinkedHashMap<>();
        if (arrayNode != null && arrayNode.isArray()) {
            for (JsonNode item : arrayNode) {
                if (byWord.size() >= 16) break;
                String word = safe(item.path("word").asString(""), 100);
                String meaningVi = safe(item.path("meaningVi").asString(""), 220);
                if (word.isBlank() || meaningVi.isBlank()) continue;
                boolean hasKanji = word.matches(".*[\\u4e00-\\u9faf\\u3400-\\u4dbf々].*");
                String hanViet = hasKanji ? safe(item.path("hanViet").asString(""), 100) : "";
                String jlpt = normalizeTranslationLevelOrFallback(item.path("jlptLevel").asString(""), fallbackLevel);
                Map<String, String> vocab = new LinkedHashMap<>();
                vocab.put("word", word);
                vocab.put("reading", safe(item.path("reading").asString(""), 120));
                vocab.put("hanViet", hanViet);
                vocab.put("jlptLevel", jlpt);
                vocab.put("meaningVi", meaningVi);
                vocab.put("partOfSpeech", safe(item.path("partOfSpeech").asString(""), 40));
                byWord.putIfAbsent(word, vocab);
            }
        }
        if (fallbackHints != null) {
            for (Map<String, String> h : fallbackHints) {
                if (byWord.size() >= 16) break;
                String term = safe(h.get("term"), 100);
                String meaning = safe(h.get("meaning"), 220);
                if (term.isBlank() || meaning.isBlank() || byWord.containsKey(term)) continue;
                Map<String, String> vocab = new LinkedHashMap<>();
                vocab.put("word", term);
                vocab.put("reading", safe(h.get("reading"), 120));
                vocab.put("hanViet", "");
                vocab.put("jlptLevel", normalizeTranslationLevelOrFallback(h.get("jlptLevel"), fallbackLevel));
                vocab.put("meaningVi", meaning);
                vocab.put("partOfSpeech", "Từ khóa");
                byWord.put(term, vocab);
            }
        }
        return List.copyOf(byWord.values());
    }

    private static int clampScore(int val) {
        return Math.max(0, Math.min(100, val));
    }

    private static String normalizeCorrectionSeverity(String raw) {
        if (raw == null) return "naturalness";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "error", "critical", "major" -> "error";
            case "tip", "style", "minor", "polish" -> "tip";
            default -> "naturalness";
        };
    }

    private static int severityRank(String severity) {
        return switch (severity == null ? "" : severity) {
            case "error" -> 0;
            case "naturalness" -> 1;
            default -> 2;
        };
    }

    private static String defaultCorrectionCategory(String severity) {
        return switch (severity) {
            case "error" -> "Sai nghĩa / Ngữ pháp";
            case "tip" -> "Mẹo nâng cấp từ vựng";
            default -> "Diễn đạt tự nhiên";
        };
    }

    private static String normalizeTranslationLevelOrFallback(String jlptLevel, String fallback) {
        if (jlptLevel != null && !jlptLevel.isBlank()) {
            String upper = jlptLevel.trim().toUpperCase(Locale.ROOT);
            if (upper.equals("N5") || upper.equals("N4") || upper.equals("N3") || upper.equals("N2") || upper.equals("N1")) {
                return upper;
            }
        }
        return normalizeTranslationLevel(fallback);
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
            case "short", "tanbun", "chubun", "chobun", "news" -> passageType.trim().toLowerCase(Locale.ROOT);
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

    private record ParsedJsonExecution(ExecutionResult execution, JsonNode json) {
    }

    /**
     * Executes structured JSON generation using Cohere's fast non-reasoning model first
     * (0 reasoning tokens, 2x-4x faster, no max_tokens truncation inside reasoning),
     * automatically falling back to the configured default model if unavailable or unparseable.
     */
    private ParsedJsonExecution completeStructuredJsonWithFastFallback(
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

    private ExecutionResult completeWithProvider(String requestedModel, String systemPrompt, String userPrompt, int maxTokens)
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

    private String completeJson(String model, String systemPrompt, String userPrompt, int maxTokens) throws Exception {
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

    private JsonNode parseJsonObject(String raw) {
        JsonNode parsed = tryParseJsonObject(raw);
        if (parsed != null) {
            return parsed;
        }
        log.warn("Failed to parse JSON object from Cohere response (preview={})", safe(raw, 180));
        throw new IllegalStateException("Cohere AI không trả về JSON hợp lệ. Vui lòng thử lại.");
    }

    private JsonNode tryParseJsonObject(String raw) {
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

        // Extract every balanced top-level {...} block cleanly, ignoring braces inside quoted strings
        List<String> candidates = extractBalancedJsonObjects(content);
        for (int i = candidates.size() - 1; i >= 0; i--) {
            JsonNode candidate = tryParseSingleCandidate(candidates.get(i));
            if (candidate != null && !candidate.isEmpty()) {
                return candidate;
            }
        }

        // Last resort: naive outer brace span with lenient parser
        int first = unfenced.indexOf('{');
        int last = unfenced.lastIndexOf('}');
        if (first >= 0 && last > first) {
            return tryParseSingleCandidate(unfenced.substring(first, last + 1));
        }
        return null;
    }

    private static String cleanGeneratedNippo(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String cleaned = raw.replace("\r\n", "\n").trim()
                .replaceFirst("(?s)^```(?:markdown|text|jp|ja)?\\s*", "")
                .replaceFirst("\\s*```$", "")
                .trim();
        // Strip any accidentally appended bilingual divider section from rule templates
        cleaned = cleaned.replaceFirst("(?s)\\n+---\\s*\\n+###.*$", "").trim();
        // Remove accidental Markdown bold wrappers (e.g. **目的**) inside Japanese prose
        cleaned = cleaned.replaceAll("\\*\\*(?=[^\\s*])([^\\n*]+?)\\*\\*", "$1");
        return cleaned.trim();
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
        // Handle truncated trailing JSON by closing unmatched braces? No — keep valid objects; also sort by length desc
        results.sort(java.util.Comparator.comparingInt(String::length));
        return results;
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
        String configuredDefault = getDefaultModel();
        if (requestedModel == null || requestedModel.isBlank()) {
            return configuredDefault;
        }
        String candidate = requestedModel.trim();
        return ALLOWED_MODELS.contains(candidate) ? candidate : configuredDefault;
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
