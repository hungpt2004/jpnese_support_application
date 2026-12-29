package com.example.it_jp_interview_server.account.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.community.service.CloudinaryUploadService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ProfileController extends ApiControllerSupport {
    private static final String CLOUDINARY_HTTPS_PREFIX = "https://res.cloudinary.com/";
    private static final String GOOGLE_AVATAR_PREFIX = "https://lh3.googleusercontent.com/";

    private final AppUserRepository userRepository;
    private final CloudinaryUploadService cloudinaryUploadService;

    public ProfileController(
            SessionUserService sessionUserService,
            AppUserRepository userRepository,
            CloudinaryUploadService cloudinaryUploadService) {
        super(sessionUserService);
        this.userRepository = userRepository;
        this.cloudinaryUploadService = cloudinaryUploadService;
    }

    @GetMapping("/api/profile/avatar/signature")
    public Map<String, Object> avatarUploadSignature(HttpServletRequest request) {
        requireUser(request);
        return cloudinaryUploadService.uploadSignature("image", CloudinaryUploadService.AVATAR_FOLDER);
    }

    @PostMapping({"/api/profile", "/api/profile/avatar"})
    public Map<String, Object> updateProfile(
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        if (body == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Dữ liệu cập nhật hồ sơ không hợp lệ.");
        }

        boolean changed = false;

        if (Boolean.TRUE.equals(body.get("clearAvatar"))) {
            user.setAvatarUrl(null);
            changed = true;
        } else if (body.containsKey("avatarUrl")) {
            String rawAvatar = body.get("avatarUrl") == null ? "" : String.valueOf(body.get("avatarUrl")).trim();
            if (rawAvatar.isEmpty()) {
                user.setAvatarUrl(null);
            } else {
                if (!isAllowedAvatarUrl(rawAvatar)) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "Liên kết ảnh đại diện không hợp lệ (chỉ chấp nhận ảnh tải lên qua Cloudinary)."
                    );
                }
                user.setAvatarUrl(rawAvatar);
            }
            changed = true;
        }

        if (body.containsKey("displayName")) {
            String rawName = body.get("displayName") == null ? "" : String.valueOf(body.get("displayName")).trim();
            if (rawName.isBlank() || rawName.length() > 80) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Tên hiển thị cần từ 1–80 ký tự.");
            }
            user.setDisplayName(rawName);
            changed = true;
        }

        AppUser saved = changed ? userRepository.save(user) : user;
        HttpSession session = request.getSession(false);
        sessionUserService.updateSessionProfile(session, saved);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("authenticated", true);
        result.put("name", saved.getDisplayName());
        result.put("email", saved.getEmail());
        result.put("avatarUrl", saved.getAvatarUrl() == null ? "" : saved.getAvatarUrl());
        result.put("authProvider", saved.getAuthProvider() == null ? "LOCAL" : saved.getAuthProvider());
        if (session != null) {
            result.put("csrfToken", sessionUserService.csrf(session));
        }
        return result;
    }

    private static boolean isAllowedAvatarUrl(String url) {
        if (url.length() > 1024 || url.chars().anyMatch(Character::isWhitespace)) {
            return false;
        }
        return url.startsWith(CLOUDINARY_HTTPS_PREFIX) || url.startsWith(GOOGLE_AVATAR_PREFIX);
    }
}
