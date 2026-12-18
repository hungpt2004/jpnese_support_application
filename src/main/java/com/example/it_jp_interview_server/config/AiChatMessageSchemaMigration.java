package com.example.it_jp_interview_server.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;

@Component
public class AiChatMessageSchemaMigration implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(AiChatMessageSchemaMigration.class);
    private static final long LONGTEXT_CAPACITY = 4_294_967_295L;

    private final DataSource dataSource;
    private final JdbcTemplate jdbcTemplate;

    public AiChatMessageSchemaMigration(DataSource dataSource, JdbcTemplate jdbcTemplate) {
        this.dataSource = dataSource;
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void run(ApplicationArguments args) throws SQLException {
        try (Connection connection = dataSource.getConnection()) {
            String productName = connection.getMetaData().getDatabaseProductName();
            if (!productName.toLowerCase().contains("mysql")
                    && !productName.toLowerCase().contains("mariadb")) {
                return;
            }

            ColumnMetadata column = findContentColumn(connection.getMetaData(), connection.getCatalog());
            if (column == null) {
                throw new IllegalStateException("Missing ai_chat_messages.content column.");
            }
            if ("LONGTEXT".equalsIgnoreCase(column.typeName()) && column.size() >= LONGTEXT_CAPACITY) {
                return;
            }
        }

        jdbcTemplate.execute("ALTER TABLE ai_chat_messages MODIFY COLUMN content LONGTEXT NOT NULL");
        log.info("Expanded ai_chat_messages.content to LONGTEXT.");
    }

    private ColumnMetadata findContentColumn(DatabaseMetaData metadata, String catalog) throws SQLException {
        try (ResultSet columns = metadata.getColumns(catalog, null, "ai_chat_messages", "content")) {
            if (!columns.next()) return null;
            return new ColumnMetadata(columns.getString("TYPE_NAME"), columns.getLong("COLUMN_SIZE"));
        }
    }

    private record ColumnMetadata(String typeName, long size) {
    }
}
