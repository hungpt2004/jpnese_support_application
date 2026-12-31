package com.example.it_jp_interview_server.vocabulary.service;

import com.atilika.kuromoji.ipadic.Token;
import com.atilika.kuromoji.ipadic.Tokenizer;
import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;
import com.example.it_jp_interview_server.translation.service.FuriganaService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Provides a compact Japanese Hiragana word dictionary (reading -> kanji, meaningVi, JLPT level, Han Viet)
 * for Kotoba no Puzzle: Mojipittan, backed by kanji_compounds.json (via ProtectedDatasetService),
 * essential kana words, and Kuromoji IPADIC word validation.
 */
@Service
public class MojipittanDictionaryService {
    private static final Logger log = LoggerFactory.getLogger(MojipittanDictionaryService.class);

    public record DictionaryPayload(String json, String etag, int total) {}

    public record WordMeta(String reading, String word, String meaningVi, int level, String hanViet) {}

    private static final String[][] CORE_KANA_WORDS = {
            {"たまご", "卵", "quả trứng", "5", "NOÃN"},
            {"さくら", "桜", "hoa anh đào", "5", "ANH"},
            {"にほん", "日本", "Nhật Bản", "5", "NHẬT BẢN"},
            {"にっぽん", "日本", "Nhật Bản", "4", "NHẬT BẢN"},
            {"あした", "明日", "ngày mai", "5", "MINH NHẬT"},
            {"きょう", "今日", "hôm nay", "5", "KIM NHẬT"},
            {"きのう", "昨日", "hôm qua", "5", "TẠC NHẬT"},
            {"いま", "今", "bây giờ", "5", "KIM"},
            {"わたし", "私", "tôi", "5", "TƯ"},
            {"あなた", "あなた", "bạn", "5", ""},
            {"みんな", "皆", "mọi người", "5", "GIAI"},
            {"ともだち", "友達", "bạn bè", "5", "HỮU ĐẠT"},
            {"かぞく", "家族", "gia đình", "5", "GIA TỘC"},
            {"せんせい", "先生", "giáo viên", "5", "TIÊN SINH"},
            {"がくせい", "学生", "học sinh / sinh viên", "5", "HỌC SINH"},
            {"かいしゃ", "会社", "công ty", "5", "HỘI XÃ"},
            {"しごと", "仕事", "công việc", "5", "SĨ SỰ"},
            {"じかん", "時間", "thời gian", "5", "THỜI GIAN"},
            {"おちゃ", "お茶", "trà", "5", "TRÀ"},
            {"ごはん", "ご飯", "cơm / bữa ăn", "5", "PHẠN"},
            {"みず", "水", "nước", "5", "THỦY"},
            {"あめ", "雨", "mưa; kẹo", "5", "VŨ"},
            {"かぜ", "風", "gió; cảm cúm", "5", "PHONG"},
            {"やま", "山", "núi", "5", "SƠN"},
            {"かわ", "川", "sông", "5", "XUYÊN"},
            {"うみ", "海", "biển", "5", "HẢI"},
            {"そら", "空", "bầu trời", "5", "KHÔNG"},
            {"ほし", "星", "ngôi sao", "5", "TINH"},
            {"つき", "月", "mặt trăng / tháng", "5", "NGUYỆT"},
            {"はな", "花", "hoa; mũi", "5", "HOA"},
            {"ねこ", "猫", "con mèo", "5", "MIÊU"},
            {"いぬ", "犬", "con chó", "5", "KHUYỂN"},
            {"とり", "鳥", "con chim", "5", "ĐIỂU"},
            {"さかな", "魚", "con cá", "5", "NGƯ"},
            {"くるま", "車", "ô tô", "5", "XA"},
            {"でんしゃ", "電車", "tàu điện", "5", "ĐIỆN XA"},
            {"えき", "駅", "nhà ga", "5", "DỊCH"},
            {"みち", "道", "con đường", "5", "ĐẠO"},
            {"まち", "町", "thị trấn / phố", "5", "ĐINH"},
            {"いえ", "家", "ngôi nhà", "5", "GIA"},
            {"へや", "部屋", "căn phòng", "5", "BỘ ỐC"},
            {"まど", "窓", "cửa sổ", "5", "SONG"},
            {"つくえ", "机", "cái bàn", "5", "KỶ"},
            {"いす", "椅子", "cái ghế", "5", "Ỷ"},
            {"ほん", "本", "cuốn sách", "5", "BẢN"},
            {"ことば", "言葉", "từ ngữ / ngôn từ", "5", "NGÔN DIỆP"},
            {"なまえ", "名前", "tên gọi", "5", "DANH TIỀN"},
            {"おかね", "お金", "tiền bạc", "5", "KIM"},
            {"たべる", "食べる", "ăn", "5", "THỰC"},
            {"のむ", "飲む", "uống", "5", "ẨM"},
            {"みる", "見る", "nhìn / xem", "5", "KIẾN"},
            {"きく", "聞く", "nghe / hỏi", "5", "VĂN"},
            {"よむ", "読む", "đọc", "5", "ĐỘC"},
            {"かく", "書く", "viết", "5", "THƯ"},
            {"はなす", "話す", "nói chuyện", "5", "THOẠI"},
            {"いく", "行く", "đi", "5", "HÀNH"},
            {"くる", "来る", "đến", "5", "LAI"},
            {"かえる", "帰る", "trở về", "5", "QUY"},
            {"ねる", "寝る", "ngủ", "5", "TẨM"},
            {"おきる", "起きる", "thức dậy", "5", "KHỞI"},
            {"あそぶ", "遊ぶ", "chơi", "5", "DU"},
            {"かう", "買う", "mua", "5", "MÃI"},
            {"うる", "売る", "bán", "5", "MẠI"},
            {"まつ", "待つ", "chờ đợi", "5", "ĐÃI"},
            {"あう", "会う", "gặp gỡ", "5", "HỘI"},
            {"おもう", "思う", "nghĩ", "4", "TƯ"},
            {"しる", "知る", "biết", "5", "TRI"},
            {"わかる", "分かる", "hiểu", "5", "PHÂN"},
            {"おぼえる", "覚える", "ghi nhớ", "4", "GIÁC"},
            {"まなぶ", "学ぶ", "học hỏi", "4", "HỌC"},
            {"つくる", "作る", "tạo ra / làm", "5", "TÁC"},
            {"さがす", "探す", "tìm kiếm", "4", "THÁM"},
            {"みつける", "見つける", "tìm thấy", "4", "KIẾN"},
            {"がんばる", "頑張る", "cố gắng hết sức", "4", ""},
            {"うれしい", "嬉しい", "vui mừng", "4", ""},
            {"たのしい", "楽しい", "vui vẻ", "5", "LẠC"},
            {"すごい", "凄い", "tuyệt vời / ghê gớm", "4", ""},
            {"いい", "良い", "tốt", "5", "LƯƠNG"},
            {"よい", "良い", "tốt", "5", "LƯƠNG"},
            {"わるい", "悪い", "xấu / tệ", "5", "ÁC"},
            {"たかい", "高い", "cao / đắt", "5", "CAO"},
            {"やすい", "安い", "rẻ / bình yên", "5", "AN"},
            {"はやい", "早い", "sớm / nhanh", "5", "TẢO"},
            {"おそい", "遅い", "chậm / muộn", "5", "TRÌ"},
            {"おおきい", "大きい", "to lớn", "5", "ĐẠI"},
            {"ちいさい", "小さい", "nhỏ bé", "5", "TIỂU"},
            {"あたらしい", "新しい", "mới", "5", "TÂN"},
            {"ふるい", "古い", "cũ", "5", "CỔ"},
            {"ながい", "長い", "dài", "5", "TRƯỜNG"},
            {"みじかい", "短い", "ngắn", "5", "ĐOẢN"},
            {"しろい", "白い", "trắng", "5", "BẠCH"},
            {"くろい", "黒い", "đen", "5", "HẮC"},
            {"あかい", "赤い", "đỏ", "5", "XÍCH"},
            {"あおい", "青い", "xanh dương", "5", "THANH"},
            {"ありがとう", "ありがとう", "cảm ơn", "5", ""},
            {"おはよう", "おはよう", "chào buổi sáng", "5", ""},
            {"こんにちは", "こんにちは", "xin chào", "5", ""},
            {"すみません", "すみません", "xin lỗi / làm phiền", "5", ""},
            {"さようなら", "さようなら", "tạm biệt", "5", ""},
            {"ぱそこん", "パソコン", "máy tính cá nhân", "4", ""},
            {"しすてむ", "システム", "hệ thống", "3", ""},
            {"さーばー", "サーバー", "máy chủ", "3", ""},
            {"あぷり", "アプリ", "ứng dụng", "4", ""},
            {"てすと", "テスト", "bài kiểm tra / test", "5", ""},
            {"こーど", "コード", "mã nguồn / code", "3", ""},
            {"げーむ", "ゲーム", "trò chơi", "4", ""},
            {"でーた", "データ", "dữ liệu", "3", ""},
            {"ばぐ", "バグ", "lỗi phần mềm", "2", ""},
            {"ちーむ", "チーム", "đội nhóm", "4", ""},
            {"めーる", "メール", "thư điện tử", "5", ""},
            {"のーと", "ノート", "vở ghi chép", "5", ""},
            {"あにめ", "アニメ", "hoạt hình anime", "4", ""},
            {"まんが", "漫画", "truyện tranh manga", "4", "MẠN HỌA"},
            {"らーめん", "ラーメン", "mì ramen", "4", ""},
            {"こーひー", "コーヒー", "cà phê", "5", ""},
            {"ほてる", "ホテル", "khách sạn", "5", ""},
            {"えあこん", "エアコン", "máy điều hòa", "4", ""},
            {"とうきょう", "東京", "Tokyo", "5", "ĐÔNG KINH"},
            {"おおさか", "大阪", "Osaka", "4", "ĐẠI PHẢN"},
            {"きょうと", "京都", "Kyoto", "4", "KINH ĐÔ"},
            {"ふじさん", "富士山", "Núi Phú Sĩ", "4", "PHÚ SĨ SƠN"},
            {"おにぎり", "お握り", "cơm nắm Nhật", "4", ""},
            {"すし", "寿司", "món sushi", "5", "THỌ TI"},
            {"てんぷら", "天ぷら", "món tempura", "4", ""},
            {"おんせん", "温泉", "suối nước nóng", "4", "ÔN TUYỀN"},
            {"じんじゃ", "神社", "đền Thần đạo", "4", "THẦN XÃ"},
            {"おてら", "お寺", "ngôi chùa", "4", "TỰ"},
            {"まつり", "祭り", "lễ hội", "4", "TẾ"},
            {"きもの", "着物", "trang phục Kimono", "4", "TRƯỚC VẬT"},
            {"かんじ", "漢字", "chữ Hán (Kanji)", "5", "HÁN TỰ"},
            {"ぶんぽう", "文法", "ngữ pháp", "4", "VĂN PHÁP"},
            {"ごい", "語彙", "từ vựng", "3", "NGỮ VỊ"},
            {"かいわ", "会話", "hội thoại", "5", "HỘI THOẠI"},
            {"にっぽう", "日報", "báo cáo ngày", "2", "NHẬT BÁO"},
            {"けいご", "敬語", "kính ngữ", "3", "KÍNH NGỮ"}
    };

