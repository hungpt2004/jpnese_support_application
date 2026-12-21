package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.UserRewardWallet;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface UserRewardWalletRepository extends JpaRepository<UserRewardWallet, Long> {
    Optional<UserRewardWallet> findByUserId(Long userId);

    long countByTotalPointsEarnedGreaterThan(int totalPointsEarned);
}
