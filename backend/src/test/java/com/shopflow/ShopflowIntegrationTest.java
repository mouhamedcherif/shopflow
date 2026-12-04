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
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Test d'intégration de bout en bout : vrai serveur HTTP + vraie base PostgreSQL
 * démarrée dans un conteneur Docker jetable par Testcontainers.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev") // secret JWT et mot de passe admin de développement (application-dev.yml)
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
        Map<String, Object> product = Map.of("name", "Webcam HD", "sku", " web-cam-hd ", "price", 59.9,
                "stock", 10, "categoryId", 1);
        ResponseEntity<Map<String, Object>> res = http.exchange("/api/admin/products", HttpMethod.POST,
                new HttpEntity<>(product, bearer(adminToken())), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(res.getBody()).containsEntry("categoryName", "Informatique")
                .containsEntry("sku", "WEB-CAM-HD"); // normalisé : espaces retirés, majuscules
    }

    // ---------- Exercice 1 : compteur de produits par catégorie ----------

    @Test
    void admin_can_count_products_of_a_category() {
        // Catégorie 3 « Réseau » : 2 produits dans V2 (aucun autre test n'y ajoute de produit)
        ResponseEntity<Map<String, Object>> res = http.exchange("/api/admin/categories/3/products/count",
                HttpMethod.GET, new HttpEntity<>(bearer(adminToken())), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody()).containsEntry("categoryId", 3).containsEntry("count", 2);

        assertThat(http.exchange("/api/admin/categories/999/products/count", HttpMethod.GET,
                new HttpEntity<>(bearer(adminToken())), String.class).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(http.exchange("/api/admin/categories/3/products/count", HttpMethod.GET,
                new HttpEntity<>(bearer(register("client3@test.com"))), String.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    // ---------- Exercice 2 : SKU unique ----------

    @Test
    void product_sku_is_required_and_unique() {
        String admin = adminToken();
        // Les produits existants ont reçu un SKU dans V3 : le produit 1 est SF-00001.
        // Même SKU en minuscules → normalisé → conflit.
        Map<String, Object> duplicate = Map.of("name", "Doublon", "sku", "sf-00001", "price", 10, "stock", 1,
                "categoryId", 2);
        ResponseEntity<Map<String, Object>> res = http.exchange("/api/admin/products", HttpMethod.POST,
                new HttpEntity<>(duplicate, bearer(admin)), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(res.getBody().get("detail").toString()).contains("SF-00001");

        Map<String, Object> noSku = Map.of("name", "Sans SKU", "price", 10, "stock", 1, "categoryId", 2);
        ResponseEntity<Map<String, Object>> invalid = http.exchange("/api/admin/products", HttpMethod.POST,
                new HttpEntity<>(noSku, bearer(admin)), JSON);
        assertThat(invalid.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(invalid.getBody().get("errors").toString()).contains("sku");
    }

    // ---------- Mise à jour perdue : l'admin ne doit pas écraser les ventes ----------

    @Test
    void admin_update_with_stale_version_is_rejected_instead_of_erasing_sales() {
        String admin = adminToken();
        // 1. L'admin ouvre le formulaire du produit 4 (Chaise) : il lit stock ET version
        Map<String, Object> seen = http.exchange("/api/products/4", HttpMethod.GET, null, JSON).getBody();
        int stockSeen = (Integer) seen.get("stock");

        // 2. Un client achète 2 chaises entre-temps (stock - 2, version + 1)
        Map<String, Object> order = Map.of("items", List.of(Map.of("productId", 4, "quantity", 2)));
        assertThat(http.exchange("/api/orders", HttpMethod.POST,
                new HttpEntity<>(order, bearer(register("stale@test.com"))), JSON).getStatusCode())
                .isEqualTo(HttpStatus.CREATED);

        // 3. L'admin enregistre un nouveau prix avec ce qu'il avait sous les yeux → 409, rien d'écrasé
        Map<String, Object> stale = new java.util.HashMap<>(Map.of("name", seen.get("name"), "sku", seen.get("sku"),
                "price", 379, "stock", stockSeen, "categoryId", seen.get("categoryId"), "version", seen.get("version")));
        ResponseEntity<Map<String, Object>> res = http.exchange("/api/admin/products/4", HttpMethod.PUT,
                new HttpEntity<>(stale, bearer(admin)), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        Map<String, Object> now = http.exchange("/api/products/4", HttpMethod.GET, null, JSON).getBody();
        assertThat(now.get("stock")).isEqualTo(stockSeen - 2); // la vente est préservée

        // 4. Après rechargement (version à jour), la modification passe
        stale.put("stock", now.get("stock"));
        stale.put("version", now.get("version"));
        ResponseEntity<Map<String, Object>> ok = http.exchange("/api/admin/products/4", HttpMethod.PUT,
                new HttpEntity<>(stale, bearer(admin)), JSON);
        assertThat(ok.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(((Number) ok.getBody().get("price")).intValue()).isEqualTo(379);
        assertThat(((Number) ok.getBody().get("version")).longValue())
                .isGreaterThan(((Number) now.get("version")).longValue());
    }

    // ---------- Exercice 3 : isolation des commandes entre clients ----------

    @Test
    void customer_cannot_see_or_cancel_another_customers_order() {
        String alice = register("alice-ex3@test.com");
        String bob = register("bob-ex3@test.com");
        Map<String, Object> order = Map.of("items", List.of(Map.of("productId", 6, "quantity", 1)));
        ResponseEntity<Map<String, Object>> created =
                http.exchange("/api/orders", HttpMethod.POST, new HttpEntity<>(order, bearer(alice)), JSON);
        Object orderId = created.getBody().get("id");

        // Alice voit sa commande...
        assertThat(http.exchange("/api/orders/" + orderId, HttpMethod.GET, new HttpEntity<>(bearer(alice)),
                String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        // ...Bob reçoit 404 (et non 403 : on ne révèle pas que la commande existe)
        assertThat(http.exchange("/api/orders/" + orderId, HttpMethod.GET, new HttpEntity<>(bearer(bob)),
                String.class).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(http.exchange("/api/orders/" + orderId + "/cancel", HttpMethod.POST,
                new HttpEntity<>(bearer(bob)), String.class).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        // La tentative de Bob n'a rien changé
        ResponseEntity<Map<String, Object>> still =
                http.exchange("/api/orders/" + orderId, HttpMethod.GET, new HttpEntity<>(bearer(alice)), JSON);
        assertThat(still.getBody()).containsEntry("status", "CREATED");
    }

    // ---------- Exercice 5 : refresh token avec rotation ----------

    @Test
    void refresh_token_rotates_and_reuse_revokes_the_session() {
        Map<String, Object> first = registerFull("refresh@test.com");
        String r1 = (String) first.get("refreshToken");
        assertThat(r1).isNotBlank();

        // 1. Rotation : r1 → nouvelle paire (a2, r2), et a2 fonctionne
        ResponseEntity<Map<String, Object>> rotated = refresh(r1);
        assertThat(rotated.getStatusCode()).isEqualTo(HttpStatus.OK);
        String a2 = (String) rotated.getBody().get("accessToken");
        String r2 = (String) rotated.getBody().get("refreshToken");
        assertThat(r2).isNotEqualTo(r1);
        assertThat(http.exchange("/api/auth/me", HttpMethod.GET, new HttpEntity<>(bearer(a2)), String.class)
                .getStatusCode()).isEqualTo(HttpStatus.OK);

        // 2. Réutilisation de r1 (déjà consommé) = vol présumé → 401...
        ResponseEntity<Map<String, Object>> reuse = refresh(r1);
        assertThat(reuse.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(reuse.getBody().get("detail").toString()).contains("déjà utilisé");
        // ...et toute la session est révoquée : r2, pourtant jamais utilisé, est refusé aussi
        assertThat(refresh(r2).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void logout_revokes_the_refresh_token_and_garbage_is_rejected() {
        String r1 = (String) registerFull("logout@test.com").get("refreshToken");
        assertThat(http.exchange("/api/auth/logout", HttpMethod.POST,
                new HttpEntity<>(Map.of("refreshToken", r1)), Void.class).getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(refresh(r1).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(refresh("n-importe-quoi").getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(http.exchange("/api/auth/refresh", HttpMethod.POST, new HttpEntity<>(Map.of()), String.class)
                .getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    private ResponseEntity<Map<String, Object>> refresh(String refreshToken) {
        return http.exchange("/api/auth/refresh", HttpMethod.POST,
                new HttpEntity<>(Map.of("refreshToken", refreshToken)), JSON);
    }

    private Map<String, Object> registerFull(String email) {
        ResponseEntity<Map<String, Object>> res = http.exchange("/api/auth/register", HttpMethod.POST,
                new HttpEntity<>(Map.of("email", email, "password", "Password123", "fullName", "Client Test")), JSON);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return res.getBody();
    }

    private String adminToken() {
        ResponseEntity<Map<String, Object>> login = http.exchange("/api/auth/login", HttpMethod.POST,
                new HttpEntity<>(Map.of("email", "admin@shopflow.local", "password", "Admin123!")), JSON);
        return (String) login.getBody().get("accessToken");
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
