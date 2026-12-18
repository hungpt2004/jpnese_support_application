package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.CommunityComment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CommunityCommentRepository extends JpaRepository<CommunityComment, Long> {
    List<CommunityComment> findTop100ByPostIdOrderByCreatedAtAsc(Long postId);
    Optional<CommunityComment> findByIdAndAuthorId(Long id, Long authorId);
    long countByPostId(Long postId);
    void deleteAllByPostId(Long postId);
}
