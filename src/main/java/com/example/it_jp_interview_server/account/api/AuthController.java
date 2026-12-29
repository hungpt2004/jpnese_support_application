package com.example.it_jp_interview_server.account.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.account.service.GoogleAuthService;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.gamification.service.LoginStreakService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.*;
import java.util.Locale;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
public class AuthController extends ApiControllerSupport {
    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final LoginStreakService loginStreakService;
    private final GoogleAuthService googleAuthService;

    public AuthController(SessionUserService sessionUserService, AppUserRepository userRepository,
                          PasswordEncoder passwordEncoder, LoginStreakService loginStreakService,
                          GoogleAuthService googleAuthService) {
        super(sessionUserService);
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.loginStreakService = loginStreakService;
        this.googleAuthService = googleAuthService;
    }

    @GetMapping("/api/session")
    public Map<String, Object> session(HttpServletRequest request) {
        HttpSession session = request.getSession(true);
        String name = sessionUserService.cachedDisplayName(session);
        String email = name == null ? "" : sessionUserService.cachedEmail(session);
        String avatarUrl = name == null ? "" : sessionUserService.cachedAvatarUrl(session);
        return Map.of(
                "authenticated", name != null,
                "name", name == null ? "" : name,
                "email", email,
                "avatarUrl", avatarUrl,
                "googleClientId", googleAuthService.getClientId(),
                "csrfToken", sessionUserService.csrf(session)
        );
    }

    @PostMapping("/api/auth/register")
    public ResponseEntity<?> register(@RequestBody Map<String, String> body, HttpServletRequest request) {
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Thông tin đăng ký không hợp lệ.");
        }
        String email = value(body, "email").trim().toLowerCase(Locale.ROOT);
        String name = value(body, "name").trim();
        String password = value(body, "password");
        if (!email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$") || email.length() > 190) {
            return error(HttpStatus.BAD_REQUEST, "Email không hợp lệ.");
        }
        if (name.isBlank() || name.length() > 80 || password.length() < 10
                || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            return error(HttpStatus.BAD_REQUEST, "Tên cần từ 1–80 ký tự, mật khẩu tối thiểu 10 ký tự và tối đa 72 byte UTF-8.");
        }
        if (userRepository.findByEmail(email).isPresent()) {
            return error(HttpStatus.CONFLICT, "Email này đã được đăng ký.");
        }
        try {
            AppUser user = userRepository.save(new AppUser(email, name, passwordEncoder.encode(password)));
            loginStreakService.recordLogin(user);
            return ResponseEntity.ok(sessionUserService.loginSession(user, request));
        } catch (DataIntegrityViolationException ex) {
            return error(HttpStatus.CONFLICT, "Email này đã được đăng ký.");
        }
    }

    @PostMapping("/api/auth/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> body, HttpServletRequest request) {
        if (body == null) {
            return error(HttpStatus.UNAUTHORIZED, "Email hoặc mật khẩu chưa chính xác.");
        }
        String email = value(body, "email").trim().toLowerCase(Locale.ROOT);
        String password = value(body, "password");
        if (email.length() > 190 || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            return error(HttpStatus.UNAUTHORIZED, "Email hoặc mật khẩu chưa chính xác.");
        }
        AppUser user = userRepository.findByEmail(email).orElse(null);
        if (user == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            return error(HttpStatus.UNAUTHORIZED, "Email hoặc mật khẩu chưa chính xác.");
        }
        loginStreakService.recordLogin(user);
        return ResponseEntity.ok(sessionUserService.loginSession(user, request));
    }

    @PostMapping("/api/auth/google")
    public ResponseEntity<?> loginWithGoogle(
            @RequestBody(required = false) Map<String, String> body,
            HttpServletRequest request) {
        String idToken = value(body, "idToken");
        if (idToken.isBlank()) {
            idToken = value(body, "credential");
        }
        AppUser user = googleAuthService.authenticateWithIdToken(idToken);
        loginStreakService.recordLogin(user);
        return ResponseEntity.ok(sessionUserService.loginSession(user, request));
    }

    @PostMapping("/api/auth/logout")
    public Map<String, String> logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        return Map.of("message", "Đã đăng xuất.");
    }

}
