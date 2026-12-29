package com.example.it_jp_interview_server.gamification.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.gamification.service.AnimeCardService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AnimeCardController extends ApiControllerSupport {
    private final AnimeCardService animeCardService;

    public AnimeCardController(SessionUserService sessionUserService, AnimeCardService animeCardService) {
        super(sessionUserService);
        this.animeCardService = animeCardService;
    }

    @GetMapping("/api/anime-cards/series")
    public ResponseEntity<?> listSeries(
            @RequestParam(name = "q", defaultValue = "") String query,
            HttpServletRequest request) {
        requireUser(request);
        return ResponseEntity.ok(Map.of(
                "series", animeCardService.listOrSearchSeries(query)
        ));
    }

    @GetMapping("/api/anime-cards/series/{mediaId}/characters")
    public ResponseEntity<?> listSeriesCharacters(
            @PathVariable int mediaId,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(animeCardService.getSeriesCharacterCards(mediaId, user.getId()));
    }

    @GetMapping("/api/anime-cards/collection")
    public ResponseEntity<?> collection(HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(animeCardService.getUserCollection(user.getId()));
    }

    @PostMapping("/api/anime-cards/favorite")
    public ResponseEntity<?> saveFavorite(
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(animeCardService.saveFavoriteSeries(user.getId(), value(body, "seriesTitle")));
    }

    @PostMapping("/api/anime-cards/redeem")
    public ResponseEntity<?> redeem(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        return ResponseEntity.ok(animeCardService.redeemCard(user.getId(), body));
    }

    @PostMapping("/api/anime-cards/equip")
    public ResponseEntity<?> equip(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        Long cardId = null;
        if (body != null && body.get("cardId") instanceof Number n) {
            cardId = n.longValue();
        } else if (body != null && body.get("cardId") instanceof String s && !s.isBlank()) {
            try { cardId = Long.parseLong(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return ResponseEntity.ok(animeCardService.equipCard(user.getId(), cardId));
    }
}
