# Code signing: what it costs and how to get there (research, 2026-12-05)

**Status (2026-12-05, later):** the owner ruled "i dont' care about putting it on the store, i just
want it signed". The pipeline is built (branch `signing-ready-1205`): the four fixes in "Our build
today" and the helper's steps 1 to 3 below are done, phase 1 (no `publisherName`). It signs as soon
as the six `AZURE_*` secrets exist; until then every release is unsigned as before. Nothing is
bought yet: the owner's steps, in order, are [RELEASING.md](../RELEASING.md), "Code signing". Two
findings beyond this research: Electron's DLLs and koffi's `.node` ship unsigned, and Smart App
Control checks every DLL, so `signExts` adds `.dll` and `.node` (about 11 signatures a release);
and a real build showed `signAndEditExecutable: true` changes only the app exe (icon and version
strings, name unchanged, the asar-integrity resource kept).

**Research status (kept as written):** research only. Nothing is built or bought; signing stays shelved
([RELEASING.md](../RELEASING.md), "Code signing: shelved", owner 2026-10-07) until the owner rules.
Every fact below was read on 2026-12-05 from the source linked in "Sources"; code facts were read
in this tree (`main_community` f29bceb27) and in the installed `app-builder-lib` 26.18.0 and
`electron-updater` 6.8.11.

The ask (owner, 2026-12-05): "kick off an agent to look into the costs and process to get us
signed". Context: players downloading the installer see Windows SmartScreen's "Windows protected
your PC", then More info, then Run anyway, because the installer is unsigned.

## In short

