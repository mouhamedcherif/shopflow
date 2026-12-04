package com.shopflow.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;

import com.shopflow.catalog.Category;
import com.shopflow.catalog.Product;
import com.shopflow.common.BusinessException;
import com.shopflow.user.AppUser;
import com.shopflow.user.Role;

/** Test unitaire pur : aucune base, aucun Spring, s'exécute en quelques millisecondes. */
class OrderTest {

    private final Category category = new Category("Test");
    private final AppUser user = new AppUser("a@b.c", "x", "Alice", Role.CUSTOMER);

    @Test
    void adding_lines_decreases_stock_and_computes_total() {
        Product p = new Product("Clavier", "T-1", null, new BigDecimal("50.00"), 10, category);
        Order order = new Order(user);

        order.addLine(p, 3);

        assertThat(p.getStock()).isEqualTo(7);
        assertThat(order.getTotal()).isEqualByComparingTo("150.00");
    }

    @Test
    void cannot_order_more_than_stock() {
        Product p = new Product("Écran", "T-2", null, new BigDecimal("100"), 1, category);
        assertThatThrownBy(() -> new Order(user).addLine(p, 2))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("Stock insuffisant");
    }

    @Test
    void cancelling_restores_stock() {
        Product p = new Product("Souris", "T-3", null, new BigDecimal("20"), 5, category);
        Order order = new Order(user);
        order.addLine(p, 2);

        order.changeStatus(OrderStatus.CANCELLED);

        assertThat(p.getStock()).isEqualTo(5);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.CANCELLED);
    }

    @Test
    void illegal_transition_is_rejected() {
        Order order = new Order(user);
        assertThatThrownBy(() -> order.changeStatus(OrderStatus.DELIVERED))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("CREATED → DELIVERED");
    }
}
