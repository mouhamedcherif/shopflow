-- V3 : référence produit (SKU = Stock Keeping Unit), unique et obligatoire.
-- La table contient déjà des produits : on ne peut pas ajouter directement une colonne NOT NULL
-- sans valeur. On procède donc en 3 temps : colonne nullable → remplissage → contraintes.

ALTER TABLE product ADD COLUMN sku VARCHAR(40);

-- Remplissage des produits existants : SF-00001, SF-00002...
UPDATE product SET sku = 'SF-' || lpad(id::text, 5, '0');

ALTER TABLE product ALTER COLUMN sku SET NOT NULL;
ALTER TABLE product ADD CONSTRAINT uk_product_sku UNIQUE (sku);   -- crée aussi l'index
