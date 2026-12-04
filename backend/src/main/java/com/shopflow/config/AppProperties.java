package com.shopflow.config;

import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;

/**
 * Propriétés "app.*" de application.yml, liées de façon typée dans un record immuable.
 * {@code @Validated} : si une valeur obligatoire manque (ex. JWT_SECRET non défini),
 * l'application refuse de démarrer avec un message clair, au lieu d'échouer plus loin.
 */
@Validated
@ConfigurationProperties(prefix = "app")
public record AppProperties(@Valid Jwt jwt, @Valid Admin admin, Cors cors) {
    public record Jwt(@NotBlank(message = "définissez la variable d'environnement JWT_SECRET") String secret,
                      @Positive long ttlMinutes,
                      @Positive long refreshTtlDays) {}
    public record Admin(@NotBlank String email,
                        @NotBlank(message = "définissez la variable d'environnement ADMIN_PASSWORD") String password) {}
    public record Cors(List<String> allowedOrigins) {}
}
