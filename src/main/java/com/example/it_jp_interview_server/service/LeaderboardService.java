package com.example.it_jp_interview_server.service;

import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.model.KanjiMastery;
import com.example.it_jp_interview_server.model.LoginActivity;
import com.example.it_jp_interview_server.model.UserAnimeCard;
import com.example.it_jp_interview_server.model.UserRewardWallet;
import com.example.it_jp_interview_server.model.VocabularyEntry;
import com.example.it_jp_interview_server.repository.AppUserRepository;
import com.example.it_jp_interview_server.repository.KanjiMasteryRepository;
import com.example.it_jp_interview_server.repository.LoginActivityRepository;
import com.example.it_jp_interview_server.repository.UserAnimeCardRepository;
import com.example.it_jp_interview_server.repository.UserRewardWalletRepository;
import com.example.it_jp_interview_server.repository.VocabularyEntryRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * High-performance batch User Leaderboard service (zero N+1 queries):
 * Supports ranking across XP/Rank, Kanji Mastered, Vocabulary Mastered, and Daily Streak,
 * showing every learner's Japanese Dojo rank, equipped badge, and collectible Anime TCG card.
 */
@Service
public class LeaderboardService {
    public static final int MAX_LIMIT = 10;

    private final AppUserRepository userRepository;
    private final UserRewardWalletRepository walletRepository;
    private final UserAnimeCardRepository animeCardRepository;
    private final VocabularyEntryRepository vocabularyRepository;
    private final KanjiMasteryRepository kanjiMasteryRepository;
    private final LoginActivityRepository loginActivityRepository;
    private final ZoneId zoneId;

    public LeaderboardService(
            AppUserRepository userRepository,
            UserRewardWalletRepository walletRepository,
            UserAnimeCardRepository animeCardRepository,
            VocabularyEntryRepository vocabularyRepository,
            KanjiMasteryRepository kanjiMasteryRepository,
            LoginActivityRepository loginActivityRepository,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone
    ) {
        this.userRepository = userRepository;
        this.walletRepository = walletRepository;
        this.animeCardRepository = animeCardRepository;
        this.vocabularyRepository = vocabularyRepository;
        this.kanjiMasteryRepository = kanjiMasteryRepository;
        this.loginActivityRepository = loginActivityRepository;
        this.zoneId = ZoneId.of(zone);
    }

