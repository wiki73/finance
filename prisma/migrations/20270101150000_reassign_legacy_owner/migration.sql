-- Move the pre-isolation finance data from the initial backfill owner to the
-- SSO account that actually created it.
UPDATE "categories" SET "ownerId" = 'idd6E2vuQMSNJ8dg2UBFL5gZOKSmemDg' WHERE "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU';
UPDATE "expenses" SET "ownerId" = 'idd6E2vuQMSNJ8dg2UBFL5gZOKSmemDg' WHERE "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU';
UPDATE "receipts" SET "ownerId" = 'idd6E2vuQMSNJ8dg2UBFL5gZOKSmemDg' WHERE "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU';
UPDATE "savings_accounts" SET "ownerId" = 'idd6E2vuQMSNJ8dg2UBFL5gZOKSmemDg' WHERE "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU';
UPDATE "ai_classification_cache" SET "ownerId" = 'idd6E2vuQMSNJ8dg2UBFL5gZOKSmemDg' WHERE "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU';
