package com.shopflow.order;

import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.data.web.PagedModel;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.shopflow.order.OrderDtos.CreateOrderRequest;
import com.shopflow.order.OrderDtos.OrderResponse;
import com.shopflow.order.OrderDtos.UpdateStatusRequest;
import com.shopflow.user.CurrentUser;

import jakarta.validation.Valid;

@RestController
public class OrderController {

    private final OrderService orderService;

    public OrderController(OrderService orderService) {
        this.orderService = orderService;
    }

    @PostMapping("/api/orders")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse place(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CreateOrderRequest request) {
        return orderService.placeOrder(CurrentUser.id(jwt), request);
    }

    @GetMapping("/api/orders")
    public List<OrderResponse> mine(@AuthenticationPrincipal Jwt jwt) {
        return orderService.myOrders(CurrentUser.id(jwt));
    }

    @GetMapping("/api/orders/{id}")
    public OrderResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        List<String> roles = jwt.getClaimAsStringList("roles");
        boolean isAdmin = roles != null && roles.contains("ADMIN");
        return orderService.getForUser(id, CurrentUser.id(jwt), isAdmin);
    }

    @PostMapping("/api/orders/{id}/cancel")
    public OrderResponse cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        return orderService.cancelMyOrder(id, CurrentUser.id(jwt));
    }

    // ---------- Administration (protégé par /api/admin/** → ROLE_ADMIN) ----------

    @GetMapping("/api/admin/orders")
    public PagedModel<OrderResponse> all(@PageableDefault(size = 20) Pageable pageable) {
        return new PagedModel<>(orderService.allOrders(pageable));
    }

    @PatchMapping("/api/admin/orders/{id}/status")
    public OrderResponse updateStatus(@PathVariable Long id, @Valid @RequestBody UpdateStatusRequest request) {
        return orderService.updateStatus(id, request.status());
    }
}
