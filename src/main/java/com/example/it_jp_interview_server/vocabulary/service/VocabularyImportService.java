package com.example.it_jp_interview_server.vocabulary.service;

import com.example.it_jp_interview_server.ai.service.AiAnalysisService;
import com.example.it_jp_interview_server.vocabulary.domain.VocabularyEntry;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamReader;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class VocabularyImportService {
    public record ImportResult(
            List<VocabularyEntry> entries,
            int duplicatesSkipped,
            List<String> rawHeaders,
            List<List<String>> rawRows,
            boolean hasHeader,
            Map<String, Integer> columnMapping,
            String detectionSource,
            String delimiterLabel
    ) {
        public ImportResult(List<VocabularyEntry> entries, int duplicatesSkipped) {
            this(entries, duplicatesSkipped, List.of(), List.of(), false, Map.of(), "POSITIONAL", "CSV");
        }
    }

    private static final long MAX_FILE_SIZE = 20L * 1024 * 1024;
    private static final int MAX_ROWS = 20_000;
    private static final int MAX_TEXT_CHARS = 10_000_000;
    private static final int MAX_COLS = 15;

    private static final Pattern JAPANESE = Pattern.compile("[\\u3040-\\u30ff\\u3400-\\u9fff]");
    private static final Pattern KANJI = Pattern.compile("[\\u4e00-\\u9fff\\u3400-\\u4dbf々]");
    private static final Pattern PURE_KANA = Pattern.compile("^[\\u3040-\\u30ffー・\\s〜~()（）\\[\\]/]+$");
    private static final Pattern VI_DIACRITICS = Pattern.compile(
            "[àáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđ" +
            "ÀÁẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬÈÉẺẼẸÊẾỀỂỄỆÌÍỈĨỊÒÓỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢÙÚỦŨỤƯỨỪỬỮỰỲÝỶỸỴĐ]");
    private static final Pattern JP_SENTENCE_HINT = Pattern.compile("([。？！]|ます|です|した|ません|ている|ており|ください)");
    private static final Pattern FIELD_INDEX_PATTERN = Pattern.compile("([A-Z]+)\\d+");

    private static final List<String> FIELDS = List.of("japanese", "reading", "vietnamese", "example", "hanViet");

    private final VocabularyEntryRepository vocabularyRepository;
    private final AiAnalysisService aiAnalysisService;
    private final VocabularyBulkJdbcService bulkJdbcService;

    public VocabularyImportService(
            VocabularyEntryRepository vocabularyRepository,
            AiAnalysisService aiAnalysisService,
            VocabularyBulkJdbcService bulkJdbcService) {
        this.vocabularyRepository = vocabularyRepository;
        this.aiAnalysisService = aiAnalysisService;
        this.bulkJdbcService = bulkJdbcService;
    }

    public ImportResult previewFile(Long userId, MultipartFile file, String setName, boolean useAi) throws IOException {
        if (file.isEmpty() || file.getSize() > MAX_FILE_SIZE) {
            throw new IllegalArgumentException("Chọn file không rỗng và nhỏ hơn 20 MB.");
        }
        String name = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase(Locale.ROOT);
        List<List<String>> rows;
        String delimiterLabel;

        if (name.endsWith(".xlsx")) {
            rows = parseXlsxRows(file.getBytes());
            delimiterLabel = "Excel (.xlsx)";
        } else if (name.endsWith(".pdf")) {
            String content;
            try (var document = Loader.loadPDF(file.getBytes())) {
                PDFTextStripper stripper = new TableAwarePdfTextStripper();
                stripper.setSortByPosition(true);
                content = stripper.getText(document);
            }
            if (content.length() > MAX_TEXT_CHARS) {
                throw new IllegalArgumentException("Nội dung file vượt quá giới hạn xử lý (10 triệu ký tự).");
            }
            ParsedTextRows parsed = parseTextRows(content, '\t');
            rows = parsed.rows();
            delimiterLabel = "PDF";
        } else if (name.endsWith(".csv") || name.endsWith(".tsv") || name.endsWith(".txt")) {
            String content = decodeTextBytes(file.getBytes());
            if (content.length() > MAX_TEXT_CHARS) {
                throw new IllegalArgumentException("Nội dung file vượt quá giới hạn xử lý (10 triệu ký tự).");
            }
            char forcedDelim = name.endsWith(".tsv") ? '\t' : '\0';
            ParsedTextRows parsed = parseTextRows(content, forcedDelim);
            rows = parsed.rows();
            delimiterLabel = parsed.delimiterLabel();
        } else {
            throw new IllegalArgumentException("Chỉ hỗ trợ file CSV, TSV, TXT, XLSX hoặc PDF.");
        }

        if (rows.isEmpty()) {
            return new ImportResult(List.of(), 0, List.of(), List.of(), false, defaultMapping(), "EMPTY", delimiterLabel);
        }

        int columnCount = Math.min(MAX_COLS, rows.stream().mapToInt(List::size).max().orElse(1));
        List<List<String>> normalizedRows = normalizeGrid(rows, columnCount);
        List<String> firstRow = normalizedRows.get(0);
        boolean hasHeader = looksLikeHeader(firstRow, normalizedRows);

        List<String> rawHeaders = new ArrayList<>();
        for (int i = 0; i < columnCount; i++) {
            String h = i < firstRow.size() ? firstRow.get(i).trim() : "";
            rawHeaders.add(hasHeader && !h.isEmpty() ? h : "Cột " + (i + 1));
        }

        Map<String, Integer> mapping = null;
        String detectionSource = "SMART_CONTENT";

        if (useAi && aiAnalysisService.isConfigured()) {
            try {
                int dataStart = hasHeader ? 1 : 0;
                List<List<String>> samples = normalizedRows.subList(dataStart, Math.min(normalizedRows.size(), dataStart + 6));
                List<String> aiHeaders = rawHeaders.stream()
                        .map(value -> value.substring(0, Math.min(value.length(), 80))).toList();
                List<List<String>> safeSamples = samples.stream()
                        .map(row -> row.stream().limit(columnCount)
                                .map(value -> value.substring(0, Math.min(value.length(), 80)))
                                .toList())
                        .toList();
                Map<String, Integer> aiMap = aiAnalysisService.mapColumns(aiHeaders, safeSamples);
                if (aiMap != null && aiMap.getOrDefault("japanese", -1) >= 0) {
                    mapping = new LinkedHashMap<>(aiMap);
                    mapping.putIfAbsent("hanViet", -1);
                    detectionSource = "AI";
                }
            } catch (Exception ignored) {
                // Gracefully fall back to deterministic smart header + content detector
            }
        }

        if (mapping == null) {
            DetectionResult detected = detectColumnsOptimal(normalizedRows, hasHeader, columnCount);
            mapping = detected.mapping();
            detectionSource = detected.source();
        }

        List<VocabularyEntry> entries = new ArrayList<>();
        String resolvedSet = limit(setName == null || setName.isBlank() ? "Từ vựng đã nhập" : setName.trim(), 100);
        Set<String> existingWords = new HashSet<>(vocabularyRepository.findNormalizedJapaneseByUserIdAndSetName(userId, resolvedSet));
        int duplicatesSkipped = 0;
        int firstDataRow = hasHeader ? 1 : 0;

        for (int rowIndex = firstDataRow; rowIndex < normalizedRows.size() && entries.size() < MAX_ROWS; rowIndex++) {
            List<String> columns = normalizedRows.get(rowIndex);
            String japanese = limit(normalizeJapanese(column(columns, mapping.get("japanese"))), 200);
            if (japanese.isEmpty()) {
                continue;
            }
            if (!existingWords.add(japanese.toLowerCase(Locale.ROOT))) {
                duplicatesSkipped++;
                continue;
            }
            VocabularyEntry entry = new VocabularyEntry(
                    userId,
                    limit(japanese, 200),
                    resolvedSet,
                    limit(column(columns, mapping.get("reading")).trim(), 200),
                    limit(column(columns, mapping.get("vietnamese")).trim(), 500),
                    limit(column(columns, mapping.get("example")).trim(), 600)
            );
            String hv = limit(column(columns, mapping.get("hanViet")).trim(), 200);
            if (!hv.isBlank()) {
                entry.setHanViet(hv);
            }
            entries.add(entry);
        }

        return new ImportResult(entries, duplicatesSkipped, rawHeaders, normalizedRows, hasHeader, mapping, detectionSource, delimiterLabel);
    }

    public ImportResult importFile(Long userId, MultipartFile file, String setName, boolean useAi) throws IOException {
        ImportResult preview = previewFile(userId, file, setName, useAi);
        List<VocabularyEntry> all = preview.entries();
        if (!all.isEmpty()) {
            bulkJdbcService.bulkInsertEntries(all);
        }
        return new ImportResult(
                all, preview.duplicatesSkipped(), preview.rawHeaders(), preview.rawRows(),
                preview.hasHeader(), preview.columnMapping(), preview.detectionSource(), preview.delimiterLabel()
        );
    }

    /* =====================================================================
       SMART BILINGUAL HEADER + STATISTICAL CONTENT COLUMN DETECTOR
       Handles reordered columns, unknown headers, headerless files,
       extra ignored columns (STT / JLPT / Notes), and Kanji vs Reading!
       ===================================================================== */
    private record DetectionResult(Map<String, Integer> mapping, String source) {
    }

    private static Map<String, Integer> defaultMapping() {
        Map<String, Integer> m = new LinkedHashMap<>();
        m.put("japanese", 0);
        m.put("reading", 1);
        m.put("vietnamese", 2);
        m.put("example", 3);
        m.put("hanViet", -1);
        return m;
    }

    private static DetectionResult detectColumnsOptimal(List<List<String>> rows, boolean hasHeader, int columnCount) {
        int dataStart = hasHeader ? 1 : 0;
        List<String> headers = rows.get(0);
        double[][] score = new double[FIELDS.size()][columnCount];
        boolean usedHeaderSignals = false;

        for (int col = 0; col < columnCount; col++) {
            // 1. Header signal
            if (hasHeader && col < headers.size()) {
                String matchedField = matchHeaderField(headers.get(col));
                if (matchedField != null) {
                    usedHeaderSignals = true;
                    int fi = FIELDS.indexOf(matchedField);
                    if (fi >= 0) {
                        score[fi][col] += 120.0;
                    }
                }
            }

            // 2. Content signal across sample data rows
            int checked = 0;
            int hasKanji = 0;
            int pureKana = 0;
            int hasAnyJp = 0;
            int sentenceLike = 0;
            int viAccent = 0;
            int upperAsciiOrVi = 0;
            int nonJp = 0;
            int numericOnly = 0;
            double totalLen = 0;

            for (int r = dataStart; r < Math.min(rows.size(), dataStart + 30); r++) {
                String val = column(rows.get(r), col).trim();
                if (val.isEmpty()) continue;
                checked++;
                totalLen += val.length();

                if (val.matches("^\\d+$")) {
                    numericOnly++;
                    continue;
                }
                boolean jp = JAPANESE.matcher(val).find();
                boolean kj = KANJI.matcher(val).find();
                boolean pk = PURE_KANA.matcher(val).matches();
                if (jp) hasAnyJp++;
                else nonJp++;
                if (kj) hasKanji++;
                if (pk) pureKana++;
                if (jp && (JP_SENTENCE_HINT.matcher(val).find() || val.length() >= 14)) sentenceLike++;
                if (!jp && VI_DIACRITICS.matcher(val).find()) viAccent++;
                if (!jp && val.length() >= 2 && val.length() <= 36 && val.equals(val.toUpperCase(Locale.ROOT))
                        && val.matches(".*[A-ZÀ-Ỹ].*") && !val.contains(".")) {
                    upperAsciiOrVi++;
                }
            }

            if (checked == 0) continue;
            // Numeric index columns ("STT", "1, 2, 3...") should not map to any vocab field
            if (numericOnly * 2 >= checked) {
                for (int fi = 0; fi < FIELDS.size(); fi++) score[fi][col] -= 90.0;
                continue;
            }

            double kanjiR = (double) hasKanji / checked;
            double kanaR = (double) pureKana / checked;
            double jpR = (double) hasAnyJp / checked;
            double sentR = (double) sentenceLike / checked;
            double viR = (double) viAccent / checked;
            double upperR = (double) upperAsciiOrVi / checked;
            double nonJpR = (double) nonJp / checked;
            double avgLen = totalLen / checked;
            double shortBonus = avgLen <= 11.0 ? 15.0 : 0.0;

            // japanese (0): strongly prefers Kanji/vocab words, penalizes pure sentences & pure kana if Kanji exists
            score[0][col] += 62.0 * kanjiR + 36.0 * jpR + shortBonus - 45.0 * sentR - (kanjiR == 0 && kanaR > 0.75 ? 12.0 : 0.0);
            // reading (1): strongly prefers pure Hiragana/Katakana, penalizes Kanji & sentences
            score[1][col] += 68.0 * kanaR + (avgLen <= 14.0 ? 14.0 : 0.0) - 55.0 * kanjiR - 45.0 * sentR - 30.0 * nonJpR;
            // vietnamese (2): prefers non-Japanese text with Vietnamese accents
            score[2][col] += 58.0 * nonJpR + 38.0 * viR - 55.0 * jpR - 18.0 * upperR;
            // example (3): prefers Japanese sentences or long explanatory text
            score[3][col] += 80.0 * sentR + (jpR > 0.4 && avgLen >= 11 ? 22.0 : 0.0) - (avgLen <= 6 ? 15.0 : 0.0);
            // hanViet (4): prefers uppercase short words without Japanese characters (unless explicitly named in header)
            score[4][col] += 48.0 * upperR + 12.0 * nonJpR - 50.0 * jpR - 25.0 * sentR;
        }

        // Exact optimal bipartite assignment (backtracking over 5 fields x <=15 cols is instant!)
        int[] bestAssign = new int[FIELDS.size()];
        for (int i = 0; i < FIELDS.size(); i++) bestAssign[i] = -1;
        int[] currentAssign = new int[FIELDS.size()];
        for (int i = 0; i < FIELDS.size(); i++) currentAssign[i] = -1;
        boolean[] usedCols = new boolean[columnCount];
        double[] bestScore = new double[]{-1e9};

        assignOptimal(0, score, columnCount, currentAssign, usedCols, 0.0, bestAssign, bestScore);

        // Ensure at least japanese column is always populated (fallback to col 0)
        if (bestAssign[0] < 0 && columnCount > 0) {
            bestAssign[0] = 0;
        }

        Map<String, Integer> result = new LinkedHashMap<>();
        for (int fi = 0; fi < FIELDS.size(); fi++) {
            result.put(FIELDS.get(fi), bestAssign[fi]);
        }
        return new DetectionResult(result, usedHeaderSignals ? "HEADER_AND_CONTENT" : "SMART_CONTENT");
    }

    private static void assignOptimal(
            int fieldIdx, double[][] score, int columnCount,
            int[] currentAssign, boolean[] usedCols, double accScore,
            int[] bestAssign, double[] bestScore) {
        if (fieldIdx == FIELDS.size()) {
            // Slight bonus for choosing canonical order when tied, requiring japanese to be assigned
            if (currentAssign[0] >= 0 && accScore > bestScore[0]) {
                bestScore[0] = accScore;
                System.arraycopy(currentAssign, 0, bestAssign, 0, FIELDS.size());
            }
            return;
        }

        // Option A: leave field unassigned (never skip 'japanese' unless 0 columns)
        if (fieldIdx != 0 || columnCount == 0) {
            currentAssign[fieldIdx] = -1;
            assignOptimal(fieldIdx + 1, score, columnCount, currentAssign, usedCols, accScore, bestAssign, bestScore);
        }

        // Option B: assign to a column with strong positive evidence
        double minThreshold = fieldIdx == 0 ? -1e6 : 16.0;
        for (int col = 0; col < columnCount; col++) {
            if (usedCols[col]) continue;
            double s = score[fieldIdx][col];
            if (s >= minThreshold) {
                usedCols[col] = true;
                currentAssign[fieldIdx] = col;
                assignOptimal(fieldIdx + 1, score, columnCount, currentAssign, usedCols, accScore + s, bestAssign, bestScore);
                usedCols[col] = false;
                currentAssign[fieldIdx] = -1;
            }
        }
    }

    private static String matchHeaderField(String rawHeader) {
        String h = normalizeHeader(rawHeader).trim();
        if (h.isEmpty()) return null;
        // Skip index/number headers explicitly
        if (h.matches("^(stt|no|id|#|so thu tu|index|cap do|level|jlpt|tags?)$")) return null;
        if (h.matches(".*(han viet|am han|han tu|sino|hanviet|漢越).*") || h.equals("hv")) return "hanViet";
        if (h.matches(".*(ふりがな|ひらがな|カタカナ|hiragana|katakana|furigana|reading|cach doc|phien am|yomikata|yomi|romaji|読み|かな|kana).*")) return "reading";
        if (h.matches(".*(例文|例|用例|example|sentence|vi du|cau vi du|cau mau|context|sample|usage|note|ghi chu).*")) return "example";
        if (h.matches(".*(ベトナム|vietnamese|tieng viet|nghia|meaning|mean|意味|dich|translation|definition|def|mat sau|back|answer|giai thich).*")
                || h.equals("vn") || h.equals("vi")) return "vietnamese";
        if (isJapaneseHeader(h)) return "japanese";
        return null;
    }

    private static boolean looksLikeHeader(List<String> columns, List<List<String>> rows) {
        if (columns.stream().anyMatch(v -> matchHeaderField(v) != null)) return true;
        if (rows.size() < 2) return false;
        boolean headerHasJapaneseWord = columns.stream().anyMatch(value -> JAPANESE.matcher(value).find());
        boolean sampleHasJapaneseWord = rows.subList(1, Math.min(rows.size(), 6)).stream()
                .flatMap(List::stream)
                .anyMatch(value -> JAPANESE.matcher(value).find());
        return !headerHasJapaneseWord && sampleHasJapaneseWord;
    }

    private static String normalizeHeader(String value) {
        return Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .replace('đ', 'd').replace('Đ', 'd')
                .toLowerCase(Locale.ROOT);
    }

    private static boolean isJapaneseHeader(String header) {
        return header.matches(".*(日本語|japanese|単語|語彙|語句|見出し語|漢字|表現|kanji|kotoba|\\bword\\b|\\bterm\\b|vocab|vocabulary|tieng nhat|tu vung|tu moi|mat truoc|front|question|\\bjp\\b|\\bja\\b).*")
                || header.equals("tu") || header.equals("nhat");
    }

    private static List<List<String>> normalizeGrid(List<List<String>> rows, int columnCount) {
        List<List<String>> out = new ArrayList<>(rows.size());
        for (List<String> row : rows) {
            List<String> fixed = new ArrayList<>(columnCount);
            for (int c = 0; c < columnCount; c++) {
                fixed.add(c < row.size() ? row.get(c) : "");
            }
            out.add(fixed);
        }
        return out;
    }

    /* =====================================================================
       TEXT DECODING, DELIMITER DETECTION (CSV/TSV/;|/Multi-space) & XLSX
       ===================================================================== */
    private record ParsedTextRows(List<List<String>> rows, String delimiterLabel) {
    }

    private static String decodeTextBytes(byte[] bytes) {
        if (bytes.length >= 2) {
            if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xFE) {
                return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE);
            }
            if ((bytes[0] & 0xFF) == 0xFE && (bytes[1] & 0xFF) == 0xFF) {
                return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16BE);
            }
        }
        Charset cs = StandardCharsets.UTF_8;
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF) {
            return new String(bytes, 3, bytes.length - 3, cs);
        }
        return new String(bytes, cs);
    }

    private static ParsedTextRows parseTextRows(String content, char forcedDelimiter) throws IOException {
        List<String> nonEmpty = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new StringReader(content))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (nonEmpty.size() >= MAX_ROWS + 1) break;
                String trimmed = line.replace("\uFEFF", "").trim();
                if (trimmed.isEmpty() || trimmed.startsWith("#")) continue;
                nonEmpty.add(trimmed);
            }
        }
        if (nonEmpty.isEmpty()) {
            return new ParsedTextRows(List.of(), "CSV");
        }

        char delimiter = forcedDelimiter;
        if (delimiter == '\0') {
            delimiter = detectBestDelimiter(nonEmpty);
        }

        List<List<String>> rows = new ArrayList<>(nonEmpty.size());
        for (String line : nonEmpty) {
            if (delimiter == 'M') {
                rows.add(List.of(line.split("\\s{2,}", -1)));
            } else {
                rows.add(parseSeparatedLine(line, delimiter));
            }
        }
        String label = switch (delimiter) {
            case '\t' -> "Tab (.tsv)";
            case ';' -> "Dấu chấm phẩy (;)";
            case '|' -> "Dấu gạch đứng (|)";
            case 'M' -> "Khoảng trắng";
            default -> "CSV (Dấu phẩy)";
        };
        return new ParsedTextRows(rows, label);
    }

    private static char detectBestDelimiter(List<String> lines) {
        char[] candidates = {'\t', ',', ';', '|'};
        int sampleSize = Math.min(lines.size(), 12);
        char best = '\0';
        int bestScore = -1;

        for (char c : candidates) {
            Map<Integer, Integer> widthFreq = new HashMap<>();
            int totalCols = 0;
            for (int i = 0; i < sampleSize; i++) {
                int cols = parseSeparatedLine(lines.get(i), c).size();
                if (cols >= 2) {
                    widthFreq.merge(cols, 1, Integer::sum);
                    totalCols += cols;
                }
            }
            int maxConsistency = widthFreq.values().stream().mapToInt(Integer::intValue).max().orElse(0);
            int score = maxConsistency * 10 + totalCols;
            if (maxConsistency >= Math.max(1, sampleSize / 2) && score > bestScore) {
                bestScore = score;
                best = c;
            }
        }
        if (best != '\0') return best;

        // Check multi-space separated columns (e.g. copy-pasted tables or text sheets)
        long multiSpaceLines = lines.stream().limit(sampleSize).filter(l -> l.matches(".*\\s{2,}.*")).count();
        if (multiSpaceLines * 2 >= sampleSize) {
            return 'M';
        }
        return ',';
    }

    private static List<String> parseSeparatedLine(String line, char delimiter) {
        List<String> columns = new ArrayList<>();
        StringBuilder value = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char current = line.charAt(i);
            if (current == '"') {
                if (quoted && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    value.append('"');
                    i++;
                } else {
                    quoted = !quoted;
                }
            } else if (current == delimiter && !quoted) {
                columns.add(value.toString());
                value.setLength(0);
            } else {
                value.append(current);
            }
        }
        columns.add(value.toString());
        return columns;
    }

    private static List<List<String>> parseXlsxRows(byte[] xlsxBytes) throws IOException {
        List<String> sharedStrings = new ArrayList<>();
        byte[] firstSheetBytes = null;
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(xlsxBytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                String entryName = entry.getName().toLowerCase(Locale.ROOT);
                if ("xl/sharedstrings.xml".equals(entryName)) {
                    sharedStrings = parseSharedStringsXml(readAllBytesLimited(zis));
                } else if (entryName.startsWith("xl/worksheets/sheet") && entryName.endsWith(".xml") && firstSheetBytes == null) {
                    firstSheetBytes = readAllBytesLimited(zis);
                }
            }
        } catch (IOException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IOException("Không thể đọc file Excel (.xlsx). Hãy thử lưu sang CSV UTF-8.", ex);
        }
        if (firstSheetBytes == null) {
            throw new IllegalArgumentException("File Excel (.xlsx) không có dữ liệu sheet hợp lệ.");
        }
        try {
            return parseWorksheetXml(firstSheetBytes, sharedStrings);
        } catch (Exception ex) {
            throw new IOException("File Excel (.xlsx) bị lỗi cấu trúc XML.", ex);
        }
    }

    private static byte[] readAllBytesLimited(InputStream is) throws IOException {
        return is.readNBytes(25_000_000);
    }

    private static XMLInputFactory createSecureXmlInputFactory() {
        XMLInputFactory factory = XMLInputFactory.newInstance();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        return factory;
    }

    private static List<String> parseSharedStringsXml(byte[] xmlBytes) throws Exception {
        List<String> strings = new ArrayList<>();
        XMLStreamReader reader = createSecureXmlInputFactory().createXMLStreamReader(new ByteArrayInputStream(xmlBytes));
        boolean inSi = false;
        boolean inText = false;
        StringBuilder current = new StringBuilder();
        try {
            while (reader.hasNext()) {
                int event = reader.next();
                if (event == XMLStreamConstants.START_ELEMENT) {
                    String tag = reader.getLocalName();
                    if ("si".equals(tag)) {
                        inSi = true;
                        current.setLength(0);
                    } else if (inSi && "t".equals(tag)) {
                        inText = true;
                    }
                } else if (inText && (event == XMLStreamConstants.CHARACTERS || event == XMLStreamConstants.CDATA)) {
                    current.append(reader.getText());
                } else if (event == XMLStreamConstants.END_ELEMENT) {
                    String tag = reader.getLocalName();
                    if ("t".equals(tag)) {
                        inText = false;
                    } else if ("si".equals(tag) && inSi) {
                        strings.add(current.toString());
                        inSi = false;
                    }
                }
            }
        } finally {
            reader.close();
        }
        return strings;
    }

    private static List<List<String>> parseWorksheetXml(byte[] xmlBytes, List<String> sharedStrings) throws Exception {
        List<List<String>> rows = new ArrayList<>();
        XMLStreamReader reader = createSecureXmlInputFactory().createXMLStreamReader(new ByteArrayInputStream(xmlBytes));
        boolean inRow = false;
        boolean inCell = false;
        boolean inInlineStr = false;
        boolean inTextTag = false;
        boolean inValueTag = false;
        Map<Integer, String> colMap = new HashMap<>();
        int maxCol = -1;
        int sequentialCol = 0;
        int currentColIdx = -1;
        String currentType = "";
        StringBuilder textBuf = new StringBuilder();

        try {
            while (reader.hasNext()) {
                int event = reader.next();
                if (event == XMLStreamConstants.START_ELEMENT) {
                    String tag = reader.getLocalName();
                    if ("row".equals(tag)) {
                        if (rows.size() >= MAX_ROWS + 1) break;
                        inRow = true;
                        colMap.clear();
                        maxCol = -1;
                        sequentialCol = 0;
                    } else if (inRow && "c".equals(tag)) {
                        inCell = true;
                        String ref = reader.getAttributeValue(null, "r");
                        currentType = reader.getAttributeValue(null, "t");
                        if (currentType == null) currentType = "";
                        currentColIdx = parseCellColIndex(ref, sequentialCol);
                        sequentialCol = currentColIdx + 1;
                        textBuf.setLength(0);
                    } else if (inCell && "is".equals(tag)) {
                        inInlineStr = true;
                    } else if (inCell && "t".equals(tag) && (inInlineStr || "inlineStr".equals(currentType))) {
                        inTextTag = true;
                        textBuf.setLength(0);
                    } else if (inCell && "v".equals(tag)) {
                        inValueTag = true;
                        textBuf.setLength(0);
                    }
                } else if ((inTextTag || inValueTag)
                        && (event == XMLStreamConstants.CHARACTERS || event == XMLStreamConstants.CDATA)) {
                    textBuf.append(reader.getText());
                } else if (event == XMLStreamConstants.END_ELEMENT) {
                    String tag = reader.getLocalName();
                    if ("t".equals(tag) && inTextTag) {
                        inTextTag = false;
                    } else if ("v".equals(tag) && inValueTag) {
                        inValueTag = false;
                    } else if ("is".equals(tag)) {
                        inInlineStr = false;
                    } else if ("c".equals(tag) && inCell) {
                        if (currentColIdx >= 0 && currentColIdx < MAX_COLS) {
                            String raw = textBuf.toString();
                            String val;
                            if ("s".equals(currentType) && !raw.isBlank()) {
                                try {
                                    int idx = Integer.parseInt(raw.trim());
                                    val = (idx >= 0 && idx < sharedStrings.size()) ? sharedStrings.get(idx) : "";
                                } catch (NumberFormatException ignored) {
                                    val = raw;
                                }
                            } else {
                                val = raw;
                            }
                            String trimmed = val.trim();
                            if (!trimmed.isEmpty()) {
                                colMap.put(currentColIdx, trimmed);
                                if (currentColIdx > maxCol) maxCol = currentColIdx;
                            }
                        }
                        inCell = false;
                    } else if ("row".equals(tag) && inRow) {
                        if (maxCol >= 0) {
                            List<String> rowList = new ArrayList<>(maxCol + 1);
                            for (int col = 0; col <= maxCol; col++) {
                                rowList.add(colMap.getOrDefault(col, ""));
                            }
                            rows.add(rowList);
                        }
                        inRow = false;
                    }
                }
            }
        } finally {
            reader.close();
        }
        return rows;
    }

    private static int parseCellColIndex(String ref, int fallback) {
        if (ref == null || ref.isBlank()) return fallback;
        var m = FIELD_INDEX_PATTERN.matcher(ref.toUpperCase(Locale.ROOT));
        if (!m.matches()) return fallback;
        String letters = m.group(1);
        int col = 0;
        for (int i = 0; i < letters.length(); i++) {
            col = col * 26 + (letters.charAt(i) - 'A' + 1);
        }
        return col - 1;
    }

    private static String column(List<String> columns, Integer index) {
        return index != null && index >= 0 && index < columns.size() ? columns.get(index) : "";
    }

    private static String limit(String value, int max) {
        return value.length() > max ? value.substring(0, max) : value;
    }

    public static String normalizeJapanese(String value) {
        return Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFKC).trim();
    }

    private static final class TableAwarePdfTextStripper extends PDFTextStripper {
        private TableAwarePdfTextStripper() {
            setLineSeparator("\n");
        }

        @Override
        protected void writeString(String text, List<TextPosition> positions) throws IOException {
            if (positions.isEmpty()) {
                super.writeString(text);
                return;
            }
            StringBuilder line = new StringBuilder();
            TextPosition previous = null;
            for (TextPosition position : positions) {
                if (previous != null) {
                    float gap = position.getXDirAdj() - previous.getXDirAdj() - previous.getWidthDirAdj();
                    float columnGap = Math.max(9f, previous.getFontSizeInPt() * 1.5f);
                    if (gap > columnGap) {
                        line.append('\t');
                    } else if (gap > 1.5f) {
                        line.append(' ');
                    }
                }
                line.append(position.getUnicode());
                previous = position;
            }
            super.writeString(line.toString());
        }
    }
}
