package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.UserAnimeCard;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface UserAnimeCardRepository extends JpaRepository<UserAnimeCard, Long> {
    List<UserAnimeCard> findAllByUserIdOrderByAcquiredAtDesc(Long userId);

    Optional<UserAnimeCard> findByIdAndUserId(Long id, Long userId);

    Optional<UserAnimeCard> findByUserIdAndCardKey(Long userId, String cardKey);

    boolean existsByUserIdAndCardKey(Long userId, String cardKey);

    long countByUserId(Long userId);

    List<UserAnimeCard> findAllByIdIn(Collection<Long> ids);
}
