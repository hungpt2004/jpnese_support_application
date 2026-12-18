package com.example.it_jp_interview_server.service;

import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.repository.AppUserRepository;
import com.example.it_jp_interview_server.exception.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.UUID;

@Service
public class SessionUserService {
    private static final String USER_ID = "userId";
    private static final String CSRF_TOKEN = "csrfToken";
    private final AppUserRepository userRepository;

    public SessionUserService(AppUserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public AppUser currentUser(HttpSession session) {
        if (session == null || !(session.getAttribute(USER_ID) instanceof Long userId)) return null;
        return userRepository.findById(userId).orElse(null);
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
        return Map.of("authenticated", true, "name", user.getDisplayName(), "csrfToken", csrf(session));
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
