package com.example.it_jp_interview_server.vocabulary.service;

import com.example.it_jp_interview_server.vocabulary.domain.VocabularyEntry;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;

@Service
public class VocabularyBulkJdbcService {
    private static final int MULTI_ROW_CHUNK_SIZE = 300;
    private static final String SELECT_COLUMNS =
            "SELECT id, japanese, set_name, reading, vietnamese, example, han_viet, "
                    + "starred, srs_interval_days, srs_ease_factor, srs_reps, srs_lapses, srs_due_at, "
                    + "mastery_status, created_at FROM vocabulary_entries ";

    private static final RowMapper<VocabularyRowDto> VOCAB_ROW_MAPPER = VocabularyBulkJdbcService::mapVocabularyRow;

    private final JdbcTemplate jdbcTemplate;

    public VocabularyBulkJdbcService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public record VocabularyRowDto(
            Long id,
            String japanese,
            String setName,
            String reading,
            String vietnamese,
            String example,
            String hanViet,
            boolean starred,
            int srsIntervalDays,
            double srsEaseFactor,
            int srsReps,
            int srsLapses,
            Instant srsDueAt,
            String masteryStatus,
            Instant createdAt
    ) {
    }

    /**
     * Inserts large batches of vocabulary entries using multi-row SQL INSERT chunks.
     * Bypasses Hibernate's IDENTITY batching limitation so 1,000-2,000 rows execute in 4-7 round-trips instead of 1,000-2,000.
     */
    public int bulkInsertEntries(List<VocabularyEntry> entries) {
        if (entries == null || entries.isEmpty()) {
            return 0;
        }
        int totalInserted = 0;
        Instant baseTime = Instant.now();

        for (int start = 0; start < entries.size(); start += MULTI_ROW_CHUNK_SIZE) {
            int end = Math.min(entries.size(), start + MULTI_ROW_CHUNK_SIZE);
            List<VocabularyEntry> chunk = entries.subList(start, end);

            StringBuilder sql = new StringBuilder(
                    "INSERT INTO vocabulary_entries ("
                            + "user_id, japanese, set_name, reading, vietnamese, example, han_viet, "
                            + "starred, srs_interval_days, srs_ease_factor, srs_reps, srs_lapses, srs_due_at, "
                            + "mastery_status, mastery_reward_claimed, created_at) VALUES "
            );
            List<Object> params = new ArrayList<>(chunk.size() * 16);
            String placeholder = "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";

            for (int i = 0; i < chunk.size(); i++) {
                if (i > 0) sql.append(',');
                sql.append(placeholder);
                VocabularyEntry e = chunk.get(i);
                Instant created = e.getCreatedAt() != null
                        ? e.getCreatedAt()
                        : baseTime.plusMillis(start + i);

                params.add(e.getUserId());
                params.add(e.getJapanese());
                params.add(e.getSetName());
                params.add(e.getReading());
                params.add(e.getVietnamese());
                params.add(e.getExample());
                params.add(e.getHanViet());
                params.add(e.isStarred());
                params.add(e.getSrsIntervalDays());
                params.add(e.getSrsEaseFactor());
                params.add(e.getSrsReps());
                params.add(e.getSrsLapses());
                params.add(e.getSrsDueAt() != null ? Timestamp.from(e.getSrsDueAt()) : null);
                params.add(e.getMasteryStatus());
                params.add(e.isMasteryRewardClaimed());
                params.add(Timestamp.from(created));
            }

            totalInserted += jdbcTemplate.update(sql.toString(), params.toArray());
        }

        return totalInserted;
    }

    public List<VocabularyRowDto> findAllFastByUserId(Long userId) {
        String sql = SELECT_COLUMNS + "WHERE user_id = ? ORDER BY created_at DESC, id DESC";
        return jdbcTemplate.query(sql, VOCAB_ROW_MAPPER, userId);
    }

    /**
     * Incremental fetch: returns only rows created strictly after {@code since}.
     */
    public List<VocabularyRowDto> findCreatedSinceFastByUserId(Long userId, Instant since) {
        String sql = SELECT_COLUMNS + "WHERE user_id = ? AND created_at > ? ORDER BY created_at DESC, id DESC";
        return jdbcTemplate.query(sql, VOCAB_ROW_MAPPER, userId, Timestamp.from(since));
    }

    /**
     * Lightweight single-query fingerprint for HTTP ETag / If-None-Match (304 Not Modified).
     * Covers row count, IDs, text lengths, mastery counts, stars, and SRS counters so any edit invalidates the ETag.
     */
    public String computeUserVocabularyEtag(Long userId) {
        String sql = """
                SELECT COUNT(*),
                       COALESCE(MAX(id), 0),
                       COALESCE(SUM(CASE WHEN mastery_status = 'MASTERED' THEN 1 ELSE 0 END), 0),
                       COALESCE(SUM(CASE WHEN mastery_status = 'PARTIAL' THEN 1 ELSE 0 END), 0),
                       COALESCE(SUM(CASE WHEN starred = TRUE THEN 1 ELSE 0 END), 0),
                       COALESCE(SUM(srs_reps), 0),
                       COALESCE(SUM(srs_lapses), 0),
                       COALESCE(SUM(LENGTH(COALESCE(japanese, '')) + LENGTH(COALESCE(reading, ''))
                            + LENGTH(COALESCE(vietnamese, '')) + LENGTH(COALESCE(example, ''))
                            + LENGTH(COALESCE(han_viet, '')) + LENGTH(COALESCE(set_name, ''))), 0)
                FROM vocabulary_entries
                WHERE user_id = ?
                """;
        return jdbcTemplate.queryForObject(sql, (rs, rowNum) -> {
            String raw = rs.getLong(1) + ":" + rs.getLong(2) + ":" + rs.getLong(3) + ":" + rs.getLong(4)
                    + ":" + rs.getLong(5) + ":" + rs.getLong(6) + ":" + rs.getLong(7) + ":" + rs.getLong(8);
            return "W/\"vocab-" + raw + "\"";
        }, userId);
    }

    public List<VocabularyRowDto> findSetFastByUserIdAndSetNameIgnoreCase(Long userId, String setName) {
        String sql = SELECT_COLUMNS + "WHERE user_id = ? AND LOWER(set_name) = LOWER(?) ORDER BY created_at DESC, id DESC";
        return jdbcTemplate.query(sql, VOCAB_ROW_MAPPER, userId, setName == null ? "" : setName.trim());
    }

    private static VocabularyRowDto mapVocabularyRow(ResultSet rs, int rowNum) throws SQLException {
        Timestamp dueTs = rs.getTimestamp("srs_due_at");
        Timestamp createdTs = rs.getTimestamp("created_at");
        String status = VocabularyEntry.normalizeMasteryStatus(rs.getString("mastery_status"));
        double ease = rs.getDouble("srs_ease_factor");
        return new VocabularyRowDto(
                rs.getLong("id"),
                rs.getString("japanese"),
                rs.getString("set_name"),
                rs.getString("reading"),
                rs.getString("vietnamese"),
                rs.getString("example"),
                rs.getString("han_viet"),
                rs.getBoolean("starred"),
                rs.getInt("srs_interval_days"),
                ease <= 0 ? 2.5 : ease,
                rs.getInt("srs_reps"),
                rs.getInt("srs_lapses"),
                dueTs != null ? dueTs.toInstant() : null,
                status != null ? status : VocabularyEntry.MASTERY_UNLEARNED,
                createdTs != null ? createdTs.toInstant() : Instant.now()
        );
    }
}
