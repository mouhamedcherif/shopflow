package com.shopflow.user;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/** Spring Data génère l'implémentation à partir du nom des méthodes. */
public interface UserRepository extends JpaRepository<AppUser, Long> {
    Optional<AppUser> findByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCase(String email);
}
