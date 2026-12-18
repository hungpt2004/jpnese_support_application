package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.UserKaiwaWallet;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface UserKaiwaWalletRepository extends JpaRepository<UserKaiwaWallet, Long> {
    Optional<UserKaiwaWallet> findByUserId(Long userId);
}
