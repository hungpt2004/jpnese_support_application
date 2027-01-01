package com.example.it_jp_interview_server.kaiwa.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.ai.service.OpenAiService;
import com.example.it_jp_interview_server.gamification.domain.UserRewardWallet;
import com.example.it_jp_interview_server.gamification.persistence.UserRewardWalletRepository;
import com.example.it_jp_interview_server.kaiwa.domain.KaiwaBooking;
import com.example.it_jp_interview_server.kaiwa.domain.KaiwaRoom;
import com.example.it_jp_interview_server.kaiwa.domain.KaiwaRoomMember;
import com.example.it_jp_interview_server.kaiwa.domain.UserKaiwaWallet;
import com.example.it_jp_interview_server.kaiwa.persistence.KaiwaBookingRepository;
import com.example.it_jp_interview_server.kaiwa.persistence.KaiwaRoomMemberRepository;
import com.example.it_jp_interview_server.kaiwa.persistence.KaiwaRoomRepository;
import com.example.it_jp_interview_server.kaiwa.persistence.UserKaiwaWalletRepository;
import com.example.it_jp_interview_server.kaiwa.realtime.RealtimeSessionRegistry;
import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.shared.support.TextSupport;
import com.example.it_jp_interview_server.vocabulary.persistence.ExternalSyncStateRepository;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class KaiwaService {
    private static final String CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final SecureRandom RANDOM = new SecureRandom();

    public record CelebrityProfile(
            String code,
            String name,
            String nameJa,
            String role,
            String specialty,
            String jlptFocus,
            double rating,
            int sessionsCount,
            int feePer15Min,
            String avatarEmoji,
            String accentColor,
            String greetingJa,
            String greetingReading,
            String greetingVi,
            List<String> followUps
    ) {
    }

    public record TopicCard(
            String id,
            String level,
            String title,
            String titleJa,
            String promptJa,
            String reading,
            String promptVi
    ) {
    }

    private record MatchTicket(
            Long userId,
            String displayName,
            String jlptLevel,
            String callMode,
            String topic,
            long startedAtEpochMs
    ) {
    }

    private final KaiwaRoomRepository roomRepository;
    private final KaiwaRoomMemberRepository memberRepository;
    private final UserKaiwaWalletRepository walletRepository;
    private final KaiwaBookingRepository bookingRepository;
    private final UserRewardWalletRepository rewardWalletRepository;
    private final RealtimeSessionRegistry realtimeRegistry;
    private final OpenAiService openAiService;
    private final KaiwaRtcConfigSupport rtcConfigSupport;

    private final Object matchLock = new Object();
    private final List<MatchTicket> waitingQueue = new ArrayList<>();

    public KaiwaService(
            KaiwaRoomRepository roomRepository,
            KaiwaRoomMemberRepository memberRepository,
            UserKaiwaWalletRepository walletRepository,
            KaiwaBookingRepository bookingRepository,
            UserRewardWalletRepository rewardWalletRepository,
            RealtimeSessionRegistry realtimeRegistry,
            OpenAiService openAiService,
            ExternalHttpFetchService httpFetchService,
            ExternalSyncStateRepository syncStateRepository,
            @Value("${app.rtc.stun-urls:stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun2.l.google.com:19302}") String stunUrlsRaw,
            @Value("${app.rtc.turn-url:}") String turnUrl,
            @Value("${app.rtc.turn-username:}") String turnUsername,
            @Value("${app.rtc.turn-credential:}") String turnCredential,
            @Value("${app.rtc.turn-credentials-url:}") String turnCredentialsUrl,
            @Value("${app.rtc.sfu-mode:auto}") String sfuMode,
            @Value("${app.rtc.sfu-url:}") String sfuUrl,
            @Value("${app.rtc.max-p2p-peers:4}") int maxP2pPeers
    ) {
        this.roomRepository = roomRepository;
        this.memberRepository = memberRepository;
        this.walletRepository = walletRepository;
        this.bookingRepository = bookingRepository;
        this.rewardWalletRepository = rewardWalletRepository;
        this.realtimeRegistry = realtimeRegistry;
        this.openAiService = openAiService;
        this.rtcConfigSupport = new KaiwaRtcConfigSupport(
                httpFetchService, syncStateRepository,
                stunUrlsRaw, turnUrl, turnUsername, turnCredential,
                turnCredentialsUrl, sfuMode, sfuUrl, maxP2pPeers
        );
    }

    /**
     * Lightweight config check used by /api/health so health probes NEVER trigger outbound HTTP calls.
     */
    public boolean isTurnConfigured() {
        return rtcConfigSupport.isTurnConfigured();
    }

    public Map<String, Object> rtcConfig() {
        return rtcConfigSupport.rtcConfig();
    }

    @Transactional
    public Map<String, Object> hub(Long userId) {
        UserKaiwaWallet wallet = getOrCreateWallet(userId);
        int rewardPoints = rewardWalletRepository.findByUserId(userId).map(UserRewardWallet::getPointsBalance).orElse(0);

        List<Map<String, Object>> groupRooms = roomRepository.findAllByActiveTrueAndRoomTypeOrderByCreatedAtDesc(KaiwaRoom.TYPE_GROUP)
                .stream()
                .map(room -> roomSummary(room, userId))
                .toList();

        List<Map<String, Object>> bookings = bookingRepository.findTop20ByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(this::bookingMap)
                .toList();

        int searchingCount;
        synchronized (matchLock) {
            searchingCount = waitingQueue.size();
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("coinBalance", wallet.getCoinBalance());
        result.put("totalSpent", wallet.getTotalSpent());
        result.put("rewardPointsBalance", rewardPoints);
        result.put("onlineCount", Math.max(1, realtimeRegistry.onlineUserCount()));
        result.put("searchingCount", searchingCount);
        result.put("celebrities", KaiwaCatalog.CELEBRITIES.stream().map(KaiwaCatalog::celebrityMap).toList());
        result.put("topics", KaiwaCatalog.TOPICS);
        result.put("rooms", groupRooms);
        result.put("bookings", bookings);
        return result;
    }

    @Transactional
    public Map<String, Object> createGroupRoom(
            AppUser user,
            String title,
            String topic,
            String jlptLevel,
            String callMode,
            int maxParticipants,
            boolean requiresApproval
    ) {
        String cleanTitle = limit(title, 120);
        if (cleanTitle.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tên phòng Kaiwa không được để trống.");
        }
        String cleanTopic = limit(topic == null || topic.isBlank() ? "Giao lưu tiếng Nhật tự do" : topic, 180);
        String level = normalizeLevel(jlptLevel, "N3");
        String mode = normalizeCallMode(callMode);
        int cap = Math.max(2, Math.min(10, maxParticipants));

        KaiwaRoom room = roomRepository.save(new KaiwaRoom(
                generateRoomCode(),
                cleanTitle,
                cleanTopic,
                level,
                KaiwaRoom.TYPE_GROUP,
                mode,
                user.getId(),
                user.getDisplayName(),
                cap,
                requiresApproval,
                null
        ));
        memberRepository.save(new KaiwaRoomMember(
                room.getId(), user.getId(), user.getDisplayName(), KaiwaRoomMember.STATUS_APPROVED
        ));
        return roomDetails(room, user.getId());
    }

    @Transactional
    public Map<String, Object> requestJoinByCode(String code, AppUser user) {
        String cleanCode = code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
        if (cleanCode.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy nhập mã phòng Kaiwa.");
        }
        KaiwaRoom room = roomRepository.findByRoomCodeIgnoreCaseAndActiveTrue(cleanCode)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy phòng Kaiwa với mã này hoặc phòng đã đóng."));
        return requestJoinRoom(room.getId(), user);
    }

    @Transactional
    public Map<String, Object> requestJoinRoom(Long roomId, AppUser user) {
        KaiwaRoom room = requireActiveRoom(roomId);
        Optional<KaiwaRoomMember> existingOpt = memberRepository.findByRoomIdAndUserId(roomId, user.getId());
        if (existingOpt.isPresent() && KaiwaRoomMember.STATUS_KICKED.equals(existingOpt.get().getStatus())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Chủ phòng đã mời bạn ra khỏi phòng này.");
        }

        boolean alreadyApproved = existingOpt.isPresent()
                && KaiwaRoomMember.STATUS_APPROVED.equals(existingOpt.get().getStatus());
        if (alreadyApproved || room.getHostUserId().equals(user.getId())) {
            KaiwaRoomMember m = existingOpt.orElseGet(
                    () -> new KaiwaRoomMember(roomId, user.getId(), user.getDisplayName(), KaiwaRoomMember.STATUS_APPROVED));
            m.setDisplayName(user.getDisplayName());
            m.setStatus(KaiwaRoomMember.STATUS_APPROVED);
            memberRepository.save(m);
            Map<String, Object> details = roomDetails(room, user.getId());
            return Map.of("status", "APPROVED", "room", details);
        }

        List<KaiwaRoomMember> approved = memberRepository.findAllByRoomIdAndStatus(roomId, KaiwaRoomMember.STATUS_APPROVED);
        if (approved.size() >= room.getMaxParticipants()) {
            throw new ApiException(HttpStatus.CONFLICT, "Phòng đã đủ số lượng thành viên.");
        }

        if (!room.isRequiresApproval()) {
            KaiwaRoomMember member = existingOpt.orElseGet(
                    () -> new KaiwaRoomMember(roomId, user.getId(), user.getDisplayName(), KaiwaRoomMember.STATUS_APPROVED));
            member.setDisplayName(user.getDisplayName());
            member.setStatus(KaiwaRoomMember.STATUS_APPROVED);
            memberRepository.save(member);

            realtimeRegistry.broadcastToKaiwaRoom(roomId, Map.of(
                    "type", "kaiwa-peer-joined",
                    "roomId", roomId,
                    "userId", user.getId(),
                    "name", user.getDisplayName(),
                    "initiatorUserId", user.getId()
            ), user.getId());
            broadcastRoomUpdated(room);
            return Map.of("status", "APPROVED", "room", roomDetails(room, user.getId()));
        }

        KaiwaRoomMember pending = existingOpt.orElseGet(
                () -> new KaiwaRoomMember(roomId, user.getId(), user.getDisplayName(), KaiwaRoomMember.STATUS_PENDING));
        pending.setDisplayName(user.getDisplayName());
        pending.setStatus(KaiwaRoomMember.STATUS_PENDING);
        memberRepository.save(pending);

        realtimeRegistry.sendToUser(room.getHostUserId(), Map.of(
                "type", "kaiwa-join-request",
                "roomId", roomId,
                "roomTitle", room.getTitle(),
                "requester", Map.of(
                        "userId", user.getId(),
                        "name", user.getDisplayName(),
                        "requestedAt", Instant.now().toString()
                )
        ));
        broadcastRoomUpdatedToHost(room);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", "PENDING");
        result.put("room", roomSummary(room, user.getId()));
        return result;
    }

    @Transactional
    public Map<String, Object> approveMember(Long roomId, Long hostUserId, Long targetUserId) {
        KaiwaRoom room = requireActiveRoom(roomId);
        requireHost(room, hostUserId);
        KaiwaRoomMember member = memberRepository.findByRoomIdAndUserId(roomId, targetUserId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu vào phòng."));
        if (KaiwaRoomMember.STATUS_KICKED.equals(member.getStatus())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Thành viên này đã bị xóa khỏi phòng.");
        }

        List<KaiwaRoomMember> approved = memberRepository.findAllByRoomIdAndStatus(roomId, KaiwaRoomMember.STATUS_APPROVED);
        if (!KaiwaRoomMember.STATUS_APPROVED.equals(member.getStatus()) && approved.size() >= room.getMaxParticipants()) {
            throw new ApiException(HttpStatus.CONFLICT, "Phòng đã đạt giới hạn tối đa thành viên.");
        }

        member.setStatus(KaiwaRoomMember.STATUS_APPROVED);
        memberRepository.save(member);

        Map<String, Object> targetDetails = roomDetails(room, targetUserId);
        realtimeRegistry.sendToUser(targetUserId, Map.of(
                "type", "kaiwa-join-approved",
                "roomId", roomId,
                "room", targetDetails
        ));
        realtimeRegistry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-peer-joined",
                "roomId", roomId,
                "userId", targetUserId,
                "name", member.getDisplayName(),
                "initiatorUserId", targetUserId
        ), targetUserId);
        broadcastRoomUpdated(room);

        return roomDetails(room, hostUserId);
    }

    @Transactional
    public Map<String, Object> rejectMember(Long roomId, Long hostUserId, Long targetUserId) {
        KaiwaRoom room = requireActiveRoom(roomId);
        requireHost(room, hostUserId);
        KaiwaRoomMember member = memberRepository.findByRoomIdAndUserId(roomId, targetUserId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu vào phòng."));
        member.setStatus(KaiwaRoomMember.STATUS_REJECTED);
        memberRepository.save(member);

        realtimeRegistry.sendToUser(targetUserId, Map.of(
                "type", "kaiwa-join-rejected",
                "roomId", roomId,
                "roomTitle", room.getTitle()
        ));
        broadcastRoomUpdatedToHost(room);
        return roomDetails(room, hostUserId);
    }

    @Transactional
    public Map<String, Object> kickMember(Long roomId, Long hostUserId, Long targetUserId) {
        KaiwaRoom room = requireActiveRoom(roomId);
        requireHost(room, hostUserId);
        if (Objects.equals(hostUserId, targetUserId)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Chủ phòng không thể tự xóa chính mình.");
        }
        KaiwaRoomMember member = memberRepository.findByRoomIdAndUserId(roomId, targetUserId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy thành viên trong phòng."));

        member.setStatus(KaiwaRoomMember.STATUS_KICKED);
        memberRepository.save(member);

        realtimeRegistry.sendToUser(targetUserId, Map.of(
                "type", "kaiwa-kicked",
                "roomId", roomId,
                "roomTitle", room.getTitle(),
                "reason", "Chủ phòng đã mời bạn ra khỏi phòng."
        ));
        realtimeRegistry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-peer-left",
                "roomId", roomId,
                "userId", targetUserId,
                "name", member.getDisplayName(),
                "kicked", true
        ), targetUserId);
        broadcastRoomUpdated(room);
        return roomDetails(room, hostUserId);
    }

    @Transactional
    public Map<String, Object> leaveRoom(Long roomId, Long userId) {
        Optional<KaiwaRoom> roomOpt = roomRepository.findById(roomId);
        if (roomOpt.isEmpty()) {
            return Map.of("left", true, "roomClosed", true);
        }
        KaiwaRoom room = roomOpt.get();
        memberRepository.findByRoomIdAndUserId(roomId, userId).ifPresent(member -> {
            if (!KaiwaRoomMember.STATUS_KICKED.equals(member.getStatus())) {
                member.setStatus(KaiwaRoomMember.STATUS_LEFT);
                memberRepository.save(member);
            }
        });

        List<KaiwaRoomMember> remaining = memberRepository.findAllByRoomIdAndStatus(roomId, KaiwaRoomMember.STATUS_APPROVED);
        if (remaining.isEmpty() || KaiwaRoom.TYPE_RANDOM.equals(room.getRoomType())) {
            closeRoomInternal(room, userId);
            return Map.of("left", true, "roomClosed", true);
        }

        if (Objects.equals(room.getHostUserId(), userId)) {
            KaiwaRoomMember nextHost = remaining.get(0);
            room.setHostUserId(nextHost.getUserId());
            room.setHostName(nextHost.getDisplayName());
            roomRepository.save(room);
        }

        realtimeRegistry.broadcastToKaiwaRoom(roomId, Map.of(
                "type", "kaiwa-peer-left",
                "roomId", roomId,
                "userId", userId,
                "kicked", false
        ), userId);
        broadcastRoomUpdated(room);
        return Map.of("left", true, "roomClosed", false);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getRoomDetails(Long roomId, Long userId) {
        KaiwaRoom room = requireActiveRoom(roomId);
        KaiwaRoomMember me = memberRepository.findByRoomIdAndUserId(roomId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "Bạn chưa tham gia phòng Kaiwa này."));
        if (KaiwaRoomMember.STATUS_KICKED.equals(me.getStatus())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Chủ phòng đã mời bạn ra khỏi phòng.");
        }
        if (!KaiwaRoomMember.STATUS_APPROVED.equals(me.getStatus())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Yêu cầu vào phòng của bạn đang chờ chủ phòng duyệt.");
        }
        return roomDetails(room, userId);
    }

    @Transactional
    public Map<String, Object> startRandomMatch(
            AppUser user,
            String jlptLevel,
            String callMode,
            String topic,
            Long avoidPartnerId
    ) {
        recentMatchesByUserId.remove(user.getId());
        String level = normalizeLevel(jlptLevel, "ANY");
        String mode = normalizeCallMode(callMode);
        String cleanTopic = limit(topic == null || topic.isBlank() ? KaiwaCatalog.pickRandomTopic(level, RANDOM).title() : topic, 180);

        MatchTicket matchedTicket = null;
        int queueSizeAfter;
        long nowMs = System.currentTimeMillis();

        synchronized (matchLock) {
            waitingQueue.removeIf(ticket -> Objects.equals(ticket.userId(), user.getId()));
            for (int i = 0; i < waitingQueue.size(); i++) {
                MatchTicket candidate = waitingQueue.get(i);
                if (Objects.equals(candidate.userId(), user.getId())) continue;
                if (avoidPartnerId != null && Objects.equals(candidate.userId(), avoidPartnerId) && waitingQueue.size() > 1) {
                    continue;
                }
                boolean levelCompatible = "ANY".equals(level)
                        || "ANY".equals(candidate.jlptLevel())
                        || level.equalsIgnoreCase(candidate.jlptLevel());
                if (levelCompatible) {
                    matchedTicket = waitingQueue.remove(i);
                    break;
                }
            }
            if (matchedTicket == null) {
                waitingQueue.add(new MatchTicket(user.getId(), user.getDisplayName(), level, mode, cleanTopic, nowMs));
            }
            queueSizeAfter = waitingQueue.size();
        }

        if (matchedTicket == null) {
            return Map.of(
                    "status", "SEARCHING",
                    "queueSize", queueSizeAfter,
                    "startedAtEpochMs", nowMs
            );
        }

        String matchedLevel = "ANY".equals(level) ? ("ANY".equals(matchedTicket.jlptLevel()) ? "N3" : matchedTicket.jlptLevel()) : level;
        TopicCard starter = KaiwaCatalog.pickRandomTopic(matchedLevel, RANDOM);
        String finalTopic = !matchedTicket.topic().isBlank() ? matchedTicket.topic() : starter.title();

        KaiwaRoom room = roomRepository.save(new KaiwaRoom(
                generateRoomCode(),
                "Kaiwa 1-1: " + matchedTicket.displayName() + " × " + user.getDisplayName(),
                finalTopic,
                matchedLevel,
                KaiwaRoom.TYPE_RANDOM,
                mode,
                matchedTicket.userId(),
                matchedTicket.displayName(),
                2,
                false,
                null
        ));
        memberRepository.save(new KaiwaRoomMember(
                room.getId(), matchedTicket.userId(), matchedTicket.displayName(), KaiwaRoomMember.STATUS_APPROVED
        ));
        memberRepository.save(new KaiwaRoomMember(
                room.getId(), user.getId(), user.getDisplayName(), KaiwaRoomMember.STATUS_APPROVED
        ));

        Long initiatorUserId = matchedTicket.userId();
        Map<String, Object> roomForFirst = roomDetails(room, matchedTicket.userId());
        roomForFirst.put("initiatorUserId", initiatorUserId);
        Map<String, Object> roomForSecond = roomDetails(room, user.getId());
        roomForSecond.put("initiatorUserId", initiatorUserId);

        Map<String, Object> firstPayload = Map.of(
                "type", "kaiwa-match-found",
                "room", roomForFirst,
                "initiatorUserId", initiatorUserId,
                "partner", Map.of("userId", user.getId(), "name", user.getDisplayName())
        );
        Map<String, Object> secondPayload = Map.of(
                "type", "kaiwa-match-found",
                "room", roomForSecond,
                "initiatorUserId", initiatorUserId,
                "partner", Map.of("userId", matchedTicket.userId(), "name", matchedTicket.displayName())
        );
        long expiresAt = System.currentTimeMillis() + 60_000L;
        recentMatchesByUserId.put(matchedTicket.userId(), new PendingMatch(firstPayload, expiresAt));
        Long firstUserId = matchedTicket.userId();
        Long secondUserId = user.getId();
        afterCommit(() -> {
            realtimeRegistry.sendToUser(firstUserId, firstPayload);
            realtimeRegistry.sendToUser(secondUserId, secondPayload);
        });

        return Map.of(
                "status", "MATCHED",
                "room", roomForSecond,
                "initiatorUserId", initiatorUserId,
                "partner", Map.of("userId", matchedTicket.userId(), "name", matchedTicket.displayName())
        );
    }

    public Map<String, Object> cancelRandomMatch(Long userId) {
        recentMatchesByUserId.remove(userId);
        synchronized (matchLock) {
            waitingQueue.removeIf(ticket -> Objects.equals(ticket.userId(), userId));
        }
        return Map.of("status", "CANCELLED");
    }

    private record PendingMatch(Map<String, Object> payload, long expiresAtEpochMs) {
    }

    private final java.util.concurrent.ConcurrentHashMap<Long, PendingMatch> recentMatchesByUserId =
            new java.util.concurrent.ConcurrentHashMap<>();

    private static void afterCommit(Runnable action) {
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            action.run();
                        }
                    });
        } else {
            action.run();
        }
    }

    public Map<String, Object> matchStatus(Long userId) {
        PendingMatch pending = recentMatchesByUserId.remove(userId);
        if (pending != null && pending.expiresAtEpochMs() > System.currentTimeMillis()) {
            Map<String, Object> result = new java.util.LinkedHashMap<>(pending.payload());
            result.put("status", "MATCHED");
            return result;
        }
        synchronized (matchLock) {
            for (MatchTicket ticket : waitingQueue) {
                if (Objects.equals(ticket.userId(), userId)) {
                    long elapsed = Math.max(0L, (System.currentTimeMillis() - ticket.startedAtEpochMs()) / 1000);
                    return Map.of(
                            "status", "SEARCHING",
                            "queueSize", waitingQueue.size(),
                            "elapsedSeconds", elapsed
                    );
                }
            }
            return Map.of("status", "IDLE", "queueSize", waitingQueue.size(), "elapsedSeconds", 0);
        }
    }

    @Transactional
    public Map<String, Object> switchRandomPartner(
            AppUser user,
            Long currentRoomId,
            String jlptLevel,
            String callMode,
            String topic
    ) {
        Long previousPartnerId = null;
        if (currentRoomId != null) {
            List<KaiwaRoomMember> members = memberRepository.findAllByRoomIdAndStatus(currentRoomId, KaiwaRoomMember.STATUS_APPROVED);
            previousPartnerId = members.stream()
                    .map(KaiwaRoomMember::getUserId)
                    .filter(uid -> !Objects.equals(uid, user.getId()))
                    .findFirst()
                    .orElse(null);
            leaveRoom(currentRoomId, user.getId());
        }
        return startRandomMatch(user, jlptLevel, callMode, topic, previousPartnerId);
    }

    @Transactional
    public Map<String, Object> topUpCoins(Long userId, int amount) {
        if (amount != 100 && amount != 300 && amount != 500) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Gói nạp Xu chỉ hỗ trợ 100, 300 hoặc 500 Xu.");
        }
        UserKaiwaWallet wallet = getOrCreateWallet(userId);
        wallet.addCoins(amount);
        wallet = walletRepository.save(wallet);
        return Map.of(
                "coinBalance", wallet.getCoinBalance(),
                "totalSpent", wallet.getTotalSpent()
        );
    }

    @Transactional
    public Map<String, Object> convertRewardPointsToCoins(Long userId, int points) {
        if (points < 10 || points > 5000) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Số điểm đổi Xu phải từ 10 đến 5.000.");
        }
        UserRewardWallet rewardWallet = rewardWalletRepository.findByUserId(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "Bạn chưa có điểm thưởng để quy đổi."));
        if (rewardWallet.getPointsBalance() < points) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Điểm thưởng hiện có không đủ để quy đổi.");
        }
        rewardWallet.spendPoints(points);
        rewardWalletRepository.save(rewardWallet);

        UserKaiwaWallet kaiwaWallet = getOrCreateWallet(userId);
        kaiwaWallet.addCoins(points);
        walletRepository.save(kaiwaWallet);

        return Map.of(
                "coinBalance", kaiwaWallet.getCoinBalance(),
                "rewardPointsBalance", rewardWallet.getPointsBalance()
        );
    }

    @Transactional
    public Map<String, Object> bookCelebrityCall(AppUser user, String celebrityCode, int durationMinutes, String topic) {
        CelebrityProfile celebrity = KaiwaCatalog.CELEBRITIES.stream()
                .filter(c -> c.code().equals(celebrityCode))
                .findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy người nổi tiếng / mentor này."));
        int duration = (durationMinutes == 30 || durationMinutes == 45) ? durationMinutes : 15;
        int feeCoins = celebrity.feePer15Min() * (duration / 15);

        UserKaiwaWallet wallet = getOrCreateWallet(user.getId());
        if (wallet.getCoinBalance() < feeCoins) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Số dư Xu Kaiwa không đủ (" + wallet.getCoinBalance() + "/" + feeCoins + " Xu). Hãy nạp thêm hoặc đổi từ điểm thưởng!");
        }
        wallet.spendCoins(feeCoins);
        walletRepository.save(wallet);

        String cleanTopic = limit(topic == null || topic.isBlank() ? celebrity.specialty() : topic, 180);
        KaiwaRoom room = roomRepository.save(new KaiwaRoom(
                generateRoomCode(),
                "1-1 VIP: " + celebrity.name(),
                cleanTopic,
                celebrity.jlptFocus(),
                KaiwaRoom.TYPE_CELEBRITY,
                "VIDEO",
                user.getId(),
                user.getDisplayName(),
                2,
                false,
                celebrity.code()
        ));
        memberRepository.save(new KaiwaRoomMember(
                room.getId(), user.getId(), user.getDisplayName(), KaiwaRoomMember.STATUS_APPROVED
        ));

        KaiwaBooking booking = bookingRepository.save(new KaiwaBooking(
                user.getId(), celebrity.code(), celebrity.name(), duration, feeCoins, cleanTopic, room.getId()
        ));

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("booking", bookingMap(booking));
        res.put("room", roomDetails(room, user.getId()));
        res.put("coinBalance", wallet.getCoinBalance());
        return res;
    }

    public Map<String, Object> celebrityReply(Long userId, Long roomId, String rawMessage) {
        KaiwaRoom room = requireActiveRoom(roomId);
        if (!KaiwaRoom.TYPE_CELEBRITY.equals(room.getRoomType()) || !isApprovedMember(roomId, userId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Bạn không có quyền trò chuyện trong phòng VIP này.");
        }
        String message = rawMessage == null ? "" : rawMessage.trim();
        if (message.isBlank() || message.length() > 1000) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Nội dung tin nhắn không hợp lệ.");
        }
        CelebrityProfile celebrity = KaiwaCatalog.findCelebrityOrDefault(room.getCelebrityCode());

        if (openAiService.isConfigured()) {
            try {
                return openAiService.generateKaiwaCelebrityReply(
                        celebrity.name(), celebrity.role(), celebrity.jlptFocus(), room.getTopic(), message);
            } catch (Exception ignored) {
                // Fall back to curated celebrity persona reply
            }
        }

        int idx = Math.floorMod(message.hashCode(), celebrity.followUps().size());
        String follow = celebrity.followUps().get(idx);
        return Map.of(
                "replyJa", follow,
                "replyReading", "",
                "replyVi", celebrity.nameJa() + " vừa phản hồi về: \"" + message + "\"",
                "feedback", "Tiếp tục nói dài hơn một câu hoàn chỉnh hoặc đặt lại câu hỏi cho " + celebrity.nameJa() + " nhé!"
        );
    }

    public boolean isApprovedMember(Long roomId, Long userId) {
        return memberRepository.findByRoomIdAndUserId(roomId, userId)
                .map(m -> KaiwaRoomMember.STATUS_APPROVED.equals(m.getStatus()))
                .orElse(false);
    }

    public boolean canSubscribe(Long roomId, Long userId) {
        return memberRepository.findByRoomIdAndUserId(roomId, userId)
                .map(m -> KaiwaRoomMember.STATUS_APPROVED.equals(m.getStatus())
                        || KaiwaRoomMember.STATUS_PENDING.equals(m.getStatus()))
                .orElse(false);
    }

    public String displayNameFor(Long roomId, Long userId) {
        return memberRepository.findByRoomIdAndUserId(roomId, userId)
                .map(KaiwaRoomMember::getDisplayName)
                .orElse("Thành viên #" + userId);
    }

    public void handleUserDisconnected(Long userId) {
        cancelRandomMatch(userId);
    }

    private void closeRoomInternal(KaiwaRoom room, Long actorUserId) {
        room.setActive(false);
        roomRepository.save(room);

        List<KaiwaRoomMember> pending = memberRepository.findAllByRoomIdAndStatus(room.getId(), KaiwaRoomMember.STATUS_PENDING);
        for (KaiwaRoomMember p : pending) {
            p.setStatus(KaiwaRoomMember.STATUS_REJECTED);
            realtimeRegistry.sendToUser(p.getUserId(), Map.of(
                    "type", "kaiwa-room-closed",
                    "roomId", room.getId(),
                    "roomTitle", room.getTitle()
            ));
        }
        if (!pending.isEmpty()) memberRepository.saveAll(pending);

        realtimeRegistry.broadcastToKaiwaRoom(room.getId(), Map.of(
                "type", "kaiwa-room-closed",
                "roomId", room.getId(),
                "roomTitle", room.getTitle()
        ), actorUserId);
        realtimeRegistry.clearKaiwaRoom(room.getId());
    }

    private KaiwaRoom requireActiveRoom(Long roomId) {
        KaiwaRoom room = roomRepository.findById(roomId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy phòng Kaiwa."));
        if (!room.isActive()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Phòng Kaiwa này đã kết thúc.");
        }
        return room;
    }

    private static void requireHost(KaiwaRoom room, Long userId) {
        if (!Objects.equals(room.getHostUserId(), userId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Chỉ chủ phòng mới có quyền duyệt hoặc xóa thành viên.");
        }
    }

    private UserKaiwaWallet getOrCreateWallet(Long userId) {
        return walletRepository.findByUserId(userId)
                .orElseGet(() -> walletRepository.save(new UserKaiwaWallet(userId)));
    }

    private void broadcastRoomUpdated(KaiwaRoom room) {
        List<KaiwaRoomMember> all = memberRepository.findAllByRoomId(room.getId());
        for (KaiwaRoomMember m : all) {
            if (KaiwaRoomMember.STATUS_APPROVED.equals(m.getStatus())) {
                realtimeRegistry.sendToUser(m.getUserId(), Map.of(
                        "type", "kaiwa-room-updated",
                        "room", roomDetails(room, m.getUserId())
                ));
            }
        }
    }

    private void broadcastRoomUpdatedToHost(KaiwaRoom room) {
        realtimeRegistry.sendToUser(room.getHostUserId(), Map.of(
                "type", "kaiwa-room-updated",
                "room", roomDetails(room, room.getHostUserId())
        ));
    }

    private Map<String, Object> roomSummary(KaiwaRoom room, Long currentUserId) {
        List<KaiwaRoomMember> members = memberRepository.findAllByRoomId(room.getId());
        long approvedCount = members.stream().filter(m -> KaiwaRoomMember.STATUS_APPROVED.equals(m.getStatus())).count();
        long pendingCount = members.stream().filter(m -> KaiwaRoomMember.STATUS_PENDING.equals(m.getStatus())).count();
        String myStatus = members.stream()
                .filter(m -> Objects.equals(m.getUserId(), currentUserId))
                .map(KaiwaRoomMember::getStatus)
                .findFirst()
                .orElse("NONE");

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", room.getId());
        map.put("roomCode", room.getRoomCode());
        map.put("title", room.getTitle());
        map.put("topic", room.getTopic());
        map.put("jlptLevel", room.getJlptLevel());
        map.put("roomType", room.getRoomType());
        map.put("callMode", room.getCallMode());
        map.put("hostUserId", room.getHostUserId());
        map.put("hostName", room.getHostName());
        map.put("isHost", Objects.equals(room.getHostUserId(), currentUserId));
        map.put("maxParticipants", room.getMaxParticipants());
        map.put("requiresApproval", room.isRequiresApproval());
        map.put("approvedCount", approvedCount);
        map.put("pendingCount", Objects.equals(room.getHostUserId(), currentUserId) ? pendingCount : 0);
        map.put("myStatus", myStatus);
        map.put("createdAt", room.getCreatedAt());
        return map;
    }

    private Map<String, Object> roomDetails(KaiwaRoom room, Long currentUserId) {
        List<KaiwaRoomMember> all = memberRepository.findAllByRoomId(room.getId());
        List<Map<String, Object>> peers = all.stream()
                .filter(m -> KaiwaRoomMember.STATUS_APPROVED.equals(m.getStatus()))
                .map(m -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("userId", m.getUserId());
                    item.put("name", m.getDisplayName());
                    item.put("isHost", Objects.equals(room.getHostUserId(), m.getUserId()));
                    item.put("joinedAt", m.getJoinedAt());
                    return item;
                })
                .toList();

        boolean isHost = Objects.equals(room.getHostUserId(), currentUserId);
        List<Map<String, Object>> pendingRequests = isHost
                ? all.stream()
                        .filter(m -> KaiwaRoomMember.STATUS_PENDING.equals(m.getStatus()))
                        .map(m -> {
                            Map<String, Object> req = new LinkedHashMap<>();
                            req.put("userId", m.getUserId());
                            req.put("name", m.getDisplayName());
                            req.put("requestedAt", m.getUpdatedAt());
                            return req;
                        })
                        .toList()
                : List.of();

        Map<String, Object> map = roomSummary(room, currentUserId);
        map.put("myUserId", currentUserId);
        map.put("peers", peers);
        map.put("pendingRequests", pendingRequests);
        map.put("starterTopic", KaiwaCatalog.pickTopicForRoom(room));
        if (room.getCelebrityCode() != null) {
            KaiwaCatalog.CELEBRITIES.stream()
                    .filter(c -> c.code().equals(room.getCelebrityCode()))
                    .findFirst()
                    .ifPresent(c -> map.put("celebrity", KaiwaCatalog.celebrityMap(c)));
        }
        return map;
    }

    private Map<String, Object> bookingMap(KaiwaBooking b) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", b.getId());
        map.put("celebrityCode", b.getCelebrityCode());
        map.put("celebrityName", b.getCelebrityName());
        map.put("durationMinutes", b.getDurationMinutes());
        map.put("feeCoins", b.getFeeCoins());
        map.put("topic", b.getTopic());
        map.put("roomId", b.getRoomId());
        map.put("status", b.getStatus());
        map.put("createdAt", b.getCreatedAt());
        return map;
    }

    private static String generateRoomCode() {
        StringBuilder sb = new StringBuilder(6);
        for (int i = 0; i < 6; i++) {
            sb.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
        }
        return sb.toString();
    }

    private static String normalizeLevel(String level, String fallback) {
        if (level == null || level.isBlank()) return fallback;
        String up = level.trim().toUpperCase(Locale.ROOT);
        return switch (up) {
            case "N5", "N4", "N3", "N2", "N1", "ANY" -> up;
            default -> fallback;
        };
    }

    private static String normalizeCallMode(String mode) {
        if (mode != null && "VOICE".equalsIgnoreCase(mode.trim())) return "VOICE";
        return "VIDEO";
    }

    private static String limit(String raw, int max) {
        return TextSupport.safe(raw, max);
    }
}
