package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.realtime.RealtimeSessionRegistry;
import com.example.it_jp_interview_server.service.KaiwaService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
public class HealthController {
    private final JdbcTemplate jdbcTemplate;
    private final RealtimeSessionRegistry realtimeRegistry;
    private final ObjectProvider<KaiwaService> kaiwaServiceProvider;

    public HealthController(
            JdbcTemplate jdbcTemplate,
            RealtimeSessionRegistry realtimeRegistry,
            ObjectProvider<KaiwaService> kaiwaServiceProvider
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.realtimeRegistry = realtimeRegistry;
        this.kaiwaServiceProvider = kaiwaServiceProvider;
    }

    @GetMapping("/api/health")
    public ResponseEntity<Map<String, Object>> health() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", Instant.now().toString());
        body.put("wsOnlineUsers", realtimeRegistry.onlineUserCount());
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa != null) {
            body.put("turnConfigured", Boolean.TRUE.equals(kaiwa.rtcConfig().get("turnConfigured")));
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
