-- One customer at Stripe for each workspace. It is created before the first
-- checkout, so a second open checkout or subscription can be found and refused.
ALTER TABLE subscriptions ADD COLUMN stripe_customer text UNIQUE;
