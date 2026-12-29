package com.example.it_jp_interview_server.community.persistence;

import com.example.it_jp_interview_server.community.domain.CommunityPost;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CommunityPostRepository extends JpaRepository<CommunityPost, Long> {
    List<CommunityPost> findTop100ByOrderByCreatedAtDesc();
}
