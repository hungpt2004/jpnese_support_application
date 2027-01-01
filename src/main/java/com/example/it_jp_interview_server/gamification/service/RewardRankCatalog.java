package com.example.it_jp_interview_server.gamification.service;

import com.example.it_jp_interview_server.gamification.service.RewardService.GiftItem;
import com.example.it_jp_interview_server.gamification.service.RewardService.RankTier;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Static Japanese Dojo XP rank ladder, gift shop catalog, and game mode metadata
 * extracted from RewardService to keep transaction/award logic concise and focused.
 */
final class RewardRankCatalog {
    static final List<String> VOCAB_GAME_MODES = List.of(
            "typing-sprint", "kana-scramble", "speed-quiz", "match-pairs",
            "meteor-defense", "boss-battle", "audio-blitz", "memory-palace",
            "adaptive-learn", "dictation", "kanji-hira", "quizlet-test", "mojipittan",
            "flashcard-checkpoint"
    );

    // Steep 10-tier Japanese Dojo / Bushido / JLPT XP Rank Ladder
    static final List<RankTier> RANK_TIERS = List.of(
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

    static final List<GiftItem> CATALOG = List.of(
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

    static final Map<String, GiftItem> CATALOG_BY_CODE = CATALOG.stream()
            .collect(Collectors.toUnmodifiableMap(GiftItem::code, item -> item));

    private RewardRankCatalog() {
    }

    static RankTier rankTierFor(int totalEarned) {
        RankTier current = RANK_TIERS.get(0);
        for (RankTier tier : RANK_TIERS) {
            if (totalEarned >= tier.minXp()) {
                current = tier;
            }
        }
        return current;
    }

    static String rankFor(int totalEarned) {
        return rankTierFor(totalEarned).title();
    }

    static String badgeIconForCode(String badgeCode) {
        if (badgeCode == null || badgeCode.isBlank()) return "";
        GiftItem item = CATALOG_BY_CODE.get(badgeCode.trim());
        return item == null ? "" : item.icon();
    }

    static String normalizeMode(String gameMode) {
        if (gameMode == null) return "speed-quiz";
        return switch (gameMode.trim().toLowerCase()) {
            case "typing-sprint", "kana-scramble", "speed-quiz", "match-pairs",
                    "meteor-defense", "boss-battle", "audio-blitz", "memory-palace",
                    "adaptive-learn", "dictation", "kanji-hira", "quizlet-test", "mojipittan",
                    "flashcard-checkpoint" -> gameMode.trim().toLowerCase();
            default -> "speed-quiz";
        };
    }

    static int basePointsFor(String mode) {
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

    static String modeLabel(String mode) {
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
}
