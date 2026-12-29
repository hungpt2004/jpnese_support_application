package com.example.it_jp_interview_server.kaiwa.persistence;

import com.example.it_jp_interview_server.kaiwa.domain.KaiwaBooking;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KaiwaBookingRepository extends JpaRepository<KaiwaBooking, Long> {
    List<KaiwaBooking> findTop20ByUserIdOrderByCreatedAtDesc(Long userId);
}
