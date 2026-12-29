package com.example.it_jp_interview_server.config;

import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.stereotype.Component;

/**
 * One-shot CLI seeder to sync local gitignored datasets (JLPT, SpeedMaster, Kanji, Grammar, Nippo rules)
 * into MySQL (`protected_datasets`):
 * {@code .\gradlew.bat bootRun --args="--spring.main.web-application-type=none --app.seed-datasets=true"}
 */
@Component
@ConditionalOnProperty(name = "app.seed-datasets", havingValue = "true")
public class ProtectedDatasetSeederRunner implements CommandLineRunner {
    private static final Logger log = LoggerFactory.getLogger(ProtectedDatasetSeederRunner.class);

    private final ProtectedDatasetService datasetService;
    private final ConfigurableApplicationContext applicationContext;

    public ProtectedDatasetSeederRunner(
            ProtectedDatasetService datasetService,
            ConfigurableApplicationContext applicationContext
    ) {
        this.datasetService = datasetService;
        this.applicationContext = applicationContext;
    }

    @Override
    public void run(String... args) {
        ProtectedDatasetService.SyncReport report = datasetService.syncAllLocalDatasets();
        log.info("=== PROTECTED DATASETS SEEDED === updated={}, unchanged={}, missing={}, keys={}",
                report.updated(), report.unchanged(), report.missing(), report.syncedKeys().size());
        int exitCode = SpringApplication.exit(applicationContext, () -> 0);
        System.exit(exitCode);
    }
}
