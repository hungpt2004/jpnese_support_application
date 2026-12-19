package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.model.VocabularyBook;
import com.example.it_jp_interview_server.model.VocabularyEntry;
import com.example.it_jp_interview_server.repository.AppUserRepository;
import com.example.it_jp_interview_server.repository.VocabularyBookRepository;
import com.example.it_jp_interview_server.repository.VocabularyEntryRepository;
import com.example.it_jp_interview_server.service.SessionUserService;
import com.example.it_jp_interview_server.service.VocabularyBookService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
public class VocabularyBookController extends ApiControllerSupport {
    private final AppUserRepository userRepository;
    private final VocabularyBookRepository bookRepository;
    private final VocabularyEntryRepository vocabularyRepository;
    private final VocabularyBookService bookService;

    public VocabularyBookController(
            SessionUserService sessionUserService,
            AppUserRepository userRepository,
            VocabularyBookRepository bookRepository,
            VocabularyEntryRepository vocabularyRepository,
            VocabularyBookService bookService) {
        super(sessionUserService);
        this.userRepository = userRepository;
        this.bookRepository = bookRepository;
        this.vocabularyRepository = vocabularyRepository;
        this.bookService = bookService;
    }

    @GetMapping("/api/vocabulary/books")
    @Transactional
    public List<Map<String, Object>> vocabularyBooks(HttpServletRequest request) {
        AppUser user = requireUser(request);
        bookService.synchronizeLegacyBooks(user.getId());
        Map<String, VocabularyBookService.MasteryStats> statsMap = bookService.masteryStatsByBook(user.getId());
        return bookRepository.findAllByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(book -> bookService.bookSummary(book, user.getDisplayName(), statsMap.get(book.getName())))
                .toList();
    }

    @PostMapping("/api/vocabulary/books")
    public ResponseEntity<?> createVocabularyBook(@RequestBody Map<String, String> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        String name = limit(value(body, "name"), 100);
        if (name.isBlank()) {
            return error(HttpStatus.BAD_REQUEST, "Tên sổ từ không được để trống.");
        }
        if (bookRepository.findByUserIdAndNameIgnoreCase(user.getId(), name).isPresent()) {
            return error(HttpStatus.CONFLICT, "Bạn đã có sổ từ cùng tên.");
        }
        VocabularyBook book = new VocabularyBook(user.getId(), name);
        book.setDescription(limit(value(body, "description"), 500));
        book = bookRepository.save(book);
        return ResponseEntity.ok(bookService.bookSummary(book, user.getDisplayName(), 0));
    }

