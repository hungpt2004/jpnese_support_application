package com.example.it_jp_interview_server.ai.service;

import com.example.it_jp_interview_server.ai.service.AiJsonSupport.ExecutionResult;
import com.example.it_jp_interview_server.career.service.NippoRuleService;
import com.example.it_jp_interview_server.shared.support.TextSupport;

import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;

/**
 * Handles workplace Japanese AI tasks: interview answer drafting/evaluation,
 * Japanese business email composition, and rule-based/free-form Nippo reports.
 */
final class OpenAiWorkplaceSupport {
    private static final Logger log = LoggerFactory.getLogger(OpenAiWorkplaceSupport.class);
    private static final Pattern TOMORROW_SECTION_PATTERN = Pattern.compile("(?m)^(?:\\d+\\.|■)\\s*.*予定");
    private final AiJsonSupport ai;

    OpenAiWorkplaceSupport(AiJsonSupport ai) {
        this.ai = ai;
    }

    Map<String, Object> generateInterviewAnswer(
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

        String userPrompt = ai.objectMapper.writeValueAsString(Map.of(
                "question", question,
                "category", category,
                "candidateExperience", safeExperience,
                "targetLevel", level,
                "style", style
        ));

        ExecutionResult execution = ai.completeWithProvider(requestedModel, systemPrompt, userPrompt, 1200);
        JsonNode data = ai.parseJsonObject(execution.content());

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
        result.put("keyPhrases", ai.extractKeyPhrases(data.path("keyPhrases")));
        result.put("sampleExperience", String.valueOf(safeExperience.isBlank()));
        result.put("provider", execution.provider());
        return result;
    }

    Map<String, Object> evaluateInterviewAnswer(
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

        String userPrompt = ai.objectMapper.writeValueAsString(Map.of(
                "question", question,
                "category", category,
                "candidateAnswer", userAnswer,
                "targetLevel", level
        ));

        ExecutionResult execution = ai.completeWithProvider(requestedModel, systemPrompt, userPrompt, 1000);
        JsonNode data = ai.parseJsonObject(execution.content());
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

    Map<String, Object> generateJapaneseMail(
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
        payload.put("category", TextSupport.safe(category, 60));
        payload.put("scenario", TextSupport.safe(scenario, 120));
        payload.put("politeness", TextSupport.safe(politeness, 40));
        payload.put("recipientName", TextSupport.safe(recipientName, 100));
        payload.put("recipientOrg", TextSupport.safe(recipientOrg, 120));
        payload.put("senderName", TextSupport.safe(senderName, 100));
        payload.put("senderOrg", TextSupport.safe(senderOrg, 120));
        payload.put("scheduleInfo", TextSupport.safe(scheduleInfo, 250));
        payload.put("details", TextSupport.safe(details, 2500));

        ExecutionResult execution = ai.completeWithProvider(
                requestedModel, systemPrompt, ai.objectMapper.writeValueAsString(payload), 1300);
        JsonNode data = ai.parseJsonObject(execution.content());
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
        result.put("keyPhrases", ai.extractKeyPhrases(data.path("keyPhrases")));
        result.put("provider", execution.provider());
        return result;
    }

    Map<String, Object> generateNippoWithAi(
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
        payload.put("reporterName", TextSupport.safe(reporterName, 100));
        payload.put("projectName", TextSupport.safe(projectName, 150));
        payload.put("workLocation", TextSupport.safe(workLocation, 60));
        payload.put("templateStyle", TextSupport.safe(templateStyle, 40));
        payload.put("tasks", tasks);
        payload.put("nextDayPlan", TextSupport.safe(nextDayPlan, 2000));
        payload.put("issuesAndThoughts", TextSupport.safe(issuesAndThoughts, 2000));

        ExecutionResult execution = ai.completeWithProvider(
                requestedModel, systemPrompt, ai.objectMapper.writeValueAsString(payload), 1400);
        JsonNode data = ai.parseJsonObject(execution.content());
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

    Map<String, Object> generateNippoByRule(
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
                || TOMORROW_SECTION_PATTERN.matcher(teacherRule.ruleText()).find();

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
        userPayload.put("companyName", TextSupport.safe(companyName, 150));
        userPayload.put("reporterName", TextSupport.safe(reporterName, 100));
        String cleanStudentCode = TextSupport.safe(studentCode, 60);
        if (!cleanStudentCode.isBlank()) {
            userPayload.put("studentCode", cleanStudentCode);
        }
        String cleanProjectName = TextSupport.safe(projectName, 150);
        if (!cleanProjectName.isBlank()) {
            userPayload.put("projectName", cleanProjectName);
            userPayload.put("workLocation", TextSupport.safe(workLocation, 60));
        }
        userPayload.put("tasks", tasks);
        String cleanIssues = TextSupport.safe(issuesAndThoughts, 2000);
        if (!cleanIssues.isBlank()) {
            userPayload.put("issuesAndThoughts", cleanIssues);
        }
        userPayload.put("hasNextDayPlan", hasNextDayPlan);
        if (hasNextDayPlan && nextDayPlan != null && !nextDayPlan.isBlank()) {
            userPayload.put("nextDayPlan", TextSupport.safe(nextDayPlan, 2000));
        }

        ExecutionResult execution = ai.completeWithProvider(
                requestedModel, systemPrompt.toString(), ai.objectMapper.writeValueAsString(userPayload), 3600);
        JsonNode json = ai.tryParseJsonObject(execution.content());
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
                log.warn("Cohere returned non-JSON Nippo content (preview={})", TextSupport.safe(rawText, 180));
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

    private static String cleanGeneratedNippo(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String cleaned = raw.replace("\r\n", "\n").trim()
                .replaceFirst("(?s)^```(?:markdown|text|jp|ja)?\\s*", "")
                .replaceFirst("\\s*```$", "")
                .trim();
        cleaned = cleaned.replaceFirst("(?s)\\n+---\\s*\\n+###.*$", "").trim();
        cleaned = cleaned.replaceAll("\\*\\*(?=[^\\s*])([^\\n*]+?)\\*\\*", "$1");
        return cleaned.trim();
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
}
