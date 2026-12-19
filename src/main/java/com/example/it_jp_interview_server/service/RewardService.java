package com.example.it_jp_interview_server.service;

import com.example.it_jp_interview_server.exception.ApiException;
import com.example.it_jp_interview_server.model.RewardPointEvent;
import com.example.it_jp_interview_server.model.RewardRedemption;
import com.example.it_jp_interview_server.model.UserRewardWallet;
import com.example.it_jp_interview_server.model.VocabularyEntry;
import com.example.it_jp_interview_server.repository.RewardPointEventRepository;
import com.example.it_jp_interview_server.repository.RewardRedemptionRepository;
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
    private final ZoneId zoneId;

    public RewardService(
            UserRewardWalletRepository walletRepository,
            RewardPointEventRepository eventRepository,
            RewardRedemptionRepository redemptionRepository,
            VocabularyEntryRepository vocabularyRepository,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone
    ) {
        this.walletRepository = walletRepository;
        this.eventRepository = eventRepository;
        this.redemptionRepository = redemptionRepository;
        this.vocabularyRepository = vocabularyRepository;
        this.zoneId = ZoneId.of(zone);
    }

    @Transactional
    public Map<String, Object> summary(Long userId) {
        UserRewardWallet wallet = getOrCreateWallet(userId);
        return buildSummary(userId, wallet);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> dashboardSnapshot(Long userId) {
        UserRewardWallet wallet = walletRepository.findByUserId(userId).orElse(null);
        int pointsBalance = wallet == null ? 0 : wallet.getPointsBalance();
        int totalEarned = wallet == null ? 0 : wallet.getTotalPointsEarned();
        String equippedBadge = wallet == null ? null : wallet.getEquippedBadge();
        GiftItem badgeGift = equippedBadge == null ? null : CATALOG_BY_CODE.get(equippedBadge);
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("pointsBalance", pointsBalance);
        snapshot.put("totalPointsEarned", totalEarned);
        snapshot.put("equippedBadge", equippedBadge);
        snapshot.put("equippedBadgeIcon", badgeGift == null ? "" : badgeGift.icon());
        snapshot.put("rank", rankFor(totalEarned));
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

    private static String rankFor(int totalEarned) {
        if (totalEarned >= 1200) return "達人 · Bậc thầy Kotoba";
        if (totalEarned >= 500) return "上級 · Chiến binh JLPT";
        if (totalEarned >= 150) return "中級 · Người học bền bỉ";
        return "初級 · Tân binh Kotoba";
    }

    private static String normalizeMode(String gameMode) {
        if (gameMode == null) return "speed-quiz";
        return switch (gameMode.trim().toLowerCase()) {
            case "typing-sprint", "kana-scramble", "speed-quiz", "match-pairs",
                    "meteor-defense", "boss-battle", "audio-blitz", "memory-palace" -> gameMode.trim().toLowerCase();
            default -> "speed-quiz";
        };
    }

    private static int basePointsFor(String mode) {
        return switch (mode) {
            case "meteor-defense" -> 16;
            case "typing-sprint" -> 15;
            case "boss-battle" -> 13;
            case "kana-scramble", "audio-blitz" -> 12;
            case "speed-quiz", "memory-palace" -> 10;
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
