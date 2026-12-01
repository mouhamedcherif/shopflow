package com.shopflow.order;

import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.shopflow.catalog.Product;
import com.shopflow.catalog.ProductRepository;
import com.shopflow.common.BusinessException;
import com.shopflow.common.NotFoundException;
import com.shopflow.order.OrderDtos.CreateOrderRequest;
import com.shopflow.order.OrderDtos.OrderItemRequest;
import com.shopflow.order.OrderDtos.OrderResponse;
import com.shopflow.user.AppUser;
import com.shopflow.user.UserRepository;

@Service
@Transactional(readOnly = true)
public class OrderService {

    private final OrderRepository orders;
    private final ProductRepository products;
    private final UserRepository users;

    public OrderService(OrderRepository orders, ProductRepository products, UserRepository users) {
        this.orders = orders;
        this.products = products;
        this.users = users;
    }

    /**
     * Passe une commande. Tout est dans UNE transaction : si un seul produit manque de stock,
     * rien n'est enregistré (atomicité). @Version sur Product protège contre la concurrence.
     */
    @Transactional
    public OrderResponse placeOrder(Long userId, CreateOrderRequest req) {
        AppUser user = users.findById(userId).orElseThrow(() -> new NotFoundException("Utilisateur", userId));
        Order order = new Order(user);
        for (OrderItemRequest item : req.items()) {
            Product product = products.findById(item.productId())
                    .orElseThrow(() -> new NotFoundException("Produit", item.productId()));
            order.addLine(product, item.quantity());
        }
        return OrderResponse.from(orders.save(order));
    }

    public List<OrderResponse> myOrders(Long userId) {
        return orders.findByUserIdOrderByCreatedAtDesc(userId).stream().map(OrderResponse::from).toList();
    }

    public OrderResponse getForUser(Long orderId, Long userId, boolean isAdmin) {
        Order order = orders.findDetailedById(orderId).orElseThrow(() -> new NotFoundException("Commande", orderId));
        if (!isAdmin && !order.belongsTo(userId)) {
            // 404 plutôt que 403 : on ne révèle pas l'existence de la commande d'un autre client
            throw new NotFoundException("Commande", orderId);
        }
        return OrderResponse.from(order);
    }

    @Transactional
    public OrderResponse cancelMyOrder(Long orderId, Long userId) {
        Order order = orders.findDetailedById(orderId)
                .filter(o -> o.belongsTo(userId))
                .orElseThrow(() -> new NotFoundException("Commande", orderId));
        if (order.getStatus() != OrderStatus.CREATED) {
            throw new BusinessException("Seule une commande non payée peut être annulée par le client");
        }
        order.changeStatus(OrderStatus.CANCELLED);
        return OrderResponse.from(order);
    }

    // ---------- Administration ----------

    public Page<OrderResponse> allOrders(Pageable pageable) {
        return orders.findAllByOrderByCreatedAtDesc(pageable).map(OrderResponse::summary);
    }

    @Transactional
    public OrderResponse updateStatus(Long orderId, OrderStatus status) {
        Order order = orders.findDetailedById(orderId).orElseThrow(() -> new NotFoundException("Commande", orderId));
        order.changeStatus(status);
        return OrderResponse.from(order);
    }
}
