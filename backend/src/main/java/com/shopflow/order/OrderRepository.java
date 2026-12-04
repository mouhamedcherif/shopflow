package com.shopflow.order;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrderRepository extends JpaRepository<Order, Long> {

    /** "user" inclus : OrderResponse lit getUser().getEmail(), sinon 1 requête de plus (exercice 4). */
    @EntityGraph(attributePaths = {"user", "lines", "lines.product"})
    List<Order> findByUserIdOrderByCreatedAtDesc(Long userId);

    @EntityGraph(attributePaths = {"user"})
    Page<Order> findAllByOrderByCreatedAtDesc(Pageable pageable);

    @EntityGraph(attributePaths = {"user", "lines", "lines.product"})
    Optional<Order> findDetailedById(Long id);
}
