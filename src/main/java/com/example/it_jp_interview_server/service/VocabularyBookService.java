package com.example.it_jp_interview_server.service;

import com.example.it_jp_interview_server.model.VocabularyBook;
import com.example.it_jp_interview_server.model.VocabularyEntry;
import com.example.it_jp_interview_server.repository.VocabularyBookRepository;
import com.example.it_jp_interview_server.repository.VocabularyEntryRepository;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class VocabularyBookService {
    private final VocabularyBookRepository bookRepository;
    private final VocabularyEntryRepository vocabularyRepository;

    public VocabularyBookService(
            VocabularyBookRepository bookRepository,
            VocabularyEntryRepository vocabularyRepository) {
        this.bookRepository = bookRepository;
        this.vocabularyRepository = vocabularyRepository;
    }

    public void synchronizeLegacyBooks(Long userId) {
        vocabularyRepository.findDistinctSetNamesByUserId(userId).stream()
                .filter(name -> name != null && !name.isBlank())
                .forEach(name -> ensureBook(userId, name));
    }

    public void ensureBook(Long userId, String name) {
        String normalizedName = name == null || name.isBlank() ? "Từ vựng của tôi" : name.trim();
        if (normalizedName.length() > 100) normalizedName = normalizedName.substring(0, 100);
        String finalName = normalizedName;
        bookRepository.findByUserIdAndNameIgnoreCase(userId, finalName)
                .orElseGet(() -> bookRepository.save(new VocabularyBook(userId, finalName)));
    }

    public Map<String, Object> bookSummary(VocabularyBook book, String ownerName, long entryCount) {
        return buildSummary(book, ownerName, entryCount, 0L, 0L, entryCount, 0);
    }

    public Map<String, Object> bookSummary(VocabularyBook book, String ownerName, List<VocabularyEntry> entries) {
        MasteryStats stats = calculateMasteryStats(entries);
        return buildSummary(book, ownerName, stats.totalCount(), stats.masteredCount(),
                stats.partialCount(), stats.unlearnedCount(), stats.masteryPercent());
    }

    public MasteryStats calculateMasteryStats(List<VocabularyEntry> entries) {
        if (entries == null || entries.isEmpty()) {
            return new MasteryStats(0, 0, 0, 0, 0);
        }
        long mastered = 0;
        long partial = 0;
        long unlearned = 0;
        for (VocabularyEntry entry : entries) {
            String status = entry.getMasteryStatus();
            if (VocabularyEntry.MASTERY_MASTERED.equals(status)) {
                mastered++;
            } else if (VocabularyEntry.MASTERY_PARTIAL.equals(status)) {
                partial++;
            } else {
                unlearned++;
            }
        }
        long total = entries.size();
        int percent = (int) Math.round((mastered * 100.0 + partial * 50.0) / total);
        return new MasteryStats(total, mastered, partial, unlearned, Math.max(0, Math.min(100, percent)));
    }

    private Map<String, Object> buildSummary(
            VocabularyBook book,
            String ownerName,
            long entryCount,
            long masteredCount,
            long partialCount,
            long unlearnedCount,
            int masteryPercent) {
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("id", book.getId());
        summary.put("name", book.getName());
        summary.put("description", book.getDescription());
        summary.put("isPublic", book.isPublic());
        summary.put("entryCount", entryCount);
        summary.put("masteredCount", masteredCount);
        summary.put("partialCount", partialCount);
        summary.put("unlearnedCount", unlearnedCount);
        summary.put("masteryPercent", masteryPercent);
        summary.put("ownerName", ownerName);
        summary.put("createdAt", book.getCreatedAt());
        return summary;
    }

    public record MasteryStats(
            long totalCount,
            long masteredCount,
            long partialCount,
            long unlearnedCount,
            int masteryPercent
    ) {
    }
}
