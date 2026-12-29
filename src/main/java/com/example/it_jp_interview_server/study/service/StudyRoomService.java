package com.example.it_jp_interview_server.study.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.kaiwa.realtime.RealtimeSessionRegistry;
import com.example.it_jp_interview_server.study.domain.StudyRoom;
import com.example.it_jp_interview_server.study.domain.StudyRoomMember;
import com.example.it_jp_interview_server.study.persistence.StudyRoomMemberRepository;
import com.example.it_jp_interview_server.study.persistence.StudyRoomRepository;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StudyRoomService {
    private static final Logger log = LoggerFactory.getLogger(StudyRoomService.class);
    private static final Duration PRESENCE_TIMEOUT = Duration.ofSeconds(90);
    private static final Duration EMPTY_ROOM_GRACE = Duration.ofSeconds(120);
    private final AtomicBoolean cleanupRunning = new AtomicBoolean(false);
    private static final List<String> JP_STATIONS = List.of(
            "tokyo", "yokohama", "shizuoka", "nagoya", "kyoto", "osaka", "hiroshima", "fukuoka"
    );
    private static final List<String> VN_STATIONS = List.of(
            "hanoi", "ninhbinh", "vinh", "hue", "danang", "nhatrang", "dalat", "saigon"
    );
    private final StudyRoomRepository roomRepository;
    private final StudyRoomMemberRepository memberRepository;
    private final RealtimeSessionRegistry realtimeRegistry;
    private final String cartoMapApiKey;

    public StudyRoomService(
            StudyRoomRepository roomRepository,
            StudyRoomMemberRepository memberRepository,
            RealtimeSessionRegistry realtimeRegistry,
            @Value("${app.map.carto-api-key:}") String cartoMapApiKey
    ) {
        this.roomRepository = roomRepository;
        this.memberRepository = memberRepository;
        this.realtimeRegistry = realtimeRegistry;
        this.cartoMapApiKey = cartoMapApiKey == null ? "" : cartoMapApiKey.trim();
    }

    @Transactional
    public Map<String, Object> create(String name, int goalHours, AppUser user) {
        return create(name, goalHours, "JP", "tokyo", "osaka", user);
    }

    @Transactional
    public Map<String, Object> create(
            String name,
            int goalHours,
            String mapCountry,
            String originStation,
            String destinationStation,
            AppUser user
    ) {
        String country = (mapCountry == null || mapCountry.isBlank()) ? "JP" : mapCountry.trim().toUpperCase();
        if (!"JP".equals(country) && !"VN".equals(country)) {
            throw new StudyRoomException(HttpStatus.BAD_REQUEST, "Bản đồ phải là Nhật Bản (JP) hoặc Việt Nam (VN).");
        }
        List<String> validStations = "VN".equals(country) ? VN_STATIONS : JP_STATIONS;
        String defaultOrigin = "VN".equals(country) ? "hanoi" : "tokyo";
        String defaultDest = "VN".equals(country) ? "saigon" : "osaka";
        String origin = (originStation == null || originStation.isBlank()) ? defaultOrigin : originStation.trim().toLowerCase();
        String dest = (destinationStation == null || destinationStation.isBlank()) ? defaultDest : destinationStation.trim().toLowerCase();
        if (!validStations.contains(origin) || !validStations.contains(dest)) {
            throw new StudyRoomException(HttpStatus.BAD_REQUEST, "Ga đi hoặc ga đến không hợp lệ cho bản đồ đã chọn.");
        }
        if (origin.equals(dest)) {
            throw new StudyRoomException(HttpStatus.BAD_REQUEST, "Điểm đi và điểm đến phải khác nhau.");
        }
        StudyRoom room = roomRepository.save(new StudyRoom(name, user.getId(), goalHours, country, origin, dest));
        return roomSummary(room, Instant.now());
    }

    @Transactional
    public List<Map<String, Object>> listRooms() {
        Instant now = Instant.now();
        List<Map<String, Object>> result = new ArrayList<>();
        for (StudyRoom room : roomRepository.findTop100ByOrderByCreatedAtDesc()) {
            List<StudyRoomMember> members = expireStaleMembers(room.getId(), now);
            if (deleteIfEmptyWithMembers(room, members, now, false)) {
                continue;
            }
            if (room.syncExpiredTimer(now)) {
                roomRepository.save(room);
            }
            result.add(roomSummaryWithMembers(room, members, now));
        }
        return result;
    }

    @Scheduled(fixedDelay = 60000)
    @Transactional
    public void cleanupEmptyRooms() {
        if (!cleanupRunning.compareAndSet(false, true)) {
            return;
        }
        long startedAt = System.nanoTime();
        int checked = 0;
        int deleted = 0;
        try {
            List<StudyRoom> rooms = roomRepository.findAll();
            if (rooms.isEmpty()) {
                return;
            }
            Instant now = Instant.now();
            for (StudyRoom room : rooms) {
                checked++;
                List<StudyRoomMember> members = expireStaleMembers(room.getId(), now);
                if (deleteIfEmptyWithMembers(room, members, now, false)) {
                    deleted++;
                }
            }
            if (deleted > 0) {
                long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000L;
                log.info("SCHEDULED [study-room-cleanup] checked={} deleted={} unchanged={} duration={}ms",
                        checked, deleted, checked - deleted, elapsedMs);
            }
        } finally {
            cleanupRunning.set(false);
        }
    }

    @Transactional
    public Map<String, Object> join(Long roomId, AppUser user) {
        StudyRoom room = findRoom(roomId);
        Instant now = Instant.now();
        cleanupStaleMembers(roomId, now);
        StudyRoomMember member = memberRepository.findByRoomIdAndUserId(roomId, user.getId())
                .orElseGet(() -> new StudyRoomMember(roomId, user.getId(), user.getDisplayName()));
        member.join(user.getDisplayName(), now);
        memberRepository.save(member);
        if (room.syncExpiredTimer(now)) {
            roomRepository.save(room);
        }
        Map<String, Object> details = roomDetails(room, user.getId(), now);
        broadcastRoomSnapshot(room, now);
        return details;
    }

    @Transactional
    public Map<String, Object> details(Long roomId, Long userId) {
        StudyRoom room = findRoom(roomId);
        Instant now = Instant.now();
        cleanupStaleMembers(roomId, now);
        memberRepository.findByRoomIdAndUserId(roomId, userId).filter(StudyRoomMember::isActive)
                .ifPresent(member -> {
                    member.heartbeat(now);
                    memberRepository.save(member);
                });
        if (room.syncExpiredTimer(now)) {
            roomRepository.save(room);
        }
        return roomDetails(room, userId, now);
    }

    @Transactional
    public Map<String, Object> leave(Long roomId, Long userId) {
        StudyRoom room = findRoom(roomId);
        Instant now = Instant.now();
        memberRepository.findByRoomIdAndUserId(roomId, userId).ifPresent(member -> {
            member.leave(now);
            memberRepository.save(member);
        });
        boolean deleted = deleteIfEmpty(room, now, true);
        if (!deleted) {
            broadcastRoomSnapshot(room, now);
        }
        return Map.of("left", true, "roomDeleted", deleted);
    }

    @Transactional
    public Map<String, Object> updateTimer(Long roomId, Long userId, boolean running, long seconds) {
        StudyRoom room = findRoom(roomId);
        if (memberRepository.findByRoomIdAndUserId(roomId, userId).filter(StudyRoomMember::isActive).isEmpty()) {
            throw new StudyRoomException(HttpStatus.FORBIDDEN, "Hãy vào phòng trước khi điều khiển đồng hồ chung.");
        }
        Instant now = Instant.now();
        room.syncExpiredTimer(now);
        if (running) {
            if (seconds < 60 || seconds > 4 * 60 * 60) {
                throw new StudyRoomException(HttpStatus.BAD_REQUEST, "Thời lượng đồng hồ phải từ 1 phút đến 4 giờ.");
            }
            boolean resuming = room.getTimerEndsAt() == null
                    && room.getTimerRemainingSeconds() > 0
                    && Math.abs(seconds - room.getTimerRemainingSeconds()) <= 2;
            room.startTimer(seconds, legSpanFor(room), resuming, now);
        } else {
            room.pauseTimer(now);
        }
        roomRepository.save(room);
        Map<String, Object> details = roomDetails(room, userId, now);
        broadcastRoomSnapshot(room, now);
        return details;
    }

    private StudyRoom findRoom(Long roomId) {
        return roomRepository.findById(roomId)
                .orElseThrow(() -> new StudyRoomException(HttpStatus.NOT_FOUND, "Không tìm thấy phòng học."));
    }

    private boolean deleteIfEmpty(StudyRoom room, Instant now, boolean forceWhenZeroActive) {
        List<StudyRoomMember> members = expireStaleMembers(room.getId(), now);
        return deleteIfEmptyWithMembers(room, members, now, forceWhenZeroActive);
    }

    private boolean deleteIfEmptyWithMembers(StudyRoom room, List<StudyRoomMember> members, Instant now, boolean forceWhenZeroActive) {
        long activeCount = members.stream().filter(StudyRoomMember::isActive).count();
        if (activeCount > 0) {
            return false;
        }
        boolean shouldDelete = forceWhenZeroActive
                || !members.isEmpty()
                || room.getCreatedAt().plus(EMPTY_ROOM_GRACE).isBefore(now);
        if (!shouldDelete) {
            return false;
        }
        memberRepository.deleteAllByRoomId(room.getId());
        roomRepository.deleteById(room.getId());
        realtimeRegistry.broadcastToStudyRoom(room.getId(), Map.of(
                "type", "study-room-deleted",
                "roomId", room.getId()
        ));
        realtimeRegistry.clearStudyRoom(room.getId());
        return true;
    }

    private void cleanupStaleMembers(Long roomId, Instant now) {
        expireStaleMembers(roomId, now);
    }

    private List<StudyRoomMember> expireStaleMembers(Long roomId, Instant now) {
        List<StudyRoomMember> all = memberRepository.findAllByRoomId(roomId);
        List<StudyRoomMember> stale = all.stream()
                .filter(StudyRoomMember::isActive)
                .filter(member -> member.getLastSeenAt() == null
                        || member.getLastSeenAt().plus(PRESENCE_TIMEOUT).isBefore(now))
                .toList();
        if (!stale.isEmpty()) {
            stale.forEach(StudyRoomMember::expire);
            memberRepository.saveAll(stale);
        }
        return all;
    }

    private double legSpanFor(StudyRoom room) {
        List<String> stations = "VN".equalsIgnoreCase(room.getMapCountry()) ? VN_STATIONS : JP_STATIONS;
        int i1 = stations.indexOf(room.getOriginStation());
        int i2 = stations.indexOf(room.getDestinationStation());
        int segCount = Math.max(1, Math.abs((i2 >= 0 ? i2 : stations.size() - 1) - (i1 >= 0 ? i1 : 0)));
        return 1.0 / segCount;
    }

    private void broadcastRoomSnapshot(StudyRoom room, Instant now) {
        Map<String, Object> payload = new LinkedHashMap<>(roomDetails(room, null, now));
        payload.put("type", "study-room-update");
        payload.put("roomId", room.getId());
        realtimeRegistry.broadcastToStudyRoom(room.getId(), payload);
    }

    private Map<String, Object> roomSummary(StudyRoom room, Instant now) {
        List<StudyRoomMember> members = expireStaleMembers(room.getId(), now);
        return roomSummaryWithMembers(room, members, now);
    }

    private Map<String, Object> roomSummaryWithMembers(StudyRoom room, List<StudyRoomMember> members, Instant now) {
        long activeCount = members.stream().filter(StudyRoomMember::isActive).count();
        long totalSeconds = members.stream().mapToLong(member -> member.secondsStudied(now)).sum();
        double liveProgress = room.computeLiveRouteProgress(now);
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("id", room.getId());
        summary.put("name", room.getName());
        summary.put("goalHours", room.getGoalHours());
        summary.put("mapCountry", room.getMapCountry());
        summary.put("originStation", room.getOriginStation());
        summary.put("destinationStation", room.getDestinationStation());
        summary.put("activeCount", activeCount);
        summary.put("totalStudySeconds", totalSeconds);
        summary.put("progressPercent", Math.min(100.0, liveProgress * 100.0));
        summary.put("routeProgress", liveProgress);
        summary.put("timerRunning", room.getTimerEndsAt() != null && room.getTimerEndsAt().isAfter(now));
        summary.put("createdAt", room.getCreatedAt());
        return summary;
    }

    private Map<String, Object> roomDetails(StudyRoom room, Long userId, Instant now) {
        List<StudyRoomMember> members = expireStaleMembers(room.getId(), now);
        List<Map<String, Object>> leaderboard = members.stream()
                .map(member -> memberSummary(member, now))
                .sorted(Comparator.comparingLong((Map<String, Object> entry) -> (long) entry.get("studySeconds")).reversed()
                        .thenComparing(entry -> String.valueOf(entry.get("name")), String.CASE_INSENSITIVE_ORDER))
                .toList();
        long totalSeconds = leaderboard.stream().mapToLong(entry -> (long) entry.get("studySeconds")).sum();
        long timerSeconds = room.getTimerEndsAt() == null
                ? room.getTimerRemainingSeconds()
                : Math.max(0, room.getTimerEndsAt().getEpochSecond() - now.getEpochSecond());
        boolean isRunning = room.getTimerEndsAt() != null && timerSeconds > 0;
        long timerDuration = room.getTimerDurationSeconds() != null && room.getTimerDurationSeconds() > 0
                ? room.getTimerDurationSeconds()
                : Math.max(timerSeconds, 25L * 60);
        double liveProgress = room.computeLiveRouteProgress(now);

        Map<String, Object> details = new LinkedHashMap<>(roomSummaryWithMembers(room, members, now));
        details.put("members", leaderboard);
        details.put("myUserId", userId);
        details.put("myActive", userId != null && members.stream()
                .filter(m -> m.getUserId().equals(userId))
                .map(StudyRoomMember::isActive).findFirst().orElse(false));
        details.put("timerRunning", isRunning);
        details.put("timerSeconds", timerSeconds);
        details.put("timerDurationSeconds", timerDuration);
        details.put("timerEndsAtEpochMs", isRunning ? room.getTimerEndsAt().toEpochMilli() : 0L);
        details.put("routeProgress", liveProgress);
        details.put("timerStartProgress", room.getTimerStartProgressValue());
        details.put("timerTargetProgress", room.getTimerTargetProgressValue());
        details.put("progressPercent", Math.min(100.0, liveProgress * 100.0));
        details.put("totalStudySeconds", totalSeconds);
        details.put("serverNowEpochMs", now.toEpochMilli());
        details.put("mapApiKey", cartoMapApiKey);
        return details;
    }

    private Map<String, Object> memberSummary(StudyRoomMember member, Instant now) {
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("userId", member.getUserId());
        summary.put("name", member.getDisplayName());
        summary.put("studySeconds", member.secondsStudied(now));
        summary.put("active", member.isActive());
        return summary;
    }

    public static class StudyRoomException extends RuntimeException {
        private final HttpStatus status;

        public StudyRoomException(HttpStatus status, String message) {
            super(message);
            this.status = status;
        }

        public HttpStatus getStatus() {
            return status;
        }
    }
}
