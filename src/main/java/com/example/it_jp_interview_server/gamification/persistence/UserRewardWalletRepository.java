package com.example.it_jp_interview_server.gamification.persistence;

import com.example.it_jp_interview_server.gamification.domain.UserRewardWallet;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRewardWalletRepository extends JpaRepository<UserRewardWallet, Long> {
    Optional<UserRewardWallet> findByUserId(Long userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from UserRewardWallet w where w.userId = :userId")
    Optional<UserRewardWallet> findByUserIdForUpdate(@Param("userId") Long userId);

    long countByTotalPointsEarnedGreaterThan(int totalPointsEarned);
}
