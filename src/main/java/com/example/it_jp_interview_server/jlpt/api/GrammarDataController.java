package com.example.it_jp_interview_server.jlpt.api;

import com.example.it_jp_interview_server.shared.service.ProtectedDatasetService;

import java.nio.charset.StandardCharsets;
import java.util.Optional;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves JLPT grammar JSON catalogs (`/modules/grammar/grammar-n*.json` and `/data/grammar-n*.json`)
 * from classpath when present or from MySQL `protected_datasets` when gitignored in production.
 */
@RestController
public class GrammarDataController {
    private static final MediaType JSON_UTF8 = new MediaType("application", "json", StandardCharsets.UTF_8);

    private final ProtectedDatasetService datasetService;

    public GrammarDataController(ProtectedDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    @GetMapping({
            "/modules/grammar/{filename:grammar-n[1-5]\\.json}",
            "/data/{filename:grammar-n[1-5]\\.json}"
    })
    public ResponseEntity<String> getGrammarCatalog(
            @PathVariable String filename,
            @RequestHeader(value = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch
    ) {
        Optional<ProtectedDatasetService.CachedDataset> found = datasetService.findCached(
                "grammar/" + filename,
                "static/modules/grammar/" + filename,
                "static/data/" + filename
        );
        if (found.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        ProtectedDatasetService.CachedDataset cached = found.get();
        String etag = "\"grammar-" + cached.sha256().substring(0, Math.min(16, cached.sha256().length())) + "\"";
        if (ifNoneMatch != null && ifNoneMatch.contains(etag)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .cacheControl(CacheControl.noCache().cachePublic())
                    .eTag(etag)
                    .build();
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noCache().cachePublic())
                .eTag(etag)
                .contentType(JSON_UTF8)
                .body(cached.content());
    }
}
