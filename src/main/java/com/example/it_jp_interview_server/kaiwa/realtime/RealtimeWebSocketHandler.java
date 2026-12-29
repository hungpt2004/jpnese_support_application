package com.example.it_jp_interview_server.kaiwa.realtime;

import com.example.it_jp_interview_server.kaiwa.service.KaiwaService;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public class RealtimeWebSocketHandler extends TextWebSocketHandler {
    private static final Logger log = LoggerFactory.getLogger(RealtimeWebSocketHandler.class);
    private static final Set<String> SIGNALING_TYPES = Set.of("webrtc-offer", "webrtc-answer", "webrtc-ice");

    private final RealtimeSessionRegistry registry;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<KaiwaService> kaiwaServiceProvider;

    public RealtimeWebSocketHandler(
            RealtimeSessionRegistry registry,
            ObjectMapper objectMapper,
            ObjectProvider<KaiwaService> kaiwaServiceProvider
    ) {
        this.registry = registry;
        this.objectMapper = objectMapper;
        this.kaiwaServiceProvider = kaiwaServiceProvider;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        Long userId = extractUserId(session);
        if (userId == null) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }
        session.setTextMessageSizeLimit(256 * 1024);
        session.setBinaryMessageSizeLimit(256 * 1024);
        registry.register(session, userId);
        registry.sendToSession(session.getId(), Map.of(
                "type", "connected",
                "userId", userId,
                "onlineCount", registry.onlineUserCount(),
                "serverTimeMs", System.currentTimeMillis()
        ));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        Long userId = extractUserId(session);
        if (userId == null) return;
        try {
            JsonNode payload = objectMapper.readTree(message.getPayload());
            String type = payload.path("type").asString("");
            switch (type) {
                case "ping" -> registry.sendToSession(session.getId(), Map.of(
                        "type", "pong",
                        "serverTimeMs", System.currentTimeMillis()
                ));
                case "study-subscribe" -> {
                    long roomId = payload.path("roomId").asLong(-1);
                    if (roomId > 0) registry.subscribeStudyRoom(session.getId(), roomId);
                }
                case "study-unsubscribe" -> {
                    long roomId = payload.path("roomId").asLong(-1);
                    if (roomId > 0) registry.unsubscribeStudyRoom(session.getId(), roomId);
                }
                case "study-cheer" -> {
                    long roomId = payload.path("roomId").asLong(-1);
                    String phrase = safeText(payload.path("phrase").asString("ファイト！ 💪"), 80);
                    if (roomId > 0 && !phrase.isBlank()) {
                        registry.broadcastToStudyRoom(roomId, Map.of(
                                "type", "study-cheer",
                                "roomId", roomId,
                                "fromUserId", userId,
                                "phrase", phrase
                        ));
                    }
                }
                case "kaiwa-subscribe" -> handleKaiwaSubscribe(session, userId, payload.path("roomId").asLong(-1));
                case "kaiwa-unsubscribe" -> {
                    long roomId = payload.path("roomId").asLong(-1);
                    if (roomId > 0) registry.unsubscribeKaiwaRoom(session.getId(), roomId);
                }
                case "webrtc-offer", "webrtc-answer", "webrtc-ice" -> handleWebRtcSignaling(userId, type, payload);
                case "kaiwa-peer-ready" -> handlePeerReady(session, userId, payload);
                case "kaiwa-media-state" -> handleMediaState(userId, payload);
                case "kaiwa-hand-raise" -> handleHandRaise(userId, payload);
                case "kaiwa-subtitle" -> handleKaiwaSubtitle(userId, payload);
                case "kaiwa-chat" -> handleKaiwaChat(userId, payload);
                case "kaiwa-reaction" -> handleKaiwaReaction(userId, payload);
                case "kaiwa-topic" -> handleKaiwaTopic(userId, payload);
                default -> {
                    // Ignore unknown message types safely
                }
            }
        } catch (Exception ex) {
            log.debug("Malformed WebSocket message from user {}: {}", userId, ex.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        RealtimeSessionRegistry.DisconnectInfo info = registry.unregister(session);
        if (info.userId() != null && !info.userHasOtherSessions()) {
            KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
            if (kaiwa != null) {
                try {
                    kaiwa.handleUserDisconnected(info.userId());
                } catch (Exception ex) {
                    log.debug("Disconnect cleanup error for user {}: {}", info.userId(), ex.getMessage());
                }
            }
        }
    }

    private void handleKaiwaSubscribe(WebSocketSession session, Long userId, long roomId) {
        if (roomId <= 0) return;
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa != null && kaiwa.canSubscribe(roomId, userId)) {
            registry.subscribeKaiwaRoom(session.getId(), roomId);
        }
    }

    private void handleWebRtcSignaling(Long senderId, String type, JsonNode payload) {
        if (!SIGNALING_TYPES.contains(type)) return;
        long roomId = payload.path("roomId").asLong(-1);
        long targetUserId = payload.path("targetUserId").asLong(-1);
        if (roomId <= 0 || targetUserId <= 0 || targetUserId == senderId) return;

        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa == null || !kaiwa.isApprovedMember(roomId, senderId) || !kaiwa.isApprovedMember(roomId, targetUserId)) {
            log.debug("Dropped {} in room {} from {} to {} (membership check failed)", type, roomId, senderId, targetUserId);
            return;
        }

        Map<String, Object> relay = new LinkedHashMap<>();
        relay.put("type", type);
        relay.put("roomId", roomId);
        relay.put("fromUserId", senderId);
        relay.put("fromName", kaiwa.displayNameFor(roomId, senderId));
        if (!payload.path("sdp").isMissingNode() && !payload.path("sdp").isNull()) {
            relay.put("sdp", objectMapper.convertValue(payload.path("sdp"), Object.class));
        }
        if (!payload.path("candidate").isMissingNode() && !payload.path("candidate").isNull()) {
            relay.put("candidate", objectMapper.convertValue(payload.path("candidate"), Object.class));
        }
        if (!"webrtc-ice".equals(type)) {
            log.info("Relaying {} in room {} from user {} to user {}", type, roomId, senderId, targetUserId);
        }
        registry.sendToUser(targetUserId, relay);
    }

    private void handlePeerReady(WebSocketSession session, Long userId, JsonNode payload) {
        long roomId = payload.path("roomId").asLong(-1);
        if (roomId <= 0) return;
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa == null || !kaiwa.isApprovedMember(roomId, userId)) return;

        registry.subscribeKaiwaRoom(session.getId(), roomId);
        registry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-peer-ready",
                "roomId", roomId,
                "userId", userId,
                "name", kaiwa.displayNameFor(roomId, userId),
                "micOn", payload.path("micOn").asBoolean(true),
                "camOn", payload.path("camOn").asBoolean(false),
                "screenSharing", payload.path("screenSharing").asBoolean(false),
                "handRaised", payload.path("handRaised").asBoolean(false)
        ), userId);
    }

    private void handleMediaState(Long userId, JsonNode payload) {
        long roomId = payload.path("roomId").asLong(-1);
        if (roomId <= 0) return;
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa == null || !kaiwa.isApprovedMember(roomId, userId)) return;

        registry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-media-state",
                "roomId", roomId,
                "userId", userId,
                "micOn", payload.path("micOn").asBoolean(true),
                "camOn", payload.path("camOn").asBoolean(true),
                "screenSharing", payload.path("screenSharing").asBoolean(false),
                "handRaised", payload.path("handRaised").asBoolean(false)
        ), userId);
    }

    private void handleHandRaise(Long userId, JsonNode payload) {
        long roomId = payload.path("roomId").asLong(-1);
        if (roomId <= 0) return;
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa == null || !kaiwa.isApprovedMember(roomId, userId)) return;

        registry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-hand-raise",
                "roomId", roomId,
                "userId", userId,
                "name", kaiwa.displayNameFor(roomId, userId),
                "raised", payload.path("raised").asBoolean(false)
        ), null);
    }

    private void handleKaiwaSubtitle(Long userId, JsonNode payload) {
        long roomId = payload.path("roomId").asLong(-1);
        String text = safeText(payload.path("text").asString(""), 240);
        if (roomId <= 0 || text.isBlank()) return;
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa == null || !kaiwa.isApprovedMember(roomId, userId)) return;

        registry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-subtitle",
                "roomId", roomId,
                "senderId", userId,
                "senderName", kaiwa.displayNameFor(roomId, userId),
                "text", text,
                "isFinal", payload.path("isFinal").asBoolean(false)
        ), null);
    }

    private void handleKaiwaChat(Long userId, JsonNode payload) {
        long roomId = payload.path("roomId").asLong(-1);
        String msg = safeText(payload.path("message").asString(""), 800);
        if (roomId <= 0 || msg.isBlank()) return;
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa == null || !kaiwa.isApprovedMember(roomId, userId)) return;

        registry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-chat",
                "roomId", roomId,
                "senderId", userId,
                "senderName", kaiwa.displayNameFor(roomId, userId),
                "message", msg,
                "sentAt", Instant.now().toString()
        ), null);
    }

    private void handleKaiwaReaction(Long userId, JsonNode payload) {
        long roomId = payload.path("roomId").asLong(-1);
        String emoji = safeText(payload.path("emoji").asString("👏"), 16);
        if (roomId <= 0 || emoji.isBlank()) return;
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa == null || !kaiwa.isApprovedMember(roomId, userId)) return;

        registry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-reaction",
                "roomId", roomId,
                "senderId", userId,
                "senderName", kaiwa.displayNameFor(roomId, userId),
                "emoji", emoji
        ), null);
    }

    private void handleKaiwaTopic(Long userId, JsonNode payload) {
        long roomId = payload.path("roomId").asLong(-1);
        if (roomId <= 0 || payload.path("topic").isMissingNode()) return;
        KaiwaService kaiwa = kaiwaServiceProvider.getIfAvailable();
        if (kaiwa == null || !kaiwa.isApprovedMember(roomId, userId)) return;

        Map<String, Object> msg = new LinkedHashMap<>();
        msg.put("type", "kaiwa-topic");
        msg.put("roomId", roomId);
        msg.put("senderId", userId);
        msg.put("senderName", kaiwa.displayNameFor(roomId, userId));
        msg.put("topic", objectMapper.convertValue(payload.path("topic"), Object.class));
        registry.broadcastToKaiwaRoom(roomId, msg, null);
    }

    private static Long extractUserId(WebSocketSession session) {
        Object attr = session.getAttributes().get("userId");
        if (attr instanceof Long id) return id;
        if (attr instanceof Number num) return num.longValue();
        return null;
    }

    private static String safeText(String raw, int max) {
        if (raw == null) return "";
        String t = raw.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }
}
