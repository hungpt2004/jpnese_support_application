package com.example.it_jp_interview_server.vocabulary.api;

import com.example.it_jp_interview_server.account.domain.AppUser;
import com.example.it_jp_interview_server.account.persistence.AppUserRepository;
import com.example.it_jp_interview_server.account.service.SessionUserService;
import com.example.it_jp_interview_server.gamification.service.NotificationService;
import com.example.it_jp_interview_server.shared.api.ApiControllerSupport;
import com.example.it_jp_interview_server.shared.api.HttpEtagSupport;
import com.example.it_jp_interview_server.vocabulary.domain.VocabularyBook;
import com.example.it_jp_interview_server.vocabulary.domain.VocabularyEntry;
import com.example.it_jp_interview_server.vocabulary.persistence.FlashcardProgressRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyBookRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;
import com.example.it_jp_interview_server.vocabulary.service.VocabularyBookService;
import com.example.it_jp_interview_server.vocabulary.service.VocabularyBulkJdbcService;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class VocabularyBookController extends ApiControllerSupport {
    private static final int MAX_PUBLIC_BOOKS_FEED = 100;

    private final AppUserRepository userRepository;
    private final VocabularyBookRepository bookRepository;
    private final VocabularyEntryRepository vocabularyRepository;
    private final VocabularyBookService bookService;
    private final NotificationService notificationService;
    private final VocabularyBulkJdbcService bulkJdbcService;
    private final FlashcardProgressRepository flashcardProgressRepository;
    private final HttpEtagSupport etagSupport;

    public VocabularyBookController(
            SessionUserService sessionUserService,
            AppUserRepository userRepository,
            VocabularyBookRepository bookRepository,
            VocabularyEntryRepository vocabularyRepository,
            VocabularyBookService bookService,
            NotificationService notificationService,
            VocabularyBulkJdbcService bulkJdbcService,
            FlashcardProgressRepository flashcardProgressRepository,
            HttpEtagSupport etagSupport) {
        super(sessionUserService);
        this.userRepository = userRepository;
        this.bookRepository = bookRepository;
        this.vocabularyRepository = vocabularyRepository;
        this.bookService = bookService;
        this.notificationService = notificationService;
        this.bulkJdbcService = bulkJdbcService;
        this.flashcardProgressRepository = flashcardProgressRepository;
        this.etagSupport = etagSupport;
    }

    @GetMapping("/api/vocabulary/books")
    @Transactional
    public ResponseEntity<String> vocabularyBooks(HttpServletRequest request) {
        AppUser user = requireUser(request);
        List<VocabularyBook> books = bookService.synchronizeAndListBooks(user.getId());
        Map<String, VocabularyBookService.MasteryStats> statsMap = bookService.masteryStatsByBook(user.getId());
        List<Map<String, Object>> payload = books.stream()
                .map(book -> bookService.bookSummary(book, user.getDisplayName(), statsMap.get(book.getName())))
                .toList();
        return etagSupport.okWithPrivateEtag("vbooks", payload, request);
    }

    @PostMapping("/api/vocabulary/books")
    public ResponseEntity<?> createVocabularyBook(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        AppUser user = requireUser(request);
        String name = limit(body == null || body.get("name") == null ? "" : String.valueOf(body.get("name")), 100);
        if (name.isBlank()) {
            return error(HttpStatus.BAD_REQUEST, "Tên sổ từ không được để trống.");
        }
        if (bookRepository.findByUserIdAndNameIgnoreCase(user.getId(), name).isPresent()) {
            return error(HttpStatus.CONFLICT, "Bạn đã có sổ từ cùng tên.");
        }
        VocabularyBook book = new VocabularyBook(user.getId(), name);
        String description = limit(body == null || body.get("description") == null ? "" : String.valueOf(body.get("description")), 500);
        book.setDescription(description);
        if (body != null && body.get("isPublic") instanceof Boolean isPublic) {
            book.setPublic(isPublic);
        }
        book = bookRepository.save(book);
        return ResponseEntity.ok(bookService.bookSummary(book, user.getDisplayName(), 0));
    }

    @PutMapping("/api/vocabulary/books/{id}")
    @Transactional
    public ResponseEntity<?> updateVocabularyBook(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        AppUser user = requireUser(request);
        VocabularyBook book = bookRepository.findByIdAndUserId(id, user.getId()).orElse(null);
        if (book == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy sổ từ.");
        }
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu cập nhật sổ từ không hợp lệ.");
        }

        String oldName = book.getName();
        String newName = body.containsKey("name")
                ? limit(body.get("name") == null ? "" : String.valueOf(body.get("name")), 100)
                : oldName;
        if (newName.isBlank()) {
            return error(HttpStatus.BAD_REQUEST, "Tên sổ từ không được để trống.");
        }
        if (!newName.equalsIgnoreCase(oldName)
                && bookRepository.findByUserIdAndNameIgnoreCase(user.getId(), newName).isPresent()) {
            return error(HttpStatus.CONFLICT, "Bạn đã có sổ từ cùng tên.");
        }

        int updatedEntries = 0;
        if (!newName.equals(oldName)) {
            updatedEntries = vocabularyRepository.renameSetEntries(user.getId(), oldName, newName);
            flashcardProgressRepository.renameBookKey(user.getId(), oldName, newName);
            book.setName(newName);
        }
        if (body.containsKey("description")) {
            book.setDescription(limit(body.get("description") == null ? "" : String.valueOf(body.get("description")), 500));
        }
        book = bookRepository.save(book);

        VocabularyBookService.MasteryStats stats = bookService.masteryStatsByBook(user.getId()).get(book.getName());
        Map<String, Object> summary = bookService.bookSummary(book, user.getDisplayName(), stats);
        summary.put("oldName", oldName);
        summary.put("updatedEntries", updatedEntries);
        return ResponseEntity.ok(summary);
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
        flashcardProgressRepository.deleteByUserIdAndBookKeyIgnoreCase(user.getId(), book.getName());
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
                vocabularyRepository.findAllByUserIdAndSetNameIgnoreCaseOrderByCreatedAtDesc(user.getId(), book.getName())));
    }

    @GetMapping("/api/community/books")
    @Transactional(readOnly = true)
    public List<Map<String, Object>> communityBooks(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(required = false) Long authorId,
            @RequestParam(defaultValue = "newest") String sort,
            HttpServletRequest request) {
        String query = q.trim().toLowerCase(Locale.ROOT);
        List<VocabularyBook> allPublic = authorId != null
                ? bookRepository.findAllByUserIdAndIsPublicTrueOrderByCreatedAtDesc(authorId)
                : bookRepository.findAllByIsPublicTrueOrderByCreatedAtDesc();
        if (allPublic.isEmpty()) return List.of();

        AppUser viewer = currentViewer(request);
        return enrichCommunityBooks(allPublic, query, sort, viewer, authorId == null && query.isBlank());
    }

    @GetMapping("/api/community/authors/{authorId}/books")
    @Transactional(readOnly = true)
    public ResponseEntity<?> communityAuthorBooks(
            @PathVariable Long authorId,
            @RequestParam(defaultValue = "newest") String sort,
            HttpServletRequest request) {
        AppUser author = userRepository.findById(authorId).orElse(null);
        if (author == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy tác giả.");
        }
        List<VocabularyBook> books = bookRepository.findAllByUserIdAndIsPublicTrueOrderByCreatedAtDesc(authorId);
        AppUser viewer = currentViewer(request);
        List<Map<String, Object>> items = books.isEmpty()
                ? List.of()
                : enrichCommunityBooks(books, "", sort, viewer, false);
        long totalWords = items.stream()
                .mapToLong(item -> ((Number) item.getOrDefault("entryCount", 0L)).longValue())
                .sum();
        long totalUsageCount = books.stream()
                .mapToLong(VocabularyBook::getUsageCount)
                .sum();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("authorId", author.getId());
        result.put("authorName", author.getDisplayName());
        result.put("publicBookCount", items.size());
        result.put("totalWords", totalWords);
        result.put("totalUsageCount", totalUsageCount);
        result.put("books", items);
        return ResponseEntity.ok(result);
    }

    @GetMapping("/api/community/books/{id}")
    @Transactional(readOnly = true)
    public ResponseEntity<?> communityBook(@PathVariable Long id, HttpServletRequest request) {
        VocabularyBook book = bookRepository.findById(id).filter(VocabularyBook::isPublic).orElse(null);
        if (book == null) {
            return error(HttpStatus.NOT_FOUND, "Sổ từ này không tồn tại hoặc không được chia sẻ công khai.");
        }
        String author = userRepository.findById(book.getUserId())
                .map(AppUser::getDisplayName).orElse("Người học Kotoba");
        List<VocabularyBulkJdbcService.VocabularyRowDto> entries = bulkJdbcService.findSetFastByUserIdAndSetNameIgnoreCase(
                book.getUserId(), book.getName());
        int authorPublicBookCount = bookRepository.findAllByUserIdAndIsPublicTrueOrderByCreatedAtDesc(book.getUserId()).size();

        AppUser viewer = currentViewer(request);
        Map<String, Object> bookMap = bookService.bookSummary(book, author, entries.size());
        bookMap.put("authorPublicBookCount", authorPublicBookCount);
        bookMap.put("mine", viewer != null && viewer.getId().equals(book.getUserId()));
        bookMap.put("savedByMe", viewer != null && !bookRepository
                .findAllByUserIdAndSourceBookIdIn(viewer.getId(), List.of(book.getId())).isEmpty());

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("book", bookMap);
        result.put("entries", entries);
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
        savedBook.setSourceBookId(sourceBook.getId());
        savedBook = bookRepository.save(savedBook);

        List<VocabularyBulkJdbcService.VocabularyRowDto> sourceEntries = bulkJdbcService.findSetFastByUserIdAndSetNameIgnoreCase(
                sourceBook.getUserId(), sourceBook.getName());
        Set<String> seenWords = new HashSet<>(vocabularyRepository.findNormalizedJapaneseByUserIdAndSetName(user.getId(), copyName));
        List<VocabularyEntry> toCopy = new java.util.ArrayList<>(sourceEntries.size());
        for (VocabularyBulkJdbcService.VocabularyRowDto entry : sourceEntries) {
            if (entry.japanese() == null || entry.japanese().isBlank()) continue;
            if (!seenWords.add(entry.japanese().trim().toLowerCase(Locale.ROOT))) {
                continue;
            }
            VocabularyEntry copied = new VocabularyEntry(
                    user.getId(), entry.japanese(), copyName, entry.reading(), entry.vietnamese(), entry.example());
            if (entry.hanViet() != null && !entry.hanViet().isBlank()) {
                copied.setHanViet(entry.hanViet());
            }
            toCopy.add(copied);
        }
        int copiedCount = bulkJdbcService.bulkInsertEntries(toCopy);

        boolean countedAsOtherUser = !sourceBook.getUserId().equals(user.getId());
        long updatedUsageCount = sourceBook.getUsageCount();
        if (countedAsOtherUser) {
            bookRepository.incrementUsageCount(sourceBook.getId());
            updatedUsageCount = bookRepository.findById(sourceBook.getId())
                    .map(VocabularyBook::getUsageCount)
                    .orElse(sourceBook.getUsageCount() + 1L);
            notificationService.notifyBookSaved(sourceBook, user, copiedCount, updatedUsageCount);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("book", bookService.bookSummary(savedBook, user.getDisplayName(), copiedCount));
        result.put("copiedCount", copiedCount);
        result.put("duplicatesSkipped", sourceEntries.size() - copiedCount);
        result.put("sourceBookId", sourceBook.getId());
        result.put("sourceUsageCount", updatedUsageCount);
        return ResponseEntity.ok(result);
    }

    private AppUser currentViewer(HttpServletRequest request) {
        return request == null ? null : sessionUserService.currentUser(request.getSession(false));
    }

    private List<Map<String, Object>> enrichCommunityBooks(
            List<VocabularyBook> allPublic,
            String query,
            String sort,
            AppUser viewer,
            boolean limitToFeedSize) {
        List<Long> ownerIds = allPublic.stream().map(VocabularyBook::getUserId).distinct().toList();
        Map<Long, String> authorNames = new LinkedHashMap<>();
        userRepository.findAllById(ownerIds)
                .forEach(user -> authorNames.put(user.getId(), user.getDisplayName()));

        Map<Long, Integer> publicBookCountsByAuthor = new HashMap<>();
        for (VocabularyBook b : allPublic) {
            publicBookCountsByAuthor.merge(b.getUserId(), 1, Integer::sum);
        }

        Map<String, Long> countByOwnerAndSet = new HashMap<>();
        for (Object[] row : vocabularyRepository.countGroupedByUserIdsAndSetName(ownerIds)) {
            countByOwnerAndSet.merge(
                    row[0] + "\0" + normalizeSetKey(row[1] == null ? "" : String.valueOf(row[1])),
                    ((Number) row[2]).longValue(),
                    Long::sum
            );
        }

        Set<Long> savedSourceIds = new HashSet<>();
        if (viewer != null) {
            List<Long> bookIds = allPublic.stream().map(VocabularyBook::getId).toList();
            if (!bookIds.isEmpty()) {
                for (VocabularyBook saved : bookRepository.findAllByUserIdAndSourceBookIdIn(viewer.getId(), bookIds)) {
                    if (saved.getSourceBookId() != null) savedSourceIds.add(saved.getSourceBookId());
                }
            }
        }

        Comparator<VocabularyBook> comparator = "popular".equalsIgnoreCase(sort)
                ? Comparator.comparingLong(VocabularyBook::getUsageCount).reversed()
                        .thenComparing(VocabularyBook::getCreatedAt, Comparator.reverseOrder())
                : Comparator.comparing(VocabularyBook::getCreatedAt, Comparator.reverseOrder());

        var stream = allPublic.stream()
                .filter(book -> {
                    if (query.isBlank()) return true;
                    String author = authorNames.getOrDefault(book.getUserId(), "Người học Kotoba");
                    return book.getName().toLowerCase(Locale.ROOT).contains(query)
                            || book.getDescription().toLowerCase(Locale.ROOT).contains(query)
                            || author.toLowerCase(Locale.ROOT).contains(query);
                })
                .sorted(comparator);

        if (limitToFeedSize) {
            stream = stream.limit(MAX_PUBLIC_BOOKS_FEED);
        }

        return stream.map(book -> {
            String authorName = authorNames.getOrDefault(book.getUserId(), "Người học Kotoba");
            long entryCount = countByOwnerAndSet.getOrDefault(
                    book.getUserId() + "\0" + normalizeSetKey(book.getName()), 0L);
            Map<String, Object> item = bookService.bookSummary(book, authorName, entryCount);
            item.put("authorPublicBookCount", publicBookCountsByAuthor.getOrDefault(book.getUserId(), 1));
            item.put("mine", viewer != null && viewer.getId().equals(book.getUserId()));
            item.put("savedByMe", savedSourceIds.contains(book.getId()));
            return item;
        }).toList();
    }

    private static String normalizeSetKey(String setName) {
        return setName == null ? "" : setName.trim().toLowerCase(Locale.ROOT);
    }
}
