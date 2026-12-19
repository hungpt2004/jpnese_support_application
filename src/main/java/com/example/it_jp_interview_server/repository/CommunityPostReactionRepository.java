package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.CommunityPostReaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface CommunityPostReactionRepository extends JpaRepository<CommunityPostReaction, Long> {
    Optional<CommunityPostReaction> findByPostIdAndUserId(Long postId, Long userId);
    List<CommunityPostReaction> findAllByUserId(Long userId);
    long countByPostIdAndReactionType(Long postId, String reactionType);
    void deleteAllByPostId(Long postId);

    @Query("select r.postId, r.reactionType, count(r) from CommunityPostReaction r " +
            "where r.postId in :postIds group by r.postId, r.reactionType")
    List<Object[]> countGroupedByPostIds(@Param("postIds") Collection<Long> postIds);
}
