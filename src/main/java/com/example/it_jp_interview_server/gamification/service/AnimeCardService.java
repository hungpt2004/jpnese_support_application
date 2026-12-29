package com.example.it_jp_interview_server.gamification.service;

import com.example.it_jp_interview_server.gamification.domain.UserAnimeCard;
import com.example.it_jp_interview_server.gamification.domain.UserRewardWallet;
import com.example.it_jp_interview_server.gamification.persistence.UserAnimeCardRepository;
import com.example.it_jp_interview_server.gamification.persistence.UserRewardWalletRepository;
import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Collectible Japanese Anime & Manga Character TCG Card service:
 * - Lets users choose their favorite Japanese anime/manga series (featured catalog + live AniList search)
 * - Fetches real character artwork & Japanese native names from AniList GraphQL API (cached 24h, coalesced)
 * - Converts characters into collectible TCG game cards (R / SR / SSR / UR) with Japanese learning RPG stats
 * - Users redeem cards with earned coins (Xu) and equip a showcase card on their Profile & Leaderboard
 */
@Service
public class AnimeCardService {
    private static final Logger log = LoggerFactory.getLogger(AnimeCardService.class);
    private static final long CACHE_TTL_MS = 24L * 60 * 60 * 1000;
    private static final int MAX_SERIES_CACHE = 80;

