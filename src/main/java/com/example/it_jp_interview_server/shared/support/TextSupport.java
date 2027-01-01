package com.example.it_jp_interview_server.shared.support;

import java.util.Map;

/**
 * Shared stateless helpers for safe text truncation and flexible map parameter reading
 * reused across controllers and services.
 */
public final class TextSupport {
    private TextSupport() {
    }

    /** Truncates non-null text without trimming leading/trailing whitespace. */
    public static String limit(String value, int max) {
        if (value == null || max <= 0) {
            return "";
        }
        return value.length() > max ? value.substring(0, max) : value;
    }

    /** Trims and safely caps length (equivalent to prior private safe/limit helpers). */
    public static String safe(String value, int max) {
        if (value == null || max <= 0) {
            return "";
        }
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }

    public static String bodyString(Map<String, Object> body, String key) {
        if (body == null || key == null) {
            return "";
        }
        Object val = body.get(key);
        return val == null ? "" : String.valueOf(val);
    }

    public static int bodyInt(Map<String, Object> body, String key, int fallback) {
        if (body == null || key == null) {
            return fallback;
        }
        Object val = body.get(key);
        if (val instanceof Number n) {
            return n.intValue();
        }
        if (val instanceof String s && !s.isBlank()) {
            try {
                return Integer.parseInt(s.trim());
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }

    public static Long bodyLong(Map<String, Object> body, String key) {
        if (body == null || key == null) {
            return null;
        }
        Object val = body.get(key);
        if (val instanceof Number n) {
            return n.longValue();
        }
        if (val instanceof String s && !s.isBlank()) {
            try {
                return Long.parseLong(s.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }
}
