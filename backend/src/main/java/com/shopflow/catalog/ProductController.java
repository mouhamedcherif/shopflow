package com.shopflow.catalog;

import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.data.web.PagedModel;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.shopflow.catalog.CatalogDtos.ProductRequest;
import com.shopflow.catalog.CatalogDtos.ProductResponse;

import jakarta.validation.Valid;

@RestController
public class ProductController {

    private final CatalogService catalog;

    public ProductController(CatalogService catalog) {
        this.catalog = catalog;
    }

    /** Exemple : GET /api/products?q=clavier&categoryId=1&page=0&size=12&sort=price,desc */
    @GetMapping("/api/products")
    public PagedModel<ProductResponse> search(@RequestParam(required = false) String q,
                                              @RequestParam(required = false) Long categoryId,
                                              @PageableDefault(size = 12) Pageable pageable) {
        // PagedModel : format JSON de pagination stable (content + page{size,number,totalElements,totalPages})
        return new PagedModel<>(catalog.searchProducts(q, categoryId, pageable));
    }

    @GetMapping("/api/products/{id}")
    public ProductResponse get(@PathVariable Long id) {
        return catalog.getProduct(id);
    }

    @PostMapping("/api/admin/products")
    @ResponseStatus(HttpStatus.CREATED)
    public ProductResponse create(@Valid @RequestBody ProductRequest request) {
        return catalog.createProduct(request);
    }

    @PutMapping("/api/admin/products/{id}")
    public ProductResponse update(@PathVariable Long id, @Valid @RequestBody ProductRequest request) {
        return catalog.updateProduct(id, request);
    }

    @DeleteMapping("/api/admin/products/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        catalog.deleteProduct(id);
    }
}
