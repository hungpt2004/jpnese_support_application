package com.example.it_jp_interview_server.community.service;

import com.example.it_jp_interview_server.shared.exception.ApiException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class CloudinaryUploadService {
    private static final String UPLOAD_FOLDER = "kotoba/community";
    public static final String AVATAR_FOLDER = "kotoba/avatars";
    private final String cloudName;
    private final String apiKey;
    private final String apiSecret;

    public CloudinaryUploadService(
            @Value("${app.cloudinary.cloud-name:}") String cloudName,
            @Value("${app.cloudinary.api-key:}") String apiKey,
            @Value("${app.cloudinary.api-secret:}") String apiSecret) {
        this.cloudName = cloudName.trim();
        this.apiKey = apiKey.trim();
        this.apiSecret = apiSecret.trim();
    }

    public Map<String, Object> uploadSignature(String resourceType) {
        return uploadSignature(resourceType, UPLOAD_FOLDER);
    }

    public Map<String, Object> uploadSignature(String resourceType, String targetFolder) {
        if (cloudName.isBlank() || apiKey.isBlank() || apiSecret.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Tải tệp chưa được cấu hình. Quản trị viên cần thiết lập thông tin Cloudinary.");
        }
        if (!cloudName.matches("[A-Za-z0-9_-]{1,100}")) {
            throw new IllegalStateException("Cloudinary cloud name configuration is invalid.");
        }
        if (!"image".equals(resourceType) && !"video".equals(resourceType) && !"raw".equals(resourceType)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Loại tệp tải lên không hợp lệ.");
        }
        String folder = AVATAR_FOLDER.equals(targetFolder) ? AVATAR_FOLDER : UPLOAD_FOLDER;
        long timestamp = System.currentTimeMillis() / 1000;
        Map<String, String> parameters = new TreeMap<>();
        parameters.put("folder", folder);
        parameters.put("timestamp", Long.toString(timestamp));
        String signature = signature(parameters, apiSecret);
        return Map.of(
                "cloudName", cloudName,
                "apiKey", apiKey,
                "timestamp", timestamp,
                "folder", folder,
                "resourceType", resourceType,
                "signature", signature
        );
    }

    private String signature(Map<String, String> parameters, String secret) {
        String canonical = parameters.entrySet().stream()
                .map(entry -> entry.getKey() + "=" + entry.getValue())
                .collect(java.util.stream.Collectors.joining("&"));
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-1");
            byte[] hash = digest.digest((canonical + secret).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-1 is not available.", ex);
        }
    }
}
