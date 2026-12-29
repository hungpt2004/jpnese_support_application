package com.example.it_jp_interview_server.gamification.service;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.domain.LoginActivity;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.account.persistence.LoginActivityRepository;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class LoginStreakService {
    private static final int HISTORY_DAYS = 365;

    private final AppUserRepository userRepository;
    private final LoginActivityRepository activityRepository;
    private final LeaderboardRealtimePublisher realtimePublisher;
    private final ZoneId zoneId;
    private final Clock clock;

    public LoginStreakService(
            AppUserRepository userRepository,
            LoginActivityRepository activityRepository,
            LeaderboardRealtimePublisher realtimePublisher,
            @Value("${app.streak.zone:Asia/Ho_Chi_Minh}") String zone) {
        this.userRepository = userRepository;
        this.activityRepository = activityRepository;
        this.realtimePublisher = realtimePublisher;
        this.zoneId = ZoneId.of(zone);
        this.clock = Clock.system(zoneId);
    }

    @Transactional
    public void recordLogin(AppUser user) {
        userRepository.findByIdForUpdate(user.getId())
                .orElseThrow(() -> new IllegalStateException("Không tìm thấy người dùng khi ghi nhận đăng nhập."));
        LocalDate today = LocalDate.now(clock);
        if (!activityRepository.existsByUserIdAndActivityDate(user.getId(), today)) {
            activityRepository.save(new LoginActivity(user.getId(), today, clock.instant()));
            realtimePublisher.publishRankAndLeaderboardChange(user.getId(), "streak", "daily-streak");
        }
    }

    @Transactional(readOnly = true)
    public Map<String, Object> summary(Long userId) {
        LocalDate today = LocalDate.now(clock);
        LocalDate windowStart = today.minusDays(HISTORY_DAYS - 1L);
        List<LocalDate> allDates = activityRepository.findAllByUserIdOrderByActivityDateAsc(userId).stream()
                .map(LoginActivity::getActivityDate)
                .toList();
        List<LocalDate> activeDates = allDates.stream()
                .filter(date -> !date.isBefore(windowStart) && !date.isAfter(today))
                .toList();

        int longestStreak = longestStreak(allDates);
        int currentStreak = currentStreak(allDates, today);
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("today", today.toString());
        summary.put("windowStart", windowStart.toString());
        summary.put("timeZone", zoneId.getId());
        summary.put("activeDates", activeDates.stream().map(LocalDate::toString).toList());
        summary.put("activeToday", activeDates.contains(today));
        summary.put("currentStreak", currentStreak);
        summary.put("longestStreak", longestStreak);
        summary.put("totalActiveDays", allDates.size());
        return summary;
    }

    private int longestStreak(List<LocalDate> dates) {
        int longest = 0;
        int streak = 0;
        LocalDate previous = null;
        for (LocalDate date : dates) {
            streak = previous != null && date.equals(previous.plusDays(1)) ? streak + 1 : 1;
            longest = Math.max(longest, streak);
            previous = date;
        }
        return longest;
    }

    private int currentStreak(List<LocalDate> dates, LocalDate today) {
        if (dates.isEmpty()) return 0;
        int index = dates.size() - 1;
        LocalDate latest = dates.get(index);
        if (!latest.equals(today) && !latest.equals(today.minusDays(1))) return 0;

        int streak = 1;
        while (index > 0 && dates.get(index).minusDays(1).equals(dates.get(index - 1))) {
            streak++;
            index--;
        }
        return streak;
    }
}
