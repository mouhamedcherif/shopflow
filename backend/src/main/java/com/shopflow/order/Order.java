package com.shopflow.order;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import com.shopflow.catalog.Product;
import com.shopflow.common.BusinessException;
import com.shopflow.user.AppUser;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

/** "order" est un mot réservé SQL, d'où la table "orders". */
@Entity
@Table(name = "orders")
public class Order {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private AppUser user;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private OrderStatus status = OrderStatus.CREATED;

    @Column(nullable = false)
    private BigDecimal total = BigDecimal.ZERO;

    /** L'agrégat Order possède ses lignes : cascade + suppression des orphelines. */
    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<OrderLine> lines = new ArrayList<>();

    @Version
    private long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected Order() {}

    public Order(AppUser user) {
        this.user = user;
    }

    /** Ajoute une ligne : décrémente le stock et fige le prix unitaire au moment de l'achat. */
    public void addLine(Product product, int quantity) {
        product.decreaseStock(quantity);
        OrderLine line = new OrderLine(this, product, quantity, product.getPrice());
        lines.add(line);
        total = total.add(line.subtotal());
    }

    public void changeStatus(OrderStatus next) {
        if (!status.canTransitionTo(next)) {
            throw new BusinessException("Transition interdite : " + status + " → " + next);
        }
        if (next == OrderStatus.CANCELLED) {
            lines.forEach(l -> l.getProduct().increaseStock(l.getQuantity())); // remise en stock
        }
        status = next;
    }

    public boolean belongsTo(Long userId) {
        return user.getId().equals(userId);
    }

    public Long getId() { return id; }
    public AppUser getUser() { return user; }
    public OrderStatus getStatus() { return status; }
    public BigDecimal getTotal() { return total; }
    public List<OrderLine> getLines() { return Collections.unmodifiableList(lines); }
    public Instant getCreatedAt() { return createdAt; }
}
