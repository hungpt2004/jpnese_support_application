package com.example.it_jp_interview_server.analytics.persistence;

import com.example.it_jp_interview_server.analytics.domain.SiteAnalyticsEvent;

import org.springframework.data.jpa.repository.JpaRepository;

public interface SiteAnalyticsEventRepository extends JpaRepository<SiteAnalyticsEvent, Long> {
}
