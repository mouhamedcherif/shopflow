-- V4 : refresh tokens (exercice 5).
-- On ne stocke JAMAIS le token lui-même, seulement son empreinte SHA-256 (64 caractères hexa) :
-- une fuite de la base ne donne aucun token utilisable.
CREATE TABLE refresh_token (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    token_hash  VARCHAR(64) NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ,              -- renseigné à la rotation : un token ne sert qu'une fois
    revoked_at  TIMESTAMPTZ,              -- renseigné au logout ou en cas de réutilisation détectée
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_token_user ON refresh_token (user_id);
