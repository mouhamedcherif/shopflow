package com.shopflow.catalog;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

public final class CatalogDtos {
    private CatalogDtos() {}

    public record CategoryRequest(@NotBlank @Size(max = 80) String name) {}

    public record ProductCountResponse(Long categoryId, long count) {}

    public record CategoryResponse(Long id, String name) {
        static CategoryResponse from(Category c) {
            return new CategoryResponse(c.getId(), c.getName());
        }
    }

    public record ProductRequest(
            @NotBlank @Size(max = 120) String name,
            @NotBlank @Pattern(regexp = "\\s*[A-Za-z0-9-]{3,40}\\s*",
                    message = "3 à 40 caractères : lettres, chiffres et tirets") String sku,
            @Size(max = 1000) String description,
            @NotNull @DecimalMin("0.01") BigDecimal price,
            // Integer + @NotNull : avec un int, un "stock" absent du JSON deviendrait 0 sans erreur
            @NotNull @PositiveOrZero Integer stock,
            @NotNull Long categoryId,
            // Version lue par le client (ProductResponse.version) : obligatoire pour une MODIFICATION,
            // ignorée pour une création. Voir CatalogService.updateProduct.
            Long version) {}

    /** version : à renvoyer dans ProductRequest lors d'une modification (verrouillage optimiste). */
    public record ProductResponse(Long id, String name, String sku, String description, BigDecimal price, int stock,
                                  Long categoryId, String categoryName, long version) {
        static ProductResponse from(Product p) {
            return new ProductResponse(p.getId(), p.getName(), p.getSku(), p.getDescription(), p.getPrice(),
                    p.getStock(), p.getCategory().getId(), p.getCategory().getName(), p.getVersion());
        }
    }
}
