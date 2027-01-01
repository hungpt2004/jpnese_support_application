package com.example.it_jp_interview_server.ai.service;

import com.example.it_jp_interview_server.ai.service.AiJsonSupport.ExecutionResult;
import com.example.it_jp_interview_server.ai.service.AiJsonSupport.ParsedJsonExecution;
import com.example.it_jp_interview_server.shared.support.TextSupport;
import com.example.it_jp_interview_server.translation.service.JapaneseNewsService;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import tools.jackson.databind.JsonNode;

/**
 * Handles Japanese-Vietnamese translation exercise generation, pedagogical rubric grading,
 * and JLPT vocabulary/grammar level extraction.
 */
final class OpenAiTranslationSupport {
    private final AiJsonSupport ai;

    OpenAiTranslationSupport(AiJsonSupport ai) {
        this.ai = ai;
    }

    Map<String, Object> generateTranslationExercise(
            String jlptLevel,
            String passageType,
            LocalDate date,
            List<String> recentTitles,
            JapaneseNewsService.NewsArticle newsArticle
    ) throws Exception {
        if (!ai.isConfigured()) {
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

        ParsedJsonExecution parsed = ai.completeStructuredJsonWithFastFallback(
                systemPrompt, ai.objectMapper.writeValueAsString(userPayload), 2200, 3200);
        ExecutionResult execution = parsed.execution();
        JsonNode data = parsed.json();
        String title = TextSupport.safe(data.path("title").asString(""), 180);
        String topic = TextSupport.safe(data.path("topic").asString(""), 110);
        String rawJapaneseText = TextSupport.safe(data.path("japaneseText").asString(""), 4500);
        String rawJapaneseRuby = TextSupport.safe(data.path("japaneseRuby").asString(""), 6500);
        String japaneseText = stripRubyBrackets(rawJapaneseText.isBlank() ? rawJapaneseRuby : rawJapaneseText);
        String japaneseRuby = rawJapaneseRuby.isBlank() ? japaneseText : rawJapaneseRuby;
        String modelTranslation = TextSupport.safe(data.path("modelTranslation").asString(""), 4500);
        if (japaneseText.isBlank() || modelTranslation.isBlank()) {
            throw new IllegalStateException("AI chưa tạo được bài luyện dịch hoàn chỉnh.");
        }

        List<Map<String, String>> hints = new ArrayList<>();
        if (data.path("hints").isArray()) {
            for (JsonNode h : data.path("hints")) {
                if (hints.size() >= 6) break;
                String term = TextSupport.safe(h.path("term").asString(""), 100);
                String reading = TextSupport.safe(h.path("reading").asString(""), 120);
                String meaning = TextSupport.safe(h.path("meaning").asString(""), 200);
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

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("title", title.isBlank() ? "Bài luyện dịch " + level : title);
        result.put("topic", topic.isBlank()
                ? (newsArticle != null ? newsArticle.sourceName() + " · " + newsArticle.categoryLabel() : "Chủ đề tổng hợp")
                : topic);
        result.put("japaneseText", japaneseText);
        result.put("japaneseRubyText", japaneseRuby);
        result.put("modelTranslation", modelTranslation);
        result.put("hints", hints);
        result.put("vocabulary", extractVocabularyLevels(data.path("vocabulary"), hints, level));
        result.put("grammarPoints", extractGrammarPoints(data.path("grammarPoints"), level));
        result.put("provider", execution.provider());
        return result;
    }

    Map<String, Object> gradeTranslationExercise(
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

        String userPrompt = ai.objectMapper.writeValueAsString(Map.of(
                "jlptLevel", level,
                "passageType", normalizePassageType(passageType),
                "japaneseText", TextSupport.safe(japaneseText, 4000),
                "referenceTranslation", TextSupport.safe(modelTranslation, 4000),
                "userTranslation", TextSupport.safe(userTranslation, 5000)
        ));

        ParsedJsonExecution parsed = ai.completeStructuredJsonWithFastFallback(systemPrompt, userPrompt, 2200, 3200);
        ExecutionResult execution = parsed.execution();
        JsonNode data = parsed.json();
        int score = clampScore(data.path("score").asInt(75));
        String revised = TextSupport.safe(data.path("revisedTranslation").asString(""), 4000);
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
                String text = TextSupport.safe(p.asString(""), 240);
                if (!text.isBlank()) praisePoints.add(text);
            }
        }

        List<Map<String, String>> corrections = new ArrayList<>();
        if (data.path("corrections").isArray()) {
            for (JsonNode c : data.path("corrections")) {
                if (corrections.size() >= 8) break;
                String severity = normalizeCorrectionSeverity(c.path("severity").asString("naturalness"));
                String category = TextSupport.safe(c.path("category").asString(""), 80);
                String japaneseAnchor = TextSupport.safe(c.path("japaneseAnchor").asString(""), 160);
                String original = TextSupport.safe(c.path("original").asString(""), 300);
                String replacement = TextSupport.safe(c.path("replacement").asString(""), 300);
                String suggestion = TextSupport.safe(c.path("suggestion").asString(""), 400);
                String reason = TextSupport.safe(c.path("reason").asString(""), 420);
                String issue = TextSupport.safe(c.path("issue").asString(""), 420);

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
        corrections.sort(Comparator.comparingInt(c -> severityRank(c.get("severity"))));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("score", score);
        result.put("rubric", rubric);
        result.put("overallFeedback", TextSupport.safe(data.path("overallFeedback").asString(""), 1500));
        result.put("praisePoints", praisePoints);
        result.put("keyTakeaway", TextSupport.safe(data.path("keyTakeaway").asString(""), 400));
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
                String word = TextSupport.safe(item.path("word").asString(""), 100);
                String meaningVi = TextSupport.safe(item.path("meaningVi").asString(""), 220);
                if (word.isBlank() || meaningVi.isBlank()) continue;
                boolean hasKanji = word.matches(".*[\\u4e00-\\u9faf\\u3400-\\u4dbf々].*");
                String hanViet = hasKanji ? TextSupport.safe(item.path("hanViet").asString(""), 100) : "";
                String jlpt = normalizeTranslationLevelOrFallback(item.path("jlptLevel").asString(""), fallbackLevel);
                Map<String, String> vocab = new LinkedHashMap<>();
                vocab.put("word", word);
                vocab.put("reading", TextSupport.safe(item.path("reading").asString(""), 120));
                vocab.put("hanViet", hanViet);
                vocab.put("jlptLevel", jlpt);
                vocab.put("meaningVi", meaningVi);
                vocab.put("partOfSpeech", TextSupport.safe(item.path("partOfSpeech").asString(""), 40));
                byWord.putIfAbsent(word, vocab);
            }
        }
        if (fallbackHints != null) {
            for (Map<String, String> h : fallbackHints) {
                if (byWord.size() >= 16) break;
                String term = TextSupport.safe(h.get("term"), 100);
                String meaning = TextSupport.safe(h.get("meaning"), 220);
                if (term.isBlank() || meaning.isBlank() || byWord.containsKey(term)) continue;
                Map<String, String> vocab = new LinkedHashMap<>();
                vocab.put("word", term);
                vocab.put("reading", TextSupport.safe(h.get("reading"), 120));
                vocab.put("hanViet", "");
                vocab.put("jlptLevel", normalizeTranslationLevelOrFallback(h.get("jlptLevel"), fallbackLevel));
                vocab.put("meaningVi", meaning);
                vocab.put("partOfSpeech", "Từ khóa");
                byWord.put(term, vocab);
            }
        }
        return List.copyOf(byWord.values());
    }

    private List<Map<String, String>> extractGrammarPoints(JsonNode arrayNode, String fallbackLevel) {
        List<Map<String, String>> list = new ArrayList<>();
        if (arrayNode == null || !arrayNode.isArray()) return list;
        for (JsonNode g : arrayNode) {
            if (list.size() >= 6) break;
            String pattern = TextSupport.safe(g.path("pattern").asString(""), 120);
            String meaning = TextSupport.safe(g.path("meaning").asString(""), 300);
            if (!pattern.isBlank() && !meaning.isBlank()) {
                Map<String, String> point = new LinkedHashMap<>();
                point.put("pattern", pattern);
                point.put("reading", TextSupport.safe(g.path("reading").asString(""), 120));
                point.put("level", TextSupport.safe(g.path("level").asString(fallbackLevel), 20));
                point.put("meaning", meaning);
                point.put("usage", TextSupport.safe(g.path("usage").asString(""), 300));
                point.put("example", TextSupport.safe(g.path("example").asString(""), 400));
                list.add(point);
            }
        }
        return list;
    }

    private static String stripRubyBrackets(String text) {
        if (text == null || text.isBlank()) return "";
        return text.replaceAll("([\\u4e00-\\u9faf\\u3400-\\u4dbf々ヶヵ]+)[\\[［][\\u3040-\\u30ffー]+[\\]］]", "$1").trim();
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
}
