package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.CommunitySavedPost;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CommunitySavedPostRepository extends JpaRepository<CommunitySavedPost, Long> {
    Optional<CommunitySavedPost> findByUserIdAndPostId(Long userId, Long postId);
    List<CommunitySavedPost> findAllByUserId(Long userId);
    void deleteAllByPostId(Long postId);
}