    public record SeriesPreset(
            int mediaId,
            String title,
            String titleJa,
            String genre,
            String accentColor,
            String emblem
    ) {
        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("mediaId", mediaId);
            m.put("title", title);
            m.put("titleJa", titleJa);
            m.put("genre", genre);
            m.put("accentColor", accentColor);
            m.put("emblem", emblem);
            return m;
        }
    }

    private record CachedValue<T>(T value, long expiresAt) {
        boolean expired() {
            return System.currentTimeMillis() > expiresAt;
        }
    }

    public static final List<SeriesPreset> FEATURED_SERIES = List.of(
            new SeriesPreset(21, "One Piece", "ワンピース", "Phiêu lưu · Shōnen", "#b83b2a", "🏴‍☠️"),
            new SeriesPreset(20, "Naruto", "ナルト", "Ninja · Nhẫn giả", "#d97706", "🍥"),
            new SeriesPreset(101922, "Demon Slayer", "鬼滅の刃", "Kiếm sĩ · Taishō", "#0f766e", "🗡️"),
            new SeriesPreset(113415, "Jujutsu Kaisen", "呪術廻戦", "Chú thuật · Hiện đại", "#1e3a5f", "👁️"),
            new SeriesPreset(16498, "Attack on Titan", "進撃の巨人", "Hành động · Sử thi", "#7c2d12", "🛡️"),
            new SeriesPreset(235, "Detective Conan", "名探偵コナン", "Trinh thám · Đời thường", "#1d4ed8", "🔎"),
            new SeriesPreset(140960, "SPY×FAMILY", "スパイファミリー", "Hài hước · Gia đình", "#be123c", "🕵️"),
            new SeriesPreset(813, "Dragon Ball Z", "ドラゴンボールZ", "Võ thuật · Huyền thoại", "#ea580c", "🐉"),
            new SeriesPreset(2471, "Doraemon", "ドラえもん", "Kinh điển · Học tiếng Nhật", "#0284c7", "🔔"),
            new SeriesPreset(154587, "Frieren", "葬送のフリーレン", "Kỳ ảo · Sâu lắng", "#4f46e5", "✨")
    );

    private static final Map<Integer, SeriesPreset> FEATURED_BY_ID = FEATURED_SERIES.stream()
            .collect(Collectors.toUnmodifiableMap(SeriesPreset::mediaId, s -> s));

    private static final List<String[]> JAPANESE_SKILLS = List.of(
            new String[]{"言霊の加護", "Tăng cảm hứng ghi nhớ từ vựng & Hán tự mỗi ngày"},
            new String[]{"全集中・記憶", "Tập trung toàn lực chinh phục JLPT không ngắt quãng"},
            new String[]{"漢字無双", "Tinh thông âm On・Kun và ghép từ siêu tốc"},
            new String[]{"連撃の極意", "Duy trì chuỗi combo trả lời đúng chuẩn xác"},
            new String[]{"報連相の術", "Giao tiếp công sở & phỏng vấn IT Nhật tự tin"},
            new String[]{"七転び八起き", "Kiên trì bền bỉ — sai là ôn ngay tới khi thuộc"},
            new String[]{"瞬発読解", "Phản xạ đọc hiểu câu Nhật mượt mà như người bản xứ"},
            new String[]{"明鏡止水", "Tâm tĩnh như gương — vượt áp lực đếm ngược dễ dàng"}
    );

    private final UserAnimeCardRepository cardRepository;
    private final UserRewardWalletRepository walletRepository;
    private final RewardService rewardService;
    private final LeaderboardRealtimePublisher realtimePublisher;
    private final ExternalHttpFetchService fetchService;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    private final ConcurrentHashMap<Integer, CachedValue<Map<String, Object>>> seriesCharactersCache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, CachedValue<List<Map<String, Object>>>> searchSeriesCache = new ConcurrentHashMap<>();

    private volatile String anilistUrl;

    public AnimeCardService(
            UserAnimeCardRepository cardRepository,
            UserRewardWalletRepository walletRepository,
            RewardService rewardService,
            LeaderboardRealtimePublisher realtimePublisher,
            ExternalHttpFetchService fetchService,
            ObjectMapper objectMapper,
            @Value("${app.anime.anilist-url:https://graphql.anilist.co}") String anilistUrl
    ) {
        this.cardRepository = cardRepository;
        this.walletRepository = walletRepository;
        this.rewardService = rewardService;
        this.realtimePublisher = realtimePublisher;
        this.fetchService = fetchService;
        this.objectMapper = objectMapper;
        this.anilistUrl = anilistUrl == null ? "" : anilistUrl.trim();
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(6))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    public void setAnilistUrlForTesting(String url) {
        this.anilistUrl = url == null ? "" : url.trim();
        this.seriesCharactersCache.clear();
        this.searchSeriesCache.clear();
    }

    public List<Map<String, Object>> listOrSearchSeries(String query) {
        String q = query == null ? "" : query.trim();
        if (q.isEmpty()) {
            return FEATURED_SERIES.stream().map(SeriesPreset::toMap).toList();
        }
        String cacheKey = q.toLowerCase(Locale.ROOT);
        CachedValue<List<Map<String, Object>>> cached = searchSeriesCache.get(cacheKey);
        if (cached != null && !cached.expired()) {
            return cached.value();
        }

        List<Map<String, Object>> live = fetchSeriesSearchFromAniList(q);
        if (!live.isEmpty()) {
            if (searchSeriesCache.size() >= MAX_SERIES_CACHE) searchSeriesCache.clear();
            searchSeriesCache.put(cacheKey, new CachedValue<>(live, System.currentTimeMillis() + CACHE_TTL_MS));
            return live;
        }

        // Fallback: match against featured presets when offline
        return FEATURED_SERIES.stream()
                .filter(s -> s.title().toLowerCase(Locale.ROOT).contains(cacheKey)
                        || s.titleJa().contains(q)
                        || s.genre().toLowerCase(Locale.ROOT).contains(cacheKey))
                .map(SeriesPreset::toMap)
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getSeriesCharacterCards(int mediaId, Long userId) {
        if (mediaId <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Mã bộ anime/manga không hợp lệ.");
        }

        Map<String, Object> rawSeries = loadSeriesCharactersCached(mediaId);
        List<UserAnimeCard> ownedList = userId == null
                ? List.of()
                : cardRepository.findAllByUserIdOrderByAcquiredAtDesc(userId);
        Map<String, UserAnimeCard> ownedByKey = ownedList.stream()
                .collect(Collectors.toMap(UserAnimeCard::getCardKey, c -> c, (a, b) -> a));

        UserRewardWallet wallet = userId == null ? null : walletRepository.findByUserId(userId).orElse(null);
        Long equippedId = wallet == null ? null : wallet.getEquippedCardId();

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> baseCards = (List<Map<String, Object>>) rawSeries.getOrDefault("cards", List.of());
        List<Map<String, Object>> annotated = new ArrayList<>(baseCards.size());
        for (Map<String, Object> base : baseCards) {
            Map<String, Object> copy = new LinkedHashMap<>(base);
            String key = String.valueOf(base.getOrDefault("cardKey", ""));
            UserAnimeCard owned = ownedByKey.get(key);
            copy.put("owned", owned != null);
            copy.put("ownedCardId", owned == null ? null : owned.getId());
            copy.put("equipped", owned != null && equippedId != null && equippedId.equals(owned.getId()));
            annotated.add(copy);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("mediaId", rawSeries.get("mediaId"));
        out.put("seriesTitle", rawSeries.get("seriesTitle"));
        out.put("seriesTitleJa", rawSeries.get("seriesTitleJa"));
        out.put("coverImage", rawSeries.getOrDefault("coverImage", ""));
        out.put("accentColor", rawSeries.getOrDefault("accentColor", "#1e3a5f"));
        out.put("source", rawSeries.getOrDefault("source", "anilist"));
        out.put("pointsBalance", wallet == null ? 0 : wallet.getPointsBalance());
        out.put("cards", annotated);
        return out;
    }

    @Transactional
    public Map<String, Object> getUserCollection(Long userId) {
        UserRewardWallet wallet = getOrCreateWallet(userId);
        List<UserAnimeCard> owned = cardRepository.findAllByUserIdOrderByAcquiredAtDesc(userId);
        Long equippedId = wallet.getEquippedCardId();

        List<Map<String, Object>> ownedViews = owned.stream()
                .map(c -> c.toMap(equippedId != null && equippedId.equals(c.getId())))
                .toList();
        Map<String, Object> equippedCard = owned.stream()
                .filter(c -> equippedId != null && equippedId.equals(c.getId()))
                .findFirst()
                .map(c -> c.toMap(true))
                .orElse(null);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pointsBalance", wallet.getPointsBalance());
        out.put("favoriteAnimeSeries", wallet.getFavoriteAnimeSeries() == null ? "" : wallet.getFavoriteAnimeSeries());
        out.put("equippedCard", equippedCard);
        out.put("ownedCards", ownedViews);
        out.put("ownedCount", ownedViews.size());
        out.put("featuredSeries", FEATURED_SERIES.stream().map(SeriesPreset::toMap).toList());
        return out;
    }

    @Transactional
    public Map<String, Object> saveFavoriteSeries(Long userId, String seriesTitle) {
        String clean = seriesTitle == null ? "" : seriesTitle.trim();
        if (clean.length() > 180) clean = clean.substring(0, 180);
        UserRewardWallet wallet = getOrCreateWallet(userId);
        wallet.setFavoriteAnimeSeries(clean);
        walletRepository.save(wallet);
        realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "anime-favorite");
        return Map.of(
                "favoriteAnimeSeries", wallet.getFavoriteAnimeSeries() == null ? "" : wallet.getFavoriteAnimeSeries()
        );
    }

    @Transactional
    public Map<String, Object> redeemCard(Long userId, Map<String, Object> body) {
        if (body == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Thông tin thẻ nhân vật không hợp lệ.");
        }
        String cardKey = str(body.get("cardKey")).trim();
        int mediaId = parseInt(body.get("seriesId"), 0);
        if (cardKey.isBlank() || cardKey.length() > 80) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Mã thẻ nhân vật không hợp lệ.");
        }
        if (cardRepository.existsByUserIdAndCardKey(userId, cardKey)) {
            throw new ApiException(HttpStatus.CONFLICT, "Bạn đã sở hữu thẻ nhân vật này rồi!");
        }

        // Authoritatively look up card stats & coin price from cached series catalog (prevents client price tampering!)
        Map<String, Object> resolvedCard = null;
        if (mediaId > 0) {
            Map<String, Object> seriesData = loadSeriesCharactersCached(mediaId);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> cards = (List<Map<String, Object>>) seriesData.getOrDefault("cards", List.of());
            for (Map<String, Object> c : cards) {
                if (cardKey.equals(String.valueOf(c.get("cardKey")))) {
                    resolvedCard = c;
                    break;
                }
            }
        }
        if (resolvedCard == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy thẻ nhân vật này trong bộ truyện đã chọn.");
        }

        String charName = limit(str(resolvedCard.get("characterName")), 120);
        String charNameJa = limit(str(resolvedCard.get("characterNameJa")), 120);
        String seriesTitle = limit(str(resolvedCard.get("seriesTitle")), 140);
        String seriesTitleJa = limit(str(resolvedCard.get("seriesTitleJa")), 140);
        String imageUrl = sanitizeImageUrl(str(resolvedCard.get("imageUrl")));
        String rarity = str(resolvedCard.get("rarity"));
        int cost = parseInt(resolvedCard.get("costCoins"), 120);
        int statVocab = parseInt(resolvedCard.get("statVocab"), 75);
        int statKanji = parseInt(resolvedCard.get("statKanji"), 75);
        int statKaiwa = parseInt(resolvedCard.get("statKaiwa"), 75);
        String skillJa = limit(str(resolvedCard.get("skillNameJa")), 80);
        String skillVi = limit(str(resolvedCard.get("skillDescVi")), 200);
        String accent = limit(str(resolvedCard.get("accentColor")), 20);

        int newBalance = rewardService.spendCoins(
                userId,
                cost,
                null,
                "anime-card-redeem",
                "Đổi thẻ nhân vật [" + rarity + "] " + charName + " (" + seriesTitle + ")"
        );

        UserAnimeCard saved = cardRepository.save(new UserAnimeCard(
                userId, cardKey, charName, charNameJa, mediaId,
                seriesTitle, seriesTitleJa, imageUrl, rarity, cost,
                statVocab, statKanji, statKaiwa, skillJa, skillVi, accent
        ));

        UserRewardWallet wallet = getOrCreateWallet(userId);
        if (wallet.getEquippedCardId() == null) {
            wallet.setEquippedCardId(saved.getId());
        }
        if (wallet.getFavoriteAnimeSeries() == null || wallet.getFavoriteAnimeSeries().isBlank()) {
            wallet.setFavoriteAnimeSeries(seriesTitle);
        }
        walletRepository.save(wallet);
        realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "anime-card-redeem");

        boolean isEquipped = saved.getId().equals(wallet.getEquippedCardId());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("card", saved.toMap(isEquipped));
        out.put("pointsBalance", newBalance);
        out.put("equippedCard", isEquipped ? saved.toMap(true) : resolveEquippedCard(wallet));
        out.put("ownedCount", cardRepository.countByUserId(userId));
        return out;
    }

    @Transactional
    public Map<String, Object> equipCard(Long userId, Long cardId) {
        UserRewardWallet wallet = getOrCreateWallet(userId);
        if (cardId == null || cardId <= 0) {
            wallet.setEquippedCardId(null);
            walletRepository.save(wallet);
            realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "anime-card-equip");
            return Map.of("equippedCard", Map.of(), "unequipped", true);
        }
        UserAnimeCard card = cardRepository.findByIdAndUserId(cardId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Bạn chưa sở hữu thẻ nhân vật này."));
        wallet.setEquippedCardId(card.getId());
        walletRepository.save(wallet);
        realtimePublisher.publishRankAndLeaderboardChange(userId, "xp", "anime-card-equip");
        return Map.of("equippedCard", card.toMap(true), "unequipped", false);
    }

    private Map<String, Object> resolveEquippedCard(UserRewardWallet wallet) {
        if (wallet == null || wallet.getEquippedCardId() == null) return null;
        return cardRepository.findByIdAndUserId(wallet.getEquippedCardId(), wallet.getUserId())
                .map(c -> c.toMap(true))
                .orElse(null);
    }

    private UserRewardWallet getOrCreateWallet(Long userId) {
        return walletRepository.findByUserIdForUpdate(userId)
                .orElseGet(() -> walletRepository.saveAndFlush(new UserRewardWallet(userId)));
    }

    private Map<String, Object> loadSeriesCharactersCached(int mediaId) {
        CachedValue<Map<String, Object>> cached = seriesCharactersCache.get(mediaId);
        if (cached != null && !cached.expired()) {
            return cached.value();
        }
        try {
            return fetchService.coalesce("anilist-media-" + mediaId, () -> {
                CachedValue<Map<String, Object>> again = seriesCharactersCache.get(mediaId);
                if (again != null && !again.expired()) return again.value();

                Map<String, Object> live = fetchCharactersFromAniList(mediaId);
                if (live != null) {
                    if (seriesCharactersCache.size() >= MAX_SERIES_CACHE) seriesCharactersCache.clear();
                    seriesCharactersCache.put(mediaId, new CachedValue<>(live, System.currentTimeMillis() + CACHE_TTL_MS));
                    return live;
                }
                Map<String, Object> fallback = buildCuratedFallbackSeries(mediaId);
                seriesCharactersCache.put(mediaId, new CachedValue<>(fallback, System.currentTimeMillis() + 10L * 60 * 1000));
                return fallback;
            });
        } catch (Exception ex) {
            log.debug("Fallback to curated anime cards for mediaId={}: {}", mediaId, ex.getMessage());
            return buildCuratedFallbackSeries(mediaId);
        }
    }

    private List<Map<String, Object>> fetchSeriesSearchFromAniList(String query) {
        if (anilistUrl.isBlank()) return List.of();
        String gql = """
                query ($search: String) {
                  Page(page: 1, perPage: 10) {
                    media(search: $search, sort: [POPULARITY_DESC]) {
                      id
                      type
                      title { romaji english native }
                      coverImage { large color }
                      genres
                    }
                  }
                }
                """;
        try {
            JsonNode root = postAniList(gql, Map.of("search", query));
            JsonNode list = root.path("data").path("Page").path("media");
            if (!list.isArray()) return List.of();
            List<Map<String, Object>> out = new ArrayList<>();
            for (JsonNode item : list) {
                int id = item.path("id").asInt(0);
                if (id <= 0) continue;
                String eng = item.path("title").path("english").asString("");
                String rom = item.path("title").path("romaji").asString("");
                String nat = item.path("title").path("native").asString("");
                String displayTitle = !eng.isBlank() ? eng : (!rom.isBlank() ? rom : nat);
                String color = item.path("coverImage").path("color").asString("#1e3a5f");
                if (color.isBlank()) color = "#1e3a5f";
                String cover = sanitizeImageUrl(item.path("coverImage").path("large").asString(""));
                String typeLabel = "MANGA".equalsIgnoreCase(item.path("type").asString("")) ? "Manga" : "Anime";
                String firstGenre = item.path("genres").isArray() && !item.path("genres").isEmpty()
                        ? item.path("genres").get(0).asString("") : "";
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("mediaId", id);
                m.put("title", displayTitle);
                m.put("titleJa", nat);
                m.put("genre", firstGenre.isBlank() ? typeLabel : typeLabel + " · " + firstGenre);
                m.put("accentColor", color);
                m.put("coverImage", cover);
                m.put("emblem", "MANGA".equalsIgnoreCase(item.path("type").asString("")) ? "📖" : "🎬");
                out.add(m);
            }
            return out;
        } catch (Exception ex) {
            log.debug("AniList series search unavailable for '{}': {}", query, ex.getMessage());
            return List.of();
        }
    }

    private Map<String, Object> fetchCharactersFromAniList(int mediaId) {
        if (anilistUrl.isBlank()) return null;
        String gql = """
                query ($id: Int) {
                  Media(id: $id) {
                    id
                    title { romaji english native }
                    coverImage { large color }
                    characters(sort: [ROLE, FAVOURITES_DESC], page: 1, perPage: 16) {
                      edges {
                        role
                        node {
                          id
                          name { full native }
                          image { large }
                          favourites
                        }
                      }
                    }
                  }
                }
                """;
        try {
            JsonNode root = postAniList(gql, Map.of("id", mediaId));
            JsonNode media = root.path("data").path("Media");
            if (media.isMissingNode() || media.isNull() || media.path("id").asInt(0) <= 0) {
                return null;
            }
            SeriesPreset preset = FEATURED_BY_ID.get(mediaId);
            String eng = media.path("title").path("english").asString("");
            String rom = media.path("title").path("romaji").asString("");
            String nat = media.path("title").path("native").asString("");
            String seriesTitle = preset != null ? preset.title() : (!eng.isBlank() ? eng : (!rom.isBlank() ? rom : nat));
            String seriesTitleJa = !nat.isBlank() ? nat : (preset != null ? preset.titleJa() : seriesTitle);
            String accent = media.path("coverImage").path("color").asString("");
            if (accent.isBlank()) accent = preset != null ? preset.accentColor() : "#1e3a5f";
            String cover = sanitizeImageUrl(media.path("coverImage").path("large").asString(""));

            JsonNode edges = media.path("characters").path("edges");
            List<Map<String, Object>> cards = new ArrayList<>();
            int idx = 0;
            if (edges.isArray()) {
                for (JsonNode edge : edges) {
                    JsonNode node = edge.path("node");
                    int charId = node.path("id").asInt(0);
                    if (charId <= 0) continue;
                    String full = node.path("name").path("full").asString("").trim();
                    String nativeName = node.path("name").path("native").asString("").trim();
                    String img = sanitizeImageUrl(node.path("image").path("large").asString(""));
                    if (full.isBlank()) continue;
                    int favourites = node.path("favourites").asInt(0);
                    String role = edge.path("role").asString("SUPPORTING");
                    cards.add(buildCardTemplate(
                            "al-" + charId,
                            charId,
                            idx++,
                            full,
                            nativeName,
                            mediaId,
                            seriesTitle,
                            seriesTitleJa,
                            img,
                            role,
                            favourites,
                            accent
                    ));
                }
            }
            if (cards.isEmpty()) return null;

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("mediaId", mediaId);
            result.put("seriesTitle", seriesTitle);
            result.put("seriesTitleJa", seriesTitleJa);
            result.put("coverImage", cover);
            result.put("accentColor", accent);
            result.put("source", "anilist");
            result.put("cards", cards);
            return result;
        } catch (Exception ex) {
            log.debug("AniList character fetch failed for mediaId={}: {}", mediaId, ex.getMessage());
            return null;
        }
    }

    private JsonNode postAniList(String query, Map<String, Object> variables) throws Exception {
        String payload = objectMapper.writeValueAsString(Map.of("query", query, "variables", variables));
        HttpRequest req = HttpRequest.newBuilder(URI.create(anilistUrl))
                .timeout(Duration.ofSeconds(8))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header("User-Agent", "KotobaJapaneseLearner/1.0")
                .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                .build();
        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalStateException("AniList returned HTTP " + resp.statusCode());
        }
        return objectMapper.readTree(resp.body());
    }

    private Map<String, Object> buildCardTemplate(
            String cardKey,
            int seed,
            int rankIndex,
            String name,
            String nameJa,
            int mediaId,
            String seriesTitle,
            String seriesTitleJa,
            String imageUrl,
            String role,
            int favourites,
            String accentColor
    ) {
        boolean isMain = "MAIN".equalsIgnoreCase(role);
        String rarity;
        int costCoins;
        int baseStat;
        if ((rankIndex == 0 && isMain) || favourites >= 22000) {
            rarity = "UR";
            costCoins = 420;
            baseStat = 88;
        } else if ((rankIndex <= 2 && isMain) || favourites >= 7500) {
            rarity = "SSR";
            costCoins = 260;
            baseStat = 80;
        } else if (isMain || favourites >= 1500) {
            rarity = "SR";
            costCoins = 150;
            baseStat = 72;
        } else {
            rarity = "R";
            costCoins = 80;
            baseStat = 64;
        }

        int h = Math.abs(seed * 31 + rankIndex * 17);
        int statVocab = Math.min(99, baseStat + (h % 12));
        int statKanji = Math.min(99, baseStat + ((h / 7) % 12));
        int statKaiwa = Math.min(99, baseStat + ((h / 13) % 12));
        String[] skill = JAPANESE_SKILLS.get(h % JAPANESE_SKILLS.size());

        Map<String, Object> card = new LinkedHashMap<>();
        card.put("cardKey", cardKey);
        card.put("characterName", name);
        card.put("characterNameJa", nameJa);
        card.put("seriesId", mediaId);
        card.put("seriesTitle", seriesTitle);
        card.put("seriesTitleJa", seriesTitleJa);
        card.put("imageUrl", imageUrl);
        card.put("role", isMain ? "MAIN" : "SUPPORTING");
        card.put("favourites", favourites);
        card.put("rarity", rarity);
        card.put("costCoins", costCoins);
        card.put("statVocab", statVocab);
        card.put("statKanji", statKanji);
        card.put("statKaiwa", statKaiwa);
        card.put("power", statVocab + statKanji + statKaiwa);
        card.put("skillNameJa", skill[0]);
        card.put("skillDescVi", skill[1]);
        card.put("accentColor", accentColor);
        return card;
    }

    private Map<String, Object> buildCuratedFallbackSeries(int mediaId) {
        SeriesPreset preset = FEATURED_BY_ID.getOrDefault(mediaId,
                new SeriesPreset(mediaId, "Japanese Anime Collection", "アニメコレクション", "Anime", "#1e3a5f", "🎴"));
        List<String[]> roster = switch (mediaId) {
            case 21 -> List.of(
                    new String[]{"40", "Monkey D. Luffy", "モンキー・D・ルフィ", "MAIN", "75000"},
                    new String[]{"62", "Roronoa Zoro", "ロロノア・ゾロ", "MAIN", "68000"},
                    new String[]{"723", "Nami", "ナミ", "MAIN", "18000"},
                    new String[]{"305", "Sanji", "サンジ", "MAIN", "22000"}
            );
            case 20 -> List.of(
                    new String[]{"17", "Naruto Uzumaki", "うずまきナルト", "MAIN", "62000"},
                    new String[]{"13", "Sasuke Uchiha", "うちはサスケ", "MAIN", "38000"},
                    new String[]{"85", "Kakashi Hatake", "はたけカカシ", "MAIN", "51000"},
                    new String[]{"14", "Itachi Uchiha", "うちはイタチ", "SUPPORTING", "46000"}
            );
            case 101922 -> List.of(
                    new String[]{"126156", "Tanjirou Kamado", "竈門炭治郎", "MAIN", "32000"},
                    new String[]{"127518", "Nezuko Kamado", "竈門禰豆子", "MAIN", "26000"},
                    new String[]{"129130", "Zenitsu Agatsuma", "我妻善逸", "MAIN", "19000"},
                    new String[]{"136070", "Kyoujurou Rengoku", "煉獄杏寿郎", "SUPPORTING", "23000"}
            );
            case 113415 -> List.of(
                    new String[]{"127691", "Satoru Gojou", "五条悟", "MAIN", "72000"},
                    new String[]{"127212", "Yuuji Itadori", "虎杖悠仁", "MAIN", "29000"},
                    new String[]{"126635", "Megumi Fushiguro", "伏黒恵", "MAIN", "24000"},
                    new String[]{"133700", "Nobara Kugisaki", "釘崎野薔薇", "MAIN", "14000"}
            );
            default -> List.of(
                    new String[]{String.valueOf(mediaId * 10 + 1), preset.title() + " Hero", preset.titleJa() + " 主人公", "MAIN", "25000"},
                    new String[]{String.valueOf(mediaId * 10 + 2), preset.title() + " Rival", preset.titleJa() + " ライバル", "MAIN", "12000"},
                    new String[]{String.valueOf(mediaId * 10 + 3), preset.title() + " Mentor", preset.titleJa() + " 師匠", "SUPPORTING", "4500"}
            );
        };

        List<Map<String, Object>> cards = new ArrayList<>();
        for (int i = 0; i < roster.size(); i++) {
            String[] row = roster.get(i);
            int cid = Integer.parseInt(row[0]);
            cards.add(buildCardTemplate(
                    "al-" + cid, cid, i, row[1], row[2], mediaId,
                    preset.title(), preset.titleJa(), "",
                    row[3], Integer.parseInt(row[4]), preset.accentColor()
            ));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("mediaId", mediaId);
        out.put("seriesTitle", preset.title());
        out.put("seriesTitleJa", preset.titleJa());
        out.put("coverImage", "");
        out.put("accentColor", preset.accentColor());
        out.put("source", "fallback");
        out.put("cards", cards);
        return out;
    }

    private static String sanitizeImageUrl(String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        if (trimmed.startsWith("https://") && trimmed.length() <= 512) return trimmed;
        return "";
    }

    private static String str(Object raw) {
        return raw == null ? "" : String.valueOf(raw);
    }

    private static String limit(String s, int max) {
        if (s == null) return "";
        return s.length() > max ? s.substring(0, max) : s;
    }

    private static int parseInt(Object raw, int fallback) {
        if (raw instanceof Number n) return n.intValue();
        if (raw instanceof String s && !s.isBlank()) {
            try { return Integer.parseInt(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return fallback;
    }
}
