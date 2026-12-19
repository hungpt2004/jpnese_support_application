package com.example.it_jp_interview_server.config;

import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

/**
 * Attaches W3C Server-Timing header right before JSON serialization commits the HTTP response,
 * so Chrome DevTools -> Network -> Timing shows server duration and SQL query count reliably.
 */
@RestControllerAdvice
public class ServerTimingAdvice implements ResponseBodyAdvice<Object> {
    @Override
    public boolean supports(MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) {
        return true;
    }

    @Override
    public Object beforeBodyWrite(
            Object body,
            MethodParameter returnType,
            MediaType selectedContentType,
            Class<? extends HttpMessageConverter<?>> selectedConverterType,
            ServerHttpRequest request,
            ServerHttpResponse response
    ) {
        if (request instanceof ServletServerHttpRequest servletReq) {
            Object startObj = servletReq.getServletRequest().getAttribute(RequestTimingFilter.START_NS_ATTR);
            if (startObj instanceof Long startNs) {
                long durationMs = Math.max(0L, (System.nanoTime() - startNs) / 1_000_000L);
                int sqlCount = SqlTimingInspector.currentCount();
                response.getHeaders().set("Server-Timing",
                        "app;dur=" + durationMs + ", sql;desc=\"queries=" + sqlCount + "\"");
            }
        }
        return body;
    }
}
