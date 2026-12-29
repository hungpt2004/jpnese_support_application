package com.example.it_jp_interview_server.kanji.service;

import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;
import com.example.it_jp_interview_server.vocabulary.domain.VocabularyEntry;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * JLPT N5-N1 Kanji learning service:
 * - Loads bundled 2,211 JLPT Kanji catalog & Vietnamese compound words from classpath (0ms lookup, strong ETag)
 * - Proxies & caches official KanjiVG stroke order SVGs (CC BY-SA 3.0) via ExternalHttpFetchService
 * - Proxies Japanese handwriting recognition (Google Input Tools ja-t-i0-handwrit) with graceful fallback
 * - Enriches Kanji detail with user's own vocabulary entries & cached Jisho compounds for rare N1 Kanji
 */
@Service
public class KanjiCatalogService {
    private static final Logger log = LoggerFactory.getLogger(KanjiCatalogService.class);
    private static final String SVG_SOURCE_KEY = "kanjivg-svg";
    private static final String JISHO_COMPOUNDS_SOURCE_KEY = "kanji-jisho-compounds";
    private static final int MAX_SVG_CACHE = 1500;
    private static final int MAX_COMPOUND_FALLBACK_CACHE = 300;
    private static final Pattern XML_PROLOG_OR_DOCTYPE = Pattern.compile("(?is)<\\?xml[^>]*\\?>|<!DOCTYPE[^\\[]*(?:\\[[^\\]]*\\])?>|<!--.*?-->");
    private static final Pattern DANGEROUS_SVG_TAGS = Pattern.compile("(?is)<script\\b[^>]*>.*?</script>");

    public record CatalogPayload(String json, String etag, int total, Map<String, Integer> counts) {
    }

    public record SvgResult(String svg, String etag, boolean found) {
    }

    private final ObjectMapper objectMapper;
    private final ExternalHttpFetchService httpFetchService;
    private final VocabularyEntryRepository vocabularyRepository;

    private final List<Map<String, Object>> catalogList;
    private final Map<String, Map<String, Object>> catalogByChar;
    private final Map<String, List<Map<String, Object>>> compoundsByChar;
    private final CatalogPayload catalogPayload;

    private final ConcurrentHashMap<String, SvgResult> svgCache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, List<Map<String, Object>>> jishoCompoundsCache = new ConcurrentHashMap<>();

    private volatile String kanjivgBaseUrl;
    private volatile String handwritingUrl;
    private volatile String jishoBaseUrl;

    public KanjiCatalogService(
            ObjectMapper objectMapper,
            ExternalHttpFetchService httpFetchService,
            VocabularyEntryRepository vocabularyRepository,
            ProtectedDatasetService datasetService,
            @Value("${app.kanji.kanjivg-base-url:https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg@master/kanji}") String kanjivgBaseUrl,
            @Value("${app.kanji.handwriting-url:https://inputtools.google.com/request?itc=ja-t-i0-handwrit&app=translate}") String handwritingUrl,
            @Value("${app.dictionary.jisho-base-url:https://jisho.org}") String jishoBaseUrl
    ) {
        this.objectMapper = objectMapper;
        this.httpFetchService = httpFetchService;
        this.vocabularyRepository = vocabularyRepository;
        this.kanjivgBaseUrl = trimTrailingSlash(kanjivgBaseUrl);
        this.handwritingUrl = handwritingUrl == null ? "" : handwritingUrl.trim();
        this.jishoBaseUrl = trimTrailingSlash(jishoBaseUrl);

        List<Map<String, Object>> loadedCatalog = loadCatalog(objectMapper, datasetService);
        Map<String, List<Map<String, Object>>> loadedCompounds = loadCompounds(objectMapper, datasetService);

        this.catalogList = Collections.unmodifiableList(loadedCatalog);
        Map<String, Map<String, Object>> byChar = new LinkedHashMap<>(loadedCatalog.size() * 2);
        Map<String, Integer> counts = new LinkedHashMap<>();
        counts.put("5", 0);
        counts.put("4", 0);
        counts.put("3", 0);
        counts.put("2", 0);
        counts.put("1", 0);

        for (Map<String, Object> item : loadedCatalog) {
            String k = stringVal(item.get("k"));
            if (!k.isEmpty()) {
                byChar.put(k, item);
            }
            int lv = intVal(item.get("lv"), 0);
            if (lv >= 1 && lv <= 5) {
                counts.merge(String.valueOf(lv), 1, Integer::sum);
            }
        }
        this.catalogByChar = Collections.unmodifiableMap(byChar);
        this.compoundsByChar = Collections.unmodifiableMap(loadedCompounds);

        Map<String, Object> wrapper = new LinkedHashMap<>();
        wrapper.put("total", loadedCatalog.size());
        wrapper.put("counts", counts);
        wrapper.put("items", loadedCatalog);
        String json;
        try {
            json = objectMapper.writeValueAsString(wrapper);
        } catch (Exception ex) {
            json = "{\"total\":0,\"counts\":{},\"items\":[]}";
        }
        String etag = "\"kanji-cat-" + sha256Short(json) + "\"";
        this.catalogPayload = new CatalogPayload(json, etag, loadedCatalog.size(), Collections.unmodifiableMap(counts));
        log.info("Loaded JLPT Kanji catalog: {} characters ({} with bundled Vietnamese compounds)",
                loadedCatalog.size(), loadedCompounds.size());
    }

