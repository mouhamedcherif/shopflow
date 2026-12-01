# syntax=docker/dockerfile:1
# ===== Étape 1 : compiler avec le JDK complet + Maven =====
FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
# 1) Dépendances d'abord (couche mise en cache tant que pom.xml ne change pas)
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline
# 2) Code source, puis packaging (les tests tournent dans la CI, pas ici)
COPY src src
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q package -DskipTests \
 && java -Djarmode=tools -jar target/shopflow-api-1.0.0.jar extract --layers --launcher --destination extracted

# ===== Étape 2 : image d'exécution minimale (JRE seul, pas de JDK ni Maven) =====
FROM eclipse-temurin:21-jre-alpine
# Utilisateur non-root avec un UID NUMÉRIQUE fixe (exigé par runAsNonRoot dans Kubernetes)
RUN addgroup -S -g 1001 app && adduser -S -u 1001 -G app app
WORKDIR /app
# Couches classées de la moins changeante à la plus changeante
COPY --from=build /app/extracted/dependencies/ ./
COPY --from=build /app/extracted/spring-boot-loader/ ./
COPY --from=build /app/extracted/snapshot-dependencies/ ./
COPY --from=build /app/extracted/application/ ./
USER 1001
EXPOSE 8080
# Forme "exec" (tableau JSON) : Java est le PID 1 et reçoit bien SIGTERM
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-XX:+ExitOnOutOfMemoryError", "org.springframework.boot.loader.launch.JarLauncher"]
