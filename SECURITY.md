# Security policy

Security fixes are developed on a branch, checked in a pull request, and released
after the owner reviews and merges them. A commit or an open pull request does
not update the installed Android app or the production Firestore rules.

## Reporting a vulnerability

Use [GitHub's private vulnerability reporting](https://github.com/jeetsisotia/family-hub/security/advisories/new)
to contact the repository owner. Do not post credentials, personal records,
family information, or a live user's data in public issues or pull requests.
Describe the affected version, expected behavior and a minimal example using
synthetic data. Do not test against another person's family or account.

## Contributing safely

- Keep signing keys, service-account keys, access tokens and AI provider keys out
  of code, attachments, screenshots and logs. Use restricted deployment secrets.
- Public Firebase **client** configuration is not an administrator credential.
  Firestore rules, API restrictions and authentication protect the backend.
- Use pull requests. The old `fhbundle*.tgz` direct-to-main importer is retired.
- Run the security, web, Android and Firestore checks applicable to a change.
  Tests against `demo-familyhub` use synthetic emulator data, never production.
- Dependency updates must pass checks and receive review; do not auto-merge them.

## Release and deployment

Deploy tested Firestore rules separately through the authorized Firebase project.
Check the deployed rules and test actual sign-in, family membership and account
switching before describing a release as ready. Preserve the Android application
ID and signing identity so installed users can upgrade without losing data.

No security review guarantees that the application is free of vulnerabilities.
See the dated hardening report under `docs/` for verified changes and remaining
work, including account controls and the current Android distribution model.
