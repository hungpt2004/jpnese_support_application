package com.example.it_jp_interview_server.translation.service;

import com.example.it_jp_interview_server.shared.exception.ApiException;
import com.example.it_jp_interview_server.vocabulary.domain.ExternalSyncState;
import com.example.it_jp_interview_server.vocabulary.persistence.ExternalSyncStateRepository;
import com.example.it_jp_interview_server.vocabulary.service.ExternalHttpFetchService;

import java.io.StringReader;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicInteger;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Fetches real Japanese news articles from official public RSS feeds (NHK NEWS WEB)
 * via {@link ExternalHttpFetchService}, using ETag / Last-Modified conditional requests,
 * TTL caching, robots.txt compliance, and URL deduplication.
 */
@Service
public class JapaneseNewsService {
    private static final Logger log = LoggerFactory.getLogger(JapaneseNewsService.class);
    public static final String SOURCE_KEY = "nhk-news-rss";
    private static final long FEED_TTL_MS = 30L * 60 * 1000; // 30 minutes

    public record FeedSource(String id, String sourceName, String categoryLabel, String rssUrl) {
    }

    public record NewsArticle(
            String title,
            String description,
            String url,
            String publishedAt,
            String categoryLabel,
            String sourceName
    ) {
    }

    private record CachedFeed(List<NewsArticle> articles, String etag, String lastModified, long expiresAtMs) {
    }

    private static final List<FeedSource> DEFAULT_FEEDS = List.of(
            new FeedSource("nhk-top", "NHK NEWS WEB", "主要ニュース", "https://www3.nhk.or.jp/rss/news/cat0.xml"),
            new FeedSource("nhk-society", "NHK NEWS WEB", "社会ニュース", "https://www3.nhk.or.jp/rss/news/cat4.xml"),
            new FeedSource("nhk-economy", "NHK NEWS WEB", "経済ニュース", "https://www3.nhk.or.jp/rss/news/cat5.xml"),
            new FeedSource("nhk-science", "NHK NEWS WEB", "科学・文化", "https://www3.nhk.or.jp/rss/news/cat3.xml")
    );

    private final ExternalHttpFetchService httpFetchService;
    private final ExternalSyncStateRepository syncStateRepository;
    private final ConcurrentHashMap<String, CachedFeed> feedCache = new ConcurrentHashMap<>();
    private final AtomicInteger rotationCursor = new AtomicInteger(0);
    private volatile List<FeedSource> feedSources = DEFAULT_FEEDS;

    public JapaneseNewsService(
            ExternalHttpFetchService httpFetchService,
            ExternalSyncStateRepository syncStateRepository
    ) {
        this.httpFetchService = httpFetchService;
        this.syncStateRepository = syncStateRepository;
    }

    public void setFeedSourcesForTesting(List<FeedSource> customSources) {
        this.feedSources = (customSources == null || customSources.isEmpty()) ? DEFAULT_FEEDS : List.copyOf(customSources);
        this.feedCache.clear();
    }

    public void clearCacheForTesting() {
        this.feedCache.clear();
    }

