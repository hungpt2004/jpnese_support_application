package com.example.it_jp_interview_server.controller;

import com.example.it_jp_interview_server.model.AppUser;
import com.example.it_jp_interview_server.model.VocabularyEntry;
import com.example.it_jp_interview_server.repository.VocabularyEntryRepository;
import com.example.it_jp_interview_server.service.SessionUserService;
import com.example.it_jp_interview_server.service.VocabularyBookService;
import com.example.it_jp_interview_server.service.VocabularyImportService;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@RestController
public class VocabularyController extends ApiControllerSupport {
    private static final Logger log = LoggerFactory.getLogger(VocabularyController.class);
    private final VocabularyEntryRepository vocabularyRepository;
    private final VocabularyImportService importService;
    private final VocabularyBookService bookService;

    public VocabularyController(
            SessionUserService sessionUserService,
            VocabularyEntryRepository vocabularyRepository,
            VocabularyImportService importService,
            VocabularyBookService bookService) {
        super(sessionUserService);
        this.vocabularyRepository = vocabularyRepository;
        this.importService = importService;
        this.bookService = bookService;
    }

    @GetMapping("/api/vocabulary")
    public List<VocabularyEntry> vocabulary(HttpServletRequest request) {
        AppUser user = requireUser(request);
        bookService.synchronizeLegacyBooks(user.getId());
        return vocabularyRepository.findAllByUserIdOrderByCreatedAtDesc(user.getId());
    }

