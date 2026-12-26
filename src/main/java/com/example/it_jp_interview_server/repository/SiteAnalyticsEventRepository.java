package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.SiteAnalyticsEvent;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SiteAnalyticsEventRepository extends JpaRepository<SiteAnalyticsEvent, Long> {
}
