package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.RewardRedemption;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RewardRedemptionRepository extends JpaRepository<RewardRedemption, Long> {
    List<RewardRedemption> findAllByUserIdOrderByRedeemedAtDesc(Long userId);

    boolean existsByUserIdAndRewardCode(Long userId, String rewardCode);
}
