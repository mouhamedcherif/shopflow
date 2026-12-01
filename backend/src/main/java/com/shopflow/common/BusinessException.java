package com.shopflow.common;

/** Règle métier violée (stock insuffisant, transition interdite...) : HTTP 409. */
public class BusinessException extends RuntimeException {
    public BusinessException(String message) {
        super(message);
    }
}
