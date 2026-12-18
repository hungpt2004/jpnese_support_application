package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.NippoReport;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface NippoReportRepository extends JpaRepository<NippoReport, Long> {
    Optional<NippoReport> findByUserIdAndReportDate(Long userId, LocalDate reportDate);

    List<NippoReport> findAllByUserIdAndReportDateBetweenOrderByReportDateAsc(
            Long userId,
            LocalDate start,
            LocalDate end
    );
}
