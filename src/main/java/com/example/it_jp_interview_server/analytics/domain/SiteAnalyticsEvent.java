package com.example.it_jp_interview_server.analytics.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "site_analytics_events", indexes = {
        @Index(name = "idx_sae_date_type", columnList = "event_date,event_type"),
        @Index(name = "idx_sae_user_date", columnList = "user_id,event_date"),
        @Index(name = "idx_sae_session", columnList = "session_id")
})
public class SiteAnalyticsEvent {
    public static final String TYPE_VISIT = "VISIT";
    public static final String TYPE_PAGE_VIEW = "PAGE_VIEW";
    public static final String TYPE_STUDY_DURATION = "STUDY_DURATION";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "visitor_id", nullable = false, length = 64)
    private String visitorId;

    @Column(name = "session_id", nullable = false, length = 64)
    private String sessionId;

    @Column(name = "user_id")
    private Long userId;

    @Column(name = "event_type", nullable = false, length = 24)
    private String eventType;

    @Column(name = "page_path", nullable = false, length = 80)
    private String pagePath;

    @Column(name = "duration_seconds", nullable = false)
    private int durationSeconds = 0;

    @Column(name = "device_type", nullable = false, length = 16)
    private String deviceType = "desktop";

    @Column(name = "event_date", nullable = false)
    private LocalDate eventDate;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected SiteAnalyticsEvent() {
    }

    public SiteAnalyticsEvent(
            String visitorId,
            String sessionId,
            Long userId,
            String eventType,
            String pagePath,
            int durationSeconds,
            String deviceType,
            LocalDate eventDate,
            Instant createdAt
    ) {
        this.visitorId = visitorId;
        this.sessionId = sessionId;
        this.userId = userId;
        this.eventType = eventType;
        this.pagePath = pagePath;
        this.durationSeconds = Math.max(0, Math.min(300, durationSeconds));
        this.deviceType = deviceType;
        this.eventDate = eventDate;
        this.createdAt = createdAt == null ? Instant.now() : createdAt;
    }

    public Long getId() {
        return id;
    }

    public String getVisitorId() {
        return visitorId;
    }

    public String getSessionId() {
        return sessionId;
    }

    public Long getUserId() {
        return userId;
    }

    public String getEventType() {
        return eventType;
    }

    public String getPagePath() {
        return pagePath;
    }

    public int getDurationSeconds() {
        return durationSeconds;
    }

    public String getDeviceType() {
        return deviceType;
    }

    public LocalDate getEventDate() {
        return eventDate;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
