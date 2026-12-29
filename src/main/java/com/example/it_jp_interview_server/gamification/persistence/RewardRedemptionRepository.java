package com.example.it_jp_interview_server.gamification.persistence;

import com.example.it_jp_interview_server.gamification.domain.RewardRedemption;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RewardRedemptionRepository extends JpaRepository<RewardRedemption, Long> {
    List<RewardRedemption> findAllByUserIdOrderByRedeemedAtDesc(Long userId);

    boolean existsByUserIdAndRewardCode(Long userId, String rewardCode);
}
