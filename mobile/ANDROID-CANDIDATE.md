# Android APK candidate

This workflow builds an unsigned Android release candidate (application ID `com.firekeeper.android`, version code 2). Its GitHub Actions artifact is not a public release and is not directly installable. The Android wrapper uses the hosted FIRE KEEPER application and its native HTML report-save bridge.

For an in-place upgrade of the current public APK, sign a verified build with the original private signing key in a trusted environment. Do not commit a keystore, credentials, or signing configuration with plaintext passwords. Confirm the signer fingerprint against the current APK, install the update over a disposable copy of that baseline, and check that chat login and HTML export still work. Retain the existing public download until those checks pass.