    private final ObjectMapper objectMapper;
    private final ProtectedDatasetService datasetService;
    private final DictionarySyncService dictionarySyncService;
    private final FuriganaService furiganaService;

    private final ConcurrentHashMap<String, WordMeta> resolvedKuromojiCache = new ConcurrentHashMap<>();
    private volatile DictionaryPayload cachedPayload;
    private volatile Map<String, WordMeta> wordMap;
    private volatile Tokenizer kuromojiTokenizer;

    public MojipittanDictionaryService(ObjectMapper objectMapper, ProtectedDatasetService datasetService) {
        this(objectMapper, datasetService, null, null);
    }

    public MojipittanDictionaryService(
            ObjectMapper objectMapper,
            ProtectedDatasetService datasetService,
            DictionarySyncService dictionarySyncService) {
        this(objectMapper, datasetService, dictionarySyncService, null);
    }

    @Autowired
    public MojipittanDictionaryService(
            ObjectMapper objectMapper,
            ProtectedDatasetService datasetService,
            @Autowired(required = false) DictionarySyncService dictionarySyncService,
            @Autowired(required = false) FuriganaService furiganaService) {
        this.objectMapper = objectMapper;
        this.datasetService = datasetService;
        this.dictionarySyncService = dictionarySyncService;
        this.furiganaService = furiganaService;
    }

