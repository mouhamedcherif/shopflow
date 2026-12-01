package com.shopflow.common;

/** Ressource introuvable : traduite en HTTP 404 par {@link GlobalExceptionHandler}. */
public class NotFoundException extends RuntimeException {
    public NotFoundException(String resource, Object id) {
        super(resource + " introuvable : " + id);
    }
}
