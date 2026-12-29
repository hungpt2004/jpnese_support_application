package com.example.it_jp_interview_server.study.persistence;

import com.example.it_jp_interview_server.study.domain.StudyRoom;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StudyRoomRepository extends JpaRepository<StudyRoom, Long> {
    List<StudyRoom> findTop100ByOrderByCreatedAtDesc();
}
