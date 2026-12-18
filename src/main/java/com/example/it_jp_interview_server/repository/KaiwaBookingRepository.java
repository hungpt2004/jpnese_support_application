package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.KaiwaBooking;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface KaiwaBookingRepository extends JpaRepository<KaiwaBooking, Long> {
    List<KaiwaBooking> findTop20ByUserIdOrderByCreatedAtDesc(Long userId);
}
