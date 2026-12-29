package com.example.it_jp_interview_server.career.service;

import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class NippoRuleService {
    private static final Logger log = LoggerFactory.getLogger(NippoRuleService.class);

    public record TeacherMetadata(
            String id,
            String labelJa,
            String readingJa,
            String romaji,
            String shortRuleVi,
            boolean emphasizeGoalsAndAssigner
    ) {}

    public record TeacherRuleBundle(
            String id,
            String labelJa,
            String readingJa,
            String romaji,
            String shortRuleVi,
            boolean emphasizeGoalsAndAssigner,
            boolean hasRuleFile,
            List<String> fileNames,
            String ruleText,
            String sampleText
    ) {}

    private static final List<TeacherMetadata> KNOWN_TEACHERS = List.of(
            new TeacherMetadata(
                    "katsumata",
                    "勝俣 先生",
                    "かつまた",
                    "Katsumata",
                    "Đủ 7 bước logic (Việc chính → Người giao → Mục đích → Mục tiêu số → Kết quả % → Nguyên nhân/Điểm tốt → Hành động tiếp theo).",
                    true
            ),
            new TeacherMetadata(
                    "shiho",
                    "志保 先生",
                    "しほ",
                    "Shiho",
                    "Gắn rõ việc làm với mục đích, nêu phản ứng/thay đổi của người học và hướng cải thiện cụ thể buổi tới.",
                    false
            ),
            new TeacherMetadata(
                    "itoga",
                    "糸賀 先生",
                    "いとが",
                    "Itoga",
                    "Rõ phân bổ thời gian, mức độ hoàn thành so với kế hoạch và đầu mối báo cáo・trao đổi (報連相).",
                    false
            ),
            new TeacherMetadata(
                    "izokami",
                    "磯上 先生",
                    "いぞかみ",
                    "Izokami",
                    "Đối chiếu mục tiêu định lượng ↔ kết quả thực tế, phân tích nguyên nhân cụ thể và kế hoạch hành động tiếp theo.",
                    true
            ),
            new TeacherMetadata(
                    "kubota",
                    "久保田 先生",
                    "くぼた",
                    "Kubota",
                    "Bố cục 4 phần gọn gàng (Nội dung ・ Thành quả ・ Vấn đề ・ Việc ngày mai), chú trọng phối hợp tại hiện trường.",
                    false
            )
    );

    private static final Map<String, TeacherMetadata> KNOWN_BY_ID;

    static {
        Map<String, TeacherMetadata> index = new LinkedHashMap<>();
        for (TeacherMetadata item : KNOWN_TEACHERS) {
            index.put(item.id(), item);
        }
        KNOWN_BY_ID = Map.copyOf(index);
    }

    private final PathMatchingResourcePatternResolver resourceResolver = new PathMatchingResourcePatternResolver();
    private final ProtectedDatasetService datasetService;
    private volatile Path customRuleDir;

    public NippoRuleService(
            @Value("${app.nippo.rule-dir:}") String configuredRuleDir,
            ProtectedDatasetService datasetService
    ) {
        this.datasetService = datasetService;
        if (configuredRuleDir != null && !configuredRuleDir.isBlank()) {
            this.customRuleDir = Paths.get(configuredRuleDir.trim());
        }
    }

    public void setRuleDirForTesting(Path dir) {
        this.customRuleDir = dir;
    }

    public List<Map<String, Object>> listTeacherSummaries() {
        Map<String, TeacherRuleBundle> all = loadAllRules();
        List<Map<String, Object>> result = new ArrayList<>();
        for (TeacherRuleBundle bundle : all.values()) {
            Map<String, Object> dto = new LinkedHashMap<>();
            dto.put("id", bundle.id());
            dto.put("labelJa", bundle.labelJa());
            dto.put("readingJa", bundle.readingJa());
            dto.put("romaji", bundle.romaji());
            dto.put("displayTitleJa", bundle.labelJa() + "（" + bundle.readingJa() + "・" + bundle.romaji() + "）");
            dto.put("shortRuleVi", bundle.shortRuleVi());
            dto.put("emphasizeGoalsAndAssigner", bundle.emphasizeGoalsAndAssigner());
            dto.put("hasRuleFile", bundle.hasRuleFile());
            dto.put("fileNames", bundle.fileNames());
            result.add(dto);
        }
        return result;
    }

    public boolean isValidTeacherId(String rawId) {
        if (rawId == null || rawId.isBlank()) return false;
        String clean = rawId.trim().toLowerCase(Locale.ROOT);
        return loadAllRules().containsKey(clean);
    }

    public TeacherRuleBundle getTeacherRule(String rawId) {
        String id = rawId == null ? "" : rawId.trim().toLowerCase(Locale.ROOT);
        Map<String, TeacherRuleBundle> all = loadAllRules();
        TeacherRuleBundle bundle = all.get(id);
        if (bundle == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Không tìm thấy quy tắc Nippo cho giáo viên đã chọn.");
        }
        return bundle;
    }

    public Map<String, TeacherRuleBundle> loadAllRules() {
        Map<String, Map<String, String>> filesByTeacher = new LinkedHashMap<>();

        // 1. Load defaults bundled inside classpath JAR first
        loadFromClasspath(filesByTeacher);

        // 2. Load rules stored in MySQL (`protected_datasets`) when nippo_rule is gitignored in production
        loadFromDatabase(filesByTeacher);

        // 3. Overlay local filesystem directory (nippo_rule/) so edits to .txt take effect immediately
        Path fsRoot = resolveFilesystemRoot();
        if (fsRoot != null) {
            loadFromFilesystem(fsRoot, filesByTeacher);
        }

        // Assemble ordered result: known teachers first, then any custom folders sorted alphabetically
        Map<String, TeacherRuleBundle> ordered = new LinkedHashMap<>();
        Set<String> allIds = new LinkedHashSet<>();
        for (TeacherMetadata known : KNOWN_TEACHERS) {
            allIds.add(known.id());
        }
        filesByTeacher.keySet().stream().sorted().forEach(allIds::add);

        for (String id : allIds) {
            Map<String, String> teacherFiles = filesByTeacher.getOrDefault(id, Map.of());
            TeacherMetadata meta = KNOWN_BY_ID.getOrDefault(id, fallbackMetadata(id));
            StringBuilder rulesBuilder = new StringBuilder();
            StringBuilder samplesBuilder = new StringBuilder();
            List<String> fileNames = new ArrayList<>();

            teacherFiles.entrySet().stream()
                    .sorted(Map.Entry.comparingByKey())
                    .forEach(entry -> {
                        String fileName = entry.getKey();
                        String content = entry.getValue();
                        fileNames.add(fileName);
                        String lower = fileName.toLowerCase(Locale.ROOT);
                        if (lower.contains("sample") || lower.contains("example") || lower.contains("mau")) {
                            if (!samplesBuilder.isEmpty()) samplesBuilder.append("\n\n");
                            samplesBuilder.append("--- ").append(fileName).append(" ---\n").append(content.trim());
                        } else {
                            if (!rulesBuilder.isEmpty()) rulesBuilder.append("\n\n");
                            rulesBuilder.append("--- ").append(fileName).append(" ---\n").append(content.trim());
                        }
                    });

            String ruleText = rulesBuilder.toString().trim();
            String sampleText = samplesBuilder.toString().trim();
            boolean hasFiles = !ruleText.isBlank() || !sampleText.isBlank();

            ordered.put(id, new TeacherRuleBundle(
                    meta.id(),
                    meta.labelJa(),
                    meta.readingJa(),
                    meta.romaji(),
                    meta.shortRuleVi(),
                    meta.emphasizeGoalsAndAssigner(),
                    hasFiles,
                    List.copyOf(fileNames),
                    ruleText,
                    sampleText
            ));
        }

        return ordered;
    }

    private void loadFromDatabase(Map<String, Map<String, String>> filesByTeacher) {
        if (datasetService == null) return;
        for (ProtectedDatasetService.CachedDataset ds : datasetService.findByCategory("nippo_rule")) {
            String key = ds.datasetKey();
            if (key == null || !key.startsWith("nippo_rule/")) continue;
            String tail = key.substring("nippo_rule/".length());
            String[] parts = tail.split("/", 2);
            if (parts.length < 2) continue;
            String teacher = parts[0].trim().toLowerCase(Locale.ROOT);
            String filename = parts[1].trim();
            if (teacher.isBlank() || filename.isBlank()) continue;
            filesByTeacher
                    .computeIfAbsent(teacher, k -> new LinkedHashMap<>())
                    .putIfAbsent(filename, ds.content());
        }
    }

    private void loadFromClasspath(Map<String, Map<String, String>> filesByTeacher) {
        try {
            Resource[] resources = resourceResolver.getResources("classpath*:nippo_rule/*/*.txt");
            for (Resource resource : resources) {
                if (!resource.isReadable()) continue;
                String description = resource.getDescription();
                String uriString = safeUriString(resource);
                String[] extracted = extractTeacherAndFilename(uriString, resource.getFilename());
                if (extracted == null) {
                    log.debug("Skipping unmatched nippo_rule classpath resource: {}", description);
                    continue;
                }
                try (InputStream in = resource.getInputStream()) {
                    String content = new String(in.readAllBytes(), StandardCharsets.UTF_8);
                    filesByTeacher
                            .computeIfAbsent(extracted[0], key -> new LinkedHashMap<>())
                            .put(extracted[1], content);
                }
            }
        } catch (IOException ex) {
            log.warn("Failed to scan classpath nippo_rule directory: {}", ex.getMessage());
        }
    }

    private void loadFromFilesystem(Path rootDir, Map<String, Map<String, String>> filesByTeacher) {
        try (Stream<Path> dirs = Files.list(rootDir)) {
            dirs.filter(Files::isDirectory)
                    .sorted(Comparator.comparing(p -> p.getFileName().toString()))
                    .forEach(teacherDir -> {
                        String rawName = teacherDir.getFileName().toString().trim().toLowerCase(Locale.ROOT);
                        if (rawName.isBlank() || rawName.startsWith(".")) return;
                        Map<String, String> bucket = filesByTeacher.computeIfAbsent(rawName, key -> new LinkedHashMap<>());
                        try (Stream<Path> files = Files.list(teacherDir)) {
                            files.filter(Files::isRegularFile)
                                    .filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".txt"))
                                    .sorted(Comparator.comparing(p -> p.getFileName().toString()))
                                    .forEach(filePath -> {
                                        try {
                                            String content = Files.readString(filePath, StandardCharsets.UTF_8);
                                            bucket.put(filePath.getFileName().toString(), content);
                                        } catch (IOException ex) {
                                            log.warn("Cannot read Nippo rule file {}: {}", filePath, ex.getMessage());
                                        }
                                    });
                        } catch (IOException ex) {
                            log.warn("Cannot list Nippo rule folder {}: {}", teacherDir, ex.getMessage());
                        }
                    });
        } catch (IOException ex) {
            log.warn("Cannot inspect filesystem nippo_rule directory {}: {}", rootDir, ex.getMessage());
        }
    }

    private Path resolveFilesystemRoot() {
        List<Path> candidates = new ArrayList<>();
        if (customRuleDir != null) {
            candidates.add(customRuleDir);
        }
        candidates.add(Paths.get("nippo_rule"));
        candidates.add(Paths.get("it_jp_interview_server", "nippo_rule"));
        candidates.add(Paths.get("..", "nippo_rule"));

        for (Path candidate : candidates) {
            if (Files.isDirectory(candidate)) {
                return candidate.toAbsolutePath().normalize();
            }
        }
        return null;
    }

    private static String safeUriString(Resource resource) {
        try {
            return resource.getURI().toString();
        } catch (IOException ex) {
            return resource.getDescription();
        }
    }

    private static String[] extractTeacherAndFilename(String uriString, String fallbackFilename) {
        if (uriString == null) return null;
        String normalized = uriString.replace('\\', '/');
        int idx = normalized.lastIndexOf("/nippo_rule/");
        if (idx < 0) return null;
        String tail = normalized.substring(idx + "/nippo_rule/".length());
        String[] parts = tail.split("/");
        if (parts.length < 2) return null;
        String teacher = parts[0].trim().toLowerCase(Locale.ROOT);
        String filename = (fallbackFilename != null && !fallbackFilename.isBlank()) ? fallbackFilename : parts[1];
        if (teacher.isBlank() || !filename.toLowerCase(Locale.ROOT).endsWith(".txt")) return null;
        return new String[]{teacher, filename};
    }

    private static TeacherMetadata fallbackMetadata(String id) {
        String title = id.isEmpty() ? "先生" : Character.toUpperCase(id.charAt(0)) + id.substring(1) + " 先生";
        return new TeacherMetadata(
                id,
                title,
                id,
                id,
                "Áp dụng theo file quy tắc trong thư mục nippo_rule/" + id + ".",
                false
        );
    }
}