- **Cheapest route that works: Azure Artifact Signing, Basic tier, US$9.99 a month = US$119.88 a
  year** (plus any local tax). An individual in the US qualifies. 5,000 signatures a month are
  included; a release uses 5 to 10 (about 25 releases a month at today's pace, so about 125 to 250).
- **The build is already wired for it** (`scripts/azure-sign.cjs`), but four things need fixing
  before the first signed release (see "Our build today").
- **Signing does not remove the warning on day one.** Microsoft: a signed file still shows the
  warning "until reputation accumulates", but with the publisher's name instead of "Unknown
  publisher", and reputation then builds across releases for the same signer. Unsigned, every
  release starts again from zero, and at one release every day or two none gets the chance to build.
- **What it does fix at once:** the publisher name in the dialog and file properties, and Smart App
  Control (Windows 11), which today blocks an unsigned app with no way past it.
- **The name on every signed file is the owner's legal name** with city, state and country. There
  is no custom name for an individual. That is the main decision besides the cost.

## What players see

| | Today (unsigned) | After signing |
|---|---|---|
| SmartScreen on a browser download | "Windows protected your PC"; More info shows Publisher: Unknown publisher; Run anyway | The same box while reputation is new, with the verified publisher name; it stops once reputation is built |
| How long the box keeps showing | Each release starts from zero: "Unsigned files must build reputation anew with every update" | Microsoft: "There is no exact threshold, but it can take several weeks and hundreds of clean installs from a wide audience." No submission shortcut for consumer PCs |
| Smart App Control (Windows 11, when on) | Blocked: "There is currently no way to bypass Smart App Control protection for individual apps" | Runs: "If the app has a valid signature, Smart App Control will let it run" (when the cloud service has no verdict) |
| Right-click, Properties, Digital Signatures | No tab | The certificate with the owner's legal name, city, state, country |
| Settings, Apps, Publisher | "Kaltinril" (package.json `author`) | Unchanged; not tied to the certificate |
| Auto-updates | No SmartScreen (the updater downloads with Node; no Mark of the Web; inferred, not tested) | The same |

So the warning is mainly a new-player and manual-reinstall problem; installs that auto-update do
not meet it.

## The options

Prices as listed on 2026-12-05, US dollars unless marked. "Reputation" is Microsoft's rule for
every option outside the Store: OV, EV and Artifact Signing all build it over time; **EV has not
bypassed SmartScreen since 2024**.

| Option | Cost a year | Can the owner get it | Name on the files | Signing in GitHub Actions | Effort |
|---|---|---|---|---|---|
| **Azure Artifact Signing, Basic** | $119.88 | Yes: individuals in the US or Canada; ID check | Legal name, city, state, country | Yes, already wired (hook) | Low: four fixes, owner ~2 h of setup |
| Certum Open Source Code Signing (cloud) | EUR 49 (term not stated on the page; 5,000 signatures a month cap) | Doubtful: "Open Source project" required; FSL is not an open-source licence; Certum revokes if used commercially | "Open Source Developer" + legal name | Only through unofficial tools that keep the phone app's TOTP seed as a CI secret | High |
| SSL.com OV/IV + eSigner cloud | $129 + $240 (tier 1: 20 signings a month, $1 each over); at our 125-250 a month, $1,260-2,760 more | Yes (IV: "your verified personal name") | Legal name | Yes (eSigner) | Medium; cost grows with every release |
| SSL.com OV/IV + YubiKey | $129 + $379 token once | Yes | Legal name | No: the key is a USB token on the owner's PC; every release signed by hand | High per release |
| DigiCert OV or EV (KeyLocker cloud) | from $44 a month (the page's totals: $696 and $972 a year) | Yes | Legal name | Yes | Medium |
| Sectigo OV/EV (token) | from $536.25 (5-year term); resellers lower; Microsoft's typical OV range $150-300, EV $400+ | Yes | Legal name | Token or own HSM | High |
| EV from any CA | $400+ | Yes | Legal name | Cloud HSM or token | No SmartScreen gain over OV since 2024 |
| SignPath Foundation | Free | **No, until 2028**: needs an OSI licence "for all components"; the original code is FSL-1.1-MIT until it turns MIT (about 2028-08-04 to 2028-09-03, [licenses/LICENSING.md](../../../licenses/LICENSING.md)) | "SignPath Foundation" | Their pipeline, with a code signing policy page, named roles, MFA | Medium-high |
| Microsoft Store (MSIX) | Free (individual account, no fee) | Yes | The Store's | n/a | High: a second build ([MS-STORE.md](../MS-STORE.md), parked); **the GitHub installer stays unsigned** |

Since June 2023 a CA's code signing key must live on a hardware token or HSM, which is why the CA
routes either need a cloud signing subscription (per-signature fees) or a USB token that cannot
sit in a hosted GitHub runner. Since 2026-03-01 a CA certificate lasts at most 460 days, so
multi-year discounts no longer mean one certificate.

## Azure Artifact Signing, in detail

- **Name.** Trusted Signing was renamed Artifact Signing and went GA in January 2026; the docs,
  the PowerShell module and the GitHub Action now use the new name.
- **Price.** Basic $9.99 a month: 5,000 signatures, 1 certificate profile of each type. Premium
  $99.99: 100,000. Over quota $0.005 a signature. Billing starts when the account is created, a
  month at a time, **not pro-rated** (the first month is charged in full whatever day it starts).
  Needs a **paid** Azure subscription (pay-as-you-go); free, trial and sponsored ones are refused.
- **Who.** Public Trust for individuals: "Individual developers must be located in the United
  States or Canada." Alaska is in. (A Microsoft Q&A answer of 2026-03-06, AI-written and
  unsourced, says individual onboarding "has been paused" at some point; the quickstart, updated
  2026-11-20, documents the individual path as open. Confirm in the portal that "Individual" is
  offered before paying for more than a month.)
- **Identity check (individual).** Done only in the Azure portal. The form is filled from the Azure
  **billing account, which must be of type Individual**, and its legal name and sold-to address
  must match the government ID. Then: a link to AU10TIX, a photo ID (passport, driver's licence,
  state ID), a phone number, a live selfie (Face Check), then a Verified ID added to Microsoft
  Authenticator on the phone and shared back. A proof of address (utility bill or bank statement
  from the last 3 months) may be asked if the ID shows none. When it passes, the portal shows
  Completed "in a couple of minutes"; Microsoft's general guidance is to plan for a few business
  days; it cannot be expedited. A failure means deleting the request and starting a new one. The
  validation expires later; Microsoft emails from 60 days before.
- **The certificate.** Subject = the validated legal name (CN and O), plus city, state and
  country; email and street address are not included (street and postal code only if ticked).
  "you can't use a custom Common Name (CN) or a custom Organization (O)." Certificates are
  short-lived (3 days) and renewed by the service, same subject each time, so **every signature
  needs an RFC 3161 timestamp** (`http://timestamp.acs.microsoft.com`) to stay valid; our script
  already timestamps. No EV, ever.
- **Reputation.** "SmartScreen reputation builds up automatically. The prompt stops appearing once
  the file hash has sufficient download history." Consecutive releases signed by the same
  identity let publisher reputation carry to later releases.
- **Precedent.** The original app was signed exactly this way, as an individual, under its
  author's personal name, through this same hook ([.github/SECURITY.md](../../../.github/SECURITY.md),
  "Code signing and the update trust chain").
