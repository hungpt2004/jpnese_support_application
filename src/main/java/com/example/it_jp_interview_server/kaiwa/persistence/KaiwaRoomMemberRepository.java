package com.example.it_jp_interview_server.kaiwa.persistence;

import com.example.it_jp_interview_server.kaiwa.domain.KaiwaRoomMember;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KaiwaRoomMemberRepository extends JpaRepository<KaiwaRoomMember, Long> {
    List<KaiwaRoomMember> findAllByRoomId(Long roomId);

    List<KaiwaRoomMember> findAllByRoomIdAndStatus(Long roomId, String status);

    Optional<KaiwaRoomMember> findByRoomIdAndUserId(Long roomId, Long userId);

    void deleteAllByRoomId(Long roomId);
}
