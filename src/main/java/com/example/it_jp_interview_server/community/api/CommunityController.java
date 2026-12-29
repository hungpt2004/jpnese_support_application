package com.example.it_jp_interview_server.community.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.community.service.CloudinaryUploadService;
import com.example.it_jp_interview_server.community.service.CommunityService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
public class CommunityController extends ApiControllerSupport {
    private final CommunityService communityService;
    private final CloudinaryUploadService cloudinaryUploadService;

    public CommunityController(
            SessionUserService sessionUserService,
            CommunityService communityService,
            CloudinaryUploadService cloudinaryUploadService) {
        super(sessionUserService);
        this.communityService = communityService;
        this.cloudinaryUploadService = cloudinaryUploadService;
    }

    @GetMapping("/api/community/posts")
    public List<Map<String, Object>> posts(
            @RequestParam(defaultValue = "feed") String scope,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (!"feed".equals(scope) && !"saved".equals(scope)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Danh sách bài viết không hợp lệ.");
        }
        return communityService.posts(user.getId(), "saved".equals(scope));
    }

    @PostMapping("/api/community/posts")
    public Map<String, Object> createPost(@RequestBody Map<String, ?> body, HttpServletRequest request) {
        return communityService.createPost(requireUser(request).getId(), body);
    }

    @PutMapping("/api/community/posts/{id}")
    public Map<String, Object> updatePost(
            @PathVariable Long id, @RequestBody Map<String, ?> body, HttpServletRequest request) {
        return communityService.updatePost(requireUser(request).getId(), id, body);
    }

    @DeleteMapping("/api/community/posts/{id}")
    public ResponseEntity<Void> deletePost(@PathVariable Long id, HttpServletRequest request) {
        communityService.deletePost(requireUser(request).getId(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/community/posts/{id}/reaction")
    public Map<String, Object> reactToPost(
            @PathVariable Long id, @RequestBody Map<String, String> body, HttpServletRequest request) {
        return communityService.toggleReaction(requireUser(request).getId(), id, body == null ? "" : body.get("reaction"));
    }

    @PostMapping("/api/community/posts/{id}/save")
    public Map<String, Object> toggleSavedPost(@PathVariable Long id, HttpServletRequest request) {
        return communityService.toggleSaved(requireUser(request).getId(), id);
    }

    @PostMapping("/api/community/users/{userId}/follow")
    public Map<String, Object> toggleFollow(@PathVariable Long userId, HttpServletRequest request) {
        return communityService.toggleFollow(requireUser(request).getId(), userId);
    }

    @GetMapping("/api/community/posts/{postId}/comments")
    public List<Map<String, Object>> comments(@PathVariable Long postId, HttpServletRequest request) {
        return communityService.comments(requireUser(request).getId(), postId);
    }

    @PostMapping("/api/community/posts/{postId}/comments")
    public Map<String, Object> addComment(
            @PathVariable Long postId, @RequestBody Map<String, String> body, HttpServletRequest request) {
        return communityService.addComment(requireUser(request).getId(), postId, body == null ? "" : body.get("content"));
    }

    @PutMapping("/api/community/comments/{commentId}")
    public Map<String, Object> editComment(
            @PathVariable Long commentId, @RequestBody Map<String, String> body, HttpServletRequest request) {
        return communityService.editComment(requireUser(request).getId(), commentId,
                body == null ? "" : body.get("content"));
    }

    @DeleteMapping("/api/community/comments/{commentId}")
    public ResponseEntity<Void> deleteComment(@PathVariable Long commentId, HttpServletRequest request) {
        communityService.deleteComment(requireUser(request).getId(), commentId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/community/uploads/signature")
    public Map<String, Object> uploadSignature(
            @RequestParam String resourceType, HttpServletRequest request) {
        requireUser(request);
        return cloudinaryUploadService.uploadSignature(resourceType);
    }
}
