package com.shopflow.order;

import java.util.Set;

/**
 * Machine à états de la commande. Chaque statut connaît ses transitions autorisées.
 *
 * CREATED ──► PAID ──► SHIPPED ──► DELIVERED
 *    │          │
 *    └──────────┴──► CANCELLED
 */
public enum OrderStatus {
    CREATED, PAID, SHIPPED, DELIVERED, CANCELLED;

    public Set<OrderStatus> allowedNext() {
        return switch (this) {          // switch expression exhaustive : pas de default
            case CREATED -> Set.of(PAID, CANCELLED);
            case PAID -> Set.of(SHIPPED, CANCELLED);
            case SHIPPED -> Set.of(DELIVERED);
            case DELIVERED, CANCELLED -> Set.of();
        };
    }

    public boolean canTransitionTo(OrderStatus next) {
        return allowedNext().contains(next);
    }
}
