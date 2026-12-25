ALTER TABLE "session" ADD COLUMN google_mfa_verified boolean NOT NULL DEFAULT false;

-- Only the Google subject and profile are needed for sign-in. No API delegation.
CREATE FUNCTION discard_google_tokens() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."accessToken" := NULL;
  NEW."refreshToken" := NULL;
  NEW."idToken" := NULL;
  NEW."accessTokenExpiresAt" := NULL;
  NEW."refreshTokenExpiresAt" := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER google_identity_only BEFORE INSERT OR UPDATE ON account
FOR EACH ROW WHEN (NEW."providerId"='google') EXECUTE FUNCTION discard_google_tokens();