    public void setKanjivgBaseUrlForTesting(String url) {
        this.kanjivgBaseUrl = trimTrailingSlash(url);
        this.svgCache.clear();
    }

    public void setHandwritingUrlForTesting(String url) {
        this.handwritingUrl = url == null ? "" : url.trim();
    }

    public void setJishoBaseUrlForTesting(String url) {
        this.jishoBaseUrl = trimTrailingSlash(url);
        this.jishoCompoundsCache.clear();
    }

    public CatalogPayload getCatalogPayload() {
        return catalogPayload;
    }

    public List<Map<String, Object>> getCatalogList() {
        return catalogList;
    }

    public Map<String, Object> getCatalogItem(String ch) {
        String single = extractSingleCharacter(ch);
        return single.isEmpty() ? null : catalogByChar.get(single);
    }

    public boolean isValidKanjiChar(String raw) {
        String single = extractSingleCharacter(raw);
        if (single.isEmpty()) return false;
        if (catalogByChar.containsKey(single)) return true;
        int cp = single.codePointAt(0);
        return (cp >= 0x4E00 && cp <= 0x9FFF)
                || (cp >= 0x3400 && cp <= 0x4DBF)
                || (cp >= 0xF900 && cp <= 0xFAFF);
    }

    public String extractSingleCharacter(String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "";
        int cp = trimmed.codePointAt(0);
        return new String(Character.toChars(cp));
    }

    public String toKanjiVgHex(String ch) {
        String single = extractSingleCharacter(ch);
        if (single.isEmpty()) return "";
        return String.format(Locale.ROOT, "%05x", single.codePointAt(0));
    }

