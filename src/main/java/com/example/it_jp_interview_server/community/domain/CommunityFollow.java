package com.example.it_jp_interview_server.community.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;

@Entity
@Table(name = "community_follows", uniqueConstraints =
        @UniqueConstraint(name = "uk_community_follow", columnNames = {"follower_id", "followed_id"}))
@Getter
public class CommunityFollow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "follower_id", nullable = false)
    private Long followerId;

    @Column(name = "followed_id", nullable = false)
    private Long followedId;

    @Column(nullable = false)
    private Instant createdAt;

    protected CommunityFollow() {
    }

    public CommunityFollow(Long followerId, Long followedId, Instant now) {
        this.followerId = followerId;
        this.followedId = followedId;
        this.createdAt = now;
    }
}
