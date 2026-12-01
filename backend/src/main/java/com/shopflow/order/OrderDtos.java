package com.shopflow.order;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public final class OrderDtos {
    private OrderDtos() {}

    public record OrderItemRequest(@NotNull Long productId, @Positive @Max(100) int quantity) {}

    public record CreateOrderRequest(@NotEmpty @Valid List<OrderItemRequest> items) {}

    public record UpdateStatusRequest(@NotNull OrderStatus status) {}

    public record OrderLineResponse(Long productId, String productName, int quantity, BigDecimal unitPrice) {}

    public record OrderResponse(Long id, String customerEmail, OrderStatus status, BigDecimal total,
                                Instant createdAt, List<OrderLineResponse> lines) {
        static OrderResponse from(Order o) {
            List<OrderLineResponse> lines = o.getLines().stream()
                    .map(l -> new OrderLineResponse(l.getProduct().getId(), l.getProduct().getName(),
                            l.getQuantity(), l.getUnitPrice()))
                    .toList();
            return new OrderResponse(o.getId(), o.getUser().getEmail(), o.getStatus(), o.getTotal(),
                    o.getCreatedAt(), lines);
        }

        /** Version allégée pour les listes admin (sans les lignes). */
        static OrderResponse summary(Order o) {
            return new OrderResponse(o.getId(), o.getUser().getEmail(), o.getStatus(), o.getTotal(),
                    o.getCreatedAt(), List.of());
        }
    }
}
