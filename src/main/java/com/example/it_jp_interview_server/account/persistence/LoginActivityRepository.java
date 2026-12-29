package com.example.it_jp_interview_server.account.persistence;

import com.example.it_jp_interview_server.account.domain.LoginActivity;

import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LoginActivityRepository extends JpaRepository<LoginActivity, Long> {
    boolean existsByUserIdAndActivityDate(Long userId, LocalDate activityDate);

    List<LoginActivity> findAllByUserIdOrderByActivityDateAsc(Long userId);

    List<LoginActivity> findAllByActivityDateGreaterThanEqualOrderByUserIdAscActivityDateAsc(LocalDate sinceDate);
}
