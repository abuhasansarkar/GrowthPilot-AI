-- Existing weekly rules keep running until their owner enables a condition.
ALTER TABLE rules
  ADD COLUMN review_limit integer CHECK (review_limit BETWEEN 1 AND 100),
  ADD COLUMN wait_for_changes boolean NOT NULL DEFAULT false,
  ADD COLUMN respect_pause boolean NOT NULL DEFAULT false;
