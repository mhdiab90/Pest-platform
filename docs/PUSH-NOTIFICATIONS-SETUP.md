# Pest Platform push notifications setup

This change adds native Android FCM registration and Firebase Web Push. It deliberately does not contain a Firebase service-account private key.

## Cloudflare Worker settings

Open the Cloudflare dashboard, select the existing pest-platform Worker, then Settings → Variables and Secrets.

1. Add a Secret named FCM_SERVICE_ACCOUNT_JSON. In Firebase Console → Project settings → Service accounts, generate a private key for project pest-plat-form; paste the complete JSON file as the secret value. Do not commit or upload that private JSON to GitHub or the app.
2. Enable the Firebase Cloud Messaging API for the same Google Cloud project and ensure the service account has permission to send Firebase Cloud Messaging messages and read the project's Realtime Database.
3. Add a Text variable named FCM_WEB_VAPID_KEY. Generate the Web Push key pair in Firebase Console → Project settings → Cloud Messaging → Web Push certificates and use the public key only.

`FCM_WEB_VAPID_KEY` is required for browser Web Push only. Native Android FCM does not use the VAPID key.

The Worker /push/config endpoint exposes only whether the sender is configured and the public VAPID key. It does not return the service-account secret.

### Preview environment

For testing, set FCM_SERVICE_ACCOUNT_JSON as a Secret and FCM_WEB_VAPID_KEY as a Text variable under Cloudflare **Previews Base**, not Production. These settings are separate from production settings. Create a new Preview deployment after changing Preview variables so the deployment receives the updated values. Never add the service-account JSON to this repository, a GitHub secret, or the Android app.

## Firebase Realtime Database rules

Publish the complete latest file `firebase-rules/Pest-Platform-Firebase-Rules-Custody-v17-Financial-Due-Notification-Read.json` in Firebase Realtime Database → Rules. It is based on v16 and retains the existing restrictions on direct client access to financial data, inventory indexes, cash-custody notifications, online presence, and push tokens.

The v17 addition allows a signed-in active user to mark **their own** `financialDueCollection` notification as read. It only permits the transition from `read:false` to `read:true` with a numeric `readAt`; the notification ID, recipient, title, description, due date, route, item count, and creation timestamp must remain unchanged. It does not permit the recipient to create, delete, or edit the notification content. No direct client access is added to `financial`.

This is a proposed rules file and must be published manually. Replace the complete Rules document with this full JSON; do not paste only the changed notification rule. Publishing the GitHub code or deploying the Worker does **not** publish Realtime Database Rules.

## Device enrollment and delivery

After the Preview Worker secrets are configured and the v13 rules are published:
- Install the new Android build, sign into Pest Platform, open the bell → Enable device / browser push notifications, and allow Android notifications.
- On desktop, open Pest Platform over HTTPS, sign in, open the bell → Enable device / browser push notifications, and allow browser notifications.
- Each device/browser stores its own FCM token under the signed-in UID. Logging out removes that device's token from that UID.
- FCM notification previews contain only a generic alert. Message contents and financial values stay inside the authenticated app.
- Message notifications are verified against the sender's saved sent-copy. Cash-custody notifications are verified against both sides of the linked transaction before sending.

## Important deployment note

The GitHub changes do not automatically set Cloudflare secrets or publish Firebase database rules. Push delivery is not live until the two Worker settings above, the v13 Database Rules, and the Worker deployment are completed. The Android APK build is independent of the Cloudflare secret setup.

## Stable Android update signing (recommended)

The Android APK workflow can use a persistent debug signing key so subsequent APK builds can be installed as updates without uninstalling the app.

1. Save the provided `pest-platform-debug.keystore` outside the repository (for example in the project folder on your D: drive). Do not commit it.
2. In the repository, open Settings → Secrets and variables → Actions → New repository secret.
3. Name the secret `ANDROID_DEBUG_KEYSTORE_BASE64`. On PowerShell, generate its value using:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('D:\\OneDrive\\Pest\\Pest Platform\\Main Project\\pest-platform-debug.keystore'))
```

4. Paste the resulting Base64 text as the secret value. The keystore uses alias `androiddebugkey` and the standard debug password `android`. Keep the file private.
5. Run the Android APK workflow again. The workflow uses increasing version codes and will use the same signing key on later builds.

The currently generated APKs that were built before this secret is configured use temporary runner keys. Moving from an APK signed with a different key requires a one-time uninstall/reinstall; Firebase cloud records are not deleted by that operation, but local app settings and session data may reset.