    @DeleteMapping("/api/vocabulary/books/{id}")
    @Transactional
    public ResponseEntity<?> deleteVocabularyBook(@PathVariable Long id, HttpServletRequest request) {
        AppUser user = requireUser(request);
        VocabularyBook book = bookRepository.findByIdAndUserId(id, user.getId()).orElse(null);
        if (book == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy sổ từ.");
        }
        vocabularyRepository.deleteByUserIdAndSetNameIgnoreCase(user.getId(), book.getName());
        bookRepository.delete(book);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/vocabulary/books/{id}/visibility")
    public ResponseEntity<?> updateVocabularyBookVisibility(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        VocabularyBook book = bookRepository.findByIdAndUserId(id, user.getId()).orElse(null);
        if (book == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy sổ từ.");
        }
        Object publicValue = body.get("isPublic");
        if (!(publicValue instanceof Boolean isPublic)) {
            return error(HttpStatus.BAD_REQUEST, "Trạng thái công khai không hợp lệ.");
        }
        book.setPublic(isPublic);
        book = bookRepository.save(book);
        return ResponseEntity.ok(bookService.bookSummary(book, user.getDisplayName(),
                vocabularyRepository.findAllByUserIdAndSetNameOrderByCreatedAtDesc(user.getId(), book.getName())));
    }

    @GetMapping("/api/community/books")
    @Transactional(readOnly = true)
    public List<Map<String, Object>> communityBooks(@RequestParam(defaultValue = "") String q) {
        String query = q.trim().toLowerCase(Locale.ROOT);
        List<VocabularyBook> books = bookRepository.findTop50ByIsPublicTrueOrderByCreatedAtDesc();
        if (books.isEmpty()) return List.of();
        List<Long> ownerIds = books.stream().map(VocabularyBook::getUserId).distinct().toList();
        Map<Long, String> authorNames = new LinkedHashMap<>();
        userRepository.findAllById(ownerIds)
                .forEach(user -> authorNames.put(user.getId(), user.getDisplayName()));
        Map<String, Long> countByOwnerAndSet = new java.util.HashMap<>();
        for (Object[] row : vocabularyRepository.countGroupedByUserIdsAndSetName(ownerIds)) {
            countByOwnerAndSet.put(row[0] + "\0" + row[1], ((Number) row[2]).longValue());
        }
        return books.stream()
                .filter(book -> {
                    String author = authorNames.getOrDefault(book.getUserId(), "Người học Kotoba");
                    return query.isBlank() || book.getName().toLowerCase(Locale.ROOT).contains(query)
                            || book.getDescription().toLowerCase(Locale.ROOT).contains(query)
                            || author.toLowerCase(Locale.ROOT).contains(query);
                })
                .map(book -> bookService.bookSummary(book, authorNames.getOrDefault(book.getUserId(), "Người học Kotoba"),
                        countByOwnerAndSet.getOrDefault(book.getUserId() + "\0" + book.getName(), 0L)))
                .toList();
    }

    @GetMapping("/api/community/books/{id}")
    public ResponseEntity<?> communityBook(@PathVariable Long id) {
        VocabularyBook book = bookRepository.findById(id).filter(VocabularyBook::isPublic).orElse(null);
        if (book == null) {
            return error(HttpStatus.NOT_FOUND, "Sổ từ này không tồn tại hoặc không được chia sẻ công khai.");
        }
        String author = userRepository.findById(book.getUserId())
                .map(AppUser::getDisplayName).orElse("Người học Kotoba");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("book", bookService.bookSummary(book, author,
                vocabularyRepository.countByUserIdAndSetName(book.getUserId(), book.getName())));
        result.put("entries", vocabularyRepository.findAllByUserIdAndSetNameOrderByCreatedAtDesc(
                book.getUserId(), book.getName()));
        return ResponseEntity.ok(result);
    }

    @PostMapping("/api/community/books/{id}/save")
    @Transactional
    public ResponseEntity<?> saveCommunityBook(@PathVariable Long id, HttpServletRequest request) {
        AppUser user = requireUser(request);
        VocabularyBook sourceBook = bookRepository.findById(id).filter(VocabularyBook::isPublic).orElse(null);
        if (sourceBook == null) {
            return error(HttpStatus.NOT_FOUND, "Sổ từ này không tồn tại hoặc không được chia sẻ công khai.");
        }

        String copyName = limit(sourceBook.getName() + " (bản sao)", 100);
        int suffix = 2;
        while (bookRepository.findByUserIdAndNameIgnoreCase(user.getId(), copyName).isPresent()) {
            String ending = " (bản sao " + suffix++ + ")";
            copyName = limit(sourceBook.getName(), 100 - ending.length()) + ending;
        }

        AppUser sourceOwner = userRepository.findById(sourceBook.getUserId()).orElse(null);
        String sourceOwnerName = sourceOwner == null ? "người học Kotoba" : sourceOwner.getDisplayName();
        VocabularyBook savedBook = new VocabularyBook(user.getId(), copyName);
        savedBook.setDescription(limit("Sao chép từ sổ công khai của " + sourceOwnerName, 500));
        savedBook = bookRepository.save(savedBook);

        List<VocabularyEntry> sourceEntries = vocabularyRepository.findAllByUserIdAndSetNameOrderByCreatedAtDesc(
                sourceBook.getUserId(), sourceBook.getName());
        int copiedCount = 0;
        for (VocabularyEntry entry : sourceEntries) {
            if (vocabularyRepository.existsByUserIdAndJapaneseIgnoreCase(user.getId(), entry.getJapanese())) {
                continue;
            }
            vocabularyRepository.save(new VocabularyEntry(
                    user.getId(), entry.getJapanese(), copyName, entry.getReading(), entry.getVietnamese(), entry.getExample()));
            copiedCount++;
        }
        return ResponseEntity.ok(Map.of(
                "book", bookService.bookSummary(savedBook, user.getDisplayName(), copiedCount),
                "copiedCount", copiedCount,
                "duplicatesSkipped", sourceEntries.size() - copiedCount
        ));
    }
}