    public Map<String, Object> getKanjiDetail(String rawKanji, Long userId) {
        String ch = extractSingleCharacter(rawKanji);
        Map<String, Object> entry = catalogByChar.get(ch);
        String hex = toKanjiVgHex(ch);

        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("kanji", ch);
        detail.put("inCatalog", entry != null);
        detail.put("level", entry != null ? intVal(entry.get("lv"), 0) : 0);
        detail.put("hanViet", entry != null ? stringVal(entry.get("hv")) : "");
        detail.put("hanVietAll", entry != null && entry.get("hva") instanceof List<?> list ? list : List.of());
        detail.put("onyomi", entry != null && entry.get("on") instanceof List<?> list ? list : List.of());
        detail.put("kunyomi", entry != null && entry.get("kun") instanceof List<?> list ? list : List.of());
        detail.put("strokeCount", entry != null ? intVal(entry.get("sc"), 0) : 0);
        detail.put("meaningVi", entry != null ? stringVal(entry.get("vi")) : "");
        detail.put("meaningEn", entry != null ? stringVal(entry.get("en")) : "");
        detail.put("svgHex", hex);
        detail.put("svgUrl", "/api/kanji/" + URLEncoder.encode(ch, StandardCharsets.UTF_8) + "/svg");

        // Build compounds list: bundled Vietnamese compounds + user's saved words containing this Kanji
        List<Map<String, Object>> compounds = new ArrayList<>();
        Set<String> seenWords = new LinkedHashSet<>();

        // Track user's saved vocabulary words matching this Kanji via targeted query (avoids loading all user vocab rows!)
        Set<String> userSavedWords = new LinkedHashSet<>();
        List<Map<String, Object>> userMatchingWords = new ArrayList<>();
        if (userId != null) {
            List<VocabularyEntry> matchingUserVocab = vocabularyRepository
                    .findTop20ByUserIdAndJapaneseContainingOrderByCreatedAtDesc(userId, ch);
            for (VocabularyEntry ve : matchingUserVocab) {
                String jp = ve.getJapanese() == null ? "" : ve.getJapanese().trim();
                if (!jp.isEmpty() && jp.contains(ch)) {
                    userSavedWords.add(jp);
                    if (userMatchingWords.size() < 6) {
                        Map<String, Object> item = new LinkedHashMap<>();
                        item.put("word", jp);
                        item.put("reading", ve.getReading() == null ? "" : ve.getReading());
                        item.put("vietnamese", ve.getVietnamese() == null ? "" : ve.getVietnamese());
                        item.put("hanViet", ve.getHanViet() == null ? "" : ve.getHanViet());
                        item.put("level", 0);
                        item.put("pos", ve.getSetName() == null ? "Sổ của bạn" : ve.getSetName());
                        item.put("inMyVocab", true);
                        item.put("source", "my-vocab");
                        userMatchingWords.add(item);
                    }
                }
            }
        }

        List<Map<String, Object>> bundled = compoundsByChar.getOrDefault(ch, List.of());
        for (Map<String, Object> raw : bundled) {
            String w = stringVal(raw.get("w"));
            if (w.isEmpty() || !seenWords.add(w)) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("word", w);
            item.put("reading", stringVal(raw.get("r")));
            item.put("vietnamese", stringVal(raw.get("vi")));
            item.put("hanViet", stringVal(raw.get("hv")));
            item.put("level", intVal(raw.get("lv"), 0));
            item.put("pos", stringVal(raw.get("pos")));
            item.put("inMyVocab", userSavedWords.contains(w));
            item.put("source", "catalog");
            compounds.add(item);
        }

        for (Map<String, Object> own : userMatchingWords) {
            String w = stringVal(own.get("word"));
            if (!w.isEmpty() && seenWords.add(w)) {
                compounds.add(own);
            }
        }

        // For rare N1 Kanji not present in bundled JLPT vocab, fetch cached Jisho compounds once
        if (compounds.isEmpty()) {
            List<Map<String, Object>> jishoWords = fetchCachedJishoCompounds(ch);
            for (Map<String, Object> raw : jishoWords) {
                String w = stringVal(raw.get("word"));
                if (w.isEmpty() || !seenWords.add(w)) continue;
                Map<String, Object> copy = new LinkedHashMap<>(raw);
                copy.put("inMyVocab", userSavedWords.contains(w));
                compounds.add(copy);
            }
        }

        detail.put("compounds", compounds);
        return detail;
    }

