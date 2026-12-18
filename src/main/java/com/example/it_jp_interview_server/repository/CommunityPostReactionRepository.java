package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.CommunityPostReaction;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CommunityPostReactionRepository extends JpaRepository<CommunityPostReaction, Long> {
    Optional<CommunityPostReaction> findByPostIdAndUserId(Long postId, Long userId);
    List<CommunityPostReaction> findAllByUserId(Long userId);
    long countByPostIdAndReactionType(Long postId, String reactionType);
    void deleteAllByPostId(Long postId);
}
