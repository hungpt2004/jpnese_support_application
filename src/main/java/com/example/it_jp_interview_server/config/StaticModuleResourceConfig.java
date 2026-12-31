package com.example.it_jp_interview_server.config;

import java.util.concurrent.TimeUnit;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Resolves static module assets grouped by feature folder under {@code static/modules/}
 * while keeping canonical {@code /js/**}, {@code /pages/**}, {@code /data/**}, and
 * {@code /modules/**} URLs working seamlessly.
 */
@Configuration
public class StaticModuleResourceConfig implements WebMvcConfigurer {

    private static final CacheControl STATIC_CACHE = CacheControl.maxAge(30, TimeUnit.DAYS).cachePublic();
    private static final CacheControl REVALIDATE_CACHE = CacheControl.noCache().cachePublic();

    private static final String[] MODULE_LOCATIONS = {
            "classpath:/static/modules/core/",
            "classpath:/static/modules/vocabulary/",
            "classpath:/static/modules/kanji/",
            "classpath:/static/modules/grammar/",
            "classpath:/static/modules/jlpt/",
            "classpath:/static/modules/translation/",
            "classpath:/static/modules/career/",
            "classpath:/static/modules/work/",
            "classpath:/static/modules/social/",
            "classpath:/static/modules/gamification/"
    };

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        // Revalidate editable JSON datasets via ETag so newly added grammar/textbook data appears immediately
        registry.addResourceHandler("/modules/grammar/*.json")
                .addResourceLocations("classpath:/static/modules/grammar/")
                .setCacheControl(REVALIDATE_CACHE);
        registry.addResourceHandler("/modules/vocabulary/*.json")
                .addResourceLocations("classpath:/static/modules/vocabulary/")
                .setCacheControl(REVALIDATE_CACHE);
        registry.addResourceHandler("/modules/vocabulary/textbooks/*.json")
                .addResourceLocations("classpath:/static/modules/vocabulary/textbooks/")
                .setCacheControl(REVALIDATE_CACHE);
        registry.addResourceHandler("/data/**")
                .addResourceLocations(withLegacyFallback("classpath:/static/data/"))
                .setCacheControl(REVALIDATE_CACHE);
        registry.addResourceHandler("/modules/**")
                .addResourceLocations("classpath:/static/modules/")
                .setCacheControl(STATIC_CACHE);
        registry.addResourceHandler("/js/**")
                .addResourceLocations(withLegacyFallback("classpath:/static/js/"))
                .setCacheControl(STATIC_CACHE);
        registry.addResourceHandler("/pages/**")
                .addResourceLocations(withLegacyFallback("classpath:/static/pages/"))
                .setCacheControl(REVALIDATE_CACHE);
    }

    private static String[] withLegacyFallback(String legacyLocation) {
        String[] all = new String[MODULE_LOCATIONS.length + 1];
        System.arraycopy(MODULE_LOCATIONS, 0, all, 0, MODULE_LOCATIONS.length);
        all[MODULE_LOCATIONS.length] = legacyLocation;
        return all;
    }
}
