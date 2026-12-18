package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.KaiwaRoomMember;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface KaiwaRoomMemberRepository extends JpaRepository<KaiwaRoomMember, Long> {
    List<KaiwaRoomMember> findAllByRoomId(Long roomId);

    List<KaiwaRoomMember> findAllByRoomIdAndStatus(Long roomId, String status);

    Optional<KaiwaRoomMember> findByRoomIdAndUserId(Long roomId, Long userId);

    void deleteAllByRoomId(Long roomId);
}
