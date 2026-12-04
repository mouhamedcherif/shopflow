package com.shopflow.user;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** DTO (Data Transfer Objects) : le contrat JSON de l'API, séparé des entités. */
public final class AuthDtos {
    private AuthDtos() {}

    public record RegisterRequest(
            @NotBlank @Email String email,
            @NotBlank @Size(min = 8, max = 100) String password,
            @NotBlank @Size(max = 120) String fullName) {}

    public record LoginRequest(@NotBlank @Email String email, @NotBlank String password) {}

    /** refreshToken : à présenter à POST /api/auth/refresh pour obtenir une nouvelle paire (usage unique). */
    public record TokenResponse(String accessToken, String tokenType, long expiresIn, String refreshToken,
                                UserResponse user) {}

    public record RefreshRequest(@NotBlank String refreshToken) {}

    public record UserResponse(Long id, String email, String fullName, Role role) {
        static UserResponse from(AppUser u) {
            return new UserResponse(u.getId(), u.getEmail(), u.getFullName(), u.getRole());
        }
    }
}
