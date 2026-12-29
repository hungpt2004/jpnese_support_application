package com.example.it_jp_interview_server;

import com.example.it_jp_interview_server.community.service.CloudinaryUploadService;
import com.example.it_jp_interview_server.shared.exception.ApiException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Map;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CloudinaryUploadServiceTests {
    @Test
    void signsCloudinaryUploadParametersWithoutReturningTheSecret() throws Exception {
        String secret = "local-test-secret";
        Map<String, Object> result = new CloudinaryUploadService("demo-cloud", "test-api-key", secret)
                .uploadSignature("image");
        String canonical = "folder=kotoba/community&timestamp=" + result.get("timestamp") + secret;
        String expectedSignature = HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-1").digest(canonical.getBytes(StandardCharsets.UTF_8)));

        assertEquals(expectedSignature, result.get("signature"));
        assertEquals("demo-cloud", result.get("cloudName"));
        assertEquals("test-api-key", result.get("apiKey"));
        assertFalse(result.containsValue(secret));
    }

    @Test
    void rejectsMissingCredentialsAndUnsupportedResourceTypes() {
        assertThrows(ApiException.class,
                () -> new CloudinaryUploadService("", "", "").uploadSignature("image"));
        assertThrows(ApiException.class,
                () -> new CloudinaryUploadService("demo-cloud", "test-api-key", "test-secret")
                        .uploadSignature("auto"));
    }
}
