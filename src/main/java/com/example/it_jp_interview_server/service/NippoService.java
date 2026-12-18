package com.example.it_jp_interview_server.service;

import com.example.it_jp_interview_server.exception.ApiException;
import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.model.NippoReport;
import com.example.it_jp_interview_server.repository.NippoReportRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class NippoService {
    private static final java.util.Set<String> ALLOWED_TEMPLATE_STYLES = java.util.Set.of(
            "engineer-team", "sensei-training", "kpt-retro", "ywt-mentor", "client-formal"
    );
    private final NippoReportRepository nippoRepository;
    private final OpenAiService openAiService;
    private final ObjectMapper objectMapper;

    public NippoService(
            NippoReportRepository nippoRepository,
            OpenAiService openAiService,
            ObjectMapper objectMapper
    ) {
        this.nippoRepository = nippoRepository;
        this.openAiService = openAiService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> listMonth(Long userId, YearMonth month) {
        LocalDate start = month.atDay(1);
        LocalDate end = month.atEndOfMonth();
        List<NippoReport> reports = nippoRepository
                .findAllByUserIdAndReportDateBetweenOrderByReportDateAsc(userId, start, end);

        List<Map<String, Object>> summaries = new ArrayList<>();
        for (NippoReport report : reports) {
            List<Map<String, String>> tasks = parseTasks(report.getTasksJson());
            String preview = tasks.isEmpty()
                    ? safe(report.getProjectName(), 80)
                    : safe(tasks.get(0).getOrDefault("task", ""), 80);

            Map<String, Object> summary = new LinkedHashMap<>();
            summary.put("date", report.getReportDate().toString());
            summary.put("projectName", safe(report.getProjectName(), 150));
            summary.put("workLocation", safe(report.getWorkLocation(), 60));
            summary.put("taskCount", tasks.size());
            summary.put("hasExported", report.getGeneratedNippo() != null && !report.getGeneratedNippo().isBlank());
            summary.put("updatedAt", report.getUpdatedAt());
            summary.put("preview", preview);
            summaries.add(summary);
        }

        return Map.of(
                "month", month.toString(),
                "reports", summaries
        );
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getByDate(Long userId, LocalDate date) {
        return nippoRepository.findByUserIdAndReportDate(userId, date)
                .map(this::toDto)
                .orElseGet(() -> {
                    Map<String, Object> empty = new LinkedHashMap<>();
                    empty.put("exists", false);
                    empty.put("date", date.toString());
                    return empty;
                });
    }

    @Transactional
    public Map<String, Object> saveAndOptionallyExport(
            AppUser user,
            LocalDate date,
            Map<String, Object> payload,
            boolean exportNow,
            boolean useAi
    ) throws Exception {
        if (payload == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Dữ liệu Nippo không hợp lệ.");
        }

        String reporterName = safe(stringField(payload, "reporterName", user.getDisplayName()), 100);
        if (reporterName.isBlank()) {
            reporterName = safe(user.getDisplayName(), 100);
        }
        String projectName = safe(stringField(payload, "projectName", ""), 150);
        String workLocation = safe(stringField(payload, "workLocation", "リモート"), 60);
        if (workLocation.isBlank()) {
            workLocation = "リモート";
        }
        String rawStyle = safe(stringField(payload, "templateStyle", "engineer-team"), 40);
        String templateStyle = ALLOWED_TEMPLATE_STYLES.contains(rawStyle) ? rawStyle : "engineer-team";
        String nextDayPlan = safe(stringField(payload, "nextDayPlan", ""), 2000);
        String issuesAndThoughts = safe(stringField(payload, "issuesAndThoughts", ""), 2000);
        String requestedModel = safe(stringField(payload, "model", ""), 60);

        List<Map<String, String>> sanitizedTasks = sanitizeTasks(payload.get("tasks"));
        if (exportNow && sanitizedTasks.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy thêm ít nhất 1 nội dung công việc trước khi xuất Nippo.");
        }

        NippoReport report = nippoRepository.findByUserIdAndReportDate(user.getId(), date)
                .orElseGet(() -> new NippoReport(user.getId(), date));

        report.updateDetails(
                reporterName,
                projectName,
                workLocation,
                templateStyle,
                objectMapper.writeValueAsString(sanitizedTasks),
                nextDayPlan,
                issuesAndThoughts
        );

        String provider = "Template (" + templateStyle + ")";
        if (exportNow) {
            if (useAi) {
                Map<String, Object> aiResult = openAiService.generateNippoWithAi(
                        date,
                        reporterName,
                        projectName,
                        workLocation,
                        templateStyle,
                        sanitizedTasks,
                        nextDayPlan,
                        issuesAndThoughts,
                        requestedModel
                );
                report.applyGeneratedNippo(
                        String.valueOf(aiResult.getOrDefault("nippoJapanese", "")),
                        String.valueOf(aiResult.getOrDefault("summaryVietnamese", ""))
                );
                provider = String.valueOf(aiResult.getOrDefault("provider", "OpenAI"));
            } else {
                String templateNippo = formatJapaneseNippoTemplate(
                        date,
                        reporterName,
                        projectName,
                        workLocation,
                        templateStyle,
                        sanitizedTasks,
                        nextDayPlan,
                        issuesAndThoughts
                );
                report.applyGeneratedNippo(templateNippo, "");
            }
        }

        NippoReport saved = nippoRepository.save(report);
        Map<String, Object> dto = new LinkedHashMap<>(toDto(saved));
        dto.put("provider", provider);
        return dto;
    }

    @Transactional
    public void deleteByDate(Long userId, LocalDate date) {
        NippoReport report = nippoRepository.findByUserIdAndReportDate(userId, date)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy Nippo cho ngày này."));
        nippoRepository.delete(report);
    }

    private Map<String, Object> toDto(NippoReport report) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("exists", true);
        dto.put("id", report.getId());
        dto.put("date", report.getReportDate().toString());
        dto.put("reporterName", safe(report.getReporterName(), 100));
        dto.put("projectName", safe(report.getProjectName(), 150));
        dto.put("workLocation", safe(report.getWorkLocation(), 60));
        dto.put("templateStyle", report.getTemplateStyle());
        dto.put("tasks", parseTasks(report.getTasksJson()));
        dto.put("nextDayPlan", safe(report.getNextDayPlan(), 2000));
        dto.put("issuesAndThoughts", safe(report.getIssuesAndThoughts(), 2000));
        dto.put("generatedNippo", report.getGeneratedNippo() == null ? "" : report.getGeneratedNippo());
        dto.put("generatedTranslation", report.getGeneratedTranslation() == null ? "" : report.getGeneratedTranslation());
        dto.put("updatedAt", report.getUpdatedAt());
        return dto;
    }

    private List<Map<String, String>> sanitizeTasks(Object rawTasks) {
        List<Map<String, String>> tasks = new ArrayList<>();
        if (!(rawTasks instanceof List<?> list)) {
            return tasks;
        }
        if (list.size() > 30) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Mỗi ngày tối đa 30 đầu việc.");
        }
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> row)) continue;
            String taskName = safe(row.get("task") == null ? "" : String.valueOf(row.get("task")), 300);
            String timeSlot = safe(row.get("timeSlot") == null ? "" : String.valueOf(row.get("timeSlot")), 40);
            String progress = safe(row.get("progress") == null ? "" : String.valueOf(row.get("progress")), 20);
            String note = safe(row.get("note") == null ? "" : String.valueOf(row.get("note")), 400);
            if (taskName.isBlank() && timeSlot.isBlank() && note.isBlank()) {
                continue;
            }
            if (taskName.isBlank()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Tên công việc không được để trống.");
            }
            Map<String, String> entry = new LinkedHashMap<>();
            entry.put("timeSlot", timeSlot);
            entry.put("task", taskName);
            entry.put("progress", progress.isBlank() ? "100%" : normalizeProgress(progress));
            entry.put("note", note);
            tasks.add(entry);
        }
        return tasks;
    }

    private List<Map<String, String>> parseTasks(String json) {
        List<Map<String, String>> tasks = new ArrayList<>();
        if (json == null || json.isBlank()) return tasks;
        try {
            JsonNode array = objectMapper.readTree(json);
            if (!array.isArray()) return tasks;
            for (JsonNode node : array) {
                Map<String, String> item = new LinkedHashMap<>();
                item.put("timeSlot", node.path("timeSlot").asString(""));
                item.put("task", node.path("task").asString(""));
                item.put("progress", node.path("progress").asString("100%"));
                item.put("note", node.path("note").asString(""));
                tasks.add(item);
            }
        } catch (Exception ignored) {
            return List.of();
        }
        return tasks;
    }

    private String formatJapaneseNippoTemplate(
            LocalDate date,
            String reporterName,
            String projectName,
            String workLocation,
            String templateStyle,
            List<Map<String, String>> tasks,
            String nextDayPlan,
            String issuesAndThoughts
    ) {
        String jpWeekday = date.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.JAPANESE);
        String formattedDate = String.format("%d年%02d月%02d日（%s）",
                date.getYear(), date.getMonthValue(), date.getDayOfMonth(), jpWeekday);

        StringBuilder taskLines = new StringBuilder();
        for (int i = 0; i < tasks.size(); i++) {
            Map<String, String> task = tasks.get(i);
            String time = task.getOrDefault("timeSlot", "");
            String title = formatTaskTitleForJapaneseTemplate(task.getOrDefault("task", ""));
            String progress = task.getOrDefault("progress", "");
            String note = task.getOrDefault("note", "");
            taskLines.append(i + 1).append(". ");
            if (!time.isBlank()) {
                taskLines.append("[").append(time).append("] ");
            }
            taskLines.append(title);
            if (!progress.isBlank()) {
                taskLines.append("（進捗：").append(progress).append("）");
            }
            taskLines.append("\n");
            if (!note.isBlank()) {
                taskLines.append("   └ 備考：").append(note).append("\n");
            }
        }

        StringBuilder sb = new StringBuilder();
        sb.append("件名：【日報】").append(formattedDate).append(" ").append(reporterName).append("\n\n");

        switch (templateStyle) {
            case "sensei-training" -> {
                sb.append("先生・メンター各位\nお疲れ様です。").append(reporterName).append("です。\n");
                sb.append("本日の学習・実習内容をご報告いたします。\n\n");
                if (!projectName.isBlank()) sb.append("■ テーマ・カリキュラム\n").append(projectName).append("\n\n");
                sb.append("■ 本日の学習・実習内容\n").append(taskLines).append("\n");
                sb.append("■ 理解したこと・気づき\n")
                        .append(issuesAndThoughts.isBlank() ? "基本手順を整理し、実践を通して理解を深めました。" : issuesAndThoughts).append("\n\n");
                sb.append("■ 疑問点・相談したいこと\n")
                        .append(issuesAndThoughts.isBlank() ? "特になし（引き続き復習を進めます）。" : "上記の点についてアドバイスいただけますと幸いです。").append("\n\n");
                sb.append("■ 次回の目標\n")
                        .append(nextDayPlan.isBlank() ? "本日の復習と次の課題に取り組みます。" : nextDayPlan).append("\n\n");
                sb.append("ご指導のほど、よろしくお願いいたします。\n").append(reporterName);
            }
            case "kpt-retro" -> {
                sb.append("お疲れ様です。").append(reporterName).append("です。\n");
                sb.append("本日の業務報告（KPT形式）をお送りいたします。\n\n");
                if (!projectName.isBlank()) sb.append("■ 案件・勤務形態\n").append(projectName).append("（").append(workLocation).append("）\n\n");
                sb.append("■ 本日の業務\n").append(taskLines).append("\n");
                sb.append("■ Keep（良かったこと・継続すること）\n")
                        .append("・計画に沿ってタスクを着実に進めることができました。\n\n");
                sb.append("■ Problem（課題・困ったこと）\n")
                        .append(issuesAndThoughts.isBlank() ? "・大きなブロッカーはありません。" : issuesAndThoughts).append("\n\n");
                sb.append("■ Try（明日試すこと）\n")
                        .append(nextDayPlan.isBlank() ? "・引き続き優先度の高いタスクから進めます。" : nextDayPlan).append("\n\n");
                sb.append("以上、よろしくお願いいたします。\n").append(reporterName);
            }
            case "ywt-mentor" -> {
                sb.append("お疲れ様です。").append(reporterName).append("です。\n");
                sb.append("本日のYWT日報をお送りいたします。\n\n");
                if (!projectName.isBlank()) sb.append("■ 担当案件\n").append(projectName).append("（").append(workLocation).append("）\n\n");
                sb.append("■ Y（やったこと）\n").append(taskLines).append("\n");
                sb.append("■ W（わかったこと・学び）\n")
                        .append(issuesAndThoughts.isBlank() ? "・作業を通じて仕様や実装の流れへの理解が深まりました。" : issuesAndThoughts).append("\n\n");
                sb.append("■ T（つぎにやること）\n")
                        .append(nextDayPlan.isBlank() ? "・本日の振り返りを活かして次のタスクを進めます。" : nextDayPlan).append("\n\n");
                sb.append("引き続きご指導よろしくお願いいたします。\n").append(reporterName);
            }
            case "client-formal" -> {
                sb.append("関係各位 / 御担当者様\n\nいつも大変お世話になっております。\n").append(reporterName).append("でございます。\n");
                sb.append("本日の業務進捗につきまして、下記の通りご報告申し上げます。\n\n");
                if (!projectName.isBlank()) sb.append("■ 対象案件\n").append(projectName).append("（勤務形態：").append(workLocation).append("）\n\n");
                sb.append("■ 実施事項\n").append(taskLines).append("\n");
                sb.append("■ 課題および対応状況\n")
                        .append(issuesAndThoughts.isBlank() ? "現時点で遅延や懸念事項はございません。" : issuesAndThoughts).append("\n\n");
                sb.append("■ 翌営業日の予定\n")
                        .append(nextDayPlan.isBlank() ? "引き続き予定通り作業を進めてまいります。" : nextDayPlan).append("\n\n");
                sb.append("お忙しいところ恐れ入りますが、ご確認のほど何卒よろしくお願い申し上げます。\n").append(reporterName);
            }
            default -> {
                sb.append("お疲れ様です。").append(reporterName).append("です。\n");
                sb.append("本日の業務報告（日報）をお送りいたします。\n\n");
                if (!projectName.isBlank()) sb.append("■ 案件・担当\n").append(projectName).append("\n\n");
                sb.append("■ 勤務形態\n").append(workLocation).append("\n\n");
                sb.append("■ 本日の業務内容\n").append(taskLines).append("\n");
                sb.append("■ 課題・相談事項\n")
                        .append(issuesAndThoughts.isBlank() ? "特になし（順調に進捗しております）。" : issuesAndThoughts).append("\n\n");
                sb.append("■ 翌営業日の予定\n")
                        .append(nextDayPlan.isBlank() ? "引き続き担当タスクの実装および確認を進める予定です。" : nextDayPlan).append("\n\n");
                sb.append("以上、よろしくお願いいたします。\n").append(reporterName);
            }
        }
        return sb.toString();
    }

    private static String formatTaskTitleForJapaneseTemplate(String rawTitle) {
        if (rawTitle == null) return "";
        String trimmed = rawTitle.trim();
        String normalized = trimmed.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
        return switch (normalized) {
            case "dạy tts" -> "実習生への日本語指導（Dạy TTS）";
            case "canh test tổng" -> "総合テストの試験監督（Canh test tổng）";
            case "tan lớp ks" -> "エンジニアクラスの終礼・片付け対応（Tan lớp KS）";
            case "hỗ trợ pv" -> "面接サポート対応（Hỗ trợ PV）";
            case "giúp đỡ thầy cô về sim/ngân hàng", "giúp đỡ thầy cô về sim / ngân hàng" ->
                    "日本人講師のSIM・銀行手続きサポート（Giúp đỡ thầy cô về SIM/ngân hàng）";
            case "hỗ trợ lầu 5" -> "5階フロアの業務サポート（Hỗ trợ lầu 5）";
            case "hỗ trợ chị hiếu" -> "ヒエウさんの業務サポート（Hỗ trợ chị Hiếu）";
            default -> trimmed;
        };
    }

    private static String normalizeProgress(String progress) {
        String clean = progress.trim();
        if (clean.matches("\\d{1,3}")) {
            return clean + "%";
        }
        return clean;
    }

    private static String stringField(Map<String, Object> map, String key, String fallback) {
        Object value = map.get(key);
        return value == null ? fallback : String.valueOf(value);
    }

    private static String safe(String value, int maxLength) {
        if (value == null) return "";
        String trimmed = value.trim();
        return trimmed.length() > maxLength ? trimmed.substring(0, maxLength) : trimmed;
    }
}
