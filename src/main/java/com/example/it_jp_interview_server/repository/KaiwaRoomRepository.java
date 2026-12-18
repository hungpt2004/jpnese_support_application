package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.KaiwaRoom;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface KaiwaRoomRepository extends JpaRepository<KaiwaRoom, Long> {
    List<KaiwaRoom> findAllByActiveTrueAndRoomTypeOrderByCreatedAtDesc(String roomType);

    Optional<KaiwaRoom> findByRoomCodeIgnoreCaseAndActiveTrue(String roomCode);
}
