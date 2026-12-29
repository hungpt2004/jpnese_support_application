package com.example.it_jp_interview_server.vocabulary.service;

import com.example.it_jp_interview_server.vocabulary.domain.VocabularyBook;
import com.example.it_jp_interview_server.vocabulary.domain.VocabularyEntry;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyBookRepository;
import com.example.it_jp_interview_server.vocabulary.persistence.VocabularyEntryRepository;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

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
        synchronizeAndListBooks(userId);
    }

    public List<VocabularyBook> synchronizeAndListBooks(Long userId) {
        List<VocabularyBook> books = new java.util.ArrayList<>(bookRepository.findAllByUserIdOrderByCreatedAtDesc(userId));
        java.util.Set<String> existingNames = new java.util.HashSet<>();
        for (VocabularyBook book : books) {
            if (book.getName() != null) {
                existingNames.add(book.getName().trim().toLowerCase(java.util.Locale.ROOT));
            }
        }
        List<VocabularyBook> missing = new java.util.ArrayList<>();
        for (String name : vocabularyRepository.findDistinctSetNamesByUserId(userId)) {
            if (name == null || name.isBlank()) continue;
            String normalized = name.trim();
            if (normalized.length() > 100) normalized = normalized.substring(0, 100);
            String key = normalized.toLowerCase(java.util.Locale.ROOT);
            if (existingNames.add(key)) {
                missing.add(new VocabularyBook(userId, normalized));
            }
        }
        if (!missing.isEmpty()) {
            books.addAll(0, bookRepository.saveAll(missing));
        }
        return books;
    }

    public Map<String, Object> bookSummary(VocabularyBook book, String ownerName, MasteryStats stats) {
        MasteryStats safe = stats == null ? new MasteryStats(0, 0, 0, 0, 0) : stats;
        return buildSummary(book, ownerName, safe.totalCount(), safe.masteredCount(),
                safe.partialCount(), safe.unlearnedCount(), safe.masteryPercent());
    }

    public Map<String, MasteryStats> masteryStatsByBook(Long userId) {
        Map<String, long[]> counts = new java.util.HashMap<>();
        for (Object[] row : vocabularyRepository.countMasteryByUserId(userId)) {
            String setName = row[0] == null ? "" : String.valueOf(row[0]);
            String status = row[1] == null ? VocabularyEntry.MASTERY_UNLEARNED : String.valueOf(row[1]);
            long cnt = ((Number) row[2]).longValue();
            long[] bucket = counts.computeIfAbsent(setName, ignored -> new long[3]); // [mastered, partial, unlearned]
            if (VocabularyEntry.MASTERY_MASTERED.equals(status)) bucket[0] += cnt;
            else if (VocabularyEntry.MASTERY_PARTIAL.equals(status)) bucket[1] += cnt;
            else bucket[2] += cnt;
        }
        Map<String, MasteryStats> result = new java.util.HashMap<>();
        counts.forEach((setName, b) -> {
            long total = b[0] + b[1] + b[2];
            int pct = total == 0 ? 0 : (int) Math.round((b[0] * 100.0 + b[1] * 50.0) / total);
            result.put(setName, new MasteryStats(total, b[0], b[1], b[2], Math.max(0, Math.min(100, pct))));
        });
        return result;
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
        summary.put("ownerId", book.getUserId());
        summary.put("ownerName", ownerName);
        summary.put("usageCount", book.getUsageCount());
        summary.put("sourceBookId", book.getSourceBookId());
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
