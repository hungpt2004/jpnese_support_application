package com.example.it_jp_interview_server.shared.service;

import com.example.it_jp_interview_server.shared.domain.ProtectedDataset;
import com.example.it_jp_interview_server.shared.persistence.ProtectedDatasetRepository;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Loads protected Japanese learning datasets (JLPT Mock/SpeedMaster, Kanji, Grammar, Nippo rules)
 * from classpath/local files when present, falling back transparently to MySQL (`protected_datasets`)
 * when those files are excluded from Git/Docker via `.gitignore`.
 */
@Service
public class ProtectedDatasetService {
    private static final Logger log = LoggerFactory.getLogger(ProtectedDatasetService.class);

    public record CachedDataset(
            String datasetKey,
            String category,
            String contentType,
            String content,
            String sha256
    ) {}

    public record SyncReport(int updated, int unchanged, int missing, List<String> syncedKeys) {}

    private static final List<String> JLPT_KEYS = List.of(
            "jlpt/jlpt_n2_2025_07.json",
            "jlpt/speedmaster_n2_jissen.json",
            "jlpt/speedmaster_n2_mock.json",
            "jlpt/jlpt_exams.json"
    );

    private static final List<String> KANJI_KEYS = List.of(
            "kanji/kanji_catalog.json",
            "kanji/kanji_compounds.json",
            "kanji/kanji_examples.json"
    );

    private static final List<String> GRAMMAR_FILES = List.of(
            "grammar-n1.json",
            "grammar-n2.json",
            "grammar-n3.json",
            "grammar-n4.json",
            "grammar-n5.json"
    );

    private final ProtectedDatasetRepository repository;
    private final ConcurrentHashMap<String, CachedDataset> memoryCache = new ConcurrentHashMap<>();
    private final PathMatchingResourcePatternResolver resourceResolver = new PathMatchingResourcePatternResolver();

    public ProtectedDatasetService(ProtectedDatasetRepository repository) {
        this.repository = repository;
    }

    public Optional<String> findContent(String datasetKey, String... classpathCandidates) {
        return findCached(datasetKey, classpathCandidates).map(CachedDataset::content);
    }

    public Optional<CachedDataset> findCached(String datasetKey, String... classpathCandidates) {
        if (datasetKey == null || datasetKey.isBlank()) return Optional.empty();
        CachedDataset inMem = memoryCache.get(datasetKey);
        if (inMem != null) {
            return Optional.of(inMem);
        }

        if (classpathCandidates != null) {
            for (String cp : classpathCandidates) {
                if (cp == null || cp.isBlank()) continue;
                ClassPathResource res = new ClassPathResource(cp);
                if (res.exists()) {
                    try (InputStream in = res.getInputStream()) {
                        String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
                        CachedDataset cached = new CachedDataset(
                                datasetKey,
                                inferCategory(datasetKey),
                                inferContentType(datasetKey),
                                text,
                                sha256Hex(text)
                        );
                        memoryCache.put(datasetKey, cached);
                        return Optional.of(cached);
                    } catch (IOException ex) {
                        log.warn("Failed to read classpath resource {}: {}", cp, ex.getMessage());
                    }
                }
            }
        }

        try {
            Optional<ProtectedDataset> dbRow = repository.findByDatasetKey(datasetKey);
            if (dbRow.isPresent()) {
                ProtectedDataset row = dbRow.get();
                CachedDataset cached = new CachedDataset(
                        row.getDatasetKey(),
                        row.getCategory(),
                        row.getContentType(),
                        row.getContentText(),
                        row.getContentSha256()
                );
                memoryCache.put(datasetKey, cached);
                return Optional.of(cached);
            }
        } catch (Exception ex) {
            log.warn("Failed to read dataset '{}' from MySQL: {}", datasetKey, ex.getMessage());
        }
        return Optional.empty();
    }

    public List<CachedDataset> findByCategory(String category) {
        if (category == null || category.isBlank()) return List.of();
        try {
            List<ProtectedDataset> rows = repository.findByCategoryOrderByDatasetKeyAsc(category);
            List<CachedDataset> out = new ArrayList<>(rows.size());
            for (ProtectedDataset row : rows) {
                CachedDataset cached = new CachedDataset(
                        row.getDatasetKey(),
                        row.getCategory(),
                        row.getContentType(),
                        row.getContentText(),
                        row.getContentSha256()
                );
                memoryCache.put(row.getDatasetKey(), cached);
                out.add(cached);
            }
            return out;
        } catch (Exception ex) {
            log.warn("Failed to list category '{}' from MySQL: {}", category, ex.getMessage());
            return List.of();
        }
    }

    @Transactional
    public boolean upsertDataset(String datasetKey, String category, String contentType, String contentText) {
        String safeContent = contentText == null ? "" : contentText;
        String sha = sha256Hex(safeContent);
        ProtectedDataset entity = repository.findByDatasetKey(datasetKey).orElse(null);
        if (entity != null && sha.equals(entity.getContentSha256())) {
            memoryCache.put(datasetKey, new CachedDataset(datasetKey, category, contentType, safeContent, sha));
            return false;
        }
        if (entity == null) {
            entity = new ProtectedDataset();
            entity.setDatasetKey(datasetKey);
        }
        entity.setCategory(category);
        entity.setContentType(contentType);
        entity.setContentText(safeContent);
        entity.setContentSha256(sha);
        entity.setUpdatedAt(Instant.now());
        repository.save(entity);
        memoryCache.put(datasetKey, new CachedDataset(datasetKey, category, contentType, safeContent, sha));
        return true;
    }

