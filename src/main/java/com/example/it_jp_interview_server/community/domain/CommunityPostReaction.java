package com.example.it_jp_interview_server.community.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;

@Entity
@Table(name = "community_post_reactions",
        uniqueConstraints = @UniqueConstraint(name = "uk_community_post_reaction", columnNames = {"post_id", "user_id"}),
        indexes = {
                @Index(name = "idx_cpreaction_user", columnList = "user_id"),
                @Index(name = "idx_cpreaction_post_type", columnList = "post_id,reaction_type")
        })
@Getter
public class CommunityPostReaction {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "post_id", nullable = false)
    private Long postId;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "reaction_type", nullable = false, length = 10)
    private String reactionType;

    @Column(nullable = false)
    private Instant createdAt;

    protected CommunityPostReaction() {
    }

    public CommunityPostReaction(Long postId, Long userId, String reactionType, Instant now) {
        this.postId = postId;
        this.userId = userId;
        this.reactionType = reactionType;
        this.createdAt = now;
    }

    public void changeTo(String reactionType) {
        this.reactionType = reactionType;
        this.createdAt = Instant.now();
    }
}
