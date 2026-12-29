package com.example.it_jp_interview_server.career.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(
        name = "nippo_reports",
        uniqueConstraints = @UniqueConstraint(name = "uk_nippo_user_date", columnNames = {"user_id", "report_date"})
)
public class NippoReport {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "report_date", nullable = false)
    private LocalDate reportDate;

    @Column(length = 100)
    private String reporterName = "";

    @Column(length = 150)
    private String projectName = "";

    @Column(length = 60)
    private String workLocation = "リモート";

    @Column(length = 40)
    private String templateStyle = "engineer-team";

    @Column(length = 150)
    private String companyName = "";

    @Column(length = 60)
    private String studentCode = "";

    @Column(length = 60)
    private String teacherId = "";

    @Column
    private Boolean hasNextDayPlan = Boolean.TRUE;

    @Lob
    @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String tasksJson = "[]";

    @Column(length = 2000)
    private String nextDayPlan = "";

    @Column(length = 2000)
    private String issuesAndThoughts = "";

    @Lob
    @Column(columnDefinition = "LONGTEXT")
    private String generatedNippo = "";

    @Lob
    @Column(columnDefinition = "LONGTEXT")
    private String generatedTranslation = "";

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    @Column(nullable = false)
    private Instant updatedAt = Instant.now();

    protected NippoReport() {
    }

    public NippoReport(Long userId, LocalDate reportDate) {
        this.userId = userId;
        this.reportDate = reportDate;
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public LocalDate getReportDate() {
        return reportDate;
    }

    public String getReporterName() {
        return reporterName;
    }

    public String getProjectName() {
        return projectName;
    }

    public String getWorkLocation() {
        return workLocation;
    }

    public String getTemplateStyle() {
        return templateStyle == null || templateStyle.isBlank() ? "engineer-team" : templateStyle;
    }

    public String getCompanyName() {
        return companyName == null ? "" : companyName;
    }

    public String getStudentCode() {
        return studentCode == null ? "" : studentCode;
    }

    public String getTeacherId() {
        return teacherId == null ? "" : teacherId;
    }

    public boolean isHasNextDayPlan() {
        return !Boolean.FALSE.equals(hasNextDayPlan);
    }

    public void setHasNextDayPlan(Boolean hasNextDayPlan) {
        this.hasNextDayPlan = hasNextDayPlan == null ? Boolean.TRUE : hasNextDayPlan;
    }

    public String getTasksJson() {
        return tasksJson;
    }

    public String getNextDayPlan() {
        return nextDayPlan;
    }

    public String getIssuesAndThoughts() {
        return issuesAndThoughts;
    }

    public String getGeneratedNippo() {
        return generatedNippo;
    }

    public String getGeneratedTranslation() {
        return generatedTranslation;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void updateDetails(
            String reporterName,
            String projectName,
            String workLocation,
            String templateStyle,
            String tasksJson,
            String nextDayPlan,
            String issuesAndThoughts
    ) {
        this.reporterName = reporterName;
        this.projectName = projectName;
        this.workLocation = workLocation;
        this.templateStyle = templateStyle;
        this.tasksJson = tasksJson;
        this.nextDayPlan = nextDayPlan;
        this.issuesAndThoughts = issuesAndThoughts;
        this.updatedAt = Instant.now();
    }

    public void updateProfileDetails(String companyName, String studentCode, String teacherId) {
        this.companyName = companyName == null ? "" : companyName;
        this.studentCode = studentCode == null ? "" : studentCode;
        this.teacherId = teacherId == null ? "" : teacherId;
        this.updatedAt = Instant.now();
    }

    public void applyGeneratedNippo(String nippo, String translation) {
        this.generatedNippo = nippo;
        this.generatedTranslation = translation;
        this.updatedAt = Instant.now();
    }
}
