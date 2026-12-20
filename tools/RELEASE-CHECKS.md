# Deployment check receipts

The existing deploy job calls `record-checks` after both public checks. It runs under the existing portal lock, binds the commit to the Actions run and attempt, reads the active file hashes again and verifies the previous bundle before writing a private record under `portal-checks/<run>-<attempt>.json` in the snapshot directory. The record carries UTC check time, commit, deployment transaction, manifest SHA-256, file count, previous commit and rollback archive SHA-256. It never goes into the public static package.

This is historical proof of the checks at that instant. Always compare the active transaction as well. A later rollback, a lost SSH acknowledgement or a replacement release can leave an accurate historical record for a version that is no longer live. Repeating the same operation preserves the original timestamp. A mismatched record, missing snapshot or changed file stops confirmation. The existing guarded rollback only acts on its own still-intact transaction. Lost connectivity or cancellation may require an operator to inspect the active manifest and recover manually.

Feedback checks use GET only. The page, consent default, target, script and stylesheet must survive delivery. Only the runner may warn on an explicit Cloudflare challenge after a successful public origin-side probe. The public form must not be submitted as part of production checks.

For local validation run `python3 tools/test_portal_release.py`, `python3 tools/test_verify_public.py` and `python3 tools/test_deploy_flow.py`. The last test uses Bash and fake transports.
