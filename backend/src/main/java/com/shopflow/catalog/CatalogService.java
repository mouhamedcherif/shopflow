package com.shopflow.catalog;

import java.util.List;
import java.util.Set;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.shopflow.catalog.CatalogDtos.CategoryRequest;
import com.shopflow.catalog.CatalogDtos.CategoryResponse;
import com.shopflow.catalog.CatalogDtos.ProductCountResponse;
import com.shopflow.catalog.CatalogDtos.ProductRequest;
import com.shopflow.catalog.CatalogDtos.ProductResponse;
import com.shopflow.common.BusinessException;
import com.shopflow.common.NotFoundException;

/**
 * Couche service : logique applicative + frontières transactionnelles.
 * Les contrôleurs ne parlent jamais directement aux repositories.
 */
@Service
@Transactional(readOnly = true) // par défaut lecture seule, surchargé sur les écritures
public class CatalogService {

    /** Liste blanche des champs de tri : évite le tri sur des colonnes arbitraires. */
    private static final Set<String> SORTABLE = Set.of("name", "price", "stock", "createdAt");

    private final ProductRepository products;
    private final CategoryRepository categories;

    public CatalogService(ProductRepository products, CategoryRepository categories) {
        this.products = products;
        this.categories = categories;
    }

    // ---------- Catégories ----------

    public List<CategoryResponse> listCategories() {
        return categories.findAll(Sort.by("name")).stream().map(CategoryResponse::from).toList();
    }

    @Transactional
    public CategoryResponse createCategory(CategoryRequest req) {
        if (categories.existsByNameIgnoreCase(req.name())) {
            throw new BusinessException("La catégorie existe déjà : " + req.name());
        }
        return CategoryResponse.from(categories.save(new Category(req.name())));
    }

    /** 404 si la catégorie n'existe pas : "0 produit" et "catégorie inconnue" sont deux réponses différentes. */
    public ProductCountResponse countProducts(Long categoryId) {
        if (!categories.existsById(categoryId)) {
            throw new NotFoundException("Catégorie", categoryId);
        }
        return new ProductCountResponse(categoryId, products.countByCategoryId(categoryId));
    }

    // ---------- Produits ----------

    public Page<ProductResponse> searchProducts(String q, Long categoryId, Pageable pageable) {
        String query = (q == null || q.isBlank()) ? null : q.trim();
        return products.search(query, categoryId, sanitize(pageable)).map(ProductResponse::from);
    }

    public ProductResponse getProduct(Long id) {
        return products.findWithCategoryById(id).map(ProductResponse::from)
                .orElseThrow(() -> new NotFoundException("Produit", id));
    }

    @Transactional
    public ProductResponse createProduct(ProductRequest req) {
        String sku = Product.normalizeSku(req.sku());
        if (products.existsBySku(sku)) {
            throw new BusinessException("Le SKU est déjà utilisé : " + sku);
        }
        Category category = findCategory(req.categoryId());
        Product saved = products.save(
                new Product(req.name(), sku, req.description(), req.price(), req.stock(), category));
        return ProductResponse.from(saved);
    }

    /**
     * Verrouillage optimiste "long" : @Version ne protège que la durée d'UNE transaction. Ici,
     * l'admin a lu le produit il y a peut-être plusieurs minutes ; entre-temps, des commandes ont
     * pu décrémenter le stock. On compare donc la version qu'il avait SOUS LES YEUX à celle en base :
     * si elles diffèrent, on refuse (409) au lieu d'écraser silencieusement les ventes.
     */
    @Transactional
    public ProductResponse updateProduct(Long id, ProductRequest req) {
        Product product = products.findById(id).orElseThrow(() -> new NotFoundException("Produit", id));
        if (req.version() == null || req.version() != product.getVersion()) {
            throw new ObjectOptimisticLockingFailureException(Product.class, id);
        }
        String sku = Product.normalizeSku(req.sku());
        if (products.existsBySkuAndIdNot(sku, id)) {
            throw new BusinessException("Le SKU est déjà utilisé : " + sku);
        }
        product.update(req.name(), sku, req.description(), req.price(), req.stock(), findCategory(req.categoryId()));
        // Pas de save() : l'entité est "managée", Hibernate détecte le changement (dirty checking).
        // flush() force l'UPDATE maintenant : sinon @Version n'est incrémentée qu'au commit, APRÈS
        // la construction de la réponse, et le client recevrait l'ancienne version (409 au prochain essai).
        products.flush();
        return ProductResponse.from(product);
    }

    @Transactional
    public void deleteProduct(Long id) {
        if (!products.existsById(id)) {
            throw new NotFoundException("Produit", id);
        }
        products.deleteById(id);
    }

    private Category findCategory(Long id) {
        return categories.findById(id).orElseThrow(() -> new NotFoundException("Catégorie", id));
    }

    private static Pageable sanitize(Pageable p) {
        Sort sort = Sort.by(p.getSort().stream().filter(o -> SORTABLE.contains(o.getProperty())).toList());
        int size = Math.min(p.getPageSize(), 100); // jamais plus de 100 éléments par page
        return PageRequest.of(p.getPageNumber(), size, sort.isSorted() ? sort : Sort.by("name"));
    }
}