    private record UserStanding(
            AppUser user,
            int totalXp,
            int totalCorrect,
            int kanjiMastered,
            int vocabMastered,
            int currentStreak,
            String equippedBadgeIcon,
            String favoriteAnimeSeries,
            UserAnimeCard equippedCard
    ) {
        int metricValue(String category) {
            return switch (category) {
                case "kanji" -> kanjiMastered;
                case "vocab" -> vocabMastered;
                case "streak" -> currentStreak;
                default -> totalXp;
            };
        }
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getLeaderboard(Long viewerUserId, String rawCategory, int requestedLimit) {
        String category = normalizeCategory(rawCategory);
        int limit = Math.max(1, Math.min(MAX_LIMIT, requestedLimit <= 0 ? MAX_LIMIT : requestedLimit));

        // 5 lightweight batch queries — zero N+1!
        List<AppUser> users = userRepository.findAll();
        Map<Long, UserRewardWallet> walletByUser = walletRepository.findAll().stream()
                .collect(Collectors.toMap(UserRewardWallet::getUserId, w -> w, (a, b) -> a));

        Set<Long> equippedCardIds = walletByUser.values().stream()
                .map(UserRewardWallet::getEquippedCardId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, UserAnimeCard> cardById = equippedCardIds.isEmpty()
                ? Map.of()
                : animeCardRepository.findAllByIdIn(equippedCardIds).stream()
                .collect(Collectors.toMap(UserAnimeCard::getId, c -> c, (a, b) -> a));

        Map<Long, Integer> vocabMasteredByUser = new HashMap<>();
        for (Object[] row : vocabularyRepository.countAllUsersByMasteryStatus(VocabularyEntry.MASTERY_MASTERED)) {
            if (row[0] instanceof Number uid && row[1] instanceof Number cnt) {
                vocabMasteredByUser.put(uid.longValue(), cnt.intValue());
            }
        }

        Map<Long, Integer> kanjiMasteredByUser = new HashMap<>();
        for (Object[] row : kanjiMasteryRepository.countAllUsersByStatus(KanjiMastery.STATUS_MASTERED)) {
            if (row[0] instanceof Number uid && row[1] instanceof Number cnt) {
                kanjiMasteredByUser.put(uid.longValue(), cnt.intValue());
            }
        }

        LocalDate today = LocalDate.now(zoneId);
        Map<Long, Integer> streakByUser = computeCurrentStreaksBatch(today);

        List<UserStanding> standings = new ArrayList<>(users.size());
        for (AppUser user : users) {
            Long uid = user.getId();
            UserRewardWallet w = walletByUser.get(uid);
            int xp = w == null ? 0 : w.getTotalPointsEarned();
            int correct = w == null ? 0 : w.getTotalCorrectAnswers();
            String badgeIcon = w == null ? "" : RewardService.badgeIconForCode(w.getEquippedBadge());
            String favSeries = w == null || w.getFavoriteAnimeSeries() == null ? "" : w.getFavoriteAnimeSeries();
            UserAnimeCard card = (w == null || w.getEquippedCardId() == null) ? null : cardById.get(w.getEquippedCardId());

            standings.add(new UserStanding(
                    user,
                    xp,
                    correct,
                    kanjiMasteredByUser.getOrDefault(uid, 0),
                    vocabMasteredByUser.getOrDefault(uid, 0),
                    streakByUser.getOrDefault(uid, 0),
                    badgeIcon,
                    favSeries,
                    card
            ));
        }

        standings.sort(comparatorFor(category));

        List<Map<String, Object>> entries = new ArrayList<>(Math.min(limit, standings.size()));
        Map<String, Object> myEntry = null;
        int myIndex = -1;

        for (int i = 0; i < standings.size(); i++) {
            UserStanding st = standings.get(i);
            int rankPos = i + 1;
            boolean isMe = viewerUserId != null && viewerUserId.equals(st.user().getId());
            if (i < limit || isMe) {
                Map<String, Object> row = toEntryMap(st, rankPos, isMe, category);
                if (i < limit) {
                    entries.add(row);
                }
                if (isMe) {
                    myEntry = row;
                    myIndex = i;
                }
            }
        }

        int gapToAbove = 0;
        String aboveUserName = "";
        if (myIndex > 0) {
            UserStanding above = standings.get(myIndex - 1);
            UserStanding me = standings.get(myIndex);
            gapToAbove = Math.max(1, above.metricValue(category) - me.metricValue(category) + 1);
            aboveUserName = above.user().getDisplayName();
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("category", category);
        out.put("totalUsers", standings.size());
        out.put("entries", entries);
        out.put("myEntry", myEntry);
        out.put("gapToAbove", gapToAbove);
        out.put("aboveUserName", aboveUserName);
        return out;
    }

    private Map<String, Object> toEntryMap(UserStanding st, int rankPos, boolean isMe, String category) {
        RewardService.RankTier tier = RewardService.rankTierFor(st.totalXp());
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("rank", rankPos);
        m.put("userId", st.user().getId());
        m.put("displayName", st.user().getDisplayName());
        m.put("avatarUrl", st.user().getAvatarUrl() == null ? "" : st.user().getAvatarUrl());
        m.put("isMe", isMe);
        m.put("totalXp", st.totalXp());
        m.put("kanjiMastered", st.kanjiMastered());
        m.put("vocabMastered", st.vocabMastered());
        m.put("currentStreak", st.currentStreak());
        m.put("metricValue", st.metricValue(category));
        m.put("rankLevel", tier.level());
        m.put("rankTitle", tier.title());
        m.put("rankIcon", tier.icon());
        m.put("rankColor", tier.color());
        m.put("equippedBadgeIcon", st.equippedBadgeIcon());
        m.put("favoriteAnimeSeries", st.favoriteAnimeSeries());

        if (st.equippedCard() != null) {
            Map<String, Object> miniCard = new LinkedHashMap<>();
            miniCard.put("characterName", st.equippedCard().getCharacterName());
            miniCard.put("characterNameJa", st.equippedCard().getCharacterNameJa() == null ? "" : st.equippedCard().getCharacterNameJa());
            miniCard.put("seriesTitle", st.equippedCard().getSeriesTitle());
            miniCard.put("imageUrl", st.equippedCard().getImageUrl() == null ? "" : st.equippedCard().getImageUrl());
            miniCard.put("rarity", st.equippedCard().getRarity());
            miniCard.put("accentColor", st.equippedCard().getAccentColor() == null ? "#1e3a5f" : st.equippedCard().getAccentColor());
            m.put("equippedCard", miniCard);
        } else {
            m.put("equippedCard", null);
        }
        return m;
    }

    private Map<Long, Integer> computeCurrentStreaksBatch(LocalDate today) {
        LocalDate since = today.minusDays(365);
        List<LoginActivity> activities = loginActivityRepository
                .findAllByActivityDateGreaterThanEqualOrderByUserIdAscActivityDateAsc(since);
        Map<Long, List<LocalDate>> datesByUser = new HashMap<>();
        for (LoginActivity act : activities) {
            datesByUser.computeIfAbsent(act.getUserId(), k -> new ArrayList<>()).add(act.getActivityDate());
        }
        Map<Long, Integer> streaks = new HashMap<>(datesByUser.size());
        for (Map.Entry<Long, List<LocalDate>> e : datesByUser.entrySet()) {
            List<LocalDate> dates = e.getValue();
            if (dates.isEmpty()) continue;
            int idx = dates.size() - 1;
            LocalDate latest = dates.get(idx);
            if (!latest.equals(today) && !latest.equals(today.minusDays(1))) {
                streaks.put(e.getKey(), 0);
                continue;
            }
            int s = 1;
            while (idx > 0 && dates.get(idx).minusDays(1).equals(dates.get(idx - 1))) {
                s++;
                idx--;
            }
            streaks.put(e.getKey(), s);
        }
        return streaks;
    }

    private static Comparator<UserStanding> comparatorFor(String category) {
        return switch (category) {
            case "kanji" -> Comparator.comparingInt(UserStanding::kanjiMastered).reversed()
                    .thenComparing(Comparator.comparingInt(UserStanding::totalXp).reversed())
                    .thenComparingLong(s -> s.user().getId());
            case "vocab" -> Comparator.comparingInt(UserStanding::vocabMastered).reversed()
                    .thenComparing(Comparator.comparingInt(UserStanding::totalXp).reversed())
                    .thenComparingLong(s -> s.user().getId());
            case "streak" -> Comparator.comparingInt(UserStanding::currentStreak).reversed()
                    .thenComparing(Comparator.comparingInt(UserStanding::totalXp).reversed())
                    .thenComparingLong(s -> s.user().getId());
            default -> Comparator.comparingInt(UserStanding::totalXp).reversed()
                    .thenComparing(Comparator.comparingInt(UserStanding::kanjiMastered).reversed())
                    .thenComparing(Comparator.comparingInt(UserStanding::vocabMastered).reversed())
                    .thenComparingLong(s -> s.user().getId());
        };
    }

    private static String normalizeCategory(String raw) {
        if (raw == null) return "xp";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "kanji", "vocab", "streak" -> raw.trim().toLowerCase(Locale.ROOT);
            default -> "xp";
        };
    }
}
