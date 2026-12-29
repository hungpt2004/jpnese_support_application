package com.example.it_jp_interview_server.shared.api;

import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * Computes deterministic ETags on serialized JSON payloads so unchanged user snapshots
 * return 304 Not Modified with zero response body bytes over WAN.
 */
@Component
public class HttpEtagSupport {
    private static final MediaType JSON_UTF8 = new MediaType("application", "json", StandardCharsets.UTF_8);

    private final ObjectMapper objectMapper;

    public HttpEtagSupport(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public ResponseEntity<String> okWithPrivateEtag(String prefix, Object payload, HttpServletRequest request) {
        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .contentType(JSON_UTF8)
                    .body("{\"error\":\"Serialization error\"}");
        }
        String etag = "\"" + prefix + "-" + sha256Short(json) + "\"";
        String ifNoneMatch = request == null ? null : request.getHeader(HttpHeaders.IF_NONE_MATCH);
        CacheControl cc = CacheControl.noCache().cachePrivate();
        if (ifNoneMatch != null && etagMatches(ifNoneMatch, etag)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .cacheControl(cc)
                    .eTag(etag)
                    .build();
        }
        return ResponseEntity.ok()
                .cacheControl(cc)
                .eTag(etag)
                .contentType(JSON_UTF8)
                .body(json);
    }

    private static boolean etagMatches(String headerValue, String etag) {
        String trimmed = headerValue.trim();
        if ("*".equals(trimmed) || trimmed.equals(etag)) {
            return true;
        }
        for (String part : trimmed.split(",")) {
            if (part.trim().equals(etag)) {
                return true;
            }
        }
        return false;
    }

    private static String sha256Short(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).substring(0, 16);
        } catch (Exception ex) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
