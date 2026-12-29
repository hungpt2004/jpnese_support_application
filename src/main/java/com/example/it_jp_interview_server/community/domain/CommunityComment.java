package com.example.it_jp_interview_server.community.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "community_comments", indexes = {
        @Index(name = "idx_ccomment_post_created", columnList = "post_id,created_at")
})
@Getter
@Setter
public class CommunityComment {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "post_id", nullable = false)
    private Long postId;

    @Column(name = "author_id", nullable = false)
    private Long authorId;

    @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String content;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    protected CommunityComment() {
    }

    public CommunityComment(Long postId, Long authorId, String content, Instant now) {
        this.postId = postId;
        this.authorId = authorId;
        this.content = content;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void edit(String content, Instant now) {
        this.content = content;
        this.updatedAt = now;
    }
}
