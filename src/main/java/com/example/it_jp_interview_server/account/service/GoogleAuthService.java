package com.example.it_jp_interview_server.account.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class GoogleAuthService {
    private static final Set<String> VALID_ISSUERS = Set.of(
            "https://accounts.google.com",
            "accounts.google.com"
    );

    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final ObjectMapper objectMapper;
    private final ExternalHttpFetchService httpFetchService;

    private volatile String clientId;
    private volatile String tokenInfoUrl;

    public GoogleAuthService(
            AppUserRepository userRepository,
            PasswordEncoder passwordEncoder,
            ObjectMapper objectMapper,
            ExternalHttpFetchService httpFetchService,
            @Value("${app.google.client-id:}") String clientId,
            @Value("${app.google.token-info-url:https://oauth2.googleapis.com/tokeninfo}") String tokenInfoUrl) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.objectMapper = objectMapper;
        this.httpFetchService = httpFetchService;
        this.clientId = clientId == null ? "" : clientId.trim();
        this.tokenInfoUrl = tokenInfoUrl == null || tokenInfoUrl.isBlank()
                ? "https://oauth2.googleapis.com/tokeninfo"
                : tokenInfoUrl.trim();
    }

    public String getClientId() {
        return clientId;
    }

    public boolean isConfigured() {
        return clientId != null && !clientId.isBlank();
    }

    public void setClientIdForTesting(String clientId) {
        this.clientId = clientId == null ? "" : clientId.trim();
    }

    public void setTokenInfoUrlForTesting(String tokenInfoUrl) {
        this.tokenInfoUrl = tokenInfoUrl == null ? "" : tokenInfoUrl.trim();
    }

    @Transactional
    public AppUser authenticateWithIdToken(String rawIdToken) {
        if (!isConfigured()) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Đăng nhập bằng Gmail chưa được cấu hình GOOGLE_CLIENT_ID trên máy chủ."
            );
        }
        String idToken = rawIdToken == null ? "" : rawIdToken.trim();
        if (idToken.isEmpty() || idToken.length() > 4096) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Mã xác thực Google không hợp lệ.");
        }

        GoogleClaims claims = verifyIdToken(idToken);
        AppUser user = userRepository.findByEmail(claims.email()).orElse(null);
        if (user == null) {
            String tempHash = passwordEncoder.encode(UUID.randomUUID().toString());
            AppUser created = new AppUser(claims.email(), claims.name(), tempHash);
            created.setAuthProvider("GOOGLE");
            created.setGoogleSub(claims.sub());
            created.setAvatarUrl(claims.pictureUrl());
            return userRepository.save(created);
        }

        boolean changed = false;
        if (user.getGoogleSub() == null || user.getGoogleSub().isBlank()) {
            user.setGoogleSub(claims.sub());
            changed = true;
        }
        if (user.getAuthProvider() == null || user.getAuthProvider().isBlank()) {
            user.setAuthProvider("GOOGLE");
            changed = true;
        }
        if (claims.pictureUrl() != null && !claims.pictureUrl().isBlank() && shouldSyncGoogleAvatar(user.getAvatarUrl())) {
            user.setAvatarUrl(claims.pictureUrl());
            changed = true;
        }
        if ((user.getDisplayName() == null || user.getDisplayName().isBlank()) && !claims.name().isBlank()) {
            user.setDisplayName(claims.name());
            changed = true;
        }
        return changed ? userRepository.save(user) : user;
    }

    private GoogleClaims verifyIdToken(String idToken) {
        String separator = tokenInfoUrl.contains("?") ? "&" : "?";
        String uri = tokenInfoUrl + separator + "id_token=" + URLEncoder.encode(idToken, StandardCharsets.UTF_8);

        ExternalHttpFetchService.FetchResult response;
        try {
            response = httpFetchService.getWithRetry(
                    "google-tokeninfo",
                    uri,
                    null,
                    null,
                    Duration.ofSeconds(10),
                    2,
                    java.util.Map.of("Accept", "application/json")
            );
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Quá trình xác thực Google bị gián đoạn.");
        } catch (IOException exception) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Không thể kết nối máy chủ xác thực Google.");
        }

        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập Google đã hết hạn hoặc không hợp lệ.");
        }

        JsonNode json = objectMapper.readTree(response.body());
        String aud = json.path("aud").asString("").trim();
        if (!clientId.equals(aud)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Mã xác thực Google không khớp ứng dụng này.");
        }

        String iss = json.path("iss").asString("").trim();
        if (!iss.isEmpty() && !VALID_ISSUERS.contains(iss)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Nguồn xác thực Google không hợp lệ.");
        }

        JsonNode emailVerifiedNode = json.path("email_verified");
        boolean verified = emailVerifiedNode.isBoolean()
                ? emailVerifiedNode.asBoolean(false)
                : "true".equalsIgnoreCase(emailVerifiedNode.asString("").trim());
        if (!verified) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Tài khoản Gmail chưa được xác minh.");
        }

        String email = json.path("email").asString("").trim().toLowerCase(Locale.ROOT);
        if (email.isBlank() || email.length() > 190) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Không lấy được địa chỉ Gmail hợp lệ.");
        }

        String sub = limitText(json.path("sub").asString("").trim(), 128);
        String rawName = json.path("name").asString("").trim();
        if (rawName.isBlank()) {
            int atIdx = email.indexOf('@');
            rawName = atIdx > 0 ? email.substring(0, atIdx) : "Người học";
        }
        String name = limitText(rawName, 80);
        String picture = sanitizePictureUrl(json.path("picture").asString("").trim());
        return new GoogleClaims(sub, email, name, picture);
    }

    private static boolean shouldSyncGoogleAvatar(String currentAvatar) {
        if (currentAvatar == null || currentAvatar.isBlank()) {
            return true;
        }
        // Keep custom Cloudinary uploads untouched; refresh only Google-hosted photos
        return !currentAvatar.startsWith("https://res.cloudinary.com/");
    }

    private static String sanitizePictureUrl(String url) {
        if (url == null || url.isBlank()) return null;
        if (!url.startsWith("https://") || url.length() > 1024) return null;
        return url;
    }

    private static String limitText(String value, int max) {
        if (value == null) return "";
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }

    private record GoogleClaims(String sub, String email, String name, String pictureUrl) {}
}
