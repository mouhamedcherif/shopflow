package com.shopflow.user;

/** Refresh token inconnu, expiré, révoqué ou réutilisé : traduit en HTTP 401. */
public class InvalidRefreshTokenException extends RuntimeException {
    public InvalidRefreshTokenException(String message) {
        super(message);
    }
}
