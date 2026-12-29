package com.example.it_jp_interview_server.community.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.community.domain.CommunityComment;
import com.example.it_jp_interview_server.community.domain.CommunityFollow;
import com.example.it_jp_interview_server.community.domain.CommunityPost;
import com.example.it_jp_interview_server.community.domain.CommunityPostReaction;
import com.example.it_jp_interview_server.community.domain.CommunitySavedPost;
import com.example.it_jp_interview_server.community.persistence.CommunityCommentRepository;
import com.example.it_jp_interview_server.community.persistence.CommunityFollowRepository;
import com.example.it_jp_interview_server.community.persistence.CommunityPostReactionRepository;
import com.example.it_jp_interview_server.community.persistence.CommunityPostRepository;
import com.example.it_jp_interview_server.community.persistence.CommunitySavedPostRepository;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import java.net.URI;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CommunityService {
    private static final int MAX_TITLE_LENGTH = 160;
    private static final int MAX_BODY_LENGTH = 12_000;

    private final CommunityPostRepository postRepository;
    private final CommunityCommentRepository commentRepository;
    private final CommunityPostReactionRepository reactionRepository;
    private final CommunityFollowRepository followRepository;
    private final CommunitySavedPostRepository savedPostRepository;
    private final AppUserRepository userRepository;

    public CommunityService(
            CommunityPostRepository postRepository,
            CommunityCommentRepository commentRepository,
            CommunityPostReactionRepository reactionRepository,
            CommunityFollowRepository followRepository,
            CommunitySavedPostRepository savedPostRepository,
            AppUserRepository userRepository) {
        this.postRepository = postRepository;
        this.commentRepository = commentRepository;
        this.reactionRepository = reactionRepository;
        this.followRepository = followRepository;
        this.savedPostRepository = savedPostRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> posts(Long userId, boolean savedOnly) {
        List<CommunityPost> posts = postRepository.findTop100ByOrderByCreatedAtDesc();
        Set<Long> savedIds = savedPostRepository.findAllByUserId(userId).stream()
                .map(CommunitySavedPost::getPostId).collect(Collectors.toSet());
        if (savedOnly) posts = posts.stream().filter(post -> savedIds.contains(post.getId())).toList();
        if (posts.isEmpty()) return List.of();

        Set<Long> directFollowedAuthors = followRepository.findAllByFollowerId(userId).stream()
                .map(CommunityFollow::getFollowedId).collect(Collectors.toSet());
        Set<Long> prioritizedAuthors = new HashSet<>(directFollowedAuthors);
        List<CommunityPostReaction> userReactions = reactionRepository.findAllByUserId(userId);
        Map<Long, String> reactionByPost = userReactions.stream().collect(Collectors.toMap(
                CommunityPostReaction::getPostId, CommunityPostReaction::getReactionType, (a, b) -> b));
        Set<Long> likedPostIds = userReactions.stream()
                .filter(reaction -> "LIKE".equals(reaction.getReactionType()))
                .map(CommunityPostReaction::getPostId).collect(Collectors.toSet());
        if (!likedPostIds.isEmpty()) {
            postRepository.findAllById(likedPostIds).stream()
                    .map(CommunityPost::getAuthorId)
                    .forEach(prioritizedAuthors::add);
        }

        posts = posts.stream()
                .sorted(Comparator.comparing((CommunityPost post) -> prioritizedAuthors.contains(post.getAuthorId())).reversed()
                        .thenComparing(CommunityPost::getCreatedAt, Comparator.reverseOrder()))
                .toList();

        List<Long> postIds = posts.stream().map(CommunityPost::getId).toList();
        Map<Long, Long> likeCounts = new HashMap<>();
        Map<Long, Long> dislikeCounts = new HashMap<>();
        for (Object[] row : reactionRepository.countGroupedByPostIds(postIds)) {
            Long postId = ((Number) row[0]).longValue();
            String type = String.valueOf(row[1]);
            long count = ((Number) row[2]).longValue();
            if ("LIKE".equals(type)) likeCounts.put(postId, count);
            else if ("DISLIKE".equals(type)) dislikeCounts.put(postId, count);
        }
        Map<Long, Long> commentCounts = new HashMap<>();
        for (Object[] row : commentRepository.countGroupedByPostIds(postIds)) {
            commentCounts.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
        }

        Map<Long, String> authors = authorNames(posts);
        return posts.stream().map(post -> postViewBatched(
                post, userId, authors, savedIds, reactionByPost, directFollowedAuthors,
                likeCounts.getOrDefault(post.getId(), 0L),
                dislikeCounts.getOrDefault(post.getId(), 0L),
                commentCounts.getOrDefault(post.getId(), 0L)
        )).toList();
    }

    @Transactional
    public Map<String, Object> createPost(Long userId, Map<String, ?> input) {
        PostData data = validatePost(input);
        CommunityPost post = postRepository.save(new CommunityPost(userId, data.title(), data.body(), data.linkUrl(),
                data.mediaUrl(), data.mediaType(), data.mediaName(), Instant.now()));
        return postView(post, userId, Map.of(userId, displayName(userId)), Set.of(), Map.of());
    }

    @Transactional
    public Map<String, Object> updatePost(Long userId, Long postId, Map<String, ?> input) {
        CommunityPost post = ownedPost(userId, postId);
        PostData data = validatePost(input);
        post.update(data.title(), data.body(), data.linkUrl(), data.mediaUrl(),
                data.mediaType(), data.mediaName(), Instant.now());
        return postView(post, userId, Map.of(userId, displayName(userId)),
                savedIds(userId), reactionsByPost(userId));
    }

    @Transactional
    public void deletePost(Long userId, Long postId) {
        ownedPost(userId, postId);
        commentRepository.deleteAllByPostId(postId);
        reactionRepository.deleteAllByPostId(postId);
        savedPostRepository.deleteAllByPostId(postId);
        postRepository.deleteById(postId);
    }

    @Transactional
    public Map<String, Object> toggleReaction(Long userId, Long postId, String reaction) {
        CommunityPost post = findPost(postId);
        String normalized = reaction == null ? "" : reaction.trim().toUpperCase(Locale.ROOT);
        if (!Set.of("LIKE", "DISLIKE").contains(normalized)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chỉ hỗ trợ thích hoặc không thích bài viết.");
        }
        Optional<CommunityPostReaction> current = reactionRepository.findByPostIdAndUserId(postId, userId);
        if (current.isPresent() && current.get().getReactionType().equals(normalized)) {
            reactionRepository.delete(current.get());
        } else if (current.isPresent()) {
            current.get().changeTo(normalized);
        } else {
            reactionRepository.save(new CommunityPostReaction(postId, userId, normalized, Instant.now()));
        }
        return postView(post, userId, Map.of(post.getAuthorId(), displayName(post.getAuthorId())),
                savedIds(userId), reactionsByPost(userId));
    }

    @Transactional
    public Map<String, Object> toggleSaved(Long userId, Long postId) {
        findPost(postId);
        Optional<CommunitySavedPost> saved = savedPostRepository.findByUserIdAndPostId(userId, postId);
        if (saved.isPresent()) savedPostRepository.delete(saved.get());
        else savedPostRepository.save(new CommunitySavedPost(userId, postId, Instant.now()));
        return Map.of("saved", saved.isEmpty());
    }

    @Transactional
    public Map<String, Object> toggleFollow(Long userId, Long followedId) {
        if (userId.equals(followedId)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Bạn không thể theo dõi chính mình.");
        }
        if (userRepository.findById(followedId).isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy người dùng.");
        }
        Optional<CommunityFollow> follow = followRepository.findByFollowerIdAndFollowedId(userId, followedId);
        if (follow.isPresent()) followRepository.delete(follow.get());
        else followRepository.save(new CommunityFollow(userId, followedId, Instant.now()));
        return Map.of("following", follow.isEmpty(), "followerCount", followRepository.countByFollowedId(followedId));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> comments(Long userId, Long postId) {
        findPost(postId);
        List<CommunityComment> comments = commentRepository.findTop100ByPostIdOrderByCreatedAtAsc(postId);
        Map<Long, String> authors = userRepository.findAllById(comments.stream().map(CommunityComment::getAuthorId).distinct().toList())
                .stream().collect(Collectors.toMap(AppUser::getId, AppUser::getDisplayName));
        return comments.stream().map(comment -> commentView(comment, userId, authors)).toList();
    }

    @Transactional
    public Map<String, Object> addComment(Long userId, Long postId, String rawContent) {
        findPost(postId);
        String content = rawContent == null ? "" : rawContent.trim();
        if (content.isBlank() || content.length() > 4000) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Bình luận phải có nội dung và không quá 4.000 ký tự.");
        }
        CommunityComment comment = commentRepository.save(new CommunityComment(postId, userId, content, Instant.now()));
        return commentView(comment, userId, Map.of(userId, displayName(userId)));
    }

    @Transactional
    public Map<String, Object> editComment(Long userId, Long commentId, String rawContent) {
        CommunityComment comment = commentRepository.findByIdAndAuthorId(commentId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bình luận của bạn."));
        String content = rawContent == null ? "" : rawContent.trim();
        if (content.isBlank() || content.length() > 4000) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Bình luận phải có nội dung và không quá 4.000 ký tự.");
        }
        comment.edit(content, Instant.now());
        return commentView(comment, userId, Map.of(userId, displayName(userId)));
    }

    @Transactional
    public void deleteComment(Long userId, Long commentId) {
        CommunityComment comment = commentRepository.findByIdAndAuthorId(commentId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bình luận của bạn."));
        commentRepository.delete(comment);
    }

    private PostData validatePost(Map<String, ?> input) {
        String title = stringValue(input, "title").trim();
        String body = stringValue(input, "body").trim();
        String linkUrl = normalizeLink(stringValue(input, "linkUrl"));
        String mediaUrl = stringValue(input, "mediaUrl").trim();
        String mediaType = stringValue(input, "mediaType").trim().toLowerCase(Locale.ROOT);
        String mediaName = stringValue(input, "mediaName").trim();
        if (title.isBlank() || title.length() > MAX_TITLE_LENGTH) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tiêu đề bài viết bắt buộc và tối đa 160 ký tự.");
        }
        if (body.length() > MAX_BODY_LENGTH) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Nội dung bài viết không được vượt quá 12.000 ký tự.");
        }
        if (body.isBlank() && linkUrl.isBlank() && mediaUrl.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Bài viết cần có nội dung, liên kết hoặc tệp đính kèm.");
        }
        if (!mediaUrl.isBlank()) {
            validateCloudinaryUrl(mediaUrl);
            if (!Set.of("image", "video", "file").contains(mediaType)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Loại tệp đính kèm không hợp lệ.");
            }
            if (mediaName.length() > 120) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Tên tệp không được vượt quá 120 ký tự.");
            }
        } else {
            mediaType = "";
            mediaName = "";
        }
        return new PostData(title, body, linkUrl, mediaUrl, mediaType, mediaName);
    }

    private String normalizeLink(String value) {
        String url = value == null ? "" : value.trim();
        if (url.isBlank()) return "";
        if (url.length() > 2048) throw new ApiException(HttpStatus.BAD_REQUEST, "Liên kết quá dài.");
        try {
            URI uri = URI.create(url);
            if (!Set.of("http", "https").contains(uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT))
                    || uri.getHost() == null || uri.getUserInfo() != null) {
                throw new IllegalArgumentException();
            }
            return uri.toASCIIString();
        } catch (IllegalArgumentException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Liên kết phải là URL http hoặc https hợp lệ.");
        }
    }

    private void validateCloudinaryUrl(String value) {
        try {
            URI uri = URI.create(value);
            String host = uri.getHost();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null
                    || !host.equalsIgnoreCase("res.cloudinary.com") || uri.getUserInfo() != null) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tệp đính kèm phải được tải lên Cloudinary.");
        }
    }

    private CommunityPost findPost(Long id) {
        return postRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài viết."));
    }

    private CommunityPost ownedPost(Long userId, Long postId) {
        CommunityPost post = findPost(postId);
        if (!post.getAuthorId().equals(userId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Bạn chỉ có thể chỉnh sửa bài viết của mình.");
        }
        return post;
    }

    private Map<Long, String> authorNames(List<CommunityPost> posts) {
        return userRepository.findAllById(posts.stream().map(CommunityPost::getAuthorId).distinct().toList())
                .stream().collect(Collectors.toMap(AppUser::getId, AppUser::getDisplayName));
    }

    private Map<String, Object> postView(CommunityPost post, Long userId, Map<Long, String> authors,
                                         Set<Long> savedIds, Map<Long, String> reactions) {
        boolean following = followRepository.findByFollowerIdAndFollowedId(userId, post.getAuthorId()).isPresent();
        return postViewBatched(
                post, userId, authors, savedIds, reactions,
                following ? Set.of(post.getAuthorId()) : Set.of(),
                reactionRepository.countByPostIdAndReactionType(post.getId(), "LIKE"),
                reactionRepository.countByPostIdAndReactionType(post.getId(), "DISLIKE"),
                commentRepository.countByPostId(post.getId())
        );
    }

    private Map<String, Object> postViewBatched(CommunityPost post, Long userId, Map<Long, String> authors,
                                                Set<Long> savedIds, Map<Long, String> reactions,
                                                Set<Long> directFollowedAuthors,
                                                long likeCount, long dislikeCount, long commentCount) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", post.getId());
        result.put("authorId", post.getAuthorId());
        result.put("authorName", authors.getOrDefault(post.getAuthorId(), "Người học Kotoba"));
        result.put("title", post.getTitle());
        result.put("body", post.getBody());
        result.put("linkUrl", post.getLinkUrl());
        result.put("linkHost", host(post.getLinkUrl()));
        result.put("mediaUrl", post.getMediaUrl());
        result.put("mediaType", post.getMediaType());
        result.put("mediaName", post.getMediaName());
        result.put("createdAt", post.getCreatedAt());
        result.put("updatedAt", post.getUpdatedAt());
        result.put("likeCount", likeCount);
        result.put("dislikeCount", dislikeCount);
        result.put("commentCount", commentCount);
        result.put("myReaction", reactions.getOrDefault(post.getId(), ""));
        result.put("savedByMe", savedIds.contains(post.getId()));
        result.put("followingAuthor", directFollowedAuthors.contains(post.getAuthorId()));
        result.put("mine", post.getAuthorId().equals(userId));
        return result;
    }

    private Map<String, Object> commentView(CommunityComment comment, Long userId, Map<Long, String> authors) {
        return Map.of(
                "id", comment.getId(),
                "postId", comment.getPostId(),
                "authorId", comment.getAuthorId(),
                "authorName", authors.getOrDefault(comment.getAuthorId(), "Người học Kotoba"),
                "content", comment.getContent(),
                "createdAt", comment.getCreatedAt(),
                "updatedAt", comment.getUpdatedAt(),
                "mine", comment.getAuthorId().equals(userId)
        );
    }

    private Set<Long> savedIds(Long userId) {
        return savedPostRepository.findAllByUserId(userId).stream().map(CommunitySavedPost::getPostId).collect(Collectors.toSet());
    }

    private Map<Long, String> reactionsByPost(Long userId) {
        return reactionRepository.findAllByUserId(userId).stream().collect(Collectors.toMap(
                CommunityPostReaction::getPostId, CommunityPostReaction::getReactionType));
    }

    private String displayName(Long userId) {
        return userRepository.findById(userId).map(AppUser::getDisplayName).orElse("Người học Kotoba");
    }

    private String host(String url) {
        if (url == null || url.isBlank()) return "";
        try {
            return URI.create(url).getHost();
        } catch (IllegalArgumentException ex) {
            return "";
        }
    }

    private static String stringValue(Map<String, ?> input, String key) {
        Object value = input == null ? null : input.get(key);
        return value instanceof String text ? text : "";
    }

    private record PostData(String title, String body, String linkUrl,
                            String mediaUrl, String mediaType, String mediaName) {
    }
}
