package com.example.it_jp_interview_server.community.persistence;

import com.example.it_jp_interview_server.community.domain.CommunityComment;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CommunityCommentRepository extends JpaRepository<CommunityComment, Long> {
    List<CommunityComment> findTop100ByPostIdOrderByCreatedAtAsc(Long postId);
    Optional<CommunityComment> findByIdAndAuthorId(Long id, Long authorId);
    long countByPostId(Long postId);
    void deleteAllByPostId(Long postId);

    @Query("select c.postId, count(c) from CommunityComment c where c.postId in :postIds group by c.postId")
    List<Object[]> countGroupedByPostIds(@Param("postIds") Collection<Long> postIds);
}