    public DictionaryPayload getDictionaryPayload() {
        ensureLoaded();
        return cachedPayload;
    }

    public Map<String, Object> validateCandidates(List<String> candidates) {
        ensureLoaded();
        Map<String, WordMeta> dict = wordMap;
        Map<String, Map<String, String>> valid = new LinkedHashMap<>();
        if (candidates == null) return Map.of("valid", valid);

        for (String raw : candidates) {
            String hira = toPureHiragana(raw);
            if (hira.length() < 2 || hira.length() > 7 || !isPureHiraganaAndLong(hira)) continue;
            if (valid.containsKey(hira)) continue;

            WordMeta meta = dict.get(hira);
            if (meta != null) {
                Map<String, String> item = new LinkedHashMap<>();
                item.put("reading", meta.reading());
                item.put("word", meta.word());
                item.put("meaningVi", meta.meaningVi());
                item.put("hanViet", meta.hanViet());
                item.put("level", String.valueOf(meta.level()));
                valid.put(hira, item);
                continue;
            }

            WordMeta kuromojiMeta = validateWithKuromoji(hira);
            if (kuromojiMeta != null) {
                Map<String, String> item = new LinkedHashMap<>();
                item.put("reading", kuromojiMeta.reading());
                item.put("word", kuromojiMeta.word());
                item.put("meaningVi", kuromojiMeta.meaningVi());
                item.put("hanViet", kuromojiMeta.hanViet() == null ? "" : kuromojiMeta.hanViet());
                item.put("level", String.valueOf(kuromojiMeta.level()));
                valid.put(hira, item);
            }
        }
        return Map.of("valid", valid);
    }