- **Cancelling.** Delete the Artifact Signing account (its certificate profiles go with it and
  renewal stops), delete the identity validation, unregister `Microsoft.CodeSigning`, cancel the
  subscription if nothing else uses it. Files already signed stay valid (timestamped). The month
  in progress is billed in full. If `publisherName` was set, see "Turning it off later" first.

## Our build today, read against signing

Wired: the `win.signtoolOptions.sign` hook ([electron-builder.yml](../../../electron-builder.yml)
line 234) runs [scripts/azure-sign.cjs](../../../scripts/azure-sign.cjs), which runs
[scripts/azure-sign.ps1](../../../scripts/azure-sign.ps1) once per file when the `AZURE_*` variables
are set, with the path passed as a real argument (spaces safe), SHA256 and the Microsoft
timestamp. Every `.exe` electron-builder copies is routed through it, the engine included
(`tests/enginePackaging.test.mts`). What is stale or missing:

1. **The app exe, the engine and `elevate.exe` would ship unsigned.** `win.signAndEditExecutable:
   false` (line 217) makes app-builder-lib skip the main exe (`winPackager.js` `signApp`), return
   no signer for extra files (`createTransformerForExtraFiles`, so `engined.exe`) and skip
   `elevate.exe` (`nsisUtil.js`). Only the installer and uninstaller would be signed. Removing the
   line also turns on resource editing: the exe gets the app icon and version strings instead of
   reading as "Electron" by "GitHub, Inc." (the embedded internal name will still say TEST, the own-project
   plan's note). In 26.18 resource editing is the pure-JS `resedit`, so the old winCodeSign
   friction in the yml comment probably no longer applies: check with a real `npm run dist`.
2. **The PowerShell module is the old one.** `azure-sign.ps1` calls `Invoke-TrustedSigning` (module
   `TrustedSigning` 0.5.8, last published 2025-07-11; pins `Microsoft.Trusted.Signing.Client`
   1.0.95, now unlisted on NuGet, and a net8.0 sign CLI). The current module is `ArtifactSigning`
   0.1.24 (2026-12-01): one function, `Invoke-ArtifactSigning`, **with the same parameter names**
   (`Endpoint`, `CodeSigningAccountName`, `CertificateProfileName`, `Files`, `FileDigest`,
   `TimestampRfc3161`, `TimestampDigest`). It needs the .NET 10 runtime, which the `windows-2025`
   runner image has (image 20261129). So the fix is the cmdlet name plus installing that module.
3. **The release workflow never signs.** [community-release.yml](../../../.github/workflows/community-release.yml)
   installs no signing module and passes no `AZURE_*` variables to "Build the installer (unsigned,
   publishes nothing)". The original's `build.yml` (removed 2026-12-15;
   `git show f2dc011d0:.github/workflows/build.yml`) shows the shape (an `Install-Module` guarded
   by the secrets, the six variables on that one step).
