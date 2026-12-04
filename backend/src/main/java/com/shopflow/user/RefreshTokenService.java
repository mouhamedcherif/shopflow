package com.shopflow.user;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.shopflow.config.AppProperties;

/**
 * Refresh tokens avec rotation (exercice 5).
 *
 * - Le token est une valeur aléatoire opaque (256 bits), PAS un JWT : il n'a de sens que pour ce serveur.
 * - Rotation : chaque utilisation le consomme et en délivre un nouveau.
 * - Réutilisation d'un token déjà consommé = vol probable → tous les tokens de l'utilisateur sont révoqués.
 */
@Service
public class RefreshTokenService {

    private static final Logger log = LoggerFactory.getLogger(RefreshTokenService.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final RefreshTokenRepository tokens;
    private final long ttlDays;

    public RefreshTokenService(RefreshTokenRepository tokens, AppProperties props) {
        this.tokens = tokens;
        this.ttlDays = props.jwt().refreshTtlDays();
    }

    /** Crée un refresh token pour l'utilisateur et renvoie sa valeur en clair (seule fois où elle existe). */
    @Transactional
    public String issue(AppUser user) {
        Instant now = Instant.now();
        tokens.deleteExpiredForUser(user.getId(), now);
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        tokens.save(new RefreshToken(user, sha256(raw), now.plus(ttlDays, ChronoUnit.DAYS)));
        return raw;
    }

    /**
     * Consomme le refresh token et renvoie son propriétaire (l'appelant émet ensuite la nouvelle paire).
     * noRollbackFor : en cas de réutilisation, la révocation de tous les tokens doit être COMMITÉE
     * même si l'on termine par une exception (sinon le rollback l'annulerait).
     */
    @Transactional(noRollbackFor = InvalidRefreshTokenException.class)
    public AppUser consume(String raw) {
        Instant now = Instant.now();
        RefreshToken token = tokens.findByTokenHash(sha256(raw))
                .orElseThrow(() -> new InvalidRefreshTokenException("Refresh token invalide"));
        if (token.isRevoked()) {
            throw new InvalidRefreshTokenException("Refresh token révoqué");
        }
        if (token.isExpired(now)) {
            throw new InvalidRefreshTokenException("Refresh token expiré");
        }
        if (token.isUsed() || tokens.markUsed(token.getId(), now) == 0) {
            Long userId = token.getUser().getId();
            int revoked = tokens.revokeAllForUser(userId, now);
            log.warn("Réutilisation d'un refresh token pour l'utilisateur {} : {} token(s) révoqué(s)", userId, revoked);
            throw new InvalidRefreshTokenException("Refresh token déjà utilisé : session révoquée par sécurité");
        }
        return token.getUser();
    }

    /**
     * Logout : révoque CE refresh token (les sessions sur d'autres appareils restent ouvertes).
     * Silencieux si inconnu : on ne renseigne pas l'appelant. Pas de save() : dirty checking.
     */
    @Transactional
    public void revoke(String raw) {
        tokens.findByTokenHash(sha256(raw)).ifPresent(t -> t.revoke(Instant.now()));
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e); // SHA-256 est garanti par toute JVM
        }
    }
}
