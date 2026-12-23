# Payment server setup (Cloudflare dashboard)

1. Storage & Databases > KV > create a namespace, e.g. `studyapp`.
2. Workers & Pages > Create > Worker > name it `studyapp-billing` > Deploy.
3. Edit code: replace everything with `server/worker.js` > Deploy.
4. Worker > Settings > Bindings: add KV namespace, variable name `DB`.
5. Settings > Variables and Secrets:
   - `OPAY_MERCHANT_ID` (secret)
   - `OPAY_PUBLIC_KEY` (secret)
   - `OPAY_SECRET_KEY` (secret)
   - `OPAY_ENV` (text): `test`, later `live`
6. Put the Worker URL in `BILLING_URL` in `app.js`.

Never commit the OPay keys. In `test` mode a test payment unlocks Premium, so switch to `live` before sharing widely.