    public Map<String, Map<String, Object>> getKanjiBatchDetails(List<String> chars, Long userId) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        if (chars == null || chars.isEmpty()) return out;
        int limit = Math.min(chars.size(), 12);
        for (int i = 0; i < limit; i++) {
            String single = extractSingleCharacter(chars.get(i));
            if (single.isEmpty() || !isValidKanjiChar(single) || out.containsKey(single)) continue;
            out.put(single, getKanjiDetail(single, userId));
        }
        return out;
    }

    public SvgResult getKanjiVgSvg(String rawKanji) {
        String hex = toKanjiVgHex(rawKanji);
        if (hex.isEmpty()) {
            return new SvgResult("", "", false);
        }
        SvgResult cached = svgCache.get(hex);
        if (cached != null) {
            return cached;
        }
        try {
            return httpFetchService.coalesce("kanjivg:" + hex, () -> {
                SvgResult again = svgCache.get(hex);
                if (again != null) return again;

                String url = kanjivgBaseUrl + "/" + hex + ".svg";
                ExternalHttpFetchService.FetchResult fetch = httpFetchService.getWithRetry(
                        SVG_SOURCE_KEY,
                        url,
                        null,
                        null,
                        Duration.ofSeconds(8),
                        2,
                        Map.of("Accept", "image/svg+xml, text/plain, */*")
                );
                if (fetch.statusCode() != 200 || fetch.body() == null || !fetch.body().contains("<svg")) {
                    return new SvgResult("", "", false);
                }
                String sanitized = sanitizeKanjiVgSvg(fetch.body());
                if (sanitized.isEmpty()) {
                    return new SvgResult("", "", false);
                }
                SvgResult result = new SvgResult(sanitized, "\"kvg-" + hex + "-" + sha256Short(sanitized) + "\"", true);
                if (svgCache.size() >= MAX_SVG_CACHE) {
                    svgCache.clear();
                }
                svgCache.put(hex, result);
                return result;
            });
        } catch (Exception ex) {
            log.debug("Could not fetch KanjiVG SVG for {}: {}", hex, ex.getMessage());
            return new SvgResult("", "", false);
        }
    }

    public Map<String, Object> recognizeHandwriting(List<List<List<Double>>> strokes, int width, int height) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (strokes == null || strokes.isEmpty() || handwritingUrl.isBlank()) {
            out.put("engine", "unavailable");
            out.put("candidates", List.of());
            return out;
        }

        int safeW = Math.max(100, Math.min(1000, width > 0 ? width : 300));
        int safeH = Math.max(100, Math.min(1000, height > 0 ? height : 300));

        // Trim excessive strokes/points to keep request fast and tiny
        List<List<List<Integer>>> ink = new ArrayList<>();
        int maxStrokes = Math.min(strokes.size(), 40);
        for (int i = 0; i < maxStrokes; i++) {
            List<List<Double>> stroke = strokes.get(i);
            if (stroke == null || stroke.size() < 2) continue;
            List<Double> xs = stroke.get(0);
            List<Double> ys = stroke.get(1);
            List<Double> ts = stroke.size() >= 3 ? stroke.get(2) : null;
            if (xs == null || ys == null || xs.isEmpty()) continue;

            int len = Math.min(Math.min(xs.size(), ys.size()), 120);
            List<Integer> ix = new ArrayList<>(len);
            List<Integer> iy = new ArrayList<>(len);
            List<Integer> it = new ArrayList<>(len);
            for (int j = 0; j < len; j++) {
                ix.add((int) Math.round(xs.get(j)));
                iy.add((int) Math.round(ys.get(j)));
                it.add(ts != null && j < ts.size() ? (int) Math.round(ts.get(j)) : j * 15);
            }
            ink.add(List.of(ix, iy, it));
        }

        if (ink.isEmpty()) {
            out.put("engine", "empty");
            out.put("candidates", List.of());
            return out;
        }

        try {
            Map<String, Object> reqItem = new LinkedHashMap<>();
            reqItem.put("writing_guide", Map.of(
                    "writing_guide_width", safeW,
                    "writing_guide_height", safeH
            ));
            reqItem.put("ink", ink);
            reqItem.put("language", "ja");

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("options", "enable_pre_space");
            payload.put("requests", List.of(reqItem));
            String bodyJson = objectMapper.writeValueAsString(payload);

            HttpRequest req = HttpRequest.newBuilder(URI.create(handwritingUrl))
                    .timeout(Duration.ofMillis(3500))
                    .header("Content-Type", "application/json; charset=UTF-8")
                    .header("Accept", "application/json")
                    .header("User-Agent", "KotobaLearningApp/1.0")
                    .POST(HttpRequest.BodyPublishers.ofString(bodyJson, StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> res = httpFetchService.sharedClient()
                    .send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (res.statusCode() != 200 || res.body() == null || res.body().isBlank()) {
                out.put("engine", "unavailable");
                out.put("candidates", List.of());
                return out;
            }

            JsonNode root = objectMapper.readTree(res.body());
            if (!root.isArray() || root.size() < 2 || !"SUCCESS".equalsIgnoreCase(root.get(0).asString(""))) {
                out.put("engine", "unavailable");
                out.put("candidates", List.of());
                return out;
            }

            JsonNode matchesNode = root.get(1);
            JsonNode candArray = null;
            if (matchesNode.isArray() && !matchesNode.isEmpty()) {
                JsonNode firstGroup = matchesNode.get(0);
                if (firstGroup.isArray() && firstGroup.size() >= 2 && firstGroup.get(1).isArray()) {
                    candArray = firstGroup.get(1);
                }
            }
            if (candArray == null) {
                out.put("engine", "google-ja-handwrit");
                out.put("candidates", List.of());
                return out;
            }

            List<Map<String, Object>> inCatalog = new ArrayList<>();
            List<Map<String, Object>> otherKanji = new ArrayList<>();
            Set<String> seen = new LinkedHashSet<>();

            for (JsonNode node : candArray) {
                String cand = node.asString("").trim();
                if (cand.isEmpty()) continue;
                String single = extractSingleCharacter(cand);
                if (!single.equals(cand) || !seen.add(single)) continue;
                if (!isValidKanjiChar(single)) continue;

                Map<String, Object> cat = catalogByChar.get(single);
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("kanji", single);
                item.put("hanViet", cat != null ? stringVal(cat.get("hv")) : "");
                item.put("level", cat != null ? intVal(cat.get("lv"), 0) : 0);
                item.put("inCatalog", cat != null);
                if (cat != null) {
                    inCatalog.add(item);
                } else {
                    otherKanji.add(item);
                }
            }

            List<Map<String, Object>> merged = new ArrayList<>(12);
            for (Map<String, Object> item : inCatalog) {
                if (merged.size() >= 12) break;
                merged.add(item);
            }
            for (Map<String, Object> item : otherKanji) {
                if (merged.size() >= 12) break;
                merged.add(item);
            }

            out.put("engine", "google-ja-handwrit");
            out.put("candidates", merged);
            return out;
        } catch (Exception ex) {
            log.debug("Handwriting recognition upstream failed: {}", ex.getMessage());
            out.put("engine", "unavailable");
            out.put("candidates", List.of());
            return out;
        }
    }

    private List<Map<String, Object>> fetchCachedJishoCompounds(String ch) {
        List<Map<String, Object>> cached = jishoCompoundsCache.get(ch);
        if (cached != null) return cached;

        try {
            String encoded = URLEncoder.encode("*" + ch + "*", StandardCharsets.UTF_8);
            String url = jishoBaseUrl + "/api/v1/search/words?keyword=" + encoded;
            ExternalHttpFetchService.FetchResult fetch = httpFetchService.getWithRetry(
                    JISHO_COMPOUNDS_SOURCE_KEY,
                    url,
                    null,
                    null,
                    Duration.ofSeconds(6),
                    2,
                    Map.of("Accept", "application/json")
            );
            if (fetch.statusCode() != 200 || fetch.body() == null) {
                return List.of();
            }
            JsonNode root = objectMapper.readTree(fetch.body());
            JsonNode data = root.path("data");
            if (!data.isArray()) return List.of();

            List<Map<String, Object>> parsed = new ArrayList<>();
            Set<String> seen = new LinkedHashSet<>();
            for (JsonNode entry : data) {
                if (parsed.size() >= 8) break;
                JsonNode jpArr = entry.path("japanese");
                if (!jpArr.isArray() || jpArr.isEmpty()) continue;
                String word = jpArr.get(0).path("word").asString("").trim();
                String reading = jpArr.get(0).path("reading").asString("").trim();
                if (word.isEmpty() || !word.contains(ch) || !seen.add(word)) continue;

                StringBuilder meaning = new StringBuilder();
                JsonNode senses = entry.path("senses");
                if (senses.isArray() && !senses.isEmpty()) {
                    JsonNode defs = senses.get(0).path("english_definitions");
                    if (defs.isArray()) {
                        for (int i = 0; i < Math.min(3, defs.size()); i++) {
                            if (i > 0) meaning.append("; ");
                            meaning.append(defs.get(i).asString(""));
                        }
                    }
                }
                if (meaning.isEmpty()) continue;

                Map<String, Object> item = new LinkedHashMap<>();
                item.put("word", word);
                item.put("reading", reading);
                item.put("vietnamese", meaning.toString());
                item.put("hanViet", buildWordHanViet(word));
                item.put("level", 0);
                item.put("pos", "Jisho");
                item.put("source", "jisho");
                parsed.add(item);
            }

            if (jishoCompoundsCache.size() >= MAX_COMPOUND_FALLBACK_CACHE) {
                jishoCompoundsCache.clear();
            }
            jishoCompoundsCache.put(ch, List.copyOf(parsed));
            return parsed;
        } catch (Exception ex) {
            log.debug("Jisho compound fallback skipped for {}: {}", ch, ex.getMessage());
            return List.of();
        }
    }

    private String buildWordHanViet(String word) {
        List<String> parts = new ArrayList<>();
        for (int i = 0; i < word.length(); ) {
            int cp = word.codePointAt(i);
            String c = new String(Character.toChars(cp));
            Map<String, Object> entry = catalogByChar.get(c);
            if (entry != null) {
                String hv = stringVal(entry.get("hv"));
                if (!hv.isEmpty()) parts.add(hv);
            }
            i += Character.charCount(cp);
        }
        return String.join(" ", parts);
    }

    static String sanitizeKanjiVgSvg(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String cleaned = XML_PROLOG_OR_DOCTYPE.matcher(raw).replaceAll("");
        cleaned = DANGEROUS_SVG_TAGS.matcher(cleaned).replaceAll("");
        int svgStart = cleaned.indexOf("<svg");
        int svgEnd = cleaned.lastIndexOf("</svg>");
        if (svgStart < 0 || svgEnd < svgStart) return "";
        return cleaned.substring(svgStart, svgEnd + 6).trim();
    }

    private static List<Map<String, Object>> loadCatalog(ObjectMapper mapper, ProtectedDatasetService datasetService) {
        String json = datasetService.findContent("kanji/kanji_catalog.json", "kanji/kanji_catalog.json").orElse(null);
        if (json == null || json.isBlank()) {
            log.warn("Could not find kanji/kanji_catalog.json in classpath or MySQL.");
            return List.of();
        }
        try {
            return mapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            log.warn("Could not parse kanji/kanji_catalog.json: {}", ex.getMessage());
            return List.of();
        }
    }

    private static Map<String, List<Map<String, Object>>> loadCompounds(ObjectMapper mapper, ProtectedDatasetService datasetService) {
        String json = datasetService.findContent("kanji/kanji_compounds.json", "kanji/kanji_compounds.json").orElse(null);
        if (json == null || json.isBlank()) {
            log.warn("Could not find kanji/kanji_compounds.json in classpath or MySQL.");
            return Map.of();
        }
        try {
            return mapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            log.warn("Could not parse kanji/kanji_compounds.json: {}", ex.getMessage());
            return Map.of();
        }
    }

    private static String trimTrailingSlash(String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }

    private static String stringVal(Object obj) {
        return obj == null ? "" : String.valueOf(obj).trim();
    }

    private static int intVal(Object obj, int fallback) {
        if (obj instanceof Number n) return n.intValue();
        if (obj instanceof String s && !s.isBlank()) {
            try { return Integer.parseInt(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }

    private static String sha256Short(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).substring(0, 16);
        } catch (Exception ex) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
