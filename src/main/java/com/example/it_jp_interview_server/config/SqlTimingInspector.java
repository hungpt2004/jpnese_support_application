package com.example.it_jp_interview_server.config;

import org.hibernate.resource.jdbc.spi.StatementInspector;

/**
 * Counts SQL statements executed during each HTTP request (per thread) without adding
 * extra dependencies or modifying SQL queries. Exposed via Server-Timing header and slow logs.
 */
public class SqlTimingInspector implements StatementInspector {
    private static final ThreadLocal<RequestSqlStats> STATS = ThreadLocal.withInitial(RequestSqlStats::new);

    public static final class RequestSqlStats {
        private int count;
        private boolean active;

        public void start() {
            count = 0;
            active = true;
        }

        public int stop() {
            int total = count;
            count = 0;
            active = false;
            return total;
        }

        int currentCount() {
            return count;
        }

        void increment() {
            if (active) {
                count++;
            }
        }
    }

    public static void beginRequest() {
        STATS.get().start();
    }

    public static int currentCount() {
        return STATS.get().currentCount();
    }

    public static int endRequestAndGetCount() {
        int count = STATS.get().stop();
        STATS.remove();
        return count;
    }

    @Override
    public String inspect(String sql) {
        RequestSqlStats stats = STATS.get();
        stats.increment();
        return sql;
    }
}
