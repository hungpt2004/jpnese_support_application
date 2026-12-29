package com.example.it_jp_interview_server.kaiwa.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "kaiwa_rooms", indexes = {
        @Index(name = "idx_kaiwa_room_active_created", columnList = "active,created_at")
})
public class KaiwaRoom {
    public static final String TYPE_GROUP = "GROUP";
    public static final String TYPE_RANDOM = "RANDOM";
    public static final String TYPE_CELEBRITY = "CELEBRITY";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 16)
    private String roomCode;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(nullable = false, length = 180)
    private String topic;

    @Column(nullable = false, length = 12)
    private String jlptLevel = "N3";

    @Column(nullable = false, length = 20)
    private String roomType = TYPE_GROUP;

    @Column(nullable = false, length = 12)
    private String callMode = "VIDEO";

    @Column(nullable = false)
    private Long hostUserId;

    @Column(nullable = false, length = 80)
    private String hostName;

    @Column(nullable = false)
    private int maxParticipants = 6;

    @Column(nullable = false)
    private boolean requiresApproval = true;

    @Column(length = 40)
    private String celebrityCode;

    @Column(nullable = false)
    private boolean active = true;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    protected KaiwaRoom() {
    }

    public KaiwaRoom(
            String roomCode,
            String title,
            String topic,
            String jlptLevel,
            String roomType,
            String callMode,
            Long hostUserId,
            String hostName,
            int maxParticipants,
            boolean requiresApproval,
            String celebrityCode
    ) {
        this.roomCode = roomCode;
        this.title = title;
        this.topic = topic;
        this.jlptLevel = jlptLevel;
        this.roomType = roomType;
        this.callMode = callMode;
        this.hostUserId = hostUserId;
        this.hostName = hostName;
        this.maxParticipants = maxParticipants;
        this.requiresApproval = requiresApproval;
        this.celebrityCode = celebrityCode;
        this.active = true;
        this.createdAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public String getRoomCode() {
        return roomCode;
    }

    public String getTitle() {
        return title;
    }

    public String getTopic() {
        return topic;
    }

    public void setTopic(String topic) {
        this.topic = topic;
    }

    public String getJlptLevel() {
        return jlptLevel;
    }

    public String getRoomType() {
        return roomType;
    }

    public String getCallMode() {
        return callMode;
    }

    public Long getHostUserId() {
        return hostUserId;
    }

    public void setHostUserId(Long hostUserId) {
        this.hostUserId = hostUserId;
    }

    public String getHostName() {
        return hostName;
    }

    public void setHostName(String hostName) {
        this.hostName = hostName;
    }

    public int getMaxParticipants() {
        return maxParticipants;
    }

    public boolean isRequiresApproval() {
        return requiresApproval;
    }

    public String getCelebrityCode() {
        return celebrityCode;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
