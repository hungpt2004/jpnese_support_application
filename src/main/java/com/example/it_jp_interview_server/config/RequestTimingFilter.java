package com.example.it_jp_interview_server.config;

import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.sql.DataSource;
import java.io.IOException;

/**
 * Measures end-to-end HTTP request latency (including session lookup, controller, service,
 * and database queries), exposes W3C Server-Timing headers for browser DevTools, and logs
 * slow or query-heavy requests with HikariCP pool utilization.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RequestTimingFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(RequestTimingFilter.class);

    static final String START_NS_ATTR = "kotoba.perf.startNs";
    private final DataSource dataSource;
    private final long slowRequestThresholdMs;
    private final int highSqlThreshold;

    public RequestTimingFilter(
            ObjectProvider<DataSource> dataSourceProvider,
            @Value("${app.perf.slow-request-ms:400}") long slowRequestThresholdMs,
            @Value("${app.perf.high-sql-count:15}") int highSqlThreshold
    ) {
        this.dataSource = dataSourceProvider.getIfAvailable();
        this.slowRequestThresholdMs = Math.max(50L, slowRequestThresholdMs);
        this.highSqlThreshold = Math.max(5, highSqlThreshold);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return path.startsWith("/ws/") || path.equals("/favicon.svg") || path.equals("/favicon.ico");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean isApi = path.startsWith("/api/");
        long startNs = System.nanoTime();
        request.setAttribute(START_NS_ATTR, startNs);
        if (isApi) {
            SqlTimingInspector.beginRequest();
        }
        try {
            filterChain.doFilter(request, response);
        } finally {
            long durationMs = Math.max(0L, (System.nanoTime() - startNs) / 1_000_000L);
            int sqlCount = isApi ? SqlTimingInspector.endRequestAndGetCount() : 0;

            if (!response.isCommitted() && response.getHeader("Server-Timing") == null) {
                String timing = isApi
                        ? "app;dur=" + durationMs + ", sql;desc=\"queries=" + sqlCount + "\""
                        : "app;dur=" + durationMs;
                response.addHeader("Server-Timing", timing);
            }

            if (isApi && !path.equals("/api/health") && (durationMs >= slowRequestThresholdMs || sqlCount >= highSqlThreshold)) {
                log.warn("PERF {} {} -> {} in {}ms | sql={} | {}",
                        request.getMethod(), path, response.getStatus(), durationMs, sqlCount, poolSummary());
            } else if (isApi && log.isDebugEnabled()) {
                log.debug("PERF {} {} -> {} in {}ms | sql={}",
                        request.getMethod(), path, response.getStatus(), durationMs, sqlCount);
            }
        }
    }

    private String poolSummary() {
        if (dataSource instanceof HikariDataSource hikari) {
            HikariPoolMXBean mx = hikari.getHikariPoolMXBean();
            if (mx != null) {
                return "pool(active=" + mx.getActiveConnections()
                        + ", idle=" + mx.getIdleConnections()
                        + ", waiting=" + mx.getThreadsAwaitingConnection()
                        + ", total=" + mx.getTotalConnections() + ")";
            }
        }
        return "pool=n/a";
    }
}
