package com.example.it_jp_interview_server.account.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "app_users", indexes = {
        @Index(name = "idx_app_users_google_sub", columnList = "google_sub")
})
public class AppUser {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 190)
    private String email;

    @Column(nullable = false, length = 80)
    private String displayName;

    @Column(nullable = false, length = 100)
    private String passwordHash;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    @Column(length = 1024)
    private String avatarUrl;

    @Column(length = 30)
    private String authProvider;

    @Column(length = 128)
    private String googleSub;

    @Column(length = 150)
    private String nippoCompanyName;

    @Column(length = 100)
    private String nippoJapaneseName;

    @Column(length = 60)
    private String nippoStudentCode;

    @Column(length = 60)
    private String nippoTeacherId;

    protected AppUser() {
    }

    public AppUser(String email, String displayName, String passwordHash) {
        this.email = email;
        this.displayName = displayName;
        this.passwordHash = passwordHash;
    }

    public Long getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public String getAvatarUrl() {
        return avatarUrl;
    }

    public void setAvatarUrl(String avatarUrl) {
        this.avatarUrl = avatarUrl;
    }

    public String getAuthProvider() {
        return authProvider;
    }

    public void setAuthProvider(String authProvider) {
        this.authProvider = authProvider;
    }

    public String getGoogleSub() {
        return googleSub;
    }

    public void setGoogleSub(String googleSub) {
        this.googleSub = googleSub;
    }

    public String getNippoCompanyName() {
        return nippoCompanyName;
    }

    public void setNippoCompanyName(String nippoCompanyName) {
        this.nippoCompanyName = nippoCompanyName;
    }

    public String getNippoJapaneseName() {
        return nippoJapaneseName;
    }

    public void setNippoJapaneseName(String nippoJapaneseName) {
        this.nippoJapaneseName = nippoJapaneseName;
    }

    public String getNippoStudentCode() {
        return nippoStudentCode;
    }

    public void setNippoStudentCode(String nippoStudentCode) {
        this.nippoStudentCode = nippoStudentCode;
    }

    public String getNippoTeacherId() {
        return nippoTeacherId;
    }

    public void setNippoTeacherId(String nippoTeacherId) {
        this.nippoTeacherId = nippoTeacherId;
    }
}
