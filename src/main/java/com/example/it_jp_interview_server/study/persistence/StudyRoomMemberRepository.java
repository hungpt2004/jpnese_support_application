package com.example.it_jp_interview_server.study.persistence;

import com.example.it_jp_interview_server.study.domain.StudyRoomMember;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StudyRoomMemberRepository extends JpaRepository<StudyRoomMember, Long> {
    List<StudyRoomMember> findAllByRoomId(Long roomId);

    Optional<StudyRoomMember> findByRoomIdAndUserId(Long roomId, Long userId);

    void deleteAllByRoomId(Long roomId);
}
