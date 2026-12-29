package com.example.it_jp_interview_server.account.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class SessionUserService {
    private static final String USER_ID = "userId";
    private static final String USER_DISPLAY_NAME = "userDisplayName";
    private static final String USER_EMAIL = "userEmail";
    private static final String USER_AVATAR_URL = "userAvatarUrl";
    private static final String CSRF_TOKEN = "csrfToken";
    private final AppUserRepository userRepository;

    public SessionUserService(AppUserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public AppUser currentUser(HttpSession session) {
        if (session == null || !(session.getAttribute(USER_ID) instanceof Long userId)) return null;
        return userRepository.findById(userId).orElse(null);
    }

    /**
     * Fast-path for /api/session that avoids an extra SELECT * FROM app_users on every page load.
     */
    public String cachedDisplayName(HttpSession session) {
        if (session == null || !(session.getAttribute(USER_ID) instanceof Long userId)) return null;
        Object cached = session.getAttribute(USER_DISPLAY_NAME);
        if (cached instanceof String name && !name.isBlank()) {
            return name;
        }
        AppUser user = userRepository.findById(userId).orElse(null);
        if (user == null) return null;
        session.setAttribute(USER_DISPLAY_NAME, user.getDisplayName());
        session.setAttribute(USER_EMAIL, user.getEmail());
        session.setAttribute(USER_AVATAR_URL, safeAvatar(user.getAvatarUrl()));
        return user.getDisplayName();
    }

    public String cachedEmail(HttpSession session) {
        if (session == null || !(session.getAttribute(USER_ID) instanceof Long userId)) return "";
        Object cached = session.getAttribute(USER_EMAIL);
        if (cached instanceof String email && !email.isBlank()) {
            return email;
        }
        AppUser user = userRepository.findById(userId).orElse(null);
        if (user == null) return "";
        session.setAttribute(USER_DISPLAY_NAME, user.getDisplayName());
        session.setAttribute(USER_EMAIL, user.getEmail());
        session.setAttribute(USER_AVATAR_URL, safeAvatar(user.getAvatarUrl()));
        return user.getEmail() == null ? "" : user.getEmail();
    }

    public String cachedAvatarUrl(HttpSession session) {
        if (session == null || !(session.getAttribute(USER_ID) instanceof Long userId)) return "";
        Object cached = session.getAttribute(USER_AVATAR_URL);
        if (cached instanceof String avatar) {
            return avatar;
        }
        AppUser user = userRepository.findById(userId).orElse(null);
        if (user == null) return "";
        String avatar = safeAvatar(user.getAvatarUrl());
        session.setAttribute(USER_DISPLAY_NAME, user.getDisplayName());
        session.setAttribute(USER_AVATAR_URL, avatar);
        return avatar;
    }

    public void updateSessionProfile(HttpSession session, AppUser user) {
        if (session == null || user == null) return;
        session.setAttribute(USER_DISPLAY_NAME, user.getDisplayName());
        session.setAttribute(USER_AVATAR_URL, safeAvatar(user.getAvatarUrl()));
    }

    public AppUser requireUser(HttpServletRequest request) {
        AppUser user = currentUser(request.getSession(false));
        if (user == null) throw new ApiException(HttpStatus.UNAUTHORIZED, "Vui lòng đăng nhập để tiếp tục.");
        return user;
    }

    public Map<String, Object> loginSession(AppUser user, HttpServletRequest request) {
        HttpSession oldSession = request.getSession(false);
        if (oldSession != null) oldSession.invalidate();
        HttpSession session = request.getSession(true);
        session.setAttribute(USER_ID, user.getId());
        String avatar = safeAvatar(user.getAvatarUrl());
        session.setAttribute(USER_DISPLAY_NAME, user.getDisplayName());
        session.setAttribute(USER_EMAIL, user.getEmail());
        session.setAttribute(USER_AVATAR_URL, avatar);
        return Map.of(
                "authenticated", true,
                "name", user.getDisplayName(),
                "email", user.getEmail(),
                "avatarUrl", avatar,
                "authProvider", user.getAuthProvider() == null ? "LOCAL" : user.getAuthProvider(),
                "csrfToken", csrf(session)
        );
    }

    private static String safeAvatar(String avatarUrl) {
        return avatarUrl == null ? "" : avatarUrl;
    }

    public String csrf(HttpSession session) {
        String token = (String) session.getAttribute(CSRF_TOKEN);
        if (token == null) {
            token = UUID.randomUUID().toString();
            session.setAttribute(CSRF_TOKEN, token);
        }
        return token;
    }
}
