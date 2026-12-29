package com.example.it_jp_interview_server.community.persistence;

import com.example.it_jp_interview_server.community.domain.CommunitySavedPost;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CommunitySavedPostRepository extends JpaRepository<CommunitySavedPost, Long> {
    Optional<CommunitySavedPost> findByUserIdAndPostId(Long userId, Long postId);
    List<CommunitySavedPost> findAllByUserId(Long userId);
    void deleteAllByPostId(Long postId);
}
