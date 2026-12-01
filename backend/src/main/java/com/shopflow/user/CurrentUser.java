package com.shopflow.user;

import org.springframework.security.oauth2.jwt.Jwt;

/** Petit utilitaire pour extraire l'identifiant utilisateur d'un JWT. */
public final class CurrentUser {
    private CurrentUser() {}

    public static Long id(Jwt jwt) {
        Object uid = jwt.getClaim("uid");
        return switch (uid) {                 // pattern matching (Java 21)
            case Long l -> l;
            case Integer i -> i.longValue();
            case String s -> Long.valueOf(s);
            case null -> throw new IllegalStateException("Claim uid absent");
            default -> throw new IllegalStateException("Claim uid invalide : " + uid);
        };
    }
}
