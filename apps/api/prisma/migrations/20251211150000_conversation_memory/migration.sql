-- Per-conversation agent memory: facts the user stated and a ledger of past turns.
ALTER TABLE "conversations" ADD COLUMN "memory" JSONB;
