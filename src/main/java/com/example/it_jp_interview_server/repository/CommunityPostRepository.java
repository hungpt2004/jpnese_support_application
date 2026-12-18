package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.CommunityPost;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CommunityPostRepository extends JpaRepository<CommunityPost, Long> {
    List<CommunityPost> findTop100ByOrderByCreatedAtDesc();
}
