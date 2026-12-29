package com.example.it_jp_interview_server.kaiwa.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "user_kaiwa_wallets")
public class UserKaiwaWallet {
    public static final int INITIAL_FREE_COINS = 200;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private Long userId;

    @Column(nullable = false)
    private int coinBalance = INITIAL_FREE_COINS;

    @Column(nullable = false)
    private int totalSpent = 0;

    @Column(nullable = false)
    private Instant updatedAt = Instant.now();

    protected UserKaiwaWallet() {
    }

    public UserKaiwaWallet(Long userId) {
        this.userId = userId;
        this.coinBalance = INITIAL_FREE_COINS;
        this.totalSpent = 0;
        this.updatedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public int getCoinBalance() {
        return coinBalance;
    }

    public int getTotalSpent() {
        return totalSpent;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void addCoins(int amount) {
        if (amount > 0) {
            this.coinBalance += amount;
            this.updatedAt = Instant.now();
        }
    }

    public void spendCoins(int amount) {
        if (amount > 0) {
            this.coinBalance = Math.max(0, this.coinBalance - amount);
            this.totalSpent += amount;
            this.updatedAt = Instant.now();
        }
    }
}
