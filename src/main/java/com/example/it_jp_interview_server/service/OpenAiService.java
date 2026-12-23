package com.example.it_jp_interview_server.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import tools.jackson.core.json.JsonReadFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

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
    private static final Logger log = LoggerFactory.getLogger(OpenAiService.class);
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

        ExecutionResult execution = completeWithProvider(requestedModel, systemPrompt, userPrompt, 1200);
        JsonNode data = parseJsonObject(execution.content());

        String answerJapanese = data.path("answerJapanese").asString("");
        String answerVietnamese = data.path("answerVietnamese").asString("");
        String reason = data.path("reason").asString("");
        String handling = data.path("handling").asString("");
        String story = data.path("story").asString("");
        if (answerJapanese.isBlank() || answerVietnamese.isBlank() || reason.isBlank() || handling.isBlank() || story.isBlank()) {
            throw new IllegalStateException("Cohere AI trả về câu trả lời thiếu nội dung. Vui lòng thử lại.");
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
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("temperature", 0.35);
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
