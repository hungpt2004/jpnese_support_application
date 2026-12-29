package com.example.it_jp_interview_server.gamification.service;

import com.example.it_jp_interview_server.kaiwa.realtime.RealtimeSessionRegistry;

import jakarta.annotation.PreDestroy;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Publishes realtime WebSocket events whenever any learner's rank, XP, Kanji mastery,
 * Vocabulary mastery, streak, or equipped Anime card changes.
 * - Fires strictly after DB transaction commit (so clients always read committed standings)
 * - Coalesces global leaderboard broadcasts within a 450ms window to prevent message storms
 * - Immediately notifies the acting user's sessions with a targeted "rank-updated" event
 */
@Service
public class LeaderboardRealtimePublisher {
    private static final Logger log = LoggerFactory.getLogger(LeaderboardRealtimePublisher.class);
    private static final long COALESCE_DELAY_MS = 450L;

    private final RealtimeSessionRegistry registry;
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "leaderboard-rt-publisher");
        t.setDaemon(true);
        return t;
    });

    private final AtomicBoolean broadcastScheduled = new AtomicBoolean(false);
    private final AtomicLong broadcastVersion = new AtomicLong(0);
    private final AtomicLong mutationVersion = new AtomicLong(0);
    private final AtomicReference<PendingBroadcast> pending = new AtomicReference<>();

    public long currentMutationVersion() {
        return mutationVersion.get();
    }

    private record PendingBroadcast(Long actorUserId, String categoryHint, String reason) {
    }

    public LeaderboardRealtimePublisher(RealtimeSessionRegistry registry) {
        this.registry = registry;
    }

    public void publishRankAndLeaderboardChange(Long actorUserId, String categoryHint, String reason) {
        Runnable trigger = () -> dispatchNow(actorUserId, categoryHint, reason);
        if (TransactionSynchronizationManager.isSynchronizationActive()
                && TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    trigger.run();
                }
            });
        } else {
            trigger.run();
        }
    }

    private void dispatchNow(Long actorUserId, String categoryHint, String reason) {
        mutationVersion.incrementAndGet();
        String safeCategory = (categoryHint == null || categoryHint.isBlank()) ? "xp" : categoryHint;
        String safeReason = (reason == null || reason.isBlank()) ? "update" : reason;

        if (actorUserId != null) {
            Map<String, Object> personal = new LinkedHashMap<>();
            personal.put("type", "rank-updated");
            personal.put("userId", actorUserId);
            personal.put("categoryHint", safeCategory);
            personal.put("reason", safeReason);
            personal.put("serverTimeMs", System.currentTimeMillis());
            registry.sendToUser(actorUserId, personal);
        }

        if (registry.onlineUserCount() <= 0) {
            return;
        }

        pending.set(new PendingBroadcast(actorUserId, safeCategory, safeReason));
        if (broadcastScheduled.compareAndSet(false, true)) {
            scheduler.schedule(this::flushCoalescedBroadcast, COALESCE_DELAY_MS, TimeUnit.MILLISECONDS);
        }
    }

    private void flushCoalescedBroadcast() {
        broadcastScheduled.set(false);
        PendingBroadcast latest = pending.getAndSet(null);
        if (latest == null) return;
        try {
            long version = broadcastVersion.incrementAndGet();
            Map<String, Object> msg = new LinkedHashMap<>();
            msg.put("type", "leaderboard-updated");
            msg.put("actorUserId", latest.actorUserId());
            msg.put("categoryHint", latest.categoryHint());
            msg.put("reason", latest.reason());
            msg.put("version", version);
            msg.put("serverTimeMs", System.currentTimeMillis());
            registry.broadcastAll(msg);
        } catch (Exception ex) {
            log.debug("Leaderboard realtime broadcast failed: {}", ex.getMessage());
        }
    }

    @PreDestroy
    public void shutdown() {
        scheduler.shutdownNow();
    }
}
