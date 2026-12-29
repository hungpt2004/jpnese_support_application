package com.example.it_jp_interview_server.shared.api;

import com.example.it_jp_interview_server.kaiwa.realtime.RealtimeSessionRegistry;
import com.example.it_jp_interview_server.kaiwa.service.KaiwaService;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
    private final JdbcTemplate jdbcTemplate;
    private final RealtimeSessionRegistry realtimeRegistry;
    private final ObjectProvider<KaiwaService> kaiwaServiceProvider;
    private final ObjectProvider<ExternalHttpFetchService> fetchServiceProvider;

    public HealthController(
            JdbcTemplate jdbcTemplate,
            RealtimeSessionRegistry realtimeRegistry,
            ObjectProvider<KaiwaService> kaiwaServiceProvider,
            ObjectProvider<ExternalHttpFetchService> fetchServiceProvider
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.realtimeRegistry = realtimeRegistry;
        this.kaiwaServiceProvider = kaiwaServiceProvider;
        this.fetchServiceProvider = fetchServiceProvider;
    }

    @GetMapping("/api/health")
    public ResponseEntity<Map<String, Object>> health() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", Instant.now().toString());
        body.put("wsOnlineUsers", realtimeRegistry.onlineUserCount());
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa != null) {
            // Non-blocking config check: never triggers an outbound TURN credentials HTTP fetch on health probes
            body.put("turnConfigured", kaiwa.isTurnConfigured());
        }
        ExternalHttpFetchService fetchService = fetchServiceProvider.getIfAvailable();
        if (fetchService != null) {
            body.put("externalFetchMetrics", fetchService.getMetricsSnapshot());
        }
        try {
            Integer ping = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            boolean ok = ping != null && ping == 1;
            body.put("status", ok ? "UP" : "DOWN");
            body.put("db", ok ? "UP" : "DOWN");
            return ResponseEntity.status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).body(body);
        } catch (Exception ex) {
            body.put("status", "DOWN");
            body.put("db", "DOWN");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
        }
    }
}
