FROM eclipse-temurin:17-jdk AS build
WORKDIR /workspace
ENV GRADLE_OPTS="-Dorg.gradle.jvmargs=-Xmx1024m -XX:MaxMetaspaceSize=384m"

# Cache Gradle wrapper & dependency metadata first for fast rebuilds
COPY gradlew settings.gradle build.gradle ./
COPY gradle ./gradle
RUN sed -i 's/\r$//' gradlew && chmod +x gradlew && ./gradlew --no-daemon dependencies || true

# Copy source, rule files, and build executable fat JAR
COPY nippo_rule ./nippo_rule
COPY src ./src
RUN ./gradlew --no-daemon bootJar -x test

FROM eclipse-temurin:17-jre
WORKDIR /app

RUN command -v curl >/dev/null 2>&1 || (apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*) \
    && groupadd --system kotoba \
    && useradd --system --gid kotoba kotoba

COPY --from=build --chown=kotoba:kotoba /workspace/build/libs/app.jar /app/app.jar
COPY --from=build --chown=kotoba:kotoba /workspace/nippo_rule /app/nippo_rule

USER kotoba
ENV PORT=8080
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75.0 -XX:+UseG1GC -Djava.security.egd=file:/dev/./urandom"
EXPOSE 8080 10000

HEALTHCHECK --interval=25s --timeout=5s --start-period=45s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-8080}/api/health" >/dev/null || exit 1

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
