package com.example.it_jp_interview_server.kaiwa.realtime;

import java.util.Collections;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.ObjectMapper;

@Component
public class RealtimeSessionRegistry {
    private static final Logger log = LoggerFactory.getLogger(RealtimeSessionRegistry.class);

    public record DisconnectInfo(
            Long userId,
            Set<Long> studyRoomIds,
            Set<Long> kaiwaRoomIds,
            boolean userHasOtherSessions
    ) {
    }

    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<String, WebSocketSession> sessionsById = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Long> userIdBySessionId = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, Set<String>> sessionIdsByUserId = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, Set<String>> studyRoomSubscribers = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, Set<String>> kaiwaRoomSubscribers = new ConcurrentHashMap<>();

    public RealtimeSessionRegistry(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public void register(WebSocketSession session, Long userId) {
        if (session == null || userId == null) return;
        sessionsById.put(session.getId(), session);
        userIdBySessionId.put(session.getId(), userId);
        sessionIdsByUserId.computeIfAbsent(userId, ignored -> ConcurrentHashMap.newKeySet()).add(session.getId());
    }

    public DisconnectInfo unregister(WebSocketSession session) {
        if (session == null) {
            return new DisconnectInfo(null, Set.of(), Set.of(), false);
        }
        String sessionId = session.getId();
        sessionsById.remove(sessionId);
        Long userId = userIdBySessionId.remove(sessionId);

        boolean userHasOtherSessions = false;
        if (userId != null) {
            Set<String> userSessions = sessionIdsByUserId.get(userId);
            if (userSessions != null) {
                userSessions.remove(sessionId);
                if (userSessions.isEmpty()) {
                    sessionIdsByUserId.remove(userId, userSessions);
                } else {
                    userHasOtherSessions = true;
                }
            }
        }

        Set<Long> studyRooms = removeFromRooms(studyRoomSubscribers, sessionId);
        Set<Long> kaiwaRooms = removeFromRooms(kaiwaRoomSubscribers, sessionId);
        return new DisconnectInfo(userId, studyRooms, kaiwaRooms, userHasOtherSessions);
    }

    public void subscribeStudyRoom(String sessionId, Long roomId) {
        if (sessionId == null || roomId == null) return;
        studyRoomSubscribers.computeIfAbsent(roomId, ignored -> ConcurrentHashMap.newKeySet()).add(sessionId);
    }

    public void unsubscribeStudyRoom(String sessionId, Long roomId) {
        if (sessionId == null || roomId == null) return;
        Set<String> set = studyRoomSubscribers.get(roomId);
        if (set != null) {
            set.remove(sessionId);
            if (set.isEmpty()) studyRoomSubscribers.remove(roomId, set);
        }
    }

    public void subscribeKaiwaRoom(String sessionId, Long roomId) {
        if (sessionId == null || roomId == null) return;
        kaiwaRoomSubscribers.computeIfAbsent(roomId, ignored -> ConcurrentHashMap.newKeySet()).add(sessionId);
    }

    public void unsubscribeKaiwaRoom(String sessionId, Long roomId) {
        if (sessionId == null || roomId == null) return;
        Set<String> set = kaiwaRoomSubscribers.get(roomId);
        if (set != null) {
            set.remove(sessionId);
            if (set.isEmpty()) kaiwaRoomSubscribers.remove(roomId, set);
        }
    }

    public void clearStudyRoom(Long roomId) {
        if (roomId != null) studyRoomSubscribers.remove(roomId);
    }

    public void clearKaiwaRoom(Long roomId) {
        if (roomId != null) kaiwaRoomSubscribers.remove(roomId);
    }

    public void sendToSession(String sessionId, Map<String, Object> payload) {
        if (sessionId == null || payload == null) return;
        WebSocketSession session = sessionsById.get(sessionId);
        if (session == null || !session.isOpen()) return;
        try {
            String json = objectMapper.writeValueAsString(payload);
            synchronized (session) {
                if (session.isOpen()) {
                    session.sendMessage(new TextMessage(json));
                }
            }
        } catch (Exception ex) {
            log.debug("Failed to send WebSocket message to session {}: {}", sessionId, ex.getMessage());
        }
    }

    public void sendToUser(Long userId, Map<String, Object> payload) {
        if (userId == null || payload == null) return;
        Set<String> sessionIds = sessionIdsByUserId.getOrDefault(userId, Collections.emptySet());
        for (String sessionId : Set.copyOf(sessionIds)) {
            sendToSession(sessionId, payload);
        }
    }

    public void broadcastAll(Map<String, Object> payload) {
        if (payload == null || sessionsById.isEmpty()) return;
        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (Exception ex) {
            log.debug("Failed to serialize broadcast payload: {}", ex.getMessage());
            return;
        }
        TextMessage textMessage = new TextMessage(json);
        for (WebSocketSession session : sessionsById.values()) {
            if (session == null || !session.isOpen()) continue;
            try {
                synchronized (session) {
                    if (session.isOpen()) {
                        session.sendMessage(textMessage);
                    }
                }
            } catch (Exception ex) {
                log.debug("Failed to broadcast WebSocket message to session {}: {}", session.getId(), ex.getMessage());
            }
        }
    }

    public void broadcastToStudyRoom(Long roomId, Map<String, Object> payload) {
        if (roomId == null || payload == null) return;
        Set<String> sessionIds = studyRoomSubscribers.getOrDefault(roomId, Collections.emptySet());
        for (String sessionId : Set.copyOf(sessionIds)) {
            sendToSession(sessionId, payload);
        }
    }

    public void broadcastToKaiwaRoom(Long roomId, Map<String, Object> payload, Long excludeUserId) {
        if (roomId == null || payload == null) return;
        Set<String> sessionIds = kaiwaRoomSubscribers.getOrDefault(roomId, Collections.emptySet());
        for (String sessionId : Set.copyOf(sessionIds)) {
            Long uid = userIdBySessionId.get(sessionId);
            if (excludeUserId != null && excludeUserId.equals(uid)) continue;
            sendToSession(sessionId, payload);
        }
    }

    public int onlineUserCount() {
        return sessionIdsByUserId.size();
    }

    private Set<Long> removeFromRooms(ConcurrentHashMap<Long, Set<String>> roomMap, String sessionId) {
        Set<Long> affected = new HashSet<>();
        for (Map.Entry<Long, Set<String>> entry : roomMap.entrySet()) {
            Set<String> set = entry.getValue();
            if (set.remove(sessionId)) {
                affected.add(entry.getKey());
                if (set.isEmpty()) {
                    roomMap.remove(entry.getKey(), set);
                }
            }
        }
        return affected;
    }
}