    /**
     * Picks a real, non-fabricated Japanese news article from official NHK NEWS WEB RSS feeds,
     * preferring articles the learner has not practiced before.
     */
    public NewsArticle pickFreshArticle(Set<String> excludedUrls) {
        Set<String> excluded = excludedUrls == null ? Set.of() : excludedUrls;
        List<FeedSource> sources = feedSources;
        int startIdx = Math.floorMod(rotationCursor.getAndIncrement(), sources.size());

        Map<String, NewsArticle> collectedByUrl = new LinkedHashMap<>();
        List<NewsArticle> freshCandidates = new ArrayList<>();

        for (int offset = 0; offset < sources.size(); offset++) {
            FeedSource feed = sources.get((startIdx + offset) % sources.size());
            List<NewsArticle> articles = loadFeedArticles(feed);
            for (NewsArticle article : articles) {
                collectedByUrl.putIfAbsent(article.url(), article);
                if (!excluded.contains(article.url())) {
                    freshCandidates.add(article);
                }
            }
            // Stop early as soon as we have fresh articles without hammering every RSS category feed
            if (!freshCandidates.isEmpty()) {
                break;
            }
        }

        if (!freshCandidates.isEmpty()) {
            int pick = ThreadLocalRandom.current().nextInt(Math.min(freshCandidates.size(), 8));
            return freshCandidates.get(pick);
        }

        if (!collectedByUrl.isEmpty()) {
            List<NewsArticle> all = new ArrayList<>(collectedByUrl.values());
            return all.get(ThreadLocalRandom.current().nextInt(all.size()));
        }

        throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Không thể kết nối nguồn tin chính thức NHK NEWS WEB lúc này. Vui lòng thử lại sau."
        );
    }

    private List<NewsArticle> loadFeedArticles(FeedSource feed) {
        long now = System.currentTimeMillis();
        CachedFeed cached = feedCache.get(feed.id());
        if (cached != null && now < cached.expiresAtMs() && !cached.articles().isEmpty()) {
            httpFetchService.recordCacheHit(SOURCE_KEY);
            return cached.articles();
        }

        try {
            return httpFetchService.coalesce("news-feed:" + feed.id(), () -> fetchFeedWithConditionalHeaders(feed, cached));
        } catch (Exception ex) {
            log.warn("Failed loading official news feed {}: {}", feed.rssUrl(), ex.getMessage());
            return cached != null ? cached.articles() : List.of();
        }
    }

    private List<NewsArticle> fetchFeedWithConditionalHeaders(FeedSource feed, CachedFeed previous) {
        long now = System.currentTimeMillis();
        String reqEtag = previous == null ? "" : previous.etag();
        String reqLastMod = previous == null ? "" : previous.lastModified();

        try {
            ExternalHttpFetchService.FetchResult result = httpFetchService.getWithRetry(
                    SOURCE_KEY,
                    feed.rssUrl(),
                    reqEtag,
                    reqLastMod,
                    Duration.ofSeconds(10),
                    2,
                    Map.of("Accept", "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8")
            );

            if (result.notModified() && previous != null && !previous.articles().isEmpty()) {
                feedCache.put(feed.id(), new CachedFeed(
                        previous.articles(),
                        result.etag(),
                        result.lastModified(),
                        now + FEED_TTL_MS
                ));
                httpFetchService.recordSyncOutcomes(SOURCE_KEY, 0, 0, previous.articles().size());
                recordSyncState(true, feed.id(), result.etag(), result.lastModified(),
                        result.attempts(), 0, 0, previous.articles().size(), 0, 1, result.durationMs(), null);
                return previous.articles();
            }

            if (result.isSuccess() && result.body() != null && !result.body().isBlank()) {
                List<NewsArticle> parsed = parseRssXml(result.body(), feed);
                if (!parsed.isEmpty()) {
                    long newCount = countNewArticles(previous == null ? List.of() : previous.articles(), parsed);
                    long unchanged = Math.max(0, parsed.size() - newCount);
                    feedCache.put(feed.id(), new CachedFeed(parsed, result.etag(), result.lastModified(), now + FEED_TTL_MS));
                    httpFetchService.recordSyncOutcomes(SOURCE_KEY, newCount, 0, unchanged);
                    recordSyncState(true, feed.id(), result.etag(), result.lastModified(),
                            result.attempts(), newCount, 0, unchanged, 0, 0, result.durationMs(), null);
                    return parsed;
                }
            }

            recordSyncState(false, feed.id(), null, null, result.attempts(), 0, 0, 0, 1, 0,
                    result.durationMs(), "HTTP " + result.statusCode());
        } catch (Exception ex) {
            log.warn("Official news RSS request failed for {}: {}", feed.rssUrl(), ex.getMessage());
            recordSyncState(false, feed.id(), null, null, 1, 0, 0, 0, 1, 0, 0, ex.getMessage());
        }

        return previous != null ? previous.articles() : List.of();
    }

    private long countNewArticles(List<NewsArticle> previous, List<NewsArticle> current) {
        Set<String> prevUrls = previous.stream().map(NewsArticle::url).collect(java.util.stream.Collectors.toSet());
        return current.stream().filter(a -> !prevUrls.contains(a.url())).count();
    }

    private void recordSyncState(
            boolean markSynced,
            String cursor,
            String etag,
            String lastModified,
            long requests,
            long added,
            long updated,
            long unchanged,
            long failed,
            long hits,
            long durationMs,
            String error
    ) {
        try {
            ExternalSyncState state = syncStateRepository.findBySourceKey(SOURCE_KEY)
                    .orElseGet(() -> new ExternalSyncState(SOURCE_KEY));
            state.recordRun(markSynced, cursor, etag, lastModified, requests, added, updated, unchanged, failed, hits, durationMs, error);
            syncStateRepository.save(state);
        } catch (Exception ex) {
            log.debug("Could not persist news sync state: {}", ex.getMessage());
        }
    }

    static List<NewsArticle> parseRssXml(String xml, FeedSource feed) {
        List<NewsArticle> list = new ArrayList<>();
        if (xml == null || xml.isBlank()) {
            return list;
        }
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.setXIncludeAware(false);
            factory.setExpandEntityReferences(false);

            DocumentBuilder builder = factory.newDocumentBuilder();
            Document doc = builder.parse(new InputSource(new StringReader(xml.trim())));
            NodeList items = doc.getElementsByTagName("item");
            Map<String, NewsArticle> deduped = new LinkedHashMap<>();

            for (int i = 0; i < items.getLength() && deduped.size() < 25; i++) {
                Node node = items.item(i);
                if (!(node instanceof Element el)) continue;
                String title = cleanText(childText(el, "title"), 240);
                String link = cleanText(childText(el, "link"), 480);
                String description = cleanText(childText(el, "description"), 1200);
                String pubDate = cleanText(childText(el, "pubDate"), 80);
                if (title.isBlank() || link.isBlank()) continue;
                if (description.isBlank()) {
                    description = title;
                }
                deduped.putIfAbsent(link, new NewsArticle(
                        title,
                        description,
                        link,
                        pubDate,
                        feed.categoryLabel(),
                        feed.sourceName()
                ));
            }
            list.addAll(deduped.values());
        } catch (Exception ex) {
            log.warn("Failed to parse RSS XML from {}: {}", feed.rssUrl(), ex.getMessage());
        }
        return list;
    }

    private static String childText(Element parent, String tagName) {
        NodeList nodes = parent.getElementsByTagName(tagName);
        if (nodes == null || nodes.getLength() == 0) return "";
        String content = nodes.item(0).getTextContent();
        return content == null ? "" : content.trim();
    }

    private static String cleanText(String raw, int maxLen) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
        return cleaned.length() > maxLen ? cleaned.substring(0, maxLen) : cleaned;
    }
}
