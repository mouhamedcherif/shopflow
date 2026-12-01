package com.shopflow.config;

import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Propriétés "app.*" de application.yml, liées de façon typée dans un record immuable.
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(Jwt jwt, Admin admin, Cors cors) {
    public record Jwt(String secret, long ttlMinutes) {}
    public record Admin(String email, String password) {}
    public record Cors(List<String> allowedOrigins) {}
}
