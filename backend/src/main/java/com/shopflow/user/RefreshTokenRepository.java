package com.shopflow.user;

import java.time.Instant;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, Long> {

    Optional<RefreshToken> findByTokenHash(String tokenHash);

    /**
     * Consomme le token de façon ATOMIQUE : l'UPDATE ne touche la ligne que si elle est encore
     * inutilisée. Si deux requêtes présentent le même token en même temps, une seule obtient 1,
     * l'autre 0 (et sera traitée comme une réutilisation).
     */
    @Modifying
    @Query("update RefreshToken t set t.usedAt = :now where t.id = :id and t.usedAt is null and t.revokedAt is null")
    int markUsed(@Param("id") Long id, @Param("now") Instant now);

    /** Révoque tous les refresh tokens encore valides d'un utilisateur (vol présumé). */
    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.user.id = :userId and t.revokedAt is null")
    int revokeAllForUser(@Param("userId") Long userId, @Param("now") Instant now);

    /** Ménage : supprime les tokens expirés d'un utilisateur (appelé à chaque émission). */
    @Modifying
    @Query("delete from RefreshToken t where t.user.id = :userId and t.expiresAt < :now")
    int deleteExpiredForUser(@Param("userId") Long userId, @Param("now") Instant now);
}
