package com.shopflow.user;

import java.util.Optional;

import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.shopflow.common.BusinessException;
import com.shopflow.common.NotFoundException;
import com.shopflow.user.AuthDtos.LoginRequest;
import com.shopflow.user.AuthDtos.RegisterRequest;
import com.shopflow.user.AuthDtos.TokenResponse;
import com.shopflow.user.AuthDtos.UserResponse;

@Service
public class AuthService {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final RefreshTokenService refreshTokens;
    /** Hash factice comparé quand l'email est inconnu (voir login). */
    private final String dummyHash;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokenService,
                       RefreshTokenService refreshTokens) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.refreshTokens = refreshTokens;
        this.dummyHash = passwordEncoder.encode("dummy-password-for-constant-time-login");
    }

    @Transactional
    public TokenResponse register(RegisterRequest req) {
        if (users.existsByEmailIgnoreCase(req.email())) {
            throw new BusinessException("Un compte existe déjà avec cet email");
        }
        AppUser user = users.save(new AppUser(
                req.email().toLowerCase(), passwordEncoder.encode(req.password()), req.fullName(), Role.CUSTOMER));
        return toToken(user);
    }

    /** Plus readOnly : le login enregistre désormais un refresh token en base. */
    @Transactional
    public TokenResponse login(LoginRequest req) {
        Optional<AppUser> user = users.findByEmailIgnoreCase(req.email());
        // BCrypt est TOUJOURS exécuté, même si l'email est inconnu : sinon la réponse est ~10x plus
        // rapide pour un email inexistant, et le temps de réponse révèle quels comptes existent.
        boolean passwordOk = passwordEncoder.matches(req.password(), user.map(AppUser::getPassword).orElse(dummyHash));
        return user.filter(u -> passwordOk)
                .map(this::toToken)
                // même message si l'email ou le mot de passe est faux : on ne révèle rien
                .orElseThrow(() -> new BadCredentialsException("Identifiants invalides"));
    }

    /** Rotation : consomme le refresh token et renvoie une nouvelle paire access + refresh. */
    @Transactional(noRollbackFor = InvalidRefreshTokenException.class)
    public TokenResponse refresh(String refreshToken) {
        return toToken(refreshTokens.consume(refreshToken));
    }

    @Transactional
    public void logout(String refreshToken) {
        refreshTokens.revoke(refreshToken);
    }

    @Transactional(readOnly = true)
    public UserResponse me(Long userId) {
        return users.findById(userId).map(UserResponse::from)
                .orElseThrow(() -> new NotFoundException("Utilisateur", userId));
    }

    private TokenResponse toToken(AppUser user) {
        return new TokenResponse(tokenService.createToken(user), "Bearer", tokenService.ttlSeconds(),
                refreshTokens.issue(user), UserResponse.from(user));
    }
}
