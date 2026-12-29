package com.example.it_jp_interview_server.gamification.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@Entity
@Table(
        name = "user_anime_cards",
        uniqueConstraints = @UniqueConstraint(name = "uk_user_anime_cards_user_key", columnNames = {"user_id", "card_key"}),
        indexes = {
                @Index(name = "idx_user_anime_cards_user", columnList = "user_id")
        }
)
public class UserAnimeCard {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "card_key", nullable = false, length = 80)
    private String cardKey;

    @Column(nullable = false, length = 120)
    private String characterName;

    @Column(length = 120)
    private String characterNameJa;

    private Integer seriesId;

    @Column(nullable = false, length = 140)
    private String seriesTitle;

    @Column(length = 140)
    private String seriesTitleJa;

    @Column(length = 512)
    private String imageUrl;

    @Column(nullable = false, length = 10)
    private String rarity = "R";

    @Column(nullable = false)
    private int costCoins = 80;

    @Column(nullable = false)
    private int statVocab = 70;

    @Column(nullable = false)
    private int statKanji = 70;

    @Column(nullable = false)
    private int statKaiwa = 70;

    @Column(length = 80)
    private String skillNameJa;

    @Column(length = 200)
    private String skillDescVi;

    @Column(length = 20)
    private String accentColor = "#1e3a5f";

    @Column(nullable = false)
    private Instant acquiredAt = Instant.now();

    protected UserAnimeCard() {
    }

    public UserAnimeCard(
            Long userId,
            String cardKey,
            String characterName,
            String characterNameJa,
            Integer seriesId,
            String seriesTitle,
            String seriesTitleJa,
            String imageUrl,
            String rarity,
            int costCoins,
            int statVocab,
            int statKanji,
            int statKaiwa,
            String skillNameJa,
            String skillDescVi,
            String accentColor
    ) {
        this.userId = userId;
        this.cardKey = cardKey;
        this.characterName = characterName;
        this.characterNameJa = characterNameJa;
        this.seriesId = seriesId;
        this.seriesTitle = seriesTitle;
        this.seriesTitleJa = seriesTitleJa;
        this.imageUrl = imageUrl;
        this.rarity = rarity == null || rarity.isBlank() ? "R" : rarity;
        this.costCoins = costCoins;
        this.statVocab = statVocab;
        this.statKanji = statKanji;
        this.statKaiwa = statKaiwa;
        this.skillNameJa = skillNameJa;
        this.skillDescVi = skillDescVi;
        this.accentColor = accentColor == null || accentColor.isBlank() ? "#1e3a5f" : accentColor;
        this.acquiredAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public String getCardKey() { return cardKey; }
    public String getCharacterName() { return characterName; }
    public String getCharacterNameJa() { return characterNameJa; }
    public Integer getSeriesId() { return seriesId; }
    public String getSeriesTitle() { return seriesTitle; }
    public String getSeriesTitleJa() { return seriesTitleJa; }
    public String getImageUrl() { return imageUrl; }
    public String getRarity() { return rarity; }
    public int getCostCoins() { return costCoins; }
    public int getStatVocab() { return statVocab; }
    public int getStatKanji() { return statKanji; }
    public int getStatKaiwa() { return statKaiwa; }
    public String getSkillNameJa() { return skillNameJa; }
    public String getSkillDescVi() { return skillDescVi; }
    public String getAccentColor() { return accentColor; }
    public Instant getAcquiredAt() { return acquiredAt; }

    public Map<String, Object> toMap(boolean equipped) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("cardKey", cardKey);
        m.put("characterName", characterName);
        m.put("characterNameJa", characterNameJa == null ? "" : characterNameJa);
        m.put("seriesId", seriesId);
        m.put("seriesTitle", seriesTitle);
        m.put("seriesTitleJa", seriesTitleJa == null ? "" : seriesTitleJa);
        m.put("imageUrl", imageUrl == null ? "" : imageUrl);
        m.put("rarity", rarity);
        m.put("costCoins", costCoins);
        m.put("statVocab", statVocab);
        m.put("statKanji", statKanji);
        m.put("statKaiwa", statKaiwa);
        m.put("power", statVocab + statKanji + statKaiwa);
        m.put("skillNameJa", skillNameJa == null ? "" : skillNameJa);
        m.put("skillDescVi", skillDescVi == null ? "" : skillDescVi);
        m.put("accentColor", accentColor == null ? "#1e3a5f" : accentColor);
        m.put("owned", true);
        m.put("equipped", equipped);
        m.put("acquiredAt", acquiredAt == null ? "" : acquiredAt.toString());
        return m;
    }
}