    private WordMeta validateWithKuromoji(String hira) {
        WordMeta cached = resolvedKuromojiCache.get(hira);
        if (cached != null) {
            return cached;
        }
        try {
            Tokenizer tok = getTokenizer();
            List<Token> tokens = tok.tokenize(hira);
            if (tokens.size() != 1) return null;
            Token t = tokens.get(0);
            if (!t.isKnown()) return null;
            String pos = t.getPartOfSpeechLevel1();
            if ("記号".equals(pos) || "助詞".equals(pos) || "助動詞".equals(pos)) return null;
            String surface = t.getSurface();
            if (surface == null || surface.length() < 2) return null;

            String base = t.getBaseForm();
            String display = (base != null && !"*".equals(base) && !base.isBlank()) ? base : surface;
            String readingBase = toPureHiragana(t.getReading());
            String baseHira = toPureHiragana(display);
            String posVi = translatePos(pos);

            // 1. Fast O(1) lookup against local bundled wordMap using conjugated/base reading
            Map<String, WordMeta> localMap = wordMap;
            if (localMap != null) {
                WordMeta baseHit = !baseHira.isEmpty() ? localMap.get(baseHira) : null;
                if (baseHit == null && !readingBase.isEmpty()) baseHit = localMap.get(readingBase);
                if (baseHit != null && !baseHit.meaningVi().isBlank()) {
                    WordMeta resolved = new WordMeta(hira, baseHit.word(), baseHit.meaningVi(), baseHit.level(), baseHit.hanViet());
                    cacheKuromojiResolved(hira, resolved);
                    return resolved;
                }
            }

            // 2. Dictionary lookup (L1 memory -> L2 MySQL dictionary_cache_entries -> Jisho + AI Vi)
            WordMeta dictMeta = enrichFromDictionary(hira, display, readingBase, posVi);
            if (dictMeta != null) {
                cacheKuromojiResolved(hira, dictMeta);
                return dictMeta;
            }

            return new WordMeta(hira, display, "Từ tiếng Nhật (" + posVi + ")", 0, "");
        } catch (Exception ex) {
            return null;
        }
    }

