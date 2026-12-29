package com.example.it_jp_interview_server.gamification.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "user_reward_wallets", indexes = {
        @Index(name = "idx_wallet_total_earned", columnList = "total_points_earned")
})
public class UserRewardWallet {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private Long userId;

    @Column(nullable = false)
    private int pointsBalance = 0;

    @Column(nullable = false)
    private int totalPointsEarned = 0;

    @Column(nullable = false)
    private int totalCorrectAnswers = 0;

    @Column(length = 60)
    private String equippedBadge;

    @Column(length = 200)
    private String favoriteAnimeSeries;

    private Long equippedCardId;

    @Column(nullable = false)
    private Instant updatedAt = Instant.now();

    protected UserRewardWallet() {
    }

    public UserRewardWallet(Long userId) {
        this.userId = userId;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public int getPointsBalance() {
        return pointsBalance;
    }

    public int getTotalPointsEarned() {
        return totalPointsEarned;
    }

    public int getTotalCorrectAnswers() {
        return totalCorrectAnswers;
    }

    public String getEquippedBadge() {
        return equippedBadge;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void addPoints(int pts, boolean countCorrect) {
        if (pts > 0) {
            this.pointsBalance += pts;
            this.totalPointsEarned += pts;
        }
        if (countCorrect) {
            this.totalCorrectAnswers++;
        }
        this.updatedAt = Instant.now();
    }

    public void spendPoints(int pts) {
        if (pts <= 0 || pts > this.pointsBalance) {
            throw new IllegalArgumentException("Số điểm không đủ.");
        }
        this.pointsBalance -= pts;
        this.updatedAt = Instant.now();
    }

    public void setEquippedBadge(String badge) {
        this.equippedBadge = (badge == null || badge.isBlank()) ? null : badge;
        this.updatedAt = Instant.now();
    }

    public String getFavoriteAnimeSeries() {
        return favoriteAnimeSeries;
    }

    public void setFavoriteAnimeSeries(String favoriteAnimeSeries) {
        this.favoriteAnimeSeries = (favoriteAnimeSeries == null || favoriteAnimeSeries.isBlank()) ? null : favoriteAnimeSeries.trim();
        this.updatedAt = Instant.now();
    }

    public Long getEquippedCardId() {
        return equippedCardId;
    }

    public void setEquippedCardId(Long equippedCardId) {
        this.equippedCardId = equippedCardId;
        this.updatedAt = Instant.now();
    }
}
