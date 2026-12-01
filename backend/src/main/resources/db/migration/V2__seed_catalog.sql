-- V2 : données de démonstration pour le catalogue.
INSERT INTO category (name) VALUES ('Informatique'), ('Bureau'), ('Réseau');

INSERT INTO product (name, description, price, stock, category_id) VALUES
 ('Ordinateur portable Pro 14', 'Portable 14 pouces, 32 Go RAM, SSD 1 To', 1499.00, 25, 1),
 ('Écran 27 pouces 4K', 'Dalle IPS, USB-C 90 W', 429.90, 40, 1),
 ('Clavier mécanique', 'Switches silencieux, rétroéclairage', 119.00, 100, 1),
 ('Chaise ergonomique', 'Soutien lombaire réglable', 349.00, 15, 2),
 ('Bureau assis-debout', 'Plateau 160x80, motorisé', 599.00, 8, 2),
 ('Routeur Wi-Fi 7', 'Tri-bande, 4 ports 2.5 GbE', 279.00, 30, 3),
 ('Switch 24 ports', 'Gigabit manageable', 189.00, 12, 3);