4. **Nothing would notice an unsigned release.** With a custom hook app-builder-lib counts every
   file as signed (`windowsSignToolManager.js` `signFile` returns true), and the hook silently skips
   when the variables are missing, so `forceCodeSigning` cannot catch it. The workflow needs its
   own check after the build: `Get-AuthenticodeSignature` Valid, with the expected subject, on the
   installer, the app exe, `engined.exe` and `elevate.exe`, failing the release otherwise.
5. Smaller: the hook is called **twice per file** (app-builder-lib's default hash list is sha1 then
   sha256; our script signs SHA256 both times and the second replaces the first). Set
   `signtoolOptions.signingHashAlgorithms: [sha256]` or skip the sha1 pass in the hook. This halves
   the signatures; it is not a quota problem either way.
6. Not a fix, a note: electron-builder 26.18's built-in `azureSignOptions` now quotes its
   arguments (the space bug that made the hook necessary is gone there) but still installs the old
   `TrustedSigning` module; the next major (v27, unreleased) moves to `signtool /dlib` and requires
   `publisherName` as a distinguished name. Keep the hook for now.

## What changes in the build and the updater

- **Signed set:** installer, uninstaller (embedded), app exe, `engined.exe`, `elevate.exe`; all
  SHA256, all timestamped. Local `npm run dist` stays unsigned (no variables).
- **CI secrets (6):** `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` (an Entra app
  registration with the "Artifact Signing Certificate Profile Signer" role on the account),
  `AZURE_SIGNING_ENDPOINT` (the region's URL, for example `https://wus2.codesigning.azure.net`),
  `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`. Best kept in a GitHub environment that only
  `community-*` tags can use. Only the client secret is secret; it expires and must be rotated.
  The alternative is OIDC (a federated credential, `id-token: write`, `azure/login`), which
  Microsoft's action recommends: no secret to rotate, one more pinned action.
- **`publisherName` is a choice, not a must.** electron-updater checks a downloaded update only
  when the **installed** app's `app-update.yml` has a `publisherName` (`NsisUpdater.js`
  `verifySignature` returns at once when it is absent). With the custom hook and no certificate
  file, app-builder-lib writes one only if `signtoolOptions.publisherName` is set. If set, it must
  match the certificate: either the CN exactly (accepted with a log warning) or a DN such as
  `CN=<legal name>` (every key given must match). Then:
  - every later update must be signed by that identity, or it fails with "New version X is not
    signed by the application owner" and those installs stop updating;
  - the check runs PowerShell `Get-AuthenticodeSignature`. On PCs where PowerShell answers nothing
    that check fails the download (the JOS-421 family in `src/shared/update.ts`, ~330 reports on
    the original app). Today our installs never run it.
  - `check-release-identity.mts` (line 77), `tests/communityIdentity.test.mts` and
    `tests/enginePackaging.test.mts` ("THE FORK SHIPS UNSIGNED", line 173) refuse a
    `publisherName` today and change with it.
  - **Recommended: phase 1 signs without `publisherName`.** SmartScreen and Smart App Control only
    look at the signature; the updater keeps today's trust (HTTPS plus the sha512 in `test.yml`),
    cancelling stays free of risk, and the PowerShell family stays away. Phase 2, later and only on
    the owner's word, adds it. What it buys: a stolen GitHub login alone could not push an update.
    It is partial: an account that can edit workflows can also use the signing secrets.
- **Tests and docs that move with it:** `tests/enginePackaging.test.mts` (signing on, the engine
  still in the set), RELEASING.md (the shelved section, a "check the signature" step before
  promoting), WORKFLOW.md (the ruling), `.github/SECURITY.md` (still describes the original's
  signing). A change to `electron-builder.yml` gets a real `npm run dist` (RULES.md 11).

## Moving existing installs

- **Unsigned installs take the first signed release normally.** Their `app-update.yml` has no
  `publisherName`, so the updater checks only the sha512. Nothing to do for them; the original app
  made the same move at its v0.1.8.