    @PostMapping("/api/vocabulary")
    public ResponseEntity<?> addVocabulary(@RequestBody Map<String, String> body, HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null) {
            return error(HttpStatus.BAD_REQUEST, "Dữ liệu từ vựng không hợp lệ.");
        }
        String japanese = VocabularyImportService.normalizeJapanese(value(body, "japanese"));
        if (japanese.isBlank() || japanese.length() > 200) {
            return error(HttpStatus.BAD_REQUEST, "Từ tiếng Nhật không được để trống và tối đa 200 ký tự.");
        }
        if (vocabularyRepository.existsByUserIdAndJapaneseIgnoreCase(userId, japanese)) {
            return error(HttpStatus.CONFLICT, "Từ này đã có trong sổ từ của bạn.");
        }
        String setName = limit(value(body, "setName").isBlank() ? "Từ vựng của tôi" : value(body, "setName"), 100);
        bookService.ensureBook(userId, setName);
        VocabularyEntry entry = vocabularyRepository.save(new VocabularyEntry(
                userId, japanese, setName,
                limit(value(body, "reading"), 200), limit(value(body, "vietnamese"), 500),
                limit(value(body, "example"), 600)
        ));
        return ResponseEntity.ok(entry);
    }

    @DeleteMapping("/api/vocabulary/{id}")
    public ResponseEntity<?> deleteVocabulary(@PathVariable Long id, HttpServletRequest request) {
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(id, requireUser(request).getId()).orElse(null);
        if (entry == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng.");
        }
        vocabularyRepository.delete(entry);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/vocabulary/{id}/mastery")
    public ResponseEntity<?> updateVocabularyMastery(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        VocabularyEntry entry = vocabularyRepository.findByIdAndUserId(id, userId).orElse(null);
        if (entry == null) {
            return error(HttpStatus.NOT_FOUND, "Không tìm thấy từ vựng.");
        }
        String normalized = VocabularyEntry.normalizeMasteryStatus(value(body, "masteryStatus"));
        if (normalized == null) {
            return error(HttpStatus.BAD_REQUEST, "Trạng thái ghi nhớ phải là UNLEARNED, PARTIAL hoặc MASTERED.");
        }
        entry.setMasteryStatus(normalized);
        entry = vocabularyRepository.save(entry);
        VocabularyBookService.MasteryStats stats = bookService.calculateMasteryStats(
                vocabularyRepository.findAllByUserIdAndSetNameOrderByCreatedAtDesc(userId, entry.getSetName()));
        return ResponseEntity.ok(Map.of(
                "entry", entry,
                "setName", entry.getSetName(),
                "masteredCount", stats.masteredCount(),
                "partialCount", stats.partialCount(),
                "unlearnedCount", stats.unlearnedCount(),
                "masteryPercent", stats.masteryPercent()
        ));
    }

    @PostMapping("/api/vocabulary/import")
    public ResponseEntity<?> importVocabulary(
            @RequestParam("file") MultipartFile file,
            @RequestParam(defaultValue = "") String setName,
            @RequestParam(defaultValue = "false") boolean useAi,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        try {
            log.info("Vocabulary import started: userId={}, sizeBytes={}, useAi={}", userId, file.getSize(), useAi);
            VocabularyImportService.ImportResult imported = importService.importFile(userId, file, setName, useAi);
            imported.entries().stream().map(VocabularyEntry::getSetName).distinct()
                    .forEach(name -> bookService.ensureBook(userId, name));
            log.info("Vocabulary import completed: userId={}, imported={}, duplicatesSkipped={}",
                    userId, imported.entries().size(), imported.duplicatesSkipped());
            return ResponseEntity.ok(Map.of(
                    "imported", imported.entries().size(),
                    "duplicatesSkipped", imported.duplicatesSkipped(),
                    "entries", imported.entries()
            ));
        } catch (IllegalArgumentException ex) {
            log.warn("Vocabulary import rejected: {}", ex.getMessage());
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            log.warn("Vocabulary import unavailable: {}", ex.getMessage());
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (java.io.IOException ex) {
            log.warn("Unable to read vocabulary import file", ex);
            return error(HttpStatus.BAD_REQUEST, "Không thể đọc file. Hãy kiểm tra định dạng và nội dung file.");
        } catch (Exception ex) {
            log.error("Unexpected error while importing vocabulary", ex);
            return error(HttpStatus.INTERNAL_SERVER_ERROR, "Không thể nhập file do lỗi máy chủ. Hãy kiểm tra log backend.");
        }
    }

    @PostMapping("/api/vocabulary/import/preview")
    public ResponseEntity<?> previewVocabularyImport(
            @RequestParam("file") MultipartFile file,
            @RequestParam(defaultValue = "") String setName,
            @RequestParam(defaultValue = "false") boolean useAi,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        try {
            VocabularyImportService.ImportResult preview = importService.previewFile(userId, file, setName, useAi);
            return ResponseEntity.ok(Map.of(
                    "entries", preview.entries(),
                    "duplicatesSkipped", preview.duplicatesSkipped()
            ));
        } catch (IllegalArgumentException ex) {
            return error(HttpStatus.BAD_REQUEST, ex.getMessage());
        } catch (IllegalStateException ex) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        } catch (java.io.IOException ex) {
            return error(HttpStatus.BAD_REQUEST, "Không thể đọc file. Hãy kiểm tra định dạng và nội dung file.");
        } catch (Exception ex) {
            log.error("Unexpected error while previewing vocabulary import", ex);
            return error(HttpStatus.INTERNAL_SERVER_ERROR, "Không thể đọc file do lỗi máy chủ. Hãy kiểm tra log backend.");
        }
    }

    @PostMapping("/api/vocabulary/import/confirm")
    @Transactional
    public ResponseEntity<?> confirmVocabularyImport(
            @RequestBody VocabularyImportCommitRequest body,
            HttpServletRequest request) {
        Long userId = requireUser(request).getId();
        if (body == null || body.entries() == null || body.entries().isEmpty() || body.entries().size() > 500) {
            return error(HttpStatus.BAD_REQUEST, "Bản xem trước cần có từ 1 đến 500 mục từ vựng.");
        }
        String setName = limit(body.setName(), 100);
        if (setName.isBlank()) {
            return error(HttpStatus.BAD_REQUEST, "Hãy nhập tên bộ sưu tập hoặc chọn một sổ từ có sẵn.");
        }
        for (VocabularyImportEntry item : body.entries()) {
            if (item == null || item.japanese() == null || item.japanese().isBlank() || item.japanese().length() > 200
                    || exceeds(item.reading(), 200) || exceeds(item.vietnamese(), 500) || exceeds(item.example(), 600)) {
                return error(HttpStatus.BAD_REQUEST,
                        "Mỗi mục cần có từ tiếng Nhật hợp lệ; các trường khác phải đúng giới hạn ký tự.");
            }
        }

        Set<String> seenWords = new HashSet<>(vocabularyRepository.findAllByUserIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(entry -> VocabularyImportService.normalizeJapanese(entry.getJapanese()).toLowerCase(Locale.ROOT))
                .toList());
        List<VocabularyEntry> savedEntries = new ArrayList<>();
        int duplicatesSkipped = 0;
        for (VocabularyImportEntry item : body.entries()) {
            String japanese = VocabularyImportService.normalizeJapanese(item.japanese());
            if (!seenWords.add(japanese.toLowerCase(Locale.ROOT))) {
                duplicatesSkipped++;
                continue;
            }
            savedEntries.add(vocabularyRepository.save(new VocabularyEntry(
                    userId, japanese, setName, limit(item.reading(), 200),
                    limit(item.vietnamese(), 500), limit(item.example(), 600)
            )));
        }
        if (!savedEntries.isEmpty()) bookService.ensureBook(userId, setName);
        return ResponseEntity.ok(Map.of(
                "imported", savedEntries.size(),
                "duplicatesSkipped", duplicatesSkipped,
                "entries", savedEntries
        ));
    }

    public record VocabularyImportEntry(String japanese, String reading, String vietnamese, String example) {
    }

    public record VocabularyImportCommitRequest(String setName, List<VocabularyImportEntry> entries) {
    }
}
