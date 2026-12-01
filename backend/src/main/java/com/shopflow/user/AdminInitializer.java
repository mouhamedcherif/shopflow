package com.shopflow.user;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.shopflow.config.AppProperties;

/**
 * Crée le compte administrateur au démarrage s'il n'existe pas encore.
 * Les identifiants viennent des variables d'environnement (jamais en dur dans le SQL).
 */
@Component
public class AdminInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminInitializer.class);

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final AppProperties props;

    public AdminInitializer(UserRepository users, PasswordEncoder passwordEncoder, AppProperties props) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.props = props;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        String email = props.admin().email().toLowerCase();
        if (!users.existsByEmailIgnoreCase(email)) {
            users.save(new AppUser(email, passwordEncoder.encode(props.admin().password()), "Administrateur", Role.ADMIN));
            log.info("Compte administrateur créé : {}", email);
        }
    }
}