- The identity values installs match on (appId, exe name, package name, `channel: test`, own-project
  plan "What existing installs depend on") are untouched by signing. Signing changes file bytes
  only, so the update file and blockmaps are made from the signed installer as usual.
- **Turning it off later.** Without `publisherName`: stop paying, the next release ships unsigned,
  installs keep updating. With it: first ship a **signed** release that drops `publisherName` (or
  sets `win.verifyUpdateCodeSignature: false`), wait until installs have taken it, then cancel.
  Skipping that strands every signed install on its version until a manual reinstall.

## Steps, and who does them

**The owner (only he can: identity, payment, his accounts).** About 1.5 to 2 hours, plus the wait
for the check.

1. Azure: sign in with a personal Microsoft account, create a **pay-as-you-go** subscription with a
   billing account of type **Individual**; set its legal name and sold-to address exactly as on the
   photo ID. 20-30 min.
2. Register the `Microsoft.CodeSigning` resource provider; create an Artifact Signing account,
   **Basic**, in a US region; give yourself the "Artifact Signing Identity Verifier" role. ~15 min.
   (Billing starts here.)
3. Identity validation: Individual, Public; then AU10TIX (ID photo, phone, selfie) and Microsoft
   Authenticator on the phone. 20-40 min; Completed within minutes when it passes, up to days
   otherwise.
4. Create a **Public Trust** certificate profile on that validation; leave street address and postal
   code unticked; copy the exact "Certificate subject preview" for the helper. 5 min.
5. App registration for CI: create it, give it the "Artifact Signing Certificate Profile Signer"
   role on the account, create a client secret (or the OIDC credential). 15-20 min; a helper can
   write the exact clicks or `az` commands.
6. Add the six values as GitHub secrets (or the environment). 10 min.

**A helper (one branch, about half a day with a local `npm run dist`).**

1. `azure-sign.ps1`: `Invoke-ArtifactSigning`; the hook signs once per file (SHA256 only).
2. `electron-builder.yml`: drop `signAndEditExecutable: false`; no `publisherName` (phase 1).
3. `community-release.yml`: install `ArtifactSigning` (pinned version) and pass the six variables on
   the build step only; then a step that checks the signatures and the subject and fails the
   release otherwise; rename the step.
