package com.example.it_jp_interview_server.account.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.time.LocalDate;
import lombok.Getter;

@Entity
@Table(name = "login_activities", uniqueConstraints =
@UniqueConstraint(name = "uk_login_activity_user_date", columnNames = {"user_id", "activity_date"}))
@Getter
public class LoginActivity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "activity_date", nullable = false)
    private LocalDate activityDate;

    @Column(nullable = false)
    private Instant recordedAt;

    protected LoginActivity() {
    }

    public LoginActivity(Long userId, LocalDate activityDate, Instant recordedAt) {
        this.userId = userId;
        this.activityDate = activityDate;
        this.recordedAt = recordedAt;
    }

}