    @Transactional
    public SyncReport syncAllLocalDatasets() {
        int updated = 0;
        int unchanged = 0;
        int missing = 0;
        List<String> syncedKeys = new ArrayList<>();

        for (String key : JLPT_KEYS) {
            String content = readLocalOrClasspath("src/main/resources/" + key, key);
            if (content == null) {
                missing++;
                continue;
            }
            if (upsertDataset(key, "jlpt", "application/json", content)) updated++;
            else unchanged++;
            syncedKeys.add(key);
        }

        for (String key : KANJI_KEYS) {
            String content = readLocalOrClasspath("src/main/resources/" + key, key);
            if (content == null) {
                missing++;
                continue;
            }
            if (upsertDataset(key, "kanji", "application/json", content)) updated++;
            else unchanged++;
            syncedKeys.add(key);
        }

        for (String file : GRAMMAR_FILES) {
            String key = "grammar/" + file;
            String content = readLocalOrClasspath(
                    "src/main/resources/static/modules/grammar/" + file,
                    "static/modules/grammar/" + file,
                    "static/data/" + file
            );
            if (content == null) {
                continue;
            }
            if (upsertDataset(key, "grammar", "application/json", content)) updated++;
            else unchanged++;
            syncedKeys.add(key);
        }

        Map<String, String> nippoFiles = collectLocalNippoRules();
        for (Map.Entry<String, String> entry : nippoFiles.entrySet()) {
            String key = entry.getKey();
            if (upsertDataset(key, "nippo_rule", "text/plain", entry.getValue())) updated++;
            else unchanged++;
            syncedKeys.add(key);
        }

        log.info("Protected datasets sync finished: updated={}, unchanged={}, missing={}", updated, unchanged, missing);
        return new SyncReport(updated, unchanged, missing, List.copyOf(syncedKeys));
    }

    private Map<String, String> collectLocalNippoRules() {
        Map<String, String> collected = new LinkedHashMap<>();
        try {
            Resource[] resources = resourceResolver.getResources("classpath*:nippo_rule/*/*.txt");
            for (Resource r : resources) {
                if (!r.isReadable()) continue;
                String uri = safeUriString(r).replace('\\', '/');
                int idx = uri.lastIndexOf("/nippo_rule/");
                if (idx < 0) continue;
                String tail = uri.substring(idx + "/nippo_rule/".length());
                String[] parts = tail.split("/");
                if (parts.length < 2) continue;
                String teacher = parts[0].trim().toLowerCase(Locale.ROOT);
                String file = (r.getFilename() != null && !r.getFilename().isBlank()) ? r.getFilename() : parts[1];
                if (teacher.isBlank() || !file.toLowerCase(Locale.ROOT).endsWith(".txt")) continue;
                try (InputStream in = r.getInputStream()) {
                    collected.put("nippo_rule/" + teacher + "/" + file, new String(in.readAllBytes(), StandardCharsets.UTF_8));
                }
            }
        } catch (IOException ex) {
            log.debug("No classpath nippo_rule files scanned: {}", ex.getMessage());
        }

        for (String dirCandidate : List.of("nippo_rule", "it_jp_interview_server/nippo_rule", "../nippo_rule")) {
            Path root = Paths.get(dirCandidate);
            if (!Files.isDirectory(root)) continue;
            try (Stream<Path> dirs = Files.list(root)) {
                dirs.filter(Files::isDirectory).sorted(Comparator.comparing(p -> p.getFileName().toString())).forEach(td -> {
                    String teacher = td.getFileName().toString().trim().toLowerCase(Locale.ROOT);
                    if (teacher.isBlank() || teacher.startsWith(".")) return;
                    try (Stream<Path> files = Files.list(td)) {
                        files.filter(Files::isRegularFile)
                                .filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".txt"))
                                .sorted(Comparator.comparing(p -> p.getFileName().toString()))
                                .forEach(fp -> {
                                    try {
                                        collected.put(
                                                "nippo_rule/" + teacher + "/" + fp.getFileName(),
                                                Files.readString(fp, StandardCharsets.UTF_8)
                                        );
                                    } catch (IOException ignored) {}
                                });
                    } catch (IOException ignored) {}
                });
            } catch (IOException ignored) {}
            break;
        }
        return collected;
    }

    private String readLocalOrClasspath(String localRelPath, String... classpathCandidates) {
        for (String prefix : List.of("", "it_jp_interview_server/")) {
            Path p = Paths.get(prefix + localRelPath);
            if (Files.isRegularFile(p)) {
                try {
                    return Files.readString(p, StandardCharsets.UTF_8);
                } catch (IOException ex) {
                    log.warn("Cannot read local dataset {}: {}", p, ex.getMessage());
                }
            }
        }
        for (String cp : classpathCandidates) {
            ClassPathResource res = new ClassPathResource(cp);
            if (res.exists()) {
                try (InputStream in = res.getInputStream()) {
                    return new String(in.readAllBytes(), StandardCharsets.UTF_8);
                } catch (IOException ex) {
                    log.warn("Cannot read classpath dataset {}: {}", cp, ex.getMessage());
                }
            }
        }
        return null;
    }

    private static String inferCategory(String key) {
        int slash = key.indexOf('/');
        return slash > 0 ? key.substring(0, slash) : "general";
    }

    private static String inferContentType(String key) {
        return key.endsWith(".json") ? "application/json" : "text/plain";
    }

    private static String safeUriString(Resource resource) {
        try {
            return resource.getURI().toString();
        } catch (IOException ex) {
            return resource.getDescription();
        }
    }

    private static String sha256Hex(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