4. Tests, RELEASING.md, WORKFLOW.md, SECURITY.md as listed above.
5. A test release, not Latest (RELEASING.md's staged path). The owner downloads it in a browser,
   checks the SmartScreen box shows his name and Properties shows the signature, and an install of
   0.1.64 updates to it. Then promote.

Then: nothing to do but keep signing every release. Expect the box for weeks; how many depends on
how many players download.

## Sources (all read 2026-12-05)

- Azure Retail Prices API, service "Trusted Signing" (Basic $9.99, Premium $99.99, overage $0.005, effective 2024-06-01): https://prices.azure.com/api/retail/prices?$filter=serviceName%20eq%20'Trusted%20Signing' (the pricing page renders no figures without script: https://azure.microsoft.com/en-us/pricing/details/artifact-signing/)
- Artifact Signing quickstart (eligibility, individual validation, billing account type, regions and endpoints, clean-up), updated 2026-11-20: https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart
- Artifact Signing FAQ (paid subscription, no custom CN/O, SmartScreen, not pro-rated, unenroll, no EV), updated 2026-11-20: https://learn.microsoft.com/en-us/azure/artifact-signing/faq
- Signing integrations (3-day certificates, timestamp URL, `ArtifactSigning` module, GitHub Action, dlib), updated 2026-08-03: https://learn.microsoft.com/en-us/azure/artifact-signing/how-to-signing-integrations
- Artifact Signing GA and rename, Microsoft Security Community Blog, 2026-01-12: https://techcommunity.microsoft.com/blog/microsoft-security-blog/-/4482789
- Microsoft Q&A, individual validation country list (answer of 2026-03-06): https://learn.microsoft.com/en-us/answers/questions/5810735/cant-create-a-new-trusted-signing-individual-ident
- SmartScreen reputation for Windows app developers (the table, EV note, "several weeks and hundreds of clean installs", Smart App Control tip), updated 2026-08-17: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation
- Code signing options for Windows app developers (cost table, EV since 2024, HSM since June 2023, Store MSIX vs MSI/EXE, SignPath), updated 2026-11-10: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options
- What is Smart App Control (unsigned blocked, valid signature runs, no per-app bypass): https://support.microsoft.com/en-us/topic/what-is-smart-app-control-285ea03d-fa88-4d56-882e-6698afdb7003
- Get started with the Microsoft Store (individual vs company account, no registration fee, Store signs MSIX only), updated 2026-08-24: https://learn.microsoft.com/en-us/windows/apps/publish/faq/get-started-with-the-microsoft-store
- PowerShell Gallery: `ArtifactSigning` 0.1.24 (2026-12-01) https://www.powershellgallery.com/packages/ArtifactSigning/ and `TrustedSigning` 0.5.8 (2025-07-11) https://www.powershellgallery.com/packages/TrustedSigning/ (both packages' scripts read as text for the parameter names and pinned versions)
- Artifact Signing GitHub Action (inputs, Windows runners only, OIDC recommended): https://github.com/Azure/artifact-signing-action
- GitHub runner image windows-2025, 20261129 (.NET 10 runtimes, PowerShell 7.6, no signing modules): https://github.com/actions/runner-images/blob/main/images/windows/Windows2025-Readme.md
- electron-builder Windows code signing, v26: https://www.electron.build/v26/docs/features/code-signing/code-signing-win and next (v27, unreleased): https://www.electron.build/docs/features/code-signing/code-signing-win
- Certum Open Source Code Signing in the Cloud (EUR 49, "Open Source Developer" prefix, 5,000 a month): https://shop.certum.eu/open-source-code-signing-on-simplysign.html and its documents (public project, individuals only, no commercial use): https://support.certum.eu/en/code-signing-required-documents/
- SSL.com OV price and YubiKey: https://www.ssl.com/certificates/code-signing/buy/ ; eSigner tiers (updated 2026-03-25): https://www.ssl.com/guide/esigner-pricing-for-code-signing/
- DigiCert code signing (from $44 a month, KeyLocker): https://www.digicert.com/signing/code-signing-certificates
- Sectigo code signing (from $536.25 a year on 5 years): https://www.sectigo.com/ssl-certificates-tls/code-signing
- CA/Browser Forum ballot CSC-31, 460-day maximum from 2026-03-01: https://cabforum.org/2025/11/17/ballot-csc-31-maximum-validity-reduction
- SignPath Foundation terms (OSI licence for all components, publisher "SignPath Foundation"): https://signpath.org/terms
- Eric Lawrence (Microsoft Defender), Best practices for SmartScreen AppRep, 2024-11-15 (EV no longer special; keep one signing identity): https://textslashplain.com/2024/11/15/best-practices-for-smartscreen-apprep/

## Questions for the owner

1. **Pay $9.99 a month (US$119.88 a year) for Azure Artifact Signing?** Default: yes, if the warning
   matters enough; it is the cheapest route that signs the GitHub installer.
2. **Your legal name, city and state on every signed file**, readable by anyone (Properties, Digital
   Signatures; the SmartScreen box). Acceptable? There is no handle option for an individual; the
   only ways around it are a registered business (organization validation) or SignPath in 2028
   (shown as "SignPath Foundation").
3. **Phase 1 without `publisherName`** (sign, but the updater keeps today's check), and decide
   phase 2 later? Default: yes.
4. **Client secret or OIDC** for the CI login? Default: client secret first (matches the wiring
   that exists), OIDC later.
5. **Change the Apps-list publisher** (`author: Kaltinril`) to match the certificate name, or keep
   the two different? Default: keep it.
6. **Roughly how many players download each release** (GitHub's download counts)? It decides
   whether reputation builds in weeks or much longer, and so whether the money is worth it now.
