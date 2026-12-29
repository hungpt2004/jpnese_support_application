package com.example.it_jp_interview_server.study.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "study_rooms", indexes = {
        @Index(name = "idx_study_room_created", columnList = "created_at")
})
public class StudyRoom {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(nullable = false)
    private Long createdBy;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    @Column(nullable = false)
    private int goalHours = 100;

    @Column(nullable = false)
    private long timerRemainingSeconds = 25 * 60;

    private Instant timerEndsAt;

    private Long timerDurationSeconds;

    private Double routeProgress = 0.0;

    private Double timerStartProgress = 0.0;

    private Double timerTargetProgress = 0.0;

    @Column(length = 10)
    private String mapCountry = "JP";

    @Column(length = 40)
    private String originStation = "tokyo";

    @Column(length = 40)
    private String destinationStation = "osaka";

    protected StudyRoom() {
    }

    public StudyRoom(String name, Long createdBy, int goalHours) {
        this(name, createdBy, goalHours, "JP", "tokyo", "osaka");
    }

    public StudyRoom(String name, Long createdBy, int goalHours, String mapCountry, String originStation, String destinationStation) {
        this.name = name;
        this.createdBy = createdBy;
        this.goalHours = goalHours;
        this.mapCountry = mapCountry;
        this.originStation = originStation;
        this.destinationStation = destinationStation;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public Long getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public int getGoalHours() {
        return goalHours;
    }

    public long getTimerRemainingSeconds() {
        return timerRemainingSeconds;
    }

    public Instant getTimerEndsAt() {
        return timerEndsAt;
    }

    public Long getTimerDurationSeconds() {
        return timerDurationSeconds;
    }

    public double getRouteProgressValue() {
        return routeProgress == null ? 0.0 : clamp01(routeProgress);
    }

    public double getTimerStartProgressValue() {
        return timerStartProgress == null ? getRouteProgressValue() : clamp01(timerStartProgress);
    }

    public double getTimerTargetProgressValue() {
        return timerTargetProgress == null ? getRouteProgressValue() : clamp01(timerTargetProgress);
    }

    public String getMapCountry() {
        return mapCountry == null || mapCountry.isBlank() ? "JP" : mapCountry;
    }

    public String getOriginStation() {
        return originStation == null || originStation.isBlank()
                ? ("VN".equalsIgnoreCase(getMapCountry()) ? "hanoi" : "tokyo")
                : originStation;
    }

    public String getDestinationStation() {
        return destinationStation == null || destinationStation.isBlank()
                ? ("VN".equalsIgnoreCase(getMapCountry()) ? "saigon" : "osaka")
                : destinationStation;
    }

    public double computeLiveRouteProgress(Instant now) {
        double saved = getRouteProgressValue();
        if (timerEndsAt == null) {
            return saved;
        }
        long duration = timerDurationSeconds != null && timerDurationSeconds > 0
                ? timerDurationSeconds
                : Math.max(1L, timerRemainingSeconds);
        long remainingMs = Math.max(0L, timerEndsAt.toEpochMilli() - now.toEpochMilli());
        double fraction = Math.max(0.0, Math.min(1.0, 1.0 - (remainingMs / (duration * 1000.0))));
        double startP = getTimerStartProgressValue();
        double targetP = timerTargetProgress == null ? Math.min(1.0, startP + 0.2) : clamp01(timerTargetProgress);
        return clamp01(startP + (targetP - startP) * fraction);
    }

    public boolean syncExpiredTimer(Instant now) {
        if (timerEndsAt != null && !now.isBefore(timerEndsAt)) {
            routeProgress = timerTargetProgress != null ? clamp01(timerTargetProgress) : computeLiveRouteProgress(now);
            timerStartProgress = routeProgress;
            timerRemainingSeconds = 0;
            timerEndsAt = null;
            return true;
        }
        return false;
    }

    public void startTimer(long seconds, Instant now) {
        startTimer(seconds, 0.2, false, now);
    }

    public void startTimer(long seconds, double legSpan, boolean resuming, Instant now) {
        syncExpiredTimer(now);
        double currentP = computeLiveRouteProgress(now);
        if (!resuming && currentP >= 0.999) {
            currentP = 0.0;
        }
        if (resuming && timerRemainingSeconds > 0 && timerTargetProgress != null && timerTargetProgress > currentP + 0.001) {
            routeProgress = currentP;
            timerStartProgress = currentP;
        } else {
            double advance = Math.max(0.08, Math.min(1.0, legSpan));
            routeProgress = currentP;
            timerStartProgress = currentP;
            timerTargetProgress = Math.min(1.0, currentP + advance);
        }
        timerDurationSeconds = seconds;
        timerRemainingSeconds = seconds;
        timerEndsAt = now.plusSeconds(seconds);
    }

    public void pauseTimer(Instant now) {
        if (timerEndsAt != null) {
            routeProgress = computeLiveRouteProgress(now);
            timerStartProgress = routeProgress;
            timerRemainingSeconds = Math.max(0, timerEndsAt.getEpochSecond() - now.getEpochSecond());
            timerEndsAt = null;
        }
    }

    private static double clamp01(double value) {
        return Math.max(0.0, Math.min(1.0, value));
    }
}
