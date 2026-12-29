package com.example.it_jp_interview_server.community.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;

@Entity
@Table(name = "community_saved_posts", uniqueConstraints =
        @UniqueConstraint(name = "uk_community_saved_post", columnNames = {"user_id", "post_id"}))
@Getter
public class CommunitySavedPost {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "post_id", nullable = false)
    private Long postId;

    @Column(nullable = false)
    private Instant createdAt;

    protected CommunitySavedPost() {
    }

    public CommunitySavedPost(Long userId, Long postId, Instant now) {
        this.userId = userId;
        this.postId = postId;
        this.createdAt = now;
    }
}
