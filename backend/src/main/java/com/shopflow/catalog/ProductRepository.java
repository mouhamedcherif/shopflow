package com.shopflow.catalog;

import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProductRepository extends JpaRepository<Product, Long> {

    /**
     * Recherche paginée. @EntityGraph charge la catégorie dans la MÊME requête SQL
     * (évite le problème N+1 : 1 requête produits + N requêtes catégories).
     */
    @EntityGraph(attributePaths = "category")
    @Query("""
            select p from Product p
            where (:q is null or lower(p.name) like lower(concat('%', cast(:q as string), '%')))
              and (:categoryId is null or p.category.id = :categoryId)
            """)
    Page<Product> search(@Param("q") String q, @Param("categoryId") Long categoryId, Pageable pageable);

    @EntityGraph(attributePaths = "category")
    Optional<Product> findWithCategoryById(Long id);

    /** Requête dérivée : "count" + "ByCategoryId" → select count(*) ... where category_id = ? */
    long countByCategoryId(Long categoryId);

    boolean existsBySku(String sku);

    /** Pour une modification : le SKU est-il déjà pris par un AUTRE produit ? */
    boolean existsBySkuAndIdNot(String sku, Long id);
}
