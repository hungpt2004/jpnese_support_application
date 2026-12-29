package com.example.it_jp_interview_server.kaiwa.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "kaiwa_bookings")
public class KaiwaBooking {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Column(nullable = false, length = 40)
    private String celebrityCode;

    @Column(nullable = false, length = 100)
    private String celebrityName;

    @Column(nullable = false)
    private int durationMinutes;

    @Column(nullable = false)
    private int feeCoins;

    @Column(nullable = false, length = 200)
    private String topic;

    private Long roomId;

    @Column(nullable = false, length = 20)
    private String status = "ACTIVE";

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    protected KaiwaBooking() {
    }

    public KaiwaBooking(Long userId, String celebrityCode, String celebrityName, int durationMinutes, int feeCoins, String topic, Long roomId) {
        this.userId = userId;
        this.celebrityCode = celebrityCode;
        this.celebrityName = celebrityName;
        this.durationMinutes = durationMinutes;
        this.feeCoins = feeCoins;
        this.topic = topic;
        this.roomId = roomId;
        this.status = "ACTIVE";
        this.createdAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public String getCelebrityCode() {
        return celebrityCode;
    }

    public String getCelebrityName() {
        return celebrityName;
    }

    public int getDurationMinutes() {
        return durationMinutes;
    }

    public int getFeeCoins() {
        return feeCoins;
    }

    public String getTopic() {
        return topic;
    }

    public Long getRoomId() {
        return roomId;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
