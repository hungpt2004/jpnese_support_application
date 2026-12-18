package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.CommunityFollow;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CommunityFollowRepository extends JpaRepository<CommunityFollow, Long> {
    Optional<CommunityFollow> findByFollowerIdAndFollowedId(Long followerId, Long followedId);
    List<CommunityFollow> findAllByFollowerId(Long followerId);
    long countByFollowedId(Long followedId);
}
