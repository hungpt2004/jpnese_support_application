package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.StudyRoomMember;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface StudyRoomMemberRepository extends JpaRepository<StudyRoomMember, Long> {
    List<StudyRoomMember> findAllByRoomId(Long roomId);

    Optional<StudyRoomMember> findByRoomIdAndUserId(Long roomId, Long userId);

    void deleteAllByRoomId(Long roomId);
}
