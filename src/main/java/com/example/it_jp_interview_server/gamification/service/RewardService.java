package com.example.it_jp_interview_server.gamification.service;

import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.career.persistence.InterviewPracticeRecordRepository;
import com.example.it_jp_interview_server.gamification.domain.RewardPointEvent;
import com.example.it_jp_interview_server.gamification.domain.RewardRedemption;
import com.example.it_jp_interview_server.gamification.domain.UserRewardWallet;
import com.example.it_jp_interview_server.gamification.persistence.RewardPointEventRepository;
import com.example.it_jp_interview_server.gamification.persistence.RewardRedemptionRepository;
import com.example.it_jp_interview_server.gamification.persistence.UserAnimeCardRepository;
import com.example.it_jp_interview_server.gamification.persistence.UserRewardWalletRepository;
import com.example.it_jp_interview_server.kanji.domain.KanjiMastery;
import com.example.it_jp_interview_server.kanji.persistence.KanjiMasteryRepository;
import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.translation.persistence.TranslationExerciseRepository;
import com.example.it_jp_interview_server.vocabulary.domain.VocabularyEntry;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RewardService {
    public static final int DAILY_POINT_CAP = 500;
    public static final int VOCAB_GAME_DAILY_CAP = 260;
    public static final int VOCAB_FLASHCARD_REWARD_COINS = 4;
    public static final int VOCAB_FLASHCARD_DAILY_CAP = 60;
    public static final int KANJI_MASTERY_DAILY_CAP = 120;
    public static final int KANJI_PRACTICE_MAX_PER_DAY = 6;
    public static final int KANJI_TEST_MAX_PER_TEST = 30;
    public static final int KANJI_TEST_DAILY_CAP = 90;
    public static final int KANJI_TEST_MAX_PER_DAY = 6;
    public static final long KANJI_TEST_COOLDOWN_SECONDS = 15L;
    public static final int JLPT_MOCK_MAX_PER_ATTEMPT = 25;
    public static final int JLPT_MOCK_DAILY_CAP = 75;
    public static final int JLPT_MOCK_MAX_PER_DAY = 4;
    public static final long JLPT_MOCK_COOLDOWN_SECONDS = 20L;
    public static final int TRANSLATION_GRADE_MAX_PER_EXERCISE = 30;
    public static final int TRANSLATION_GRADE_DAILY_CAP = 80;
    public static final int TRANSLATION_GRADE_MAX_CLAIMS_PER_DAY = 4;
    public static final int TRANSLATION_MIN_LENGTH = 8;
    public static final int INTERVIEW_SAVE_DAILY_CAP = 60;
    public static final int INTERVIEW_MIN_LENGTH = 12;
    public static final int SESSION_BONUS_MAX_PER_DAY = 4;
    public static final int AI_EXAMPLE_COST_COINS = 100;
    public static final int TRANSLATION_EXTRA_COST_COINS = 100;
    public static final int AI_CHAT_EXTRA_COST_COINS = 100;
    private static final List<String> VOCAB_GAME_MODES = List.of(
            "typing-sprint", "kana-scramble", "speed-quiz", "match-pairs",
            "meteor-defense", "boss-battle", "audio-blitz", "memory-palace",
            "adaptive-learn", "dictation", "kanji-hira", "quizlet-test", "mojipittan",
            "flashcard-checkpoint"
    );
    private static final String VOUCHER_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final SecureRandom RANDOM = new SecureRandom();

    public record GiftItem(
            String code,
            String name,
            int cost,
            String type,
            boolean repeatable,
            String icon,
            String perk
    ) {
    }

    public record RankTier(
            int level,
            String code,
            String title,
            String icon,
            int minXp,
            int nextXp,
            String color,
            String badgeName
    ) {
    }

    // Steep 10-tier Japanese Dojo / Bushido / JLPT XP Rank Ladder
    public static final List<RankTier> RANK_TIERS = List.of(
            new RankTier(1, "minarai", "見習い · Tập sự Đạo quán", "🎋", 0, 500, "#64748b", "Tân môn sinh Kotoba"),
            new RankTier(2, "shokyusei", "初級生 · Nhập môn N5", "🌸", 500, 1500, "#db7093", "Khai bút Hoa Anh Đào"),
            new RankTier(3, "monkasei", "門下生 · Môn sinh N4", "🏮", 1500, 3200, "#d97706", "Đèn lồng Đạo quán"),
            new RankTier(4, "samurai", "侍見習 · Võ sĩ N3", "⛩️", 3200, 6000, "#b83b2a", "Cổng Torii Kiên định"),
            new RankTier(5, "kenshi", "剣士 · Kiếm sĩ Ngữ học N2", "⚔️", 6000, 10500, "#0284c7", "Lưỡi kiếm Từ vựng"),
            new RankTier(6, "tatsujin", "達人 · Đạt nhân Hán Tự", "🗻", 10500, 17500, "#1e3a5f", "Đỉnh Phú Sĩ Bất khuất"),
            new RankTier(7, "shihan", "師範 · Sư phạm N1", "🔥", 17500, 28000, "#ea580c", "Ngọn lửa Sư phạm"),
            new RankTier(8, "daimyo", "大名 · Đại danh Ngôn từ", "🏯", 28000, 45000, "#0d9488", "Thành trì Hán Tự"),
            new RankTier(9, "shogun", "将軍 · Tướng quân IT Nhật", "👑", 45000, 70000, "#7c3aed", "Ấn kiếm Tướng quân"),
            new RankTier(10, "kensei", "剣聖 · Kiếm Thánh Nhật Ngữ", "🐉", 70000, -1, "#be123c", "Long Ấn Kiếm Thánh")
    );

    private static final List<GiftItem> CATALOG = List.of(
            new GiftItem("badge-sakura", "Huy hiệu Hoa Anh Đào · 桜 🌸", 50, "badge", false, "🌸",
                    "Gắn huy hiệu Hoa Anh Đào cạnh tên hồ sơ và bảng xếp hạng."),
            new GiftItem("badge-omamori", "Bùa Học Hành · 学業成就 御守り 🧧", 80, "badge", false, "🧧",
                    "Bùa bình an học tập kiểu đền Nhật — cầu nhớ lâu từ vựng & Hán tự."),
            new GiftItem("badge-fuji", "Huy hiệu Đỉnh Phú Sĩ · 富士山 🗻", 120, "badge", false, "🗻",
                    "Biểu tượng bền bỉ chinh phục đỉnh cao tiếng Nhật trên hồ sơ của bạn."),
            new GiftItem("guide-jlpt-pdf", "Bí kíp 50 câu phỏng vấn IT & Keigo · 敬語極意書 📜", 150, "content", false, "📜",
                    "Mở khóa trọn bộ mẫu câu kính ngữ & phỏng vấn kỹ sư IT chuẩn Nhật."),
            new GiftItem("badge-daruma", "Búp bê Daruma Kiên trì · 必勝だるま 🎎", 180, "badge", false, "🎎",
                    "Tinh thần 七転び八起き (Ngã 7 lần, đứng dậy 8 lần) gắn trên hồ sơ."),
            new GiftItem("badge-shinkansen", "Huy hiệu Thần tốc Shinkansen · 新幹線 🚄", 200, "badge", false, "🚄",
                    "Huy hiệu tốc độ phản xạ tiếng Nhật chuẩn tàu siêu tốc Nhật Bản."),
            new GiftItem("badge-torii", "Huy hiệu Cổng Torii Kyoto · 鳥居 ⛩️", 260, "badge", false, "⛩️",
                    "Biểu tượng Fushimi Inari Kyoto dành cho người học bền bỉ."),
            new GiftItem("badge-maneki", "Mèo Thần Tài May Mắn · 招き猫 🐱", 320, "badge", false, "🐱",
                    "Gọi may mắn mùa thi JLPT & phỏng vấn doanh nghiệp Nhật."),
            new GiftItem("ema-jlpt-wish", "Thẻ gỗ Ema Cầu Đỗ JLPT · 合格絵馬 🪵", 350, "ema", false, "🪵",
                    "Mở khóa thẻ gỗ Ema cá nhân mang tên bạn ghi lời chúc đỗ JLPT & sự nghiệp Nhật."),
            new GiftItem("voucher-matcha", "Phiếu tự thưởng Trà đạo Matcha · 抹茶 🍵", 400, "voucher", true, "🍵",
                    "Cấp mã quà KTB-XXXX-XXXX tự thưởng một ly Matcha thư giãn sau chuỗi học."),
            new GiftItem("certificate-kotoba", "Bằng Chứng Nhận Nhật Ngữ · 免許皆伝 🏯", 800, "certificate", false, "🏯",
                    "Mở khóa Bằng Chứng Nhận phong cách thư pháp Nhật Bản mang tên bạn.")
    );

    private static final Map<String, GiftItem> CATALOG_BY_CODE = CATALOG.stream()
            .collect(Collectors.toUnmodifiableMap(GiftItem::code, item -> item));

    private final UserRewardWalletRepository walletRepository;
    private final RewardPointEventRepository eventRepository;
    private final RewardRedemptionRepository redemptionRepository;
    private final VocabularyEntryRepository vocabularyRepository;
    private final AppUserRepository appUserRepository;
    private final InterviewPracticeRecordRepository interviewPracticeRepository;
    private final TranslationExerciseRepository translationRepository;
    private final KanjiMasteryRepository kanjiMasteryRepository;
    private final UserAnimeCardRepository animeCardRepository;
    private final LeaderboardRealtimePublisher realtimePublisher;
    private final ZoneId zoneId;

    public RewardService(
            UserRewardWalletRepository walletRepository,
            RewardPointEventRepository eventRepository,
            RewardRedemptionRepository redemptionRepository,
            VocabularyEntryRepository vocabularyRepository,
            AppUserRepository appUserRepository,
            InterviewPracticeRecordRepository interviewPracticeRepository,
            TranslationExerciseRepository translationRepository,
            KanjiMasteryRepository kanjiMasteryRepository,
            UserAnimeCardRepository animeCardRepository,
            LeaderboardRealtimePublisher realtimePublisher,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone
    ) {
        this.walletRepository = walletRepository;
        this.eventRepository = eventRepository;
        this.redemptionRepository = redemptionRepository;
        this.vocabularyRepository = vocabularyRepository;
        this.appUserRepository = appUserRepository;
        this.interviewPracticeRepository = interviewPracticeRepository;
        this.translationRepository = translationRepository;
        this.kanjiMasteryRepository = kanjiMasteryRepository;
        this.animeCardRepository = animeCardRepository;
        this.realtimePublisher = realtimePublisher;
        this.zoneId = ZoneId.of(zone);
    }

    @Transactional
    public Map<String, Object> summary(Long userId) {
        UserRewardWallet wallet = getOrCreateWallet(userId);
        return buildSummary(userId, wallet);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> dashboardSnapshot(Long userId) {
        return dashboardSnapshot(userId, vocabularyRepository.countByUserId(userId), 0);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> dashboardSnapshot(Long userId, long totalVocab, int questionsTotal) {
        UserRewardWallet wallet = walletRepository.findByUserId(userId).orElse(null);
        int pointsBalance = wallet == null ? 0 : wallet.getPointsBalance();
        int totalEarned = wallet == null ? 0 : wallet.getTotalPointsEarned();
        int totalCorrect = wallet == null ? 0 : wallet.getTotalCorrectAnswers();
        String equippedBadge = wallet == null ? null : wallet.getEquippedBadge();
        GiftItem badgeGift = equippedBadge == null ? null : CATALOG_BY_CODE.get(equippedBadge);
        Map<String, Object> equippedCardMap = resolveEquippedCardMap(wallet);
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("pointsBalance", pointsBalance);
        snapshot.put("totalPointsEarned", totalEarned);
        snapshot.put("equippedBadge", equippedBadge);
        snapshot.put("equippedBadgeIcon", badgeGift == null ? "" : badgeGift.icon());
        snapshot.put("favoriteAnimeSeries", wallet == null || wallet.getFavoriteAnimeSeries() == null ? "" : wallet.getFavoriteAnimeSeries());
        snapshot.put("equippedCard", equippedCardMap);
        snapshot.put("rank", rankFor(totalEarned));
        snapshot.put("rankInfo", buildRankInfo(userId, totalEarned, totalCorrect, totalVocab, questionsTotal, wallet));
        return snapshot;
    }

    @Transactional
    public Map<String, Object> awardVocabAnswer(
            Long userId,
            Long entryId,
            String gameMode,
            int combo,
            int remainingSeconds,
            boolean usedHint,
            boolean isRetry
    ) {
        if (entryId == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Thiếu mã từ vựng.");
        }
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(entryId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng thuộc tài khoản của bạn."));

        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        LocalDate today = LocalDate.now(zoneId);
        String mode = normalizeMode(gameMode);
        int safeCombo = Math.max(0, Math.min(20, combo));
        int safeRemainingSeconds = Math.max(0, Math.min(60, remainingSeconds));
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);
        int vocabGameEarnedToday = eventRepository.sumPointsForDayByGameModes(userId, today, VOCAB_GAME_MODES);
        int remainingChannel = Math.max(0, VOCAB_GAME_DAILY_CAP - vocabGameEarnedToday);

        int rawPoints;
        int masteryBonus = 0;
        String masteryStatus = entry.getMasteryStatus();
        StringBuilder breakdown = new StringBuilder();
        if (isRetry) {
            rawPoints = 4;
            breakdown.append("Ôn lại từ sai (+4)");
        } else {
            int base = basePointsFor(mode);
            if (usedHint) {
                base = Math.max(4, base / 2);
                breakdown.append("Cơ bản dùng gợi ý (+").append(base).append(")");
            } else {
                breakdown.append("Đúng ").append(modeLabel(mode)).append(" (+").append(base).append(")");
            }

            if (VocabularyEntry.MASTERY_MASTERED.equals(masteryStatus)) {
                masteryBonus = Math.max(4, (int) Math.round(base * 0.5));
                breakdown.append(" · Đã thuộc (+").append(masteryBonus).append(")");
            } else if (VocabularyEntry.MASTERY_PARTIAL.equals(masteryStatus)) {
                masteryBonus = Math.max(2, (int) Math.round(base * 0.2));
                breakdown.append(" · Nhớ sơ sơ (+").append(masteryBonus).append(")");
            }

            int comboBonus = safeCombo >= 8 ? 10 : safeCombo >= 5 ? 6 : safeCombo >= 3 ? 3 : 0;
            if (comboBonus > 0) {
                breakdown.append(" · Combo ×").append(safeCombo).append(" (+").append(comboBonus).append(")");
            }

            int speedBonus = 0;
            if ("speed-quiz".equals(mode)) {
                speedBonus = safeRemainingSeconds >= 8 ? 5 : safeRemainingSeconds >= 4 ? 2 : 0;
                if (speedBonus > 0) {
                    breakdown.append(" · Nhanh (+").append(speedBonus).append(")");
                }
            }

            rawPoints = base + masteryBonus + comboBonus + speedBonus;
            long priorToday = eventRepository.countByUserIdAndVocabularyEntryIdAndEventDate(userId, entryId, today);
            if (priorToday >= 2) {
                rawPoints = Math.min(rawPoints, 2);
                breakdown.append(" · Ôn lại trong ngày (tối đa +2)");
            }
        }

        int awarded = Math.min(rawPoints, Math.min(remainingDaily, remainingChannel));
        boolean capped = remainingDaily == 0 || remainingChannel == 0 || awarded < rawPoints;

        wallet.addPoints(awarded, true);
        walletRepository.save(wallet);

        if (awarded > 0) {
            String reason = limitString(entry.getJapanese() + " — " + breakdown, 180);
            eventRepository.save(new RewardPointEvent(userId, entryId, mode, awarded, reason, today));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", mode);
        }

        int dailyEarnedAfter = dailyEarnedBefore + awarded;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("awardedPoints", awarded);
        result.put("breakdown", breakdown.toString());
        result.put("pointsBalance", wallet.getPointsBalance());
        result.put("totalPointsEarned", wallet.getTotalPointsEarned());
        result.put("totalCorrectAnswers", wallet.getTotalCorrectAnswers());
        result.put("dailyEarned", dailyEarnedAfter);
        result.put("dailyCap", DAILY_POINT_CAP);
        result.put("rank", rankFor(wallet.getTotalPointsEarned()));
        result.put("masteryStatus", masteryStatus);
        result.put("masteryBonus", masteryBonus);
        result.put("capped", capped);
        return result;
    }

    @Transactional
    public Map<String, Object> awardSessionBonus(Long userId, String gameMode, int correctCount, int totalCount) {
        if (totalCount < 1 || totalCount > 100 || correctCount < 0 || correctCount > totalCount) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Thông tin ván chơi không hợp lệ.");
        }
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        LocalDate today = LocalDate.now(zoneId);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);

        // Anti-cheat guard: require real vocab answers played today for every session bonus claimed
        long bonusesClaimedToday = eventRepository.countByUserIdAndGameModeAndEventDate(userId, "session-bonus", today);
        long verifiedAnswersToday = eventRepository.countByUserIdAndEventDateAndGameModeInAndPointsGreaterThan(
                userId, today, VOCAB_GAME_MODES, 0);
        long requiredAnswers = (bonusesClaimedToday + 1L) * 3L;

        int rawBonus = 0;
        boolean verified = bonusesClaimedToday < SESSION_BONUS_MAX_PER_DAY && verifiedAnswersToday >= requiredAnswers;
        if (verified && totalCount >= 3) {
            double accuracy = (correctCount * 100.0) / totalCount;
            if (accuracy >= 100.0) {
                rawBonus = 35;
            } else if (accuracy >= 80.0) {
                rawBonus = 20;
            }
        }

        int awarded = Math.min(rawBonus, remainingDaily);
        if (awarded > 0) {
            wallet.addPoints(awarded, false);
            walletRepository.save(wallet);
            String mode = normalizeMode(gameMode);
            String label = rawBonus == 35 ? "Thưởng hoàn hảo 100%" : "Thưởng độ chính xác ≥80%";
            eventRepository.save(new RewardPointEvent(
                    userId,
                    null,
                    "session-bonus",
                    awarded,
                    limitString(label + " · " + modeLabel(mode) + " (" + correctCount + "/" + totalCount + ")", 180),
                    today
            ));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "session-bonus");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("awardedPoints", awarded);
        result.put("pointsBalance", wallet.getPointsBalance());
        result.put("totalPointsEarned", wallet.getTotalPointsEarned());
        result.put("dailyEarned", dailyEarnedBefore + awarded);
        result.put("dailyCap", DAILY_POINT_CAP);
        result.put("rank", rankFor(wallet.getTotalPointsEarned()));
        result.put("capped", !verified || rawBonus > awarded);
        return result;
    }

    @Transactional
    public Map<String, Object> awardVocabFlashcardMasteryPoints(
            Long userId,
            Long entryId,
            String japanese,
            String vietnamese,
            String reading
    ) {
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        String cleanJp = japanese == null ? "" : japanese.trim().replaceAll("[\\s\\u3000]+", " ");
        String cleanVi = vietnamese == null ? "" : vietnamese.trim();
        String cleanReading = reading == null ? "" : reading.trim();

        // Quality anti-farm guard: word must have actual Japanese content + meaning or reading
        if (cleanJp.isEmpty() || (cleanVi.isEmpty() && cleanReading.isEmpty())) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("pointsEarned", 0);
            out.put("pointsBalance", wallet.getPointsBalance());
            out.put("alreadyClaimed", false);
            out.put("capped", false);
            return out;
        }

        String dedupReason = limitString("Thuộc flashcard từ vựng 「" + cleanJp.toLowerCase(Locale.ROOT) + "」", 180);
        if (eventRepository.existsByUserIdAndGameModeAndReason(userId, "vocab-flashcard", dedupReason)) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("pointsEarned", 0);
            out.put("pointsBalance", wallet.getPointsBalance());
            out.put("alreadyClaimed", true);
            out.put("capped", false);
            return out;
        }

        LocalDate today = LocalDate.now(zoneId);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);
        int channelEarnedToday = eventRepository.sumPointsForDayByGameMode(userId, today, "vocab-flashcard");
        int remainingChannel = Math.max(0, VOCAB_FLASHCARD_DAILY_CAP - channelEarnedToday);

        int rawPoints = VOCAB_FLASHCARD_REWARD_COINS;
        int awarded = Math.min(rawPoints, Math.min(remainingDaily, remainingChannel));
        boolean capped = awarded < rawPoints;

        if (awarded > 0) {
            wallet.addPoints(awarded, true);
            walletRepository.save(wallet);
            eventRepository.save(new RewardPointEvent(userId, entryId, "vocab-flashcard", awarded, dedupReason, today));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "vocab", "vocab-flashcard");
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pointsEarned", awarded);
        out.put("pointsBalance", wallet.getPointsBalance());
        out.put("totalPointsEarned", wallet.getTotalPointsEarned());
        out.put("dailyEarned", dailyEarnedBefore + awarded);
        out.put("dailyCap", DAILY_POINT_CAP);
        out.put("alreadyClaimed", false);
        out.put("capped", capped);
        out.put("rank", rankFor(wallet.getTotalPointsEarned()));
        return out;
    }

    /**
     * Awards coins for completing/improving an AI-graded translation exercise using a hidden server-side curve.
     * Anti-inflation & anti-farm guarantees:
     * - Max reward per exercise (30 xu) is strictly below extra generation cost (100 xu) -> zero arbitrage
     * - Delta-only per exercise: re-grading only pays if the learner genuinely improves to a higher tier
     * - Scores < 40 or very short submissions earn 0 xu
     * - Strict per-channel daily cap (80 xu/day, max 4 claims/day) inside global 500 xu/day ceiling
     * - Never exposes the scoring formula in API response or event reason
     */
    @Transactional
    public Map<String, Object> awardTranslationGradePoints(
            Long userId,
            Long exerciseId,
            String jlptLevel,
            int score,
            int alreadyAwardedForExercise,
            int translationLength
    ) {
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        int safeAlready = Math.max(0, Math.min(TRANSLATION_GRADE_MAX_PER_EXERCISE, alreadyAwardedForExercise));
        int safeScore = Math.max(0, Math.min(100, score));

        if (translationLength < TRANSLATION_MIN_LENGTH || safeScore < 40) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("pointsEarned", 0);
            out.put("totalAwardedForExercise", safeAlready);
            out.put("pointsBalance", wallet.getPointsBalance());
            out.put("rank", rankFor(wallet.getTotalPointsEarned()));
            return out;
        }

        // Hidden server-side score tier curve (never sent to frontend)
        int tierTarget;
        if (safeScore >= 90) {
            tierTarget = 25;
        } else if (safeScore >= 75) {
            tierTarget = 18;
        } else if (safeScore >= 60) {
            tierTarget = 12;
        } else {
            tierTarget = 6;
        }

        String normLvl = jlptLevel == null ? "N2" : jlptLevel.trim().toUpperCase(Locale.ROOT);
        if (safeScore >= 60) {
            if ("N1".equals(normLvl)) {
                tierTarget += 5;
            } else if ("N2".equals(normLvl)) {
                tierTarget += 3;
            }
        }
        tierTarget = Math.min(TRANSLATION_GRADE_MAX_PER_EXERCISE, tierTarget);

        int delta = Math.max(0, tierTarget - safeAlready);
        if (delta <= 0) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("pointsEarned", 0);
            out.put("totalAwardedForExercise", safeAlready);
            out.put("pointsBalance", wallet.getPointsBalance());
            out.put("rank", rankFor(wallet.getTotalPointsEarned()));
            return out;
        }

        LocalDate today = LocalDate.now(zoneId);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);
        int channelEarnedToday = eventRepository.sumPointsForDayByGameMode(userId, today, "translation-grade");
        int remainingChannel = Math.max(0, TRANSLATION_GRADE_DAILY_CAP - channelEarnedToday);
        long claimsToday = eventRepository.countByUserIdAndGameModeAndEventDate(userId, "translation-grade", today);

        int awarded = claimsToday >= TRANSLATION_GRADE_MAX_CLAIMS_PER_DAY
                ? 0
                : Math.min(delta, Math.min(remainingDaily, remainingChannel));

        int updatedExerciseTotal = safeAlready + awarded;
        if (awarded > 0) {
            wallet.addPoints(awarded, true);
            walletRepository.save(wallet);
            String reason = limitString("Hoàn thành bài luyện dịch (" + normLvl + ")", 180);
            eventRepository.save(new RewardPointEvent(userId, null, "translation-grade", awarded, reason, today));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "translation-grade");
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pointsEarned", awarded);
        out.put("totalAwardedForExercise", updatedExerciseTotal);
        out.put("pointsBalance", wallet.getPointsBalance());
        out.put("totalPointsEarned", wallet.getTotalPointsEarned());
        out.put("rank", rankFor(wallet.getTotalPointsEarned()));
        return out;
    }

    @Transactional
    public Map<String, Object> awardKanjiMasteryPoints(Long userId, String kanji, int jlptLevel) {
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        LocalDate today = LocalDate.now(zoneId);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);
        int channelEarnedToday = eventRepository.sumPointsForDayByGameMode(userId, today, "kanji-mastery");
        int remainingChannel = Math.max(0, KANJI_MASTERY_DAILY_CAP - channelEarnedToday);

        int rawPoints = switch (jlptLevel) {
            case 1 -> 20;
            case 2 -> 15;
            case 3 -> 12;
            case 4 -> 10;
            default -> 8;
        };
        int awarded = Math.min(rawPoints, Math.min(remainingDaily, remainingChannel));
        String lvTag = (jlptLevel >= 1 && jlptLevel <= 5) ? "N" + jlptLevel : "Kanji";
        String breakdown = "Thuộc Kanji 「" + kanji + "」 (" + lvTag + " · +" + rawPoints + " xu)";

        if (awarded > 0) {
            wallet.addPoints(awarded, true);
            walletRepository.save(wallet);
            eventRepository.save(new RewardPointEvent(userId, null, "kanji-mastery", awarded, limitString(breakdown, 180), today));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "kanji", "kanji-mastery");
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pointsEarned", awarded);
        out.put("pointsBalance", wallet.getPointsBalance());
        out.put("totalPointsEarned", wallet.getTotalPointsEarned());
        out.put("dailyEarned", dailyEarnedBefore + awarded);
        out.put("dailyCap", DAILY_POINT_CAP);
        out.put("breakdown", breakdown);
        out.put("capped", awarded < rawPoints);
        out.put("rank", rankFor(wallet.getTotalPointsEarned()));
        return out;
    }

    @Transactional
    public Map<String, Object> awardKanjiPracticePoints(Long userId, String kanji, int jlptLevel) {
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        LocalDate today = LocalDate.now(zoneId);
        String marker = "「" + kanji + "」";
        long practiceToday = eventRepository.countByUserIdAndGameModeAndEventDate(userId, "kanji-practice", today);
        boolean alreadyClaimedThisKanji = eventRepository.existsByUserIdAndGameModeAndEventDateAndReasonContaining(
                userId, "kanji-practice", today, marker);

        int maxPracticePerDay = KANJI_PRACTICE_MAX_PER_DAY;
        int remainingSessions = (int) Math.max(0, maxPracticePerDay - practiceToday);
        if (alreadyClaimedThisKanji || remainingSessions <= 0) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("kanji", kanji);
            out.put("pointsEarned", 0);
            out.put("pointsBalance", wallet.getPointsBalance());
            out.put("alreadyClaimedToday", alreadyClaimedThisKanji);
            out.put("remainingToday", remainingSessions);
            out.put("breakdown", alreadyClaimedThisKanji
                    ? "Bạn đã nhận điểm tập viết chữ " + marker + " hôm nay rồi."
                    : "Bạn đã đạt tối đa " + maxPracticePerDay + " lượt thưởng tập viết Kanji hôm nay.");
            out.put("rank", rankFor(wallet.getTotalPointsEarned()));
            return out;
        }

        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);
        int rawPoints = (jlptLevel == 1 || jlptLevel == 2) ? 8 : (jlptLevel == 3 ? 6 : 5);
        int awarded = Math.min(rawPoints, remainingDaily);
        String reason = limitString("Luyện viết nét Kanji " + marker + " (+" + rawPoints + " xu)", 180);

        if (awarded > 0) {
            wallet.addPoints(awarded, false);
            walletRepository.save(wallet);
            eventRepository.save(new RewardPointEvent(userId, null, "kanji-practice", awarded, reason, today));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "kanji-practice");
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("kanji", kanji);
        out.put("pointsEarned", awarded);
        out.put("pointsBalance", wallet.getPointsBalance());
        out.put("totalPointsEarned", wallet.getTotalPointsEarned());
        out.put("alreadyClaimedToday", false);
        out.put("remainingToday", Math.max(0, remainingSessions - (awarded > 0 ? 1 : 0)));
        out.put("capped", awarded < rawPoints);
        out.put("breakdown", reason);
        out.put("rank", rankFor(wallet.getTotalPointsEarned()));
        return out;
    }

    @Transactional
    public Map<String, Object> awardInterviewAnswerSavedPoints(Long userId, String question) {
        return awardInterviewAnswerSavedPoints(userId, question, INTERVIEW_MIN_LENGTH);
    }

    @Transactional
    public Map<String, Object> awardInterviewAnswerSavedPoints(Long userId, String question, int answerLength) {
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        if (answerLength < INTERVIEW_MIN_LENGTH) {
            return Map.of("pointsEarned", 0, "pointsBalance", wallet.getPointsBalance());
        }
        LocalDate today = LocalDate.now(zoneId);
        String reason = limitString("Lưu câu trả lời phỏng vấn: " + question, 180);
        if (eventRepository.existsByUserIdAndGameModeAndReason(userId, "interview-answer", reason)) {
            return Map.of("pointsEarned", 0, "pointsBalance", wallet.getPointsBalance());
        }
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);
        int channelEarnedToday = eventRepository.sumPointsForDayByGameMode(userId, today, "interview-answer");
        int remainingChannel = Math.max(0, INTERVIEW_SAVE_DAILY_CAP - channelEarnedToday);
        int awarded = Math.min(15, Math.min(remainingDaily, remainingChannel));
        if (awarded > 0) {
            wallet.addPoints(awarded, true);
            walletRepository.save(wallet);
            eventRepository.save(new RewardPointEvent(userId, null, "interview-answer", awarded, reason, today));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "interview-answer");
        }
        return Map.of(
                "pointsEarned", awarded,
                "pointsBalance", wallet.getPointsBalance(),
                "rank", rankFor(wallet.getTotalPointsEarned())
        );
    }

    @Transactional
    public Map<String, Object> awardKanjiTestPoints(Long userId, int correctCount, int totalCount, int maxStreak) {
        return awardKanjiTestPoints(userId, correctCount, totalCount, maxStreak, 0);
    }

    /**
     * Modest, combo-driven coin reward for Kanji contextual tests.
     * Anti-inflation & anti-spam guards:
     * - Modest base (+1/correct, capped at +12), primary reward comes from combo streak
     * - Strict per-test cap (30 xu), per-day cap (90 xu, max 6 rewarded tests/day)
     * - 15-second cooldown between consecutive rewarded Kanji tests
     */
    @Transactional
    public Map<String, Object> awardKanjiTestPoints(Long userId, int correctCount, int totalCount, int maxStreak, int advancedCorrect) {
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        LocalDate today = LocalDate.now(zoneId);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);

        int safeTotal = Math.max(0, Math.min(50, totalCount));
        int safeCorrect = Math.max(0, Math.min(correctCount, safeTotal));
        int safeStreak = Math.max(0, Math.min(maxStreak, safeCorrect));

        // Anti-spam cooldown check (15s between rewarded Kanji tests)
        Optional<RewardPointEvent> latestKanjiTest = eventRepository.findTopByUserIdAndGameModeOrderByCreatedAtDesc(userId, "kanji-test");
        boolean cooldownBlocked = latestKanjiTest.isPresent()
                && Duration.between(latestKanjiTest.get().getCreatedAt(), Instant.now()).getSeconds() < KANJI_TEST_COOLDOWN_SECONDS;

        long testsRewardedToday = eventRepository.countByUserIdAndGameModeAndEventDate(userId, "kanji-test", today);
        int channelEarnedToday = eventRepository.sumPointsForDayByGameMode(userId, today, "kanji-test");
        int remainingChannel = Math.max(0, KANJI_TEST_DAILY_CAP - channelEarnedToday);

        int basePoints = Math.min(12, safeCorrect);
        int comboBonus = safeStreak >= 15 ? 18
                : safeStreak >= 12 ? 14
                : safeStreak >= 8 ? 10
                : safeStreak >= 5 ? 6
                : safeStreak >= 3 ? 3
                : safeStreak >= 2 ? 1 : 0;
        int perfectBonus = (safeTotal >= 5 && safeCorrect == safeTotal) ? 4 : 0;

        int rawTotal = Math.min(KANJI_TEST_MAX_PER_TEST, basePoints + comboBonus + perfectBonus);
        int awarded = (cooldownBlocked || testsRewardedToday >= KANJI_TEST_MAX_PER_DAY)
                ? 0
                : Math.min(rawTotal, Math.min(remainingDaily, remainingChannel));

        StringBuilder breakdown = new StringBuilder();
        if (cooldownBlocked) {
            breakdown.append("Vui lòng đợi vài giây giữa các lượt kiểm tra để nhận thưởng");
        } else {
            breakdown.append("Đúng ").append(safeCorrect).append("/").append(safeTotal).append(" (+").append(basePoints).append(")");
            if (comboBonus > 0) breakdown.append(" · Combo ×").append(safeStreak).append(" (+").append(comboBonus).append(")");
            if (perfectBonus > 0) breakdown.append(" · Hoàn hảo (+").append(perfectBonus).append(")");
        }

        if (awarded > 0) {
            wallet.addPoints(awarded, safeCorrect > 0);
            walletRepository.save(wallet);
            String reason = limitString("Kiểm tra Kanji — " + breakdown, 180);
            eventRepository.save(new RewardPointEvent(userId, null, "kanji-test", awarded, reason, today));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "kanji-test");
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pointsEarned", awarded);
        out.put("pointsBalance", wallet.getPointsBalance());
        out.put("totalPointsEarned", wallet.getTotalPointsEarned());
        out.put("dailyEarned", dailyEarnedBefore + awarded);
        out.put("dailyCap", DAILY_POINT_CAP);
        out.put("effectiveStreak", safeStreak);
        out.put("cooldownBlocked", cooldownBlocked);
        out.put("capped", !cooldownBlocked && awarded < rawTotal);
        out.put("breakdown", breakdown.toString());
        out.put("rank", rankFor(wallet.getTotalPointsEarned()));
        return out;
    }

    /**
     * Anti-inflation reward for completing a JLPT Mock Exam (Full or Section mode).
     */
    @Transactional
    public Map<String, Object> awardJlptMockPoints(
            Long userId,
            String examId,
            String level,
            int answeredCount,
            int correctCount,
            int totalCount,
            int scaledScore) {
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        LocalDate today = LocalDate.now(zoneId);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);

        int safeTotal = Math.max(1, totalCount);
        int safeCorrect = Math.max(0, Math.min(correctCount, safeTotal));
        int safeAnswered = Math.max(0, Math.min(answeredCount, safeTotal));

        Optional<RewardPointEvent> latest = eventRepository.findTopByUserIdAndGameModeOrderByCreatedAtDesc(userId, "jlpt-mock");
        boolean cooldownBlocked = latest.isPresent()
                && Duration.between(latest.get().getCreatedAt(), Instant.now()).getSeconds() < JLPT_MOCK_COOLDOWN_SECONDS;

        long attemptsRewardedToday = eventRepository.countByUserIdAndGameModeAndEventDate(userId, "jlpt-mock", today);
        int channelEarnedToday = eventRepository.sumPointsForDayByGameMode(userId, today, "jlpt-mock");
        int remainingChannel = Math.max(0, JLPT_MOCK_DAILY_CAP - channelEarnedToday);

        int rawTotal = 0;
        if (safeAnswered >= 4 && safeCorrect > 0) {
            int accuracyBonus = safeCorrect * 2;
            int scoreBonus = scaledScore >= 140 ? 6 : (scaledScore >= 100 ? 4 : 2);
            rawTotal = Math.min(JLPT_MOCK_MAX_PER_ATTEMPT, accuracyBonus + scoreBonus);
        }

        int awarded = (cooldownBlocked || attemptsRewardedToday >= JLPT_MOCK_MAX_PER_DAY)
                ? 0
                : Math.min(rawTotal, Math.min(remainingDaily, remainingChannel));

        if (awarded > 0) {
            wallet.addPoints(awarded, true);
            walletRepository.save(wallet);
            String reason = limitString("Thi thử JLPT " + (level == null ? "" : level) + " (" + examId + "): "
                    + safeCorrect + "/" + safeTotal + " · " + scaledScore + "/180", 180);
            eventRepository.save(new RewardPointEvent(userId, null, "jlpt-mock", awarded, reason, today));
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "jlpt-mock");
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pointsEarned", awarded);
        out.put("pointsBalance", wallet.getPointsBalance());
        out.put("totalPointsEarned", wallet.getTotalPointsEarned());
        out.put("cooldownBlocked", cooldownBlocked);
        out.put("capped", !cooldownBlocked && awarded < rawTotal);
        out.put("rank", rankFor(wallet.getTotalPointsEarned()));
        return out;
    }

    @Transactional
    public Map<String, Object> redeemReward(Long userId, String rewardCode) {
        String code = rewardCode == null ? "" : rewardCode.trim();
        GiftItem gift = CATALOG_BY_CODE.get(code);
        if (gift == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Quà tặng không tồn tại.");
        }
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        if (!gift.repeatable() && redemptionRepository.existsByUserIdAndRewardCode(userId, code)) {
            throw new ApiException(HttpStatus.CONFLICT, "Bạn đã đổi món quà này rồi.");
        }
        if (wallet.getPointsBalance() < gift.cost()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chưa đủ điểm để đổi quà này.");
        }

        wallet.spendPoints(gift.cost());
        if ("badge".equals(gift.type())) {
            wallet.setEquippedBadge(gift.code());
        }
        walletRepository.save(wallet);

        String voucherCode = generateVoucherCode();
        RewardRedemption saved = redemptionRepository.save(
                new RewardRedemption(userId, gift.code(), gift.name(), gift.cost(), voucherCode)
        );
        realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "reward-redeem");

        Map<String, Object> redemptionMap = toRedemptionMap(saved);
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("redemption", redemptionMap);
        response.put("summary", buildSummary(userId, wallet));
        return response;
    }

    @Transactional
    public Map<String, Object> equipBadge(Long userId, String rewardCode) {
        String code = rewardCode == null ? "" : rewardCode.trim();
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        if (code.isEmpty()) {
            wallet.setEquippedBadge(null);
            walletRepository.save(wallet);
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "badge-equip");
            return buildSummary(userId, wallet);
        }
        GiftItem gift = CATALOG_BY_CODE.get(code);
        if (gift == null || !"badge".equals(gift.type())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Huy hiệu không hợp lệ.");
        }
        if (!redemptionRepository.existsByUserIdAndRewardCode(userId, code)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Bạn cần đổi huy hiệu này trước khi gắn.");
        }
        wallet.setEquippedBadge(code);
        walletRepository.save(wallet);
        realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "badge-equip");
        return buildSummary(userId, wallet);
    }

    @Transactional(readOnly = true)
    public int getPointsBalance(Long userId) {
        return walletRepository.findByUserId(userId)
                .map(UserRewardWallet::getPointsBalance)
                .orElse(0);
    }

    @Transactional
    public void requireSufficientCoins(Long userId, int cost) {
        int balance = getOrCreateWalletForUpdate(userId).getPointsBalance();
        if (balance < cost) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Bạn cần " + cost + " xu để dùng tính năng này (hiện có " + balance + " xu). Hãy ôn tập từ vựng để kiếm thêm xu!");
        }
    }

    @Transactional
    public int spendCoins(Long userId, int cost, Long entryId, String mode, String reason) {
        if (cost <= 0) {
            return getOrCreateWalletForUpdate(userId).getPointsBalance();
        }
        UserRewardWallet wallet = getOrCreateWalletForUpdate(userId);
        if (wallet.getPointsBalance() < cost) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Bạn cần " + cost + " xu để dùng tính năng này (hiện có " + wallet.getPointsBalance() + " xu).");
        }
        wallet.spendPoints(cost);
        walletRepository.save(wallet);
        LocalDate today = LocalDate.now(zoneId);
        eventRepository.save(new RewardPointEvent(
                userId,
                entryId,
                limitString(mode == null || mode.isBlank() ? "ai-example-gen" : mode.trim(), 40),
                -cost,
                limitString(reason == null || reason.isBlank() ? "Dùng AI tạo câu ví dụ (-" + cost + " xu)" : reason, 180),
                today
        ));
        return wallet.getPointsBalance();
    }

    private UserRewardWallet getOrCreateWallet(Long userId) {
        return walletRepository.findByUserId(userId)
                .orElseGet(() -> createWalletSafely(userId));
    }

    private UserRewardWallet getOrCreateWalletForUpdate(Long userId) {
        return walletRepository.findByUserIdForUpdate(userId)
                .orElseGet(() -> {
                    createWalletSafely(userId);
                    return walletRepository.findByUserIdForUpdate(userId)
                            .orElseGet(() -> walletRepository.findByUserId(userId).orElseThrow());
                });
    }

    private UserRewardWallet createWalletSafely(Long userId) {
        try {
            return walletRepository.saveAndFlush(new UserRewardWallet(userId));
        } catch (DataIntegrityViolationException ignored) {
            return walletRepository.findByUserId(userId).orElseThrow();
        }
    }

    private Map<String, Object> buildSummary(Long userId, UserRewardWallet wallet) {
        LocalDate today = LocalDate.now(zoneId);
        int dailyEarned = eventRepository.sumPointsForDay(userId, today);
        List<RewardRedemption> redemptions = redemptionRepository.findAllByUserIdOrderByRedeemedAtDesc(userId);
        Set<String> ownedCodes = redemptions.stream().map(RewardRedemption::getRewardCode).collect(Collectors.toSet());
        List<RewardPointEvent> recentEvents = eventRepository.findTop20ByUserIdOrderByCreatedAtDesc(userId);

        List<Map<String, Object>> catalogViews = CATALOG.stream().map(item -> {
            boolean owned = ownedCodes.contains(item.code());
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("code", item.code());
            map.put("name", item.name());
            map.put("cost", item.cost());
            map.put("type", item.type());
            map.put("repeatable", item.repeatable());
            map.put("icon", item.icon());
            map.put("perk", item.perk());
            map.put("owned", owned);
            map.put("equipped", item.code().equals(wallet.getEquippedBadge()));
            return map;
        }).toList();

        GiftItem equippedGift = wallet.getEquippedBadge() == null ? null : CATALOG_BY_CODE.get(wallet.getEquippedBadge());

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("pointsBalance", wallet.getPointsBalance());
        summary.put("totalPointsEarned", wallet.getTotalPointsEarned());
        summary.put("totalCorrectAnswers", wallet.getTotalCorrectAnswers());
        summary.put("equippedBadge", wallet.getEquippedBadge());
        summary.put("equippedBadgeIcon", equippedGift == null ? "" : equippedGift.icon());
        summary.put("favoriteAnimeSeries", wallet.getFavoriteAnimeSeries() == null ? "" : wallet.getFavoriteAnimeSeries());
        summary.put("equippedCard", resolveEquippedCardMap(wallet));
        summary.put("dailyEarned", dailyEarned);
        summary.put("dailyCap", DAILY_POINT_CAP);
        summary.put("rank", rankFor(wallet.getTotalPointsEarned()));
        summary.put("rankInfo", buildRankInfo(
                userId, wallet.getTotalPointsEarned(), wallet.getTotalCorrectAnswers(),
                vocabularyRepository.countByUserId(userId), 0, wallet
        ));
        summary.put("catalog", catalogViews);
        summary.put("redemptions", redemptions.stream().map(this::toRedemptionMap).toList());
        summary.put("recentEvents", recentEvents.stream().map(event -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("id", event.getId());
            map.put("gameMode", event.getGameMode());
            map.put("points", event.getPoints());
            map.put("reason", event.getReason());
            map.put("eventDate", event.getEventDate().toString());
            map.put("createdAt", event.getCreatedAt().toString());
            return map;
        }).toList());
        return summary;
    }

    private Map<String, Object> toRedemptionMap(RewardRedemption r) {
        GiftItem gift = CATALOG_BY_CODE.get(r.getRewardCode());
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", r.getId());
        map.put("rewardCode", r.getRewardCode());
        map.put("rewardName", r.getRewardName());
        map.put("pointsSpent", r.getPointsSpent());
        map.put("voucherCode", r.getVoucherCode());
        map.put("type", gift == null ? "voucher" : gift.type());
        map.put("icon", gift == null ? "🎁" : gift.icon());
        map.put("redeemedAt", r.getRedeemedAt().toString());
        return map;
    }

    public static RankTier rankTierFor(int totalEarned) {
        RankTier current = RANK_TIERS.get(0);
        for (RankTier tier : RANK_TIERS) {
            if (totalEarned >= tier.minXp()) {
                current = tier;
            }
        }
        return current;
    }

    public static String rankFor(int totalEarned) {
        return rankTierFor(totalEarned).title();
    }

    public static String badgeIconForCode(String badgeCode) {
        if (badgeCode == null || badgeCode.isBlank()) return "";
        GiftItem item = CATALOG_BY_CODE.get(badgeCode);
        return item == null ? "" : item.icon();
    }

    private Map<String, Object> resolveEquippedCardMap(UserRewardWallet wallet) {
        if (wallet == null || wallet.getEquippedCardId() == null) return null;
        return animeCardRepository.findByIdAndUserId(wallet.getEquippedCardId(), wallet.getUserId())
                .map(card -> card.toMap(true))
                .orElse(null);
    }

    private Map<String, Object> buildRankInfo(
            Long userId,
            int totalEarned,
            int totalCorrect,
            long totalVocab,
            int questionsTotal,
            UserRewardWallet wallet
    ) {
        RankTier current = rankTierFor(totalEarned);
        RankTier nextTier = current.level() < RANK_TIERS.size() ? RANK_TIERS.get(current.level()) : null;

        int xpInLevel = Math.max(0, totalEarned - current.minXp());
        int xpNeeded = nextTier == null ? 0 : Math.max(1, nextTier.minXp() - current.minXp());
        int xpToNext = nextTier == null ? 0 : Math.max(0, nextTier.minXp() - totalEarned);
        int progressPct = nextTier == null ? 100 : Math.min(100, (int) Math.round((xpInLevel * 100.0) / xpNeeded));

        long higherCount = walletRepository.countByTotalPointsEarnedGreaterThan(totalEarned);
        long totalLearners = Math.max(1, appUserRepository.count());
        long globalRank = higherCount + 1;
        int topPercent = Math.max(1, Math.min(100, (int) Math.round((globalRank * 100.0) / totalLearners)));

        long[] vocabCounts = readVocabMasteryCounts(userId, totalVocab);
        long resolvedTotalVocab = vocabCounts[0];
        long vocabMastered = vocabCounts[1];
        long vocabPartial = vocabCounts[2];
        long kanjiMastered = kanjiMasteryRepository.countByUserIdAndStatus(userId, KanjiMastery.STATUS_MASTERED);
        long animeCardsOwned = animeCardRepository.countByUserId(userId);
        long interviewPracticed = interviewPracticeRepository.countByUserId(userId);
        long translationCount = translationRepository.countByUserId(userId);
        long redeemedGifts = redemptionRepository.findAllByUserIdOrderByRedeemedAtDesc(userId).stream()
                .map(RewardRedemption::getRewardCode).distinct().count();

        int rankBadgesUnlocked = current.level();
        int badgesUnlocked = (int) (rankBadgesUnlocked + redeemedGifts);
        int badgesTotal = RANK_TIERS.size() + CATALOG.size();

        LocalDate since = LocalDate.now(zoneId).minusDays(364);
        Map<String, Integer> dailyXp = new LinkedHashMap<>();
        for (Object[] row : eventRepository.sumDailyPointsSince(userId, since)) {
            if (row[0] != null && row[1] != null) {
                dailyXp.put(row[0].toString(), ((Number) row[1]).intValue());
            }
        }

        List<Map<String, Object>> tierList = RANK_TIERS.stream().map(tier -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("level", tier.level());
            m.put("code", tier.code());
            m.put("title", tier.title());
            m.put("icon", tier.icon());
            m.put("minXp", tier.minXp());
            m.put("nextXp", tier.nextXp());
            m.put("color", tier.color());
            m.put("badgeName", tier.badgeName());
            m.put("unlocked", totalEarned >= tier.minXp());
            m.put("current", tier.level() == current.level());
            return m;
        }).toList();

        Map<String, Object> nextMap = null;
        if (nextTier != null) {
            nextMap = new LinkedHashMap<>();
            nextMap.put("level", nextTier.level());
            nextMap.put("title", nextTier.title());
            nextMap.put("icon", nextTier.icon());
            nextMap.put("minXp", nextTier.minXp());
            nextMap.put("badgeName", nextTier.badgeName());
            nextMap.put("color", nextTier.color());
        }

        Map<String, Object> breakdown = new LinkedHashMap<>();
        breakdown.put("vocabMastered", vocabMastered);
        breakdown.put("vocabPartial", vocabPartial);
        breakdown.put("vocabTotal", resolvedTotalVocab);
        breakdown.put("kanjiMastered", kanjiMastered);
        breakdown.put("kanjiTotal", 2211);
        breakdown.put("animeCardsOwned", animeCardsOwned);
        breakdown.put("totalCorrectAnswers", totalCorrect);
        breakdown.put("interviewPracticed", interviewPracticed);
        breakdown.put("questionsTotal", questionsTotal);
        breakdown.put("translationCount", translationCount);
        breakdown.put("badgesUnlocked", badgesUnlocked);
        breakdown.put("badgesTotal", badgesTotal);
        breakdown.put("dailyXp", dailyXp);

        Map<String, Object> info = new LinkedHashMap<>();
        info.put("currentXp", totalEarned);
        info.put("level", current.level());
        info.put("maxLevel", RANK_TIERS.size());
        info.put("code", current.code());
        info.put("title", current.title());
        info.put("icon", current.icon());
        info.put("color", current.color());
        info.put("badgeName", current.badgeName());
        info.put("minXp", current.minXp());
        info.put("nextXp", current.nextXp());
        info.put("xpInLevel", xpInLevel);
        info.put("xpNeededForLevel", xpNeeded);
        info.put("xpToNext", xpToNext);
        info.put("progressPercent", progressPct);
        info.put("globalRank", globalRank);
        info.put("totalLearners", totalLearners);
        info.put("topPercent", topPercent);
        info.put("favoriteAnimeSeries", wallet == null || wallet.getFavoriteAnimeSeries() == null ? "" : wallet.getFavoriteAnimeSeries());
        info.put("equippedCard", resolveEquippedCardMap(wallet));
        info.put("nextTier", nextMap);
        info.put("tiers", tierList);
        info.put("breakdown", breakdown);
        return info;
    }

    private long[] readVocabMasteryCounts(Long userId, long totalHint) {
        long mastered = 0;
        long partial = 0;
        long total = 0;
        for (Object[] row : vocabularyRepository.countMasteryByUserId(userId)) {
            long cnt = row[2] instanceof Number n ? n.longValue() : 0L;
            total += cnt;
            String st = row[1] == null ? VocabularyEntry.MASTERY_UNLEARNED : String.valueOf(row[1]);
            if (VocabularyEntry.MASTERY_MASTERED.equals(st)) mastered += cnt;
            else if (VocabularyEntry.MASTERY_PARTIAL.equals(st)) partial += cnt;
        }
        return new long[]{Math.max(total, totalHint), mastered, partial};
    }

    private static String normalizeMode(String gameMode) {
        if (gameMode == null) return "speed-quiz";
        return switch (gameMode.trim().toLowerCase()) {
            case "typing-sprint", "kana-scramble", "speed-quiz", "match-pairs",
                    "meteor-defense", "boss-battle", "audio-blitz", "memory-palace",
                    "adaptive-learn", "dictation", "kanji-hira", "quizlet-test", "mojipittan",
                    "flashcard-checkpoint" -> gameMode.trim().toLowerCase();
            default -> "speed-quiz";
        };
    }

    private static int basePointsFor(String mode) {
        return switch (mode) {
            case "meteor-defense" -> 16;
            case "typing-sprint" -> 15;
            case "mojipittan" -> 14;
            case "boss-battle" -> 13;
            case "kana-scramble", "audio-blitz", "dictation", "kanji-hira", "quizlet-test", "flashcard-checkpoint" -> 12;
            case "speed-quiz", "memory-palace", "adaptive-learn" -> 10;
            case "match-pairs" -> 8;
            default -> 8;
        };
    }

    private static String modeLabel(String mode) {
        return switch (mode) {
            case "meteor-defense" -> "Thiên thạch Hán tự";
            case "boss-battle" -> "Trảm ma ngữ vựng";
            case "mojipittan" -> "Ghép chữ Mojipittan";
            case "audio-blitz" -> "Thám tử âm thanh";
            case "memory-palace" -> "Cung điện ký ức";
            case "typing-sprint" -> "Gõ cứu núi";
            case "kana-scramble" -> "Đảo chữ";
            case "match-pairs" -> "Ghép cặp";
            case "adaptive-learn" -> "Học thích ứng";
            case "dictation" -> "Nghe chép chính tả";
            case "kanji-hira" -> "Kanji → Hiragana";
            case "quizlet-test" -> "Kiểm tra Quizlet";
            case "flashcard-checkpoint" -> "Kiểm tra cộng dồn Flashcard";
            case "ai-example-gen" -> "AI tạo câu ví dụ";
            case "translation-extra-gen" -> "Tạo thêm bài luyện dịch";
            case "ai-chat-extra" -> "Chat Gia sư AI (vượt hạn mức)";
            default -> "Phản xạ nhanh";
        };
    }

    private static String generateVoucherCode() {
        StringBuilder sb = new StringBuilder("KTB-");
        for (int i = 0; i < 4; i++) {
            sb.append(VOUCHER_ALPHABET.charAt(RANDOM.nextInt(VOUCHER_ALPHABET.length())));
        }
        sb.append('-');
        for (int i = 0; i < 4; i++) {
            sb.append(VOUCHER_ALPHABET.charAt(RANDOM.nextInt(VOUCHER_ALPHABET.length())));
        }
        return sb.toString();
    }

    private static String limitString(String value, int max) {
        if (value == null) return "";
        return value.length() > max ? value.substring(0, max) : value;
    }
}
