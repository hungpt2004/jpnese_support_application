package com.example.it_jp_interview_server.kaiwa.persistence;

import com.example.it_jp_interview_server.kaiwa.domain.KaiwaRoom;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KaiwaRoomRepository extends JpaRepository<KaiwaRoom, Long> {
    List<KaiwaRoom> findAllByActiveTrueAndRoomTypeOrderByCreatedAtDesc(String roomType);

    Optional<KaiwaRoom> findByRoomCodeIgnoreCaseAndActiveTrue(String roomCode);
}
