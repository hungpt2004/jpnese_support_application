package com.example.it_jp_interview_server.community.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "community_posts", indexes = {
        @Index(name = "idx_cpost_created", columnList = "created_at"),
        @Index(name = "idx_cpost_author", columnList = "author_id")
})
@Getter
@Setter
public class CommunityPost {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "author_id", nullable = false)
    private Long authorId;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String body;

    @Column(length = 2048)
    private String linkUrl;

    @Column(length = 2048)
    private String mediaUrl;

    @Column(length = 20)
    private String mediaType;

    @Column(length = 120)
    private String mediaName;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    protected CommunityPost() {
    }

    public CommunityPost(Long authorId, String title, String body, String linkUrl,
                         String mediaUrl, String mediaType, String mediaName, Instant now) {
        this.authorId = authorId;
        this.title = title;
        this.body = body;
        this.linkUrl = linkUrl;
        this.mediaUrl = mediaUrl;
        this.mediaType = mediaType;
        this.mediaName = mediaName;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void update(String title, String body, String linkUrl, String mediaUrl,
                       String mediaType, String mediaName, Instant now) {
        this.title = title;
        this.body = body;
        this.linkUrl = linkUrl;
        this.mediaUrl = mediaUrl;
        this.mediaType = mediaType;
        this.mediaName = mediaName;
        this.updatedAt = now;
    }
}
