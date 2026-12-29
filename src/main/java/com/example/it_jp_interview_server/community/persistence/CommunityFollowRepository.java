package com.example.it_jp_interview_server.community.persistence;

import com.example.it_jp_interview_server.community.domain.CommunityFollow;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CommunityFollowRepository extends JpaRepository<CommunityFollow, Long> {
    Optional<CommunityFollow> findByFollowerIdAndFollowedId(Long followerId, Long followedId);
    List<CommunityFollow> findAllByFollowerId(Long followerId);
    long countByFollowedId(Long followedId);
}