    private WordMeta enrichFromDictionary(String surfaceHira, String baseDisplay, String readingBase, String posVi) {
        if (dictionarySyncService == null) return null;
        List<String> queries = new ArrayList<>();
        if (baseDisplay != null && !baseDisplay.isBlank()) queries.add(baseDisplay.trim());
        if (!surfaceHira.equals(baseDisplay)) queries.add(surfaceHira);
        if (readingBase != null && !readingBase.isBlank() && !queries.contains(readingBase)) {
            queries.add(readingBase);
        }

        for (String q : queries) {
            try {
                DictionarySyncService.LookupResponse res = dictionarySyncService.lookup(q, false);
                Map<String, Object> payload = res == null ? null : res.payload();
                if (payload == null || !Boolean.TRUE.equals(payload.get("found"))) continue;

                String dictWord = strVal(payload.get("word"));
                if (dictWord.isEmpty()) dictWord = baseDisplay;

                String meaningVi = strVal(payload.get("meaningVi"));
                String meaningEn = strVal(payload.get("meaning"));
                String finalMeaning = !meaningVi.isEmpty()
                        ? meaningVi
                        : (!meaningEn.isEmpty() ? meaningEn + " (" + posVi + ")" : "");
                if (finalMeaning.isEmpty()) continue;

                String hv = strVal(payload.get("hanViet"));
                if ("—".equals(hv) || "-".equals(hv)) hv = "";
                int lv = parseJlptLevel(payload.get("jlpt"));
                return new WordMeta(surfaceHira, dictWord, finalMeaning, lv, hv);
            } catch (Exception ex) {
                log.debug("Dictionary lookup failed for Mojipittan word '{}': {}", q, ex.getMessage());
            }
        }
        return null;
    }

    private void cacheKuromojiResolved(String key, WordMeta meta) {
        if (resolvedKuromojiCache.size() >= 1000) {
            resolvedKuromojiCache.clear();
        }
        resolvedKuromojiCache.put(key, meta);
    }

    private static int parseJlptLevel(Object rawJlpt) {
        if (rawJlpt instanceof List<?> list) {
            for (Object item : list) {
                String s = strVal(item).toLowerCase(Locale.ROOT);
                for (int lv = 5; lv >= 1; lv--) {
                    if (s.contains("n" + lv)) return lv;
                }
            }
        }
        return 0;
    }

    private Tokenizer getTokenizer() {
        if (furiganaService != null) {
            return furiganaService.getTokenizer();
        }
        Tokenizer tok = kuromojiTokenizer;
        if (tok == null) {
            synchronized (this) {
                tok = kuromojiTokenizer;
                if (tok == null) {
                    tok = new Tokenizer();
                    kuromojiTokenizer = tok;
                }
            }
        }
        return tok;
    }

