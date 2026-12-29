package com.example.it_jp_interview_server.career.persistence;

import com.example.it_jp_interview_server.career.domain.NippoReport;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NippoReportRepository extends JpaRepository<NippoReport, Long> {
    Optional<NippoReport> findByUserIdAndReportDate(Long userId, LocalDate reportDate);

    List<NippoReport> findAllByUserIdAndReportDateBetweenOrderByReportDateAsc(
            Long userId,
            LocalDate start,
            LocalDate end
    );
}
