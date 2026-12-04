package com.shopflow.catalog;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.shopflow.catalog.CatalogDtos.CategoryRequest;
import com.shopflow.catalog.CatalogDtos.CategoryResponse;
import com.shopflow.catalog.CatalogDtos.ProductCountResponse;

import jakarta.validation.Valid;

@RestController
public class CategoryController {

    private final CatalogService catalog;

    public CategoryController(CatalogService catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/api/categories")
    public List<CategoryResponse> list() {
        return catalog.listCategories();
    }

    @PostMapping("/api/admin/categories")
    @ResponseStatus(HttpStatus.CREATED)
    public CategoryResponse create(@Valid @RequestBody CategoryRequest request) {
        return catalog.createCategory(request);
    }

    /** Exercice 1 : nombre de produits d'une catégorie (ADMIN, via la règle /api/admin/**). */
    @GetMapping("/api/admin/categories/{id}/products/count")
    public ProductCountResponse countProducts(@PathVariable Long id) {
        return catalog.countProducts(id);
    }
}
