package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.StudyRoom;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface StudyRoomRepository extends JpaRepository<StudyRoom, Long> {
    List<StudyRoom> findTop100ByOrderByCreatedAtDesc();
}
