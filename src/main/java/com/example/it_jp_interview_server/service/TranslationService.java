package com.example.it_jp_interview_server.service;

import com.example.it_jp_interview_server.exception.ApiException;
import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.model.TranslationExercise;
import com.example.it_jp_interview_server.repository.AppUserRepository;
import com.example.it_jp_interview_server.repository.TranslationExerciseRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class TranslationService {
    private static final Logger log = LoggerFactory.getLogger(TranslationService.class);
    private static final List<String> DAILY_TYPE_ROTATION = List.of("tanbun", "short", "chubun", "chobun");

    public record PassageTemplate(
            String jlptLevel,
            String passageType,
            String title,
            String japaneseText,
            String modelTranslation,
            List<Map<String, String>> hints,
            List<Map<String, String>> grammarPoints
    ) {
    }

    private final TranslationExerciseRepository exerciseRepository;
    private final AppUserRepository userRepository;
    private final OpenAiService openAiService;
    private final ObjectMapper objectMapper;
    private final ZoneId zoneId;

    public TranslationService(
            TranslationExerciseRepository exerciseRepository,
            AppUserRepository userRepository,
            OpenAiService openAiService,
            ObjectMapper objectMapper,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone
    ) {
        this.exerciseRepository = exerciseRepository;
        this.userRepository = userRepository;
        this.openAiService = openAiService;
        this.objectMapper = objectMapper;
        this.zoneId = ZoneId.of(zone);
    }

    @Scheduled(cron = "0 5 0 * * *", zone = "${app.streak.zone:Asia/Ho_Chi_Minh}")
    @Transactional
    public void generateDailyExercisesForAllUsers() {
        LocalDate today = LocalDate.now(zoneId);
        List<AppUser> users = userRepository.findAll();
        int created = 0;
        for (AppUser user : users) {
            if (!exerciseRepository.existsByUserIdAndExerciseDateAndAutoDailyTrue(user.getId(), today)) {
                String type = DAILY_TYPE_ROTATION.get((today.getDayOfMonth() - 1) % DAILY_TYPE_ROTATION.size());
                String level = switch (today.getDayOfMonth() % 5) {
                    case 0 -> "N1";
                    case 1 -> "N5";
                    case 2 -> "N4";
                    case 3 -> "N3";
                    default -> "N2";
                };
                PassageTemplate tpl = pickTemplate(level, type, today.getDayOfYear() + user.getId().intValue());
                saveFromTemplate(user.getId(), today, level, type, tpl, true);
                created++;
            }
        }
        if (created > 0) {
            log.info("Daily scheduled task generated {} translation cards for {}", created, today);
        }
    }

    @Transactional
    public Map<String, Object> getMonthCards(AppUser user, YearMonth month, String defaultLevel) {
        String level = normalizeLevel(defaultLevel);
        LocalDate today = LocalDate.now(zoneId);
        YearMonth currentMonth = YearMonth.from(today);
        LocalDate start = month.atDay(1);
        LocalDate end = month.atEndOfMonth();

        List<TranslationExercise> existing = exerciseRepository
                .findAllByUserIdAndExerciseDateBetweenOrderByExerciseDateAscCreatedAtAsc(user.getId(), start, end);

        if (!month.isAfter(currentMonth)) {
            int maxDay = month.equals(currentMonth) ? today.getDayOfMonth() : month.lengthOfMonth();
            Set<LocalDate> existingAutoDates = new LinkedHashSet<>();
            for (TranslationExercise ex : existing) {
                if (ex.isAutoDaily()) {
                    existingAutoDates.add(ex.getExerciseDate());
                }
            }
            List<TranslationExercise> newlyAdded = new ArrayList<>();
            for (int day = 1; day <= maxDay; day++) {
                LocalDate date = month.atDay(day);
                if (!existingAutoDates.contains(date)) {
                    String type = DAILY_TYPE_ROTATION.get((day - 1) % DAILY_TYPE_ROTATION.size());
                    PassageTemplate tpl = pickTemplate(level, type, day + month.getMonthValue() * 31);
                    newlyAdded.add(buildExerciseFromTemplate(user.getId(), date, level, type, tpl, true));
                }
            }
            if (!newlyAdded.isEmpty()) {
                List<TranslationExercise> saved = exerciseRepository.saveAll(newlyAdded);
                List<TranslationExercise> merged = new ArrayList<>(existing.size() + saved.size());
                merged.addAll(existing);
                merged.addAll(saved);
                merged.sort(java.util.Comparator.comparing(TranslationExercise::getExerciseDate)
                        .thenComparing(TranslationExercise::getCreatedAt));
                existing = merged;
            }
        }

        List<Map<String, Object>> cards = existing.stream().map(this::toCardSummary).toList();
        long gradedCount = existing.stream().filter(ex -> ex.getScore() != null).count();
        int avgScore = gradedCount == 0 ? 0
                : (int) Math.round(existing.stream().filter(ex -> ex.getScore() != null)
                        .mapToInt(TranslationExercise::getScore).average().orElse(0));

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("month", month.toString());
        response.put("today", today.toString());
        response.put("defaultLevel", level);
        response.put("totalCards", cards.size());
        response.put("gradedCount", gradedCount);
        response.put("averageScore", avgScore);
        response.put("cards", cards);
        return response;
    }

    @Transactional
    public Map<String, Object> generateNow(AppUser user, String jlptLevel, String passageType, LocalDate date) {
        String level = normalizeLevel(jlptLevel);
        String type = normalizePassageType(passageType);
        LocalDate effectiveDate = date != null ? date : LocalDate.now(zoneId);

        TranslationExercise exercise = null;
        if (openAiService.isConfigured()) {
            try {
                Map<String, Object> generated = openAiService.generateTranslationExercise(level, type, effectiveDate);
                exercise = new TranslationExercise(
                        user.getId(),
                        effectiveDate,
                        level,
                        type,
                        String.valueOf(generated.getOrDefault("title", "Bài luyện dịch " + level)),
                        String.valueOf(generated.get("japaneseText")),
                        toJson(generated.getOrDefault("hints", List.of())),
                        String.valueOf(generated.get("modelTranslation")),
                        toJson(generated.getOrDefault("grammarPoints", List.of())),
                        false
                );
            } catch (Exception ex) {
                log.warn("OpenAI translation generation failed, falling back to curated bank: {}", ex.getMessage());
            }
        }

        if (exercise == null) {
            int seed = (int) (exerciseRepository.countByUserId(user.getId()) + System.currentTimeMillis() % 97);
            PassageTemplate tpl = pickTemplate(level, type, seed);
            exercise = buildExerciseFromTemplate(user.getId(), effectiveDate, level, type, tpl, false);
        }

        exercise = exerciseRepository.save(exercise);
        return toDetailMap(exercise);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getExercise(Long userId, Long id) {
        TranslationExercise exercise = exerciseRepository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài luyện dịch."));
        return toDetailMap(exercise);
    }

    @Transactional
    public Map<String, Object> gradeExercise(Long userId, Long id, String rawTranslation) {
        TranslationExercise exercise = exerciseRepository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài luyện dịch."));
        String userTranslation = rawTranslation == null ? "" : rawTranslation.trim();
        if (userTranslation.isBlank() || userTranslation.length() > 5000) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy nhập bản dịch tiếng Việt (tối đa 5.000 ký tự).");
        }

        Map<String, Object> grading = null;
        if (openAiService.isConfigured()) {
            try {
                grading = openAiService.gradeTranslationExercise(
                        exercise.getJlptLevel(),
                        exercise.getPassageType(),
                        exercise.getJapaneseText(),
                        exercise.getModelTranslation(),
                        userTranslation
                );
            } catch (Exception ex) {
                log.warn("OpenAI translation grading failed, falling back to deterministic grader: {}", ex.getMessage());
            }
        }

        if (grading == null) {
            grading = deterministicGrade(exercise, userTranslation);
        }

        int score = grading.get("score") instanceof Number n ? Math.max(0, Math.min(100, n.intValue())) : 70;
        String overallFeedback = String.valueOf(grading.getOrDefault("overallFeedback", ""));
        String revised = String.valueOf(grading.getOrDefault("revisedTranslation", exercise.getModelTranslation()));
        Object corrections = grading.getOrDefault("corrections", List.of());
        Object grammarPoints = grading.get("grammarPoints");

        exercise.setUserTranslation(userTranslation);
        exercise.setScore(score);
        exercise.setOverallFeedback(overallFeedback);
        exercise.setRevisedTranslation(revised);
        exercise.setCorrectionsJson(toJson(corrections));
        if (grammarPoints instanceof List<?> gpList && !gpList.isEmpty()) {
            exercise.setGrammarPointsJson(toJson(gpList));
        }
        exercise.setGradedAt(Instant.now());
        exercise = exerciseRepository.save(exercise);
        return toDetailMap(exercise);
    }

    private Map<String, Object> deterministicGrade(TranslationExercise exercise, String userTranslation) {
        String model = exercise.getModelTranslation() == null ? "" : exercise.getModelTranslation().trim();
        List<Map<String, String>> hints = fromJsonList(exercise.getHintsJson());
        List<Map<String, String>> grammar = fromJsonList(exercise.getGrammarPointsJson());

        Set<String> refTokens = tokenizeVietnamese(model);
        Set<String> userTokens = tokenizeVietnamese(userTranslation);
        long matched = refTokens.stream().filter(userTokens::contains).count();
        double overlap = refTokens.isEmpty() ? 0.5 : (double) matched / refTokens.size();

        double lenRatio = model.isEmpty() ? 1.0 : (double) userTranslation.length() / model.length();
        double lengthFactor = lenRatio < 0.35 ? 0.45 : lenRatio < 0.6 ? 0.72 : lenRatio > 2.2 ? 0.85 : 1.0;

        int score = (int) Math.round(Math.min(98, Math.max(25, (32 + overlap * 68) * lengthFactor)));
        if (userTranslation.equalsIgnoreCase(model)) {
            score = 100;
        }

        List<Map<String, String>> corrections = new ArrayList<>();
        if (lenRatio < 0.55) {
            corrections.add(Map.of(
                    "original", userTranslation,
                    "issue", "Bản dịch còn ngắn, có khả năng bỏ sót một số vế hoặc trạng ngữ trong câu gốc tiếng Nhật.",
                    "suggestion", model
            ));
        }

        for (Map<String, String> hint : hints) {
            if (corrections.size() >= 4) break;
            String meaning = hint.getOrDefault("meaning", "");
            String term = hint.getOrDefault("term", "");
            Set<String> hintTokens = tokenizeVietnamese(meaning);
            boolean covered = !hintTokens.isEmpty() && hintTokens.stream().anyMatch(userTokens::contains);
            if (!covered && !term.isBlank() && !meaning.isBlank()) {
                corrections.add(Map.of(
                        "original", "(Từ khóa chưa rõ: " + term + ")",
                        "issue", "Chưa thể hiện sát nghĩa của từ/cụm “" + term + "” (" + hint.getOrDefault("reading", "") + ").",
                        "suggestion", meaning
                ));
            }
        }

        if (corrections.isEmpty() && score < 95) {
            corrections.add(Map.of(
                    "original", userTranslation,
                    "issue", "Ý chính đúng; có thể trau chuốt câu chữ tự nhiên hơn theo ngữ cảnh văn viết Nhật–Việt.",
                    "suggestion", model
            ));
        }

        String feedback = score >= 85
                ? "Xuất sắc! Bạn đã nắm chắc ý chính và diễn đạt sát nghĩa cấu trúc tiếng Nhật."
                : score >= 65
                ? "Khá tốt! Bạn hiểu nội dung chính, hãy xem lại các gợi ý từ vựng và cấu trúc ngữ pháp bên dưới để dịch mượt hơn."
                : "Cần chú ý bổ sung đầy đủ các từ khóa và sắc thái ngữ pháp (nhất là vế điều kiện/nguyên nhân) trước khi chốt bản dịch.";

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("score", score);
        result.put("overallFeedback", feedback);
        result.put("revisedTranslation", model);
        result.put("corrections", corrections);
        result.put("grammarPoints", grammar);
        return result;
    }

    private static Set<String> tokenizeVietnamese(String text) {
        if (text == null || text.isBlank()) return Set.of();
        return Arrays.stream(text.toLowerCase(Locale.ROOT)
                        .replaceAll("[^\\p{L}\\p{Nd}\\s]", " ")
                        .split("\\s+"))
                .filter(tok -> tok.length() >= 2)
                .collect(LinkedHashSet::new, Set::add, Set::addAll);
    }

    private void saveFromTemplate(Long userId, LocalDate date, String level, String type, PassageTemplate tpl, boolean autoDaily) {
        exerciseRepository.save(buildExerciseFromTemplate(userId, date, level, type, tpl, autoDaily));
    }

    private TranslationExercise buildExerciseFromTemplate(
            Long userId, LocalDate date, String level, String type, PassageTemplate tpl, boolean autoDaily
    ) {
        return new TranslationExercise(
                userId,
                date,
                level,
                type,
                tpl.title(),
                tpl.japaneseText(),
                toJson(tpl.hints()),
                tpl.modelTranslation(),
                toJson(tpl.grammarPoints()),
                autoDaily
        );
    }

    private Map<String, Object> toCardSummary(TranslationExercise ex) {
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("id", ex.getId());
        card.put("exerciseDate", ex.getExerciseDate().toString());
        card.put("dayOfMonth", ex.getExerciseDate().getDayOfMonth());
        card.put("jlptLevel", ex.getJlptLevel());
        card.put("passageType", ex.getPassageType());
        card.put("passageTypeLabel", passageTypeLabel(ex.getPassageType()));
        card.put("title", ex.getTitle());
        String ja = ex.getJapaneseText() == null ? "" : ex.getJapaneseText();
        card.put("japanesePreview", ja.length() > 70 ? ja.substring(0, 70) + "…" : ja);
        card.put("autoDaily", ex.isAutoDaily());
        card.put("graded", ex.getScore() != null);
        card.put("score", ex.getScore());
        return card;
    }

    private Map<String, Object> toDetailMap(TranslationExercise ex) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("id", ex.getId());
        detail.put("exerciseDate", ex.getExerciseDate().toString());
        detail.put("jlptLevel", ex.getJlptLevel());
        detail.put("passageType", ex.getPassageType());
        detail.put("passageTypeLabel", passageTypeLabel(ex.getPassageType()));
        detail.put("title", ex.getTitle());
        detail.put("japaneseText", ex.getJapaneseText());
        detail.put("hints", fromJsonList(ex.getHintsJson()));
        detail.put("modelTranslation", ex.getModelTranslation());
        detail.put("userTranslation", ex.getUserTranslation() == null ? "" : ex.getUserTranslation());
        detail.put("graded", ex.getScore() != null);
        detail.put("score", ex.getScore());
        detail.put("overallFeedback", ex.getOverallFeedback() == null ? "" : ex.getOverallFeedback());
        detail.put("revisedTranslation", ex.getRevisedTranslation() == null ? "" : ex.getRevisedTranslation());
        detail.put("corrections", fromJsonList(ex.getCorrectionsJson()));
        detail.put("grammarPoints", fromJsonList(ex.getGrammarPointsJson()));
        detail.put("autoDaily", ex.isAutoDaily());
        return detail;
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            return "[]";
        }
    }

    private List<Map<String, String>> fromJsonList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return List.of();
        }
    }

    public static String normalizeLevel(String level) {
        if (level == null) return "N2";
        return switch (level.trim().toUpperCase(Locale.ROOT)) {
            case "N5", "N4", "N3", "N2", "N1" -> level.trim().toUpperCase(Locale.ROOT);
            default -> "N2";
        };
    }

    public static String normalizePassageType(String type) {
        if (type == null) return "tanbun";
        return switch (type.trim().toLowerCase(Locale.ROOT)) {
            case "short", "tanbun", "chubun", "chobun" -> type.trim().toLowerCase(Locale.ROOT);
            default -> "tanbun";
        };
    }

    public static String passageTypeLabel(String type) {
        return switch (type) {
            case "short" -> "Câu ngắn";
            case "tanbun" -> "Đoản văn";
            case "chubun" -> "Trung văn";
            case "chobun" -> "Trường văn";
            default -> "Đoản văn";
        };
    }

    private PassageTemplate pickTemplate(String level, String type, int seed) {
        List<PassageTemplate> pool = BANK.stream()
                .filter(item -> item.jlptLevel().equals(level) && item.passageType().equals(type))
                .toList();
        if (pool.isEmpty()) {
            pool = BANK.stream().filter(item -> item.passageType().equals(type)).toList();
        }
        int index = Math.floorMod(seed, pool.size());
        return pool.get(index);
    }

    private static Map<String, String> hint(String term, String reading, String meaning) {
        return Map.of("term", term, "reading", reading, "meaning", meaning);
    }

    private static Map<String, String> grammar(String pattern, String reading, String level, String meaning, String usage, String example) {
        return Map.of(
                "pattern", pattern,
                "reading", reading,
                "level", level,
                "meaning", meaning,
                "usage", usage,
                "example", example
        );
    }

    private static final List<PassageTemplate> BANK = List.of(
            // ===== N5 =====
            new PassageTemplate("N5", "short", "Thói quen học buổi sáng",
                    "毎朝七時に起きて、日本語の単語を二十個覚えます。",
                    "Mỗi sáng tôi dậy lúc 7 giờ và học thuộc 20 từ vựng tiếng Nhật.",
                    List.of(hint("毎朝", "まいあさ", "mỗi sáng"), hint("単語", "たんご", "từ vựng"), hint("覚えます", "おぼえます", "nhớ, học thuộc")),
                    List.of(grammar("〜て、〜", "て", "N5", "Liệt kê hành động theo trình tự thời gian (rồi thì)", "Vて-form + V", "朝ごはんを食べて、会社へ行きます。"))
            ),
            new PassageTemplate("N5", "short", "Đi tàu điện đi làm",
                    "家から駅まで歩いて十分ぐらいかかります。",
                    "Từ nhà đến nhà ga đi bộ mất khoảng 10 phút.",
                    List.of(hint("駅", "えき", "nhà ga"), hint("歩いて", "あるいて", "đi bộ"), hint("かかります", "かかります", "mất (thời gian)")),
                    List.of(grammar("〜から〜まで", "から〜まで", "N5", "Từ ... đến ... (địa điểm / thời gian)", "N1 + から + N2 + まで", "九時から五時まで働きます。"))
            ),
            new PassageTemplate("N5", "tanbun", "Cuối tuần đi thư viện",
                    "先週の日曜日、友達と近くの図書館へ行きました。とても静かでしたから、二時間ぐらい漢字の勉強をしました。その後で、駅前のカフェでコーヒーを飲みながら話しました。",
                    "Chủ nhật tuần trước, tôi đã cùng bạn đến thư viện gần nhà. Vì ở đó rất yên tĩnh nên tôi đã học chữ Hán khoảng 2 tiếng. Sau đó, chúng tôi vừa uống cà phê vừa trò chuyện ở quán trước nhà ga.",
                    List.of(hint("図書館", "としょかん", "thư viện"), hint("静か", "しずか", "yên tĩnh"), hint("駅前", "えきまえ", "trước ga")),
                    List.of(
                            grammar("〜から（理由）", "から", "N5", "Vì ... nên ... (nêu lý do)", "Câu nguyên nhân + から、Câu kết quả", "時間がないから、急ぎます。"),
                            grammar("Vながら", "ながら", "N4/N5", "Vừa làm V1 vừa làm V2", "Vます (bỏ ます) + ながら + V2", "音楽を聞きながら勉強します。")
                    )
            ),
            new PassageTemplate("N5", "chubun", "Một ngày của kỹ sư mới ở Tokyo",
                    "私は先月日本に来ました。今、東京のIT会社で働いています。朝は八時半に電車で会社へ行きます。会社の人たちはとても親切で、分からないことがあればいつも優しく教えてくれます。昼ご飯はよく同僚と社食で食べます。日本の料理はおいしくて安いですが、少し甘いと思います。夜、寮に帰ってから毎日一時間ぐらい日本語のニュースを聞いています。",
                    "Tôi đã đến Nhật vào tháng trước. Hiện tại tôi đang làm việc tại một công ty IT ở Tokyo. Buổi sáng tôi đi tàu điện đến công ty lúc 8 giờ rưỡi. Mọi người ở công ty rất thân thiện, mỗi khi có điều chưa hiểu họ luôn chỉ bảo nhẹ nhàng. Bữa trưa tôi thường ăn ở căng-tin công ty cùng đồng nghiệp. Đồ ăn Nhật vừa ngon vừa rẻ nhưng tôi thấy hơi ngọt một chút. Buổi tối sau khi về ký túc xá, ngày nào tôi cũng nghe tin tức tiếng Nhật khoảng 1 tiếng.",
                    List.of(hint("親切", "しんせつ", "thân thiện"), hint("同僚", "どうりょう", "đồng nghiệp"), hint("社食", "しゃしょく", "căng-tin công ty")),
                    List.of(
                            grammar("Vてくれます", "てくれます", "N5/N4", "Ai đó làm giúp mình việc gì", "Người khác + が + Vてくれます", "先輩が資料を作ってくれました。"),
                            grammar("Vてから", "てから", "N5", "Sau khi làm V1 thì làm V2", "Vて + から", "手を洗ってから食べます。")
                    )
            ),
            new PassageTemplate("N5", "chobun", "Chuyến du lịch đầu tiên bằng Shinkansen",
                    "先月の連休に、初めて新幹線に乗って京都へ行きました。東京駅はとても大きくて人が多かったので、最初は少し迷いました。でも、駅の係員に道を聞いて、無事にホームに着くことができました。\n\n新幹線の中はとてもきれいで静かでした。窓から富士山が見えたとき、思わず写真を撮りました。京都に着いてから、古いお寺を見たり、抹茶のアイスクリームを食べたりしました。\n\n少し疲れましたが、日本の伝統的な文化を感じることができて、本当に良い思い出になりました。次は秋にまた行って、紅葉を見たいと思います。",
                    "Vào kỳ nghỉ dài tháng trước, lần đầu tiên tôi đã đi Shinkansen đến Kyoto. Ga Tokyo rất lớn và đông người nên lúc đầu tôi hơi bị lạc. Nhưng nhờ hỏi đường nhân viên nhà ga, tôi đã đến được sân ga an toàn.\n\nBên trong tàu Shinkansen rất sạch sẽ và yên tĩnh. Khi nhìn thấy núi Phú Sĩ qua cửa sổ, tôi bất giác chụp ảnh ngay. Sau khi tới Kyoto, tôi đã tham quan chùa cổ và ăn kem trà xanh.\n\nDù hơi mệt một chút nhưng tôi đã cảm nhận được văn hóa truyền thống Nhật Bản, thực sự trở thành một kỷ niệm đẹp. Lần tới tôi muốn quay lại vào mùa thu để ngắm lá đỏ.",
                    List.of(hint("連休", "れんきゅう", "kỳ nghỉ liên tiếp"), hint("係員", "かかりいん", "nhân viên phụ trách"), hint("思い出", "おもいで", "kỷ niệm")),
                    List.of(
                            grammar("〜たり〜たりする", "たり〜たりする", "N5", "Làm những việc như A, B (liệt kê tiêu biểu)", "Vた + り + Vた + りする", "休みの日は本を読んだり、映画を見たりします。"),
                            grammar("Vることができる", "ことができる", "N5", "Có thể làm gì đó", "V辞書形 + ことができる", "日本語でメールを書くことができます。")
                    )
            ),

            // ===== N4 =====
            new PassageTemplate("N4", "short", "Chuẩn bị cho buổi họp sáng",
                    "会議が始まる前に、資料を全員に配っておいてください。",
                    "Trước khi cuộc họp bắt đầu, hãy phát sẵn tài liệu cho tất cả mọi người nhé.",
                    List.of(hint("資料", "しりょう", "tài liệu"), hint("配る", "くばる", "phát, chia"), hint("全員", "ぜんいん", "toàn bộ thành viên")),
                    List.of(grammar("Vておく", "ておく", "N4", "Làm sẵn việc gì để chuẩn bị trước", "Vて + おく（〜ておいてください）", "旅行の前に切符を買っておきます。"))
            ),
            new PassageTemplate("N4", "tanbun", "Bí quyết hỏi Senpai hiệu quả",
                    "職場で分からない問題があったとき、すぐに聞くのではなく、まず十五分ほど自分で調べてみるようにしています。その上で質問すると、先輩も状況を理解しやすくなり、より早く解決できます。",
                    "Khi có vấn đề chưa hiểu ở nơi làm việc, tôi cố gắng không hỏi ngay mà tự tìm hiểu trước khoảng 15 phút. Sau đó mới hỏi thì tiền bối cũng dễ hiểu tình huống hơn và có thể giải quyết nhanh hơn.",
                    List.of(hint("職場", "しょくば", "nơi làm việc"), hint("調べる", "しらべる", "tìm hiểu, tra cứu"), hint("解決", "かいけつ", "giải quyết")),
                    List.of(
                            grammar("〜ようにしている", "ようにしている", "N4", "Cố gắng duy trì thói quen làm gì đó", "V辞書形 / Vない + ようにしている", "毎日十語覚えるようにしています。"),
                            grammar("Vやすくなる", "やすくなる", "N4", "Trở nên dễ làm gì hơn", "Vます + やすく + なる", "説明を聞いて分かりやすくなりました。")
                    )
            ),
            new PassageTemplate("N4", "chubun", "Thói quen ghi chú công việc ở công ty Nhật",
                    "日本の企業では、新人の頃からメモを取る習慣がとても大切にされています。口頭で指示を受けたときに記憶だけに頼ると、細かい条件や締め切りを忘れてしまうことがあるからです。私の先輩も「一度教えたことは自分のノートにまとめておくと、次に同じ作業をするときに迷わないよ」と教えてくれました。最初は書くことに時間がかかりましたが、今では要点だけを素早く書き留められるようになりました。",
                    "Tại các doanh nghiệp Nhật Bản, thói quen ghi chép ngay từ khi mới vào công ty rất được coi trọng. Lý do là khi nhận chỉ thị bằng lời nói, nếu chỉ dựa vào trí nhớ thì đôi khi ta sẽ quên mất các điều kiện chi tiết hoặc hạn chót. Tiền bối của tôi cũng khuyên rằng: 'Nếu tổng hợp sẵn những gì đã được chỉ dạy vào sổ tay của mình thì lần sau khi làm tác vụ tương tự sẽ không bị lúng túng'. Lúc đầu việc ghi chép hơi tốn thời gian, nhưng giờ tôi đã có thể ghi nhanh chỉ những ý chính.",
                    List.of(hint("口頭", "こうとう", "bằng lời nói"), hint("頼る", "たよる", "dựa dẫm vào"), hint("要点", "ようてん", "ý chính")),
                    List.of(
                            grammar("Vてしまう", "てしまう", "N4", "Lỡ làm gì / hoàn thành mất điều gì (tiếc nuối)", "Vて + しまう", "大切なメールを消してしまいました。"),
                            grammar("Vようになる", "ようになる", "N4", "Trở nên có thể / chuyển sang trạng thái mới", "V可能形 / V辞書形 + ようになる", "日本語が少し話せるようになりました。")
                    )
            ),
            new PassageTemplate("N4", "chobun", "Kinh nghiệm sống tự lập khi mới sang Nhật",
                    "日本での生活が始まったばかりの頃は、ゴミの出し方や銀行の手続きなど、分からないルールがたくさんありました。特にゴミ出しの曜日や分別方法は地域によって違うので、アパートの案内をよく確認しなければなりませんでした。\n\nある日、近所のおばあさんが私が迷っているのを見て、親切にゴミ袋の種類を説明してくれました。それ以来、朝の挨拶を交わすようになり、地域の祭りにも誘ってもらえました。\n\n生活習慣の違いに戸惑うこともありますが、周囲の人と少しずつコミュニケーションを取ることで、不安は楽しい発見に変わっていきます。",
                    "Khi cuộc sống tại Nhật mới bắt đầu, có rất nhiều quy tắc tôi chưa biết như cách đổ rác hay thủ tục ngân hàng. Đặc biệt là ngày đổ rác và cách phân loại khác nhau tùy từng khu vực, nên tôi đã phải kiểm tra kỹ bảng hướng dẫn của khu căn hộ.\n\nMột hôm, bà cụ hàng xóm thấy tôi đang lúng túng liền nhiệt tình giải thích loại túi rác giúp tôi. Kể từ đó, chúng tôi bắt đầu chào hỏi nhau mỗi sáng và tôi còn được mời tham gia lễ hội địa phương nữa.\n\nDù đôi lúc vẫn bỡ ngỡ trước sự khác biệt thói quen sinh hoạt, nhưng nhờ từng bước giao tiếp với mọi người xung quanh, nỗi lo lắng dần biến thành những khám phá thú vị.",
                    List.of(hint("分別", "ぶんべつ", "phân loại"), hint("近所", "きんじょ", "hàng xóm, vùng lân cận"), hint("戸惑う", "とまどう", "lúng túng, bỡ ngỡ")),
                    List.of(
                            grammar("〜たばかり", "たばかり", "N4", "Vừa mới làm xong (theo cảm giác người nói)", "Vた + ばかりだ", "先月日本に来たばかりです。"),
                            grammar("〜によって違う", "によってちがう", "N4/N3", "Khác nhau tùy thuộc vào ...", "N + によって", "季節によって天気が変わります。"),
                            grammar("Vていく（変化）", "ていく", "N4", "Dần dần thay đổi hướng về tương lai", "Vて + いく", "これから日本語がもっと上達していくと思います。")
                    )
            ),

            // ===== N3 =====
            new PassageTemplate("N3", "short", "Báo cáo sớm khi có nguy cơ trễ deadline",
                    "予定通りに作業が進まない場合は、締め切り前ではなく早めに相談すべきだ。",
                    "Trong trường hợp công việc không tiến triển đúng dự kiến, nên trao đổi sớm chứ không phải đợi đến sát hạn chót.",
                    List.of(hint("予定通り", "よていどおり", "đúng như dự kiến"), hint("締め切り", "しめきり", "hạn chót"), hint("早めに", "はやめに", "sớm hơn một chút")),
                    List.of(grammar("〜べきだ", "べきだ", "N3", "Nên làm gì (mang tính trách nhiệm, bổn phận)", "V辞書形 + べきだ", "約束の時間は守るべきです。"))
            ),
            new PassageTemplate("N3", "tanbun", "Giá trị của code review trong nhóm",
                    "チーム開発において、コードレビューはバグを見つけるためだけに行うものではない。設計の意図を共有し、チーム全体の技術力を高める絶好の機会でもある。指摘を受けた際には感情的にならず、まずは相手の視点で考えてみることが大切だ。",
                    "Trong phát triển nhóm, code review không phải chỉ thực hiện để tìm bug. Đó còn là cơ hội tuyệt vời để chia sẻ ý đồ thiết kế và nâng cao năng lực kỹ thuật của cả team. Khi nhận góp ý, điều quan trọng là không phản ứng theo cảm tính mà hãy thử đứng ở góc nhìn của đối phương để suy nghĩ trước.",
                    List.of(hint("設計の意図", "せっけいのいと", "ý đồ thiết kế"), hint("指摘", "してき", "chỉ ra, góp ý"), hint("視点", "してん", "góc nhìn")),
                    List.of(
                            grammar("〜において", "において", "N3", "Ở, tại, trong lĩnh vực/phạm vi ...", "N + において", "IT業界において英語力も重要です。"),
                            grammar("〜ためだけに〜ものではない", "ためだけに〜ものではない", "N3", "Không phải chỉ nhằm mục đích... mà...", "Vるためだけに + Vものではない", "仕事はお金のためだけにするものではありません。")
                    )
            ),
            new PassageTemplate("N3", "chubun", "Thay đổi thói quen làm việc từ xa",
                    "近年、テレワークが普及したことで、通勤時間がなくなり自分の時間を増やせたという人が多い。一方で、画面越しでは相手の表情や雰囲気が読み取りにくく、ちょっとした確認が後回しになりがちだという課題も指摘されている。こうした問題を解決するため、オンラインでも朝の短いミーティングを欠かさず行い、雑談しやすい雰囲気づくりに力を入れる企業が増えてきた。",
                    "Những năm gần đây, nhờ làm việc từ xa phổ biến, nhiều người cho biết đã bỏ được thời gian đi làm và có thêm thời gian cho bản thân. Mặt khác, cũng có ý kiến chỉ ra vấn đề rằng qua màn hình rất khó đọc được nét mặt hay không khí của đối phương, nên những xác nhận nhỏ rất dễ bị trì hoãn. Để giải quyết vấn đề đó, ngày càng nhiều doanh nghiệp duy trì họp ngắn buổi sáng dù làm online và chú trọng tạo bầu không khí dễ trò chuyện.",
                    List.of(hint("普及", "ふきゅう", "phổ cập, phổ biến"), hint("後回し", "あとまわし", "để sau, trì hoãn"), hint("欠かさず", "かかさず", "không bỏ sót")),
                    List.of(
                            grammar("〜一方で", "いっぽうで", "N3", "Mặt khác thì ... (tương phản hai vế)", "Thể thông thường + 一方で", "便利な一方で、危険もあります。"),
                            grammar("〜がちだ", "がちだ", "N3", "Hay có khuynh hướng (tiêu cực)", "Vます / N + がちだ", "忙しいと連絡を忘れがちです。")
                    )
            ),
            new PassageTemplate("N3", "chobun", "Học ngoại ngữ và sức mạnh của việc lặp lại",
                    "日本語を勉強している人の中には、「せっかく単語を覚えても、数日経つと忘れてしまう」と悩む人が少なくない。しかし、忘れること自体は人間の脳にとって自然な仕組みであり、落ち込む必要はないという。\n\n大切なのは、一度で完璧に覚えようとすることではなく、忘れかけたタイミングで繰り返し思い出すことだ。テスト形式で間違えた単語ほど記憶に残りやすいという研究結果もある。\n\nしたがって、短い時間でも毎日ゲームやカードで復習を続けるうちに、知識は確実に自分のものになっていく。焦らず自分のペースで積み上げることこそが、上達への一番の近道と言えるだろう。",
                    "Trong số những người học tiếng Nhật, không ít người trăn trở rằng 'đã mất công học từ vựng mà vài ngày sau lại quên mất'. Tuy nhiên, bản thân việc quên là cơ chế tự nhiên của não bộ con người nên không cần phải buồn chán.\n\nĐiều quan trọng không phải là cố nhớ hoàn hảo trong một lần, mà là gợi nhớ lặp đi lặp lại đúng thời điểm sắp quên. Cũng có nghiên cứu cho thấy những từ làm sai khi kiểm tra lại càng dễ đọng sâu trong trí nhớ.\n\nDo đó, trong lúc duy trì ôn tập mỗi ngày dù chỉ thời gian ngắn bằng game hay thẻ từ, kiến thức sẽ chắc chắn trở thành của riêng bạn. Không nóng vội mà tích lũy theo nhịp độ bản thân chính là con đường tắt nhanh nhất dẫn tới tiến bộ.",
                    List.of(hint("仕組み", "しくみ", "cơ chế"), hint("積み上げる", "つみあげる", "tích lũy"), hint("近道", "ちかみち", "đường tắt")),
                    List.of(
                            grammar("せっかく〜のに／ても", "せっかく", "N3", "Đã cất công/khó khăn lắm mới...", "せっかく + Mệnh đề", "せっかく作ったのに、消えてしまいました。"),
                            grammar("〜うちに", "うちに", "N3", "Trong lúc / nhân khi trạng thái còn giữ...", "Vる／Vている + うちに", "忘れないうちにメモしておきます。"),
                            grammar("〜こそが", "こそが", "N3", "Chính ... mới là ... (nhấn mạnh)", "N + こそ", "継続こそが成功の鍵です。")
                    )
            ),

            // ===== N2 =====
            new PassageTemplate("N2", "short", "Ứng phó sự cố bằng phương pháp loại trừ",
                    "本番環境で障害が発生した際は、推測に頼らずログを基に原因を切り分けるべきだ。",
                    "Khi sự cố xảy ra trên môi trường production, cần khoanh vùng nguyên nhân dựa trên log thay vì dựa vào suy đoán.",
                    List.of(hint("本番環境", "ほんばんかんきょう", "môi trường production"), hint("推測", "すいそく", "suy đoán"), hint("切り分ける", "きりわける", "khoanh vùng, tách bạch")),
                    List.of(grammar("〜を基に（して）", "をもとに", "N2", "Dựa trên cơ sở / nền tảng ...", "N + を基に（して）", "アンケート結果を基に改善案を考えます。"))
            ),
            new PassageTemplate("N2", "tanbun", "Nghệ thuật giao tiếp Horenso đúng thời điểm",
                    "業務の進捗に遅れが生じる恐れがある場合、問題が完全に解決してから報告しようとするのは逆効果になりかねない。早い段階で現状と想定されるリスクを共有することで、チーム全体で手戻りを最小限に抑えることが可能になる。",
                    "Khi có nguy cơ tiến độ công việc bị chậm, việc cố đợi giải quyết xong hoàn toàn rồi mới báo cáo rất có thể phản tác dụng. Nhờ chia sẻ sớm hiện trạng và rủi ro dự kiến, toàn team sẽ có thể giảm thiểu tối đa việc phải làm lại.",
                    List.of(hint("恐れがある", "おそれがある", "có nguy cơ"), hint("逆効果", "ぎゃくこうか", "phản tác dụng"), hint("手戻り", "てもどり", "làm lại từ đầu (rework)")),
                    List.of(
                            grammar("〜かねない", "かねない", "N2", "Có nguy cơ / có khả năng xấu xảy ra", "Vます + かねない", "無理をすると体を壊しかねません。"),
                            grammar("〜ことで", "ことで", "N2/N3", "Nhờ việc / thông qua việc...", "V辞書形 / Vた + ことで", "自動化したことで作業時間が減りました。")
                    )
            ),
            new PassageTemplate("N2", "chubun", "Tầm quan trọng của tài liệu thiết kế rõ ràng",
                    "システム開発の現場では、動くプログラムを作る能力だけでなく、誰が読んでも誤解のない設計書を書く力も同様に求められる。仕様書が曖昧なまま実装を進めてしまうと、開発者とテスト担当者の間で認識のずれが生じ、リリース直前に大規模な修正を余儀なくされるケースが少なくない。そのため、レビューの段階であえて疑問点を徹底的に洗い出し、用語の定義まで統一しておくことが品質担保につながるのだ。",
                    "Tại hiện trường phát triển hệ thống, không chỉ năng lực viết chương trình chạy được mà khả năng viết tài liệu thiết kế khiến ai đọc cũng không hiểu nhầm cũng được đòi hỏi tương đương. Nếu cứ tiến hành lập trình khi đặc tả còn mơ hồ, sự lệch pha nhận thức giữa dev và tester sẽ phát sinh, dẫn đến không ít trường hợp buộc phải sửa chữa quy mô lớn ngay trước ngày release. Vì vậy, việc chủ động rà soát triệt để mọi điểm nghi vấn ngay từ bước review và thống nhất cả định nghĩa thuật ngữ sẽ giúp đảm bảo chất lượng.",
                    List.of(hint("誤解", "ごかい", "hiểu nhầm"), hint("認識のずれ", "にんしきのずれ", "lệch nhận thức"), hint("洗い出す", "あらいだす", "rà soát, làm rõ hết")),
                    List.of(
                            grammar("〜を余儀なくされる", "をよぎなくされる", "N2/N1", "Buộc phải làm gì đó (không còn lựa chọn khác)", "N + を余儀なくされる", "台風により計画の変更を余儀なくされた。"),
                            grammar("〜につながる", "につながる", "N2", "Dẫn tới, gắn liền với kết quả...", "N / Vこと + につながる", "小さな工夫が大きな成果につながります。")
                    )
            ),
            new PassageTemplate("N2", "chobun", "Chuyển đổi số và khoảng cách thế hệ trong doanh nghiệp Nhật",
                    "日本の中小企業において、デジタルトランスフォーメーション（DX）の推進が叫ばれて久しいが、単に新しいツールを導入しただけでは期待通りの成果が上がらないことも多い。現場の社員が従来の業務フローに慣れ親しんでいるほど、システム変更に対する心理的な抵抗は強まりやすいものだ。\n\nある製造業の会社では、紙の日報を廃止してクラウド管理へ移行しようとした際、ベテラン社員から「入力に手間がかかりすぎる」という不満が相次いだ。そこでIT担当者は、機能の多さよりも現場が迷わず使えるシンプルな画面設計を優先し、操作に不慣れな社員の席へ足を運んで丁寧にフォローを行った。\n\nその結果、数か月後には入力ミスが激減しただけでなく、過去の不具合データを即座に検索できるようになり、業務全体の生産性が飛躍的に向上したという。技術革新とは、ツールそのものよりも使う人の視点に寄り添う姿勢によって初めて定着するものなのである。",
                    "Tại các doanh nghiệp vừa và nhỏ ở Nhật, dù việc thúc đẩy chuyển đổi số (DX) đã được kêu gọi từ lâu, nhưng nhiều khi chỉ đưa công cụ mới vào lại không mang lại hiệu quả như kỳ vọng. Nhân viên hiện trường càng quen thuộc với quy trình cũ bao nhiêu thì tâm lý kháng cự đối với thay đổi hệ thống lại càng dễ mạnh bấy nhiêu.\n\nTại một công ty sản xuất nọ, khi định bỏ báo cáo ngày bằng giấy để chuyển sang quản lý trên cloud, đã liên tiếp xuất hiện phàn nàn từ nhân viên kỳ cựu rằng 'nhập liệu quá mất công'. Trước tình hình đó, bộ phận IT đã ưu tiên thiết kế giao diện đơn giản để hiện trường dùng không bị rối thay vì nhiều tính năng, đồng thời trực tiếp tới chỗ làm việc của những nhân viên chưa quen thao tác để hỗ trợ tận tình.\n\nKết quả là vài tháng sau không chỉ lỗi nhập liệu giảm mạnh, mà còn có thể tra cứu ngay dữ liệu sự cố trước đây, giúp năng suất toàn bộ công việc tăng vượt bậc. Đổi mới công nghệ chỉ thực sự bén rễ nhờ thái độ đồng hành theo góc nhìn người dùng hơn là bản thân công cụ.",
                    List.of(hint("抵抗", "ていこう", "kháng cự, phản kháng"), hint("相次ぐ", "あいつぐ", "xảy ra liên tiếp"), hint("飛躍的", "ひやくてき", "vượt bậc, nhảy vọt")),
                    List.of(
                            grammar("〜て久しい", "てひさしい", "N2/N1", "Đã từ rất lâu kể từ khi...", "Vて + 久しい", "少子化が問題視されて久しい。"),
                            grammar("〜ほど〜", "ほど", "N3/N2", "Càng ... thì càng ...", "Vば + V辞書形 + ほど", "考えれば考えるほど分からなくなる。"),
                            grammar("〜によって初めて", "によってはじめて", "N2", "Chỉ nhờ vào ... mới lần đầu tiên...", "N + によって初めて", "経験して初めて親の苦労が分かった。")
                    )
            ),

            // ===== N1 =====
            new PassageTemplate("N1", "short", "Tầm quan trọng của sự điềm tĩnh khi đàm phán",
                    "予期せぬトラブルに見舞われたときこそ、冷静さを失わずに大局を見極める姿勢が問われる。",
                    "Chính những lúc gặp phải sự cố không lường trước, bản lĩnh giữ bình tĩnh và nhìn nhận đại cục mới thực sự bị thử thách.",
                    List.of(hint("予期せぬ", "よきせぬ", "không lường trước"), hint("見舞われる", "みまわれる", "gặp phải (tai họa/sự cố)"), hint("大局", "たいきょく", "đại cục")),
                    List.of(grammar("〜ときこそ", "ときこそ", "N2/N1", "Chính những lúc ... mới càng ...", "Vる / Vた + ときこそ", "ピンチのときこそチャンスがある。"))
            ),
            new PassageTemplate("N1", "tanbun", "Mặt trái của việc quá phụ thuộc vào AI",
                    "生成AIの目覚ましい進化に伴い、膨大な情報を瞬時に要約・作成できるようになった反面、人間自身が論理を組み立てる力を損ないかねないとの懸念も根強い。道具を使いこなす主体性を保つ上でも、得られた出力を鵜呑みにせず批判的に検証する習慣が不可欠だ。",
                    "Cùng với sự tiến hóa vượt bậc của AI tạo sinh, con người có thể tóm tắt và tạo lượng thông tin khổng lồ trong chớp mắt, nhưng ngược lại cũng tồn tại lo ngại sâu sắc rằng nó có thể làm suy giảm chính năng lực lập luận của con người. Để giữ vững tính chủ động làm chủ công cụ, thói quen kiểm chứng phản biện thay vì tin nguyên xi kết quả đầu ra là điều không thể thiếu.",
                    List.of(hint("に伴い", "にともない", "cùng với, đi kèm với"), hint("懸念", "けねん", "lo ngại, quan ngại"), hint("鵜呑み", "うのみ", "nuốt chửng / tin mù quáng")),
                    List.of(
                            grammar("〜反面", "はんめん", "N2/N1", "Một mặt ... nhưng mặt khác lại ...", "Thể thông thường + 反面", "この仕事はやりがいがある反面、責任も重い。"),
                            grammar("〜上でも", "うえでも", "N1", "Ngay cả xét trên phương diện / để làm...", "V辞書形 / Nの + 上でも", "健康を維持する上でも運動は大切だ。")
                    )
            ),
            new PassageTemplate("N1", "chubun", "Sự hoàn hảo và tốc độ ra quyết định trong dự án",
                    "品質を極限まで突き詰める姿勢は称賛に値するものの、市場環境が目まぐるしく変化する現代においては、完璧を期すあまり意思決定が後手に回ってしまう危険性も孕んでいる。重要なのは、現時点で利用可能な情報から最善の仮説を立て、一定の検証を経た上で迅速に実行へ移す柔軟さである。試行錯誤の中で得られた知見を即座にフィードバックし、軌道修正を図ることこそが、結果として組織の競争力を揺るぎないものにするのである。",
                    "Thái độ theo đuổi chất lượng tới mức tối đa tuy đáng khen ngợi, nhưng trong bối cảnh thị trường biến đổi chóng mặt hiện nay, nó cũng tiềm ẩn nguy cơ vì quá cầu toàn mà việc ra quyết định bị chậm chân. Điều quan trọng là sự linh hoạt biết dựng giả thuyết tối ưu từ thông tin hiện có và nhanh chóng bắt tay thực thi sau khi kiểm chứng ở mức nhất định. Chính việc lập tức phản hồi tri thức thu được trong quá trình thử–sai và điều chỉnh quỹ đạo kịp thời rốt cuộc mới tạo nên sức cạnh tranh vững chắc cho tổ chức.",
                    List.of(hint("称賛に値する", "しょうさんにあたいする", "đáng được ca ngợi"), hint("目まぐるしい", "めまぐるしい", "chóng mặt, nhanh"), hint("揺るぎない", "ゆるぎない", "vững chắc không lay chuyển")),
                    List.of(
                            grammar("〜に値する", "にあたいする", "N1", "Xứng đáng với ... (khen ngợi/tin tưởng)", "N / Vる + に値する", "彼の功績は尊敬に値する。"),
                            grammar("〜あまり", "あまり", "N2/N1", "Vì quá ... đến mức (dẫn tới hậu quả)", "Nの / V辞書形 + あまり", "緊張のあまり声が震えてしまった。")
                    )
            ),
            new PassageTemplate("N1", "chobun", "Nghịch lý của giao tiếp đa văn hóa nơi công sở",
                    "グローバル化が進展する中、多様なバックグラウンドを持つ人材が協働する職場では、いわゆる「阿吽の呼吸」に頼った暗黙の了解はもはや通用しにくい。言葉を尽くさずとも意図が伝わるはずだという思い込みこそが、往々にして深刻な摩擦の温床となり得るからである。\n\nもっとも、論理的かつ明確に言語化することだけを目指せば十分かといえば、必ずしもそうとは言い切れない。相手の文化的文脈や敬意の表し方に配慮せず、事実だけを突きつけるような物言いは、不要な反発を招きかねない側面もある。\n\nしたがって、異文化間の協働において真に求められるのは、期待値や前提条件を誰の目にも明らかな形で明示しつつも、相手の立場を尊重して対話を重ねるバランス感覚にほかならない。双方の歩み寄りによって培われた信頼関係こそが、言語や文化の壁を超えた創造的な成果を生み出す原動力となるのである。",
                    "Trong bối cảnh toàn cầu hóa tiến triển, tại nơi làm việc có nhân sự từ nhiều nền tảng đa dạng cùng cộng tác, sự ngầm hiểu dựa vào 'ý hợp tâm đầu' không nói thành lời vốn dĩ khó còn phát huy tác dụng. Bởi lẽ chính định kiến cho rằng không cần nói hết thì ý cũng sẽ tự truyền đạt thường dễ trở thành mầm mống của những xung đột nghiêm trọng.\n\nTuy nhiên, nếu hỏi chỉ nhắm tới việc diễn đạt bằng ngôn từ một cách logic và rõ ràng là đủ hay chưa, thì chưa hẳn có thể khẳng định như vậy. Cách nói chỉ ném thẳng sự thật mà thiếu cân nhắc đến bối cảnh văn hóa hay cách bày tỏ sự tôn trọng của đối phương đôi khi có thể gây ra phản ứng đối kháng không đáng có.\n\nDo đó, điều thực sự được đòi hỏi trong hợp tác liên văn hóa không gì khác ngoài sự cân bằng: vừa thể hiện rõ kỳ vọng và điều kiện tiên quyết một cách minh bạch cho mọi người thấy, vừa tôn trọng lập trường đối phương để đối thoại liên tục. Chính mối quan hệ tin cậy được bồi đắp từ sự nhích lại gần nhau của hai phía mới là động lực tạo ra những thành quả sáng tạo vượt qua rào cản ngôn ngữ và văn hóa.",
                    List.of(hint("阿吽の呼吸", "あうんのこきゅう", "sự ăn ý không cần lời"), hint("温床", "おんしょう", "ổ, mầm mống"), hint("歩み寄り", "あゆみより", "sự xích lại gần, nhượng bộ lẫn nhau")),
                    List.of(
                            grammar("〜にほかならない", "にほかならない", "N1", "Chính là ... chứ không gì khác", "N + にほかならない", "成功の理由は日々の努力にほかならない。"),
                            grammar("〜つつも", "つつも", "N2/N1", "Tuy rằng ... nhưng vẫn ... (trái ngược)", "Vます + つつも", "体に悪いと知りつつも夜更かししてしまう。"),
                            grammar("〜といえども／かといえば〜とは言い切れない", "とはいいきれない", "N1", "Không thể khẳng định chắc chắn là ...", "Thể thông thường + とは言い切れない", "必ず成功するとは言い切れない。")
                    )
            )
    );
}
