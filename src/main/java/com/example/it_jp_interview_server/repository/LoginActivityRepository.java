package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.LoginActivity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;

public interface LoginActivityRepository extends JpaRepository<LoginActivity, Long> {
    boolean existsByUserIdAndActivityDate(Long userId, LocalDate activityDate);

    List<LoginActivity> findAllByUserIdOrderByActivityDateAsc(Long userId);

    List<LoginActivity> findAllByActivityDateGreaterThanEqualOrderByUserIdAscActivityDateAsc(LocalDate sinceDate);
}
