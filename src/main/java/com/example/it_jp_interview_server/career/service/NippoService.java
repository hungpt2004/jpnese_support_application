package com.example.it_jp_interview_server.career.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.career.domain.NippoReport;
import com.example.it_jp_interview_server.career.persistence.NippoReportRepository;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class NippoService {
    private static final java.util.Set<String> ALLOWED_TEMPLATE_STYLES = java.util.Set.of(
            "engineer-team", "sensei-training", "kpt-retro", "ywt-mentor", "client-formal"
    );
    private final NippoReportRepository nippoRepository;
    private final AppUserRepository userRepository;
    private final OpenAiService openAiService;
    private final NippoRuleService nippoRuleService;
    private final ObjectMapper objectMapper;

    public NippoService(
            NippoReportRepository nippoRepository,
            AppUserRepository userRepository,
            OpenAiService openAiService,
            NippoRuleService nippoRuleService,
            ObjectMapper objectMapper
    ) {
        this.nippoRepository = nippoRepository;
        this.userRepository = userRepository;
        this.openAiService = openAiService;
        this.nippoRuleService = nippoRuleService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> listTeachers(AppUser user) {
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("companyName", safe(user.getNippoCompanyName(), 150));
        profile.put("reporterName", safe(user.getNippoJapaneseName(), 100));
        profile.put("studentCode", safe(user.getNippoStudentCode(), 60));
        String savedTeacher = safe(user.getNippoTeacherId(), 60).toLowerCase(Locale.ROOT);
        profile.put("teacherId", nippoRuleService.isValidTeacherId(savedTeacher) ? savedTeacher : "katsumata");

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("teachers", nippoRuleService.listTeacherSummaries());
        res.put("aiConfigured", openAiService.isConfigured());
        res.put("aiProvider", "Cohere");
        res.put("aiModel", openAiService.getDefaultModel());
        res.put("profile", profile);
        return res;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getTeacherRuleDetail(String teacherId) {
        NippoRuleService.TeacherRuleBundle bundle = nippoRuleService.getTeacherRule(teacherId);
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", bundle.id());
        dto.put("labelJa", bundle.labelJa());
        dto.put("readingJa", bundle.readingJa());
        dto.put("romaji", bundle.romaji());
        dto.put("shortRuleVi", bundle.shortRuleVi());
        dto.put("hasRuleFile", bundle.hasRuleFile());
        dto.put("fileNames", bundle.fileNames());
        dto.put("ruleText", bundle.ruleText());
        dto.put("sampleText", bundle.sampleText());
        return dto;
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

        String reporterName = safe(stringField(payload, "reporterName", ""), 100);
        if (reporterName.isBlank()) {
            reporterName = safe(user.getNippoJapaneseName(), 100);
        }
        if (reporterName.isBlank()) {
            reporterName = safe(user.getDisplayName(), 100);
        }
        String companyName = safe(stringField(payload, "companyName", ""), 150);
        String studentCode = safe(stringField(payload, "studentCode", ""), 60);
        String rawTeacherId = safe(stringField(payload, "teacherId", ""), 60).toLowerCase(Locale.ROOT);
        String teacherId = rawTeacherId.isBlank()
                ? ""
                : (nippoRuleService.isValidTeacherId(rawTeacherId) ? rawTeacherId : "");
        if (!rawTeacherId.isBlank() && teacherId.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Giáo viên kiểm tra Nippo không hợp lệ.");
        }

        String projectName = safe(stringField(payload, "projectName", ""), 150);
        String workLocation = safe(stringField(payload, "workLocation", "リモート"), 60);
        if (workLocation.isBlank()) {
            workLocation = "リモート";
        }
        String rawStyle = safe(stringField(payload, "templateStyle", "engineer-team"), 40);
        String templateStyle = ALLOWED_TEMPLATE_STYLES.contains(rawStyle) ? rawStyle : "engineer-team";
        boolean hasNextDayPlan = !(payload.get("hasNextDayPlan") instanceof Boolean b) || b;
        String nextDayPlan = hasNextDayPlan ? safe(stringField(payload, "nextDayPlan", ""), 2000) : "";
        String issuesAndThoughts = safe(stringField(payload, "issuesAndThoughts", ""), 2000);
        String requestedModel = safe(stringField(payload, "model", ""), 60);

        List<Map<String, String>> sanitizedTasks = sanitizeTasks(payload.get("tasks"));
        if (exportNow && sanitizedTasks.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy thêm ít nhất 1 nội dung công việc trước khi xuất Nippo.");
        }

        persistUserNippoDefaults(user, companyName, reporterName, studentCode, teacherId);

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
        report.updateProfileDetails(companyName, studentCode, teacherId);
        report.setHasNextDayPlan(hasNextDayPlan);

        String provider = teacherId.isBlank()
                ? "Template (" + templateStyle + ")"
                : "Mẫu nhanh (" + nippoRuleService.getTeacherRule(teacherId).labelJa() + ")";
        List<String> missingHints = List.of();
        if (exportNow) {
            if (useAi) {
                if (!teacherId.isBlank()) {
                    NippoRuleService.TeacherRuleBundle ruleBundle = nippoRuleService.getTeacherRule(teacherId);
                    Map<String, Object> aiResult = openAiService.generateNippoByRule(
                            ruleBundle,
                            date,
                            companyName,
                            reporterName,
                            studentCode,
                            projectName,
                            workLocation,
                            sanitizedTasks,
                            hasNextDayPlan,
                            nextDayPlan,
                            issuesAndThoughts,
                            requestedModel
                    );
                    report.applyGeneratedNippo(
                            String.valueOf(aiResult.getOrDefault("nippoJapanese", "")),
                            String.valueOf(aiResult.getOrDefault("summaryVietnamese", ""))
                    );
                    provider = String.valueOf(aiResult.getOrDefault("provider", "Cohere"));
                    Object hintsObj = aiResult.get("missingHints");
                    if (hintsObj instanceof List<?> list) {
                        missingHints = list.stream().map(String::valueOf).toList();
                    }
                } else {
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
                    provider = String.valueOf(aiResult.getOrDefault("provider", "Cohere"));
                }
            } else if (!teacherId.isBlank()) {
                NippoRuleService.TeacherRuleBundle ruleBundle = nippoRuleService.getTeacherRule(teacherId);
                String formatted = formatTeacherQuickNippo(
                        ruleBundle,
                        date,
                        companyName,
                        reporterName,
                        studentCode,
                        projectName,
                        workLocation,
                        sanitizedTasks,
                        hasNextDayPlan,
                        nextDayPlan,
                        issuesAndThoughts
                );
                report.applyGeneratedNippo(formatted, "");
            } else {
                String templateNippo = formatJapaneseNippoTemplate(
                        date,
                        reporterName,
                        projectName,
                        workLocation,
                        templateStyle,
                        sanitizedTasks,
                        hasNextDayPlan ? nextDayPlan : "特になし（明日の予定はありません）",
                        issuesAndThoughts
                );
                report.applyGeneratedNippo(templateNippo, "");
            }
        }

        NippoReport saved = nippoRepository.save(report);
        Map<String, Object> dto = new LinkedHashMap<>(toDto(saved));
        dto.put("provider", provider);
        dto.put("missingHints", missingHints);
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
        dto.put("companyName", safe(report.getCompanyName(), 150));
        dto.put("reporterName", safe(report.getReporterName(), 100));
        dto.put("studentCode", safe(report.getStudentCode(), 60));
        dto.put("teacherId", safe(report.getTeacherId(), 60));
        dto.put("projectName", safe(report.getProjectName(), 150));
        dto.put("workLocation", safe(report.getWorkLocation(), 60));
        dto.put("templateStyle", report.getTemplateStyle());
        dto.put("tasks", parseTasks(report.getTasksJson()));
        dto.put("hasNextDayPlan", report.isHasNextDayPlan());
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
            String assigner = safe(row.get("assigner") == null ? "" : String.valueOf(row.get("assigner")), 80);
            String goal = safe(row.get("goal") == null ? "" : String.valueOf(row.get("goal")), 300);
            String note = safe(row.get("note") == null ? "" : String.valueOf(row.get("note")), 800);
            if (taskName.isBlank() && timeSlot.isBlank() && note.isBlank() && assigner.isBlank() && goal.isBlank()) {
                continue;
            }
            if (taskName.isBlank()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Tên công việc không được để trống.");
            }
            Map<String, String> entry = new LinkedHashMap<>();
            entry.put("timeSlot", timeSlot);
            entry.put("task", taskName);
            String computed = computeAchievementProgress(goal, note);
            String resolvedProgress = !computed.isBlank()
                    ? computed
                    : (!progress.isBlank() ? normalizeProgress(progress) : "");
            entry.put("progress", resolvedProgress);
            if (!assigner.isBlank()) entry.put("assigner", assigner);
            if (!goal.isBlank()) entry.put("goal", goal);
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
                item.put("progress", node.path("progress").asString(""));
                String assigner = node.path("assigner").asString("");
                String goal = node.path("goal").asString("");
                if (!assigner.isBlank()) item.put("assigner", assigner);
                if (!goal.isBlank()) item.put("goal", goal);
                item.put("note", node.path("note").asString(""));
                tasks.add(item);
            }
        } catch (Exception ignored) {
            return List.of();
        }
        return tasks;
    }

    private void persistUserNippoDefaults(
            AppUser user,
            String companyName,
            String reporterName,
            String studentCode,
            String teacherId
    ) {
        boolean changed = false;
        if (companyName != null && !companyName.isBlank() && !companyName.equals(user.getNippoCompanyName())) {
            user.setNippoCompanyName(companyName);
            changed = true;
        }
        if (reporterName != null && !reporterName.isBlank() && !reporterName.equals(user.getNippoJapaneseName())) {
            user.setNippoJapaneseName(reporterName);
            changed = true;
        }
        if (studentCode != null && !studentCode.isBlank() && !studentCode.equals(user.getNippoStudentCode())) {
            user.setNippoStudentCode(studentCode);
            changed = true;
        }
        if (teacherId != null && !teacherId.isBlank() && !teacherId.equals(user.getNippoTeacherId())) {
            user.setNippoTeacherId(teacherId);
            changed = true;
        }
        if (changed) {
            userRepository.save(user);
        }
    }

    private String formatTeacherQuickNippo(
            NippoRuleService.TeacherRuleBundle ruleBundle,
            LocalDate date,
            String companyName,
            String reporterName,
            String studentCode,
            String projectName,
            String workLocation,
            List<Map<String, String>> tasks,
            boolean hasNextDayPlan,
            String nextDayPlan,
            String issuesAndThoughts
    ) {
        String jpWeekday = date.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.JAPANESE);
        String dateOnly = String.format("%d年%02d月%02d日",
                date.getYear(), date.getMonthValue(), date.getDayOfMonth());
        String formattedDate = String.format("%s（%s）", dateOnly, jpWeekday);
        String companyLine = companyName.isBlank() ? "（未入力）" : companyName;
        boolean isKatsumata = "katsumata".equals(ruleBundle.id());

        StringBuilder sb = new StringBuilder();
        if (isKatsumata) {
            sb.append("日報（").append(dateOnly).append("）\n\n");
            sb.append("会社名：").append(companyLine).append("\n\n");
            sb.append("氏名：").append(reporterName).append("\n");
            if (!studentCode.isBlank()) {
                sb.append("\n学生番号：").append(studentCode).append("\n");
            }
            sb.append("\n");
        } else {
            sb.append("日報（").append(formattedDate).append("）\n");
            sb.append("宛先：").append(ruleBundle.labelJa()).append("\n");
            sb.append("会社名：").append(companyLine).append("\n");
            sb.append("氏名：").append(reporterName).append("\n");
            if (!studentCode.isBlank()) {
                sb.append("学生番号：").append(studentCode).append("\n");
            }
            if (!projectName.isBlank()) {
                sb.append("案件・担当：").append(projectName).append("（").append(workLocation).append("）\n");
            }
            sb.append("\n");
        }

        String resolvedPlan = !hasNextDayPlan
                ? "・特になし（明日の予定はありません）"
                : (nextDayPlan.isBlank() ? "・本日の振り返りを活かし、優先タスクを進めます。" : nextDayPlan);

        if (isKatsumata) {
            sb.append("業務内容\n");
            sb.append("| 時間 | 業務内容 | 詳細 | 備考 |\n");
            sb.append("| :--- | :--- | :--- | :--- |\n");
            for (Map<String, String> task : tasks) {
                String time = task.getOrDefault("timeSlot", "").isBlank() ? "—" : task.get("timeSlot");
                String title = formatTaskTitleForJapaneseTemplate(task.getOrDefault("task", ""));
                String progress = task.getOrDefault("progress", "");
                String assigner = task.getOrDefault("assigner", "");
                String goal = task.getOrDefault("goal", "");
                String note = task.getOrDefault("note", "");

                StringBuilder detail = new StringBuilder();
                if (!assigner.isBlank()) detail.append(assigner).append("の指示で対応しました。");
                if (!progress.isBlank()) detail.append("達成率").append(progress).append("。");
                if (!note.isBlank()) detail.append(note);
                if (detail.isEmpty()) detail.append("実施しました。");

                String goalCell = !goal.isBlank()
                        ? "目標：" + goal
                        : (progress.isBlank() ? "目標：記録なし" : "目標：達成率" + progress);
                sb.append("| ").append(escapePipe(time))
                        .append(" | ").append(escapePipe(title))
                        .append(" | ").append(escapePipe(detail.toString()))
                        .append(" | ").append(escapePipe(goalCell)).append(" |\n");
            }
            sb.append("\n感想・意見・提案（スタッフ）\n\n");
            sb.append(issuesAndThoughts.isBlank()
                    ? "本日は計画通りに業務を進めました。次回も目標達成に向けて丁寧に取り組みます。"
                    : issuesAndThoughts);
            if (hasNextDayPlan && !nextDayPlan.isBlank()) {
                sb.append("\n\n翌営業日の予定\n").append(nextDayPlan);
            }
        } else if ("izokami".equals(ruleBundle.id())) {
            sb.append("1. 業務内容\n");
            sb.append("| 時間 | 業務内容 | 詳細 | 備考 |\n");
            sb.append("| :--- | :--- | :--- | :--- |\n");
            for (Map<String, String> task : tasks) {
                String time = task.getOrDefault("timeSlot", "").isBlank() ? "—" : task.get("timeSlot");
                String title = formatTaskTitleForJapaneseTemplate(task.getOrDefault("task", ""));
                String progress = task.getOrDefault("progress", "");
                String assigner = task.getOrDefault("assigner", "");
                String goal = task.getOrDefault("goal", "");
                String note = task.getOrDefault("note", "");

                StringBuilder detail = new StringBuilder();
                if (!assigner.isBlank()) detail.append("依頼者：").append(assigner).append("／");
                detail.append(progress.isBlank() ? "実施済み" : "達成率" + progress);
                if (!note.isBlank()) detail.append("／").append(note);

                String goalCell = !goal.isBlank()
                        ? "目標：" + goal
                        : (progress.isBlank() ? "目標：記録なし" : "目標：達成率" + progress);
                sb.append("| ").append(escapePipe(time))
                        .append(" | ").append(escapePipe(title))
                        .append(" | ").append(escapePipe(detail.toString()))
                        .append(" | ").append(escapePipe(goalCell)).append(" |\n");
            }
            sb.append("\n2. 感想・意見・提案（スタッフ）\n");
            sb.append(issuesAndThoughts.isBlank()
                    ? "本日は計画通りに業務を進めました。次回も目標達成に向けて丁寧に取り組みます。"
                    : issuesAndThoughts).append("\n\n");
            sb.append("3. 翌営業日の予定\n");
            sb.append(resolvedPlan);
        } else {
            sb.append("1. 本日の業務内容\n");
            for (int i = 0; i < tasks.size(); i++) {
                Map<String, String> task = tasks.get(i);
                String time = task.getOrDefault("timeSlot", "");
                String title = formatTaskTitleForJapaneseTemplate(task.getOrDefault("task", ""));
                String progress = task.getOrDefault("progress", "");
                String assigner = task.getOrDefault("assigner", "");
                String goal = task.getOrDefault("goal", "");
                String note = task.getOrDefault("note", "");

                sb.append(i + 1).append(". ");
                if (!time.isBlank()) sb.append("[").append(time).append("] ");
                sb.append(title);
                if (!progress.isBlank()) sb.append("（達成率：").append(progress).append("）");
                sb.append("\n");
                if (!assigner.isBlank()) sb.append("   ・依頼者：").append(assigner).append("\n");
                if (!goal.isBlank()) sb.append("   ・目標：").append(goal).append("\n");
                if (!note.isBlank()) sb.append("   ・詳細：").append(note).append("\n");
            }
            sb.append("\n2. 課題・気づき・所感\n");
            sb.append(issuesAndThoughts.isBlank() ? "特記事項なし。計画通りに進行しました。" : issuesAndThoughts).append("\n\n");
            sb.append("3. 翌営業日の予定\n");
            sb.append(resolvedPlan).append("\n\n");
            sb.append("以上、よろしくお願いいたします。\n").append(reporterName);
        }
        return sb.toString();
    }

    /**
     * Automatically computes percentage achievement (達成率) from initial goal and actual result text.
     * Returns empty string when neither contains concrete numbers or completion keywords.
     */
    public static String computeAchievementProgress(String rawGoal, String rawActual) {
        String goal = rawGoal == null ? "" : rawGoal.trim();
        String actual = rawActual == null ? "" : rawActual.trim();
        if (goal.isBlank() && actual.isBlank()) {
            return "";
        }

        // Strip timestamps (09:00) and dates after "ngày" (ngày 22/12) before scanning numbers
        String cleanActual = stripDatesAndTimes(actual);
        String cleanGoal = stripDatesAndTimes(goal);

        // 1. Direct ratio inside actual result, e.g. "12/15 câu" -> 80%
        java.util.regex.Matcher ratioMatcher = java.util.regex.Pattern
                .compile("(\\d+(?:[.,]\\d+)?)\\s*/\\s*(\\d+(?:[.,]\\d+)?)")
                .matcher(cleanActual);
        if (ratioMatcher.find()) {
            double num = parseDecimal(ratioMatcher.group(1));
            double den = parseDecimal(ratioMatcher.group(2));
            if (den > 0 && num >= 0 && num <= den * 2) {
                int pct = (int) Math.min(100L, Math.max(0L, Math.round((num * 100.0) / den)));
                return pct + "%";
            }
        }

        // 2. Explicit percentage in actual result, e.g. "đạt 85%"
        java.util.regex.Matcher pctMatcher = java.util.regex.Pattern
                .compile("(\\d{1,3}(?:[.,]\\d+)?)\\s*[%％]")
                .matcher(cleanActual);
        if (pctMatcher.find()) {
            double val = parseDecimal(pctMatcher.group(1));
            if (val >= 0 && val <= 200) {
                int pct = (int) Math.min(100L, Math.max(0L, Math.round(val)));
                return pct + "%";
            }
        }

        // 3. Compare numeric target in goal vs numeric outcome in actual
        Double goalNum = extractPrimaryMetric(cleanGoal);
        Double actualNum = extractPrimaryMetric(cleanActual);
        if (goalNum != null && actualNum != null && goalNum > 0 && actualNum >= 0) {
            int pct = (int) Math.min(100L, Math.max(0L, Math.round((actualNum * 100.0) / goalNum)));
            return pct + "%";
        }

        // 4. Deterministic completion keywords in actual result
        String lowerActual = cleanActual.toLowerCase(Locale.ROOT);
        if (lowerActual.contains("chưa làm") || lowerActual.contains("chưa hoàn thành")
                || lowerActual.contains("hủy") || lowerActual.contains("bị hoãn")
                || lowerActual.contains("未完了") || lowerActual.contains("中止")) {
            return "0%";
        }
        if (lowerActual.contains("hoàn thành") || lowerActual.contains("hoàn tất")
                || lowerActual.contains("xong hết") || lowerActual.contains("đạt hết")
                || lowerActual.contains("đầy đủ") || lowerActual.contains("tất cả")
                || lowerActual.contains("完了") || lowerActual.contains("達成")
                || lowerActual.contains("問題なし") || lowerActual.contains("順調")) {
            return "100%";
        }

        return "";
    }

    private static String stripDatesAndTimes(String text) {
        if (text == null || text.isBlank()) return "";
        return text
                .replaceAll("\\b\\d{1,2}\\s*[:：]\\s*\\d{2}\\b", " ")
                .replaceAll("(?i)(ngày|date)\\s*\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?", " ")
                .replaceAll("\\b20\\d{2}年\\d{1,2}月\\d{1,2}日\\b", " ");
    }

    private static Double extractPrimaryMetric(String text) {
        if (text == null || text.isBlank()) return null;
        // Prefer numerator if phrase contains "15/15" or number with unit
        java.util.regex.Matcher unitMatcher = java.util.regex.Pattern
                .compile("(\\d+(?:[.,]\\d+)?)\\s*(?:câu|bài|em|bạn|học viên|tts|người|điểm|mục|hồ sơ|case|file|phần|khách|lần|trang|問|名|人|点|件|枚|個|ページ|課|%)",
                        java.util.regex.Pattern.CASE_INSENSITIVE | java.util.regex.Pattern.UNICODE_CASE)
                .matcher(text);
        if (unitMatcher.find()) {
            return parseDecimal(unitMatcher.group(1));
        }
        java.util.regex.Matcher numMatcher = java.util.regex.Pattern
                .compile("(?<!\\d)(\\d+(?:[.,]\\d+)?)(?!\\d)")
                .matcher(text);
        while (numMatcher.find()) {
            double candidate = parseDecimal(numMatcher.group(1));
            if (candidate >= 0 && candidate < 10_000) {
                return candidate;
            }
        }
        return null;
    }

    private static double parseDecimal(String raw) {
        try {
            return Double.parseDouble(raw.replace(',', '.'));
        } catch (NumberFormatException ex) {
            return -1;
        }
    }

    private static String escapePipe(String value) {
        return value == null ? "" : value.replace("|", "｜").replace("\n", " ");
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
