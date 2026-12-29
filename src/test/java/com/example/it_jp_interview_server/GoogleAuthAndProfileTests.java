package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.account.service.GoogleAuthService;
import com.example.it_jp_interview_server.community.service.CloudinaryUploadService;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class GoogleAuthAndProfileTests {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository userRepository;

    @Autowired
    private GoogleAuthService googleAuthService;

    @BeforeEach
    void resetGoogleConfig() {
        googleAuthService.setClientIdForTesting("");
        googleAuthService.setTokenInfoUrlForTesting("https://oauth2.googleapis.com/tokeninfo");
    }

    @Test
    void googleSignInCapturesNameAndAvatarAndPreservesCustomCloudinaryUpload() throws Exception {
        String googleEmail = "hung.google.test." + System.nanoTime() + "@gmail.com";
        String googlePicture = "https://lh3.googleusercontent.com/a/ACg8ocK_sample_avatar=s96-c";
        String testClientId = "1234567890-test.apps.googleusercontent.com";

        HttpServer mockGoogleServer = HttpServer.create(new InetSocketAddress(0), 0);
        mockGoogleServer.createContext("/tokeninfo", exchange -> {
            String query = exchange.getRequestURI().getQuery();
            String body;
            int statusCode;
            if (query != null && query.contains("valid-google-token")) {
                statusCode = 200;
                body = String.format(
                        "{\"iss\":\"https://accounts.google.com\",\"aud\":\"%s\",\"sub\":\"google-sub-001\",\"email\":\"%s\",\"email_verified\":\"true\",\"name\":\"Hung Pham Trong\",\"picture\":\"%s\"}",
                        testClientId, googleEmail, googlePicture);
            } else if (query != null && query.contains("wrong-aud-token")) {
                statusCode = 200;
                body = String.format(
                        "{\"iss\":\"https://accounts.google.com\",\"aud\":\"other-app-id\",\"sub\":\"sub2\",\"email\":\"%s\",\"email_verified\":\"true\"}",
                        googleEmail);
            } else {
                statusCode = 400;
                body = "{\"error_description\":\"Invalid Value\"}";
            }
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(statusCode, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        mockGoogleServer.start();

        try {
            int port = mockGoogleServer.getAddress().getPort();
            googleAuthService.setTokenInfoUrlForTesting("http://127.0.0.1:" + port + "/tokeninfo");

            // Unconfigured client ID -> clear 503 error
            mockMvc.perform(post("/api/auth/google")
                            .contentType(APPLICATION_JSON)
                            .content("{\"idToken\":\"valid-google-token\"}"))
                    .andExpect(status().isServiceUnavailable());

            googleAuthService.setClientIdForTesting(testClientId);

            // Audience mismatch -> 401
            mockMvc.perform(post("/api/auth/google")
                            .contentType(APPLICATION_JSON)
                            .content("{\"idToken\":\"wrong-aud-token\"}"))
                    .andExpect(status().isUnauthorized());

            // Valid token creates user with Gmail name & avatar picture
            MvcResult loginRes = mockMvc.perform(post("/api/auth/google")
                            .contentType(APPLICATION_JSON)
                            .content("{\"idToken\":\"valid-google-token\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.authenticated").value(true))
                    .andExpect(jsonPath("$.name").value("Hung Pham Trong"))
                    .andExpect(jsonPath("$.email").value(googleEmail))
                    .andExpect(jsonPath("$.avatarUrl").value(googlePicture))
                    .andExpect(jsonPath("$.authProvider").value("GOOGLE"))
                    .andReturn();

            MockHttpSession session = (MockHttpSession) loginRes.getRequest().getSession(false);
            JsonNode loginJson = objectMapper.readTree(loginRes.getResponse().getContentAsString());
            String csrfToken = loginJson.get("csrfToken").asText();

            mockMvc.perform(get("/api/session").session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.authenticated").value(true))
                    .andExpect(jsonPath("$.name").value("Hung Pham Trong"))
                    .andExpect(jsonPath("$.avatarUrl").value(googlePicture))
                    .andExpect(jsonPath("$.googleClientId").value(testClientId));

            mockMvc.perform(get("/api/dashboard").session(session))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.name").value("Hung Pham Trong"))
                    .andExpect(jsonPath("$.avatarUrl").value(googlePicture))
                    .andExpect(jsonPath("$.authProvider").value("GOOGLE"));

            // Reject unsafe avatar URL
            mockMvc.perform(post("/api/profile")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrfToken)
                            .contentType(APPLICATION_JSON)
                            .content("{\"avatarUrl\":\"http://insecure.example/avatar.png\"}"))
                    .andExpect(status().isBadRequest());

            // Save custom Cloudinary avatar + updated display name
            String customCloudinaryUrl = "https://res.cloudinary.com/demo-cloud/image/upload/v1730000/kotoba/avatars/me.webp";
            mockMvc.perform(post("/api/profile")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrfToken)
                            .contentType(APPLICATION_JSON)
                            .content(String.format("{\"avatarUrl\":\"%s\",\"displayName\":\"Hung Sendai\"}", customCloudinaryUrl)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.name").value("Hung Sendai"))
                    .andExpect(jsonPath("$.avatarUrl").value(customCloudinaryUrl));

            // Subsequent Google login must NOT overwrite the custom Cloudinary avatar
            mockMvc.perform(post("/api/auth/google")
                            .contentType(APPLICATION_JSON)
                            .content("{\"idToken\":\"valid-google-token\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.name").value("Hung Sendai"))
                    .andExpect(jsonPath("$.avatarUrl").value(customCloudinaryUrl));

            AppUser persisted = userRepository.findByEmail(googleEmail).orElseThrow();
            assertEquals("Hung Sendai", persisted.getDisplayName());
            assertEquals(customCloudinaryUrl, persisted.getAvatarUrl());

            // Clear avatar back to empty
            mockMvc.perform(post("/api/profile")
                            .session(session)
                            .header("X-CSRF-TOKEN", csrfToken)
                            .contentType(APPLICATION_JSON)
                            .content("{\"clearAvatar\":true}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.avatarUrl").value(""));

            // Unauthenticated profile update rejected with 401
            MvcResult anonSessionRes = mockMvc.perform(get("/api/session")).andExpect(status().isOk()).andReturn();
            MockHttpSession anonSession = (MockHttpSession) anonSessionRes.getRequest().getSession(false);
            String anonCsrf = objectMapper.readTree(anonSessionRes.getResponse().getContentAsString()).get("csrfToken").asText();
            mockMvc.perform(post("/api/profile")
                            .session(anonSession)
                            .header("X-CSRF-TOKEN", anonCsrf)
                            .contentType(APPLICATION_JSON)
                            .content("{\"displayName\":\"Should Fail\"}"))
                    .andExpect(status().isUnauthorized());
        } finally {
            mockGoogleServer.stop(0);
        }
    }

    @Test
    void cloudinaryAvatarFolderAndLandingFooterCopyVerified() throws Exception {
        CloudinaryUploadService service = new CloudinaryUploadService("demo-cloud", "key123", "secret456");
        Map<String, Object> avatarSig = service.uploadSignature("image", CloudinaryUploadService.AVATAR_FOLDER);
        assertEquals("kotoba/avatars", avatarSig.get("folder"));
        assertTrue(String.valueOf(avatarSig.get("signature")).matches("[0-9a-f]{40}"));

        mockMvc.perform(get("/img/developer-hung.jpg"))
                .andExpect(status().isOk());

        String landingHtml = mockMvc.perform(get("/pages/landing.html"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        assertTrue(landingHtml.contains("https://web.facebook.com/hung.phamtrong.984/"));
        assertTrue(landingHtml.contains("/img/developer-hung.jpg"));
        assertTrue(landingHtml.contains("Phạm Trọng Hưng"));

        String sharedUiHtml = mockMvc.perform(get("/pages/shared-ui.html"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        assertFalse(sharedUiHtml.contains("Mật khẩu được mã hóa trước khi lưu"));
        assertFalse(sharedUiHtml.contains("Dữ liệu học tập chỉ thuộc tài khoản của bạn"));
        assertTrue(sharedUiHtml.contains("Tiếp tục bằng Gmail"));
        assertTrue(sharedUiHtml.contains("profile-avatar-choose-btn"));

        String aiTutorHtml = mockMvc.perform(get("/pages/ai-tutor.html"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        assertFalse(aiTutorHtml.contains("AI có thể cần bạn kiểm chứng"));
    }
}
