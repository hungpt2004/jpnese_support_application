package com.example.it_jp_interview_server.analytics.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.analytics.domain.SiteAnalyticsEvent;
import com.example.it_jp_interview_server.analytics.persistence.SiteAnalyticsEventRepository;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Lightweight, non-blocking website analytics ingestion endpoint for Admin Kotoba.
 * Accepts both regular JSON fetch and navigator.sendBeacon (text/plain or application/json)
 * for guest visits, page views, and active visible study duration heartbeats.
 */
@RestController
public class SiteAnalyticsController {
    private static final int MAX_EVENTS_PER_BATCH = 10;
    private static final Set<String> ALLOWED_TYPES = Set.of(
            SiteAnalyticsEvent.TYPE_VISIT,
            SiteAnalyticsEvent.TYPE_PAGE_VIEW,
            SiteAnalyticsEvent.TYPE_STUDY_DURATION
    );
    private static final Set<String> ALLOWED_DEVICES = Set.of("desktop", "mobile", "tablet");

    private final SiteAnalyticsEventRepository repository;
    private final SessionUserService sessionUserService;
    private final ObjectMapper objectMapper;
    private final ZoneId zoneId;

    public SiteAnalyticsController(
            SiteAnalyticsEventRepository repository,
            SessionUserService sessionUserService,
            ObjectMapper objectMapper,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone
    ) {
        this.repository = repository;
        this.sessionUserService = sessionUserService;
        this.objectMapper = objectMapper;
        this.zoneId = ZoneId.of(zone);
    }

    @PostMapping("/api/analytics/track")
    public ResponseEntity<Map<String, Object>> track(
            @RequestBody(required = false) String rawBody,
            HttpServletRequest request
    ) {
        if (rawBody == null || rawBody.isBlank() || rawBody.length() > 16_384) {
            return ResponseEntity.ok(Map.of("accepted", 0));
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(rawBody);
        } catch (Exception ex) {
            return ResponseEntity.ok(Map.of("accepted", 0));
        }

        AppUser user = sessionUserService.currentUser(request.getSession(false));
        Long userId = user == null ? null : user.getId();
        String defaultDevice = detectDevice(request.getHeader("User-Agent"));
        Instant now = Instant.now();
        LocalDate today = LocalDate.now(zoneId);

        String batchVisitorId = sanitizeId(root.path("visitorId").asString(""));
        String batchSessionId = sanitizeId(root.path("sessionId").asString(""));

        List<JsonNode> nodes = new ArrayList<>();
        if (root.has("events") && root.get("events").isArray()) {
            for (JsonNode item : root.get("events")) {
                if (nodes.size() >= MAX_EVENTS_PER_BATCH) break;
                nodes.add(item);
            }
        } else if (root.isObject() && root.has("eventType")) {
            nodes.add(root);
        }

        List<SiteAnalyticsEvent> toSave = new ArrayList<>(nodes.size());
        for (JsonNode n : nodes) {
            String eventType = n.path("eventType").asString("").trim().toUpperCase(Locale.ROOT);
            if (!ALLOWED_TYPES.contains(eventType)) continue;

            String visitorId = sanitizeId(n.path("visitorId").asString(batchVisitorId));
            String sessionId = sanitizeId(n.path("sessionId").asString(batchSessionId));
            if (visitorId.isEmpty() || sessionId.isEmpty()) continue;

            String pagePath = sanitizePagePath(n.path("pagePath").asString("/"));
            int duration = Math.max(0, Math.min(300, n.path("durationSeconds").asInt(0)));
            if (SiteAnalyticsEvent.TYPE_STUDY_DURATION.equals(eventType) && duration < 5) continue;

            String rawDev = n.path("deviceType").asString(defaultDevice).trim().toLowerCase(Locale.ROOT);
            String deviceType = ALLOWED_DEVICES.contains(rawDev) ? rawDev : defaultDevice;

            toSave.add(new SiteAnalyticsEvent(
                    visitorId, sessionId, userId, eventType, pagePath, duration, deviceType, today, now
            ));
        }

        if (!toSave.isEmpty()) {
            repository.saveAll(toSave);
        }
        return ResponseEntity.ok(Map.of("accepted", toSave.size()));
    }

    private static String sanitizeId(String raw) {
        if (raw == null) return "";
        String cleaned = raw.trim().replaceAll("[^a-zA-Z0-9_-]", "");
        return cleaned.length() > 64 ? cleaned.substring(0, 64) : cleaned;
    }

    private static String sanitizePagePath(String raw) {
        if (raw == null || raw.isBlank()) return "/";
        String cleaned = raw.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9/_-]", "");
        if (cleaned.isEmpty()) return "/";
        if (!cleaned.startsWith("/")) cleaned = "/" + cleaned;
        return cleaned.length() > 80 ? cleaned.substring(0, 80) : cleaned;
    }

    private static String detectDevice(String ua) {
        if (ua == null) return "desktop";
        String lower = ua.toLowerCase(Locale.ROOT);
        if (lower.contains("ipad") || lower.contains("tablet")) return "tablet";
        if (lower.contains("mobile") || lower.contains("android") || lower.contains("iphone")) return "mobile";
        return "desktop";
    }
}
