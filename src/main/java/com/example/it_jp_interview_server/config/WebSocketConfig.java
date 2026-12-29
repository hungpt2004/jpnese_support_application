package com.example.it_jp_interview_server.config;

import com.example.it_jp_interview_server.kaiwa.realtime.RealtimeWebSocketHandler;

import jakarta.websocket.server.ServerContainer;
import java.util.Arrays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.ServletContextInitializer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistration;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.support.HttpSessionHandshakeInterceptor;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {
    private static final int MAX_WS_BUFFER_BYTES = 256 * 1024;
    private static final long MAX_WS_IDLE_MS = 10L * 60 * 1000;

    private final RealtimeWebSocketHandler realtimeWebSocketHandler;
    private final String allowedOriginsRaw;

    public WebSocketConfig(
            RealtimeWebSocketHandler realtimeWebSocketHandler,
            @Value("${app.ws.allowed-origins:}") String allowedOriginsRaw
    ) {
        this.realtimeWebSocketHandler = realtimeWebSocketHandler;
        this.allowedOriginsRaw = allowedOriginsRaw == null ? "" : allowedOriginsRaw.trim();
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        WebSocketHandlerRegistration reg = registry.addHandler(realtimeWebSocketHandler, "/ws/realtime")
                .addInterceptors(new HttpSessionHandshakeInterceptor());
        if (!allowedOriginsRaw.isBlank()) {
            String[] patterns = Arrays.stream(allowedOriginsRaw.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .toArray(String[]::new);
            if (patterns.length > 0) {
                reg.setAllowedOriginPatterns(patterns);
            }
        }
    }

    /**
     * Modern WebRTC SDP offers (VP8/VP9/H264/AV1 + Simulcast/RTX/ICE) routinely exceed Tomcat's
     * default 8 KB text frame buffer. Raising the limit to 256 KB prevents 1009 MESSAGE_TOO_BIG drops,
     * while staying safe under MockServletContext in MockMvc tests where ServerContainer is absent.
     */
    @Bean
    public ServletContextInitializer webSocketContainerBufferInitializer() {
        return servletContext -> {
            Object attr = servletContext.getAttribute("jakarta.websocket.server.ServerContainer");
            if (attr instanceof ServerContainer container) {
                container.setDefaultMaxTextMessageBufferSize(MAX_WS_BUFFER_BYTES);
                container.setDefaultMaxBinaryMessageBufferSize(MAX_WS_BUFFER_BYTES);
                container.setDefaultMaxSessionIdleTimeout(MAX_WS_IDLE_MS);
            }
        };
    }
}
