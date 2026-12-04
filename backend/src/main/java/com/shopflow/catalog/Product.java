package com.shopflow.catalog;

import java.math.BigDecimal;
import java.time.Instant;

import com.shopflow.common.BusinessException;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Version;

/**
 * Modèle "riche" : la règle métier sur le stock vit dans l'entité elle-même.
 */
@Entity
public class Product {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    /** Référence unique (migration V3). Toujours stockée en majuscules : "sf-1" et "SF-1" sont le même SKU. */
    @Column(nullable = false, unique = true, length = 40)
    private String sku;

    private String description;

    @Column(nullable = false)
    private BigDecimal price;

    @Column(nullable = false)
    private int stock;

    /** LAZY : la catégorie n'est chargée que si on y accède (défaut EAGER pour @ManyToOne !). */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id")
    private Category category;

    /** Verrouillage optimiste : empêche deux commandes simultanées d'écraser le stock. */
    @Version
    private long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected Product() {}

    public Product(String name, String sku, String description, BigDecimal price, int stock, Category category) {
        update(name, sku, description, price, stock, category);
    }

    public final void update(String name, String sku, String description, BigDecimal price, int stock,
                             Category category) {
        this.name = name;
        this.sku = normalizeSku(sku);
        this.description = description;
        this.price = price;
        this.stock = stock;
        this.category = category;
    }

    public void decreaseStock(int quantity) {
        if (quantity <= 0) {
            throw new BusinessException("La quantité doit être positive");
        }
        if (quantity > stock) {
            throw new BusinessException("Stock insuffisant pour « " + name + " » (disponible : " + stock + ")");
        }
        stock -= quantity;
    }

    public void increaseStock(int quantity) {
        stock += quantity;
    }

    public static String normalizeSku(String sku) {
        return sku == null ? null : sku.trim().toUpperCase();
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getSku() { return sku; }
    public String getDescription() { return description; }
    public BigDecimal getPrice() { return price; }
    public int getStock() { return stock; }
    public Category getCategory() { return category; }
    public long getVersion() { return version; }
}
