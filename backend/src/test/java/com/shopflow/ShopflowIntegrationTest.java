package com.shopflow;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Test d'intégration de bout en bout : vrai serveur HTTP + vraie base PostgreSQL
 * démarrée dans un conteneur Docker jetable par Testcontainers.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class ShopflowIntegrationTest {

    @Container
    @ServiceConnection // Spring Boot configure automatiquement l'URL JDBC du conteneur
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    TestRestTemplate http;

    private static final ParameterizedTypeReference<Map<String, Object>> JSON = new ParameterizedTypeReference<>() {};

    @Test
    void health_endpoint_is_up() {
        ResponseEntity<Map<String, Object>> res =
                http.exchange("/actuator/health/readiness", HttpMethod.GET, null, JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody()).containsEntry("status", "UP");
    }

    @Test
    void catalog_is_public_but_admin_endpoints_are_protected() {
        assertThat(http.getForEntity("/api/products", String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(http.postForEntity("/api/admin/products", Map.of(), String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void customer_can_register_order_and_cannot_access_admin() {
        String token = register("client1@test.com");

        // Commande de 2 claviers (produit id 3 dans le jeu de données V2)
        Map<String, Object> order = Map.of("items", List.of(Map.of("productId", 3, "quantity", 2)));
        ResponseEntity<Map<String, Object>> created =
                http.exchange("/api/orders", HttpMethod.POST, new HttpEntity<>(order, bearer(token)), JSON);
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(created.getBody()).containsEntry("status", "CREATED");
        assertThat(created.getBody().get("total")).isEqualTo(238.0);

        ResponseEntity<String> admin =
                http.exchange("/api/admin/orders", HttpMethod.GET, new HttpEntity<>(bearer(token)), String.class);
        assertThat(admin.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void ordering_more_than_stock_returns_409() {
        String token = register("client2@test.com");
        Map<String, Object> order = Map.of("items", List.of(Map.of("productId", 5, "quantity", 99)));
        ResponseEntity<Map<String, Object>> res =
                http.exchange("/api/orders", HttpMethod.POST, new HttpEntity<>(order, bearer(token)), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void admin_can_create_product() {
        ResponseEntity<Map<String, Object>> login = http.exchange("/api/auth/login", HttpMethod.POST,
                new HttpEntity<>(Map.of("email", "admin@shopflow.local", "password", "Admin123!")), JSON);
        String token = (String) login.getBody().get("accessToken");

        Map<String, Object> product = Map.of("name", "Webcam HD", "price", 59.9, "stock", 10, "categoryId", 1);
        ResponseEntity<Map<String, Object>> res = http.exchange("/api/admin/products", HttpMethod.POST,
                new HttpEntity<>(product, bearer(token)), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(res.getBody()).containsEntry("categoryName", "Informatique");
    }

    @Test
    void invalid_payload_returns_400_with_field_errors() {
        ResponseEntity<Map<String, Object>> res = http.exchange("/api/auth/register", HttpMethod.POST,
                new HttpEntity<>(Map.of("email", "pas-un-email", "password", "123", "fullName", "")), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(res.getBody().get("errors").toString()).contains("email", "password", "fullName");
    }

    private String register(String email) {
        ResponseEntity<Map<String, Object>> res = http.exchange("/api/auth/register", HttpMethod.POST,
                new HttpEntity<>(Map.of("email", email, "password", "Password123", "fullName", "Client Test")), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return (String) res.getBody().get("accessToken");
    }

    private static HttpHeaders bearer(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }
}
