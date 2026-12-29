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
@Table(name = "reward_redemptions", indexes = {
        @Index(name = "idx_reward_redemp_user_code", columnList = "user_id,reward_code"),
        @Index(name = "idx_reward_redemp_user_time", columnList = "user_id,redeemed_at")
})
public class RewardRedemption {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Column(nullable = false, length = 60)
    private String rewardCode;

    @Column(nullable = false, length = 120)
    private String rewardName;

    @Column(nullable = false)
    private int pointsSpent;

    @Column(nullable = false, length = 40)
    private String voucherCode;

    @Column(nullable = false)
    private Instant redeemedAt = Instant.now();

    protected RewardRedemption() {
    }

    public RewardRedemption(Long userId, String rewardCode, String rewardName, int pointsSpent, String voucherCode) {
        this.userId = userId;
        this.rewardCode = rewardCode;
        this.rewardName = rewardName;
        this.pointsSpent = pointsSpent;
        this.voucherCode = voucherCode;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public String getRewardCode() {
        return rewardCode;
    }

    public String getRewardName() {
        return rewardName;
    }

    public int getPointsSpent() {
        return pointsSpent;
    }

    public String getVoucherCode() {
        return voucherCode;
    }

    public Instant getRedeemedAt() {
        return redeemedAt;
    }
}
