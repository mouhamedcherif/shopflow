package com.shopflow.user;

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

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokenService) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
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

    @Transactional(readOnly = true)
    public TokenResponse login(LoginRequest req) {
        AppUser user = users.findByEmailIgnoreCase(req.email())
                .filter(u -> passwordEncoder.matches(req.password(), u.getPassword()))
                // même message si l'email ou le mot de passe est faux : on ne révèle rien
                .orElseThrow(() -> new BadCredentialsException("Identifiants invalides"));
        return toToken(user);
    }

    @Transactional(readOnly = true)
    public UserResponse me(Long userId) {
        return users.findById(userId).map(UserResponse::from)
                .orElseThrow(() -> new NotFoundException("Utilisateur", userId));
    }

    private TokenResponse toToken(AppUser user) {
        return new TokenResponse(tokenService.createToken(user), "Bearer", tokenService.ttlSeconds(),
                UserResponse.from(user));
    }
}