    private void ensureLoaded() {
        if (cachedPayload != null) return;
        synchronized (this) {
            if (cachedPayload != null) return;

            Map<String, WordMeta> map = new LinkedHashMap<>(9000);
            for (String[] row : CORE_KANA_WORDS) {
                String reading = toPureHiragana(row[0]);
                if (reading.length() >= 2 && reading.length() <= 7 && isPureHiraganaAndLong(reading)) {
                    int lv = Integer.parseInt(row[3]);
                    map.put(reading, new WordMeta(reading, row[1], row[2], lv, row[4]));
                }
            }

            String compoundsJson = datasetService.findContent("kanji/kanji_compounds.json", "kanji/kanji_compounds.json")
                    .orElse(null);
            if (compoundsJson != null && !compoundsJson.isBlank()) {
                try {
                    Map<String, List<Map<String, Object>>> compoundsByKanji = objectMapper.readValue(
                            compoundsJson, new TypeReference<>() {}
                    );
                    for (List<Map<String, Object>> list : compoundsByKanji.values()) {
                        if (list == null) continue;
                        for (Map<String, Object> c : list) {
                            String rawReading = strVal(c.get("r"));
                            String reading = toPureHiragana(rawReading);
                            if (reading.length() < 2 || reading.length() > 7 || !isPureHiraganaAndLong(reading)) {
                                continue;
                            }
                            if (map.containsKey(reading)) continue;
                            String word = strVal(c.get("w"));
                            String vi = strVal(c.get("vi"));
                            String hv = strVal(c.get("hv"));
                            int lv = intVal(c.get("lv"), 3);
                            if (word.isEmpty()) word = reading;
                            if (vi.isEmpty()) continue;
                            map.put(reading, new WordMeta(reading, word, vi, lv, hv));
                        }
                    }
                } catch (Exception ex) {
                    log.warn("Failed to parse kanji_compounds for Mojipittan dictionary: {}", ex.getMessage());
                }
            }

            String examplesJson = datasetService.findContent("kanji/kanji_examples.json", "kanji/kanji_examples.json")
                    .orElse(null);
            if (examplesJson != null && !examplesJson.isBlank()) {
                try {
                    Map<String, List<Map<String, Object>>> examplesByKanji = objectMapper.readValue(
                            examplesJson, new TypeReference<>() {}
                    );
                    for (List<Map<String, Object>> list : examplesByKanji.values()) {
                        if (list == null) continue;
                        for (Map<String, Object> ex : list) {
                            String reading = toPureHiragana(strVal(ex.get("r")));
                            if (reading.length() < 2 || reading.length() > 7 || !isPureHiraganaAndLong(reading)) {
                                continue;
                            }
                            if (map.containsKey(reading)) continue;
                            String word = strVal(ex.get("w"));
                            String vi = strVal(ex.get("v"));
                            if (word.isEmpty()) word = reading;
                            if (vi.isEmpty()) continue;
                            int lv = intVal(ex.get("lv"), 0);
                            map.put(reading, new WordMeta(reading, word, vi, lv, ""));
                        }
                    }
                } catch (Exception ex) {
                    log.warn("Failed to parse kanji_examples for Mojipittan dictionary: {}", ex.getMessage());
                }
            }

            List<List<Object>> compactRows = new ArrayList<>(map.size());
            for (WordMeta meta : map.values()) {
                compactRows.add(List.of(meta.reading(), meta.word(), meta.meaningVi(), meta.level(), meta.hanViet()));
            }
            Map<String, Object> wrapper = new LinkedHashMap<>();
            wrapper.put("total", compactRows.size());
            wrapper.put("words", compactRows);

            String json;
            try {
                json = objectMapper.writeValueAsString(wrapper);
            } catch (Exception ex) {
                json = "{\"total\":0,\"words\":[]}";
            }
            String etag = "\"moji-dict-" + sha256Short(json) + "\"";
            this.wordMap = Map.copyOf(map);
            this.cachedPayload = new DictionaryPayload(json, etag, compactRows.size());
            log.info("Loaded Mojipittan dictionary: {} words", compactRows.size());
        }
    }

    static String toPureHiragana(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String cleaned = raw.replaceAll("[\\s\\u3000・\\-~〜～()（）\\[\\]{}「」。、.,!?]+", "");
        StringBuilder sb = new StringBuilder(cleaned.length());
        for (int i = 0; i < cleaned.length(); i++) {
            char c = cleaned.charAt(i);
            if (c >= 0x30A1 && c <= 0x30F6) {
                sb.append((char) (c - 0x60));
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    static boolean isPureHiraganaAndLong(String s) {
        if (s == null || s.isEmpty()) return false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            boolean isHira = (c >= 0x3041 && c <= 0x3096) || c == 'ー';
            if (!isHira) return false;
        }
        return true;
    }

    private static String translatePos(String pos) {
        if (pos == null) return "Từ vựng";
        return switch (pos) {
            case "名詞" -> "Danh từ";
            case "動詞" -> "Động từ";
            case "形容詞" -> "Tính từ";
            case "副詞" -> "Phó từ";
            case "接続詞" -> "Liên từ";
            case "感動詞" -> "Thán từ";
            default -> "Từ vựng";
        };
    }

    private static String strVal(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int intVal(Object o, int fallback) {
        if (o instanceof Number n) return n.intValue();
        if (o instanceof String s && !s.isBlank()) {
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
