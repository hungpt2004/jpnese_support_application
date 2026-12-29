package com.example.it_jp_interview_server.kaiwa.persistence;

import com.example.it_jp_interview_server.kaiwa.domain.UserKaiwaWallet;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserKaiwaWalletRepository extends JpaRepository<UserKaiwaWallet, Long> {
    Optional<UserKaiwaWallet> findByUserId(Long userId);
}
