package com.example.it_jp_interview_server.study.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "study_room_members",
        uniqueConstraints = @UniqueConstraint(name = "uk_study_room_member", columnNames = {"room_id", "user_id"}),
        indexes = {
                @Index(name = "idx_srm_room_joined", columnList = "room_id,joined_at")
        })
@Setter
@Getter
public class StudyRoomMember {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "room_id", nullable = false)
    private Long roomId;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, length = 80)
    private String displayName;

    @Column(nullable = false)
    private long totalSeconds;

    private Instant joinedAt;

    private Instant lastSeenAt;

    protected StudyRoomMember() {
    }

    public StudyRoomMember(Long roomId, Long userId, String displayName) {
        this.roomId = roomId;
        this.userId = userId;
        this.displayName = displayName;
    }

    public Long getId() {
        return id;
    }

    public Long getRoomId() {
        return roomId;
    }

    public Long getUserId() {
        return userId;
    }

    public String getDisplayName() {
        return displayName;
    }

    public long getTotalSeconds() {
        return totalSeconds;
    }

    public Instant getJoinedAt() {
        return joinedAt;
    }

    public Instant getLastSeenAt() {
        return lastSeenAt;
    }

    public boolean isActive() {
        return joinedAt != null;
    }

    public void join(String name, Instant now) {
        displayName = name;
        if (joinedAt == null) joinedAt = now;
        lastSeenAt = now;
    }

    public void heartbeat(Instant now) {
        if (joinedAt != null) lastSeenAt = now;
    }

    public void leave(Instant now) {
        if (joinedAt != null) {
            totalSeconds += Math.max(0, now.getEpochSecond() - joinedAt.getEpochSecond());
            joinedAt = null;
            lastSeenAt = null;
        }
    }

    public void expire() {
        if (joinedAt != null) {
            Instant end = lastSeenAt == null ? joinedAt : lastSeenAt;
            totalSeconds += Math.max(0, end.getEpochSecond() - joinedAt.getEpochSecond());
            joinedAt = null;
            lastSeenAt = null;
        }
    }

    public long secondsStudied(Instant now) {
        return totalSeconds + (joinedAt == null ? 0 : Math.max(0, now.getEpochSecond() - joinedAt.getEpochSecond()));
    }
}
