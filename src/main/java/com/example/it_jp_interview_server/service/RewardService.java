package com.example.it_jp_interview_server.service;

import com.example.it_jp_interview_server.exception.ApiException;
import com.example.it_jp_interview_server.model.RewardPointEvent;
import com.example.it_jp_interview_server.model.RewardRedemption;
import com.example.it_jp_interview_server.model.UserRewardWallet;
import com.example.it_jp_interview_server.model.VocabularyEntry;
import com.example.it_jp_interview_server.repository.AppUserRepository;
import com.example.it_jp_interview_server.repository.InterviewPracticeRecordRepository;
import com.example.it_jp_interview_server.repository.RewardPointEventRepository;
import com.example.it_jp_interview_server.repository.RewardRedemptionRepository;
import com.example.it_jp_interview_server.repository.TranslationExerciseRepository;
import com.example.it_jp_interview_server.repository.UserRewardWalletRepository;
import com.example.it_jp_interview_server.repository.VocabularyEntryRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class RewardService {
    public static final int DAILY_POINT_CAP = 500;
    public static final int AI_EXAMPLE_COST_COINS = 100;
    public static final int TRANSLATION_EXTRA_COST_COINS = 100;
    public static final int AI_CHAT_EXTRA_COST_COINS = 100;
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

    // Steep 10-tier XP Rank Ladder (DAILY_POINT_CAP = 500 -> Grandmaster takes sustained months!)
    public static final List<RankTier> RANK_TIERS = List.of(
            new RankTier(1, "bronze-3", "初級 · Tân binh", "🥉", 0, 500, "#94a3b8", "Tân binh Kotoba"),
            new RankTier(2, "bronze-2", "見習 · Học việc", "🌱", 500, 1500, "#c08457", "Khởi đầu bền bỉ"),
            new RankTier(3, "bronze-1", "基礎 · Nền tảng", "📘", 1500, 3200, "#d97706", "Nền tảng vững chắc"),
            new RankTier(4, "silver-2", "中級 · Kiên trì", "🥈", 3200, 6000, "#cbd5e1", "Ý chí thép"),
            new RankTier(5, "silver-1", "熟練 · Chiến binh", "⚔️", 6000, 10500, "#38bdf8", "Chiến binh JLPT"),
            new RankTier(6, "gold-2", "上級 · Tinh anh", "🥇", 10500, 17500, "#fbbf24", "Tinh anh Hán tự"),
            new RankTier(7, "gold-1", "達人 · Cao thủ", "🔥", 17500, 28000, "#f97316", "Cao thủ Nhật ngữ"),
            new RankTier(8, "platinum", "師範 · Tông sư", "💎", 28000, 45000, "#22d3ee", "Tông sư Ngôn từ"),
            new RankTier(9, "diamond", "名人 · Danh nhân", "👑", 45000, 70000, "#a855f7", "Danh nhân Kotoba"),
            new RankTier(10, "grandmaster", "伝説 · Huyền thoại", "🌌", 70000, -1, "#f43f5e", "Huyền thoại Nhật ngữ IT")
    );

    private static final List<GiftItem> CATALOG = List.of(
            new GiftItem("badge-sakura", "Huy hiệu Hoa Anh Đào 🌸", 50, "badge", false, "🌸",
                    "Gắn huy hiệu Anh Đào cạnh tên hồ sơ trên thanh bên."),
            new GiftItem("badge-fuji", "Huy hiệu Đỉnh Phú Sĩ 🗻", 120, "badge", false, "🗻",
                    "Gắn huy hiệu Phú Sĩ cạnh tên hồ sơ của bạn."),
            new GiftItem("guide-jlpt-pdf", "Cẩm nang 50 mẫu câu phỏng vấn IT 📘", 150, "content", false, "📘",
                    "Mở khóa ngay bộ 50 mẫu câu trả lời chuẩn Nhật để xem và sao chép."),
            new GiftItem("badge-shinkansen", "Huy hiệu Tốc độ Shinkansen 🚄", 200, "badge", false, "🚄",
                    "Gắn huy hiệu Shinkansen trên thanh hồ sơ."),
            new GiftItem("voucher-coffee", "Phiếu tự thưởng Cà phê ☕", 300, "voucher", true, "☕",
                    "Cấp mã quà KTB-XXXX-XXXX lưu trong lịch sử đổi quà."),
            new GiftItem("voucher-book", "Phiếu mua sách tiếng Nhật / JLPT 📚", 500, "voucher", true, "📚",
                    "Cấp mã quà KTB-XXXX-XXXX khích lệ hành trình học tập."),
            new GiftItem("certificate-kotoba", "Chứng nhận Kiên trì Kotoba 🏅", 800, "certificate", false, "🏅",
                    "Mở khóa chứng nhận cá nhân mang tên bạn kèm ngày đạt được.")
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
    private final ZoneId zoneId;

    public RewardService(
            UserRewardWalletRepository walletRepository,
            RewardPointEventRepository eventRepository,
            RewardRedemptionRepository redemptionRepository,
            VocabularyEntryRepository vocabularyRepository,
            AppUserRepository appUserRepository,
            InterviewPracticeRecordRepository interviewPracticeRepository,
            TranslationExerciseRepository translationRepository,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone
    ) {
        this.walletRepository = walletRepository;
        this.eventRepository = eventRepository;
        this.redemptionRepository = redemptionRepository;
        this.vocabularyRepository = vocabularyRepository;
        this.appUserRepository = appUserRepository;
        this.interviewPracticeRepository = interviewPracticeRepository;
        this.translationRepository = translationRepository;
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
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("pointsBalance", pointsBalance);
        snapshot.put("totalPointsEarned", totalEarned);
        snapshot.put("equippedBadge", equippedBadge);
        snapshot.put("equippedBadgeIcon", badgeGift == null ? "" : badgeGift.icon());
        snapshot.put("rank", rankFor(totalEarned));
        snapshot.put("rankInfo", buildRankInfo(userId, totalEarned, totalCorrect, totalVocab, questionsTotal));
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

        LocalDate today = LocalDate.now(zoneId);
        String mode = normalizeMode(gameMode);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);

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

            int comboBonus = combo >= 8 ? 10 : combo >= 5 ? 6 : combo >= 3 ? 3 : 0;
            if (comboBonus > 0) {
                breakdown.append(" · Combo ×").append(combo).append(" (+").append(comboBonus).append(")");
            }

            int speedBonus = 0;
            if ("speed-quiz".equals(mode)) {
                speedBonus = remainingSeconds >= 8 ? 5 : remainingSeconds >= 4 ? 2 : 0;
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

        int awarded = Math.min(rawPoints, remainingDaily);
        boolean capped = remainingDaily == 0 || awarded < rawPoints;

        UserRewardWallet wallet = getOrCreateWallet(userId);
        wallet.addPoints(awarded, true);
        walletRepository.save(wallet);

        if (awarded > 0) {
            String reason = limitString(entry.getJapanese() + " — " + breakdown, 180);
            eventRepository.save(new RewardPointEvent(userId, entryId, mode, awarded, reason, today));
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
        if (totalCount < 1 || correctCount < 0 || correctCount > totalCount) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Thông tin ván chơi không hợp lệ.");
        }
        UserRewardWallet wallet = getOrCreateWallet(userId);
        LocalDate today = LocalDate.now(zoneId);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);

        int rawBonus = 0;
        if (totalCount >= 3) {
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
                    mode,
                    awarded,
                    label + " (" + correctCount + "/" + totalCount + ")",
                    today
            ));
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("awardedPoints", awarded);
        result.put("pointsBalance", wallet.getPointsBalance());
        result.put("totalPointsEarned", wallet.getTotalPointsEarned());
        result.put("dailyEarned", dailyEarnedBefore + awarded);
        result.put("dailyCap", DAILY_POINT_CAP);
        result.put("rank", rankFor(wallet.getTotalPointsEarned()));
        result.put("capped", rawBonus > awarded);
        return result;
    }

    @Transactional
    public Map<String, Object> awardKanjiTestPoints(Long userId, int correctCount, int totalCount, int maxStreak) {
        UserRewardWallet wallet = getOrCreateWallet(userId);
        LocalDate today = LocalDate.now(zoneId);
        int dailyEarnedBefore = eventRepository.sumPointsForDay(userId, today);
        int remainingDaily = Math.max(0, DAILY_POINT_CAP - dailyEarnedBefore);

        int safeCorrect = Math.max(0, Math.min(correctCount, Math.max(0, totalCount)));
        int basePoints = safeCorrect * 6;
        int streakBonus = maxStreak >= 8 ? 15 : maxStreak >= 5 ? 8 : maxStreak >= 3 ? 4 : 0;
        int accuracyBonus = 0;
        if (totalCount >= 5) {
            double pct = (safeCorrect * 100.0) / totalCount;
            if (pct >= 100.0) accuracyBonus = 25;
            else if (pct >= 80.0) accuracyBonus = 12;
        }
        int rawTotal = Math.min(180, basePoints + streakBonus + accuracyBonus);
        int awarded = Math.min(rawTotal, remainingDaily);

        if (awarded > 0) {
            wallet.addPoints(awarded, safeCorrect > 0);
            walletRepository.save(wallet);
            String reason = limitString(
                    "Kiểm tra Kanji (" + safeCorrect + "/" + totalCount + " đúng · Chuỗi " + maxStreak + ")",
                    180
            );
            eventRepository.save(new RewardPointEvent(userId, null, "kanji-test", awarded, reason, today));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pointsEarned", awarded);
        out.put("pointsBalance", wallet.getPointsBalance());
        out.put("totalPointsEarned", wallet.getTotalPointsEarned());
        out.put("dailyEarned", dailyEarnedBefore + awarded);
        out.put("dailyCap", DAILY_POINT_CAP);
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
        if (!gift.repeatable() && redemptionRepository.existsByUserIdAndRewardCode(userId, code)) {
            throw new ApiException(HttpStatus.CONFLICT, "Bạn đã đổi món quà này rồi.");
        }

        UserRewardWallet wallet = getOrCreateWallet(userId);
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

        Map<String, Object> redemptionMap = toRedemptionMap(saved);
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("redemption", redemptionMap);
        response.put("summary", buildSummary(userId, wallet));
        return response;
    }

    @Transactional
    public Map<String, Object> equipBadge(Long userId, String rewardCode) {
        String code = rewardCode == null ? "" : rewardCode.trim();
        UserRewardWallet wallet = getOrCreateWallet(userId);
        if (code.isEmpty()) {
            wallet.setEquippedBadge(null);
            walletRepository.save(wallet);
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
        int balance = getOrCreateWallet(userId).getPointsBalance();
        if (balance < cost) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Bạn cần " + cost + " xu để dùng tính năng này (hiện có " + balance + " xu). Hãy ôn tập từ vựng để kiếm thêm xu!");
        }
    }

    @Transactional
    public int spendCoins(Long userId, int cost, Long entryId, String mode, String reason) {
        if (cost <= 0) {
            return getOrCreateWallet(userId).getPointsBalance();
        }
        UserRewardWallet wallet = getOrCreateWallet(userId);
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
                .orElseGet(() -> walletRepository.save(new UserRewardWallet(userId)));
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
        summary.put("dailyEarned", dailyEarned);
        summary.put("dailyCap", DAILY_POINT_CAP);
        summary.put("rank", rankFor(wallet.getTotalPointsEarned()));
        summary.put("rankInfo", buildRankInfo(
                userId, wallet.getTotalPointsEarned(), wallet.getTotalCorrectAnswers(),
                vocabularyRepository.countByUserId(userId), 0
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

    private static RankTier rankTierFor(int totalEarned) {
        RankTier current = RANK_TIERS.get(0);
        for (RankTier tier : RANK_TIERS) {
            if (totalEarned >= tier.minXp()) {
                current = tier;
            }
        }
        return current;
    }

    private static String rankFor(int totalEarned) {
        return rankTierFor(totalEarned).title();
    }

    private Map<String, Object> buildRankInfo(Long userId, int totalEarned, int totalCorrect, long totalVocab, int questionsTotal) {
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

        long vocabMastered = vocabularyRepository.countByUserIdAndMasteryStatus(userId, VocabularyEntry.MASTERY_MASTERED);
        long vocabPartial = vocabularyRepository.countByUserIdAndMasteryStatus(userId, VocabularyEntry.MASTERY_PARTIAL);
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
        breakdown.put("vocabTotal", totalVocab);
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
        info.put("nextTier", nextMap);
        info.put("tiers", tierList);
        info.put("breakdown", breakdown);
        return info;
    }

    private static String normalizeMode(String gameMode) {
        if (gameMode == null) return "speed-quiz";
        return switch (gameMode.trim().toLowerCase()) {
            case "typing-sprint", "kana-scramble", "speed-quiz", "match-pairs",
                    "meteor-defense", "boss-battle", "audio-blitz", "memory-palace",
                    "adaptive-learn", "dictation", "kanji-hira", "quizlet-test" -> gameMode.trim().toLowerCase();
            default -> "speed-quiz";
        };
    }

    private static int basePointsFor(String mode) {
        return switch (mode) {
            case "meteor-defense" -> 16;
            case "typing-sprint" -> 15;
            case "boss-battle" -> 13;
            case "kana-scramble", "audio-blitz", "dictation", "kanji-hira", "quizlet-test" -> 12;
            case "speed-quiz", "memory-palace", "adaptive-learn" -> 10;
            case "match-pairs" -> 8;
            default -> 8;
        };
    }

    private static String modeLabel(String mode) {
        return switch (mode) {
            case "meteor-defense" -> "Thiên thạch Hán tự";
            case "boss-battle" -> "Trảm ma ngữ vựng";
            case "audio-blitz" -> "Thám tử âm thanh";
            case "memory-palace" -> "Cung điện ký ức";
            case "typing-sprint" -> "Gõ cứu núi";
            case "kana-scramble" -> "Đảo chữ";
            case "match-pairs" -> "Ghép cặp";
            case "adaptive-learn" -> "Học thích ứng";
            case "dictation" -> "Nghe chép chính tả";
            case "kanji-hira" -> "Kanji → Hiragana";
            case "quizlet-test" -> "Kiểm tra Quizlet";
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
